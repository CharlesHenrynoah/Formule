import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AppSpec } from '@formule/contracts/browser';
import { agentKey, memoryEvent, type MemoryEvent } from '@formule/contracts/browser';

interface Store {
  id: string;
  variables: Record<string, number>;
  controls: Record<string, number>;
  setControl: (id: string, value: number) => void;
  commit: (variables: Record<string, number>) => void;
  memory: MemoryEvent[];
  remember: (event: MemoryEvent) => void;
  restore: () => void;
  canRestore: boolean;
}

const Ctx = createContext<Store | null>(null);

export function useAgentStore(): Store | null {
  return useContext(Ctx);
}

function load(key: string, defaults: Record<string, number>): { controls: Record<string, number>; memory: MemoryEvent[]; previous: Record<string, number> | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as { controls?: Record<string, number>; memory?: MemoryEvent[]; previous?: Record<string, number> | null };
    return { controls: { ...defaults, ...(saved.controls ?? {}) }, memory: saved.memory ?? [], previous: saved.previous ?? null };
  } catch {
    return { controls: { ...defaults }, memory: [], previous: null };
  }
}

/** Un seul état pour les curseurs, la simulation, la mémoire et la décision. */
export function AgentStore({ spec, children }: { spec: AppSpec; children: ReactNode }) {
  const agent = spec.agent;
  const id = agentKey(agent?.name ?? spec.title, agent?.purpose ?? spec.mission);
  const key = `formule-agent:${id}`;
  const defaults = useMemo(() => Object.fromEntries((agent?.variables ?? []).map((v) => [v.id, v.default])), [agent?.variables]);
  const initial = useMemo(() => load(key, defaults), [key, defaults]);
  const [controls, setControls] = useState(initial.controls);
  const [committed, setCommitted] = useState<Record<string, number> | null>(null);
  const [memory, setMemory] = useState<MemoryEvent[]>(initial.memory);
  const [previous, setPrevious] = useState<Record<string, number> | null>(initial.previous);

  const persist = (next: { controls: Record<string, number>; memory: MemoryEvent[]; previous: Record<string, number> | null }) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* sandbox */ }
  };

  const store = useMemo<Store>(() => ({
    id,
    variables: committed ?? controls,
    controls,
    setControl: (varId, value) => {
      setControls((c) => {
        const controls = { ...c, [varId]: value };
        setMemory((m) => {
          const memory = [memoryEvent('observation', `${varId}=${value}`, controls), ...m].slice(0, 40);
          persist({ controls, memory, previous });
          return memory;
        });
        return controls;
      });
    },
    commit: (variables) => {
      setPrevious(controls);
      setCommitted(variables);
      setMemory((m) => {
        const memory = [memoryEvent('decision', 'état validé', variables), ...m].slice(0, 40);
        persist({ controls, memory, previous: controls });
        return memory;
      });
    },
    memory,
    remember: (event) => setMemory((m) => {
      const memory = [event, ...m].slice(0, 40);
      persist({ controls, memory, previous });
      return memory;
    }),
    restore: () => {
      if (!previous) return;
      setControls(previous);
      setCommitted(previous);
      setMemory((m) => {
        const memory = [memoryEvent('restore', 'état précédent rétabli', previous), ...m].slice(0, 40);
        persist({ controls: previous, memory, previous: null });
        return memory;
      });
      setPrevious(null);
    },
    canRestore: previous != null,
  }), [id, controls, committed, memory, previous]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
