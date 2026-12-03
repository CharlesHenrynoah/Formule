import { describe, expect, it } from 'vitest';
import type { Acquired } from '../src/discovery/catalog.js';
import { reqDataShape } from '../src/semantic/acquire-plan.js';
import { assertIntentIntact, sealContract } from '../src/semantic/contract-guard.js';
import { isolateGenerated } from '../src/semantic/isolate.js';
import type { ReqTemplate } from '../src/semantic/lexicon.js';
import { applyPattern, buildMaterial, sufficiency } from '../src/semantic/material.js';
import { parseDecision, steerResolution } from '../src/semantic/resolution.js';
import { datasetOf } from '../src/semantic/resolve.js';

const req = (p: Partial<ReqTemplate> & { id: string; label: string }): ReqTemplate => ({
  mandatory: true, tool: ['*'], view: 'kpi', title: p.label, acceptance: 'valeur observée', ...p,
});

function acq(queryId: string, serverId: string, tool: string, raw: unknown, status: 'ok' | 'error' = 'ok'): Acquired {
  return {
    queryId,
    ref: {
      serverId, serverName: serverId, demo: false,
      tool: { name: tool, description: '', permission: 'read', hint: '', inputSchema: { type: 'object', properties: {} } },
    },
    args: {},
    envelope: {
      id: `env_${queryId}`, status, observedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(),
      coverage: { complete: true }, source: { serverName: serverId, demo: false }, hash: queryId,
    },
    raw,
  };
}

