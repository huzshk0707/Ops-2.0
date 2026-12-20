// Standalone Cloudflare module. This build accepts no credentials and has no service bindings.
const page = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#060a11">
<title>Oaktown Ops · Staff sign-in</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100svh;background:#060a11;color:#f1f5f9;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;padding:20px;color-scheme:dark}
main{width:min(100%,422px);background:#0d1523;border:1px solid #233346;border-radius:20px;padding:clamp(24px,6vw,38px)}
header{display:flex;align-items:center;gap:12px;color:#68d8ff;font-size:14px;letter-spacing:.14em;font-weight:700}
h1{font-size:32px;line-height:1.2;letter-spacing:-.035em;margin:28px 0 8px}
p{color:#c0ccdc;margin:0 0 24px}
label{display:block;color:#cbd5e1;font-size:14px;font-weight:550;margin-top:16px}
input,button{display:block;font:inherit;width:100%;border-radius:10px;padding:12px 14px;margin-top:6px;border:1px solid #28394e;background:#080f1a}
button{border:none;background:#234761;color:#a2cbe1;font-weight:650;margin-top:24px}
footer{color:#a7b9d0;font-size:14px;margin-top:22px;display:flex;gap:9px;align-items:center}
footer:before{content:'';width:8px;height:8px;border-radius:50%;background:#fbbf24}
</style></head><body>
<main>
<header><svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
<rect width="34" height="34" x="1" y="1" rx="10" fill="#10283b" stroke="#286181"/>
<path d="M9 16 18 8l9 8v10h-6v-7h-6v7H9Z" stroke="#68d8ff" stroke-width="2" stroke-linejoin="round"/>
</svg>OAKTOWN OPS</header>
<h1>Staff sign-in</h1>
<p>Once connected, use your existing Oaktown account to open the Command Deck.</p>
<label>Email<input disabled autocomplete="off"></label>
<label>Password<input type="password" disabled autocomplete="off"></label>
<button disabled>Sign in</button>
<footer>Sign-in is paused until setup is complete.</footer>
</main></body></html>`;

export default {
  fetch(request) {
    const path = new URL(request.url).pathname;
    const allowed = request.method === 'GET' || request.method === 'HEAD';
    const status = !allowed ? 405 : path === '/' ? 200 : 404;
    return new Response(status === 200 && request.method === 'GET' ? page : null, {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    });
  },
};
