import { useEffect, useMemo, useRef } from 'react';
import { evaluateSituation, memoryEvent, perceive, runAgentLoop, type AppSpec } from '@formule/contracts/browser';
import { useAgentStore } from './agent-store';

/** Le corps partage l'état du reste de l'application. Il n'empile pas un second tableau de bord. */
export function AgentBody({ spec, rows, uncovered, requirements, stale }: { spec: AppSpec; rows: unknown[]; uncovered: number; requirements: number; stale: number }) {
  const agent = spec.agent;
  const store = useAgentStore();
  const seen = useMemo(() => perceive(rows, agent?.window ?? 200), [rows, agent?.window]);
  const controls = store?.controls;
  const loop = useMemo(() => {
    if (!agent?.decide || !controls) return null;
    return runAgentLoop({
      decide: agent.decide,
      assess: agent.assess,
      rows: seen.rows,
      total: seen.total,
      truncated: seen.truncated,
      variables: controls,
      memory: (store?.memory ?? []).map((e) => e.summary).slice(0, 12),
      lambda: agent.lambda,
      globalPull: agent.globalPotential ?? 0,
      bounds: agent.variables,
      ticks: agent.ticks,
    });
  }, [agent, seen, controls]);
  const published = useRef('');
  useEffect(() => {
    if (!loop || !store) return;
    const sig = `${JSON.stringify(loop.variables)}|${loop.stopped}|${loop.notes.at(-1) ?? ''}`;
    if (sig === published.current) return;
    published.current = sig;
    store.commit(loop.variables);
    const measures = evaluateSituation({
      rows: seen.total, uncovered, requirements, stale, notes: loop.notes, stopped: loop.stopped,
    });
    store.remember(memoryEvent(
      measures.falseConvergence || loop.stopped === 'refused' ? 'error' : 'result',
      `potentiel ${measures.potential.toFixed(2)} · ${loop.stopped}${measures.oscillation ? ' · oscillation' : ''}${measures.falseConvergence ? ' · fausse convergence' : ''}`,
      loop.variables,
    ));
  }, [loop, store, seen.total, uncovered, requirements, stale]);

  if (!agent || !store) return null;
  const live = loop?.variables ?? store.variables;
  const means = [
    ...spec.queries.map((q) => `${q.serverId} · ${q.tool}`),
    ...spec.actions.map((a) => a.label),
  ];

  return (
    <section data-agent={store.id} className="rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{agent.name}</h2>
        <span className="text-[11px] text-mute">
          {seen.total} ligne(s){seen.truncated ? ` · ${seen.window} visibles` : ''}
          {agent.decide ? ` · ${loop?.ticks ?? 0} pas · ${loop?.stopped === 'minimum' ? 'minimum local' : loop?.stopped === 'deliberative' ? 'délibération' : loop?.stopped ?? ''}` : ' · décision non générée'}
        </span>
      </div>
      {agent.purpose && <p className="mt-1 max-w-2xl text-sm text-mute">{agent.purpose}</p>}
      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="space-y-3">
          {agent.variables.map((v) => (
            <label key={v.id} className="block text-sm">
              <span className="flex justify-between text-[11px] text-mute">
                <span>{v.label}</span>
                <span className="num text-ink">{store.controls[v.id] ?? v.default} {v.unit ?? ''}{live[v.id] !== (store.controls[v.id] ?? v.default) ? ` → ${live[v.id]}` : ''}</span>
              </span>
              <input
                type="range" min={v.min} max={v.max} step={v.step} value={store.controls[v.id] ?? v.default}
                onChange={(e) => store.setControl(v.id, Number(e.target.value))}
                className="mt-1 w-full"
              />
            </label>
          ))}
          {loop && loop.notes.length > 0 && <p data-agent-note={loop.notes[loop.notes.length - 1]} className="text-sm text-ink">{loop.notes[loop.notes.length - 1]}</p>}
          {loop?.stopped === 'refused' && <p className="text-sm text-mute">La décision a été refusée. L’état précédent peut être rétabli.</p>}
          {store.canRestore && <button type="button" onClick={store.restore} className="rounded-full border border-line px-2.5 py-1 text-xs hover:border-white">Rétablir l’état précédent</button>}
        </div>
        <div className="space-y-2 text-[11px] text-mute">
          <p className="text-ink">Mémoire</p>
          <ul className="max-h-28 space-y-0.5 overflow-auto">{store.memory.slice(0, 6).map((e) => <li key={e.id}>{e.kind} · {e.summary}</li>)}</ul>
          {means.length > 0 && <p className="text-ink">Moyens</p>}
          <ul>{means.slice(0, 6).map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}
