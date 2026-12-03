/**
 * Catalogue graphique récupérable. Il propose des formes, il n'impose pas un métier.
 * Une forme n'a un composant que si le runtime sait la dessiner. Les autres restent nommées, sans substitut.
 */
import { norm, type ViewKind } from './lexicon.js';

export interface ChartFamily {
  id: number;
  section: string;
  family: string;
  question: string;
  forms: string[];
  aliases: string[];
}

const GEO = 'Visualisations géographiques et spatiales';
const STAT = 'Visualisations statistiques et scientifiques';
const SIM = 'Visualisations de simulation, prévision et optimisation';
const METIER = 'Visualisations métier';

export const CHART_FAMILIES: ChartFamily[] = [
  { id: 16, section: GEO, family: 'Cartographie', question: 'Où se situe le phénomène ?', aliases: ['carte', 'cartographie', 'territoire', 'localisation', 'spatial', 'pays', 'region'], forms: ['Choropleth map', 'Dot density map', 'Bubble map', 'Proportional symbol map', 'Hexbin map', 'Grid map', 'Tile map', 'Cartogram', 'Dorling cartogram', 'Bivariate map', 'Dasymetric map', 'Isoline map'] },
  { id: 17, section: GEO, family: 'Mobilité géographique', question: 'Comment les éléments se déplacent-ils ?', aliases: ['mobilite', 'deplacement', 'flux', 'trajet', 'migration', 'itineraire'], forms: ['Route map', 'Connection map', 'Arc map', 'Trajectory map', 'Migration map', 'Origin-destination map', 'Isochrone map', 'Transit map', 'Animated flow map', 'Vector field map'] },
  { id: 18, section: GEO, family: 'Topographie et espace 3D', question: "Comment les valeurs occupent-elles l'espace ?", aliases: ['topographie', 'relief', 'volume', '3d', 'nuage de points'], forms: ['Surface plot', 'Wireframe plot', 'Mesh plot', '3D scatterplot', '3D line plot', '3D bar chart', 'Voxel plot', 'Volume rendering', 'Isosurface plot', 'Terrain map', 'Extruded map', 'Point cloud', 'Contour surface', 'Slice plot'] },
  { id: 19, section: GEO, family: 'Espaces abstraits', question: 'Comment les états se répartissent-ils dans un espace mathématique ?', aliases: ['phase', 'attracteur', 'champ de potentiel', 'espace d etat', 'portrait de phase'], forms: ['Phase space plot', 'State space diagram', 'Potential field visualization', 'Vector field plot', 'Streamline plot', 'Quiver plot', 'Phase portrait', 'Bifurcation diagram', 'Attractor plot'] },
  { id: 20, section: STAT, family: 'Incertitude', question: 'Quelle confiance accorder au résultat ?', aliases: ['incertitude', 'confiance', 'intervalle', 'erreur', 'quantile'], forms: ['Error bar chart', 'Confidence band', 'Prediction interval chart', 'Fan chart', 'Gradient uncertainty plot', 'Quantile dotplot', 'Hypothetical outcome plot', 'Probability distribution chart', 'Uncertainty violin'] },
  { id: 21, section: STAT, family: 'Inférence statistique', question: 'Les résultats sont-ils significatifs ou compatibles avec un modèle ?', aliases: ['inference', 'significatif', 'residu', 'regression', 'coefficient'], forms: ['Forest plot', 'Funnel plot statistique', 'Coefficient plot', 'Q-Q plot', 'P-P plot', 'Probability plot', 'Residual plot', 'Leverage plot', "Cook's distance plot", 'Bootstrap distribution plot'] },
  { id: 22, section: STAT, family: 'Fiabilité et survie', question: 'Combien de temps le système reste-t-il fonctionnel ?', aliases: ['survie', 'fiabilite', 'duree de vie', 'panne', 'kaplan'], forms: ['Kaplan-Meier curve', 'Nelson-Aalen plot', 'Hazard function plot', 'Cumulative incidence curve', 'Weibull plot', 'Reliability curve', 'Bathtub curve', 'Life table'] },
  { id: 23, section: STAT, family: 'Qualité industrielle', question: 'Le processus est-il stable ?', aliases: ['qualite', 'controle', 'stabilite', 'procede', 'spc'], forms: ['SPC control chart', 'X-bar chart', 'R chart', 'S chart', 'I-MR chart', 'P chart', 'NP chart', 'C chart', 'U chart', 'CUSUM chart', 'EWMA chart', 'Process capability histogram'] },
  { id: 24, section: STAT, family: 'Analyse fréquentielle', question: 'Quelles fréquences composent le signal ?', aliases: ['frequence', 'spectre', 'signal', 'onde', 'autocorrelation'], forms: ['Spectrogram', 'Periodogram', 'Power spectral density plot', 'Frequency spectrum', 'Wavelet scalogram', 'Autocorrelation plot (ACF)', 'Partial autocorrelation plot (PACF)', 'Cepstrum', 'Oscillogram'] },
  { id: 25, section: STAT, family: 'Représentation scientifique spécialisée', question: 'Comment représenter des phénomènes physiques ou expérimentaux ?', aliases: ['experience', 'physique', 'reponse', 'bode', 'nyquist'], forms: ['Dose-response curve', 'Response surface plot', 'Interaction plot', 'Main effects plot', 'Bode plot', 'Nyquist plot', 'Smith chart', 'Rosette diagram', 'Stereonet', 'Phase diagram'] },
  { id: 26, section: SIM, family: 'Prévision', question: 'Que pourrait-il se passer ?', aliases: ['prevision', 'forecast', 'scenario', 'futur', 'extrapolation'], forms: ['Forecast chart', 'Scenario line chart', 'Forecast fan chart', 'Prediction ribbon', 'Trend extrapolation chart', 'Seasonal forecast chart', 'Forecast-versus-actual chart'] },
  { id: 27, section: SIM, family: 'Simulation probabiliste', question: 'Quels résultats peuvent émerger des hypothèses ?', aliases: ['simulation', 'monte carlo', 'hypothese', 'probabilite', 'spaghetti'], forms: ['Monte Carlo trajectory plot', 'Spaghetti plot', 'Simulation histogram', 'Simulation density plot', 'Percentile chart', 'Probability cone', 'Outcome distribution plot', 'Exceedance probability curve'] },
  { id: 28, section: SIM, family: 'Optimisation', question: "Quelle configuration maximise l'objectif ?", aliases: ['optimisation', 'pareto', 'compromis', 'frontiere', 'convergence'], forms: ['Pareto frontier', 'Efficient frontier', 'Fitness landscape', 'Objective function surface', 'Optimization convergence chart', 'Constraint feasibility map', 'Trade-off plot', 'Decision boundary plot'] },
  { id: 29, section: SIM, family: 'Sensibilité', question: 'Quelles variables influencent le plus le résultat ?', aliases: ['sensibilite', 'influence', 'tornado', 'sobol'], forms: ['Tornado diagram', 'Spider sensitivity chart', 'Sensitivity heatmap', 'One-way sensitivity plot', 'Two-way sensitivity plot', 'Sobol indices chart', 'Sensitivity surface'] },
  { id: 30, section: SIM, family: 'Décision et risque', question: 'Quelle option faut-il privilégier ?', aliases: ['decision', 'risque', 'option', 'arbre', 'matrice'], forms: ['Decision tree', 'Influence diagram', 'Risk matrix', 'Risk heatmap', 'Decision matrix', 'Payoff matrix', 'Expected utility plot', 'Scenario tree', 'Bow-tie diagram', 'Fault tree', 'Event tree'] },
  { id: 31, section: METIER, family: 'Marchés financiers', question: 'Comment le prix s’est-il négocié ?', aliases: ['marche', 'chandelier', 'bougie', 'cours', 'ohlc', 'candlestick'], forms: ['Candlestick chart', 'OHLC chart', 'Heikin-Ashi chart', 'Renko chart', 'Kagi chart', 'Point and figure chart', 'Range bar chart', 'Market depth chart', 'Volume profile', 'Footprint chart'] },
  { id: 32, section: METIER, family: 'Analyse financière', question: 'Comment le résultat financier évolue-t-il ?', aliases: ['drawdown', 'rendement', 'allocation', 'volatilite', 'yield'], forms: ['Equity curve', 'Drawdown chart', 'Underwater chart', 'Yield curve', 'Risk-return scatterplot', 'Contribution waterfall', 'Portfolio allocation chart', 'Rolling return chart', 'Rolling volatility chart', 'Cash flow chart', 'Budget-versus-actual chart'] },
  { id: 33, section: METIER, family: 'Planification', question: 'Dans quel ordre et à quelle date le travail avance-t-il ?', aliases: ['gantt', 'planification', 'jalon', 'chemin critique', 'roadmap'], forms: ['Gantt chart', 'PERT diagram', 'Critical path diagram', 'Milestone chart', 'Project roadmap', 'Swimlane timeline', 'Resource allocation chart', 'Time-location diagram'] },
  { id: 34, section: METIER, family: 'Pilotage Agile', question: 'Le flux de travail tient-il le rythme ?', aliases: ['agile', 'burndown', 'velocite', 'flux cumulatif', 'lead time'], forms: ['Burndown chart', 'Burnup chart', 'Cumulative flow diagram', 'Velocity chart', 'Lead time scatterplot', 'Cycle time distribution', 'Throughput chart', 'Work item aging chart', 'Earned value chart'] },
  { id: 35, section: METIER, family: 'Processus et organisation', question: 'Comment le travail circule-t-il ?', aliases: ['processus', 'bpmn', 'ishikawa', 'organisation', 'valeur'], forms: ['BPMN diagram', 'Swimlane diagram', 'Value stream map', 'SIPOC diagram', 'Process map', 'Ishikawa diagram', 'Causal loop diagram', 'Stock and flow diagram', 'State machine diagram', 'Sequence diagram'] },
  { id: 36, section: METIER, family: 'Acquisition et conversion', question: 'Où les parcours se perdent-ils ?', aliases: ['conversion', 'entonnoir', 'cohorte', 'retention', 'churn', 'funnel'], forms: ['Conversion funnel', 'Marketing funnel', 'Sales pipeline chart', 'Cohort retention heatmap', 'Customer journey map', 'Attribution flow diagram', 'Conversion path diagram', 'Retention curve', 'Churn curve', 'RFM matrix'] },
  { id: 37, section: METIER, family: 'Analyse comportementale', question: 'Que font les personnes sur l’interface ?', aliases: ['clic', 'parcours', 'segmentation', 'comportement', 'scroll'], forms: ['Click heatmap', 'Scroll heatmap', 'Attention heatmap', 'Session path diagram', 'User flow diagram', 'Behavioral cluster plot', 'Customer segmentation matrix', 'Loyalty matrix'] },
  { id: 38, section: METIER, family: 'Performance des modèles', question: 'Le modèle tient-il ses prédictions ?', aliases: ['roc', 'precision', 'apprentissage', 'confusion', 'calibration'], forms: ['ROC curve', 'Precision-recall curve', 'Learning curve', 'Training loss curve', 'Validation curve', 'Calibration curve', 'Lift chart', 'Gains chart', 'DET curve', 'Confusion matrix'] },
  { id: 39, section: METIER, family: 'Explicabilité des modèles', question: 'Quelles variables portent la prédiction ?', aliases: ['shap', 'importance', 'explication', 'dependance', 'contrefactuel'], forms: ['SHAP summary plot', 'SHAP waterfall', 'SHAP force plot', 'Feature importance chart', 'Partial dependence plot', 'ICE plot', 'ALE plot', 'LIME explanation chart', 'Counterfactual plot'] },
  { id: 40, section: METIER, family: 'Représentation des données IA', question: 'Comment les observations se regroupent-elles ?', aliases: ['embedding', 'cluster', 'acp', 'projection', 'attention', 'umap'], forms: ['PCA projection', 't-SNE plot', 'UMAP plot', 'Embedding map', 'Latent space visualization', 'Cluster map', 'Silhouette plot', 'Elbow plot', 'Scree plot', 'Attention matrix', 'Neural network diagram', 'Activation heatmap'] },
  { id: 41, section: METIER, family: 'Analyse sémantique', question: 'Quels termes et sujets structurent le corpus ?', aliases: ['mot', 'sujet', 'texte', 'semantique', 'cooccurrence'], forms: ['Word cloud', 'Word tree', 'Phrase net', 'Topic map', 'Semantic cluster map', 'Co-occurrence network', 'Topic evolution chart', 'Keyword frequency chart', 'Document similarity matrix', 'Term-document heatmap'] },
  { id: 42, section: METIER, family: 'Analyse linguistique', question: 'Comment le langage est-il organisé ?', aliases: ['sentiment', 'syntaxe', 'entite', 'linguistique', 'concordance'], forms: ['Sentiment chart', 'Sentiment timeline', 'Sentiment spectrum', 'Concordance visualization', 'Syntax tree', 'Dependency parse tree', 'Entity relationship graph'] },
];

