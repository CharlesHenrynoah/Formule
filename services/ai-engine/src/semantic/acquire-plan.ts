import { canonicalJson } from '@formule/contracts';
import { inferDataShape, type DataShape } from '../discovery/code-adapters.js';
import { packReads, rankTools, resolveArgs, type CatalogServer, type ToolRef } from '../discovery/catalog.js';
import { validate } from '../discovery/args-synth.js';
import { norm, type ReqTemplate } from './lexicon.js';
import type { AcquisitionGroup } from './hybrid.js';
import type { McpBudget } from './budgets.js';

export interface PlannedAcquisition { ref: ToolRef; args: Record<string, unknown>; forReqIds: string[] }
export const acquisitionKey = (ref: ToolRef, args: Record<string, unknown>) => `${ref.serverId}__${ref.tool.name}__${canonicalJson(args)}`;

export type AcquisitionHints = {
  toolHints?: Map<string, string[]>;
  argHints?: Map<string, Record<string, unknown>>;
  /** Groupes IA : mutualisation + décomposition multi-entités. */
  groups?: AcquisitionGroup[];
  /**
   * `view` : la vue déjà choisie oriente série/liste.
   * `intention` : seul le texte de l'objectif oriente. La vue ne choisit pas la source.
   */
  shapeMode?: 'view' | 'intention';
};

const isDocs = (name: string) => /search_docs|documentation|readme|^docs?$/i.test(name);

/** Un indice ne retient un outil que par son nom, pas par une phrase qui le contiendrait. */
export function hintMatches(toolName: string, hint: string): boolean {
  const t = norm(toolName);
  const h = norm(hint);
  if (h.length < 3 || t.length < 3) return false;
  if (t === h) return true;
  return t.split(/[^a-z0-9]+/).some((part) => part.length >= 4 && part === h);
}

/** Forme de lecture attendue. En mode intention, la vue n'entre pas dans le choix. */
export function reqDataShape(req: ReqTemplate, mode: 'view' | 'intention' = 'view'): DataShape {
  const view = String(req.visualization ?? req.view ?? '');
  const blob = [req.label, req.population, req.period, req.measureWindow, ...(req.entities ?? []), ...(req.measures ?? req.measure ?? [])].filter(Boolean).join(' ');
  return inferDataShape(blob, mode === 'intention' ? undefined : view);
}

/**
 * Planifie les lectures MCP (dimension « source » uniquement).
 * Les transformations (FILTER/COUNT/SUM/…/NORMALIZE) s'exécutent après lecture, hors MCP.
 * Les groupes IA priorisent mutualisation et décomposition ; permissions / schéma / quotas restent déterministes.
 * Les outils documentaires sont exclus sauf si le groupe l'autorise explicitement.
 */
/** Prompt / exigence demande-t-elle explicitement de la documentation ? */
export function wantsDocumentation(prompt: string, reqs: ReqTemplate[]): boolean {
  const blob = norm([prompt, ...reqs.map((r) => `${r.label} ${(r.tool ?? []).join(' ')}`)].join(' '));
  return /\b(documentation|search_docs|readme|docs?\b|manuel|référence api|reference api)\b/.test(blob);
}

