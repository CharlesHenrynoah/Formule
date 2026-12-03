import { describe, expect, it } from 'vitest';
import { matrixInvariants, simulationPropagates } from '../src/evaluation/oracle.js';
import { parseDecision, steerResolution } from '../src/semantic/resolution.js';
import { isolateGenerated } from '../src/semantic/isolate.js';

describe('parcours décidé par l’agent', () => {
  it('refuse une action inconnue et une fonction qui sort du bac', () => {
    expect(parseDecision({ action: 'shell' })).toBeNull();
    expect(parseDecision({ action: 'compute', objectiveId: 'o1', source: 'function steal(rows){ return process.env }' })).toBeNull();
    expect(parseDecision({ action: 'assemble' })).toEqual({ action: 'assemble' });
  });

  it('remonte le graphe quand le calcul précède la donnée, puis accepte une autre méthode', async () => {
    const script = [
      { action: 'compute', objectiveId: 'o1', needs: ['data:o1'], source: 'function noop(rows){ return rows.length }', expect: 'scalar' },
      { action: 'acquire', objectiveId: 'o1', toolHints: ['read_history'], purpose: 'historique manquant', needs: [] },
      { action: 'compute', objectiveId: 'o1', needs: ['data:o1'], source: 'function breadth(rows){ return rows.length }', expect: 'scalar' },
    ];
    const result = await steerResolution({
      objectives: [{ id: 'o1', label: 'Largeur', acceptance: 'un nombre' }],
      decide: async () => script.shift() ?? { action: 'assemble' },
      onAcquire: async () => ({ ok: true, detail: 'lecture acceptée' }),
      onCompute: async (d) => {
        const out = isolateGenerated(d.source, [{ v: 1 }]);
        return out.kind === 'scalar' ? { ok: true, detail: 'fonction retenue' } : { ok: false, detail: out.kind };
      },
    });
    expect(result.notes[0]).toMatch(/en attente de data:o1/);
    expect(result.toolHints.get('o1')).toEqual(['read_history']);
    expect(result.compute.get('o1')).toContain('function breadth');
    expect(result.graph.some((n) => n.id === 'data:o1' && n.status === 'ready')).toBe(true);
  });

  it('une lecture qui échoue reste en échec dans le graphe', async () => {
    const result = await steerResolution({
      objectives: [{ id: 'o1', label: 'Prix' }],
      maxSteps: 1,
      decide: async () => ({ action: 'acquire', objectiveId: 'o1', toolHints: ['read_prices'], purpose: 'prix', needs: [] }),
      onAcquire: async () => ({ ok: false, detail: 'lecture échouée : timeout' }),
      onCompute: async () => ({ ok: true, detail: 'non appelé' }),
    });
    expect(result.graph.find((n) => n.kind === 'data')?.status).toBe('failed');
    expect(result.notes[0]).toMatch(/échouée/);
    expect(result.toolHints.has('o1')).toBe(false);
  });

  it('rejette une matrice asymétrique et une simulation insensible', () => {
    expect(matrixInvariants([[1, 0.2], [0.2, 1]], 'corrélation')).toBeNull();
    expect(matrixInvariants([[1, 0.9], [0.1, 1]], 'corrélation')).toMatch(/asymétrie/);
    const blind = 'function scen(input){ return 1 }';
    const live = 'function scen(input){ return input.params.capital * input.params.weight }';
    expect(simulationPropagates(blind, () => 1)).toBeNull();
    expect(simulationPropagates(live, () => 1)).toMatch(/ne modifient pas/);
    expect(simulationPropagates(live, (p) => p.capital * p.weight)).toBeNull();
  });
});
