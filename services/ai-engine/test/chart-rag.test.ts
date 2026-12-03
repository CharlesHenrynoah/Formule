import { describe, expect, it } from 'vitest';
import { chartBrief, componentFor, retrieveCharts } from '../src/semantic/chart-rag.js';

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

  it('deux questions éloignées ne retrouvent pas la même famille', () => {
    const a = retrieveCharts('quelle confiance accorder au résultat')[0]?.id;
    const b = retrieveCharts('fréquences du signal et spectrogramme')[0]?.id;
    expect(a).toBe(20);
    expect(b).toBe(24);
  });
});
