import { describe, expect, it } from 'vitest';
import { runAgentLoop } from '@formule/contracts';
import { isolateGenerated } from '../src/semantic/isolate.js';
import { computePayload, dutiesFor, localPrograms } from '../src/semantic/roles.js';

describe('responsabilités génératives', () => {
  it('une demande simple n’ouvre pas les huit responsabilités', () => {
    const duties = dutiesFor({ objectives: 1, collections: 1, relations: 0, hasSimulation: false, hasPeriod: false, hasUnits: false });
    expect(duties.map((d) => d.id).sort()).toEqual(['compute', 'contradiction', 'intent', 'interface', 'material']);
    expect(JSON.stringify(duties)).not.toMatch(/rentabilit|finance|marketing/);
  });

  it('calcule sur plusieurs collections sans les fusionner', () => {
    const payload = computePayload([
      { queryId: 'q1', rows: [{ a: 1 }, { a: 2 }], fields: ['a'] },
      { queryId: 'q2', rows: [{ b: 3 }, { b: 4 }, { b: 5 }], fields: ['b'] },
    ], 'function total(input){ return input.collections.reduce((s,c)=>s+c.rows.length,0) }');
    const out = isolateGenerated('function total(input){ return input.collections.reduce((s,c)=>s+c.rows.length,0) }', payload);
    expect(out).toEqual({ kind: 'scalar', value: 5 });
    expect(payload).toMatchObject({ collections: [{ queryId: 'q1' }, { queryId: 'q2' }], rows: [{ a: 1 }, { a: 2 }] });
  });

  it('fabrique une décision et un potentiel mesurable', () => {
    const { decide, assess } = localPrograms([{ id: 'curseur', min: 0, max: 10, step: 1, default: 4 }]);
    const held = runAgentLoop({
      decide, assess, rows: [{ v: 1 }, { v: 2 }], variables: { curseur: 4 }, memory: [],
      bounds: [{ id: 'curseur', label: 'Curseur', min: 0, max: 10, step: 1, default: 4, unit: null }], ticks: 3,
    });
    expect(held.variables.curseur).toBe(4);
    expect(held.stopped).toBe('stable');
    const empty = runAgentLoop({
      decide: localPrograms([]).decide, rows: [], variables: {}, memory: [], bounds: [], ticks: 2,
    });
    expect(empty.stopped).toBe('deliberative');
    const blind = isolateGenerated(assess, { rows: [], total: 0 });
    const full = isolateGenerated(assess, { rows: [1, 2], total: 2 });
    expect(blind).toEqual({ kind: 'scalar', value: 1 });
    expect(full).toEqual({ kind: 'scalar', value: 0 });
  });
});
