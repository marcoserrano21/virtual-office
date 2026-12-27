import { SITE_NAME, HOOK, LOGIN_SUB, WORDMARK } from '../src/copy';
import { markSvg } from '../src/brand-mark';

// Server-rendered sign-in pages: the site login (/login) and, from 2.0, the dashboard
// step-up (/dashboard/unlock). Their only external files are the self-hosted fonts under
// /fonts and the favicons, which are public on purpose. Inline CSS and the one inline
// script (step-up only: it carries the #item hash through the form) run under a nonce.

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export interface LoginOpts {
  nonce: string;
  error?: string;
  next?: string;
  /** 2.0: 'dash' renders the dashboard step-up instead of the site login. */
  mode?: 'site' | 'dash';
  /** 2.0: ask for an authenticator or recovery code too (only when TOTP_SECRET is set). */
  totp?: boolean;
  /** 2.0: a one-line note above the form, for example after "Log out everywhere". */
  notice?: string;
}

const CSS = `@font-face{font-family:Satoshi;src:url(/fonts/satoshi-400.woff2) format("woff2");font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-500.woff2) format("woff2");font-weight:500;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-500.woff2) format("woff2");font-weight:600;font-style:normal;font-display:swap}
@font-face{font-family:Satoshi;src:url(/fonts/satoshi-700.woff2) format("woff2");font-weight:700;font-style:normal;font-display:swap}
:root{color-scheme:light dark;--paper:#f7f6f3;--ink:#141416;--muted:#5c5a57;--terra:#d85a38;--accent:#b14a2e;--card:#ffffff;--field:#ffffff;--control:#5c5a57;--box-line:rgba(20,20,22,.16);--btn:#141416;--btn-ink:#f7f6f3;--btn-hover:#2a2a2e;--err:#8f3a26;--focus:var(--ink)}
@media (prefers-color-scheme:dark){:root{--paper:#141416;--ink:#f7f6f3;--muted:#b7b4ae;--accent:#ec8466;--card:#1c1c1f;--field:#1c1c1f;--control:#9a978f;--box-line:rgba(247,246,243,.18);--btn:#f7f6f3;--btn-ink:#141416;--btn-hover:#e4e2dc;--err:#f6b8a5;--focus:var(--ink)}}
@media (prefers-contrast:more){:root{--muted:var(--ink);--control:var(--ink);--accent:#8a3820;--focus:var(--ink)}}
@media (prefers-contrast:more) and (prefers-color-scheme:dark){:root{--paper:#000000;--card:#000000;--field:#000000;--accent:#f4a68f}}
*{box-sizing:border-box}
a,button,input{-webkit-tap-highlight-color:transparent}
html,body{margin:0;height:100%}
body{background:var(--paper);color:var(--ink);font-family:Satoshi,system-ui,sans-serif;display:grid;place-items:center;padding:max(24px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left))}
main{width:100%;max-width:380px}
.logo-mark{display:block;width:72px;height:auto;aspect-ratio:190/96;margin-bottom:18px;color:var(--terra);overflow:visible}
@media (prefers-contrast:more){.logo-mark{color:var(--accent)}}
.wordmark{margin:0 0 8px;font-weight:700;font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:var(--accent)}
h1{font-family:Satoshi,system-ui,sans-serif;font-weight:700;font-size:clamp(28px,8vw,40px);line-height:1.05;letter-spacing:-.02em;margin:0 0 10px}
p.hook{margin:0 0 8px;font-size:17px;line-height:1.4;color:var(--ink)}
p.sub{color:var(--muted);margin:0 0 32px;font-size:15px;line-height:1.5}
p.notice{margin:0 0 16px;font-size:14px;line-height:1.45;color:var(--ink);background:var(--card);border:1px solid var(--box-line);border-radius:12px;padding:12px}
form{background:var(--card);border:1px solid var(--box-line);border-radius:16px;padding:22px}
label{display:block;font-size:14px;font-weight:600;margin-bottom:8px}
label+input{margin-bottom:0}
.hint{display:block;font-size:12px;font-weight:400;color:var(--muted);margin:6px 0 0}
.field+.field{margin-top:14px}
input[type=password],input[type=text]{width:100%;font:inherit;font-size:16px;min-height:44px;padding:10px 14px;border-radius:12px;border:1px solid var(--control);background:var(--field);color:var(--ink)}
input:focus-visible{outline:none;box-shadow:inset 0 0 0 2px var(--ink)}
button{margin-top:16px;width:100%;min-height:48px;font:inherit;font-weight:700;font-size:15px;padding:12px;border:0;border-radius:12px;background:var(--btn);color:var(--btn-ink);cursor:pointer}
button:hover{background:var(--btn-hover)}
button:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px;box-shadow:none}
button[type=submit]:focus-visible{outline:2px solid var(--ink);outline-offset:2px;box-shadow:inset 0 0 0 2px var(--btn-ink)}
.err{color:var(--err);font-size:14px;margin:12px 0 0}
footer{margin-top:22px;color:var(--muted);font-size:12px;line-height:1.5}
footer a{color:var(--accent);display:inline-flex;align-items:center;min-height:44px}
.alt{margin-top:8px;background:transparent;color:var(--ink);text-decoration:underline;text-underline-offset:3px;font-weight:600}
.alt:hover{background:transparent;color:var(--accent)}
.pw-wrap{position:relative}.pw-wrap input{padding-right:76px}.pw-toggle{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:auto;margin:0;min-height:44px;min-width:44px;padding:6px 10px;background:transparent;color:var(--accent);font-size:14px}.pw-toggle:hover{background:transparent;text-decoration:underline}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
@media (forced-colors:active){.logo-mark{color:CanvasText}form,p.notice{border:1px solid CanvasText}input{border:1px solid CanvasText}button{border:1px solid ButtonText}}`;

