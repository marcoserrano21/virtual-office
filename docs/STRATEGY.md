# Strategy

## Why this exists
I run a bunch of bots. Checking each one to see what it is up to is annoying. I wanted one place where I can glance and know: who is busy, who is stuck, who needs me, who just finished something.

A list would do that. But a list is boring and I would stop opening it. A little office I actually like looking at, I will keep open.

## What matters most
1. **Honest.** If the office says a bot is working, it is, or it was within the last 10 minutes. No fake data, ever. If there is no usage reading, the board says "No reading yet".
2. **Glanceable.** You should get the picture in two seconds. Busy bots are at desks. Bots that need me have a tag. Everyone else is on the couch.
3. **Calm.** When nothing is happening, nothing moves. No bouncing, no blinking tags.
4. **Private.** One password for the whole site. Bots use a separate token that can only push status.
5. **Cheap and simple.** One Worker, one Durable Object, no database server, no build server.

## What I am not doing
- No accounts or roles. It's just me.
- No history or charts of bot activity. Just right now.
- No talking to bots from the office. The card links into the Grok Bot app for that.
