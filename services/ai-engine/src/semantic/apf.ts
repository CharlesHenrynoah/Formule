/**
 * Champ de potentiel universel. U = Σ wⱼ φⱼ.
 * Les φ viennent de l'état observé. Les poids peuvent être proposés, puis sont bornés.
 * Le poids de l'insatisfaction ne peut pas être annulé : un coefficient ne relâche pas une exigence.
 * Une action interdite n'entre pas dans la somme. Le champ ne l'exécute pas pour voir.
 */
import { parseDecision, type Decision } from './resolution.js';

export interface ReadState {
  id: string;
  ok: boolean;
  rows: number;
  fields: number;
}

export interface FieldObjective {
  id: string;
  reads: ReadState[];
  /** Preuve indépendante. Une lecture, même réussie, ne suffit pas. */
  satisfied: boolean;
}

export interface FieldView {
  objectives: FieldObjective[];
  steps: number;
  maxSteps: number;
  lastAction: string | null;
  lastU: number | null;
}

export interface TermWeight { id: string; weight: number }

const LOCKED = new Set(['unsatisfied']);
const FLOOR = 0.25;

export function acquired(o: FieldObjective): boolean {
  return o.reads.some((r) => r.ok && r.rows > 0);
}

export function exploitable(o: FieldObjective): boolean {
  return o.reads.some((r) => r.ok && r.rows > 0 && r.fields > 0);
}

/** Poids proposés, puis bornés. La somme vaut 1. L'insatisfaction garde un plancher. */
export function normalizeWeights(terms: TermWeight[]): TermWeight[] {
  const clamped = terms
    .filter((t) => t.id.length > 0)
    .map((t) => ({ id: t.id.slice(0, 40), weight: Math.min(1, Math.max(LOCKED.has(t.id) ? FLOOR : 0, Number(t.weight) || 0)) }));
  const sum = clamped.reduce((s, t) => s + t.weight, 0);
  if (sum <= 0) return [{ id: 'unsatisfied', weight: 1 }];
  return clamped.map((t) => ({ ...t, weight: t.weight / sum }));
}

/** Métriques tirées des mots de la mission, plus les termes universels. Aucun secteur n'est nommé. */
export function fieldFromMission(mission: string): TermWeight[] {
  const words = mission.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 4);
  const ids = [...new Set(words)].slice(0, 4).map((id) => ({ id, weight: 0.5 }));
  return normalizeWeights([
    ...ids,
    { id: 'unsatisfied', weight: 1 },
    { id: 'unexploitable', weight: 1 },
    { id: 'failed', weight: 0.6 },
    { id: 'cost', weight: 0.3 },
  ]);
}

function frac(n: number, d: number): number {
  return d <= 0 ? 0 : n / d;
}

export function features(view: FieldView): Record<string, number> {
  const all = view.objectives;
  const n = Math.max(1, all.length);
  const reads = all.flatMap((o) => o.reads);
  return {
    unacquired: frac(all.filter((o) => !acquired(o)).length, n),
    unexploitable: frac(all.filter((o) => !exploitable(o)).length, n),
    unsatisfied: frac(all.filter((o) => !o.satisfied).length, n),
    failed: frac(reads.filter((r) => !r.ok).length, Math.max(1, reads.length)),
    cost: frac(view.steps, Math.max(1, view.maxSteps)),
  };
}

const UNIVERSAL: TermWeight[] = [
  { id: 'unsatisfied', weight: 1 },
  { id: 'unexploitable', weight: 1 },
  { id: 'unacquired', weight: 0.4 },
  { id: 'failed', weight: 0.6 },
  { id: 'cost', weight: 0.3 },
];

/** Potentiel observé. Les métriques inconnues restent à 1 : elles ne sont pas déclarées résolues. */
export function potential(view: FieldView, weights: TermWeight[] = UNIVERSAL): number {
  const phi = features(view);
  return normalizeWeights(weights).reduce((sum, term) => sum + term.weight * (phi[term.id] ?? 1), 0);
}

export function combined(local: number, global: number, lambda: number): number {
  const l = Math.min(1, Math.max(0, lambda));
  return local + l * global;
}

