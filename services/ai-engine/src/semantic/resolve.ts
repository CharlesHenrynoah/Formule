import {
  collectionFields, inferContract, getCollection, getPath, parseTime, NON_ADDITIVE,
  planFromIntent, validateTransformPlan, type GeneratedResult,
  type DataContract, type FieldContract, type TransformPlan, type ViewSpec,
} from '@formule/contracts';
import type { Acquired } from '../discovery/catalog.js';
import { isolateGenerated } from './isolate.js';
import { norm, type ClauseFilter, type ReqTemplate } from './lexicon.js';

export { NON_ADDITIVE };

export interface Dataset { acq: Acquired; contract: DataContract; collection: string | null; fields: (FieldContract & { rel: string })[]; docOnly: boolean }

export function datasetOf(acq: Acquired): Dataset {
  const contract = inferContract(acq.raw, { envelopeId: acq.envelope.id, serverId: acq.ref.serverId, tool: acq.ref.tool.name });
  // la plus grande collection d'objets, y compris imbriquée (ex. results[].result.entries[])
  const objColls = contract.collections.filter((c) => contract.fields.some((f) => f.path.startsWith(c.path + '.') && !f.path.slice(c.path.length + 1).includes('[]')));
  const top = objColls.sort((a, b) => b.count - a.count || a.path.length - b.path.length)[0];
  const collection = top ? top.path.slice(0, -2) : null;
  const fields = collection ? collectionFields(contract, top.path) : contract.fields.filter((f) => !f.path.includes('[]')).map((f) => ({ ...f, rel: f.path }));
  const docOnly = contract.fields.length === 1 && contract.fields[0].path === 'texte';
  return { acq, contract, collection, fields, docOnly };
}

const stem = (k: string) => (k.length > 4 && k.endsWith('s') ? k.slice(0, -1) : k);
const fieldHit = (rel: string, k: string) => {
  const head = stem(norm(rel).split('.')[0]);
  const needle = stem(norm(k));
  return needle.length > 2 && (head.includes(needle) || needle.includes(head) || norm(rel).includes(needle));
};

/** Familles analytiques génériques (FR/EN) — aucun serveur nommé. */
const MEASURE_FAMILIES: { intent: RegExp; fields: RegExp }[] = [
  { intent: /perf|performance|rendement|return|hausse|baisse|variation|change|momentum|gain|perte/, fields: /variation|change|perf|return|pct|rendement|delta|gain|perte/ },
  { intent: /prix|price|cours|quote|close/, fields: /prix|price|cours|close|open|last|quote/ },
  { intent: /cap|capitalisation|market.?cap|dominance|valorisation|valuation/, fields: /capitalisation|market_?cap|mcap|cap\b|valorisation|valuation/ },
  { intent: /volume|turnover|liquidit/, fields: /volume|vol(?:ume)?|turnover|liquidit/ },
  { intent: /montant|amount|revenu|chiffre|facture|ca\b/, fields: /montant|amount|total|revenu|valeur|ca\b/ },
  { intent: /quantite|quantity|qty|effectif/, fields: /quantite|quantity|qty|count|nombre|effectif/ },
];

const expandMeasureKws = (kws: string[]): string[] => {
  const out = [...kws];
  for (const k of kws) {
    const n = norm(k);
    for (const fam of MEASURE_FAMILIES) {
      if (fam.intent.test(n)) out.push('variation', 'change', 'pct', 'prix', 'price', 'capitalisation', 'market_cap', 'montant', 'amount', 'volume');
    }
  }
  return [...new Set(out)];
};

const matchField = (fields: Dataset['fields'], kws: string[] | undefined, roles: FieldContract['role'][]) => {
  if (!kws?.length) return undefined;
  const expanded = expandMeasureKws(kws);
  for (const k of expanded) {
    const f = fields.find((x) => roles.includes(x.role) && fieldHit(x.rel, k));
    if (f) return f;
  }
  // Ancrage par famille : intention « performance » → premier champ variation/change/…
  for (const k of kws) {
    const n = norm(k);
    for (const fam of MEASURE_FAMILIES) {
      if (!fam.intent.test(n)) continue;
      const f = fields.find((x) => roles.includes(x.role) && fam.fields.test(norm(x.rel)));
      if (f) return f;
    }
  }
  return undefined;
};

