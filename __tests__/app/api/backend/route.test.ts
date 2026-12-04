/**
 * Regression test for a real bug: this proxy silently dropped every request header not on its
 * fixed forward-list, including x-workspace-slug/x-workspace-id — the one documented mechanism
 * (API_CONTRACT.md's "Workspace Resolution" order, step 1) `formsService.getForms()` relies on
 * to scope GET /api/forms to the right personal/workspace context. The frontend fix was a no-op
 * end-to-end until this proxy actually forwarded the header too.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/backend/[...path]/route';
import { SESSION_COOKIE_NAME } from '@/lib/sessionCookie';

function makeRequest(path: string, headers: Record<string, string> = {}): NextRequest {
  const req = new NextRequest(`http://localhost:3000/api/backend/${path}`, { headers });
  req.cookies.set(SESSION_COOKIE_NAME, 'server-only.jwt');
  return req;
}

describe('BFF proxy — header forwarding', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://backend.example');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ forms: [] }), { status: 200 })));
  });

  it('forwards x-workspace-slug to the real backend', async () => {
    const req = makeRequest('api/forms', { 'x-workspace-slug': 'acme' });
    await GET(req, { params: Promise.resolve({ path: ['api', 'forms'] }) });

    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentHeaders = init.headers as Headers;
    expect(sentHeaders.get('x-workspace-slug')).toBe('acme');
  });

  it('forwards x-workspace-id to the real backend', async () => {
    const req = makeRequest('api/forms', { 'x-workspace-id': 'w-123' });
    await GET(req, { params: Promise.resolve({ path: ['api', 'forms'] }) });

    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentHeaders = init.headers as Headers;
    expect(sentHeaders.get('x-workspace-id')).toBe('w-123');
  });

  it('does not send a workspace header at all when the caller sent none', async () => {
    const req = makeRequest('api/forms');
    await GET(req, { params: Promise.resolve({ path: ['api', 'forms'] }) });

    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentHeaders = init.headers as Headers;
    expect(sentHeaders.has('x-workspace-slug')).toBe(false);
    expect(sentHeaders.has('x-workspace-id')).toBe(false);
  });

  it('sends the shared proxy secret to the backend when configured, and never one the caller supplied', async () => {
    vi.stubEnv('BACKEND_PROXY_SECRET', 'shared-secret');
    await GET(makeRequest('api/forms', { 'x-proxy-secret': 'caller-guess' }), { params: Promise.resolve({ path: ['api', 'forms'] }) });
    let [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Headers).get('x-proxy-secret')).toBe('shared-secret');

    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://backend.example');
    (fetch as ReturnType<typeof vi.fn>).mockClear();
    await GET(makeRequest('api/forms', { 'x-proxy-secret': 'caller-guess' }), { params: Promise.resolve({ path: ['api', 'forms'] }) });
    [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Headers).has('x-proxy-secret')).toBe(false);
  });

  // The whitelist must be closed, not just "includes the workspace
  // headers": an arbitrary header the caller sends must never reach the real backend un-vetted.
  it('does not forward an arbitrary header the caller sent (whitelist is closed)', async () => {
    const req = makeRequest('api/forms', { 'x-evil-header': 'smuggled', 'x-forwarded-host': 'evil.example' });
    await GET(req, { params: Promise.resolve({ path: ['api', 'forms'] }) });

    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentHeaders = init.headers as Headers;
    expect(sentHeaders.has('x-evil-header')).toBe(false);
    expect(sentHeaders.has('x-forwarded-host')).toBe(false);
  });
});

// Events/audit routes live under the already-allowlisted
// 'workspaces' and 'forms' roots (GET /api/workspaces/:id/events|audit, GET /api/forms/:id/events),
// so no new ALLOWED_API_ROOTS entry is needed. Asserted here rather than guessed.
describe('BFF proxy — allowlist', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://backend.example');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ events: [] }), { status: 200 })));
  });

  it('allows GET /api/workspaces/:id/events (Sprint 10 events table)', async () => {
    const req = makeRequest('api/workspaces/w1/events');
    const res = await GET(req, { params: Promise.resolve({ path: ['api', 'workspaces', 'w1', 'events'] }) });
    expect(res.status).not.toBe(404);
    expect(fetch).toHaveBeenCalled();
  });

  it('allows GET /api/workspaces/:id/audit', async () => {
    const req = makeRequest('api/workspaces/w1/audit');
    const res = await GET(req, { params: Promise.resolve({ path: ['api', 'workspaces', 'w1', 'audit'] }) });
    expect(res.status).not.toBe(404);
    expect(fetch).toHaveBeenCalled();
  });

  it('allows GET /api/forms/:id/events', async () => {
    const req = makeRequest('api/forms/f1/events');
    const res = await GET(req, { params: Promise.resolve({ path: ['api', 'forms', 'f1', 'events'] }) });
    expect(res.status).not.toBe(404);
    expect(fetch).toHaveBeenCalled();
  });

  // Saved views live under their own root; the
  // allowlist trap this same describe block already documents for events/audit above.
  it('allows GET /api/views (Sprint 12 saved views)', async () => {
    const req = makeRequest('api/views');
    const res = await GET(req, { params: Promise.resolve({ path: ['api', 'views'] }) });
    expect(res.status).not.toBe(404);
    expect(fetch).toHaveBeenCalled();
  });

  it('lets a visitor with no session read the ready-made Looks (a 401 would send a guest builder to /login)', async () => {
    const res = await GET(new NextRequest('http://localhost/api/backend/api/form-looks'), { params: Promise.resolve({ path: ['api', 'form-looks'] }) });
    expect(res.status).toBe(200);
  });

  // Saved form styles ("Save my style") live under their own root: without the allowlist entry every call 404s through the BFF.
  it('allows GET, POST, PATCH and DELETE under /api/form-styles', async () => {
    const { POST, PATCH, DELETE } = await import('@/app/api/backend/[...path]/route');
    const list = await GET(makeRequest('api/form-styles'), { params: Promise.resolve({ path: ['api', 'form-styles'] }) });
    expect(list.status).not.toBe(404);
    for (const [handler, method] of [[POST, 'POST'], [PATCH, 'PATCH'], [DELETE, 'DELETE']] as const) {
      const path = method === 'POST' ? ['api', 'form-styles'] : ['api', 'form-styles', 's1'];
      const res = await handler(new NextRequest(`http://localhost/api/backend/${path.join('/')}`, { method, body: method === 'DELETE' ? undefined : '{}' }), { params: Promise.resolve({ path }) });
      expect(res.status, method).not.toBe(404);
    }
  });

  // Photos from Unsplash (the picture picker) live under their own root, like the roots above.
  it('allows GET and POST under /api/unsplash', async () => {
    const { POST } = await import('@/app/api/backend/[...path]/route');
    const res = await GET(makeRequest('api/unsplash/featured'), { params: Promise.resolve({ path: ['api', 'unsplash', 'featured'] }) });
    expect(res.status).not.toBe(404);
    const path = ['api', 'unsplash', 'download'];
    const post = await POST(new NextRequest(`http://localhost/api/backend/${path.join('/')}`, { method: 'POST', body: '{}' }), { params: Promise.resolve({ path }) });
    expect(post.status).not.toBe(404);
  });

  // The sign-in reply carries the account's colour theme; a readable copy of it is set as a cookie so the first paint of the next visit has the
  // right colours even on a browser with nothing saved (otherwise it shows light until the session check answers).
  it('sets a readable beginso_theme cookie from the sign-in reply, and still keeps the token out of the body', async () => {
    const { POST } = await import('@/app/api/backend/[...path]/route');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, token: 'real.jwt', user: { theme: 'dark' } }), { status: 200 })));
    const path = ['api', 'auth', 'session'];
    const res = await POST(new NextRequest('http://localhost:3000/api/backend/api/auth/session', { method: 'POST', body: '{}' }), { params: Promise.resolve({ path }) });
    const cookies = res.headers.getSetCookie();
    expect(cookies.find((c) => c.startsWith('beginso_theme='))).toMatch(/^beginso_theme=dark;/);
    expect(cookies.find((c) => c.startsWith('beginso_theme='))).not.toMatch(/HttpOnly/i);
    expect(cookies.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`))).toMatch(/HttpOnly/i);
    expect(JSON.stringify(await res.json())).not.toContain('real.jwt');
  });

  it('sets no theme cookie when the reply has no valid theme', async () => {
    const { POST } = await import('@/app/api/backend/[...path]/route');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, token: 'real.jwt', user: { theme: 'neon' } }), { status: 200 })));
    const res = await POST(new NextRequest('http://localhost:3000/api/backend/api/auth/session', { method: 'POST', body: '{}' }), { params: Promise.resolve({ path: ['api', 'auth', 'session'] }) });
    expect(res.headers.getSetCookie().some((c) => c.startsWith('beginso_theme='))).toBe(false);
  });

  it('rejects an unknown root with 404 "Backend path is not allowed"', async () => {
    const req = makeRequest('api/not-a-real-root');
    const res = await GET(req, { params: Promise.resolve({ path: ['api', 'not-a-real-root'] }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error ?? body.message).toMatch(/not allowed/i);
  });
});

describe('BFF proxy: uploaded pictures', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://backend.example');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('picture', { status: 200, headers: { 'content-type': 'image/jpeg' } })));
  });
  const path = ['api', 'upload', 'file', 'u1', 'f1', 'brand', 'brand_banner', 'cover.jpg'];

  it('serves an uploaded file to someone who is not signed in (a respondent sees the form\'s cover), and lets it be kept for a while', async () => {
    const req = new NextRequest(`http://localhost:3000/api/backend/${path.join('/')}`);
    const res = await GET(req, { params: Promise.resolve({ path }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toBe('https://backend.example/api/upload/file/u1/f1/brand/brand_banner/cover.jpg');
    expect((init.headers as Headers).has('authorization')).toBe(false);
  });

  it('keeps a file that is not a brand picture in this browser only, never in a shared cache', async () => {
    const other = ['api', 'upload', 'file', 'u1', 'f1', 'responses', 'r1', 'id.jpg'];
    const req = new NextRequest(`http://localhost:3000/api/backend/${other.join('/')}`);
    const res = await GET(req, { params: Promise.resolve({ path: other }) });
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600');
  });

  it('is public only for GET of a file: the upload itself, and everything else, still needs a session', async () => {
    const post = new NextRequest('http://localhost:3000/api/backend/api/upload', { method: 'POST' });
    expect((await (await import('@/app/api/backend/[...path]/route')).POST(post, { params: Promise.resolve({ path: ['api', 'upload'] }) })).status).toBe(401);
    const forms = new NextRequest('http://localhost:3000/api/backend/api/forms');
    expect((await GET(forms, { params: Promise.resolve({ path: ['api', 'forms'] }) })).status).toBe(401);
  });

  it('a failed fetch of a file is not cached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
    const req = new NextRequest(`http://localhost:3000/api/backend/${path.join('/')}`);
    const res = await GET(req, { params: Promise.resolve({ path }) });
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
