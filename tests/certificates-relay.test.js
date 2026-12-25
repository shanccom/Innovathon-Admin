import { expect, it, vi } from 'vitest';
import certificates, { forwardCertificates } from '../api/certificates.js';

const endpoint = 'https://script.google.com/macros/s/new-deployment/exec';
const request = (body = { action: 'list' }) => ({
  method: 'POST', headers: { authorization: 'Bearer a.b.c' }, body,
});

it('routes the deployed handler to the configured 2026 web app without any network access', async () => {
  const result = { ok: true, data: { rows: [] } };
  const upstream = vi.fn(async () => ({ ok: true, json: async () => result }));
  vi.stubGlobal('fetch', upstream);
  const res = { setHeader: vi.fn(), end: vi.fn() };
  try {
    await certificates(request(), res);
    expect(upstream).toHaveBeenCalledExactlyOnceWith(
      'https://script.google.com/macros/s/AKfycbw4NizGOvcgoijCy9NvfviHpcyEv9kDEYvjXLFovcU0NjN2x4o6F5sv7VANYGVs-MPY/exec',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.end).toHaveBeenCalledWith(JSON.stringify(result));
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  [() => new Response('', { status: 403 }), 502, 'DEPLOYMENT_ACCESS'],
  [() => new Response('<html>private sign-in form</html>'), 502, 'DEPLOYMENT_RESPONSE'],
  [() => Response.json({ ok: false, error: 'ROSTER_ACCESS' }), 503, 'ROSTER_ACCESS'],
  [() => Response.json({ ok: false, error: 'ACCESS_UNAVAILABLE' }), 502, 'ACCESS_UNAVAILABLE'],
])('preserves safe diagnostics without exposing the upstream response', async (response, status, error) => {
  expect(await forwardCertificates(request(), endpoint, async () => response())).toEqual({
    status, body: { ok: false, error },
  });
});

it('does not send credentials to an unconfigured or invalid deployment or accept GET', async () => {
  const upstream = vi.fn();
  for (const url of ['', 'https://example.org/exec', endpoint + '?other=1']) {
    expect((await forwardCertificates(request(), url, upstream)).status).toBe(503);
  }
  expect((await forwardCertificates({ ...request(), method: 'GET' }, endpoint, upstream)).status).toBe(405);
  expect((await forwardCertificates({ ...request(), headers: {} }, endpoint, upstream)).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
});

it('forwards sanitized generation stage diagnostics when present', async () => {
  expect(await forwardCertificates(request({ action: 'generate', ids: ['a-1'] }), endpoint, async () =>
    Response.json({ ok: false, error: 'GENERATION_FAILED', stage: 'RENDER' }))).toEqual({
    status: 502, body: { ok: false, error: 'GENERATION_FAILED', stage: 'RENDER' },
  });
  expect(await forwardCertificates(request({ action: 'generate', ids: ['a-1'] }), endpoint, async () =>
    Response.json({ ok: false, error: 'GENERATION_FAILED', stage: 'https://secret.example' }))).toEqual({
    status: 502, body: { ok: false, error: 'GENERATION_FAILED' },
  });
});

it('uses POST and forwards only to the new fixed endpoint with the authenticated session', async () => {
  const result = { ok: true, data: { rows: [] } };
  const upstream = vi.fn(async () => ({ ok: true, json: async () => result }));
  expect(await forwardCertificates(request(), endpoint, upstream)).toEqual({ status: 200, body: result });
  expect(upstream).toHaveBeenCalledWith(endpoint, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ action: 'list', idToken: 'a.b.c' }),
  }));
  upstream.mockRejectedValueOnce(new Error('secret'));
  expect((await forwardCertificates(request(), endpoint, upstream)).body).toEqual({ ok: false, error: 'UNAVAILABLE' });
});
