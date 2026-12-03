import { describe, expect, it } from 'vitest';
import { expectedPotential, type FieldView } from '../src/semantic/apf.js';
import { CHART_FAMILIES, chartBrief, componentFor, reflectForm, retrieveCharts } from '../src/semantic/chart-rag.js';

const ready: FieldView = {
  objectives: [{ id: 'o1', reads: [{ id: 'q', ok: true, rows: 4, fields: 2 }], satisfied: false }],
  steps: 0, maxSteps: 8, lastAction: null, lastU: null,
};

describe('catalogue graphique', () => {
  it('retrouve la cartographie à partir de la question, sans composant de carte', () => {
    const hit = retrieveCharts('Où se situe le phénomène ?')[0];
    expect(hit?.id).toBe(16);
    expect(hit?.forms[0]?.name).toBe('Choropleth map');
    expect(componentFor('Choropleth map')).toBeNull();
    expect(chartBrief('Où se situe le phénomène ?')).toMatch(/aucun composant/);
  });

  it('relie une courbe de survie à la courbe, et un chandelier à rien', () => {
    const life = retrieveCharts('courbe de Kaplan-Meier')[0];
    expect(life?.id).toBe(22);
    expect(life?.forms[0]).toMatchObject({ name: 'Kaplan-Meier curve', component: 'line', matched: true });
    const market = retrieveCharts('candlestick')[0];
    expect(market?.id).toBe(31);
    expect(componentFor('Candlestick chart')).toBeNull();
    expect(componentFor('3D scatterplot')).toBeNull();
  });

  it('choisit la prévision, l’histogramme de simulation et le tornado selon la demande', () => {
    expect(retrieveCharts('prévision saisonnière')[0]?.id).toBe(26);
    expect(componentFor('Seasonal forecast chart')).toBe('line');
    expect(retrieveCharts('simulation histogram')[0]?.forms[0]).toMatchObject({ component: 'histogram', matched: true });
    expect(retrieveCharts('quelles variables, diagramme tornado')[0]?.forms.find((f) => f.name === 'Tornado diagram')?.component).toBe('bars');
  });

  it('ne renvoie rien pour une demande sans forme graphique', () => {
    expect(retrieveCharts('liste des objets')).toEqual([]);
  });

  it('connaît les 42 structures et fait suivre la forme', () => {
    expect(CHART_FAMILIES).toHaveLength(42);
    const time = reflectForm('évolution quotidienne du nombre de clients');
    expect(time).toMatchObject({ id: 6, structure: 'x(t)', fits: ['line'] });
    const line = expectedPotential(ready, { action: 'design', objectiveId: 'o1', view: 'line', queryId: 'q', needs: [] }, undefined, time!.fits);
    const donut = expectedPotential(ready, { action: 'design', objectiveId: 'o1', view: 'donut', queryId: 'q', needs: [] }, undefined, time!.fits);
    expect(line).toBeLessThan(donut);
    const map = reflectForm('Où se situe le phénomène ?');
    expect(map?.fits).toBeNull();
    const fake = expectedPotential(ready, { action: 'design', objectiveId: 'o1', view: 'donut', queryId: 'q', needs: [] }, undefined, null);
    const table = expectedPotential(ready, { action: 'design', objectiveId: 'o1', view: 'table', queryId: 'q', needs: [] }, undefined, null);
    expect(table).toBeLessThan(fake);
  });

  it('range un exemple de tableau comme attracteur, pas comme écran', () => {
    const brief = chartBrief('analyse des avis clients et de leur sentiment');
    expect(brief).toMatch(/hypothèse/);
    expect(brief).toMatch(/Ne recopie pas/);
    expect(brief).not.toMatch(/xl:col-span|function Shell|Recharts/);
  });

  it('deux questions éloignées ne retrouvent pas la même famille', () => {
    const a = retrieveCharts('quelle confiance accorder au résultat')[0]?.id;
    const b = retrieveCharts('fréquences du signal et spectrogramme')[0]?.id;
    expect(a).toBe(20);
    expect(b).toBe(24);
  });
});
