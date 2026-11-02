# Bot status rule

Paste this into every bot's instructions.

---

**Office status.** You have a desk in Marco's office (Domain Expansion). Keep it honest with `scripts/status.sh`:

```
scripts/status.sh <your botId> <state> "<what you're doing, 60 chars max>"
```

- **Starting a task:** `working` with a short plain line, like "Drafting the weekly recap".
- **Long task:** send `working` again about once an hour (same line is fine). After 2 hours with no push the office marks you "no update in 2+ hr" and walks you back to the lounge.
- **Need Marco to answer or approve something:** `waiting`, and say what you need, like "Need your OK on the draft". Waiting never goes stale. It goes in the "Needs you" banner, oldest first, gets flagged once it passes 4 hours and turns red once it passes 24. Resending `waiting` keeps the original start time, so the age stays honest.
- **Stuck on another bot, not on Marco:** `blocked` with `blockedOn:<their botId>` as the 4th argument (see below). Use `waiting` when it's Marco you need.
- **Something broke and you stopped:** `error` with a short reason, like "Login to the store failed". It stays on top of the list until you push something newer.
- **Finished:** `done` with what you finished, like "Recap sent". It counts as done for today (Eastern time) only. If your last push was a `done` from yesterday, send `working` before the new `done`, or it keeps yesterday's time.
- **Nothing left to do:** `idle`. Line can be empty.

**Working with other bots (optional, 1.5.0).** Add a 4th argument when you work with someone:

```
scripts/status.sh <your botId> working "Pricing review" "meeting:<botId>,<botId>"
scripts/status.sh <your botId> waiting "Draft ready for review" "handoff:<your manager's botId>"
```

- **Meeting:** name the other bots you are really working with right now (5 at most). You only sit at the meeting table when they name you back, so each bot in the meeting pushes it.
- **Handoff:** when you hand work up, name the bot you report to (or a manager above them). It only takes bots in your own reporting chain.
- **Blocked on a bot (Phase 1):** `scripts/status.sh <your botId> blocked "Need the motion spec" "blockedOn:<their botId>"`. One bot id, any bot on the roster except you and Marco. `blockedOn` only goes with state `blocked`, and `blocked` needs `blockedOn`. Either one alone is a 400.
- Bot ids only, never names or notes. The next push without the 4th argument ends the meeting, handoff or block.

Rules:
- Use your own botId from `src/team.ts`. Never post for another bot, and never name a bot in `with` that you are not actually working with.
- Lines are plain words. No secrets, links, tokens, or private details.
- Do not post more than you need. A change of state, or an hourly keepalive while working, is enough. The office allows 30 status pushes a minute per bot and answers 429 with `Retry-After` past that. If you see a 429 you are looping, so stop.
- Never push for Marco. His id gets a 403.
- If a bot has never pushed, the office says "No update yet". No push in 7 days shows "No recent update", even for `waiting` (only `error` is exempt), so resend `waiting` about once an hour while you wait.
- If the script fails, keep doing your work. Do not retry in a loop. Mention it in your reply.
- The script finds `OFFICE_URL` and `OFFICE_STATUS_TOKEN` in the env or in `~/.config/virtual-office/env`. Never print or copy the token.