const unitSibling = (fields: Dataset['fields'], rel: string) => {
  const parent = rel.includes('.') ? rel.slice(0, rel.lastIndexOf('.')) : null;
  if (!parent) return undefined;
  return fields.find((f) => f.rel.startsWith(parent + '.') && /\.(devise|unite|unité|unit|currency)$/.test(f.rel));
};

export type Resolution =
  | { ok: true; view: ViewSpec; evidencePath: string; pipeline?: TransformPlan }
  | { ok: false; reason: string };

/** Construit et valide un plan d'opérateurs ; refuse un plan invalide (pas d'exécution silencieuse). */
function buildPipeline(
  req: ReqTemplate,
  intent: Parameters<typeof planFromIntent>[0],
): TransformPlan | undefined {
  if (req.pipeline) {
    const v = validateTransformPlan(req.pipeline);
    return v.ok && v.plan.steps.length ? v.plan : undefined;
  }
  const plan = planFromIntent(intent);
  if (!plan.steps.length) return undefined;
  const v = validateTransformPlan(plan);
  return v.ok ? v.plan : undefined;
}

const expectKind: Record<string, GeneratedResult['kind']> = {
  kpi: 'scalar', bars: 'groups', donut: 'groups', line: 'series', simulation: 'series', heatmap: 'matrix',
};

/** Le calcul généré est la seule transformation. Une forme inattendue ne retombe pas sur une agrégation. */
function bindGenerated(req: ReqTemplate, ds: Dataset, viewId: string, queryId: string, src: string): Resolution {
  const want = expectKind[req.view];
  if (!want) return { ok: false, reason: `calcul généré non applicable à « ${req.view} » (${src})` };
  const rows = ds.collection ? (getCollection(ds.acq.raw, ds.collection) ?? []) : [ds.acq.raw];
  let produced: GeneratedResult;
  try { produced = isolateGenerated(req.compute!, rows); }
  catch (e) { return { ok: false, reason: `calcul généré refusé (${src}) : ${(e as Error).message}` }; }
  if (produced.kind !== want) return { ok: false, reason: `calcul généré : ${want} attendu, reçu ${produced.kind} (${src})` };
  const coll = ds.collection ?? 'racine';
  if (req.view === 'kpi') {
    return {
      ok: true, evidencePath: coll, view: {
        kind: 'kpi', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { compute: req.compute, unit: req.unit ?? null, ...(ds.collection ? { collection: ds.collection } : {}) },
      },
    };
  }
  if (req.view === 'bars' || req.view === 'donut') {
    return {
      ok: true, evidencePath: coll, view: {
        kind: req.view, id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, label: 'name', agg: 'count', unit: null, limit: 8, compute: req.compute },
      },
    };
  }
  if (req.view === 'heatmap') {
    return {
      ok: true, evidencePath: coll, view: {
        kind: 'heatmap', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, t: 't', v: 'v', agg: 'avg', unit: req.unit ?? null, compute: req.compute },
      },
    };
  }
  if (req.view === 'simulation') {
    return {
      ok: true, evidencePath: coll, view: {
        kind: 'simulation', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, t: 't', v: 'v', unit: req.unit ?? null, compute: req.compute },
        model: { name: 'derive_lineaire', params: [
          { id: 'variation_pct', label: 'Variation par période', min: -20, max: 20, step: 0.5, default: 0, unit: '%' },
          { id: 'horizon', label: 'Horizon', min: 1, max: 30, step: 1, default: 7, unit: 'pér.' },
        ], assumptions: ['le scénario est la fonction générée, recalculée avec les paramètres'] },
      },
    };
  }
  return {
    ok: true, evidencePath: coll, view: {
      kind: 'line', id: viewId, title: req.title, queryId, requirementIds: [req.id],
      bindings: {
        collection: coll, t: 't', compute: req.compute,
        series: [{ path: 'v', label: req.title.slice(0, 40), unit: req.unit ?? null }],
        normalize: 'none',
      },
    },
  };
}

