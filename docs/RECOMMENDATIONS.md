# Recommendations

Things I would do next, roughly in order of how much I would get out of them.

1. **Wire every bot to the protocol.** The office is only as good as what gets pushed. Add a `status.sh` call at the start and end of each bot's runs, plus a `working` re-send on long jobs.
2. **Push usage readings on a schedule.** The board is empty until something posts to `/api/usage`.
3. **Make "waiting on Marco" ping me.** Right now it is visual only. A push notification or a message when a bot has been waiting a while would be the next useful thing.
4. **A small history.** Even just "last 5 things this bot finished" on the card would help.
5. **Per bot tokens.** One shared token is fine for now. If bots ever run on machines I do not control, give each one its own token so I can cut one off.
6. **Custom domain.** Nice to have, not needed.
7. **Real Figma file.** The design lives in code right now. See FIGMA.md.
