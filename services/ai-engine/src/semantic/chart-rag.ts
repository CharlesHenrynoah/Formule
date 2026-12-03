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

export interface Symbol {
  /** Ce que la forme révèle. Ce n'est pas un composant. */
  reveals: string;
  structure: string;
  example: string;
  /** Vues honnêtes. null : le runtime ne sait pas porter cette structure. */
  fits: ViewKind[] | null;
}

const BASE = 'Visualisations décisionnelles élémentaires';
const STRUCT = 'Visualisations structurelles et multidimensionnelles';
const GEO = 'Visualisations géographiques et spatiales';
const STAT = 'Visualisations statistiques et scientifiques';
const SIM = 'Visualisations de simulation, prévision et optimisation';
const METIER = 'Visualisations métier';

export const CHART_FAMILIES: ChartFamily[] = [
  { id: 1, section: BASE, family: 'Indicateurs', question: 'Quelle est la situation, en une mesure lisible ?', aliases: ['indicateur', 'kpi', 'chiffre', 'taux', 'jauge'], forms: ['KPI', 'Sparkline', 'Bullet chart', 'Gauge'] },
  { id: 2, section: BASE, family: 'Comparaison', question: 'Quelles quantités diffèrent sur une échelle commune ?', aliases: ['comparaison', 'comparer', 'difference', 'echelle'], forms: ['Grouped bar chart', 'Dot plot', 'Dumbbell chart'] },
  { id: 3, section: BASE, family: 'Classement', question: 'Quel est l’ordre selon un critère ?', aliases: ['classement', 'top', 'ordre', 'palmares'], forms: ['Ranked bar chart', 'Bump chart', 'Slope chart'] },
  { id: 4, section: BASE, family: 'Composition', question: 'De quelles parties un ensemble est-il fait ?', aliases: ['composition', 'repartition', 'part', 'camembert'], forms: ['Donut chart', 'Stacked bar chart', 'Treemap'] },
  { id: 5, section: BASE, family: 'Écart et variation', question: 'Quelle distance sépare deux états, et qu’est-ce qui l’explique ?', aliases: ['ecart', 'variation', 'delta', 'contribution'], forms: ['Diverging bar chart', 'Waterfall chart'] },
  { id: 6, section: BASE, family: 'Temporalité', question: 'Comment une variable se transforme-t-elle au cours du temps ?', aliases: ['temporalite', 'evolution', 'tendance', 'historique', 'quotidien', 'temps'], forms: ['Line chart', 'Area chart'] },
  { id: 7, section: BASE, family: 'Distribution statistique', question: 'Comment les valeurs se dispersent-elles ?', aliases: ['distribution', 'dispersion', 'histogramme', 'densite'], forms: ['Histogram', 'Box plot', 'Violin plot'] },
  { id: 8, section: BASE, family: 'Relation et corrélation', question: 'Comment plusieurs variables évoluent-elles ensemble ?', aliases: ['relation', 'correlation', 'nuage', 'conjoint'], forms: ['Scatterplot', 'Bubble chart'] },
  { id: 9, section: BASE, family: 'Tableaux et matrices', question: 'Que donne le croisement de deux dimensions ?', aliases: ['tableau', 'matrice', 'lignes', 'colonnes', 'croise'], forms: ['Table', 'Heatmap'] },
  { id: 10, section: STRUCT, family: 'Hiérarchie', question: 'Quels éléments sont emboîtés ?', aliases: ['hierarchie', 'arbre', 'emboite', 'parent'], forms: ['Tree', 'Sunburst', 'Treemap'] },
  { id: 11, section: STRUCT, family: 'Flux et transferts', question: 'Comment une quantité circule-t-elle ?', aliases: ['flux', 'transfert', 'sankey', 'circulation'], forms: ['Sankey diagram', 'Alluvial diagram', 'Chord diagram'] },
  { id: 12, section: STRUCT, family: 'Réseaux', question: 'Qui est connecté à qui, et qui est central ?', aliases: ['reseau', 'connexion', 'noeud', 'dependance', 'centralite'], forms: ['Node-link diagram', 'Adjacency matrix', 'Arc diagram'] },
  { id: 13, section: STRUCT, family: 'Ensembles et intersections', question: 'Qu’est-ce qui est commun ou exclusif ?', aliases: ['intersection', 'ensemble', 'venn', 'commun'], forms: ['Venn diagram', 'UpSet plot', 'Euler diagram'] },
  { id: 14, section: STRUCT, family: 'Multidimensionnel', question: 'Comment comparer plusieurs caractéristiques à la fois ?', aliases: ['multidimensionnel', 'proprietes', 'radar', 'parallele'], forms: ['Parallel coordinates', 'Radar chart', 'Scatterplot matrix'] },
  { id: 15, section: STRUCT, family: 'Cyclicité et périodicité', question: 'Qu’est-ce qui se répète selon un rythme ?', aliases: ['cycle', 'periode', 'saison', 'heure', 'jour'], forms: ['Radial heatmap', 'Calendar heatmap', 'Seasonal plot'] },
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
  { id: 26, section: SIM, family: 'Prévision', question: 'Que pourrait-il se passer ?', aliases: ['prevision', 'forecast', 'scenario', 'futur', 'extrapolation', 'saisonniere'], forms: ['Forecast chart', 'Scenario line chart', 'Forecast fan chart', 'Prediction ribbon', 'Trend extrapolation chart', 'Seasonal forecast chart', 'Forecast-versus-actual chart'] },
  { id: 27, section: SIM, family: 'Simulation probabiliste', question: 'Quels résultats peuvent émerger des hypothèses ?', aliases: ['simulation', 'monte carlo', 'hypothese', 'probabilite', 'spaghetti'], forms: ['Monte Carlo trajectory plot', 'Spaghetti plot', 'Simulation histogram', 'Simulation density plot', 'Percentile chart', 'Probability cone', 'Outcome distribution plot', 'Exceedance probability curve'] },
  { id: 28, section: SIM, family: 'Optimisation', question: "Quelle configuration maximise l'objectif ?", aliases: ['optimisation', 'pareto', 'compromis', 'frontiere', 'convergence'], forms: ['Pareto frontier', 'Efficient frontier', 'Fitness landscape', 'Objective function surface', 'Optimization convergence chart', 'Constraint feasibility map', 'Trade-off plot', 'Decision boundary plot'] },
  { id: 29, section: SIM, family: 'Sensibilité', question: 'Quelles variables influencent le plus le résultat ?', aliases: ['sensibilite', 'influence', 'tornado', 'sobol'], forms: ['Tornado diagram', 'Spider sensitivity chart', 'Sensitivity heatmap', 'One-way sensitivity plot', 'Two-way sensitivity plot', 'Sobol indices chart', 'Sensitivity surface'] },
  { id: 30, section: SIM, family: 'Décision et risque', question: 'Quelle option faut-il privilégier ?', aliases: ['decision', 'risque', 'option', 'arbre', 'matrice'], forms: ['Decision tree', 'Influence diagram', 'Risk matrix', 'Risk heatmap', 'Decision matrix', 'Payoff matrix', 'Expected utility plot', 'Scenario tree', 'Bow-tie diagram', 'Fault tree', 'Event tree'] },
  { id: 31, section: METIER, family: 'Marchés financiers', question: 'Comment bougent les prix, les volumes et la liquidité ?', aliases: ['marche', 'chandelier', 'bougie', 'cours', 'ohlc', 'candlestick', 'bitcoin'], forms: ['Candlestick chart', 'OHLC chart', 'Heikin-Ashi chart', 'Renko chart', 'Kagi chart', 'Point and figure chart', 'Range bar chart', 'Market depth chart', 'Volume profile', 'Footprint chart'] },
  { id: 32, section: METIER, family: 'Analyse financière', question: 'Quels sont le rendement, la perte et le risque ?', aliases: ['drawdown', 'rendement', 'allocation', 'volatilite', 'yield', 'portefeuille'], forms: ['Equity curve', 'Drawdown chart', 'Underwater chart', 'Yield curve', 'Risk-return scatterplot', 'Contribution waterfall', 'Portfolio allocation chart', 'Rolling return chart', 'Rolling volatility chart', 'Cash flow chart', 'Budget-versus-actual chart'] },
  { id: 33, section: METIER, family: 'Planification', question: 'Quel est l’ordre des tâches, avec leurs durées et leurs dépendances ?', aliases: ['gantt', 'planification', 'jalon', 'chemin critique', 'roadmap', 'pert'], forms: ['Gantt chart', 'PERT diagram', 'Critical path diagram', 'Milestone chart', 'Project roadmap', 'Swimlane timeline', 'Resource allocation chart', 'Time-location diagram'] },
  { id: 34, section: METIER, family: 'Pilotage Agile', question: 'Le travail entre, avance et sort-il au rythme prévu ?', aliases: ['agile', 'burndown', 'velocite', 'flux cumulatif', 'lead time', 'backlog'], forms: ['Burndown chart', 'Burnup chart', 'Cumulative flow diagram', 'Velocity chart', 'Lead time scatterplot', 'Cycle time distribution', 'Throughput chart', 'Work item aging chart', 'Earned value chart'] },
  { id: 35, section: METIER, family: 'Processus et organisation', question: 'Quelle opération suit quel événement, et qui en répond ?', aliases: ['processus', 'bpmn', 'ishikawa', 'organisation', 'facture'], forms: ['BPMN diagram', 'Swimlane diagram', 'Value stream map', 'SIPOC diagram', 'Process map', 'Ishikawa diagram', 'Causal loop diagram', 'Stock and flow diagram', 'State machine diagram', 'Sequence diagram'] },
  { id: 36, section: METIER, family: 'Acquisition et conversion', question: 'Comment une population passe-t-elle d’une étape à la suivante ?', aliases: ['conversion', 'entonnoir', 'cohorte', 'retention', 'churn', 'funnel'], forms: ['Conversion funnel', 'Marketing funnel', 'Sales pipeline chart', 'Cohort retention heatmap', 'Customer journey map', 'Attribution flow diagram', 'Conversion path diagram', 'Retention curve', 'Churn curve', 'RFM matrix'] },
  { id: 37, section: METIER, family: 'Analyse comportementale', question: 'Où les personnes abandonnent-elles un parcours ?', aliases: ['clic', 'parcours', 'segmentation', 'comportement', 'scroll', 'inscription'], forms: ['Click heatmap', 'Scroll heatmap', 'Attention heatmap', 'Session path diagram', 'User flow diagram', 'Behavioral cluster plot', 'Customer segmentation matrix', 'Loyalty matrix'] },
  { id: 38, section: METIER, family: 'Performance des modèles', question: 'Les prédictions tiennent-elles sur des cas inédits ?', aliases: ['roc', 'precision', 'apprentissage', 'confusion', 'calibration', 'classificateur'], forms: ['ROC curve', 'Precision-recall curve', 'Learning curve', 'Training loss curve', 'Validation curve', 'Calibration curve', 'Lift chart', 'Gains chart', 'DET curve', 'Confusion matrix'] },
  { id: 39, section: METIER, family: 'Explicabilité des modèles', question: 'Quelles caractéristiques portent la prédiction ?', aliases: ['shap', 'importance', 'explication', 'dependance', 'logement'], forms: ['SHAP summary plot', 'SHAP waterfall', 'SHAP force plot', 'Feature importance chart', 'Partial dependence plot', 'ICE plot', 'ALE plot', 'LIME explanation chart', 'Counterfactual plot'] },
  { id: 40, section: METIER, family: 'Représentation des données IA', question: 'Quelles observations se ressemblent dans un espace réduit ?', aliases: ['embedding', 'cluster', 'acp', 'projection', 'attention', 'umap', 'latent'], forms: ['PCA projection', 't-SNE plot', 'UMAP plot', 'Embedding map', 'Latent space visualization', 'Cluster map', 'Silhouette plot', 'Elbow plot', 'Scree plot', 'Attention matrix', 'Neural network diagram', 'Activation heatmap'] },
  { id: 41, section: METIER, family: 'Analyse sémantique', question: 'Quels concepts et quelles proximités structurent les textes ?', aliases: ['mot', 'sujet', 'texte', 'semantique', 'cooccurrence', 'avis'], forms: ['Word cloud', 'Word tree', 'Phrase net', 'Topic map', 'Semantic cluster map', 'Co-occurrence network', 'Topic evolution chart', 'Keyword frequency chart', 'Document similarity matrix', 'Term-document heatmap'] },
  { id: 42, section: METIER, family: 'Analyse linguistique', question: 'Comment les mots, le ton et la syntaxe s’organisent-ils ?', aliases: ['sentiment', 'syntaxe', 'entite', 'linguistique', 'concordance'], forms: ['Sentiment chart', 'Sentiment timeline', 'Sentiment spectrum', 'Concordance visualization', 'Syntax tree', 'Dependency parse tree', 'Entity relationship graph'] },
];

