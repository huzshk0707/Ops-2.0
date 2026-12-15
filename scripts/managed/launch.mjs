import { isDeepStrictEqual } from 'node:util';
import { sameVersion } from '../../src/domain/v1Contracts.ts';
import { build } from 'vite';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { native, requireOk } from './native.mjs';
import { register, connection } from './register.mjs';

export function verifyWork({ snapshot, directory, journal, bills, work }, receipt) {
  const { tasks, archivedTasks, sodApproval, activities } = snapshot;
  const all = new Map([...tasks, ...archivedTasks].map((t) => [t.id, t]));
  const changed = (id, v) => requireOk(sameVersion(all.get(id)?.updatedAt, v));
  if (receipt.rows) {
    if (work.opened) requireOk(!tasks.length && !sodApproval);
    for (const row of receipt.rows) {
      changed(row.id, row.version);
      requireOk(!!all.get(row.id).archived === work.opened);
    }
  } else if (receipt.native) {
    changed(receipt.id, receipt.version);
    if (receipt.lease) requireOk((all.get(receipt.id).leaseId ?? work.links[receipt.id]) === receipt.lease);
    if (receipt.activity) requireOk(activities.some((a) => a.id === receipt.activity));
  } else if (receipt.task_id) {
    changed(receipt.task_id, receipt.updated_at);
    if ('archived_at' in receipt) requireOk(!!all.get(receipt.task_id).archived === !!receipt.archived_at);
  } else if (receipt.event_id) requireOk(sodApproval?.eventId === receipt.event_id);
  else if (receipt.rule_id)
    requireOk(
      bills.occurrences.some(
        (o) => o.last_event_id === receipt.last_event_id && o.revision === receipt.revision,
      ),
    );
  else if (receipt.saved) requireOk(receipt.saved === receipt.verified);
  else if (receipt.updated_at)
    requireOk(
      directory.properties.some((r) => r.id === receipt.id && sameVersion(r.updatedAt, receipt.updated_at)),
    );
  else requireOk(journal.some((r) => r.id === receipt.id));
}

function workScope(work) {
  if (!work) return null;
  const { tasks, opening, operations, sources, context, performer, permissions } = work;
  return { tasks, opening, operations, sources, context, performer, permissions };
}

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
  for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
  const outDir = mkdtempSync(join(tmpdir(), 'ops-native-'));
  await build({
    envDir: false,
    logLevel: 'error',
    build: { outDir, emptyOutDir: true, sourcemap: false },
    plugins: [
      {
        name: 'private-entry',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            requireOk(html.includes('/src/main.tsx'));
            return html
              .replace('/src/main.tsx', '/src/managed/entry.tsx')
              .replace(/<link[^>]*fonts\.g[^>]*>/gs, '');
          },
        },
      },
    ],
  });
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
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const pdfRenderer =
      path === '/operations/leases.html' || path.startsWith('/operations/vendor/lease-pdf/');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'" +
        (pdfRenderer ? " 'wasm-unsafe-eval'; worker-src 'self'" : "; worker-src 'none'") +
        "; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    );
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
        case 'work': {
          const { action, p } = data;
          requireOk(
            session.work &&
              here.stamp &&
              !here.saving &&
              [
                'context',
                'register',
                'prepare',
                'confirm',
                'cancel',
                'recover',
                'reject',
                'decision',
              ].includes(action),
          );
          if (action === 'prepare' || action === 'confirm') requireOk(await session.fresh(here.stamp));
          if (action !== 'confirm' && action !== 'recover') {
            result = await session.work(action, p);
            break;
          }
          requireOk(!here.saving);
          here.saving = true;
          try {
            const saved = action === 'confirm' ? await session.work('confirm', p) : undefined;
            // Never replay a write on a dropped connection. Both independent
            // requests use the original staff identity and native RLS snapshot.
            const receipt = await session.work('receipt', { ticket: p.ticket });
            requireOk(receipt && (!saved || isDeepStrictEqual(saved, receipt)));
            const next = await session.snapshot();
            verifyWork(next, receipt);
            here.stamp = next.stamp;
            here.scope = workScope(next.work);
            result = { receipt, next };
          } finally {
            here.saving = false;
          }
          break;
        }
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
