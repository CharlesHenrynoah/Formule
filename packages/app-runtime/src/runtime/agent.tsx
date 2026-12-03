import { useEffect, useMemo, useRef, useState } from 'react';
import { runAgentLoop, type AppSpec } from '@formule/contracts/browser';

/** Corps du micro-agent : on déplace ses variables sans prompt. La décision tourne seule, dans un budget de pas. */
export function AgentBody({ spec, rows }: { spec: AppSpec; rows: unknown[] }) {
  const agent = spec.agent;
  const key = `formule-agent:${agent?.name ?? 'agent'}`;
  const variables = agent?.variables ?? [];
  const defaults = useMemo(() => Object.fromEntries(variables.map((v) => [v.id, v.default])), [variables]);
  const [controls, setControls] = useState<Record<string, number>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as { controls?: Record<string, number> };
      return { ...defaults, ...(saved.controls ?? {}) };
    } catch { return { ...defaults }; }
  });
  const memoryRef = useRef<string[]>([]);
  const [memory, setMemory] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as { memory?: string[] };
      memoryRef.current = saved.memory ?? [];
      return memoryRef.current;
    } catch { return []; }
  });
  const loop = useMemo(() => {
    if (!agent?.decide) return null;
    return runAgentLoop({
      decide: agent.decide, rows: rows.slice(0, 40), variables: controls,
      memory: memoryRef.current, bounds: variables, ticks: agent.ticks,
    });
  }, [agent?.decide, variables, agent?.ticks, rows, controls]);
  useEffect(() => {
    const next = loop ? loop.memory : memoryRef.current;
    if (loop) {
      memoryRef.current = loop.memory;
      setMemory(loop.memory);
    }
    try { localStorage.setItem(key, JSON.stringify({ controls, memory: next })); } catch { /* sandbox */ }
  }, [loop, controls, key]);

  const live = loop?.variables ?? controls;
  if (!agent) return null;
  const means = [
    ...spec.queries.map((q) => `${q.serverId} · ${q.tool}`),
    ...spec.actions.map((a) => a.label),
  ];

  return (
    <section data-agent={agent.name} className="rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{agent.name}</h2>
        <span className="text-[11px] text-mute">{agent.decide ? `décision · ${loop?.ticks ?? 0} pas · ${loop?.stopped === 'minimum' ? 'minimum local' : loop?.stopped === 'conflict' ? 'champ global' : loop?.stopped ?? ''}` : 'décision non générée'}</span>
      </div>
      {agent.purpose && <p className="mt-1 max-w-2xl text-sm text-mute">{agent.purpose}</p>}
      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="space-y-3">
          {agent.variables.map((v) => (
            <label key={v.id} className="block text-sm">
              <span className="flex justify-between text-[11px] text-mute">
                <span>{v.label}</span>
                <span className="num text-ink">{controls[v.id] ?? v.default} {v.unit ?? ''}{loop && live[v.id] !== (controls[v.id] ?? v.default) ? ` → ${live[v.id]}` : ''}</span>
              </span>
              <input
                type="range" min={v.min} max={v.max} step={v.step} value={controls[v.id] ?? v.default}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setControls((c) => ({ ...c, [v.id]: value }));
                  if (!agent.decide) {
                    memoryRef.current = [`${v.label}=${value}`, ...memoryRef.current].slice(0, 12);
                    setMemory(memoryRef.current);
                  }
                }}
                className="mt-1 w-full"
              />
            </label>
          ))}
          {loop && loop.notes.length > 0 && (
            <p data-agent-note={loop.notes[loop.notes.length - 1]} className="text-sm text-ink">{loop.notes[loop.notes.length - 1]}</p>
          )}
          {loop?.stopped === 'refused' && <p className="text-sm text-mute">La décision a été refusée. L’état précédent est conservé.</p>}
        </div>
        <div className="space-y-2 text-[11px] text-mute">
          <p className="text-ink">Mémoire</p>
          <ul className="max-h-24 space-y-0.5 overflow-auto">{memory.slice(0, 6).map((m, i) => <li key={`${i}-${m}`}>{m}</li>)}</ul>
          {means.length > 0 && <p className="text-ink">Moyens</p>}
          <ul>{means.slice(0, 6).map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}