/** Structure symbolique. La forme en découle. Le métier n'est pas une règle du moteur. */
export const SYMBOLS: Record<number, Symbol> = {
  1: { reveals: 'une situation comprimée', structure: 'valeur → état', example: 'un taux ou une progression vers un objectif', fits: ['kpi'] },
  2: { reveals: 'des différences', structure: 'A ↔ B ↔ C', example: 'comparer cinq quantités sur une même échelle', fits: ['bars'] },
  3: { reveals: 'un ordre', structure: 'A > B > C', example: 'les dix éléments les plus élevés selon un critère', fits: ['ranking', 'bars'] },
  4: { reveals: 'une constitution', structure: 'Total = A + B + C', example: 'la répartition d’un ensemble entre ses parties', fits: ['donut'] },
  5: { reveals: 'une distance entre deux états', structure: 'Δ = B − A', example: 'ce qui explique un écart entre deux périodes', fits: ['bars'] },
  6: { reveals: 'une évolution', structure: 'x(t)', example: 'l’évolution quotidienne d’un dénombrement', fits: ['line'] },
  7: { reveals: 'la dispersion', structure: 'population → densité', example: 'la distribution des délais plutôt que leur seule moyenne', fits: ['histogram'] },
  8: { reveals: 'une co-variation, pas une cause', structure: 'X ↔ Y', example: 'deux mesures observées ensemble', fits: ['scatter'] },
  9: { reveals: 'des relations croisées', structure: 'lignes × colonnes', example: 'une mesure pour chaque couple de deux dimensions', fits: ['table', 'heatmap'] },
  10: { reveals: 'des emboîtements', structure: 'arbre et sous-arbres', example: 'des ensembles contenus les uns dans les autres', fits: null },
  11: { reveals: 'une circulation', structure: 'source → transformation → destination', example: 'une quantité qui se divise puis se rassemble', fits: null },
  12: { reveals: 'des connexions', structure: 'nœuds + connexions', example: 'des dépendances et des éléments centraux', fits: null },
  13: { reveals: 'le commun et l’exclusif', structure: 'A ∩ B ∩ C', example: 'des éléments présents dans plusieurs populations', fits: null },
  14: { reveals: 'plusieurs caractéristiques à la fois', structure: 'objet = vecteur de propriétés', example: 'comparer selon plus de deux mesures à la fois', fits: ['scatter'] },
  15: { reveals: 'un rythme', structure: 'répétition → cycle', example: 'une intensité selon l’heure et le jour', fits: ['heatmap'] },
  16: { reveals: 'une position sur un territoire', structure: 'localisation → mesure', example: 'une mesure par région', fits: null },
  17: { reveals: 'un déplacement', structure: 'origine → trajectoire → destination', example: 'des trajets entre des lieux', fits: null },
  18: { reveals: 'un volume', structure: 'X × Y × Z', example: 'une valeur selon la position et la profondeur', fits: null },
  19: { reveals: 'un état dans un espace construit', structure: 'état → position → trajectoire', example: 'des attracteurs et des trajectoires décisionnelles', fits: null },
  20: { reveals: 'le plausible autour d’une estimation', structure: 'estimation + incertitude', example: 'une prévision accompagnée d’un intervalle', fits: ['line'] },
  21: { reveals: 'ce qu’un échantillon autorise à conclure', structure: 'échantillon → estimation → conclusion', example: 'un effet détectable ou non', fits: ['scatter'] },
  22: { reveals: 'le temps avant un événement', structure: 'durée → probabilité de survie', example: 'la probabilité d’être encore en fonction après une durée', fits: ['line', 'table'] },
  23: { reveals: 'l’ordinaire et l’inhabituel', structure: 'observation ↔ limites de contrôle', example: 'une dérive hors des limites d’un procédé', fits: ['line', 'histogram'] },
  24: { reveals: 'les oscillations d’un signal', structure: 'signal temporel → spectre fréquentiel', example: 'les fréquences qui composent un signal', fits: null },
  25: { reveals: 'une loi ou une réponse expérimentale', structure: 'conditions → comportement', example: 'un comportement selon deux conditions', fits: ['line', 'scatter'] },
  26: { reveals: 'un futur estimé', structure: 'passé → modèle → futur estimé', example: 'une demande estimée pour les mois qui viennent', fits: ['line'] },
  27: { reveals: 'plusieurs futurs', structure: 'hypothèses probabilistes → futurs multiples', example: 'de nombreuses trajectoires issues d’hypothèses', fits: ['line', 'histogram', 'simulation'] },
  28: { reveals: 'un meilleur compromis', structure: 'possibilités → fonction objectif → optimum', example: 'deux objectifs que l’on ne maximise pas ensemble', fits: ['scatter', 'line'] },
  29: { reveals: 'l’influence d’une entrée', structure: 'variation d’une entrée → variation d’une sortie', example: 'quel paramètre déplace le plus le résultat', fits: ['bars', 'heatmap'] },
  30: { reveals: 'un choix et ses conséquences', structure: 'choix → conséquences → évaluation', example: 'comparer des options avant de les exécuter', fits: ['table', 'heatmap'] },
  31: { reveals: 'un prix négocié dans le temps', structure: 'prix × temps × volume', example: 'les fluctuations quotidiennes d’un cours, ouverture, haut, bas, clôture et volume', fits: null },
  32: { reveals: 'un résultat après transformation d’un capital', structure: 'capital → transformation → résultat', example: 'rendement et perte maximale de deux ensembles', fits: ['line', 'scatter'] },
  33: { reveals: 'un travail daté et dépendant', structure: 'tâches × temps × dépendances', example: 'le chemin critique d’un ensemble de tâches', fits: null },
  34: { reveals: 'un débit de travail', structure: 'travail entrant → travail en cours → livraison', example: 'savoir si un reste pourra sortir avant une échéance', fits: ['line', 'scatter'] },
  35: { reveals: 'une suite d’opérations', structure: 'événement → opération → nouvel état', example: 'les étapes et les responsables d’une validation', fits: null },
  36: { reveals: 'une population qui se transforme', structure: 'population initiale → étapes → conversion', example: 'des visites, puis des inscriptions, puis des suites', fits: ['line', 'heatmap'] },
  37: { reveals: 'une habitude située', structure: 'utilisateur × contexte × comportement', example: 'l’endroit où un parcours s’interrompt', fits: ['heatmap', 'scatter'] },
  38: { reveals: 'une prédiction confrontée au résultat', structure: 'prédiction ↔ résultat attendu', example: 'comparer des classifieurs sur des cas inédits', fits: ['line', 'heatmap'] },
  39: { reveals: 'une contribution', structure: 'caractéristiques → contributions → prédiction', example: 'les variables qui portent une estimation', fits: ['bars'] },
  40: { reveals: 'une ressemblance projetée', structure: 'données multidimensionnelles → projection', example: 'des regroupements dans un espace réduit', fits: ['scatter', 'heatmap'] },
  41: { reveals: 'un sens et des thèmes', structure: 'texte → concepts → relations', example: 'les préoccupations exprimées dans un corpus d’avis', fits: ['heatmap', 'table'] },
  42: { reveals: 'une organisation du langage', structure: 'mots → relations linguistiques → interprétation', example: 'le ton ou la syntaxe de messages', fits: ['line'] },
};

