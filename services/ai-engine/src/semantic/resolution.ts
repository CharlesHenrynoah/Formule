/**
 * Boucle de résolution. L'agent choisit la prochaine action.
 * L'exécuteur n'accepte que les actions autorisées, puis un évaluateur indépendant juge le résultat.
 * L'objectif scellé n'est pas réécrit.
 */

export type Decision =
  | { action: 'acquire'; objectiveId: string; toolHints: string[]; purpose: string; needs: string[] }
  | { action: 'compute'; objectiveId: string; source: string; expect: 'scalar' | 'groups' | 'series' | 'matrix' | 'rows'; needs: string[] }
  | { action: 'assemble' }
  | { action: 'stop'; reason: string };

export interface DepNode {
  id: string;
  kind: 'objective' | 'data' | 'compute';
  needs: string[];
  status: 'pending' | 'ready' | 'failed';
  detail?: string;
}

export interface ResolutionView {
  objectives: { id: string; label: string; acceptance?: string }[];
  graph: DepNode[];
  notes: string[];
}

const EXPECTS = new Set(['scalar', 'groups', 'series', 'matrix', 'rows']);
const FORBIDDEN = /\b(process|require|import|fetch|eval|Function|globalThis|window|document)\b/;

export function parseDecision(raw: unknown): Decision | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const action = o.action;
  if (action === 'assemble') return { action: 'assemble' };
  if (action === 'stop') return { action: 'stop', reason: String(o.reason ?? 'arrêt').slice(0, 300) };
  const objectiveId = typeof o.objectiveId === 'string' ? o.objectiveId : '';
  const needs = Array.isArray(o.needs) ? o.needs.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
  if (!objectiveId) return null;
  if (action === 'acquire') {
    const toolHints = Array.isArray(o.toolHints) ? o.toolHints.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 80).slice(0, 6) : [];
    return { action, objectiveId, toolHints, purpose: String(o.purpose ?? '').slice(0, 200), needs };
  }
  if (action === 'compute') {
    const source = typeof o.source === 'string' ? o.source.trim() : '';
    if (source.length < 12 || source.length > 4000 || FORBIDDEN.test(source)) return null;
    const expect = (EXPECTS.has(String(o.expect)) ? String(o.expect) : 'rows') as 'scalar' | 'groups' | 'series' | 'matrix' | 'rows';
    return { action, objectiveId, source, expect, needs };
  }
  return null;
}

function unmet(graph: DepNode[], needs: string[]): string[] {
  return needs.filter((id) => graph.find((n) => n.id === id)?.status !== 'ready');
}

export interface SteerResult {
  graph: DepNode[];
  notes: string[];
  steps: number;
  toolHints: Map<string, string[]>;
  compute: Map<string, string>;
}

export async function steerResolution(input: {
  objectives: { id: string; label: string; acceptance?: string }[];
  decide: (state: ResolutionView) => Promise<unknown>;
  onAcquire: (decision: Extract<Decision, { action: 'acquire' }>) => Promise<{ ok: boolean; detail: string }>;
  onCompute: (decision: Extract<Decision, { action: 'compute' }>) => Promise<{ ok: boolean; detail: string }>;
  maxSteps?: number;
}): Promise<SteerResult> {
  const graph: DepNode[] = input.objectives.map((o) => ({ id: o.id, kind: 'objective', needs: [], status: 'pending' }));
  const notes: string[] = [];
  const toolHints = new Map<string, string[]>();
  const compute = new Map<string, string>();
  const max = input.maxSteps ?? 3;
  let steps = 0;
  while (steps < max) {
    steps += 1;
    const raw = await input.decide({ objectives: input.objectives, graph, notes: [...notes] });
    const decision = parseDecision(raw);
    if (!decision) {
      notes.push('décision illisible ou non autorisée');
      break;
    }
    if (decision.action === 'stop') {
      notes.push(decision.reason);
      break;
    }
    if (decision.action === 'assemble') {
      notes.push('assemblage demandé');
      break;
    }
    const waiting = unmet(graph, decision.needs);
    if (waiting.length) {
      notes.push(`${decision.action} en attente de ${waiting.join(', ')}`);
      continue;
    }
    if (!input.objectives.some((o) => o.id === decision.objectiveId)) {
      notes.push(`objectif inconnu ${decision.objectiveId}`);
      continue;
    }
    if (decision.action === 'acquire') {
      const node: DepNode = { id: `data:${decision.objectiveId}`, kind: 'data', needs: decision.needs, status: 'pending' };
      const result = await input.onAcquire(decision);
      node.status = result.ok ? 'ready' : 'failed';
      node.detail = result.detail;
      graph.push(node);
      const goal = graph.find((n) => n.id === decision.objectiveId);
      if (goal && !goal.needs.includes(node.id)) goal.needs.push(node.id);
      notes.push(result.detail);
      if (result.ok && decision.toolHints.length) toolHints.set(decision.objectiveId, decision.toolHints);
      continue;
    }
    const result = await input.onCompute(decision);
    graph.push({ id: `compute:${decision.objectiveId}:${steps}`, kind: 'compute', needs: decision.needs, status: result.ok ? 'ready' : 'failed', detail: result.detail });
    notes.push(result.detail);
    if (result.ok) compute.set(decision.objectiveId, decision.source);
  }
  return { graph, notes, steps, toolHints, compute };
}
