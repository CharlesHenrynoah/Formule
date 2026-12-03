/**
 * Matière première. Les lectures réalisées sont indexées sans être réduites.
 * Le patron applicatif n'est accepté que sur une lecture déjà observée.
 */
import { getCollection } from '@formule/contracts';
import type { Dataset } from './resolve.js';
import type { ReqTemplate, ViewKind } from './lexicon.js';

export interface MaterialCollection {
  queryId: string;
  serverId: string;
  serverName: string;
  tool: string;
  status: string;
  rowCount: number;
  fields: string[];
  timeFields: string[];
  entityFields: string[];
  objectiveIds: string[];
  provenance: string;
}

export interface MaterialRelation {
  left: string;
  right: string;
  on: string[];
}

export interface MaterialSpace {
  collections: MaterialCollection[];
  relations: MaterialRelation[];
}

export interface PatternProposal {
  view: ViewKind;
  queryId: string;
  compute?: string;
  measure?: string;
}

function rowsOf(ds: Dataset): unknown[] {
  if (ds.collection) {
    const rows = getCollection(ds.acq.raw, ds.collection);
    if (Array.isArray(rows) && rows.length) return rows;
  }
  return Array.isArray(ds.acq.raw) ? ds.acq.raw : [ds.acq.raw];
}

/** Indexe les lectures. Deux collections qui partagent un champ restent distinctes. */
export function buildMaterial(datasets: Map<string, Dataset>, links: Map<string, string | string[]>): MaterialSpace {
  const byQuery = new Map<string, string[]>();
  for (const [objectiveId, query] of links) {
    for (const queryId of (Array.isArray(query) ? query : [query])) {
      const list = byQuery.get(queryId) ?? [];
      if (!list.includes(objectiveId)) list.push(objectiveId);
      byQuery.set(queryId, list);
    }
  }
  const collections: MaterialCollection[] = [...datasets.values()].map((ds) => {
    const rows = rowsOf(ds);
    const fromContract = ds.fields.map((f) => f.rel).filter(Boolean);
    const sample = rows.find((row) => !!row && typeof row === 'object' && !Array.isArray(row)) as Record<string, unknown> | undefined;
    const fields = fromContract.length ? fromContract : Object.keys(sample ?? {}).slice(0, 24);
    const timeFields = ds.fields.filter((f) => f.role === 'time').map((f) => f.rel);
    const entityFields = ds.fields.filter((f) => f.role === 'identifier' || f.role === 'dimension').map((f) => f.rel);
    return {
      queryId: ds.acq.queryId,
      serverId: ds.acq.ref.serverId,
      serverName: ds.acq.ref.serverName,
      tool: ds.acq.ref.tool.name,
      status: ds.acq.envelope.status,
      rowCount: rows.length,
      fields,
      timeFields: timeFields.length ? timeFields : fields.filter((f) => /time|date|_at$|^t$/.test(f)),
      entityFields: entityFields.length ? entityFields : fields.filter((f) => /name|nom|symbol|^id$|_id$|label/.test(f)),
      objectiveIds: byQuery.get(ds.acq.queryId) ?? [],
      provenance: ds.acq.envelope.id,
    };
  });
  const relations: MaterialRelation[] = [];
  for (let i = 0; i < collections.length; i++) {
    for (let j = i + 1; j < collections.length; j++) {
      const on = collections[i]!.fields.filter((f) => collections[j]!.fields.includes(f)).slice(0, 6);
      if (on.length) relations.push({ left: collections[i]!.queryId, right: collections[j]!.queryId, on });
    }
  }
  return { collections, relations };
}

export function materialDigest(space: MaterialSpace): string {
  if (!space.collections.length) return 'matière : aucune lecture réalisée';
  const cols = space.collections.map((c) => `${c.serverName}/${c.tool} ${c.status} ${c.rowCount} ligne(s) [${c.fields.slice(0, 6).join(', ')}] #${c.provenance}`);
  const rel = space.relations.map((r) => `${r.left}↔${r.right} sur ${r.on.join(', ')}`);
  return `matière : ${cols.join(' · ')}${rel.length ? ` · relations ${rel.join(' ; ')}` : ''}`;
}

/** Une exigence est suffisante seulement si une lecture liée a réussi et expose des champs. */
export function sufficiency(reqs: ReqTemplate[], space: MaterialSpace): { ok: boolean; gaps: string[] } {
  const gaps: string[] = [];
  for (const req of reqs) {
    if (req.view === 'note' || !req.mandatory) continue;
    const cols = space.collections.filter((c) => c.objectiveIds.includes(req.id) && c.status !== 'error');
    if (!cols.length) gaps.push(`${req.label} : aucune lecture réalisée`);
    else if (cols.every((c) => c.rowCount === 0 || c.fields.length === 0)) gaps.push(`${req.label} : lecture vide`);
  }
  return { ok: gaps.length === 0, gaps };
}

/**
 * Pose une méthode sur un objectif. Le libellé, les entités, la période,
 * la population et le critère d'acceptation ne bougent pas.
 */
export function applyPattern(req: ReqTemplate, pattern: PatternProposal): ReqTemplate {
  return {
    ...req,
    view: pattern.view,
    visualization: pattern.view,
    compute: pattern.compute ?? req.compute,
    measure: pattern.measure ? [pattern.measure] : req.measure,
    measures: pattern.measure ? [pattern.measure] : req.measures,
    tool: [pattern.queryId],
    label: req.label,
    title: req.title,
    entities: req.entities,
    population: req.population,
    period: req.period,
    covers: req.covers,
    acceptance: req.acceptance,
  };
}
