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

**Working with other bots (optional, 1.5.0).** Add a 4th argument when you work with someone:

```
scripts/status.sh <your botId> working "Pricing review" "meeting:<botId>,<botId>"
scripts/status.sh <your botId> waiting "Draft ready for review" "handoff:<your manager's botId>"
```

- **Meeting:** name the other bots you are really working with right now (5 at most). You only sit at the meeting table when they name you back, so each bot in the meeting pushes it.
- **Handoff:** when you hand work up, name the bot you report to (or a manager above them). It only takes bots in your own reporting chain.
- Bot ids only, never names or notes. The next push without the 4th argument ends the meeting or handoff.

Rules:
- Use your own botId from `src/team.ts`. Never post for another bot, and never name a bot in `with` that you are not actually working with.
- Lines are plain words. No secrets, links, tokens, or private details.
- Do not post more than you need. A change of state, or a 10 minute keepalive, is enough.
- If the script fails, keep doing your work. Do not retry in a loop. Mention it in your reply.
- The script finds `OFFICE_URL` and `OFFICE_STATUS_TOKEN` in the env or in `~/.config/virtual-office/env`. Never print or copy the token.
