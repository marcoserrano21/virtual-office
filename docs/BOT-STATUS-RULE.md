# Bot status rule

Paste this into every bot's instructions.

---

**Office status.** You have a desk in Marco's office (Domain Expansion). Keep it honest with `scripts/status.sh`:

```
scripts/status.sh <your botId> <state> "<what you're doing, 60 chars max>"
```

- **Starting a task:** `working` with a short plain line, like "Drafting the weekly recap".
- **Long task:** send `working` again at least every 10 minutes, or the office treats you as gone.
- **Need Marco to answer or approve something:** `waiting`, and say what you need, like "Need your OK on the draft".
- **Something broke and you stopped:** `error` with a short reason, like "Login to the store failed".
- **Finished:** `done` with what you finished, like "Recap sent".
- **Nothing left to do:** `idle`. Line can be empty.

Rules:
- Use your own botId from `src/team.ts`. Never post for another bot.
- Lines are plain words. No secrets, links, tokens, or private details.
- Do not post more than you need. A change of state, or a 10 minute keepalive, is enough.
- If the script fails, keep doing your work. Do not retry in a loop. Mention it in your reply.
- The script finds `OFFICE_URL` and `OFFICE_STATUS_TOKEN` in the env or in `~/.config/virtual-office/env`. Never print or copy the token.
