/**
 * Serveurs MCP « code mode » (un outil qui exécute du code) : Formule n'envoie JAMAIS de code écrit par le modèle.
 * Il n'envoie que des GABARITS relus, fournis par un pack (packs/*.json → codeTemplates), dont les paramètres
 * sont tirés de la demande par dictionnaires et motifs, puis validés. Le cœur ne connaît aucun fournisseur.
 *
 * Forme de données (inter-MCP) :
 * - « series » → gabarits conditionnels (`when`) : historique / courbe / tendance
 * - « snapshot » → gabarits sans `when` (liste / marché / agrégat) — prioritaire pour ranking|bars|donut|table|kpi
 * Aucun nom de fournisseur dans le scoring : convention pack universelle.
 */
import { norm } from '../semantic/lexicon.js';
import { activePacks, type Pack } from '../packs.js';
import type { CatalogServer, CatalogTool } from './catalog.js';

export interface CodeAdapterMatch { args: Record<string, unknown>; template: string; params: Record<string, string | number> }
export type DataShape = 'series' | 'snapshot';
export type MatchCodeOpts = { shape?: DataShape };

type CT = NonNullable<Pack['codeTemplates']>;
type Tpl = CT['templates'][number];

const SERIES_VIEWS = new Set(['line', 'simulation', 'heatmap']);
const SNAPSHOT_VIEWS = new Set(['ranking', 'bars', 'donut', 'table', 'histogram', 'scatter', 'kpi']);

export function codeTemplatesFor(serverName: string, tool: CatalogTool, catalog?: CatalogServer[]): CT | null {
  const packs = catalog ? activePacks(catalog) : [];
  for (const p of packs) {
    const ct = p.codeTemplates;
    if (!ct || ct.tool !== tool.name) continue;
    if (p.appliesTo.server && !new RegExp(p.appliesTo.server, 'i').test(`${serverName} ${tool.description}`)) continue;
    if (!(tool.inputSchema?.required ?? []).includes(ct.argument)) continue;
    return ct;
  }
  return null;
}

/**
 * Infère la forme attendue (série vs liste/instantané) depuis la vue et le texte local.
 * Inter-MCP : aucun serveur nommé ; sert à scorer les gabarits `when` vs défaut.
 */
export function inferDataShape(text: string, view?: string): DataShape {
  const v = (view ?? '').toLowerCase();
  if (SERIES_VIEWS.has(v)) return 'series';
  if (SNAPSHOT_VIEWS.has(v)) return 'snapshot';
  const t = norm(text);
  let series = 0;
  let snap = 0;
  if (/(historique|evolution|courbe|tendance|base\s*100|serie\s*temporelle|time\s*series|simul)/.test(t)) series += 3;
  if (/(depuis|derniers?\s+\d+|sur\s+\d+\s*(jours?|mois|heures?))/.test(t)
    && /(courbe|historique|evolution|comparaison|graphique|tendance)/.test(t)) series += 2;
  if (/(classement|top\b|tableau|liste|barres|donut|repartition|dominance|capitalisation cumulee|ranking|markets|marche)/.test(t)) snap += 3;
  if (/(nombre|somme|total|proportion|part\b|kpi|cumul|volume\s*(24|sur))/.test(t)) snap += 1;
  return series > snap ? 'series' : 'snapshot';
}

/** Remplit {{p}}, {{p|upper}} et les blocs {{#p}}…{{/p}} (présents seulement si p est défini). */
function render(tpl: string, params: Record<string, string | number>): string {
  return tpl.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_m, k, body) => (params[k] !== undefined ? body : ''))
    .replace(/\{\{(\w+)(\|upper)?\}\}/g, (_m, k, up) => { const v = String(params[k] ?? ''); return up ? v.toUpperCase() : v; });
}

function scoreTemplate(tpl: Tpl, t: string, shape: DataShape, multiEntity: boolean): number | null {
  if (multiEntity && tpl.requires.includes('coin')) return null;
  const whenHit = !tpl.when || new RegExp(tpl.when).test(t);
  if (tpl.when && !whenHit) return null;
  const conditional = !!tpl.when;
  // Convention pack : `when` → gabarit conditionnel (souvent série) ; sans `when` → liste / instantané.
  if (shape === 'series') return conditional && whenHit ? 10 : conditional ? null : 2;
  return conditional ? (whenHit ? 1 : null) : 10;
}

export function matchCodeTemplate(ct: CT, prompt: string, opts?: MatchCodeOpts): CodeAdapterMatch | null {
  const t = norm(prompt);
  const words = t.split(/[^a-z0-9-]+/).filter(Boolean);
  const params: Record<string, string | number> = {};
  for (const [name, p] of Object.entries(ct.params)) {
    let v: string | number | undefined;
    if (p.dictionary) v = words.map((w) => ct.dictionaries[p.dictionary!]?.[w]).find(Boolean);
    if (v === undefined && p.numbers) for (const n of p.numbers) { const m = t.match(new RegExp(n.re)); if (m) { v = n.value ?? Number(m.slice(1).find((g) => g && /^\d+$/.test(g)) ?? NaN) * (n.mul ?? 1); if (Number.isNaN(v)) v = undefined; else break; } }
    if (v === undefined && p.default !== undefined) v = p.default;
    if (v === undefined) continue;
    if (typeof v === 'number') v = Math.min(p.max ?? v, Math.max(p.min ?? v, v));
    // validation stricte : une valeur hors motif n'entre jamais dans le code
    if (p.pattern && !new RegExp(p.pattern).test(String(v))) return null;
    params[name] = v;
  }
  // plusieurs entités du dictionnaire « coin » : un gabarit mono-entité (historique d'un seul id) ne suffit pas
  const coinDict = ct.dictionaries.coin ?? {};
  const coins = [...new Set(words.map((w) => coinDict[w]).filter(Boolean))];
  const multiEntity = coins.length > 1;
  const shape = opts?.shape ?? inferDataShape(t);
  const ranked = ct.templates
    .filter((x) => x.requires.every((r) => params[r] !== undefined))
    .map((tpl) => ({ tpl, score: scoreTemplate(tpl, t, shape, multiEntity) }))
    .filter((x): x is { tpl: Tpl; score: number } => x.score != null)
    .sort((a, b) => b.score - a.score);
  const tpl = ranked[0]?.tpl;
  if (!tpl) return null;
  const used = { ...params };
  if (multiEntity && !tpl.requires.includes('coin')) delete used.coin;
  return { template: tpl.name, params: used, args: { [ct.argument]: render(tpl.code, used), intent: `Formule : ${render(tpl.intent, used)}` } };
}