/** Lie une exigence aux champs RÉELLEMENT présents dans le brut. Aucune mesure inventée. */
export function resolveRequirement(req: ReqTemplate, ds: Dataset, viewId: string, queryId: string): Resolution {
  const src = `${ds.acq.ref.serverName} · ${ds.acq.ref.tool.name}`;
  if (ds.acq.envelope.status === 'error') return { ok: false, reason: `lecture en échec sur ${src} (${ds.acq.envelope.error?.message ?? 'erreur'})` };
  if (ds.docOnly) return { ok: false, reason: `seule une documentation textuelle est disponible sur ${src} : aucune mesure` };
  if (req.compute) return bindGenerated(req, ds, viewId, queryId, src);
  // La fenêtre d'une mesure doit être attestée par le champ ; une fenêtre 7j
  // ne peut jamais servir de substitut à une fenêtre 24h.
  const window = req.measureWindow?.match(/^(\d+)\s+(jours?|heures?)$/);
  const F = window ? ds.fields.filter((f) => {
    if (f.role !== 'measure') return true;
    const duration = window[1] + (window[2].startsWith('h') ? '(?:h|heures?|hours?)' : '(?:d|j|jours?|days?)');
    return new RegExp('(?:^|[^a-z0-9])' + duration + '(?:[^a-z0-9]|$)').test(norm(f.rel));
  }) : ds.fields;
  if (!ds.collection && req.view === 'kpi') {
    // Objet imbriqué sans collection : lecture directe du chemin, unité conservée.
    const m = matchField(F, req.measure, ['measure']);
    if (!m) return { ok: false, reason: `champ « ${req.measure?.[0]} » absent des données lues (${src})` };
    const us = unitSibling(F, m.rel);
    const t = F.find((f) => f.role === 'time');
    return { ok: true, evidencePath: m.rel, view: { kind: 'kpi', id: viewId, title: req.title, queryId, requirementIds: [req.id], bindings: { value: m.rel, unit: m.unit ?? null, unitPath: us?.rel, observedAt: t?.rel } } };
  }
  if (!ds.collection) return { ok: false, reason: `aucune collection exploitable dans ${src}` };
  const coll = ds.collection;
  const need = (f: FieldContract | undefined, what: string) => (f ? null : `champ « ${what} » absent des données lues (${src})`);

  if (req.view === 'kpi') {
    const op = req.operation ?? req.agg;
    const intentBlob = norm([req.label, ...(req.covers ?? [])].join(' '));
    let measureKws = req.measures ?? req.measure;
    let filters = ensureEntityFilter(req.filters ?? req.where, req.entities);
    let denWhereClauses = req.denWhere;
    let percent = !!req.percent;
    // Ratio de parts / hausse-baisse : comptage conditionnel si aucune mesure de masse n'est ancrable.
    if (op === 'ratio' && /hausse|baisse|proportion|part des|pourcentage d|share of/.test(intentBlob)) {
      const change = F.find((f) => f.role === 'measure' && /variation|change|pct|perf|rendement/.test(norm(f.rel)));
      const down = /baisse|negatif|negative|down/.test(intentBlob) && !/hausse|positif|up/.test(intentBlob);
      if (change && !(filters ?? []).some((f) => f.op === 'gt' || f.op === 'lt')) {
        filters = [...(filters ?? []), { field: [change.rel, 'variation', 'change', 'pct'], op: down ? 'lt' : 'gt', value: 0 }];
        measureKws = undefined;
        percent = true;
        denWhereClauses = denWhereClauses ?? [];
      }
    }
    if (op === 'ratio' && /dominance|market.?share|part de marche/.test(intentBlob)) {
      const cap = matchField(F, ['capitalisation', 'market_cap', 'cap', ...(measureKws ?? [])], ['measure']);
      if (cap) measureKws = [cap.rel];
      percent = true;
      denWhereClauses = denWhereClauses ?? [];
    }
    const wantsMeasure = !!measureKws?.length && op !== 'count';
    const measure = wantsMeasure ? matchField(F, measureKws, ['measure']) : undefined;
    const den = req.den ? matchField(F, req.den, ['measure']) : undefined;
    // Ratio sans mesure ancrable mais avec filtre → ratio de comptages (num/den populations).
    const countRatio = op === 'ratio' && !measure && !req.den && (filters?.length || denWhereClauses);
    if (wantsMeasure && !measure && !countRatio) return { ok: false, reason: `mesure « ${measureKws![0]} » absente — pas de substitution par un comptage (${src})` };
    if (req.den && !den) return { ok: false, reason: need(den, req.den[0])! };
    const where = bindFilters(F, filters, src);
    if (!where.ok) return where;
    const denWhere = denWhereClauses ? bindFilters(F, denWhereClauses, src) : undefined;
    if (denWhere && !denWhere.ok) return denWhere;
    const agg = op ?? (measure && NON_ADDITIVE.test(norm(measure.rel)) ? 'last' : !measure ? 'count' : 'sum');
    if ((agg === 'sum' || (agg === 'ratio' && !den && denWhereClauses === undefined && !countRatio)) && measure && NON_ADDITIVE.test(norm(measure.rel)) && agg !== 'last' && agg !== 'identity') {
      return { ok: false, reason: `somme interdite sur « ${measure.rel} » : mesure non additive (${src})` };
    }
    if (agg === 'last' && (getCollection(ds.acq.raw, coll)?.length ?? 0) > 1 && !isSeries(ds)) return { ok: false, reason: 'dernière valeur ambiguë : série temporelle ou entité unique requise' };
    if (agg === 'identity' && !measure) return { ok: false, reason: `identité sans mesure (${src})` };
    if (measure && (measure.units?.length ?? 0) > 1 && !unitSibling(F, measure.rel)) return { ok: false, reason: `unités multiples pour « ${measure.rel} » : pas de fusion implicite` };
    const us = measure ? unitSibling(F, measure.rel) : undefined;
    const pipeline = buildPipeline(req, {
      collection: coll,
      operation: agg === 'sum' || agg === 'count' || agg === 'avg' || agg === 'ratio' || agg === 'last' || agg === 'top' || agg === 'identity' ? agg : 'count',
      measure: measure?.rel,
      den: den?.rel,
      where: where.filters,
      denWhere: denWhere?.ok ? denWhere.filters : undefined,
      percent: percent || !!req.percent,
    });
    return {
      ok: true, evidencePath: `${coll}[].${measure?.rel ?? '*'}`,
      view: {
        kind: 'kpi', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: {
          unit: agg === 'count' ? null : (percent || req.percent) ? '%' : agg === 'ratio' ? null : measure?.unit ?? null,
          aggregate: { collection: coll, agg, measure: measure?.rel, den: den?.rel, unitPath: agg === 'ratio' ? undefined : us?.rel, where: where.filters, ...(denWhere?.ok ? { denWhere: denWhere.filters } : {}), percent: percent || !!req.percent },
        },
      },
      pipeline,
    };
  }
  if (req.view === 'line' || req.view === 'simulation') {
    const t = matchField(F, req.time ?? ['date', 'horodatage', 'time', 'jour'], ['time']) ?? F.find((f) => f.role === 'time');
    if (!t) return { ok: false, reason: `aucun horodatage dans les données lues (${src})` };
    const series = [];
    for (const kws of req.series ?? [req.measures ?? req.measure ?? []]) {
      const m = matchField(F, kws, ['measure']);
      if (!m) return { ok: false, reason: `série « ${kws[0]} » absente des données lues (${src})` };
      series.push({ path: m.rel, label: m.rel.split('.')[0].replace(/_/g, ' '), unit: m.unit ?? null });
    }
    if (req.view === 'simulation') {
      return { ok: true, evidencePath: `${coll}[].${series[0].path}`, view: {
        kind: 'simulation', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, t: t.rel, v: series[0].path, unit: series[0].unit },
        model: { name: 'derive_lineaire', params: [
          { id: 'variation_pct', label: 'Variation par période', min: -20, max: 20, step: 0.5, default: 0, unit: '%' },
          { id: 'horizon', label: 'Horizon', min: 1, max: 30, step: 1, default: 7, unit: 'pér.' },
        ], assumptions: ['scénario calculé localement, distinct des données observées'] },
      } };
    }
    const pipeline = buildPipeline(req, {
      collection: coll,
      measure: series[0]?.path,
      normalize: req.transform === 'base100' ? 'base100' : undefined,
    });
    return {
      ok: true, evidencePath: `${coll}[].${series[0].path}`,
      view: {
        kind: 'line', id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, t: t.rel, series, normalize: req.transform === 'base100' ? 'base100' as const : 'none' as const },
      },
      pipeline,
    };
  }
  if (req.view === 'ranking') {
    const measureKws = req.measures ?? req.measure;
    const op = req.operation ?? req.agg;
    const metric = matchField(F, measureKws, ['measure']);
    const den = req.den ? matchField(F, req.den, ['measure']) : undefined;
    const label = matchField(F, req.label_ ?? req.dimensions, ['dimension', 'text', 'identifier', 'state']);
    const miss = need(metric, measureKws?.[0] ?? 'mesure') || (req.den && need(den, req.den[0])) || need(label, req.label_?.[0] ?? 'libellé');
    if (miss) return { ok: false, reason: miss };
    // SUM explicite + GROUP uniquement : jamais de somme implicite sur non-additif.
    // Classement ligne à ligne = SORT + LIMIT (plan), pas une somme.
    if (op === 'sum' && NON_ADDITIVE.test(norm(metric!.rel))) {
      return { ok: false, reason: `somme interdite sur « ${metric!.rel} » : mesure non additive — utiliser SORT/LIMIT (${src})` };
    }
    if (req.groupBy && (op ?? 'sum') === 'sum' && NON_ADDITIVE.test(norm(metric!.rel))) {
      return { ok: false, reason: `somme groupée interdite sur « ${metric!.rel} » : mesure non additive (${src})` };
    }
    const us = unitSibling(F, metric!.rel);
    const nonAdd = NON_ADDITIVE.test(norm(metric!.rel));
    // Classement : SUM/COUNT/RATIO seulement si déclarés ; sinon identity (= SORT+LIMIT).
    const agg = op === 'ratio' ? 'ratio' as const
      : op === 'count' ? 'count' as const
      : op === 'sum' ? 'sum' as const
      : 'identity' as const;
    const rankFilters = ensureEntityFilter(req.filters ?? req.where, req.entities);
    const whereRank = bindFilters(F, rankFilters, src);
    if (!whereRank.ok) return whereRank;
    const pipeline = buildPipeline(req, {
      collection: coll,
      operation: op === 'ratio' || op === 'count' || op === 'sum' || op === 'avg' ? op : 'identity',
      measure: metric!.rel,
      den: den?.rel,
      where: whereRank.filters,
      groupBy: req.groupBy ? label!.rel : undefined,
      order: req.order ?? 'desc',
      limit: req.limit ?? 10,
      ranking: true,
    });
    return { ok: true, evidencePath: `${coll}[].${metric!.rel}`, view: {
      kind: 'ranking', id: viewId, title: req.title, queryId, requirementIds: [req.id],
      bindings: {
        collection: coll, label: label!.rel, metric: metric!.rel, den: den?.rel,
        // groupBy explicite uniquement ; non-additif → jamais de somme groupée implicite.
        groupBy: !!req.groupBy && !(nonAdd && agg === 'sum'), agg,
        unit: agg === 'ratio' ? null : metric!.unit ?? null, unitPath: us?.rel,
        population: req.population ?? `${getCollection(ds.acq.raw, coll)?.length ?? 0} lignes de ${ds.acq.ref.tool.name}`,
        order: req.order ?? 'desc', limit: req.limit ?? 10,
        ...(whereRank.filters.length ? { where: whereRank.filters } : {}),
      },
    }, pipeline };
  }
  if (req.view === 'bars' || req.view === 'donut') {
    const label = matchField(F, req.label_ ?? req.dimensions ?? ['nom', 'name', 'libelle', 'categorie', 'famille', 'type'], ['dimension', 'text', 'identifier', 'state']);
    const measureKws = req.measures ?? req.measure;
    const op = req.operation ?? req.agg;
    const metric = op === 'count' ? undefined : matchField(F, measureKws, ['measure']);
    if (!label) return { ok: false, reason: `champ « ${req.label_?.[0] ?? 'libellé'} » absent des données lues (${src})` };
    if (measureKws?.length && op !== 'count' && !metric) return { ok: false, reason: `champ « ${measureKws[0]} » absent — pas de substitution par un comptage (${src})` };
    // identity : mesure brute par entité, sans somme/comptage artificiel.
    if (op === 'identity') {
      if (!metric) return { ok: false, reason: `identité graphique sans mesure (${src})` };
      const where = bindFilters(F, req.filters ?? req.where, src);
      if (!where.ok) return where;
      const lim = req.limit ?? Math.max(2, req.entities?.length ?? 8);
      const pipeline = buildPipeline(req, {
        collection: coll,
        operation: 'identity',
        measure: metric.rel,
        where: where.filters,
        order: req.order ?? 'desc',
        limit: lim,
        ranking: true,
      });
      return { ok: true, evidencePath: `${coll}[].${metric.rel}`, view: {
        kind: req.view, id: viewId, title: req.title, queryId, requirementIds: [req.id],
        bindings: { collection: coll, where: where.filters, label: label.rel, metric: metric.rel, agg: 'identity', unit: metric.unit ?? req.unit ?? null, limit: lim },
      }, pipeline };
    }
    if (metric && (op === 'sum' || op === undefined) && NON_ADDITIVE.test(norm(metric.rel))) {
      return { ok: false, reason: `somme interdite sur « ${metric.rel} » : mesure non additive (${src})` };
    }
    const where = bindFilters(F, req.filters ?? req.where, src);
    if (!where.ok) return where;
    const agg = op === 'avg' ? 'avg' : op === 'count' || !metric ? 'count' : 'sum';
    const pipeline = buildPipeline(req, {
      collection: coll,
      operation: agg,
      measure: metric?.rel,
      where: where.filters,
      groupBy: label.rel,
      order: req.order ?? 'desc',
      limit: req.limit ?? 8,
      ranking: true,
    });
    return { ok: true, evidencePath: `${coll}[].${metric?.rel ?? label.rel}`, view: {
      kind: req.view, id: viewId, title: req.title, queryId, requirementIds: [req.id],
      bindings: { collection: coll, where: where.filters, label: label.rel, ...(metric && agg !== 'count' ? { metric: metric.rel } : {}), agg, unit: metric?.unit ?? req.unit ?? null, limit: req.limit ?? 8 },
    }, pipeline };
  }
  if (req.view === 'histogram') {
    const metric = matchField(F, req.measure, ['measure']);
    if (!metric) return { ok: false, reason: `champ « ${req.measure?.[0] ?? 'mesure'} » absent des données lues (${src})` };
    return { ok: true, evidencePath: `${coll}[].${metric.rel}`, view: { kind: 'histogram', id: viewId, title: req.title, queryId, requirementIds: [req.id], bindings: { collection: coll, v: metric.rel, bins: 12, unit: metric.unit ?? null } } };
  }
  if (req.view === 'scatter') {
    const x = matchField(F, req.measure, ['measure']);
    const y = matchField(F, req.den ?? req.series?.[1], ['measure']);
    if (!x || !y || x.rel === y.rel) return { ok: false, reason: `deux mesures distinctes sont requises pour le nuage (${src})` };
    return { ok: true, evidencePath: `${coll}[].${x.rel}`, view: { kind: 'scatter', id: viewId, title: req.title, queryId, requirementIds: [req.id], bindings: { collection: coll, x: x.rel, y: y.rel, xLabel: x.rel.split('.')[0].replace(/_/g, ' '), yLabel: y.rel.split('.')[0].replace(/_/g, ' '), xUnit: x.unit ?? null, yUnit: y.unit ?? null } } };
  }
  if (req.view === 'heatmap') {
    const t = matchField(F, req.time ?? ['date', 'horodatage', 'time', 'jour'], ['time']) ?? F.find((f) => f.role === 'time');
    const metric = matchField(F, req.measure, ['measure']);
    if (!t || !metric) return { ok: false, reason: `horodatage ou mesure absent pour la carte (${src})` };
    const agg = req.agg === 'sum' && !NON_ADDITIVE.test(norm(metric.rel)) ? 'sum' : 'avg';
    if (req.agg === 'sum' && NON_ADDITIVE.test(norm(metric.rel))) return { ok: false, reason: `somme interdite sur « ${metric.rel} » : mesure non additive (${src})` };
    return { ok: true, evidencePath: `${coll}[].${metric.rel}`, view: { kind: 'heatmap', id: viewId, title: req.title, queryId, requirementIds: [req.id], bindings: { collection: coll, t: t.rel, v: metric.rel, agg, unit: metric.unit ?? null } } };
  }
  if (req.view === 'note') return { ok: false, reason: req.acceptance ?? 'note sans donnée' };
  if (req.view !== 'table') return { ok: false, reason: `visualisation « ${req.view} » non résolue (${src})` };
  // table — si le contrat liste des entités sans filtre, on les matérialise (pas de top silencieux).
  const tableFilters = ensureEntityFilter(req.filters ?? req.where, req.entities);
  const where = bindFilters(F, tableFilters, src);
  if (!where.ok) return where;
  const explicit = req.columns?.length ? req.columns.map((col) => {
    const words = norm(col).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['actuel','actuelle','sur','des','les','eur','euros'].includes(w));
    const window = norm(col).match(/\b(\d+)\s*(heures?|h\b|jours?|j\b)/);
    const candidates = window ? F.filter((f) => new RegExp('(?:^|_)' + window[1] + (window[2].startsWith('h') ? 'h' : '(?:d|j)') + '(?:_|$)').test(norm(f.rel))) : F;
    return matchField(candidates, words, ['identifier','dimension','state','time','measure','text']);
  }) : undefined;
  if (explicit?.some((x) => !x)) return { ok: false, reason: 'une colonne explicitement demandée est absente' };
  const pick = explicit?.filter((x): x is NonNullable<typeof x> => !!x) ?? [
    ...F.filter((f) => f.role === 'identifier').slice(0, 1),
    ...F.filter((f) => f.role === 'dimension' || f.role === 'state').slice(0, 3),
    ...F.filter((f) => f.role === 'time').slice(0, 1),
    ...F.filter((f) => f.role === 'measure').slice(0, 4),
  ].slice(0, 9);
  if (new Set(pick.map((f) => f.rel)).size !== pick.length) return { ok: false, reason: 'colonnes ambiguës : plusieurs demandes résolues vers le même champ' };
  if (!pick.length) return { ok: false, reason: `aucune colonne exploitable (${src})` };
  return { ok: true, evidencePath: `${coll}[]`, view: {
    kind: 'table', id: viewId, title: req.title, queryId, requirementIds: [req.id],
    bindings: { collection: coll, where: where.filters, columns: pick.map((f, i) => ({ path: f.rel, label: req.columns?.[i]?.slice(0, 40) ?? f.rel.split('.')[0].replace(/_/g, ' '), unit: f.unit ?? null, type: f.type === 'time' ? 'time' : f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : 'string' })) },
  } };
}

