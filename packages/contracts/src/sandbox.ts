/**
 * Bac à sable fixe. La logique est générée ; l'environnement ne l'est pas.
 * Une fonction pure reçoit les lignes et rend des parts. Pas de fichier, de réseau, ni de global.
 */

const FORBIDDEN = /\b(process|require|import|fetch|eval|Function|globalThis|window|document|localStorage|XMLHttpRequest|WebSocket|child_process)\b/;

export interface ComputedGroup { label: string; value: number; count: number }
export interface ComputedPoint { t: number; v: number }

export type GeneratedResult =
  | { kind: 'groups'; groups: ComputedGroup[] }
  | { kind: 'scalar'; value: number }
  | { kind: 'series'; points: ComputedPoint[] }
  | { kind: 'matrix'; matrix: number[][] }
  | { kind: 'rows'; rows: Record<string, unknown>[] };

/** Classe le retour d'une fonction générée. Le format n'est pas imposé à l'avance. */
export function classifyGenerated(value: unknown): GeneratedResult {
  if (typeof value === 'number' && Number.isFinite(value)) return { kind: 'scalar', value };
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    if (typeof rec.value === 'number' && Number.isFinite(rec.value) && rec.name == null && rec.label == null) {
      return { kind: 'scalar', value: rec.value };
    }
  }
  if (Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every((row) => Array.isArray(row) && row.length === value.length && row.every((n) => typeof n === 'number' && Number.isFinite(n)))) {
    return { kind: 'matrix', matrix: value as number[][] };
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 500) throw new Error('résultat illisible');
  const rows = value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) as Record<string, unknown>[];
  if (rows.length !== value.length) throw new Error('résultat illisible');
  const isGroup = (r: Record<string, unknown>) => {
    const label = r.name ?? r.label;
    return typeof label === 'string' && !!label.trim() && typeof r.value === 'number' && Number.isFinite(r.value) && r.t == null && r.time == null;
  };
  const pointTime = (r: Record<string, unknown>) => {
    const t = r.t ?? r.time ?? r.date;
    if (typeof t === 'number' && Number.isFinite(t)) return t;
    if (typeof t === 'string' && Number.isFinite(Date.parse(t))) return Date.parse(t);
    return null;
  };
  const isPoint = (r: Record<string, unknown>) => {
    const v = r.v ?? r.value;
    return pointTime(r) != null && typeof v === 'number' && Number.isFinite(v);
  };
  if (rows.every(isGroup)) {
    if (rows.length > 24) throw new Error('trop de parts');
    return {
      kind: 'groups',
      groups: rows.map((r) => ({ label: String(r.name ?? r.label).slice(0, 40), value: r.value as number, count: r.value as number })),
    };
  }
  if (rows.every(isPoint)) {
    return {
      kind: 'series',
      points: rows.map((r) => ({ t: pointTime(r)!, v: (r.v ?? r.value) as number })),
    };
  }
  return { kind: 'rows', rows: rows.slice(0, 200) };
}

export function runPure<T = unknown>(source: string, input: unknown): T {
  const src = source.trim();
  if (src.length < 12 || src.length > 4000) throw new Error('fonction hors limites');
  if (!/^(?:async\s+)?function\b|^\([^)]*\)\s*=>/.test(src)) throw new Error('fonction pure attendue');
  if (FORBIDDEN.test(src)) throw new Error('accès hors sandbox');
  const factory = new Function(
    'input',
    `'use strict'; const process=undefined, require=undefined, fetch=undefined, window=undefined, document=undefined, globalThis=undefined, Function=undefined; return (${src})(input);`,
  );
  return factory(structuredClone(input)) as T;
}

/** Normalise le retour généré : [{ name|label, value }]. Une autre forme est un refus, pas une agrégation de remplacement. */
export function groupsFromCompute(source: string, rows: unknown[]): { groups: ComputedGroup[]; others: null; total: number; skipped: number } {
  const out = classifyGenerated(runPure<unknown>(source, rows));
  if (out.kind !== 'groups') throw new Error(`parts attendues, reçu ${out.kind}`);
  return { groups: out.groups, others: null, total: out.groups.reduce((a, g) => a + g.value, 0), skipped: 0 };
}
