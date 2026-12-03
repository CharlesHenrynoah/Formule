/**
 * Boucle de résolution. L'agent choisit la prochaine action.
 * L'exécuteur n'accepte que les actions autorisées, puis un évaluateur indépendant juge le résultat.
 * L'objectif scellé n'est pas réécrit.
 */

export type Decision =
  | { action: 'acquire'; objectiveId: string; toolHints: string[]; purpose: string; needs: string[] }
  | { action: 'compute'; objectiveId: string; source: string; expect: 'scalar' | 'groups' | 'series' | 'matrix' | 'rows'; needs: string[] }
  | { action: 'design'; objectiveId: string; view: string; queryId: string; source?: string; measure?: string; needs: string[] }
  | { action: 'assemble' }
  | { action: 'stop'; reason: string };

export interface DepNode {
  id: string;
  kind: 'objective' | 'data' | 'compute' | 'pattern';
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
const VIEWS = new Set(['kpi', 'line', 'table', 'ranking', 'simulation', 'bars', 'donut', 'histogram', 'scatter', 'heatmap', 'note']);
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
  if (action === 'design') {
    const view = typeof o.view === 'string' ? o.view : '';
    const queryId = typeof o.queryId === 'string' ? o.queryId : '';
    if (!VIEWS.has(view) || !queryId) return null;
    const source = typeof o.source === 'string' ? o.source.trim() : undefined;
    if (source && (source.length < 12 || source.length > 4000 || FORBIDDEN.test(source))) return null;
    const measure = typeof o.measure === 'string' ? o.measure.slice(0, 80) : undefined;
    return { action, objectiveId, view, queryId, source, measure, needs };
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
  patterns: Map<string, { view: string; queryId: string; source?: string; measure?: string }>;
}

export async function steerResolution(input: {
  objectives: { id: string; label: string; acceptance?: string }[];
  decide: (state: ResolutionView) => Promise<unknown>;
  onAcquire: (decision: Extract<Decision, { action: 'acquire' }>) => Promise<{ ok: boolean; detail: string }>;
  onCompute: (decision: Extract<Decision, { action: 'compute' }>) => Promise<{ ok: boolean; detail: string }>;
  onDesign?: (decision: Extract<Decision, { action: 'design' }>) => Promise<{ ok: boolean; detail: string }>;
  /** Refus : la boucle continue, l'agent peut relire ou changer de patron. */
  onAssemble?: () => Promise<{ ok: boolean; detail: string }>;
  maxSteps?: number;
}): Promise<SteerResult> {
  const graph: DepNode[] = input.objectives.map((o) => ({ id: o.id, kind: 'objective', needs: [], status: 'pending' }));
  const notes: string[] = [];
  const toolHints = new Map<string, string[]>();
  const compute = new Map<string, string>();
  const patterns = new Map<string, { view: string; queryId: string; source?: string; measure?: string }>();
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
      const gate = input.onAssemble ? await input.onAssemble() : { ok: true, detail: 'assemblage demandé' };
      notes.push(gate.detail);
      if (!gate.ok) continue;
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
      const id = `data:${decision.objectiveId}`;
      let node = graph.find((n) => n.id === id && n.kind === 'data');
      if (!node) {
        node = { id, kind: 'data', needs: decision.needs, status: 'pending' };
        graph.push(node);
      }
      const result = await input.onAcquire(decision);
      node.status = result.ok ? 'ready' : 'failed';
      node.detail = result.detail;
      node.needs = decision.needs;
      const goal = graph.find((n) => n.id === decision.objectiveId);
      if (goal && !goal.needs.includes(node.id)) goal.needs.push(node.id);
      notes.push(result.detail);
      if (result.ok && decision.toolHints.length) toolHints.set(decision.objectiveId, decision.toolHints);
      continue;
    }
    if (decision.action === 'design') {
      const data = graph.find((n) => n.id === `data:${decision.objectiveId}` && n.kind === 'data' && n.status === 'ready');
      if (!data) {
        notes.push(`patron refusé : aucune lecture réalisée pour ${decision.objectiveId}`);
        continue;
      }
      const result = input.onDesign
        ? await input.onDesign(decision)
        : { ok: true, detail: `patron ${decision.view} sur ${decision.queryId}` };
      graph.push({ id: `pattern:${decision.objectiveId}:${steps}`, kind: 'pattern', needs: [`data:${decision.objectiveId}`, ...decision.needs], status: result.ok ? 'ready' : 'failed', detail: result.detail });
      notes.push(result.detail);
      if (result.ok) patterns.set(decision.objectiveId, { view: decision.view, queryId: decision.queryId, source: decision.source, measure: decision.measure });
      continue;
    }
    const result = await input.onCompute(decision);
    graph.push({ id: `compute:${decision.objectiveId}:${steps}`, kind: 'compute', needs: decision.needs, status: result.ok ? 'ready' : 'failed', detail: result.detail });
    notes.push(result.detail);
    if (result.ok) compute.set(decision.objectiveId, decision.source);
  }
  return { graph, notes, steps, toolHints, compute, patterns };
}