/** Matérialise entities → filtre `in` si le contrat n'en a pas déjà un. */
function ensureEntityFilter(filters: ClauseFilter[] | undefined, entities: string[] | undefined): ClauseFilter[] | undefined {
  if (!entities?.length) return filters;
  const hasEntity = (filters ?? []).some((f) => (f.op === 'eq' || f.op === 'in') && f.field.some((x) => /nom|name|libelle|titre|title|symbol|id/.test(norm(x))));
  if (hasEntity) return filters;
  return [...(filters ?? []), { field: ['nom', 'name', 'libelle', 'titre', 'title', 'symbol'], op: 'in', value: entities }];
}

function bindFilters(fields: Dataset['fields'], filters: ClauseFilter[] | undefined, src: string): { ok: true; filters: { path: string; op: ClauseFilter['op']; value?: ClauseFilter['value'] }[] } | { ok: false; reason: string } {
  const out = [];
  for (const w of filters ?? []) {
    const numeric = w.op === 'gt' || w.op === 'lt' || w.op === 'gte' || w.op === 'lte' || w.op === 'between';
    const roles: FieldContract['role'][] = w.op === 'current_month' ? ['time'] : numeric ? ['measure', 'dimension', 'state', 'text'] : ['dimension', 'state', 'text', 'identifier', 'measure'];
    const f = matchField(fields, w.field, roles);
    if (!f) return { ok: false, reason: `champ de filtre « ${w.field[0]} » absent (${src})` };
    out.push({ path: f.rel, op: w.op, ...(w.value !== undefined ? { value: w.value } : {}) });
  }
  return { ok: true, filters: out };
}

