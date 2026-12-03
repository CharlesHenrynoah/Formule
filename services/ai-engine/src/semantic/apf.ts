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

/** Poids issus des responsabilités actives. Un terme qui n'est pas mesurable reste coûteux. */
export function fieldFromDuties(duties: { terms: string[] }[]): TermWeight[] {
  const terms = duties.flatMap((d) => d.terms.map((id) => ({ id, weight: 1 })));
  return normalizeWeights(terms.length ? terms : [...UNIVERSAL]);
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

/**
 * Confiance lue dans les lectures déjà tentées.
 * Aucune probabilité fixe : sans observation, elle reste basse, et des échecs la baissent encore.
 */
export function confidence(view: FieldView, action: Decision['action']): number {
  const reads = view.objectives.flatMap((o) => o.reads);
  const useful = reads.filter((r) => r.ok && r.rows > 0 && r.fields > 0).length;
  const ratio = reads.length === 0 ? 0.35 : useful / reads.length;
  if (action === 'acquire') return Math.min(0.85, Math.max(0.15, reads.length === 0 ? 0.35 : ratio));
  if (action === 'compute' || action === 'design') {
    const ready = view.objectives.filter(exploitable).length / Math.max(1, view.objectives.length);
    return Math.min(0.9, Math.max(0.1, ready * ratio));
  }
  if (action === 'assemble') {
    const ready = view.objectives.filter(exploitable).length / Math.max(1, view.objectives.length);
    const proven = view.objectives.filter((o) => o.satisfied).length / Math.max(1, view.objectives.length);
    return Math.min(0.85, Math.max(0.1, 0.4 * ready + 0.6 * proven));
  }
  return 0.2;
}

/**
 * Une vue qui ne porte pas la structure coûte plus cher.
 * Sans composant capable, un substitut coûte aussi. Un tableau ou un indicateur ne prétend pas être la forme manquante.
 */
export function structurePenalty(decision: Decision, fits?: readonly string[] | null): number {
  if (fits === undefined || decision.action !== 'design') return 0;
  if (fits === null) return decision.view === 'table' || decision.view === 'kpi' || decision.view === 'note' ? 0 : 0.8;
  return fits.includes(decision.view) ? 0 : 0.7;
}

/** Estimation. L'échec reste possible : le succès n'est pas écrit dans l'état. */
export function expectedPotential(view: FieldView, decision: Decision, weights?: TermWeight[], fits?: readonly string[] | null): number {
  if (illegal(view, decision)) return Number.POSITIVE_INFINITY;
  const now = potential(view, weights);
  if (decision.action === 'stop') return now + view.objectives.filter((o) => !o.satisfied).length;
  const p = confidence(view, decision.action);
  const optimistic = decision.action === 'assemble'
    ? potential({ ...view, objectives: view.objectives.map((o) => ({ ...o, satisfied: exploitable(o) })) }, weights)
    : now * 0.85;
  const pessimistic = now + 0.15;
  let u = p * optimistic + (1 - p) * pessimistic + structurePenalty(decision, fits);
  if (view.lastAction === decision.action && view.lastU != null && now >= view.lastU - 0.02) u += 0.75;
  return u;
}

export interface Trajectory {
  duty?: string;
  steps: Decision[];
}

/** Une trajectoire dont une étape est interdite vaut l'infini. On ne saute pas par-dessus. */
export function estimateTrajectory(view: FieldView, steps: Decision[], weights?: TermWeight[], fits?: readonly string[] | null): number {
  if (!steps.length || steps.length > 4) return Number.POSITIVE_INFINITY;
  let cursor = view;
  let estimate = Number.POSITIVE_INFINITY;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    const next = expectedPotential(cursor, step, weights, fits);
    if (!Number.isFinite(next)) return Number.POSITIVE_INFINITY;
    estimate = next + i * 0.05;
    cursor = { ...cursor, steps: cursor.steps + 1, lastAction: step.action, lastU: potential(cursor, weights) };
  }
  return estimate;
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
  /** Étapes suivantes de la trajectoire retenue. Elles ne sont pas exécutées d'avance. */
  rest: Decision[];
  duty?: string;
  action: string;
  u: number;
  chosen: number;
  line: string;
}

function asTrajectories(proposed: Array<Decision | Trajectory>): Trajectory[] {
  return proposed.flatMap((item) => {
    if ('steps' in item && Array.isArray(item.steps)) return item.steps.length ? [item] : [];
    return [{ steps: [item] }];
  });
}

/** Compare les trajectoires reçues. N'en invente pas. Refuse les interdites avant tout essai. */
export function orient(view: FieldView, proposed: Array<Decision | Trajectory>, weights?: TermWeight[], fits?: readonly string[] | null): Orientation {
  const u = potential(view, weights);
  const received = asTrajectories(proposed);
  let best: Trajectory | null = null;
  let bestU = Number.POSITIVE_INFINITY;
  let legal = 0;
  for (const trajectory of received) {
    const eu = estimateTrajectory(view, trajectory.steps, weights, fits);
    if (!Number.isFinite(eu)) continue;
    legal += 1;
    if (eu < bestU) { best = trajectory; bestU = eu; }
  }
  if (!best) {
    return { decision: null, rest: [], action: 'refus', u, chosen: u, line: `APF U=${u.toFixed(2)} refuse les trajectoires : matière insuffisante ou action interdite` };
  }
  const decision = best.steps[0]!;
  const duty = best.duty ? ` ${best.duty}` : '';
  return {
    decision,
    rest: best.steps.slice(1),
    duty: best.duty,
    action: decision.action,
    u,
    chosen: bestU,
    line: `APF U=${u.toFixed(2)} retient${duty} ${decision.action} parmi ${legal} (estimé ${bestU.toFixed(2)})`,
  };
}

export function trajectoriesOf(raw: unknown): Trajectory[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { trajectories?: unknown }).trajectories)
      ? (raw as { trajectories: unknown[] }).trajectories
      : raw ? [raw] : [];
  const out: Trajectory[] = [];
  for (const item of list) {
    if (item && typeof item === 'object' && Array.isArray((item as { steps?: unknown }).steps)) {
      const steps = (item as { steps: unknown[]; duty?: unknown }).steps.map(parseDecision).filter((d): d is Decision => !!d);
      const duty = typeof (item as { duty?: unknown }).duty === 'string' ? (item as { duty: string }).duty.slice(0, 40) : undefined;
      if (steps.length) out.push({ duty, steps });
      continue;
    }
    const one = parseDecision(item);
    if (one) out.push({ steps: [one] });
  }
  return out;
}

/** Une preuve ne satisfait une exigence que si la matière est exploitable. */
export function withProof(view: FieldView, objectiveId: string, ok: boolean): FieldView {
  return {
    ...view,
    objectives: view.objectives.map((o) => (o.id === objectiveId ? { ...o, satisfied: ok && exploitable(o) } : o)),
  };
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