export function loginPage(opts: LoginOpts): string {
  const dash = opts.mode === 'dash';
  const err = opts.error ? `<p class="err" role="alert">${esc(opts.error)}</p>` : '';
  const notice = opts.notice ? `<p class="notice" role="status">${esc(opts.notice)}</p>` : '';
  const next = opts.next ? `<input type="hidden" name="next" value="${esc(opts.next)}">` : '';
  const code = dash && opts.totp
    ? `<div class="field"><label for="code">Authenticator code</label><input id="code" name="code" type="text" inputmode="text" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" maxlength="20" required aria-describedby="code-h"><span class="hint" id="code-h">The 6 digits from your authenticator app, or one of your recovery codes.</span></div>`
    : '';
  const heading = dash ? 'Unlock the dashboard' : 'Virtual Office sign in';
  const hook = dash ? 'Money, clients and drafts live here, so it asks once more.' : 'Your office, dashboard and invoicing in one place.';
  const sub = dash ? 'Step-up unlock: an extra 8-hour password check that protects client names, drafts and invoicing beyond the office sign-in. Enter the same site password to unlock on this device.' : esc(LOGIN_SUB);
  const action = dash ? '/dashboard/unlock' : '/login';
  const submit = dash ? 'Unlock' : 'Come on in';
  const foot = dash
    ? `<footer><a href="/">Back to the office</a></footer>
  <form method="post" action="/logout/everywhere" class="plain"><button type="submit" class="alt">Log out everywhere</button></form>`
    : '<footer>Stays signed in for 7 days on this device.<br><a href="/demo/">Just looking? See the demo</a></footer>';
  // step-up only: copy #item into the form, so a deep link still opens its item after unlocking
  const script = `<script nonce="${opts.nonce}">(function(){var t=document.getElementById('pw-toggle'),p=document.getElementById('pw');if(t&&p)t.addEventListener('click',function(){var show=p.type==='password';p.type=show?'text':'password';t.textContent=show?'Hide':'Show';t.setAttribute('aria-label',show?'Hide password':'Show password');t.setAttribute('aria-pressed',String(show));p.focus();});${dash ? "var h=location.hash.slice(1);var f=document.getElementById('h');if(f&&/^[a-z0-9:_-]{1,120}$/.test(h))f.value=h;" : ''}})();</script>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f7f6f3">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">
<link rel="alternate icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">
<title>${dash ? 'Unlock the dashboard' : 'Virtual Office sign in'} · ${esc(WORDMARK)}</title>
<style nonce="${opts.nonce}">${CSS}${dash ? '.plain{background:transparent;padding:0;border:0}' : ''}</style>
</head>
<body>
<main>
  ${markSvg({ cls: 'logo-mark' })}
  <p class="wordmark">${esc(WORDMARK)}</p>
  <h1>${heading}</h1>
  <p class="hook">${hook}</p>
  <p class="sub">${sub}</p>
  ${notice}
  <form method="post" action="${action}" autocomplete="on">
    <div class="field"><label for="pw">Password</label>
    <div class="pw-wrap"><input id="pw" name="password" type="password" autocomplete="current-password" required autofocus><button type="button" class="pw-toggle" id="pw-toggle" aria-label="Show password" aria-pressed="false" aria-controls="pw">Show</button></div></div>
    ${code}
    ${next}${dash ? '<input type="hidden" name="h" id="h" value="">' : ''}
    <button type="submit">${submit}</button>
    ${err}
  </form>
  ${foot}
</main>
${script}
</body>
</html>`;
}