/**
 * Attracteurs lus dans des tableaux de démonstration.
 * Ils disent quelle structure poser. Ils ne décrivent ni une grille, ni un composant à recopier.
 */
const ATTRACTORS: { id: string; text: string }[] = [
  { id: 'marche', text: 'Référence marché. Données : cours ouverture haut bas clôture, volume, variation, relations entre séries. Attracteur : un indicateur, le mouvement prix par temps, le volume à part, la relation à part.' },
  { id: 'portefeuille', text: 'Référence portefeuille. Données : valeur, parts, écart, résultat. Attracteur : la composition n’explique pas l’écart.' },
  { id: 'modeles', text: 'Référence modèles. Données : volume, ordre, série, plusieurs propriétés par objet. Attracteur : le classement n’est pas une courbe.' },
  { id: 'mobilite', text: 'Référence mobilité. Données : parts, cycle heure et jour, flux, positions schématiques, réseau, profils. Attracteur : une structure par panneau. Sans coordonnées réelles, la carte reste un schéma.' },
  { id: 'projet', text: 'Référence projet. Données : tâches, début, fin, dépendance, avancement, jalons, charge, risques. Attracteur : le temps des tâches n’est pas une composition. Réalisé, prévu et objectif restent distincts.' },
  { id: 'avis', text: 'Référence avis clients. Données : texte, sentiment, ton, thème, note, moment. Attracteur : la proximité des textes n’est pas leur fréquence. Un levier qui déplace un résultat est une hypothèse.' },
  { id: 'qualite', text: 'Référence qualité. Données : durées avant événement, censures, mesures, limites, parts, effet d’un paramètre. Attracteur : une bande d’incertitude n’est pas une mesure. Une limite de contrôle n’est pas un objectif.' },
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
  const symbol = SYMBOLS[family.id];
  const list = tokens([family.section, family.family, family.question, family.aliases.join(' '), family.forms.join(' '), symbol?.structure, symbol?.reveals, symbol?.example].filter(Boolean).join(' '));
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

export interface FormReflection {
  id: number;
  family: string;
  question: string;
  reveals: string;
  structure: string;
  example: string;
  fits: ViewKind[] | null;
}

/** Lecture symbolique. La structure précède le composant. */
export function reflectForm(query: string): FormReflection | null {
  const hit = retrieveCharts(query, 1)[0];
  const symbol = hit ? SYMBOLS[hit.id] : undefined;
  if (!hit || !symbol) return null;
  return { id: hit.id, family: hit.family, question: hit.question, reveals: symbol.reveals, structure: symbol.structure, example: symbol.example, fits: symbol.fits };
}

function attractor(query: string): string {
  const q = tokens(query);
  if (!q.length) return '';
  let best = '';
  let bestScore = 0;
  for (const item of ATTRACTORS) {
    const words = tokens(item.text);
    const score = q.filter((t) => words.includes(t)).length;
    if (score > bestScore) { best = item.text; bestScore = score; }
  }
  return bestScore >= 2 ? best : '';
}

/** Texte court pour le générateur. La structure d'abord. Un exemple n'est pas un écran à recopier. */
export function chartBrief(query: string): string {
  const form = reflectForm(query);
  if (!form) return '';
  const fit = form.fits?.join(', ') || 'aucun composant';
  const drawn = attractor(query);
  return `Structure ${form.id} ${form.family} : ${form.structure}. Elle révèle ${form.reveals}. Exemple : ${form.example}. Composant : ${fit}. ${drawn ? `${drawn} ` : ''}Ne recopie pas un tableau de démonstration. Ne substitue pas une structure sans composant.`;
}
