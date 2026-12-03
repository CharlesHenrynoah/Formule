import { describe, expect, it } from 'vitest';
import { runAgentLoop, type AgentVariable } from '../src/agent-loop.js';

const cursor: AgentVariable = { id: 'curseur', label: 'Curseur', min: 0, max: 10, step: 1, default: 0, unit: null };

const step = 'function decide(input){ var n = Math.min(10, (input.variables.curseur || 0) + 1); return { note: "pas " + n, variables: { curseur: n }, memory: "pas " + n }; }';
const hold = 'function decide(input){ return { note: "tenu", variables: input.variables, memory: "tenu" }; }';

describe('boucle du micro-agent', () => {
  it('avance seule, sans nouveau prompt, puis s’arrête au budget', () => {
    const out = runAgentLoop({
      decide: step, rows: [{ v: 1 }, { v: 2 }], variables: { curseur: 0 }, memory: [], bounds: [cursor], ticks: 3,
    });
    expect(out.ticks).toBe(3);
    expect(out.stopped).toBe('budget');
    expect(out.variables.curseur).toBe(3);
    expect(out.notes).toEqual(['pas 1', 'pas 2', 'pas 3']);
    expect(out.memory[0]).toBe('pas 3');
  });

  it('s’arrête quand la décision ne change plus l’état', () => {
    const out = runAgentLoop({
      decide: hold, rows: [], variables: { curseur: 2 }, memory: [], bounds: [cursor], ticks: 4,
    });
    expect(out.stopped).toBe('stable');
    expect(out.ticks).toBe(2);
    expect(out.variables.curseur).toBe(2);
  });

  it('reprend depuis la variable déplacée par l’utilisateur', () => {
    const out = runAgentLoop({
      decide: step, rows: [], variables: { curseur: 7 }, memory: ['déjà'], bounds: [cursor], ticks: 2,
    });
    expect(out.variables.curseur).toBe(9);
    expect(out.memory).toContain('déjà');
  });

  it('sort d’une oscillation au lieu de tourner jusqu’au budget', () => {
    const flip = 'function decide(input){ var n = input.variables.curseur > 0 ? 0 : 1; return { note: "bascule " + n, variables: { curseur: n }, memory: "bascule" }; }';
    const out = runAgentLoop({
      decide: flip, rows: [{ v: 1 }], variables: { curseur: 0 }, memory: [], bounds: [cursor], ticks: 4,
    });
    expect(out.stopped).toBe('minimum');
    expect(out.ticks).toBeLessThan(4);
  });

  it('laisse le champ global changer le choix local', () => {
    const decide = 'function decide(){ return { options: [{ note: "local", variables: { curseur: 1 }, globalDelta: 3 }, { note: "commun", variables: { curseur: 4 }, globalDelta: -1 }] }; }';
    const assess = 'function assess(input){ return input.variables.curseur }';
    const alone = runAgentLoop({ decide, assess, rows: [], variables: { curseur: 0 }, memory: [], bounds: [cursor], ticks: 1, lambda: 0 });
    const pulled = runAgentLoop({ decide, assess, rows: [], variables: { curseur: 0 }, memory: [], bounds: [cursor], ticks: 1, lambda: 1, globalPull: 0 });
    expect(alone.variables.curseur).toBe(1);
    expect(pulled.variables.curseur).toBe(4);
  });

  it('demande une délibération sans exécuter quand la situation est inconnue', () => {
    const ask = 'function decide(){ return { deliberative: true } }';
    const out = runAgentLoop({ decide: ask, rows: [], variables: { curseur: 2 }, memory: ['souvenir'], bounds: [cursor], ticks: 3 });
    expect(out.stopped).toBe('deliberative');
    expect(out.ticks).toBe(0);
    expect(out.variables.curseur).toBe(2);
  });

  it('écarte une action interdite avant de l’exécuter, même si son potentiel local est nul', () => {
    const decide = 'function decide(){ return { options: [{ note: "interdite", variables: { curseur: 0 }, forbidden: true }, { note: "permise", variables: { curseur: 2 } }] }; }';
    const out = runAgentLoop({ decide, rows: [{ v: 1 }], variables: { curseur: 1 }, memory: [], bounds: [cursor], ticks: 1 });
    expect(out.notes[0]).toBe('permise');
    expect(out.variables.curseur).toBe(2);
  });

  it('refuse une fonction qui sort du bac et conserve l’état', () => {
    const out = runAgentLoop({
      decide: 'function steal(input){ return process.env }',
      rows: [], variables: { curseur: 1 }, memory: ['souvenir'], bounds: [cursor], ticks: 3,
    });
    expect(out.stopped).toBe('refused');
    expect(out.ticks).toBe(0);
    expect(out.variables.curseur).toBe(1);
    expect(out.memory).toEqual(['souvenir']);
  });
});
