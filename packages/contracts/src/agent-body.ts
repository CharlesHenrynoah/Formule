/**
 * Corps partagé du micro-agent.
 * La fenêtre de lecture est une limite de sécurité, pas un score.
 * L'évaluateur mesure l'état observé. Il ne demande rien au modèle.
 */
export const WINDOW_CAP = 500;

export interface Perception {
  rows: unknown[];
  total: number;
  truncated: boolean;
  window: number;
}

/** Donne à la décision les lignes demandées, et dit combien ont été laissées dehors. */
export function perceive(rows: unknown[], requested: number): Perception {
  const window = Math.max(1, Math.min(WINDOW_CAP, Math.floor(requested) || 1));
  return { rows: rows.slice(0, window), total: rows.length, truncated: rows.length > window, window };
}

export interface Choice {
  note: string;
  variables: Record<string, number>;
  memory?: string;
}

function same(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}

/** Choisit l'option au potentiel le plus bas. Sans fonction générée, l'immobilité et le silence coûtent plus cher. */
export function chooseOption(
  current: Record<string, number>,
  options: Choice[],
  assess?: (variables: Record<string, number>) => number,
): Choice | null {
  if (!options.length) return null;
  const score = (option: Choice) => assess
    ? assess(option.variables)
    : (same(option.variables, current) ? 1 : 0) + (option.note ? 0 : 1);
  let best = options[0]!;
  let bestU = score(best);
  for (const option of options.slice(1)) {
    const u = score(option);
    if (u < bestU) { best = option; bestU = u; }
  }
  return best;
}

export interface Situation {
  rows: number;
  uncovered: number;
  requirements: number;
  stale: number;
  notes: string[];
  stopped?: string;
}

export interface SituationMeasures {
  /** Part des exigences encore ouvertes. */
  semantic: number;
  /** 1 si aucune ligne n'est visible. */
  informational: number;
  /** Lectures marquées obsolètes. */
  freshness: number;
  oscillation: boolean;
  /** Arrêt « stable » alors que l'intention ou les données manquent. */
  falseConvergence: boolean;
  /** Potentiel structurel. La sécurité n'y entre pas. */
  potential: number;
}

/** Mesures objectives. Une oscillation ou une fausse convergence n'est pas une réussite. */
export function evaluateSituation(s: Situation): SituationMeasures {
  const semantic = s.requirements > 0 ? s.uncovered / s.requirements : 0;
  const informational = s.rows > 0 ? 0 : 1;
  const freshness = s.stale;
  const notes = s.notes.filter(Boolean);
  const oscillation = notes.length >= 4 && notes[0] === notes[2] && notes[1] === notes[3] && notes[0] !== notes[1];
  const falseConvergence = s.stopped === 'stable' && (semantic > 0 || informational > 0);
  const potential = semantic + informational + freshness + (oscillation ? 1 : 0) + (falseConvergence ? 1 : 0);
  return { semantic, informational, freshness, oscillation, falseConvergence, potential };
}

export interface MemoryEvent {
  id: string;
  kind: 'observation' | 'decision' | 'result' | 'error' | 'restore';
  summary: string;
  variables: Record<string, number>;
}

let seq = 0;

export function memoryEvent(kind: MemoryEvent['kind'], summary: string, variables: Record<string, number>): MemoryEvent {
  seq += 1;
  return { id: `m${seq}`, kind, summary: summary.slice(0, 240), variables: { ...variables } };
}
