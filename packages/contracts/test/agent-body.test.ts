import { describe, expect, it } from 'vitest';
import { chooseOption, evaluateSituation, perceive, WINDOW_CAP } from '../src/agent-body.js';
import { runAgentLoop, type AgentVariable } from '../src/agent-loop.js';

const cursor: AgentVariable = { id: 'curseur', label: 'Curseur', min: 0, max: 10, step: 1, default: 0, unit: null };

describe('corps partagé', () => {
  it('annonce une fenêtre au lieu de couper 40 lignes en silence', () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({ v: i }));
    const seen = perceive(rows, 50);
    expect(seen.total).toBe(80);
    expect(seen.rows).toHaveLength(50);
    expect(seen.truncated).toBe(true);
    expect(perceive(rows, 9000).window).toBe(WINDOW_CAP);
  });

  it('choisit l’option au potentiel généré le plus bas', () => {
    const picked = chooseOption({ curseur: 0 }, [
      { note: 'loin', variables: { curseur: 9 } },
      { note: 'près', variables: { curseur: 1 } },
    ], (variables) => variables.curseur);
    expect(picked?.note).toBe('près');
  });

  it('la boucle compare plusieurs actions avant d’en exécuter une', () => {
    const decide = 'function decide(input){ return { options: [{ note: "loin", variables: { curseur: 9 } }, { note: "près", variables: { curseur: 1 } }] }; }';
    const assess = 'function assess(input){ return input.variables.curseur }';
    const out = runAgentLoop({
      decide, assess, rows: [{ v: 1 }], variables: { curseur: 0 }, memory: [], bounds: [cursor], ticks: 1,
    });
    expect(out.variables.curseur).toBe(1);
    expect(out.notes[0]).toBe('près');
  });

  it('reconnaît une fausse convergence et une oscillation', () => {
    const faux = evaluateSituation({ rows: 0, uncovered: 1, requirements: 2, stale: 0, notes: ['tenu'], stopped: 'stable' });
    expect(faux.falseConvergence).toBe(true);
    expect(faux.informational).toBe(1);
    const osc = evaluateSituation({
      rows: 4, uncovered: 0, requirements: 1, stale: 0,
      notes: ['a', 'b', 'a', 'b'], stopped: 'budget',
    });
    expect(osc.oscillation).toBe(true);
    expect(osc.falseConvergence).toBe(false);
  });

  it('n’ajoute pas la sécurité au potentiel', () => {
    const ok = evaluateSituation({ rows: 3, uncovered: 0, requirements: 1, stale: 0, notes: ['ok'], stopped: 'budget' });
    expect(ok.potential).toBe(0);
  });
});
