import { describe, expect, it } from 'vitest';
import { normalizePeriod, resolvePeriodFields } from '../src/semantic/analytical.js';
import { datasetOf } from '../src/semantic/resolve.js';
import { bindClauses, eliminate } from '../src/semantic/points.js';
import type { ReqTemplate } from '../src/semantic/lexicon.js';
import type { Acquired } from '../src/discovery/catalog.js';

const markets = {
  observe_a: new Date().toISOString(),
  cryptos: [
    { nom: 'Bitcoin', capitalisation_eur: 1e12, volume_24h_eur: 4e10, variation_24h_pct: 2.1, variation_7d_pct: 5 },
    { nom: 'Ethereum', capitalisation_eur: 4e11, volume_24h_eur: 2e10, variation_24h_pct: -1.2, variation_7d_pct: 1 },
    { nom: 'Solana', capitalisation_eur: 8e10, volume_24h_eur: 5e9, variation_24h_pct: 4.5, variation_7d_pct: 8 },
  ],
};

function fakeAcq(raw: unknown): Acquired {
  return {
    queryId: 'q',
    ref: { serverId: 's', serverName: 'M', demo: true, tool: { name: 'list', description: '', permission: 'read', hint: '' } },
    envelope: { id: 'e', status: 'ok', observedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(), coverage: { complete: true }, source: { serverName: 'M', demo: true }, hash: 'h' },
    args: {},
    raw,
  } as Acquired;
}

const req = (p: Partial<ReqTemplate> & { id: string; label: string }): ReqTemplate => ({
  mandatory: true, tool: ['*'], view: 'kpi', title: p.label, ...p,
});

describe('période vs fenêtre de mesure', () => {
  it('normalizePeriod ignore « actuel »', () => {
    expect(normalizePeriod('actuel')).toBeUndefined();
    expect(normalizePeriod('current')).toBeUndefined();
  });

  it('resolvePeriodFields déplace 24 h hors des vues série', () => {
    expect(resolvePeriodFields('kpi', 'actuel')).toEqual({});
    expect(resolvePeriodFields('kpi', '24 heures')).toEqual({ measureWindow: '24 heures' });
    expect(resolvePeriodFields('ranking', '24 h')).toMatchObject({ measureWindow: expect.stringMatching(/24/) });
    expect(resolvePeriodFields('line', '30 jours')).toEqual({ period: '30 jours' });
  });

  it('eliminate ne tue pas un KPI snapshot pour period=24 heures sur une liste', () => {
    const ds = datasetOf(fakeAcq(markets));
    expect(eliminate(req({
      id: 'v', label: 'Volume 24h', view: 'kpi', period: '24 heures', measures: ['volume'],
    }), ds)).toBeNull();
    expect(eliminate(req({
      id: 'c', label: 'Cap cumulée', view: 'kpi', period: 'actuel', measures: ['capitalisation'],
    }), ds)).toBeNull();
  });

  it('bindClauses couvre cap / volume / top après démotion période', () => {
    const ds = datasetOf(fakeAcq(markets));
    const { period: _p, measureWindow } = resolvePeriodFields('kpi', '24 heures');
    const planned = bindClauses([
      req({ id: 'cap', label: 'Capitalisation cumulée', view: 'kpi', operation: 'sum', measures: ['capitalisation'] }),
      req({ id: 'vol', label: 'Volume sur 24 h', view: 'kpi', operation: 'sum', measures: ['volume'], measureWindow, period: undefined }),
      req({ id: 'top', label: 'Cinq meilleures performances', view: 'ranking', measures: ['performance'], limit: 5, label_: ['nom'], measureWindow, period: undefined }),
    ], new Map([['q', ds]]));
    expect(planned.map((p) => p.status)).toEqual(['covered', 'covered', 'covered']);
  });
});