const STOP = new Set(['les', 'des', 'une', 'que', 'qui', 'dans', 'pour', 'par', 'sur', 'avec', 'sans', 'plus', 'cette', 'cet', 'ces', 'son', 'ses', 'aux', 'the', 'and', 'for', 'how', 'what', 'quel', 'quelle', 'quels', 'quelles', 'comment', 'combien']);

function tokens(text: string): string[] {
  return norm(text).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
}

/** Composant réel. 3D, cartes et chandeliers ne sont pas déguisés en courbe ou en barre. */
export function componentFor(form: string): ViewKind | null {
  const n = norm(form);
  if (/\b3d\b|surface|wireframe|voxel|volume rendering|point cloud|terrain|cartogram|choropleth|isoline|candlestick|ohlc|heikin|renko|kagi/.test(n)) return null;
  if (/(^| )map$/.test(n) || n.includes(' map')) return null;
  if (n.includes('heatmap')) return 'heatmap';
  if (n.includes('histogram')) return 'histogram';
  if (n.includes('scatter')) return 'scatter';
  if (n === 'decision matrix' || n === 'payoff matrix') return 'table';
  if (n === 'life table') return 'table';
  if (n.includes('matrix')) return 'heatmap';
  if (n === 'tornado diagram') return 'bars';
  if (/(curve|line chart)$/.test(n)) return 'line';
  if (n === 'forecast chart' || n === 'trend extrapolation chart' || n === 'seasonal forecast chart' || n === 'forecast-versus-actual chart' || n === 'spaghetti plot') return 'line';
  return null;
}

