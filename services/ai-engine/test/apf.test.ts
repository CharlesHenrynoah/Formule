import { describe, expect, it } from 'vitest';
import { confidence, diagnose, expectedPotential, fieldFromDuties, normalizeWeights, observeAfter, orient, potential, withProof, type FieldView } from '../src/semantic/apf.js';
import { assignment, dutiesFor } from '../src/semantic/roles.js';

const empty = (id: string): FieldView['objectives'][number] => ({ id, reads: [], satisfied: false });

function view(objectives: FieldView['objectives'], extra: Partial<FieldView> = {}): FieldView {
  return { objectives, steps: 0, maxSteps: 8, lastAction: null, lastU: null, ...extra };
}

describe('champ observé', () => {
  it('distingue une lecture réussie d’une matière exploitable', () => {
    const lu = view([{ id: 'o1', reads: [{ id: 'q1', ok: true, rows: 4, fields: 0 }], satisfied: false }]);
    const utile = view([{ id: 'o1', reads: [{ id: 'q1', ok: true, rows: 4, fields: 3 }], satisfied: false }]);
    expect(potential(lu)).toBeGreaterThan(potential(utile));
    expect(potential(lu)).toBeGreaterThan(0);
  });

  it('accepte plusieurs lectures pour le même objectif', () => {
    const field = view([{
      id: 'o1',
      reads: [
        { id: 'q1', ok: true, rows: 2, fields: 1 },
        { id: 'q2', ok: true, rows: 5, fields: 4 },
      ],
      satisfied: false,
    }]);
    expect(field.objectives[0]!.reads).toHaveLength(2);
    expect(potential(field)).toBeLessThan(potential(view([empty('o1')])));
  });

  it('refuse l’assemblage tant que la matière n’est pas exploitable', () => {
    const field = view([{ id: 'o1', reads: [{ id: 'q1', ok: true, rows: 3, fields: 0 }], satisfied: false }]);
    const choice = orient(field, [
      { action: 'assemble' },
      { action: 'acquire', objectiveId: 'o1', toolHints: ['series'], purpose: 'historique', needs: [] },
    ]);
    expect(expectedPotential(field, { action: 'assemble' })).toBe(Number.POSITIVE_INFINITY);
    expect(choice.decision?.action).toBe('acquire');
  });

  it('ne baisse pas le potentiel quand l’action échoue', () => {
    const before = view([empty('o1')]);
    const after = observeAfter(before, 'o1', { id: 'q1', ok: false, rows: 0, fields: 0 });
    expect(potential(after)).toBeGreaterThanOrEqual(potential(before));
  });

  it('compare les trajectoires reçues et n’en ajoute pas', () => {
    const field = view([empty('o1')]);
    const choice = orient(field, [
      { action: 'design', objectiveId: 'o1', view: 'table', queryId: 'q0', needs: [] },
      { action: 'acquire', objectiveId: 'o1', toolHints: ['history'], purpose: 'série', needs: [] },
    ]);
    expect(choice.decision?.action).toBe('acquire');
    expect(choice.line).toMatch(/parmi 1/);
  });

  it('une stagnation écarte la trajectoire répétée', () => {
    const base = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 2, fields: 2 }], satisfied: false }], { steps: 3 });
    const field = { ...base, lastAction: 'acquire', lastU: potential(base) };
    const again = expectedPotential(field, { action: 'acquire', objectiveId: 'o1', toolHints: [], purpose: '', needs: [] });
    const fresh = expectedPotential({ ...field, lastAction: null, lastU: null }, { action: 'acquire', objectiveId: 'o1', toolHints: [], purpose: '', needs: [] });
    expect(again).toBeGreaterThan(fresh);
    expect(diagnose([0.8, 0.8, 0.8])).toBe('stagnation');
    expect(diagnose([0.9, 0.4, 0.8, 0.3])).toBe('oscillation');
  });

  it('deux formes de mission produisent des champs différents, sans lire les mots du prompt', () => {
    const simple = dutiesFor({ objectives: 1, collections: 0, relations: 0, hasSimulation: false, hasPeriod: false, hasUnits: false });
    const wide = dutiesFor({ objectives: 3, collections: 2, relations: 1, hasSimulation: true, hasPeriod: true, hasUnits: true });
    const a = fieldFromDuties(simple);
    const b = fieldFromDuties(wide);
    expect(simple.map((d) => d.id)).not.toContain('forecast');
    expect(wide.map((d) => d.id)).toContain('forecast');
    expect(a.map((t) => t.id).sort().join(' ')).not.toBe(b.map((t) => t.id).sort().join(' '));
    expect(assignment(wide).contexts).toBe(1);
    expect(assignment(wide).duties.length).toBeGreaterThan(assignment(simple).duties.length);
  });

  it('estime la confiance d’après les lectures, pas avec une probabilité fixe', () => {
    const useful = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 4, fields: 3 }], satisfied: false }]);
    const failed = view([{ id: 'o1', reads: [{ id: 'q', ok: false, rows: 0, fields: 0 }, { id: 'q2', ok: false, rows: 0, fields: 0 }], satisfied: false }]);
    expect(confidence(useful, 'acquire')).toBeGreaterThan(confidence(failed, 'acquire'));
    expect(confidence(useful, 'acquire')).not.toBe(0.55);
  });

  it('une preuve ne satisfait pas une matière inexploitable', () => {
    const thin = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 4, fields: 0 }], satisfied: false }]);
    const rich = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 4, fields: 2 }], satisfied: false }]);
    expect(withProof(thin, 'o1', true).objectives[0]!.satisfied).toBe(false);
    expect(withProof(rich, 'o1', true).objectives[0]!.satisfied).toBe(true);
    expect(potential(withProof(rich, 'o1', true))).toBeLessThan(potential(rich));
  });

  it('compare une trajectoire composée et rejette celle qui saute une étape interdite', () => {
    const missing = view([empty('o1')]);
    const blocked = orient(missing, [
      { duty: 'Data Analyst', steps: [
        { action: 'acquire', objectiveId: 'o1', toolHints: ['series'], purpose: 'historique', needs: [] },
        { action: 'compute', objectiveId: 'o1', source: 'function somme(rows){ return rows.length }', expect: 'scalar', needs: [] },
      ] },
      { steps: [{ action: 'acquire', objectiveId: 'o1', toolHints: ['series'], purpose: 'historique', needs: [] }] },
    ]);
    expect(blocked.decision?.action).toBe('acquire');
    expect(blocked.rest).toHaveLength(0);
    const ready = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 3, fields: 2 }], satisfied: false }]);
    const composed = orient(ready, [
      { steps: [{ action: 'stop', reason: 'assez' }] },
      { duty: 'Data Analyst', steps: [
        { action: 'compute', objectiveId: 'o1', source: 'function somme(rows){ return rows.length }', expect: 'scalar', needs: [] },
        { action: 'assemble' },
      ] },
    ]);
    expect(composed.decision?.action).toBe('compute');
    expect(composed.rest.map((s) => s.action)).toEqual(['assemble']);
  });

  it('un coefficient ne peut pas annuler l’insatisfaction', () => {
    const weights = normalizeWeights([{ id: 'unsatisfied', weight: 0 }, { id: 'cost', weight: 1 }]);
    const unsatisfied = weights.find((t) => t.id === 'unsatisfied')!;
    expect(unsatisfied.weight).toBeGreaterThan(0);
    const open = view([empty('o1')]);
    const closed = view([{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 1, fields: 1 }], satisfied: true }]);
    expect(potential(open, weights)).toBeGreaterThan(potential(closed, weights));
  });

  it('refuse toute trajectoire interdite plutôt que d’en inventer une', () => {
    const choice = orient(view([empty('o1')]), [{ action: 'assemble' }]);
    expect(choice.decision).toBeNull();
  });
});
