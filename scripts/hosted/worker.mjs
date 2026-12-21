import { hostedSchedule, scheduleVersion, vaultIndex } from './reads.mjs';
// The standalone page has no bindings. This separate build stays paused until
// the operator configures this exact origin, session secret and public key.
import { Buffer } from 'node:buffer';
import { isDeepStrictEqual } from 'node:util';
import paused from './sign-in.mjs';
import { native, requireOk } from '../managed/native.mjs';
import { handleWork, workScope } from '../managed/work.mjs';
import { staffHeaders } from '../managed/headers.mjs';

const cookie = '__Host-ops';
const flags = '; Path=/; HttpOnly; Secure; SameSite=Strict';
const encoder = new TextEncoder();
const withoutSession = () => new Response(null, { status: 401, headers: { 'Cache-Control': 'no-store' } });

// Carry only the short-lived access token and the server's review context.
// Isolates share neither a global staff identity nor a mutable last snapshot.
async function envelope(env) {
  const key = await crypto.subtle.importKey(
    'raw',
    Buffer.from(env.OPS_SESSION_SECRET, 'hex'),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
  const params = (iv) => ({ name: 'AES-GCM', iv, additionalData: encoder.encode(env.OPS_ORIGIN) });
  return {
    async seal(context) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await crypto.subtle.encrypt(params(iv), key, encoder.encode(JSON.stringify(context)));
      const value = Buffer.concat([iv, Buffer.from(body)]).toString('base64url');
      requireOk(value.length < 3900);
      return cookie + '=' + value + flags + '; Max-Age=' + Math.floor((context.deadline - Date.now()) / 1000);
    },
    async open(request) {
      const value = request.headers
        .get('Cookie')
        ?.split(/;\s*/)
        .find((item) => item.startsWith(cookie + '='));
      requireOk(value && value.length <= 4000);
      const bytes = Buffer.from(value.slice(cookie.length + 1), 'base64url');
      const plain = await crypto.subtle.decrypt(params(bytes.subarray(0, 12)), key, bytes.subarray(12));
      const context = JSON.parse(new TextDecoder().decode(plain));
      requireOk(context.key === request.headers.get('x-ops-session') && context.deadline > Date.now());
      return context;
    },
  };
}

async function body(request) {
  requireOk(request.headers.get('content-type') === 'application/json');
  let size = 0;
  const chunks = [];
  for await (const part of request.body) {
    size += part.byteLength;
    requireOk(size <= 65536);
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

async function api(request, env, operation, send) {
  requireOk(
    request.method === 'POST' &&
      request.headers.get('origin') === env.OPS_ORIGIN &&
      [null, 'same-origin'].includes(request.headers.get('sec-fetch-site')),
  );
  const data = await body(request);
  // workerd rejects redirect: 'error'. Return any redirect untouched so the
  // native adapter rejects the non-2xx status before parsing credentials.
  const direct = (url, init) => send(url, { ...init, redirect: 'manual' });
  const signIn = native(env.OAKTOWN_NATIVE_PUBLIC_KEY, direct, env.OAKTOWN_WORKDAY === 'approved');
  const box = await envelope(env);
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  function reply(result, value) {
    if (value) headers.set('Set-Cookie', value);
    return Response.json(result, { headers });
  }
  if (operation === 'login') {
    const context = { key: crypto.randomUUID() };
    const session = await signIn(data, (token) => {
      context.token = token;
    });
    context.role = session.role;
    context.deadline = session.current().expiresAt;
    return reply({ key: context.key }, await box.seal(context));
  }
  let context, session;
  try {
    context = await box.open(request);
    session = await signIn.resume(context.token);
    requireOk(session.role === context.role);
  } catch {
    return withoutSession();
  }
  if (operation === 'logout') {
    await session.logout().catch(() => {});
    return reply({}, cookie + '=' + flags + '; Max-Age=0');
  }
  if (operation === 'snapshot') {
    const next = await session.snapshot();
    context.stamp = next.stamp;
    context.scope = workScope(next.work);
    context.deadline = Math.min(next.expires, Date.now() + 15 * 60000);
    const finance = await hostedSchedule(env, session, next.directory);
    if (finance.schedule) {
      context.financeVersion = finance.schedule.book.version;
      context.financeExpiry = finance.schedule.access.expires;
      context.deadline = Math.min(context.deadline, context.financeExpiry);
    } else {
      delete context.financeVersion;
      delete context.financeExpiry;
    }
    await session.verify();
    return reply(
      { ...next, deadline: context.deadline, ...finance, lookup: false, vaultConnected: !!env.OPS_VAULT },
      await box.seal(context),
    );
  }
  requireOk(context.stamp);
  const state = await session.work?.('state');
  if (!isDeepStrictEqual(workScope(state), context.scope)) return withoutSession();
  let result, updated;
  switch (operation) {
    case 'vault-index': {
      requireOk(env.OPS_VAULT && (await session.fresh(context.stamp)));
      const { directory } = await session.snapshot();
      result = await vaultIndex(env.OPS_VAULT, context.token, data, directory);
      break;
    }
    case 'check':
      result = { stale: !(await session.fresh(context.stamp)), inbox: state?.inbox };
      if (context.financeVersion !== undefined) {
        try {
          const version = await scheduleVersion(env, session, context.financeExpiry);
          if (version !== context.financeVersion) result.stale = true;
        } catch {
          return withoutSession();
        }
      }
      break;
    case 'debrief':
      requireOk(state?.tasks && state.performer);
      result = await session.debrief(data);
      break;
    case 'work': {
      const here = { session, stamp: context.stamp };
      result = await handleWork(here, data);
      if (result.next) {
        context.stamp = here.stamp;
        context.scope = here.scope;
        updated = await box.seal(context);
      }
      break;
    }
    default:
      throw Error();
  }
  await session.verify();
  requireOk(context.deadline > Date.now());
  return reply(result, updated);
}

export async function handle(request, env, send = fetch) {
  const url = new URL(request.url);
  if (
    !env.ASSETS ||
    url.protocol !== 'https:' ||
    url.origin !== env.OPS_ORIGIN ||
    !/^[a-f0-9]{64}$/i.test(env.OPS_SESSION_SECRET ?? '') ||
    !/^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(env.OAKTOWN_NATIVE_PUBLIC_KEY)
  )
    return paused.fetch(request);
  try {
    if (url.pathname.startsWith('/native-api/')) return await api(request, env, url.pathname.slice(12), send);
    requireOk(['GET', 'HEAD'].includes(request.method));
    if (url.pathname === '/') url.pathname = '/index.html';
    const asset = await env.ASSETS.fetch(new Request(url, { method: request.method }));
    const response = new Response(asset.body, asset);
    staffHeaders(url.pathname, (name, value) => response.headers.set(name, value));
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  } catch {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
}

export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
