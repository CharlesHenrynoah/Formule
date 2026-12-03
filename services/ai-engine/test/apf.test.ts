import { describe, expect, it } from 'vitest';
import { expectedPotential, hierarchical, orient, potential, type FieldView } from '../src/semantic/apf.js';

function view(partial: Partial<FieldView> & Pick<FieldView, 'objectives'>): FieldView {
  return { steps: 0, maxSteps: 6, lastAction: null, lastU: null, ...partial };
}

describe('champ de potentiel', () => {
  it('préfère acquérir l’historique quand la donnée manque', () => {
    const field = view({ objectives: [{ id: 'o1', missing: true, failed: false, patterned: false }] });
    const useCurrent = expectedPotential(field, { action: 'compute', objectiveId: 'o1', source: 'function identite(rows){ return rows.length }', expect: 'scalar', needs: [] });
    const changeChart = expectedPotential(field, { action: 'design', objectiveId: 'o1', view: 'heatmap', queryId: 'q0', needs: [] });
    const abandon = expectedPotential(field, { action: 'stop', reason: 'abandonner' });
    const acquire = expectedPotential(field, { action: 'acquire', objectiveId: 'o1', toolHints: ['history'], purpose: 'historique', needs: [] });
    expect(acquire).toBeLessThan(changeChart);
    expect(acquire).toBeLessThan(abandon);
    expect(acquire).toBeLessThan(useCurrent);
    const choice = orient(field, { action: 'design', objectiveId: 'o1', view: 'heatmap', queryId: 'q0', needs: [] });
    expect(choice.keptProposal).toBe(false);
    expect(choice.decision.action).toBe('acquire');
  });

  it('après la lecture, une acquisition supplémentaire cède l’assemblage', () => {
    const field = view({ objectives: [{ id: 'o1', missing: false, failed: false, patterned: false }] });
    const choice = orient(field, { action: 'acquire', objectiveId: 'o1', toolHints: ['history'], purpose: 'encore', needs: [] });
    expect(choice.decision.action).toBe('assemble');
  });

  it('garde la conception proposée une fois la lecture faite', () => {
    const field = view({ objectives: [{ id: 'o1', missing: false, failed: false, patterned: false }] });
    const proposed = { action: 'design' as const, objectiveId: 'o1', view: 'heatmap', queryId: 'q1', source: 'function matrice(rows){ return [[1,0],[0,1]] }', needs: [] as string[] };
    const choice = orient(field, proposed);
    expect(choice.keptProposal).toBe(true);
    expect(choice.decision.action).toBe('design');
  });

  it('un agent localement satisfait reste tiré par le champ global', () => {
    const field = view({
      objectives: [
        { id: 'local', missing: false, failed: false, patterned: true },
        { id: 'autre', missing: true, failed: false, patterned: false },
      ],
    });
    const seul = hierarchical({ ...field, objectives: [field.objectives[0]!] }, 'local');
    expect(hierarchical(field, 'local')).toBeGreaterThan(seul);
  });

  it('réoriente vers l’objectif encore ouvert', () => {
    const field = view({
      objectives: [
        { id: 'fait', missing: false, failed: false, patterned: true },
        { id: 'ouvert', missing: true, failed: false, patterned: false },
      ],
    });
    const choice = orient(field, { action: 'acquire', objectiveId: 'fait', toolHints: ['deja'], purpose: 'répéter', needs: [] });
    expect(choice.decision.action).toBe('acquire');
    expect(choice.decision.action === 'acquire' && choice.decision.objectiveId).toBe('ouvert');
  });

  it('repousse une action répétée qui n’a pas baissé le potentiel', () => {
    const stuck = view({
      objectives: [{ id: 'o1', missing: false, failed: false, patterned: false }],
      lastAction: 'acquire',
      lastU: 1,
      steps: 2,
    });
    const again = expectedPotential(stuck, { action: 'acquire', objectiveId: 'o1', toolHints: [], purpose: '', needs: [] });
    const fresh = expectedPotential({ ...stuck, lastAction: null, lastU: null }, { action: 'acquire', objectiveId: 'o1', toolHints: [], purpose: '', needs: [] });
    expect(again).toBeGreaterThan(fresh);
  });

  it('conserve une proposition déjà proche du minimum', () => {
    const field = view({ objectives: [{ id: 'o1', missing: true, failed: false, patterned: false }] });
    const proposed = { action: 'acquire' as const, objectiveId: 'o1', toolHints: ['series'], purpose: 'série', needs: [] as string[] };
    const choice = orient(field, proposed);
    expect(choice.keptProposal).toBe(true);
    expect(choice.decision).toEqual(proposed);
  });
});
