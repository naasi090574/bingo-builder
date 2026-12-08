import { createRemoteJWKSet, jwtVerify } from 'npm:jose@6.1.3';
import { approvedWorkflow, audience, issuer } from './policy.mjs';

const keys = createRemoteJWKSet(new URL('/.well-known/jwks', issuer), { timeoutDuration: 4000 });
const headers = { 'Cache-Control': 'no-store' };

Deno.serve(async request => {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers });
  const auth = request.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ') || auth.length > 12000) return new Response(null, { status: 401, headers });

  try {
    const { payload } = await jwtVerify(auth.slice(7), keys, {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['iat', 'exp'],
      maxTokenAge: '5m', clockTolerance: 10
    });
    if (!approvedWorkflow(payload)) return new Response(null, { status: 403, headers });
  } catch {
    return new Response(null, { status: 401, headers });
  }

  try {
    const url = new URL('/rest/v1/game_publications', Deno.env.get('SUPABASE_URL'));
    url.search = new URLSearchParams({
      select: 'id,revision', published: 'eq.true', revision: 'not.is.null',
      'manifest->>format': 'eq.bingo-publication', 'manifest->>version': 'eq.1',
      order: 'id', limit: '1000'
    }).toString();
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) throw new Error();
    const result = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      redirect: 'error', signal: AbortSignal.timeout(6000)
    });
    if (!result.ok) throw new Error();
    const rows = await result.json();
    if (!Array.isArray(rows) || rows.length >= 1000) throw new Error();
    return Response.json(rows.map(({ id, revision }) => ({ id, revision })), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
});
