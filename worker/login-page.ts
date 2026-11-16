import { SITE_NAME, HOOK, LOGIN_SUB, WORDMARK } from '../src/copy';
import { markSvg } from '../src/brand-mark';

// Server-rendered login page. Its only external files are the self-hosted
// fonts under /fonts and the favicons, which are public on purpose.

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
<meta name="theme-color" content="#f7f6f3">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">
<link rel="alternate icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">
<title>${esc(SITE_NAME)} · sign in</title>
<style nonce="${opts.nonce}">
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-400.woff2) format("woff2");font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-500.woff2) format("woff2");font-weight:500;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-500.woff2) format("woff2");font-weight:600;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-700.woff2) format("woff2");font-weight:700;font-style:normal;font-display:swap}
:root{--paper:#f7f6f3;--ink:#141416;--muted:#5c5a57;--terra:#d85a38;--accent:#b14a2e;--line:rgba(20,20,22,.14);--card:#ffffff}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:var(--paper);color:var(--ink);font-family:Satoshi,system-ui,sans-serif;display:grid;place-items:center;padding:24px}
main{width:100%;max-width:380px}
.logo-mark{display:block;width:72px;height:auto;aspect-ratio:190/96;margin-bottom:18px;color:var(--terra);overflow:visible}
@media (prefers-contrast:more){.logo-mark{color:#b14a2e}}
@media (forced-colors:active){.logo-mark{color:CanvasText}}
.wordmark{margin:0 0 8px;font-weight:700;font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:var(--accent)}
h1{font-family:Satoshi,system-ui,sans-serif;font-weight:700;font-size:40px;line-height:1.05;letter-spacing:-.02em;margin:0 0 10px}
p.hook{margin:0 0 8px;font-size:17px;line-height:1.4;color:var(--ink)}
p.sub{color:var(--muted);margin:0 0 32px;font-size:15px;line-height:1.5}
form{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px}
label{display:block;font-size:13px;font-weight:600;margin-bottom:8px}
input[type=password]{width:100%;font:inherit;font-size:16px;padding:12px 14px;border-radius:10px;border:1px solid var(--line);background:#ffffff;color:var(--ink)}
input[type=password]:focus{outline:2px solid #b14a2e;border-color:#b14a2e}
button{margin-top:14px;width:100%;font:inherit;font-weight:700;font-size:15px;padding:12px;border:0;border-radius:10px;background:var(--ink);color:var(--paper);cursor:pointer}
button:hover{background:#2a2a2e}
.err{color:#8f3a26;font-size:14px;margin:12px 0 0}
footer{margin-top:22px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<main>
  ${markSvg({ cls: 'logo-mark' })}
  <p class="wordmark">${esc(WORDMARK)}</p>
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
