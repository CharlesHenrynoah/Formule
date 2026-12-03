/**
 * Boucle du micro-agent. La fonction a été générée avant l'ouverture.
 * Ici elle observe l'état, décide, et écrit la mémoire, sans nouveau prompt
 * et sans accès réseau. Le nombre de pas est borné.
 */
import { chooseOption, type Choice } from './agent-body.js';
import { runPure } from './sandbox.js';

export interface AgentVariable {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit: string | null;
}

export interface AgentLoopInput {
  decide: string;
  rows: unknown[];
  total?: number;
  truncated?: boolean;
  variables: Record<string, number>;
  memory: string[];
  bounds: AgentVariable[];
  ticks: number;
  /** Potentiel généré. Plus il est bas, meilleure est l'option. */
  assess?: string;
  /** Potentiel global observé par le parent, et poids λ. */
  globalPull?: number;
  lambda?: number;
}

export interface AgentLoopResult {
  variables: Record<string, number>;
  memory: string[];
  notes: string[];
  ticks: number;
  stopped: 'budget' | 'stable' | 'refused' | 'minimum' | 'deliberative';
}

function same(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}

function clamp(value: number, spec: AgentVariable): number {
  const span = spec.max - spec.min;
  const stepped = spec.step > 0 ? spec.min + Math.round((value - spec.min) / spec.step) * spec.step : value;
  return Math.min(spec.max, Math.max(spec.min, span >= 0 ? stepped : value));
}

function readTurn(out: unknown, prev: Record<string, number>, bounds: AgentVariable[]): { note: string; variables: Record<string, number>; memory?: string } | null {
  if (typeof out === 'number' && Number.isFinite(out)) return { note: String(out), variables: { ...prev } };
  if (!out || typeof out !== 'object') return null;
  const o = out as Record<string, unknown>;
  const note = typeof o.note === 'string' ? o.note.slice(0, 240) : '';
  const variables = { ...prev };
  if (o.variables && typeof o.variables === 'object') {
    for (const spec of bounds) {
      const v = (o.variables as Record<string, unknown>)[spec.id];
      if (typeof v === 'number' && Number.isFinite(v)) variables[spec.id] = clamp(v, spec);
    }
  }
  const memory = typeof o.memory === 'string' ? o.memory.slice(0, 240) : undefined;
  return { note, variables, memory };
}

/** Enchaîne des décisions. S'arrête au budget, à un état stable, ou si la fonction est refusée. */
export function runAgentLoop(input: AgentLoopInput): AgentLoopResult {
  const ticks = Math.max(0, Math.min(4, Math.floor(input.ticks)));
  let variables = { ...input.variables };
  const memory = [...input.memory];
  const notes: string[] = [];
  const seen = new Set<string>();
  let ran = 0;
  for (let i = 0; i < ticks; i++) {
    let out: unknown;
    try {
      out = runPure(input.decide, { rows: input.rows, total: input.total ?? input.rows.length, truncated: !!input.truncated, variables, memory });
      if (out && typeof out === 'object' && (out as { deliberative?: boolean }).deliberative === true) {
        return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'deliberative' };
      }
      if (out && typeof out === 'object' && Array.isArray((out as { options?: unknown }).options)) {
        const options = ((out as { options: unknown[] }).options).slice(0, 6).flatMap((item) => {
          const turn = readTurn(item, variables, input.bounds);
          if (!turn) return [];
          const extra = item as { globalDelta?: number; forbidden?: boolean };
          return [{ ...turn, globalDelta: typeof extra.globalDelta === 'number' ? extra.globalDelta : undefined, forbidden: extra.forbidden === true }];
        });
        const assess = input.assess
          ? (next: Record<string, number>) => {
            try {
              const n = Number(runPure(input.assess!, { variables: next, rows: input.rows }));
              return Number.isFinite(n) ? n : 1;
            } catch { return 1; }
          }
          : undefined;
        out = chooseOption(variables, options, assess, { lambda: input.lambda ?? 0, global: input.globalPull ?? 0 });
      }
    } catch {
      return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'refused' };
    }
    const turn = readTurn(out, variables, input.bounds);
    if (!turn) return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'refused' };
    ran += 1;
    const stable = turn.note === notes[notes.length - 1] && same(turn.variables, variables);
    const signature = `${JSON.stringify(turn.variables)}|${turn.note}`;
    const cycle = seen.has(signature);
    seen.add(signature);
    variables = turn.variables;
    if (turn.note) notes.push(turn.note);
    if (turn.memory) memory.unshift(turn.memory);
    if (stable) return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'stable' };
    if (cycle) return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'minimum' };
  }
  return { variables, memory: memory.slice(0, 12), notes, ticks: ran, stopped: 'budget' };
}
