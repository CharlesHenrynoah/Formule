import https from 'node:https';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractJson, lastLlmDiagnostic, llm, llmFailureText, networkCause, providerConf, resetLlmRouteForTests } from '../src/llm.js';

describe('fournisseur LLM', () => {
  it('Inception prioritaire, mercury-3 par défaut', () => {
    const save = { ...process.env };
    process.env.INCEPTION_API_KEY = 'sk_test'; process.env.OPENAI_API_KEY = 'sk-autre'; delete process.env.FORMULE_MODEL;
    const effort = process.env.INCEPTION_REASONING_EFFORT ?? 'low';
    expect(providerConf()).toMatchObject({ label: 'inception', base: 'https://api.inceptionlabs.ai/v1', model: 'mercury-3', extra: { reasoning_effort: effort } });
    delete process.env.INCEPTION_API_KEY; delete process.env.OPENAI_API_KEY;
    expect(providerConf()).toBeNull();
    process.env = save;
  });
  it('JSON extrait d’une réponse texte', () => {
    expect(extractJson('Voici :\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('pas de json')).toBeNull();
  });
  it('retire le code réseau, y compris dans un AggregateError', () => {
    const err = new TypeError('fetch failed');
    (err as Error & { cause?: unknown }).cause = { errors: [{ code: 'ETIMEDOUT' }] };
    expect(networkCause(err)).toBe('ETIMEDOUT');
    expect(networkCause(new Error('x'))).toBeUndefined();
  });
});

function completion(content: string, finish = 'stop') {
  return JSON.stringify({ choices: [{ finish_reason: finish, message: { content } }] });
}

describe('repli IPv4', () => {
  let savedKey: string | undefined;
  beforeEach(() => { savedKey = process.env.INCEPTION_API_KEY; });
  afterEach(() => {
    vi.restoreAllMocks(); vi.unstubAllGlobals(); resetLlmRouteForTests();
    if (savedKey === undefined) delete process.env.INCEPTION_API_KEY;
    else process.env.INCEPTION_API_KEY = savedKey;
  });

  it('bascule en IPv4 quand le fetch par défaut meurt en ETIMEDOUT', async () => {
    const save = process.env.INCEPTION_API_KEY;
    process.env.INCEPTION_API_KEY = 'sk_test';
    vi.stubGlobal('fetch', vi.fn(async () => {
      const err = new TypeError('fetch failed');
      (err as Error & { cause?: unknown }).cause = { code: 'ETIMEDOUT' };
      throw err;
    }));
    vi.spyOn(https, 'request').mockImplementation(((_opts: unknown, cb: (res: EventEmitter) => void) => {
      const req = new EventEmitter() as EventEmitter & { write: () => boolean; end: () => void };
      req.write = () => true;
      req.end = () => {
        const res = new EventEmitter() as EventEmitter & { statusCode: number };
        res.statusCode = 200;
        cb(res);
        queueMicrotask(() => {
          res.emit('data', Buffer.from(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] })));
          res.emit('end');
        });
      };
      return req;
    }) as typeof https.request);
    const r = await llm.json<{ ok?: boolean }>([{ role: 'user', content: 'x' }], 5_000);
    expect(r).toEqual({ ok: true });
    expect(lastLlmDiagnostic()?.outcome).toBe('ok');
    expect(lastLlmDiagnostic()?.attempt).toBe('ipv4');
    process.env.INCEPTION_API_KEY = save;
  });

  it('nomme un délai sans en-tête, distinct d’un JSON illisible', async () => {
    process.env.INCEPTION_API_KEY = 'sk_test';
    vi.stubGlobal('fetch', vi.fn(async () => {
      const err = new TypeError('fetch failed');
      (err as Error & { cause?: unknown }).cause = { code: 'ETIMEDOUT' };
      throw err;
    }));
    vi.spyOn(https, 'request').mockImplementation((() => {
      const req = new EventEmitter() as EventEmitter & { write: () => boolean; end: () => void };
      req.write = () => true;
      req.end = () => { /* aucune réponse : le délai neuf coupe l'appel */ };
      return req;
    }) as typeof https.request);
    const r = await llm.json([{ role: 'user', content: 'x' }], 200);
    expect(r).toBeNull();
    const d = lastLlmDiagnostic();
    expect(d?.outcome).toBe('timeout');
    expect(d?.attempt).toBe('ipv4');
    expect(d?.status).toBeUndefined();
    expect(d?.detail).toMatch(/aucun en-tête/);
    expect(llmFailureText(d)).toMatch(/délai dépassé/);
    expect(llmFailureText(d)).not.toMatch(/JSON illisible|quota/);
  });

  it('nomme un quota HTTP 429', async () => {
    process.env.INCEPTION_API_KEY = 'sk_test';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('rate limit', { status: 429 })));
    const r = await llm.json([{ role: 'user', content: 'x' }], 1_000);
    expect(r).toBeNull();
    const d = lastLlmDiagnostic();
    expect(d?.outcome).toBe('http');
    expect(d?.status).toBe(429);
    expect(llmFailureText(d)).toMatch(/quota/);
  });

  it('nomme un JSON incomplet et une troncature', async () => {
    process.env.INCEPTION_API_KEY = 'sk_test';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(completion('{"a":', 'length'), { status: 200 })));
    expect(await llm.json([{ role: 'user', content: 'x' }], 1_000)).toBeNull();
    expect(lastLlmDiagnostic()?.outcome).toBe('truncated');
    expect(llmFailureText(lastLlmDiagnostic())).toMatch(/tronquée/);
    resetLlmRouteForTests();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(completion('pas de json'), { status: 200 })));
    expect(await llm.json([{ role: 'user', content: 'x' }], 1_000)).toBeNull();
    expect(lastLlmDiagnostic()?.outcome).toBe('parse');
  });
});