function illegal(view: FieldView, decision: Decision): boolean {
  if (decision.action === 'stop') return false;
  const targetId = 'objectiveId' in decision ? decision.objectiveId : null;
  const target = view.objectives.find((o) => o.id === targetId);
  if ((decision.action === 'design' || decision.action === 'compute') && (!target || !exploitable(target))) return true;
  if (decision.action === 'assemble' && view.objectives.some((o) => !exploitable(o))) return true;
  if (decision.action === 'acquire' && !target) return true;
  return false;
}

/** Estimation. L'échec reste possible : le succès n'est pas écrit dans l'état. */
export function expectedPotential(view: FieldView, decision: Decision, weights?: TermWeight[]): number {
  if (illegal(view, decision)) return Number.POSITIVE_INFINITY;
  const now = potential(view, weights);
  if (decision.action === 'stop') return now + view.objectives.filter((o) => !o.satisfied).length;
  const p = 0.55;
  const optimistic = decision.action === 'assemble'
    ? potential({ ...view, objectives: view.objectives.map((o) => ({ ...o, satisfied: exploitable(o) })) }, weights)
    : now * 0.85;
  const pessimistic = now + 0.15;
  let u = p * optimistic + (1 - p) * pessimistic;
  if (view.lastAction === decision.action && view.lastU != null && now >= view.lastU - 0.02) u += 0.75;
  return u;
}

export type Diagnosis = 'progress' | 'stagnation' | 'oscillation' | 'converged' | 'missing' | 'exhausted';

export function diagnose(history: number[], view?: FieldView): Diagnosis {
  if (view && view.steps >= view.maxSteps) return 'exhausted';
  if (view && view.objectives.some((o) => !exploitable(o))) return 'missing';
  if (history.length < 2) return 'progress';
  const deltas = history.slice(1).map((u, i) => u - history[i]!);
  const last = deltas[deltas.length - 1] ?? 0;
  if (history.length >= 4) {
    const tail = history.slice(-4);
    const rise = tail[0]! < tail[1]! && tail[1]! > tail[2]! && tail[2]! < tail[3]!;
    const fall = tail[0]! > tail[1]! && tail[1]! < tail[2]! && tail[2]! > tail[3]!;
    if (rise || fall) return 'oscillation';
  }
  if (Math.abs(last) < 0.02 && (history[history.length - 1] ?? 1) < 0.2) return 'converged';
  if (deltas.slice(-2).every((d) => d >= -0.02)) return 'stagnation';
  return last < 0 ? 'progress' : 'stagnation';
}

export interface Orientation {
  decision: Decision | null;
  action: string;
  u: number;
  chosen: number;
  line: string;
}

/** Compare les trajectoires reçues. N'en invente pas. Refuse les interdites avant tout essai. */
export function orient(view: FieldView, proposed: Decision[], weights?: TermWeight[]): Orientation {
  const u = potential(view, weights);
  const legal = proposed.filter((d) => !illegal(view, d));
  if (!legal.length) {
    return { decision: null, action: 'refus', u, chosen: u, line: `APF U=${u.toFixed(2)} refuse les trajectoires : matière insuffisante ou action interdite` };
  }
  let best = legal[0]!;
  let bestU = expectedPotential(view, best, weights);
  for (const cand of legal.slice(1)) {
    const eu = expectedPotential(view, cand, weights);
    if (eu < bestU) { best = cand; bestU = eu; }
  }
  return {
    decision: best,
    action: best.action,
    u,
    chosen: bestU,
    line: `APF U=${u.toFixed(2)} retient ${best.action} parmi ${legal.length} (estimé ${bestU.toFixed(2)})`,
  };
}

export function trajectoriesOf(raw: unknown): Decision[] {
  if (Array.isArray(raw)) return raw.map(parseDecision).filter((d): d is Decision => !!d);
  if (raw && typeof raw === 'object' && Array.isArray((raw as { trajectories?: unknown }).trajectories)) {
    return trajectoriesOf((raw as { trajectories: unknown[] }).trajectories);
  }
  const one = parseDecision(raw);
  return one ? [one] : [];
}

/** Après exécution. Un échec n'efface pas l'écart. */
export function observeAfter(view: FieldView, objectiveId: string, read: ReadState): FieldView {
  return {
    ...view,
    steps: view.steps + 1,
    lastAction: 'acquire',
    objectives: view.objectives.map((o) => (o.id === objectiveId ? { ...o, reads: [...o.reads, read], satisfied: false } : o)),
  };
}