export async function planAcquisitions(
  reqs: ReqTemplate[],
  catalog: CatalogServer[],
  prompt: string,
  fileIds: string[] = [],
  excluded: ReadonlySet<string> = new Set(),
  hints: AcquisitionHints = {},
  budget?: McpBudget,
): Promise<{ planned: PlannedAcquisition[]; unresolved: string[] }> {
  const allowDocs = wantsDocumentation(prompt, reqs);
  const realConnected = catalog.some((s) => !s.demo && s.status === 'connected' && s.serverId !== 'fichiers');
  const accept = (ref: ToolRef) => ref.tool.permission === 'read' && (ref.demo ? !realConnected : true);
  const preamble = prompt.split(/\n\s*(?:#{1,4}\s*)?(?:\*\*)?(?:\d{1,2}[.)]\s+|[-•*]\s+)/)[0].trim();
  const global = preamble.length < 500 && preamble !== prompt ? preamble : '';
  const packed = await packReads(catalog, global || prompt);
  const planned: PlannedAcquisition[] = [];
  const unresolved: string[] = [];
  const seen = new Set<string>();
  const covered = new Set<string>();

  const add = (ref: ToolRef, args: Record<string, unknown>, reqIds: string[]) => {
    if (isDocs(ref.tool.name) && !allowDocs) return false;
    // Validation schéma avant planification (refuse hors contrat).
    const schema = (ref.tool.inputSchema ?? {}) as Parameters<typeof validate>[1];
    if (Object.keys(schema.properties ?? {}).length) {
      const errs = validate(args, schema);
      if (errs.length) {
        if (unresolved.length < 8) unresolved.push(`${ref.serverName} · ${ref.tool.name} : args invalides (${errs.slice(0, 2).join('; ')})`);
        return false;
      }
    }
    const key = acquisitionKey(ref, args);
    if (excluded.has(key)) return false;
    const existing = planned.find((p) => acquisitionKey(p.ref, p.args) === key);
    if (existing) {
      for (const id of reqIds) if (!existing.forReqIds.includes(id)) existing.forReqIds.push(id);
      for (const id of reqIds) covered.add(id);
      return true;
    }
    if (seen.has(key)) {
      for (const id of reqIds) covered.add(id);
      return true;
    }
    if (budget && !budget.takeRead()) {
      if (unresolved.length < 6) unresolved.push('budget MCP lectures épuisé');
      return false;
    }
    seen.add(key);
    planned.push({ ref, args, forReqIds: [...reqIds] });
    for (const id of reqIds) covered.add(id);
    return true;
  };

  const tryResolve = async (ref: ToolRef, local: string, seed: Record<string, unknown>, shape?: DataShape) => {
    const props = ref.tool.inputSchema?.properties ?? {};
    const { args: resolved, missing } = Object.keys(props).length
      ? await resolveArgs(ref, local || prompt, catalog, shape ? { shape } : undefined)
      : { args: {} as Record<string, unknown>, missing: [] as string[] };
    const args = { ...resolved };
    for (const [k, v] of Object.entries(seed)) {
      if (k in props && (args[k] === undefined || seed[k] !== undefined && typeof seed[k] !== 'undefined')) {
        // Hints IA remplissent les manques ; n'écrasent pas une valeur déjà résolue sauf si manquante.
        if (args[k] === undefined) args[k] = v;
      }
    }
    const stillMissing = (ref.tool.inputSchema?.required ?? []).filter((r) => args[r] === undefined);
    return { args, missing: stillMissing.length ? stillMissing : missing };
  };

  // 1) Groupes d'acquisition IA — plus larges d'abord pour mutualiser les lectures.
  // Partition par forme (série vs liste) : un même groupe ne doit pas forcer un historique
  // sur des ranking/bars/kpi parce que le purpose cite « courbe » ou « 30 jours ».
  const groups = [...(hints.groups ?? [])].sort((a, b) => b.forRequirementIds.length - a.forRequirementIds.length);
  for (const g of groups) {
    const reqIds = g.forRequirementIds.filter((id) => reqs.some((r) => r.id === id && r.view !== 'note'));
    if (!reqIds.length) continue;
    const byShape = new Map<DataShape, string[]>();
    for (const id of reqIds) {
      const r = reqs.find((x) => x.id === id)!;
      const sh = reqDataShape(r, hints.shapeMode ?? 'view');
      const list = byShape.get(sh) ?? [];
      list.push(id);
      byShape.set(sh, list);
    }
    const hintNames = (g.toolHints ?? []).map(norm);
    const groupAllowsDocs = allowDocs && g.dataNotDocs === false;
    const seed = { ...(g.argHints ?? {}) };
    if (g.entity) {
      for (const [k, v] of Object.entries(seed)) {
        if (typeof v === 'string') seed[k] = v.replace(/\$entity|\{entity\}/gi, g.entity);
      }
    }
    let anyShapeOk = false;
    for (const [shape, ids] of byShape) {
      const sample = reqs.find((r) => r.id === ids[0])!;
      // Local centré sur les exigences de cette forme — pas le purpose global s'il mélange courbe + top.
      const local = [
        shape === 'snapshot' ? undefined : g.purpose,
        g.entity,
        ...ids.map((id) => {
          const r = reqs.find((x) => x.id === id)!;
          return [r.label, r.population, r.period, r.measureWindow].filter(Boolean).join(' ');
        }),
        sample.label,
        global,
      ].filter(Boolean).join('\n');
      const hinted = hintNames.length
        ? catalog.flatMap((s) => s.tools
          .filter((t) => t.permission === 'read' && hintNames.some((h) => hintMatches(t.name, h)))
          .filter((t) => groupAllowsDocs || !isDocs(t.name))
          .map((tool) => ({ serverId: s.serverId, serverName: s.name, demo: s.demo, tool })))
        : [];
      const ranked = [
        ...hinted,
        ...rankTools(catalog, local || prompt, fileIds).filter((r) => groupAllowsDocs || !isDocs(r.tool.name)),
        ...packed.filter((r) => groupAllowsDocs || !isDocs(r.tool.name)),
      ];
      let ok = false;
      const tried = new Set<string>();
      for (const ref of ranked) {
        const id = `${ref.serverId}__${ref.tool.name}`;
        if (tried.has(id) || !accept(ref)) continue;
        tried.add(id);
        const { args, missing } = await tryResolve(ref, local, seed, shape);
        if (missing.length) {
          if (unresolved.length < 6) unresolved.push(`${g.id}/${shape} · ${ref.serverName} · ${ref.tool.name} : ${missing.join(', ')}`);
          continue;
        }
        if (add(ref, args, ids)) { ok = true; anyShapeOk = true; break; }
      }
      if (!ok && unresolved.length < 8) unresolved.push(`${g.id}/${shape} : aucune lecture compatible`);
    }
    if (!anyShapeOk && unresolved.length < 8) unresolved.push(`${g.id} : aucune lecture compatible pour le groupe`);
  }

  // 2) Exigences non couvertes par un groupe.
  for (const req of reqs) {
    if (req.view === 'note' || covered.has(req.id)) continue;
    // Toutes les exigences du contrat restent planifiées (pipeline inclus), même si la lecture échouera plus tard → status unavailable.
    const shape = reqDataShape(req, hints.shapeMode ?? 'view');
    const ops = (req.pipeline?.steps ?? []).map((s) => s.op).join(' ');
    const text = [req.label, req.population, req.period, ...(req.entities ?? []), ...(req.measures ?? req.measure ?? []), ops].filter(Boolean).join(' ');
    const scopeText = (req.operation ?? req.agg) === 'ratio' && req.scopeSize != null
      ? (req.entities ?? []).reduce((str, e) => str.replaceAll(e, '').replaceAll(e.toLowerCase(), ''), text)
      : text;
    const local = [scopeText, req.scopeSize != null ? 'top ' + req.scopeSize : undefined, req.period, req.measureWindow, req.inputUnit ?? (req.unit === '%' ? undefined : req.unit), global].filter(Boolean).join('\n');

    // Décomposition multi-entités si plusieurs entités et pas encore de groupe.
    const entities = req.entities?.length && req.entities.length > 1 ? req.entities : [undefined];
    let anyOk = false;
    for (const entity of entities) {
      const hintNames = (hints.toolHints?.get(req.id) ?? req.tool.filter((t) => t !== '*')).map(norm);
      const hinted = hintNames.length
        ? catalog.flatMap((s) => s.tools.filter((t) => t.permission === 'read' && !isDocs(t.name) && hintNames.some((h) => hintMatches(t.name, h))).map((tool) => ({ serverId: s.serverId, serverName: s.name, demo: s.demo, tool })))
        : [];
      const ranked = [
        ...hinted,
        ...rankTools(catalog, [local, entity].filter(Boolean).join('\n') || prompt, fileIds).filter((r) => !isDocs(r.tool.name)),
        ...packed.filter((r) => !isDocs(r.tool.name)),
        ...rankTools(catalog, prompt, fileIds).filter((r) => !isDocs(r.tool.name)),
        // Documentation uniquement si la consigne le demande explicitement.
        ...(allowDocs ? rankTools(catalog, local || prompt, fileIds).filter((r) => isDocs(r.tool.name)) : []),
      ];
      const seed = { ...(hints.argHints?.get(req.id) ?? {}) };
      if (entity) {
        // Pas de special-case fournisseur : clés génériques id/symbol/name uniquement.
        const hasId = Object.keys(seed).some((k) => /^(id|symbol|name|slug|asset)$/i.test(k) || /(_id|Id)$/.test(k));
        if (!hasId) seed.id = entity;
      }
      const tried = new Set<string>();
      let ok = false;
      for (const ref of ranked) {
        const id = `${ref.serverId}__${ref.tool.name}`;
        if (tried.has(id) || !accept(ref)) continue;
        tried.add(id);
        const { args, missing } = await tryResolve(ref, [local, entity].filter(Boolean).join('\n'), seed, shape);
        if (missing.length) {
          if (unresolved.length < 6) unresolved.push(`${req.id} · ${ref.serverName} · ${ref.tool.name} : ${missing.join(', ')}`);
          continue;
        }
        if (!add(ref, args, [req.id])) continue;
        ok = true;
        anyOk = true;
        break;
      }
      if (!ok && entities.length === 1 && unresolved.length < 8) unresolved.push(`${req.id} : aucune lecture autorisée compatible`);
    }
    if (!anyOk && entities.length > 1 && unresolved.length < 8) unresolved.push(`${req.id} : décomposition multi-entités sans lecture compatible`);
  }

  return { planned, unresolved };
}