interface Doc {
  family: ChartFamily;
  tokens: string[];
  tf: Map<string, number>;
}

const DOCS: Doc[] = CHART_FAMILIES.map((family) => {
  const list = tokens([family.section, family.family, family.question, family.aliases.join(' '), family.forms.join(' ')].join(' '));
  const tf = new Map<string, number>();
  for (const t of list) tf.set(t, (tf.get(t) ?? 0) + 1);
  return { family, tokens: list, tf };
});

const DF = new Map<string, number>();
for (const doc of DOCS) for (const t of new Set(doc.tokens)) DF.set(t, (DF.get(t) ?? 0) + 1);
const AVG = DOCS.reduce((s, d) => s + d.tokens.length, 0) / DOCS.length;
const N = DOCS.length;

function idf(term: string): number {
  const df = DF.get(term) ?? 0;
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

function scoreDoc(query: string[], doc: Doc): number {
  const k1 = 1.2;
  const b = 0.75;
  let score = 0;
  for (const term of query) {
    const f = doc.tf.get(term) ?? 0;
    if (!f) continue;
    const denom = f + k1 * (1 - b + b * doc.tokens.length / AVG);
    score += idf(term) * (f * (k1 + 1)) / denom;
  }
  return score;
}

export interface ChartFormHit {
  name: string;
  component: ViewKind | null;
  matched: boolean;
}

export interface ChartHit {
  id: number;
  section: string;
  family: string;
  question: string;
  score: number;
  forms: ChartFormHit[];
}

/** Retrouve les familles et les formes. N'invente pas de famille absente du catalogue. */
export function retrieveCharts(query: string, limit = 3): ChartHit[] {
  const q = tokens(query);
  if (!q.length) return [];
  return DOCS
    .map((doc) => ({ doc, score: scoreDoc(q, doc) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ doc, score }) => {
      const ranked = doc.family.forms.map((name) => {
        const words = tokens(name);
        const matched = words.some((w) => q.includes(w)) || q.join(' ').includes(norm(name));
        return { name, component: componentFor(name), matched };
      });
      const forms = ranked.some((f) => f.matched)
        ? [...ranked.filter((f) => f.matched), ...ranked.filter((f) => !f.matched)]
        : ranked;
      return { id: doc.family.id, section: doc.family.section, family: doc.family.family, question: doc.family.question, score, forms };
    });
}

/** Texte court pour le générateur. Les formes sans composant restent nommées. */
export function chartBrief(query: string): string {
  const hit = retrieveCharts(query, 1)[0];
  if (!hit) return '';
  const shown = hit.forms.slice(0, 4).map((f) => `${f.name} → ${f.component ?? 'aucun composant'}`);
  return `Catalogue graphique : ${hit.family} — ${hit.question} ${shown.join(' ; ')}. Ne substitue pas une forme sans composant.`;
}
