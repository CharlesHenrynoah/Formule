import { describe, expect, it } from 'vitest';
import { groupsFromCompute, runPure } from '../src/sandbox.js';

const breadth = `function breadth(rows) {
  const result = { hausse: 0, baisse: 0, stable: 0, indisponible: 0 };
  for (const row of rows) {
    const change = row.variation;
    if (change == null || !Number.isFinite(change)) result.indisponible++;
    else if (change > 0) result.hausse++;
    else if (change < 0) result.baisse++;
    else result.stable++;
  }
  return Object.entries(result).map(([name, value]) => ({ name, value }));
}`;

describe('sandbox — logique générée', () => {
  it('exécute une fonction pure et compte les signes', () => {
    const groups = groupsFromCompute(breadth, [
      { variation: 2 }, { variation: -1 }, { variation: 0 }, { variation: null },
    ]);
    expect(groups.groups.map((g) => [g.label, g.value])).toEqual([
      ['hausse', 1], ['baisse', 1], ['stable', 1], ['indisponible', 1],
    ]);
    expect(groups.total).toBe(4);
  });

  it('refuse un accès hors bac à sable', () => {
    expect(() => runPure('function steal(rows) { return process.env }', [])).toThrow(/sandbox/);
  });
});
