import { SITE_NAME, HOOK, LOGIN_SUB } from '../src/copy';

// Server-rendered login page. Its only external files are the self-hosted
// fonts under /fonts, which are public on purpose.

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function loginPage(opts: { nonce: string; error?: string; next?: string }): string {
  const err = opts.error ? `<p class="err" role="alert">${esc(opts.error)}</p>` : '';
  const next = opts.next ? `<input type="hidden" name="next" value="${esc(opts.next)}">` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#efe6d8">
<title>${esc(SITE_NAME)} · sign in</title>
<style nonce="${opts.nonce}">
@font-face{font-family:"Source Sans 3";src:url(/fonts/source-sans-3-latin-400-normal.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Source Sans 3";src:url(/fonts/source-sans-3-latin-600-normal.woff2) format("woff2");font-weight:600;font-display:swap}
@font-face{font-family:"Source Serif 4";src:url(/fonts/source-serif-4-latin-600-normal.woff2) format("woff2");font-weight:600;font-display:swap}
:root{--paper:#efe6d8;--ink:#2e2723;--muted:#6b5f55;--terra:#b8664a;--line:#dccfbd;--card:#f8f2e8}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:var(--paper);color:var(--ink);font-family:"Source Sans 3",system-ui,sans-serif;display:grid;place-items:center;padding:24px;
background-image:radial-gradient(circle at 20% 15%,#f6eee2 0,transparent 55%),radial-gradient(circle at 85% 90%,#e6d8c4 0,transparent 50%)}
main{width:100%;max-width:380px}
.mark{display:flex;gap:6px;margin-bottom:28px}
.mark span{width:14px;height:14px;border-radius:3px}
.mark span:nth-child(1){background:#c9a227}.mark span:nth-child(2){background:var(--terra)}.mark span:nth-child(3){background:#8a9a7b}
h1{font-family:"Source Serif 4",Georgia,serif;font-weight:600;font-size:40px;line-height:1.05;letter-spacing:-.01em;margin:0 0 10px}
p.hook{margin:0 0 8px;font-size:17px;line-height:1.4;color:var(--ink)}
p.sub{color:var(--muted);margin:0 0 32px;font-size:15px;line-height:1.5}
form{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px}
label{display:block;font-size:13px;font-weight:600;margin-bottom:8px}
input[type=password]{width:100%;font:inherit;font-size:16px;padding:12px 14px;border-radius:10px;border:1px solid var(--line);background:#fffdf9;color:var(--ink)}
input[type=password]:focus{outline:2px solid #c9a22766;border-color:#c9a227}
button{margin-top:14px;width:100%;font:inherit;font-weight:600;font-size:15px;padding:12px;border:0;border-radius:10px;background:var(--ink);color:var(--paper);cursor:pointer}
button:hover{background:#45392f}
.err{color:#9c3f2a;font-size:14px;margin:12px 0 0}
footer{margin-top:22px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<main>
  <div class="mark" aria-hidden="true"><span></span><span></span><span></span></div>
  <h1>${esc(SITE_NAME)}</h1>
  <p class="hook">${esc(HOOK)}</p>
  <p class="sub">${esc(LOGIN_SUB)}</p>
  <form method="post" action="/login" autocomplete="on">
    <label for="pw">Password</label>
    <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
    ${next}
    <button type="submit">Come on in</button>
    ${err}
  </form>
  <footer>Stays signed in for 7 days on this device.</footer>
</main>
</body>
</html>`;
}
