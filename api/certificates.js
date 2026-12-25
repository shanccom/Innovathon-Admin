// Set this once after deploying the 2026 project. Vite and Vercel import the same handler.
const CERTIFICATES_2026_EXEC_URL = 'https://script.google.com/macros/s/AKfycbw4NizGOvcgoijCy9NvfviHpcyEv9kDEYvjXLFovcU0NjN2x4o6F5sv7VANYGVs-MPY/exec';

function failure(status, error) {
  return { status, body: { ok: false, error } };
}

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 2048) throw new Error('Invalid body');
  }
  return JSON.parse(raw);
}

export async function forwardCertificates(req, endpoint, upstream = fetch) {
  if (req.method !== 'POST') return failure(405, 'INVALID_REQUEST');
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) {
    return failure(503, 'NOT_CONFIGURED');
  }
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token || token.length > 4096) return failure(401, 'INVALID_TOKEN');
  let body;
  try {
    body = await readBody(req);
    if (!body || !['list', 'generate'].includes(body.action) ||
        Object.keys(body).some(key => !['action', 'ids'].includes(key)) || JSON.stringify(body).length > 2048) {
      return failure(400, 'INVALID_REQUEST');
    }
  } catch {
    return failure(400, 'INVALID_REQUEST');
  }
  try {
    const response = await upstream(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, idToken: token }), redirect: 'follow',
      signal: AbortSignal.timeout(body.action === 'list' ? 25000 : 90000),
    });
    if ([401, 403].includes(response.status)) return failure(502, 'DEPLOYMENT_ACCESS');
    if (!response.ok) return failure(502, 'UNAVAILABLE');
    const result = await response.json().catch(() => null);
    if (!result) return failure(502, 'DEPLOYMENT_RESPONSE');
    if (result?.ok === true && result.data) return { status: 200, body: result };
    const codes = new Map([
      ['FORBIDDEN', 403], ['INVALID_TOKEN', 401], ['BUSY', 409], ['SELECTION_CHANGED', 409],
      ['CONFIGURATION', 503], ['CONFLICT', 409], ['INVALID_REQUEST', 400],
      ['ACCESS_UNAVAILABLE', 502], ['ROSTER_ACCESS', 503], ['ROSTER_TAB', 503],
      ['ROSTER_INVALID', 503], ['GENERATION_FAILED', 502],
    ]);
    if (codes.has(result?.error)) {
      if (result.error === 'GENERATION_FAILED' && /^[A-Z_]{2,24}$/.test(result?.stage || '')) {
        return { status: 502, body: { ok: false, error: 'GENERATION_FAILED', stage: result.stage } };
      }
      return failure(codes.get(result.error), result.error);
    }
  } catch {
    // The upstream request can still complete. Do not automatically repeat a generation.
  }
  return failure(502, 'UNAVAILABLE');
}

export default async function certificates(req, res) {
  const { status, body } = await forwardCertificates(req, CERTIFICATES_2026_EXEC_URL);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(JSON.stringify(body));
}
