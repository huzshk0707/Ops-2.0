import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble } from './package-mcp.mjs';

// Run the pinned Edge handler and its real JOSE verifier; replace only HTTP to PostgREST.
export async function connector(q, rpc, claims, item) {
  const base = resolve(process.env.NOTICE_V1_DIR || 'v1-reference', 'supabase/functions/oaktown-task-api');
  const out = join(base, 'test-' + crypto.randomUUID());
  assemble(base, out);
  try {
    const { RESOURCE, createVerifier } = await import(pathToFileURL(join(out, 'auth.mjs')));
    const { createHandler } = await import(pathToFileURL(join(out, 'server.mjs')));
    const { generateKeyPair, SignJWT, decodeJwt } = await import(
      pathToFileURL(createRequire(join(base, 'package.json')).resolve('jose'))
    );
    const { privateKey, publicKey } = await generateKeyPair('ES256');
    const supabaseUrl = new URL(RESOURCE).origin;
    const j = {
      ...claims,
      aud: RESOURCE,
      client_id: 'fictional-chatgpt',
      role: 'oaktown_task_agent',
      session_id: crypto.randomUUID(),
    };
    const token = await new SignJWT(j).setProtectedHeader({ alg: 'ES256' }).setIssuedAt().sign(privateKey);
    let drop = false;
    const handler = createHandler({
      supabaseUrl,
      publishableKey: 'fictional',
      verifyToken: createVerifier(supabaseUrl, RESOURCE, publicKey),
      fetchImpl: async (url, options) => {
        assert.equal(url, supabaseUrl + '/rest/v1/rpc/ops_proposal_delivery');
        assert.equal(options.headers.Authorization, 'Bearer ' + token);
        const { action, payload } = JSON.parse(options.body);
        try {
          const data = await rpc('ops_proposal_delivery', [action, payload], decodeJwt(token));
          if (drop) {
            drop = false;
            throw Error('lost response');
          }
          return Response.json(data);
        } catch (e) {
          return Response.json({ code: e.code }, { status: 400 });
        }
      },
    });
    async function invoke(args, bearer = token, name = 'submit_task_proposal') {
      const response = await handler(
        new Request(RESOURCE, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: args ? 'tools/call' : 'tools/list',
            params: args ? { name, arguments: args } : {},
          }),
        }),
      );
      return (await response.json()).result;
    }
    const list = (await invoke()).tools;
    assert.equal(list.length, 6);
    assert.deepEqual(
      list.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name),
      ['submit_task_proposal'],
    );
    assert.ok(list.every((t) => t._meta.securitySchemes[0].type === 'oauth2'));
    assert.ok((await invoke(item, null)).isError);
    assert.ok((await invoke(item, token + 'corrupt')).isError);
    await q('alter table auth.sessions add column oauth_client_id text');
    await q('insert into auth.sessions values($1,$2,null,$3)', [j.session_id, j.sub, j.client_id]);
    await q(
      "insert into ops_agent_private.clients(client_id,label,enabled,can_write,updated_by) values($1,'CI',true,false,$2) on conflict(client_id) do update set enabled=true,can_write=false,can_submit_plans=false",
      [j.client_id, j.sub],
    );
    assert.ok((await invoke(item)).isError);
    await q("insert into ops_managed.delivery_grants values($1,$2,now()+interval '20 min')", [
      j.sub,
      j.client_id,
    ]);
    const deliver = (extra) => rpc('ops_proposal_delivery', ['submit', item], { ...j, ...extra });
    for (const extra of [
      { exp: 0 },
      { aud: 'authenticated' },
      { client_id: 'fictional-readonly' },
      { session_id: claims.session_id },
    ])
      await assert.rejects(deliver(extra), { code: '42501' });
    await assert.rejects(rpc('ops_proposal_delivery', ['submit', item]), { code: '42501' });
    for (const [table, col, on, off] of [
      ['auth.oauth_consents', 'revoked_at', 'now()', 'null'],
      ['ops_agent_private.clients', 'can_write', 'true', 'false'],
    ]) {
      const set = (value) =>
        q('update ' + table + ' set ' + col + '=' + value + ' where client_id=$1', [j.client_id]);
      await set(on);
      await assert.rejects(deliver({}), { code: '42501' });
      await set(off);
    }
    const send = async (args, check = false) => {
      const result = await invoke(args, token, check ? 'check_task_proposal' : 'submit_task_proposal');
      assert.ok(result.structuredContent, JSON.stringify(result));
      return result.structuredContent;
    };
    drop = true;
    assert.ok((await invoke(item)).isError);
    const saved = await send(item, true);
    assert.equal(saved.status, 'pending');
    assert.deepEqual(await Promise.all([send(item), send(item)]), [saved, saved]);
    assert.ok((await invoke({ ...item, title: 'Different same reference' })).isError);
    console.log(
      '[workday] Signed V1 MCP discovery, consent, restricted grant, uncertain receipt and replay passed',
    );
    return send;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
