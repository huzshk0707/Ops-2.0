import { staffHeaders } from './headers.mjs';
import { isDeepStrictEqual } from 'node:util';
import { handleWork, workScope } from './work.mjs';
export { verifyWork } from './work.mjs';
import { buildStaff } from './build.mjs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { native, requireOk } from './native.mjs';
import { register, connection } from './register.mjs';

export const origin = 'http://127.0.0.1:4198';
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pfb': 'application/octet-stream',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
export async function serve(signIn, connect, writes = false, exports = true, lookup = true) {
  const outDir = mkdtempSync(join(tmpdir(), 'ops-native-'));
  await buildStaff(outDir);
  const files = new Map();
  for (const name of readdirSync(outDir, { recursive: true })) {
    const path = '/' + name.split('\\').join('/');
    if (Object.hasOwn(types, extname(path))) files.set(path, join(outDir, name));
  }
  let active,
    busy = false;
  async function close() {
    const old = active;
    active = undefined;
    await old?.session.logout();
  }
  async function handle(req, res) {
    const h = req.headers,
      path = req.url;
    staffHeaders(path, (name, value) => res.setHeader(name, value));
    requireOk(
      req.socket.remoteAddress === '127.0.0.1' &&
        'http://' + h.host === origin &&
        (!h.origin || h.origin === origin) &&
        ['none', 'same-origin', undefined].includes(h['sec-fetch-site']) &&
        !Object.keys(h).some((k) => /^(forwarded|x-forwarded|x-real-ip|via)/.test(k)),
    );
    if (req.method === 'GET') {
      const file = files.get(path === '/' ? '/index.html' : path);
      requireOk(file);
      res.setHeader('Content-Type', types[extname(file)]);
      return res.end(readFileSync(file));
    }
    requireOk(
      req.method === 'POST' &&
        h.origin === origin &&
        h['content-type'] === 'application/json' &&
        path.startsWith('/native-api/'),
    );
    let bytes = 0,
      text = '';
    req.setEncoding('utf8');
    for await (const part of req) {
      bytes += Buffer.byteLength(part);
      requireOk(bytes <= 65536);
      text += part;
    }
    const data = JSON.parse(text);
    const operation = path.slice(12);
    res.setHeader('Content-Type', 'application/json');
    const reply = (x) => res.end(JSON.stringify(x));
    if (operation === 'login') {
      requireOk(!busy);
      busy = true;
      try {
        await close().catch(() => {});
        const session = await signIn(data);
        active = { session, deadline: session.current().expiresAt, key: randomBytes(32).toString('hex') };
        return reply({ key: active.key });
      } finally {
        busy = false;
      }
    }
    const here = active;
    if (!here || h['x-ops-session'] !== here.key) return res.writeHead(401).end();
    if (operation === 'logout') {
      await close();
      return reply({});
    }
    const { session } = here;
    async function check() {
      try {
        requireOk(here === active);
        await session.verify();
        requireOk(here === active);
      } catch {
        if (here === active) active = undefined;
        res.writeHead(401).end();
        throw Error();
      }
    }
    await check();
    let result = {};
    if (operation === 'snapshot') {
      const data = await session.snapshot();
      const finance = connect ? register(connect, session, data.directory, writes, exports) : null;
      const schedule = await finance?.load().catch(() => null);
      here.finance = finance;
      here.access = schedule?.access;
      here.version = schedule?.book.version;
      here.stamp = data.stamp;
      here.scope = workScope(data.work);
      here.deadline = Math.min(data.expires, Date.now() + 15 * 60000);
      result = { ...data, schedule, lookup: !!finance && lookup, deadline: here.deadline };
    } else {
      requireOk(here.deadline > Date.now());
      const f = here.finance;
      switch (operation) {
        case 'check':
          result = { stale: !(await session.fresh(here.stamp)) };
          const state = await session.work?.('state');
          result.inbox = state?.inbox;
          if (session.work && !isDeepStrictEqual(workScope(state), here.scope)) {
            await close().catch(() => {});
            return res.writeHead(401).end();
          }
          if (here.access) {
            const live = await f.load().catch(() => null);
            if (live?.book.version !== here.version) result.stale = true;
            if (JSON.stringify(live?.access) !== JSON.stringify(here.access)) {
              active = undefined;
              return res.writeHead(401).end();
            }
          }
          break;
        case 'debrief':
          requireOk(
            here.scope?.tasks &&
              here.scope.performer &&
              isDeepStrictEqual(workScope(await session.work('state')), here.scope),
          );
          result = await session.debrief(data);
          break;
        case 'work':
          result = await handleWork(here, data);
          break;
        case 'guidance':
          result = await session.guidance(data.module);
          break;
        case 'lookup':
          requireOk(lookup);
          result = await f.lookup(data.id);
          break;
        case 'download':
          requireOk(await session.fresh(here.stamp));
          result = await f.download(data.version);
          break;
        case 'confirm':
          requireOk(await session.fresh(here.stamp));
          result = await f.confirm(data);
          here.version = result.book.version;
          break;
        case 'receipt':
          result = await f.receipt(data.request);
          here.version = result.book.version;
          break;
        default:
          throw Error();
      }
    }
    await check();
    requireOk(here.deadline > Date.now());
    reply(result);
  }
  const server = createServer((req, res) =>
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(403).end();
    }),
  );
  await new Promise((resolve, reject) => server.once('error', reject).listen(4198, '127.0.0.1', resolve));
  const timer = setInterval(() => {
    if (active && active.deadline <= Date.now()) void close().catch(() => {});
  }, 10000);
  return async () => {
    clearInterval(timer);
    server.close();
    server.closeAllConnections();
    rmSync(outDir, { recursive: true, force: true });
    await close().catch(() => {});
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  try {
    const passwords = {
      ops_register: env.OAKTOWN_REGISTER_PASSWORD,
      ops_reviewer: env.OAKTOWN_REVIEWER_PASSWORD,
      ops_export: env.OAKTOWN_EXPORT_PASSWORD,
      ops_lookup: env.OAKTOWN_LOOKUP_PASSWORD,
    };
    requireOk(!env.OAKTOWN_OPENING_PASSWORD && !env.OAKTOWN_NATIVE_PASSWORD);
    const stop = await serve(
      native(env.OAKTOWN_NATIVE_PUBLIC_KEY, fetch, env.OAKTOWN_WORKDAY === 'approved'),
      passwords.ops_register || passwords.ops_lookup ? connection(passwords) : null,
      env.OAKTOWN_REVIEW_WRITES === 'approved' && !!passwords.ops_reviewer,
      !!passwords.ops_export,
      !!passwords.ops_lookup,
    );
    console.log('Private operations · access by staff grant · ' + origin);
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  } catch {
    console.error('Private launch unavailable. Check local runtime settings and port.');
    process.exitCode = 1;
  }
}
