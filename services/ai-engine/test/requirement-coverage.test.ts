import { describe, expect, it } from 'vitest';
import { datasetOf, resolveRequirement } from '../src/semantic/resolve.js';
import { bindClauses } from '../src/semantic/points.js';
import { objectiveKey, sealContract } from '../src/semantic/contract-guard.js';
import type { ReqTemplate } from '../src/semantic/lexicon.js';
import type { Acquired } from '../src/discovery/catalog.js';

const markets = {
  devise: 'EUR',
  cryptos: [
    { id: 'bitcoin', nom: 'Bitcoin', symbole: 'BTC', prix_eur: 90_000, capitalisation_eur: 1_800_000, variation_24h_pct: 3.2, volume_24h_eur: 40_000 },
    { id: 'ethereum', nom: 'Ethereum', symbole: 'ETH', prix_eur: 3_000, capitalisation_eur: 400_000, variation_24h_pct: -1.1, volume_24h_eur: 20_000 },
    { id: 'solana', nom: 'Solana', symbole: 'SOL', prix_eur: 140, capitalisation_eur: 60_000, variation_24h_pct: 5.0, volume_24h_eur: 8_000 },
    { id: 'xrp', nom: 'XRP', symbole: 'XRP', prix_eur: 0.5, capitalisation_eur: 30_000, variation_24h_pct: 0.4, volume_24h_eur: 3_000 },
  ],
};

function fakeAcq(raw: unknown, qid = 'q_markets'): Acquired {
  return {
    queryId: qid,
    ref: {
      serverId: 'any', serverName: 'AnyMarket', demo: true,
      tool: { name: 'list_markets', description: '', permission: 'read', hint: '', inputSchema: { type: 'object', properties: {} } },
    },
    envelope: { id: `env_${qid}`, status: 'ok', observedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(), coverage: { complete: true }, source: { serverName: 'AnyMarket', demo: true }, hash: 'h' },
    args: {},
    raw,
  } as Acquired;
}

const req = (p: Partial<ReqTemplate> & { id: string; label: string }): ReqTemplate => ({
  mandatory: true, tool: ['*'], view: 'kpi', title: p.label, ...p,
});

describe('couverture d’exigences multi-MCP (pas de special fournisseur)', () => {
  const ds = datasetOf(fakeAcq(markets));

  it('Top performances : measure=performance → variation_24h_pct + SORT/LIMIT', () => {
    const r = resolveRequirement(
      req({
        id: 'top5', label: 'Top 5 meilleures performances sur 24h', view: 'ranking',
        measures: ['performance'], limit: 5, order: 'desc',
        label_: ['nom', 'name'],
      }),
      ds, 'v_top', 'q_markets',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.view.kind).toBe('ranking');
    expect(String((r.view.bindings as { metric?: string }).metric)).toMatch(/variation/);
    expect(r.pipeline?.steps.some((s) => s.op === 'SORT')).toBe(true);
    expect(r.pipeline?.steps.some((s) => s.op === 'LIMIT')).toBe(true);
  });

  it('répartition : la fonction générée produit les parts, sans regrouper par nom', () => {
    const compute = `function parts(rows) {
      const result = { hausse: 0, baisse: 0, stable: 0, indisponible: 0 };
      for (const row of rows) {
        const change = row.variation_24h_pct;
        if (change == null || !Number.isFinite(change)) result.indisponible++;
        else if (change > 0) result.hausse++;
        else if (change < 0) result.baisse++;
        else result.stable++;
      }
      return Object.entries(result).filter(([, value]) => value > 0).map(([name, value]) => ({ name, value }));
    }`;
    const r = resolveRequirement(
      req({ id: 'breadth', label: 'Répartition des actifs en hausse et en baisse', view: 'donut', compute }),
      ds, 'v_breadth', 'q_markets',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.view.kind).toBe('donut');
    const b = r.view.bindings as { compute?: string; label: string };
    expect(b.compute).toContain('function parts');
    expect(b.label).toBe('name');
  });

  it('Proportion en hausse : ratio → FILTER+RATIO sans mesure inventée', () => {
    const r = resolveRequirement(
      req({
        id: 'up', label: 'Proportion des actifs en hausse sur 24h', view: 'kpi',
        operation: 'ratio', measures: ['proportion'], percent: true,
      }),
      ds, 'v_up', 'q_markets',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.view.kind).toBe('kpi');
    const agg = (r.view.bindings as { aggregate?: { agg?: string; where?: { op: string; value?: unknown }[]; percent?: boolean } }).aggregate;
    expect(agg?.agg).toBe('ratio');
    expect(agg?.percent).toBe(true);
    expect(agg?.where?.some((w) => w.op === 'gt' && w.value === 0)).toBe(true);
  });

  it('Dominance entité : ratio sur capitalisation + filtre entité', () => {
    const r = resolveRequirement(
      req({
        id: 'dom', label: 'Dominance mondiale du Bitcoin', view: 'kpi',
        operation: 'ratio', entities: ['Bitcoin'], measures: ['dominance'], percent: true,
      }),
      ds, 'v_dom', 'q_markets',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const agg = (r.view.bindings as { aggregate?: { measure?: string; where?: { op: string }[]; percent?: boolean } }).aggregate;
    expect(String(agg?.measure ?? '')).toMatch(/capitalisation|market/);
    expect(agg?.percent).toBe(true);
    expect(agg?.where?.length).toBeGreaterThan(0);
  });

  it('bindClauses couvre le trio sans laisser missing', () => {
    const sealed = sealContract(
      'Dashboard marché',
      [
        req({ id: 'dom', label: 'Dominance mondiale du Bitcoin', view: 'kpi', operation: 'ratio', entities: ['Bitcoin'], measures: ['dominance'], covers: ['Dominance mondiale du Bitcoin'] }),
        req({ id: 'up', label: 'Proportion des actifs en hausse sur 24h', view: 'kpi', operation: 'ratio', measures: ['proportion'], covers: ['Proportion des actifs en hausse'] }),
        req({ id: 'top', label: 'Top 5 meilleures performances sur 24h', view: 'ranking', measures: ['performance'], limit: 5, label_: ['nom'], covers: ['Top 5 meilleures performances'] }),
      ],
      ['Dominance mondiale du Bitcoin', 'Proportion des actifs en hausse', 'Top 5 meilleures performances'],
      { global: [], design: [], interactions: [], reliability: [] },
    );
    const planned = bindClauses(sealed.reqs, new Map([['q_markets', ds]]));
    expect(planned.every((p) => p.status === 'covered')).toBe(true);
    // Rebind mesure OK : empreinte d’intention inchangée.
    for (const p of planned) {
      expect(objectiveKey(p.tpl)).toBe(sealed.intentLock.get(p.tpl.id));
    }
  });
});
