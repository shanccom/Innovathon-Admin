import { expect, it, vi } from 'vitest';
import { forwardCertificates } from '../api/certificates.js';

const endpoint = 'https://script.google.com/macros/s/new-deployment/exec';
const request = (body = { action: 'list' }) => ({
  method: 'POST', headers: { authorization: 'Bearer a.b.c' }, body,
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
