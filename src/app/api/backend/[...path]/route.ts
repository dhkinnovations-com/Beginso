import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from '@/lib/sessionCookie';

const SESSION_PATH = 'api/auth/session';
const LOGOUT_PATH = 'api/auth/logout';
const PUBLIC_AUTH_PATHS = new Set([
  SESSION_PATH,
  LOGOUT_PATH,
  'api/auth/email-verification',
  'api/auth/email-verification/reveal',
  'api/auth/email-verification/verify',
  'api/auth/forgot-password',
  'api/auth/confirm-password-reset',
]);
// Distinct from PUBLIC_AUTH_PATHS above (which is specifically the unauthenticated steps of the
// auth flow itself, e.g. signup/login/verification). This set is for otherwise-ordinary backend
// data routes that are deliberately public — e.g. the /discover-templates gallery calling
// GET /api/templates/public for logged-out visitors. Every route through this proxy required a
// session until this one; found the hard way when the public gallery's real request 401'd here
// before ever reaching the backend, even though the backend route itself needs no auth.
// Add future public-but-non-auth routes here, not to
// PUBLIC_AUTH_PATHS, so the two sets keep meaning what their names say.
const PUBLIC_DATA_PATHS = new Set([
  'api/templates/public',
  // The ready-made Looks, offered by the guest builder (/try/build).
  'api/form-looks',
]);
// The invitation preview is public on the backend (a person opens the emailed link BEFORE signing in), so it must not be
// stopped here with 401. Only the GET previews: accept needs a session and is never matched.
const PUBLIC_INVITE_PREVIEW = /^api\/invitations\/(?:(?:preview|token)\/)?[A-Za-z0-9_-]{1,200}$/;
// An uploaded picture (a logo, a cover, a page background) is public on the backend too: a respondent who is not signed in sees it in the
// form. Only GET, only under /api/upload/file/.
const PUBLIC_UPLOAD_FILE = /^api\/upload\/file\/.+$/;
const ALLOWED_API_ROOTS = new Set([
  // GET /api/search lives under its own root. Same allowlist trap as every
  // root below: without this entry every search call 404s "Backend path is not allowed".
  'search',
  // PUT/DELETE /api/me/response-view (a person's own response layout choice) has its own root.
  'me',
  'auth',
  'analytics',
  'dashboard',
  // Custom Home layouts (GET/PUT/DELETE /api/dashboards/home) — a separate root from 'dashboard' (analytics).
  'dashboards',
  'forms',
  // The ready-made Looks (GET /api/form-looks): public and read-only, with its own root. Without this entry the call 404s "Backend path is not allowed".
  'form-looks',
  // The public/token-based invitation routes
  // (GET/POST /api/invitations/:token/...) live under their own root, not /workspaces, so
  // they need their own allowlist entry (CLAUDE.md's named trap: without this every call
  // 404s through the BFF regardless of whether the backend route exists).
  'invitations',
  'notifications',
  'reports',
  'responses',
  // GET /api/shared-with-me lives under its own root
  // segment (not /workspaces or /forms), same allowlist trap named above for 'invitations'.
  'shared-with-me',
  'templates',
  // Saved form styles ("Save my style") live under their own root: GET/POST /api/form-styles, PATCH/DELETE /api/form-styles/:id.
  'form-styles',
  // Photos from Unsplash for a form's page background and cover: GET /api/unsplash/search, /featured and POST /download.
  'unsplash',
  'upload',
  'users',
  // GET/POST/PATCH/DELETE /api/views (saved views)
  // live under their own root, not /workspaces or /responses — same allowlist trap this
  // file already documents twice above for 'invitations'/'shared-with-me': without this entry
  // every saved-view call 404s through the BFF with "Backend path is not allowed" even though the
  // backend route exists.
  'views',
  // More backend roots with the same allowlist trap as
  // 'views'/'invitations' above: 'trash', 'my-submissions', 'respond' (the signed-link
  // claim call, which needs the member session — view/edit/resend go direct, token-authenticated, and
  // never touch this proxy), 'public' (Mode 3's authenticated submit-ticket).
  'trash',
  'my-submissions',
  'respond',
  'public',
  'workspaces',
]);

function isAllowedBackendPath(pathParts: string[]): boolean {
  if (pathParts.length < 2 || pathParts[0] !== 'api' || !ALLOWED_API_ROOTS.has(pathParts[1])) {
    return false;
  }

  return pathParts.every(
    (part) =>
      part.length > 0 &&
      part !== '.' &&
      part !== '..' &&
      !part.includes('/') &&
      !part.includes('\\')
  );
}

function deleteSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

