import https from 'node:https';
import { redactString } from '@formule/contracts';

/**
 * Fournisseur LLM interchangeable (API OpenAI-compatible). Ordre de résolution :
 *   1. INCEPTION_API_KEY → Inception Mercury (https://api.inceptionlabs.ai/v1, modèle mercury-3 par défaut)
 *   2. OPENAI_API_KEY    → OPENAI_BASE_URL (OpenAI par défaut)
 *   3. aucune clé        → mock déterministe, marqué « Démo »
 * Le modèle propose ; il ne reçoit aucun secret et n'accorde aucune permission.
 * Les variables sont lues à l'appel (le .env est chargé par service-kit).
 */
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface LlmCallOptions { reasoningEffort?: 'low' | 'medium' | 'high' }
export type LlmOutcome = 'ok' | 'timeout' | 'network' | 'http' | 'empty' | 'parse' | 'truncated';
export interface LlmDiagnostic {
  at: string;
  label: string;
  model: string;
  elapsedMs: number;
  attempt: 'default' | 'ipv4';
  effort: string;
  status?: number;
  /** Présent seulement si les en-têtes HTTP sont arrivés avant la fin de l'appel. */
  headersMs?: number;
  finishReason?: string;
  contentChars: number;
  outcome: LlmOutcome;
  detail: string;
  /** Extrait de la sortie, jamais journalisé. Sert uniquement à une réparation de format. */
  excerpt?: string;
}
export interface Llm { name: 'openai-compatible' | 'mock'; json<T>(messages: ChatMessage[], timeoutMs?: number, options?: LlmCallOptions): Promise<T | null> }

interface ProviderConf { label: string; key: string; base: string; model: string; extra: Record<string, unknown> }
export function providerConf(): ProviderConf | null {
  // low par défaut : medium/high allonge chaque appel (interprétation + liaison + correction) de plusieurs secondes.
  if (process.env.INCEPTION_API_KEY) return { label: 'inception', key: process.env.INCEPTION_API_KEY, base: (process.env.INCEPTION_BASE_URL ?? 'https://api.inceptionlabs.ai/v1').replace(/\/$/, ''), model: process.env.FORMULE_MODEL ?? 'mercury-3', extra: { reasoning_effort: process.env.INCEPTION_REASONING_EFFORT ?? 'low' } };
  if (process.env.OPENAI_API_KEY) return { label: 'openai', key: process.env.OPENAI_API_KEY, base: (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''), model: process.env.FORMULE_MODEL ?? 'gpt-4o-mini', extra: {} };
  return null;
}

/** Extrait le premier objet JSON d'une réponse texte (si le mode JSON natif n'est pas accepté). */
export function extractJson<T>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const src = fenced ? fenced[1] : text;
  const start = src.indexOf('{'); const end = src.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(src.slice(start, end + 1)) as T; } catch { return null; }
}

/** Codes où le chemin par défaut (souvent IPv6) est mort et où l’IPv4 du même hôte répond encore. */
const IPV4_RETRY = new Set(['ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN']);
/** Le chemin par défaut a déjà échoué dans ce processus : les appels suivants partent en IPv4. */
let preferIpv4 = false;
let lastDiagnostic: LlmDiagnostic | null = null;

export function lastLlmDiagnostic(): LlmDiagnostic | null { return lastDiagnostic; }
export function resetLlmRouteForTests(): void { preferIpv4 = false; lastDiagnostic = null; }

export function networkCause(e: unknown): string | undefined {
  const c = (e as { cause?: { code?: string; errors?: { code?: string }[] } })?.cause;
  return c?.code ?? c?.errors?.find((x) => x?.code)?.code;
}

function isAbort(e: unknown): boolean {
  const err = e as { name?: string; message?: string; code?: string | number; cause?: { code?: string | number } };
  const code = err?.code ?? err?.cause?.code;
  return err?.name === 'AbortError' || code === 20 || code === '20' || code === 'ABORT_ERR' || /aborted/i.test(err?.message ?? '');
}

function httpDetail(status: number, body: string): string {
  if (status === 429) return 'quota ou limite de débit';
  if (status === 401 || status === 403) return 'authentification refusée';
  if (status === 408 || status === 504) return 'délai côté fournisseur';
  if (status >= 500) return 'indisponibilité fournisseur';
  return redactString(body).slice(0, 160);
}