/** Une collection n'est une SÉRIE TEMPORELLE que si son horodatage varie vraiment (pas un instantané horodaté). */
export function isSeries(ds: Dataset): { time: Dataset['fields'][number] } | null {
  const time = ds.fields.find((f) => f.role === 'time');
  if (!time || !ds.collection) return null;
  const rows = getCollection(ds.acq.raw, ds.collection) ?? [];
  const ts = rows.map((r) => parseTime(getPath(r, time.rel))).filter((t): t is number => t !== null).sort((a, b) => a - b);
  if (ts.length < 3) return null;
  const distinct = new Set(ts).size;
  const steps = ts.slice(1).map((t, i) => t - ts[i]).filter((d) => d > 0).sort((a, b) => a - b);
  const median = steps[Math.floor(steps.length / 2)] ?? 0;
  return distinct / ts.length >= 0.8 && median >= 60_000 ? { time } : null;
}

/** Exigences génériques pour un MCP inédit ou un fichier joint : déduites du contrat, jamais d'un texte. */
export function genericReqs(ds: Dataset): ReqTemplate[] {
  const tool = ds.acq.ref.tool.name;
  const kw = [norm(tool)];
  const out: ReqTemplate[] = [];
  if (ds.docOnly || ds.acq.envelope.status === 'error') return [{ id: `donnees_${out.length}`, label: `données de ${tool}`, mandatory: true, tool: kw, view: 'table', title: tool }];
  const measures = ds.fields.filter((f) => f.role === 'measure' && !/(^|\.)(id|rang|rank)$/.test(norm(f.rel))).slice(0, 4);
  const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '_').slice(0, 30);
  const lbl = (m: { rel: string }) => (ds.collection ? m.rel.split('.')[0] : m.rel.replace(/\.(valeur|value)$/, '')).replace(/_(eur|usd|gbp|chf|jpy)$/, '').replace(/[._]/g, ' ');
  if (!ds.collection) {
    for (const m of measures.slice(0, 3)) out.push({ id: `${slug(m.rel)}_${out.length}`, label: lbl(m), mandatory: true, tool: kw, view: 'kpi', measure: [norm(m.rel)], title: lbl(m) });
    return out;
  }
  const series = isSeries(ds);
  if (series) {
    for (const m of measures.slice(0, 3)) out.push({ id: `${slug(m.rel)}_${out.length}`, label: lbl(m), mandatory: true, tool: kw, view: 'kpi', measure: [norm(m.rel)], agg: 'last', title: `${lbl(m)} (dernière)` });
    if (measures.length) out.push({ id: `courbe_${out.length}`, label: 'évolution dans le temps', mandatory: true, tool: kw, view: 'line', time: [norm(series.time.rel)], series: measures.slice(0, 2).map((m) => [norm(m.rel)]), title: 'Évolution' });
  } else {
    // instantané : nombre d'éléments, totaux des seules mesures additives, classement par la première mesure
    out.push({ id: `elements_${out.length}`, label: 'nombre d’éléments', mandatory: true, tool: kw, view: 'kpi', agg: 'count', title: 'Éléments' });
    const additive = measures.filter((m) => !NON_ADDITIVE.test(norm(m.rel)));
    for (const m of additive.slice(0, 2)) out.push({ id: `${slug(m.rel)}_${out.length}`, label: `total ${lbl(m)}`, mandatory: true, tool: kw, view: 'kpi', measure: [norm(m.rel)], agg: 'sum', title: `Total ${lbl(m)}` });
    const label = ds.fields.find((f) => /^(nom|name|libelle|titre|title)$/.test(norm(f.rel))) ?? ds.fields.find((f) => f.role === 'dimension' || f.role === 'identifier');
    const rankBy = additive[0] ?? measures[0];
    if (label && rankBy) out.push({ id: `classement_${out.length}`, label: `classement par ${lbl(rankBy)}`, mandatory: true, tool: kw, view: 'ranking', measure: [norm(rankBy.rel)], label_: [norm(label.rel)], ...(NON_ADDITIVE.test(norm(rankBy.rel)) ? {} : { agg: 'sum' as const }), title: `Classement · ${lbl(rankBy)}` });
  }
  out.push({ id: `detail_${out.length}`, label: `détail de ${tool}`, mandatory: true, tool: kw, view: 'table', title: 'Détail' });
  return out;
}
