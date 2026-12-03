/**
 * Exécution isolée d'une fonction générée.
 * Le contexte n'a ni processus, ni réseau, ni secrets. Le délai coupe les boucles.
 */
import vm from 'node:vm';
import { classifyGenerated, type GeneratedResult } from '@formule/contracts';

const FORBIDDEN = /\b(process|require|import|fetch|eval|Function|globalThis|window|document|localStorage|XMLHttpRequest|WebSocket|child_process)\b/;

export function runIsolated(source: string, input: unknown, timeoutMs = 80): unknown {
  const src = source.trim();
  if (src.length < 12 || src.length > 4000) throw new Error('fonction hors limites');
  if (/^async\b/.test(src)) throw new Error('fonction synchrone attendue');
  if (!/^function\b|^\([^)]*\)\s*=>/.test(src)) throw new Error('fonction pure attendue');
  if (FORBIDDEN.test(src)) throw new Error('accès hors sandbox');
  const context = vm.createContext({
    Math, Number, Object, Array, JSON, String, Boolean, Date,
    isFinite: Number.isFinite, isNaN: Number.isNaN, parseInt, parseFloat,
    input: JSON.parse(JSON.stringify(input)),
  });
  const script = new vm.Script(
    `'use strict'; (function () { const process = undefined, require = undefined, fetch = undefined, Function = undefined; return (${src})(input); })()`,
    { filename: 'formule-compute.js' },
  );
  return script.runInContext(context, { timeout: timeoutMs });
}

export function isolateGenerated(source: string, input: unknown): GeneratedResult {
  return classifyGenerated(runIsolated(source, input));
}