/** Phrase affichée à l'utilisateur. Distingue délai, HTTP, vide, JSON et troncature. */
export function llmFailureText(d: LlmDiagnostic | null): string {
  if (!d) return 'Aucune réponse du LLM : appel non tracé.';
  const status = d.status == null ? 'aucun statut HTTP' : `HTTP ${d.status}`;
  const kind: Record<LlmOutcome, string> = {
    ok: 'réponse exploitable',
    timeout: 'délai dépassé avant la fin de la réponse',
    network: 'réseau indisponible',
    http: 'erreur du fournisseur',
    empty: 'réponse vide',
    parse: 'JSON illisible',
    truncated: 'réponse tronquée',
  };
  const headers = d.headersMs == null ? '' : ` · en-têtes à ${d.headersMs} ms`;
  return `${kind[d.outcome]} · ${d.label}/${d.model} · ${d.elapsedMs} ms · essai ${d.attempt} · ${status}${headers} · fin ${d.finishReason ?? 'absente'} · ${d.contentChars} caractères · effort ${d.effort}${d.detail ? ` · ${d.detail}` : ''}`;
}

export function llmRetryable(d: LlmDiagnostic | null): boolean {
  if (!d || d.outcome === 'ok') return false;
  if (d.outcome === 'http') return d.status != null && [408, 502, 503, 504].includes(d.status);
  return true;
}

interface TransportMeta { status?: number; headersMs?: number }

/** POST forcé en IPv4. Le fetch global de Node reste sur l’IPv6 mort (ETIMEDOUT) sans basculer. */
function postIpv4(url: string, body: string, headers: Record<string, string>, signal: AbortSignal): Promise<Response & TransportMeta> {
  const u = new URL(url);
  const payload = Buffer.from(body);
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError', code: 20 }));
    if (signal.aborted) { abort(); return; }
    const req = https.request({
      protocol: u.protocol, hostname: u.hostname, port: u.port || 443, path: `${u.pathname}${u.search}`,
      method: 'POST', family: 4, headers: { ...headers, 'content-length': String(payload.length) }, signal,
    }, (res) => {
      const headersMs = Date.now() - started;
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c as Buffer));
      res.on('end', () => {
        signal.removeEventListener('abort', abort);
        const response = new Response(Buffer.concat(chunks), { status: res.statusCode ?? 500 }) as Response & TransportMeta;
        response.headersMs = headersMs;
        resolve(response);
      });
      res.on('error', (e) => reject(Object.assign(e, { status: res.statusCode, headersMs })));
    });
    signal.addEventListener('abort', abort, { once: true });
    req.on('error', reject);
    req.end(payload);
  });
}

function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return run(ctrl.signal).finally(() => clearTimeout(t));
}

/** Le chemin par défaut n'emprunte qu'une courte fenêtre. L'IPv4 reçoit ensuite le délai entier, neuf. */
async function post(conf: ProviderConf, body: Record<string, unknown>, timeoutMs: number): Promise<{ res: Response & TransportMeta; attempt: 'default' | 'ipv4' }> {
  const url = `${conf.base}/chat/completions`;
  const payload = JSON.stringify(body);
  const headers = { 'content-type': 'application/json', Authorization: `Bearer ${conf.key}` };
  const ipv4 = () => withTimeout(timeoutMs, (signal) => postIpv4(url, payload, headers, signal));
  if (preferIpv4) return { res: await ipv4(), attempt: 'ipv4' };
  try {
    const res = await withTimeout(Math.min(4_000, timeoutMs), (signal) => fetch(url, { method: 'POST', signal, headers, body: payload }));
    return { res, attempt: 'default' };
  } catch (e) {
    const code = networkCause(e);
    if (!isAbort(e) && !(code && IPV4_RETRY.has(code))) throw e;
    preferIpv4 = true;
    console.warn(`[ai-engine] LLM ${conf.label} ${isAbort(e) ? 'délai du chemin par défaut' : code} — repli IPv4, délai neuf ${timeoutMs} ms`);
    return { res: await ipv4(), attempt: 'ipv4' };
  }
}

function note(conf: ProviderConf, d: Omit<LlmDiagnostic, 'at' | 'label' | 'model'>): void {
  lastDiagnostic = { at: new Date().toISOString(), label: conf.label, model: conf.model, ...d };
  const { excerpt: _excerpt, ...visible } = lastDiagnostic;
  const line = `[ai-engine] LLM ${visible.label}/${visible.model} outcome=${visible.outcome} elapsed=${visible.elapsedMs}ms attempt=${visible.attempt} status=${visible.status ?? '-'} headersMs=${visible.headersMs ?? '-'} finish=${visible.finishReason ?? '-'} chars=${visible.contentChars} effort=${visible.effort} detail=${visible.detail}`;
  if (visible.outcome === 'ok') console.log(line);
  else console.warn(line);
}