async function forward(request: NextRequest, pathParts: string[]): Promise<NextResponse> {
  if (!isAllowedBackendPath(pathParts)) {
    return NextResponse.json({ message: 'Backend path is not allowed' }, { status: 404 });
  }

  const apiBase = process.env.NEXT_PUBLIC_API_URL;
  if (!apiBase) {
    return NextResponse.json({ message: 'Backend API is not configured' }, { status: 500 });
  }

  const path = pathParts.join('/');
  const isSessionRequest = path === SESSION_PATH;
  const isLogoutRequest = path === LOGOUT_PATH;
  const isPublicAuthRequest = PUBLIC_AUTH_PATHS.has(path);
  const isUploadFile = request.method === 'GET' && PUBLIC_UPLOAD_FILE.test(path);
  const isPublicDataRequest = PUBLIC_DATA_PATHS.has(path) || (request.method === 'GET' && PUBLIC_INVITE_PREVIEW.test(path)) || isUploadFile;
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  // Session probe (AuthProvider on every page load): "nobody is signed in" is a normal answer, not an
  // error - answering 200 keeps a 401 from being logged to the console on every public page.
  if (path === 'api/auth/me' && !sessionToken && request.headers.get('x-auth-probe') === '1') {
    return NextResponse.json({ success: true, user: null }, { headers: { 'cache-control': 'no-store' } });
  }

  if (!isPublicAuthRequest && !isPublicDataRequest && !sessionToken) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  if (isLogoutRequest && !sessionToken) {
    const response = new NextResponse(null, { status: 204 });
    deleteSessionCookie(response);
    return response;
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ message: 'Invalid request origin' }, { status: 403 });
    }
  }

  const backendUrl = new URL(`/${path}`, apiBase);
  backendUrl.search = request.nextUrl.search;

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  const accept = request.headers.get('accept');
  if (contentType) headers.set('content-type', contentType);
  if (accept) headers.set('accept', accept);
  if (sessionToken) headers.set('authorization', `Bearer ${sessionToken}`);

  // Real bug found and fixed: this proxy builds a fresh Headers object for the upstream request
  // and, until now, only ever copied the fixed list below it — silently dropping every other
  // header the browser sent, including x-workspace-slug/x-workspace-id. formsService.getForms()
  // (src/services/forms.ts) started sending x-workspace-slug to fix forms leaking across
  // personal/workspace contexts, but that fix was a no-op end-to-end: the header never survived
  // this hop, so the real backend never received it regardless of what axios sent. Forwarded here
  // — these are the exact two headers API_CONTRACT.md's "Workspace Resolution" order names as its
  // first, highest-priority mechanism, so any current or future caller relying on them needs this
  // proxy to actually pass them through, not just the one caller that happened to need it first.
  const workspaceSlug = request.headers.get('x-workspace-slug');
  const workspaceId = request.headers.get('x-workspace-id');
  if (workspaceSlug) headers.set('x-workspace-slug', workspaceSlug);
  if (workspaceId) headers.set('x-workspace-id', workspaceId);

  // This route runs server-side (Node fetch on Vercel), so without these the backend sees
  // Vercel's outbound AWS IP and User-Agent "node" instead of the real visitor's — see backend's
  // 8fc966a fix notes. x-forwarded-for's first hop is the original client, set by Vercel's edge
  // before this function runs.
  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip');
  const clientUserAgent = request.headers.get('user-agent');
  if (clientIp) headers.set('x-client-ip', clientIp);
  // The backend only believes x-client-ip when this shared secret comes with it (anyone can send
  // the header). Same value as PROXY_SHARED_SECRET on the backend; unset here = backend uses the
  // proxy's own address for rate limits and login location.
  const proxySecret = process.env.BACKEND_PROXY_SECRET;
  if (proxySecret) headers.set('x-proxy-secret', proxySecret);
  if (clientUserAgent) headers.set('x-client-user-agent', clientUserAgent);

  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(backendUrl, {
      method: request.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: 'no-store',
      redirect: 'manual',
    });

    if (isSessionRequest && upstream.ok) {
      const payload = (await upstream.json()) as Record<string, unknown>;
      const token = payload.token;
      if (typeof token !== 'string' || token.length === 0) {
        return NextResponse.json({ message: 'Backend did not issue a session token' }, { status: 502 });
      }

      delete payload.token;
      const response = NextResponse.json(payload, { status: upstream.status });
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_MAX_AGE_SECONDS,
      });
      // A copy of the account's colour theme that the page's first paint can read (see THEME_INIT_SCRIPT in app/layout.tsx): without it a
      // browser with nothing saved shows the light page for a few seconds, until the session check says the account is dark.
      const theme = (payload.user as { theme?: unknown } | undefined)?.theme;
      if (theme === 'light' || theme === 'dark' || theme === 'system') {
        response.cookies.set('beginso_theme', theme, { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 365 * 24 * 60 * 60 });
      }
      response.headers.set('cache-control', 'no-store');
      return response;
    }

    // Everything is fresh each time, except an uploaded file. A logo, cover or background picture is public and its address never changes
    // content (every upload gets a new name), so the browser keeps it for a year and does not ask again on reload. Any other uploaded file
    // may be private: kept for an hour, in this person's browser only.
    const upstreamContentType = upstream.headers.get('content-type');
    const isBrandPicture = path.includes('/brand/') && !!upstreamContentType?.startsWith('image/');
    const cacheControl = !isUploadFile || !upstream.ok ? 'no-store' : isBrandPicture ? 'public, max-age=31536000, immutable' : 'private, max-age=3600';
    const responseHeaders = new Headers({ 'cache-control': cacheControl });
    const contentDisposition = upstream.headers.get('content-disposition');
    if (upstreamContentType) responseHeaders.set('content-type', upstreamContentType);
    if (contentDisposition) responseHeaders.set('content-disposition', contentDisposition);

    const response = new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
    if (isLogoutRequest || upstream.status === 401) deleteSessionCookie(response);
    return response;
  } catch {
    const response = NextResponse.json({ message: 'Backend service is unavailable' }, { status: 502 });
    if (isLogoutRequest) deleteSessionCookie(response);
    return response;
  }
}

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  return forward(request, (await context.params).path);
}

export async function POST(request: NextRequest, context: RouteContext) {
  return forward(request, (await context.params).path);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return forward(request, (await context.params).path);
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return forward(request, (await context.params).path);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return forward(request, (await context.params).path);
}
