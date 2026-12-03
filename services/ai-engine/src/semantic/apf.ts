/**
 * Champ de potentiel. Il ne produit pas une solution.
 * Il note les actions autorisées et retient celle dont l'état suivant estimé est le plus bas.
 * Les permissions et les objectifs scellés restent hors de ce calcul : une action interdite n'est pas candidate.
 *
 * U = αE + βD + γR + δC + λI
 * E exigences ouvertes, D lectures manquantes, R échecs, C pas consommés, I patron absent.
 * U_i = U_local + λ U_global.
 */
import type { Decision } from './resolution.js';

export const APF = { alpha: 1, beta: 1, gamma: 0.6, delta: 0.3, lambda: 0.5, pull: 0.4 } as const;

export interface FieldObjective {
  id: string;
  missing: boolean;
  failed: boolean;
  patterned: boolean;
}

export interface FieldView {
  objectives: FieldObjective[];
  steps: number;
  maxSteps: number;
  lastAction: string | null;
  /** Potentiel observé au pas précédent. Sert à repousser une action qui n'a rien amélioré. */
  lastU: number | null;
}

export interface Orientation {
  decision: Decision;
  action: string;
  u: number;
  chosen: number;
  keptProposal: boolean;
  line: string;
}

function clamp01(n: number, d: number): number {
  if (d <= 0) return 0;
  return n / d;
}

/** Potentiel observé. Plus il est bas, plus l'état est proche du résultat. */
export function potential(view: FieldView): number {
  const n = Math.max(1, view.objectives.length);
  const E = clamp01(view.objectives.filter((o) => o.missing || !o.patterned).length, n);
  const D = clamp01(view.objectives.filter((o) => o.missing).length, n);
  const R = clamp01(view.objectives.filter((o) => o.failed).length, n);
  const C = clamp01(view.steps, Math.max(1, view.maxSteps));
  const I = clamp01(view.objectives.filter((o) => !o.patterned).length, n);
  return APF.alpha * E + APF.beta * D + APF.gamma * R + APF.delta * C + APF.pull * I;
}

function scoreOne(o: FieldObjective): number {
  const E = o.missing || !o.patterned ? 1 : 0;
  const D = o.missing ? 1 : 0;
  const R = o.failed ? 1 : 0;
  const I = o.patterned ? 0 : 1;
  return APF.alpha * E + APF.beta * D + APF.gamma * R + APF.pull * I;
}

/** U_local du cible + λ fois le champ de tous les objectifs. */
export function hierarchical(view: FieldView, targetId: string | null): number {
  const target = view.objectives.find((o) => o.id === targetId) ?? view.objectives[0];
  const local = target ? scoreOne(target) : 0;
  const global = view.objectives.reduce((s, o) => s + scoreOne(o), 0) / Math.max(1, view.objectives.length);
  const C = APF.delta * clamp01(view.steps, Math.max(1, view.maxSteps));
  return local + APF.lambda * global + C;
}

function imagine(view: FieldView, action: Decision['action'], targetId: string | null): FieldView {
  const objectives = view.objectives.map((o) => ({ ...o }));
  const target = objectives.find((o) => o.id === targetId);
  if (action === 'acquire' && target) {
    target.missing = false;
    target.failed = false;
  }
  if ((action === 'design' || action === 'compute') && target && !target.missing) target.patterned = true;
  if (action === 'assemble' && objectives.every((o) => !o.missing)) {
    for (const o of objectives) o.patterned = true;
  }
  return { ...view, objectives, steps: view.steps + 1, lastAction: action };
}

/** Estimation de l'état suivant. Une action bloquée par une lecture absente reçoit un obstacle. */
export function expectedPotential(view: FieldView, decision: Decision): number {
  const targetId = 'objectiveId' in decision ? decision.objectiveId : view.objectives.find((o) => o.missing)?.id ?? null;
  const target = view.objectives.find((o) => o.id === targetId);
  if ((decision.action === 'design' || decision.action === 'compute') && (!target || target.missing)) return potential(view) + 2;
  if (decision.action === 'assemble' && view.objectives.some((o) => o.missing)) return potential(view) + 2;
  if (decision.action === 'stop') {
    const open = view.objectives.filter((o) => o.missing || !o.patterned).length;
    return potential(view) + open;
  }
  let u = potential(imagine(view, decision.action, targetId));
  const repeated = view.lastAction === decision.action && view.lastU != null && potential(view) >= view.lastU - 0.02;
  if (repeated) u += 0.75;
  return u;
}

function acquire(id: string): Decision {
  return { action: 'acquire', objectiveId: id, toolHints: [], purpose: 'lecture manquante', needs: [] };
}

/**
 * Choisit l'action autorisée au potentiel estimé le plus bas.
 * Une proposition déjà proche du minimum est conservée : le générateur garde la main.
 */
export function orient(view: FieldView, proposed: Decision | null): Orientation {
  const missing = view.objectives.filter((o) => o.missing);
  const pool: Decision[] = [];
  if (missing[0]) pool.push(acquire(missing[0].id));
  pool.push({ action: 'assemble' });
  pool.push({ action: 'stop', reason: 'potentiel' });
  if (proposed && !pool.some((d) => d.action === proposed.action && (!('objectiveId' in d) || !('objectiveId' in proposed) || d.objectiveId === proposed.objectiveId))) {
    pool.push(proposed);
  }
  let best = pool[0]!;
  let bestU = expectedPotential(view, best);
  for (const cand of pool.slice(1)) {
    const u = expectedPotential(view, cand);
    if (u < bestU) { best = cand; bestU = u; }
  }
  const proposedU = proposed ? expectedPotential(view, proposed) : Number.POSITIVE_INFINITY;
  const kept = !!proposed && proposedU <= bestU + 0.2;
  const decision = kept ? proposed! : best;
  const chosen = kept ? proposedU : bestU;
  const from = proposed ? proposed.action : 'aucune';
  const line = kept
    ? `APF U=${potential(view).toFixed(2)} garde ${decision.action} (estimé ${chosen.toFixed(2)})`
    : `APF U=${potential(view).toFixed(2)} réoriente ${from} → ${decision.action} (estimé ${chosen.toFixed(2)})`;
  return { decision, action: decision.action, u: potential(view), chosen, keptProposal: kept, line };
}