const remote: Llm = {
  name: 'openai-compatible',
  async json<T>(messages: ChatMessage[], timeoutMs = 45_000, options?: LlmCallOptions): Promise<T | null> {
    const conf = providerConf(); if (!conf) return null;
    const started = Date.now();
    const effort = (conf.label === 'inception' ? options?.reasoningEffort ?? String(conf.extra.reasoning_effort ?? 'low') : 'n/a');
    const extra = { ...conf.extra };
    if (conf.label === 'inception' && options?.reasoningEffort) extra.reasoning_effort = options.reasoningEffort;
    const fail = (partial: Omit<LlmDiagnostic, 'at' | 'label' | 'model' | 'elapsedMs' | 'effort'> & { attempt?: 'default' | 'ipv4' }) => {
      note(conf, { elapsedMs: Date.now() - started, effort, attempt: partial.attempt ?? 'default', contentChars: partial.contentChars, outcome: partial.outcome, detail: partial.detail, status: partial.status, headersMs: partial.headersMs, finishReason: partial.finishReason, excerpt: partial.excerpt });
      return null;
    };
    try {
      const base = { model: conf.model, ...extra, messages };
      let { res, attempt } = await post(conf, { ...base, response_format: { type: 'json_object' } }, timeoutMs);
      // certains fournisseurs refusent response_format : on réessaie en texte et on extrait le JSON
      if (res.status === 400 || res.status === 422) {
        const again = await post(conf, { ...base, messages: [...messages, { role: 'user', content: 'Réponds uniquement par un objet JSON valide.' }] }, timeoutMs);
        res = again.res; attempt = again.attempt;
      }
      const body = await res.text();
      if (!res.ok) return fail({ attempt, outcome: 'http', status: res.status, headersMs: res.headersMs, contentChars: body.length, detail: httpDetail(res.status, body) });
      let parsedBody: { choices?: { finish_reason?: string; message?: { content?: string } }[] };
      try { parsedBody = JSON.parse(body) as typeof parsedBody; }
      catch { return fail({ attempt, outcome: 'parse', status: res.status, headersMs: res.headersMs, contentChars: body.length, detail: 'enveloppe fournisseur illisible', excerpt: body.slice(0, 1500) }); }
      const choice = parsedBody.choices?.[0];
      const content = choice?.message?.content ?? '';
      const finish = choice?.finish_reason;
      if (!content.trim()) return fail({ attempt, outcome: 'empty', status: res.status, headersMs: res.headersMs, finishReason: finish, contentChars: 0, detail: 'message sans contenu' });
      const value = extractJson<T>(content);
      if (value == null) {
        return fail({
          attempt, outcome: finish === 'length' ? 'truncated' : 'parse', status: res.status, headersMs: res.headersMs,
          finishReason: finish, contentChars: content.length, excerpt: content.slice(0, 1500),
          detail: finish === 'length' ? 'finish_reason=length' : 'objet JSON introuvable ou incomplet',
        });
      }
      note(conf, { elapsedMs: Date.now() - started, effort, attempt, outcome: 'ok', status: res.status, headersMs: res.headersMs, finishReason: finish, contentChars: content.length, detail: '' });
      return value;
    } catch (e) {
      const err = e as Error & TransportMeta;
      const aborted = isAbort(e);
      return fail({
        attempt: preferIpv4 ? 'ipv4' : 'default',
        outcome: aborted ? 'timeout' : 'network',
        status: err.status, headersMs: err.headersMs, contentChars: 0,
        detail: aborted
          ? (err.headersMs == null ? 'aucun en-tête HTTP avant le délai' : 'réponse commencée puis délai')
          : (networkCause(e) ?? err.message ?? 'réseau'),
      });
    }
  },
};
const mock: Llm = { name: 'mock', async json() { return null; } };

export const llm: Llm = { get name() { return providerConf() ? 'openai-compatible' : 'mock'; }, json: (m, t) => (providerConf() ? remote.json(m, t) : mock.json(m, t)) } as Llm;
export const isDemoMode = () => providerConf() === null;

/** Vérification au démarrage : un appel minimal, résultat journalisé (jamais la clé). */
export async function probeLlm(): Promise<{ ok: boolean; detail: string }> {
  const conf = providerConf();
  if (!conf) return { ok: false, detail: 'aucune clé : mode démo' };
  const r = await remote.json<{ ok?: boolean }>([{ role: 'user', content: 'Réponds {"ok": true}' }], 20_000);
  return r?.ok ? { ok: true, detail: `${conf.label} · ${conf.model} joignable` } : { ok: false, detail: `${conf.label} · ${conf.model} injoignable ou réponse non JSON : repli sur la compréhension déterministe` };
}
