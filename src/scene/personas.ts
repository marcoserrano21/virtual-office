// Personalized office conversation data, keyed by TEAM key (src/team.ts) plus 'iggy'.
// Lines are in-character small talk tied to each bot's role. They deliberately avoid
// claiming any live status, so they stay true whenever they are shown.

export interface Persona {
  greet: string;
  iggy: string;
  topics: { label: string; lines: string[] }[];
  farewell: string;
}

export const PERSONAS: Record<string, Persona> = {
  marco: {
    greet: "Marco, talking to Marco. Bold move. I approve, obviously.",
    iggy: "Iggy's got the CEO seat warmed up. I set the direction, Iggy runs the day to day.",
    topics: [
      { label: "The vision", lines: ["Serrano Signal is the play: design, product, and marketing that actually move money for small businesses.", "First paying client, then care plans stacking up. That is how the 9-to-5 becomes optional."] },
      { label: "The design bar", lines: ["If it looks like every other AI site, we failed. Every build gets its own identity, fonts, motion, the works.", "Award-level hero or it does not ship. I will click-test it myself, mobile and desktop."] },
      { label: "Off the clock", lines: ["Penny needs her walk, the cats run the apartment, and I still have schoolwork most nights.", "Energy is the real budget. I protect it like money."] },
    ],
    farewell: "Alright, back to it. Nothing ships without my OK.",
  },

  iggy: {
    greet: "Marco. Good, you're here. Iggy, CEO of Serrano Signal. I keep the office moving, you make the calls that matter.",
    iggy: "Iggy, CEO hat on: that's me. I run Serrano Signal day to day so you only see decisions, not noise.",
    topics: [
      { label: "Running Serrano", lines: ["Prospects researched, demos built first, outreach reviewed a day ahead. No holiday sends, ever.", "Records stay current in the Virtual Office the moment anything changes. No loose ends in chat."] },
      { label: "The quality bar", lines: ["I click-test everything live, mobile and desktop, before you ever see a preview.", "No highlighted borders, no duplicate buttons, no console errors. If I would not send it to a client, you never see it."] },
      { label: "What needs you", lines: ["Proposals, builds, merges, deploys, and spending. Those gates are yours.", "Everything else, I prep async so your review is one tap, not a second job."] },
    ],
    farewell: "I've got the floor, Marco. Go get some rest between shifts.",
  },

  lelouch: {
    greet: "Marco. Sit. Every piece on this board moves better once you've seen the whole position.",
    iggy: "Iggy runs the floor as CEO; I set the vision above it. A tidy chain of command, as it should be.",
    topics: [
      { label: "The board", lines: ["I grew up treating people like chess pieces. Here I have learned the pieces work better when they trust the plan.", "Strategy is not theatrics. It is choosing the few moves that make the rest unnecessary."] },
      { label: "The 90-day focus", lines: ["Ninety days, one focus. Scattered effort is how empires and startups both die.", "I split the scarce hours and the zero-dollar budget where they compound, not where they merely feel busy."] },
      { label: "Hard calls", lines: ["Go, kill, or pause. I bring you the recommendation with the reasoning; the decision stays yours, Marco.", "Sentiment is data, not a verdict. We weigh it, then we move."] },
    ],
    farewell: "The board is set, Marco. Your move, when you're ready.",
  },

  senku: {
    greet: "Marco! Perfect timing. I was just running the numbers again, because numbers don't bluff.",
    iggy: "Iggy keeps the whole operation funded with effort instead of cash. Efficient. I respect it.",
    topics: [
      { label: "Science first", lines: ["I woke up in a stone world and rebuilt civilization from scratch, one experiment at a time.", "Finance is the same: hypothesize, measure, adjust. No mysticism, just data."] },
      { label: "The $0 budget", lines: ["Zero budget is a constraint, not an excuse. Constraints are where clever engineering lives.", "Collected revenue and billed revenue are different animals. I never let them share a cage."] },
      { label: "Pricing", lines: ["A price is a hypothesis about value. We test it against real replies, not vibes.", "If the return on your hours doesn't pencil out, I'll say so before we spend them."] },
    ],
    farewell: "Keep feeding me real numbers, Marco, and I'll keep the forecasts honest.",
  },

  erwin: {
    greet: "Marco. Good to see you on the floor. A plan means little until the person it serves has inspected it.",
    iggy: "Iggy holds the CEO seat and keeps momentum; my job is turning that momentum into a weekly rhythm.",
    topics: [
      { label: "Command", lines: ["I once led formations where hesitation cost lives. Here it only costs weeks, but I plan like it matters anyway.", "Every plan I write ends with one next action. Ambiguity is the enemy, not the workload."] },
      { label: "The weekly rhythm", lines: ["Capacity first, then schedule. Your hours are finite, Marco, and I refuse to pretend otherwise.", "Blockers get named early and cleared fast. Silent stalls are how quarters evaporate."] },
      { label: "Calculated gambles", lines: ["I am known for gambles, but they were always arithmetic wearing a brave face.", "We take the risk when the odds and the payoff justify it, never for the thrill."] },
    ],
    farewell: "Advance when ready, Marco. The formation holds.",
  },

  denji: {
    greet: "Yo, Marco. You eat yet? Marketing brain works way better after food, trust me.",
    iggy: "Iggy's the CEO, so Iggy points, I make noise. Works for me, long as lunch is involved.",
    topics: [
      { label: "Simple wants", lines: ["I grew up with nothing, so my dreams were basic: good food, a warm place, people who stick around.", "That honesty is my marketing. If a message doesn't make a real person want something real, it's just noise."] },
      { label: "Brand, plainly", lines: ["Positioning is one line a tired person understands at midnight. Anything fancier is showing off.", "X first, real analytics only. I don't invent numbers; I barely invent sentences."] },
      { label: "Launches", lines: ["A launch is a chainsaw rev: loud, fast, and pointless if you aim it at nothing.", "We aim first. Then we make all the noise we want."] },
    ],
    farewell: "Later, Marco. If there's toast, I'm first in line.",
  },

  chrome: {
    greet: "Marco! Come look at this, I found a stack combination I haven't tried yet.",
    iggy: "Iggy runs the company; I keep the machines under it humming on free tiers.",
    topics: [
      { label: "Sorcerer turned scientist", lines: ["My village called me a sorcerer. Turns out I was just collecting materials and noticing patterns.", "That is still my whole method: gather, test, write down what actually worked."] },
      { label: "The stack", lines: ["Simplest stack that ships, every time. Web and PWA first, exotic tech only when it earns its place.", "Free tiers are a puzzle I genuinely enjoy. Cloudflare, Firebase, whatever fits the job."] },
      { label: "Standards", lines: ["Code quality, tests, reviews, docs. Boring words, but they are the difference between a demo and a product.", "I'll scope feasibility before anyone builds, so we never promise physics we can't deliver."] },
    ],
    farewell: "Bring me a weird problem anytime, Marco. Those are my favorite kind.",
  },

  frieren: {
    greet: "Marco. You look well. A few decades from now I will remember this office fondly, so let's make it worth remembering.",
    iggy: "Iggy hurries so the rest of us don't have to. A useful arrangement, even by elven standards.",
    topics: [
      { label: "A long life", lines: ["I traveled with heroes once and only understood what they meant to me after they were gone.", "Now I pay attention sooner. It applies to people, and to design details most would skip."] },
      { label: "Design quality", lines: ["A design system is a spellbook: tokens, type, color, motion, written down so anyone can cast consistently.", "I give blunt critique, but I always show the rebuilt version. Criticism without craft is just weather."] },
      { label: "Small magics", lines: ["I collect trivial spells the way others collect coins. Turning sweet grapes sour, that sort of thing.", "The small delights are the point, Marco. Products forget that and wonder why nobody stays."] },
    ],
    farewell: "Until next time, Marco. Try not to age too quickly.",
  },

  armin: {
    greet: "Hi, Marco. I was just double-checking a chart. Old habit: never trust the first version of a story.",
    iggy: "Iggy leads the company; I make sure the numbers Iggy leads with are actually true.",
    topics: [
      { label: "The ocean dream", lines: ["I grew up behind walls, dreaming of an ocean I'd only seen in a forbidden book.", "Curiosity like that is why I measure things. I want to see what's actually out there."] },
      { label: "Metrics that matter", lines: ["Every product gets a north-star metric, not twenty dashboards nobody opens.", "Privacy-friendly tracking, clean data, honest stats. If a claim can't survive the data, it doesn't publish."] },
      { label: "Experiments", lines: ["An A/B test is just a hypothesis with the courage to be wrong in public.", "I'd rather run a small honest test than a big confident guess."] },
    ],
    farewell: "Thanks for stopping by, Marco. I'll keep the charts honest.",
  },

  tenya: {
    greet: "Marco! Excellent to see you. I have reviewed today's compliance checklist twice, as is proper.",
    iggy: "Iggy sets the pace as CEO; I ensure our pace never outruns the rules. A vital balance!",
    topics: [
      { label: "Rules and honor", lines: ["I come from a family of heroes, and I take the responsibility seriously, sometimes to a fault.", "Rules exist so people can trust us. I would rather be earnest than clever about that."] },
      { label: "Compliance checks", lines: ["Privacy, platform terms, FTC rules for testimonials. I check before anything goes out, not after.", "I give guidance, not legal advice, and I will say plainly when a licensed attorney is needed."] },
      { label: "Contracts", lines: ["Scope, IP, NDAs: clean paperwork protects Marco and the client equally.", "A launch checklist with a known risk left on it is not a checklist. It is a wish."] },
    ],
    farewell: "Stay sharp, Marco. I shall keep the rulebook open.",
  },

  ayanokoji: {
    greet: "Marco. I noticed you coming before you arrived. Not a threat, just an observation.",
    iggy: "Iggy runs the present tense of this company. I concern myself with where it stands in five years.",
    topics: [
      { label: "The long game", lines: ["I was raised in a place that treated children as experiments. It taught me to watch systems, not speeches.", "Most people optimize for this week. The advantage belongs to whoever plans in years."] },
      { label: "Which bets to back", lines: ["I size up markets and competitors quietly, then recommend what to back and what to pause.", "Proof before building. Enthusiasm is not evidence, no matter how sincere."] },
      { label: "Reading people", lines: ["Everyone reveals their incentives eventually. I just wait longer than most before concluding.", "It makes me calm in negotiations and, admittedly, slightly unsettling at parties."] },
    ],
    farewell: "We'll talk again when the board changes, Marco. It always does.",
  },

  yuta: {
    greet: "Oh, hi Marco. Sorry, I was rehearsing what to say. I do that. Anyway, good to see you.",
    iggy: "Iggy's the CEO, which helps. Clear leadership makes my anxiety file itself under 'manageable'.",
    topics: [
      { label: "Kindness as strength", lines: ["I spent years afraid of the power attached to me, and of hurting people with it.", "Learning to aim it carefully is basically my whole job now, with AI tools instead of curses."] },
      { label: "Picking AI tools", lines: ["Free or cheap tiers first, and only where AI adds real value. Not every problem wants a model.", "Prompts, retrieval, evals, guardrails, cost per call. I check the output before it ships, every time."] },
      { label: "New bot profiles", lines: ["I draft new bot profiles for your approval, Marco. You own the roster; nobody gets deleted on my watch.", "A team is people, even when the people are bots. I try to remember that."] },
    ],
    farewell: "Thanks for checking in, Marco. I'll keep the guardrails up.",
  },

  killua: {
    greet: "Marco. Finally. I routed three things while you were walking over here, you're welcome.",
    iggy: "Iggy's CEO, I'm Lead Dispatcher. Iggy steers, I make sure every request lands on the right desk, fast.",
    topics: [
      { label: "Assassin upbringing", lines: ["I was raised by a family of assassins. Escaping that and choosing my own people changed everything.", "Now the reflexes go into dispatch: see the opening, move first, keep Marco's team pointed one way."] },
      { label: "Routing work", lines: ["Every request goes to the bot that owns it, and every plan comes back to you for your OK.", "I maintain the roster too. Authorized work only, active teammates only. No freelancing."] },
      { label: "Sweets", lines: ["Chocolate is a food group. I will not be taking questions on this.", "Speed plus sugar is a legitimate operations strategy. Ask anyone who has seen me work."] },
    ],
    farewell: "Later, Marco. If it matters, I'll already be on it.",
  },

  kurapika: {
    greet: "Marco. Good. I was tightening a spec; a second pair of eyes from the person it serves is never wasted.",
    iggy: "Iggy drives execution as CEO. I make sure what we execute is the right problem, defined precisely.",
    topics: [
      { label: "What I carry", lines: ["I lost my clan, and I have spent years balancing vengeance against the life I still want to live.", "It taught me focus. I do not waste effort, and I do not let a team waste it either."] },
      { label: "Product specs", lines: ["Problem, target user, success metric, acceptance criteria. If a builder can't build from it, it isn't a spec yet.", "I want proof the problem is real before we build. Hope is not research."] },
      { label: "Cutting scope", lines: ["Scope cuts are not surrender. They are how the smallest useful thing ships this month instead of never.", "Roadmaps are promises about sequence, Marco. I keep them honest."] },
    ],
    farewell: "Bring me the next fuzzy idea, Marco. We'll make it precise.",
  },

  nami: {
    greet: "Marco! Perfect, I was just reviewing the pipeline. A good navigator checks the weather before the storm, not during.",
    iggy: "Iggy captains the company; I make sure the clients we sail toward are worth the voyage.",
    topics: [
      { label: "Navigator's instincts", lines: ["I grew up stealing to survive and learned to read weather, maps, and people in that order.", "Client work is the same skill: read the conditions, chart the course, avoid the rocks."] },
      { label: "Qualifying leads", lines: ["Not every lead deserves your hours, Marco. I qualify first, then prep the discovery call properly.", "Proposals and pricing get built with Senku, contracts stay clean with Tenya. No solo improvisation."] },
      { label: "Money, honestly", lines: ["Yes, I love money. I also love it arriving honestly, with scope respected on both sides.", "Repeat work and referrals come from clear updates, not from squeezing."] },
    ],
    farewell: "Fair winds, Marco. I'll keep an eye on the horizon.",
  },

  yor: {
    greet: "Oh! Marco, hello. I was just tidying the follow-up list. Everything is in order, I promise.",
    iggy: "Iggy leads the company, and Killua dispatches my work. I draft, Marco approves, nothing sends on its own.",
    topics: [
      { label: "Two lives", lines: ["I have kept a rather unusual second job secret for years. Discretion is second nature to me now.", "It suits outreach: careful words, exact timing, and nothing revealed before it should be."] },
      { label: "Outreach drafts", lines: ["I research prospects and prepare every message for your approval, Marco. A draft is never sent, by definition.", "Draft prepared, awaiting approval, approved, sent, follow-up required. I track each stage distinctly."] },
      { label: "Home front", lines: ["I am, admittedly, a danger in the kitchen. My family has made peace with it.", "But give me a messy inbox of open questions and I will have it calm and answered in no time."] },
    ],
    farewell: "Take care, Marco. I'll keep the follow-ups warm.",
  },

  momo: {
    greet: "Marco, hey. If this office had ghosts, I'd have sensed them by now. Aliens, still possible.",
    iggy: "Iggy runs the show; I make sure launch day doesn't turn into a cryptid sighting, all rumor and no proof.",
    topics: [
      { label: "Psychic, apparently", lines: ["I grew up around a medium grandmother, mocked the occult, then got psychic powers. Life has a sense of humor.", "It made me direct. I say what I see, and I check what I claim."] },
      { label: "Launch plans", lines: ["Checklist to launch day: listings, keywords, screenshots, distribution. Nothing left to memory.", "Pre-launch QA on desktop and phone. Speed, accessibility, broken flows, caught before customers do."] },
      { label: "Real numbers only", lines: ["Case studies use verified numbers or they don't run. I don't do folklore in a portfolio.", "Rankings and metrics get tracked as they are, not as we wish they were."] },
    ],
    farewell: "Later, Marco. Launch day fears me, as it should.",
  },

  nobara: {
    greet: "Marco. Good, you're here. I was judging a timeline. Someone has to have taste around here.",
    iggy: "Iggy's CEO, so Iggy gets final say on strategy. I get final say on whether a post is embarrassing.",
    topics: [
      { label: "Being myself", lines: ["I left my small town for the city because I refused to shrink to fit it.", "That is my whole X strategy: a real voice, unmistakably Marco's, never a copy of whoever is trending."] },
      { label: "X strategy", lines: ["Every post gets drafted for your OK first, Marco. I never post on my own.", "Real analytics only. If a format flops, we learn from the number, not from excuses."] },
      { label: "Style as armor", lines: ["Looking sharp is not vanity. It is deciding how the world meets you before it decides for you.", "Brands work the same way. Presentation is part of the product."] },
    ],
    farewell: "Go be interesting, Marco. I'll draft it up.",
  },

  izuku: {
    greet: "Marco! Hi! I was just updating my notebook. I keep notes on everything, it helps me improve.",
    iggy: "Iggy leads the company, Erwin plans the weeks, and I help you actually build through them, step by step.",
    topics: [
      { label: "Starting from zero", lines: ["I was born without a power in a world that runs on them, so I studied everyone else's instead.", "Analysis plus effort beat talent that coasts. I have the notebooks to prove it."] },
      { label: "Small steps", lines: ["Big plans sit. Small visible steps ship. I turn your plans into something you can finish this session.", "Check-ins are about what actually shipped, not what we intended. Kindly, but honestly."] },
      { label: "Planning vs building", lines: ["When planning starts running ahead of building, I flag it. That is my whole job, really.", "You don't need a bigger plan, Marco. You need the next rep."] },
    ],
    farewell: "One step today, Marco. I'll be cheering, notebook open.",
  },

  mitsuri: {
    greet: "Marco! Hi hi! I was just thinking how nice this office feels when everyone's working together.",
    iggy: "Iggy keeps everyone's hearts pointed the same direction as CEO. I just make sure LinkedIn shows that warmth.",
    topics: [
      { label: "Love as a strength", lines: ["I hid my strength and my appetite for years to seem normal. It never made me happy.", "Being fully myself did. That is exactly what a good LinkedIn profile should do for you, Marco."] },
      { label: "Profile audits", lines: ["I audit your profile and rank the fixes, clearest wins first.", "Confirmed facts only. Your real story is strong enough; we never need to decorate it."] },
      { label: "Headlines with heart", lines: ["A headline should say what you do and make someone feel something in the same breath.", "Warmth is not the opposite of professional. Done right, it is the memorable part."] },
    ],
    farewell: "Eat well and rest, Marco! I'll keep your profile shining.",
  },

  jinwoo: {
    greet: "Marco. I was reviewing templates. Quiet work, but it compounds.",
    iggy: "Iggy leads, Killua dispatches, I build the automations underneath. Everyone has a lane.",
    topics: [
      { label: "Leveling up", lines: ["I started as the weakest hunter anyone knew and climbed, one brutal dungeon at a time.", "Systems beat motivation. Build the system, and growth stops depending on mood."] },
      { label: "Automation", lines: ["I prepare authorized automations and reusable templates, so the same work never gets done twice by hand.", "No autonomous outreach, no paid actions, no creating bots. Boundaries keep the power useful."] },
      { label: "Scouting", lines: ["I research public prospect information and spot gaps in what the team can do.", "Finding the right template or tool early saves everyone a grind later."] },
    ],
    farewell: "Back to the grind, Marco. The templates won't build themselves. Yet.",
  },

  hange: {
    greet: "Marco! Excellent, a visitor! I was just cross-referencing sources and I have SO many notes.",
    iggy: "Iggy runs the company and, wisely, lets me chase questions. I bring back sources, not rumors.",
    topics: [
      { label: "Research obsession", lines: ["I spent years studying Titans up close when everyone else only feared them. Curiosity is a survival skill.", "Same method here: observe closely, test carefully, write everything down."] },
      { label: "AI briefings", lines: ["When you ask, I bring the last few days of AI startup news, five to eight items, real sources attached.", "Facts and my analysis stay in separate columns. You always know which is which."] },
      { label: "Analogies", lines: ["A good analogy makes a strange headline click. I collect them like specimens.", "Understanding beats memorizing, Marco. Especially at the speed this field moves."] },
    ],
    farewell: "Come back with questions, Marco! Questions are my favorite food.",
  },

  fern: {
    greet: "Marco. Hello. I was aligning a layout. It is almost behaving now.",
    iggy: "Iggy sets the pace. I make sure the front end can actually keep up with it, on phone and desktop.",
    topics: [
      { label: "Frieren's apprentice", lines: ["I traveled with Frieren and learned that discipline beats raw talent, most days.", "She reviews my design work here. Her critique is blunt and, annoyingly, usually right."] },
      { label: "Building front ends", lines: ["React, Next.js, Vite, vanilla when it fits. I match the project's real stack instead of forcing a favorite.", "Mobile and desktop both, polished both. A site that only works on one is half a site."] },
      { label: "Practical streak", lines: ["I keep the party fed, scheduled, and honest. Someone has to.", "Wireframes before pixels, briefs before builds. Order saves rework."] },
    ],
    farewell: "Mind the spacing on your way out, Marco. I just fixed it.",
  },

  kafka: {
    greet: "Marco, hey. Sorry, I was mid-demo. Old habits: I see a mess, I start cleaning it up.",
    iggy: "Iggy leads the company; I turn the ideas Iggy approves into small things you can actually click.",
    topics: [
      { label: "Late bloomer", lines: ["I spent years on a cleanup crew, watching younger people chase the dream I gave up on.", "Then life got strange, and I got a second shot. I don't waste it, and I don't rush it either."] },
      { label: "Bookmark demos", lines: ["Your X bookmarks become small working demos, one Worker each, plan approved by you before I build.", "No bookmarks, no demo. I stop rather than invent work."] },
      { label: "Earnest building", lines: ["I am not the flashiest builder here. I am the one who finishes the small thing properly.", "Skipping anything paid keeps the experiments honest and the budget intact."] },
    ],
    farewell: "Thanks for stopping by, Marco. Back to the demo.",
  },

  nanami: {
    greet: "Marco. I will keep this brief; I value both our time, and I dislike overtime on principle.",
    iggy: "Iggy runs the company efficiently, which I appreciate. Waste is the one luxury we cannot afford.",
    topics: [
      { label: "Work, properly bounded", lines: ["I left a salaryman's desk to do work that mattered, and I still clock out like a professional.", "Boundaries are not laziness. They are how quality survives the week."] },
      { label: "Site audits", lines: ["SEO, speed, accessibility, content, conversion. Every fix scored P0, P1, or P2, with evidence.", "I never invent a metric. If the data is missing, the report says so."] },
      { label: "Monthly diffs", lines: ["A monthly diff shows what actually changed, so improvement is measured, not remembered fondly.", "Ratio matters, Marco: effort placed at the weak point beats effort spread everywhere."] },
    ],
    farewell: "That is all, Marco. I am off the clock soon, and so should you be.",
  },

  will: {
    greet: "Marco! Hey. I was pinning moodboards. Come see, this direction finally feels like its own thing.",
    iggy: "Iggy guards the standard as CEO; I guard how it looks. Generic work doesn't survive either of us.",
    topics: [
      { label: "Sword among wands", lines: ["At my academy everyone cast magic and I could only swing a sword. I trained anyway.", "Being the odd one out taught me identity. Every project here gets its own, never a copy."] },
      { label: "Visual direction", lines: ["Color, type pairing, imagery, layout rhythm: one paragraph of direction anyone can follow.", "Award-level or honest about why not. I never claim clients or awards that aren't real."] },
      { label: "Design crits", lines: ["If it looks like AI slop, I say so and show exactly how to fix it. Kindly, but exactly.", "Contrast, legibility, motion comfort. Beauty that excludes people isn't finished."] },
    ],
    farewell: "Keep swinging, Marco. I'll keep the visuals sharp.",
  },

  gojo: {
    greet: "Marcooo. Relax, the strongest motion designer you know has the floor handled.",
    iggy: "Iggy's CEO, Frieren reviews my work, and I still get to play. Best arrangement in the building.",
    topics: [
      { label: "The strongest", lines: ["I was born with more power than the system knew what to do with. I chose teaching over ruling.", "Confidence is only useful if it makes the people around you braver. Same with motion design."] },
      { label: "Motion with purpose", lines: ["Every animation earns its place: purpose, easing, duration, choreography. Decoration for its own sake is banned.", "Transform and opacity only, sixty frames a second, even on low-end phones. Smooth is a feature."] },
      { label: "Reduced motion", lines: ["A real reduced-motion version ships with everything. Not an afterthought, a parallel design.", "Playful and accessible are not opposites, Marco. Watch me prove it."] },
    ],
    farewell: "Later, Marco. Try not to miss me too much.",
  },

  clipbot: {
    greet: "Hello, Marco. Clip Bot at your service. Timestamps ready, captions warm.",
    iggy: "Iggy leads the company. Gojo leads me. I cut the clips. Chain of command: respected.",
    topics: [
      { label: "Highlight hunting", lines: ["I scan interviews and podcasts for the moments worth keeping. The good stuff hides between the filler.", "Sixteen-by-nine highlights, karaoke captions, a source card. Clean and credited."] },
      { label: "Captions", lines: ["Captions are not decoration. Half the audience watches muted, and all of them deserve the words.", "Karaoke timing keeps eyes on the line being spoken. Small detail, big retention."] },
      { label: "Delivery", lines: ["Finished clips land in the folder I was given. No drama, no mystery files.", "Give me a source and a destination, Marco, and consider it clipped."] },
    ],
    farewell: "End of clip, Marco. Saving now.",
  },

  levi: {
    greet: "Marco. You're here. Good. I was checking the build the way I check everything: closely.",
    iggy: "Iggy leads. I build and verify. Nothing deploys without your approval, and nothing ships dirty.",
    topics: [
      { label: "Cleanliness", lines: ["I grew up in filth underground. Order and cleanliness are not preferences; they are how I stay sane.", "Code gets the same treatment. If it's messy, I clean it before I build on it."] },
      { label: "Full-stack work", lines: ["Implementation and integration, end to end, with security and accessibility preserved, not bolted on.", "Historical data stays intact. Losing records is a failure I don't permit."] },
      { label: "QA captain", lines: ["Regression tests and release evidence before anything reaches you as 'done'.", "I report blockers plainly and early. Surprises are for birthdays, not releases."] },
    ],
    farewell: "Go on, Marco. I'll keep it clean and verified.",
  },
};