describe('matière avant patron', () => {
  it('ne laisse pas la vue choisir la source', () => {
    const ranking = req({ id: 'r1', label: 'historique des prix sur 30 jours', view: 'ranking', visualization: 'ranking', period: '30 jours' });
    expect(reqDataShape(ranking, 'view')).toBe('snapshot');
    expect(reqDataShape(ranking, 'intention')).toBe('series');
  });

  it('refuse un patron tant que la lecture n’est pas réalisée, puis accepte une autre stratégie', async () => {
    const script = [
      { action: 'design', objectiveId: 'o1', view: 'bars', queryId: 'q1', needs: [] },
      { action: 'acquire', objectiveId: 'o1', toolHints: ['read_a'], purpose: 'premier essai', needs: [] },
      { action: 'assemble' },
      { action: 'acquire', objectiveId: 'o1', toolHints: ['read_b'], purpose: 'autre outil', needs: [] },
      { action: 'design', objectiveId: 'o1', view: 'bars', queryId: 'q1', measure: 'price', needs: [] },
      { action: 'assemble' },
    ];
    const reads: string[] = [];
    let realized = false;
    const result = await steerResolution({
      objectives: [{ id: 'o1', label: 'Prix', acceptance: 'valeur observée' }],
      maxSteps: 6,
      decide: async () => script.shift() ?? { action: 'stop', reason: 'fin' },
      onAcquire: async (d) => {
        reads.push(d.toolHints[0] ?? '');
        if (d.toolHints[0] === 'read_a') return { ok: false, detail: 'lecture échouée : vide' };
        realized = true;
        return { ok: true, detail: 'lu read_b : 2 ligne(s)' };
      },
      onCompute: async () => ({ ok: true, detail: 'non' }),
      onDesign: async () => (realized ? { ok: true, detail: 'patron bars sur q1' } : { ok: false, detail: 'pas de lecture' }),
      onAssemble: async () => (realized ? { ok: true, detail: 'matière suffisante' } : { ok: false, detail: 'matière insuffisante' }),
    });
    expect(result.notes[0]).toMatch(/aucune lecture réalisée/);
    expect(reads).toEqual(['read_a', 'read_b']);
    expect(result.notes.some((n) => /insuffisante/.test(n))).toBe(true);
    expect(result.patterns.get('o1')?.view).toBe('bars');
    expect(result.graph.find((n) => n.id === 'data:o1')?.status).toBe('ready');
  });

  it('partage l’espace de deux lectures sans les réduire', () => {
    const left = datasetOf(acq('q1', 'mcp_a', 'list_a', [{ symbol: 'A', price: 1 }, { symbol: 'B', price: 2 }]));
    const right = datasetOf(acq('q2', 'mcp_b', 'list_b', [{ symbol: 'A', price: 3 }, { symbol: 'C', price: 4 }, { symbol: 'D', price: 5 }]));
    const space = buildMaterial(new Map([['q1', left], ['q2', right]]), new Map([['o1', 'q1'], ['o2', 'q2']]));
    expect(space.collections.map((c) => c.rowCount).sort()).toEqual([2, 3]);
    expect(space.collections.map((c) => c.serverId).sort()).toEqual(['mcp_a', 'mcp_b']);
    expect(space.relations.some((r) => r.on.includes('symbol') && r.on.includes('price'))).toBe(true);
    expect(space.collections.every((c) => c.provenance.startsWith('env_'))).toBe(true);
    const gate = sufficiency([
      req({ id: 'o1', label: 'Gauche' }),
      req({ id: 'o2', label: 'Droite' }),
      req({ id: 'o3', label: 'Absente' }),
    ], space);
    expect(gate.ok).toBe(false);
    expect(gate.gaps.join(' ')).toMatch(/Absente/);
  });

  it('une modification de patron attend une lecture complémentaire', async () => {
    const script = [
      { action: 'acquire', objectiveId: 'o1', toolHints: ['base'], purpose: 'base', needs: [] },
      { action: 'design', objectiveId: 'o1', view: 'line', queryId: 'q1', needs: ['data:o2'] },
      { action: 'acquire', objectiveId: 'o2', toolHints: ['complement'], purpose: 'complément', needs: [] },
      { action: 'design', objectiveId: 'o1', view: 'heatmap', queryId: 'q1', needs: ['data:o2'] },
    ];
    const result = await steerResolution({
      objectives: [{ id: 'o1', label: 'Base' }, { id: 'o2', label: 'Complément' }],
      maxSteps: 6,
      decide: async () => script.shift() ?? { action: 'assemble' },
      onAcquire: async () => ({ ok: true, detail: 'lu' }),
      onCompute: async () => ({ ok: true, detail: 'non' }),
    });
    expect(result.notes[1]).toMatch(/en attente de data:o2/);
    expect(result.patterns.get('o1')?.view).toBe('heatmap');
  });

  it('exécute une fonction générée sur les lignes lues, sans règle métier du moteur', () => {
    const rows = [{ symbol: 'A', price: 2 }, { symbol: 'B', price: 4 }];
    const source = 'function ecart(rows){ const xs = rows.map(function(r){ return r.price }); const m = xs.reduce(function(a,b){ return a+b },0)/xs.length; return xs.reduce(function(a,b){ return a+(b-m)*(b-m) },0)/xs.length }';
    expect(parseDecision({ action: 'design', objectiveId: 'o1', view: 'kpi', queryId: 'q1', source, needs: [] })?.action).toBe('design');
    const out = isolateGenerated(source, rows);
    expect(out.kind).toBe('scalar');
    if (out.kind === 'scalar') expect(out.value).toBe(1);
    const next = applyPattern(req({ id: 'o1', label: 'Dispersion', entities: ['Alpha'] }), { view: 'kpi', queryId: 'q1', compute: source, measure: 'price' });
    expect(next.compute).toContain('function ecart');
    expect(next.acceptance).toBe('valeur observée');
    expect(next.entities).toEqual(['Alpha']);
  });

  it('protège l’objectif quand le patron change', () => {
    const base = req({ id: 'o1', label: 'Prix Alpha', entities: ['Alpha'], period: '30 jours', acceptance: 'prix observé' });
    const sealed = sealContract('Prix Alpha sur 30 jours', [base], ['Prix Alpha'], { global: [], design: [], interactions: [], reliability: [] });
    const next = applyPattern(sealed.reqs[0]!, { view: 'heatmap', queryId: 'q1', measure: 'price' });
    expect(assertIntentIntact(sealed, [next])).toEqual([]);
    expect(next.view).toBe('heatmap');
    expect(assertIntentIntact(sealed, [{ ...next, acceptance: 'autre critère' }]).some((e) => /objectif|altéré|critère/i.test(e))).toBe(true);
  });
});
