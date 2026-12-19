// 3.0: every sentence the dashboard says, in one place. The voice is a business partner across the
// table: direct, second person, our team, the next step first. No hedging, no repeated disclaimers.
// The one standing note about what the page can and can't do lives in the footer (dashboard.html).

export const COPY = {
  tabs: { today: 'Today', work: 'Work', messages: 'Messages', scorecards: 'Scorecards' },

  // header line
  noSync: 'Nothing synced yet',
  synced: (rel: string, at: string) => `Synced ${rel} · ${at}`,
  stale: (at: string) => ` Data is stale. Last sync was ${at} — numbers as of last sync. Sync source/token missing on agent box (Marco action needed). Run the dashboard sync before you act on these numbers.`,
  autoSync: (at: string) => ` · Auto-sync on, checked ${at}`,
  refreshFailed: "Couldn't refresh. You're looking at the last copy.",
  unreachable: "Can't reach the office.",
  loading: 'Loading…',
  loadingPanel: 'Loading your dashboard…',
  loadFailedTitle: "Couldn't load your dashboard",
  loadFailedBody: "The office didn't answer. Check your connection and try again.",
  tryAgain: 'Try again',

  example: 'Example data. Every name and number is fictional until the first real sync replaces it.',
  noDataTitle: 'Nothing synced yet',
  noDataBody: 'Add your first prospect right here, or run the sync on your agent box so briefs, drafts and proposals land here automatically. Nothing here ever sends a message.',
  noDataCmd: 'Check the counts with <code>node scripts/sync-dashboard.mjs</code>, then add <code>--post --remote</code> to send it.',

  // First-timer onboarding & plain-English glossary (single column)
  guideAria: 'Where to start',
  guideSummary: 'New here? Quick guide and terms',
  glossary: [
    ['Stage', 'Where a prospect or project sits in your pipeline, from New through Won, Delivered or Closed.'],
    ['Confidence', 'How strong a fit a prospect looks based on the brief (low to high). Not a guarantee they will buy.'],
    ['Founding slot', 'One of the first 3 clients eligible for the $500 Founding Discovery Sprint instead of $750.'],
    ['Step-up unlock', 'An extra password check (8 hours) that protects client names, drafts and invoicing beyond the office sign-in.'],
    ['Sync', 'Copies briefs, drafts and scorecards from your agent box into this dashboard. Source files live on that box.'],
    ['Runner', 'An optional background script that checks research and agent queues. It is not scheduled yet and never approves or sends.'],
  ] as const,

  // Today
  needsYou: 'Your next steps',
  allMessages: 'All messages',
  caughtUpTitle: "You're caught up",
  caughtUpBody: 'Nothing needs your call right now.',
  conflicts: (n: number) => `Our team updated ${n === 1 ? 'a brief' : `${n} briefs`} after you edited ${n === 1 ? 'it' : 'them'}. Pick which version wins.`,
  openConflicts: (n: number) => `Review ${n === 1 ? 'the card' : `${n} cards`}`,
  thisWeek: 'This week',
  weekOf: (d: string) => `Week of ${d}`,
  noScorecard: 'No scorecard yet',
  revenue: 'Revenue collected',
  revenueUnknown: (has: boolean) => (has ? 'Missing from the latest scorecard' : 'No scorecard yet'),
  inPlay: 'Prospects in play',
  inPlayNote: 'Still worth pursuing',
  openWork: 'Open work',
  openWorkNote: (p: number, d: number) => `${p} ${p === 1 ? 'project' : 'projects'}, ${d} ${d === 1 ? 'draft' : 'drafts'}`,
  hoursWeek: 'Hours this week',
  goalLine: (amount: string, date: string) => `Our target: ${amount} by ${date}.`,
  goalSetOn: (at: string) => ` You set it ${at}.`,
  editGoal: 'Edit goal',

  // Follow-up due
  followupDue: 'Follow up',
  followupRule: (days: number) => `Anything you log as sent shows here after <strong>${days} business ${days === 1 ? 'day' : 'days'}</strong> without a reply.`,
  editRule: 'Change',
  followupNoneTitle: 'No follow-ups due',
  followupNoneBody: (days: number) => `When a message you sent goes ${days} business ${days === 1 ? 'day' : 'days'} without a reply, it lands here.`,
  followupMarked: 'You flagged it for follow-up',
  followupSent: (d: string) => `Sent ${d}, no reply yet`,
  followupOver: (n: number) => ` · ${n} business ${n === 1 ? 'day' : 'days'} overdue`,

  orphansTitle: 'Logged, not in the files',
  orphansBody: "You logged these, but they dropped out of the latest sync. Your entries are safe.",

  // Work
  board: 'Board', list: 'List', prospects: 'Prospects', projects: 'Projects',
  boardEmpty: 'Nothing in the pipeline yet. Add a prospect yourself, or it fills in after the next sync.',
  addProspect: 'Add prospect',
  addProspectNote: 'Yours saves right here and stays through every sync. Our team adds theirs from outreach briefs.',
  duplicateProspect: (n: string) => `${n} is already in prospects. Add anyway only if this is a different business.`,
  colEmpty: 'Nothing here',
  pageOf: (from: number, to: number, n: number) => `${from}\u2013${to} of ${n}`,
  prevPage: (col: string) => `Previous page in ${col}`,
  nextPage: (col: string) => `Next page in ${col}`,
  pageSaid: (col: string, p: number, n: number) => `${col}, page ${p} of ${n}.`,
  deletedHere: (names: string) => `You deleted these here; they're still in our team's files: ${names}.`,
  confidence: (c: string) => `${c[0].toUpperCase()}${c.slice(1)} confidence`,
  noDetails: 'No details yet',
  searchProspects: 'Search',
  searchPlaceholder: 'Name, area or note',
  noMatchTitle: 'No prospects match',
  clearFilters: 'Clear filters',
  noProspects: 'No prospects yet',
  countOf: (n: number, all: number) => `${n} of ${all} prospects`,
  noProjectsTitle: 'No projects or proposals yet',
  noProjectsBody: 'Scopes, proposals and active sprints show up here after you start a job or run a sync.',

  // Messages
  noMessagesTitle: 'No client messages yet',
  noMessagesBody: 'Drafts from your team and outreach you log yourself show up here. Nothing ever sends automatically.',
  noStatusTitle: 'Nothing with that status',
  noStatusBody: 'Pick another status or show all messages.',

  // Scorecards
  scorecardsNoneTitle: 'No weekly scorecards yet',
  scorecardsNoneBody: 'They come from the Monday scorecard, one file per week.',
  funnelNote: 'Bars show the running total. A hatched bar or a question mark means the scorecard left it blank.',
  funnelTapped: ' Rows marked Logged by you use your entries for the weeks you logged.',
  funnelSynthetic: " There's no scorecard file for this week yet, so only your entries count.",
  theWeek: 'The week',
  openScorecard: 'Open the scorecard',
  noneListed: 'None listed',
  includesPaid: ' Includes what you logged as Paid.',

  // Reference files (was the Shelf tab)
  filesTitle: 'Reference files',
  filesNote: 'The payment notes are plans our team wrote. No invoice or payment runs through this page.',
  filesNone: 'No reference files yet. The pitch package, scorecard format, scopes and payment plans land here after the next sync.',

  // drawer
  notInSync: "This link points to something that isn't in the latest sync. It was removed on the box or deleted here.",
  loadingText: 'Loading…',
  textFailedTitle: "Couldn't load the text",
  textFailedBody: "The office didn't answer. Close this and try again.",
  noTextTitle: 'No text synced for this one',
  noTextFrom: (src: string) => `The row came from ${src}, but its text didn't make the last sync.`,
  noTextFile: "There's no file behind this row yet.",
  from: (src: string, at: string) => `From <code>${src}</code>, synced ${at}.`,
  noteComm: (sent: boolean) => (sent ? 'Logged as sent in the file.' : 'Draft from our team. It goes out only when you send it.'),
  noteProspect: 'From the prospect brief.',
  noteProject: 'Scope, proposal and pricing, as our team wrote them.',
  noteScorecard: 'The Monday scorecard as written. Blank stays blank.',
  noteFile: 'Reference file from the box.',

  // brief check
  briefChecked: 'Brief checked',
  briefUnverified: 'Unverified claim',
  briefUnchecked: "Couldn't check",
  needsCall: 'Needs your call',
  conflictLead: 'Our team changed the brief after you edited it. Pick which version wins.',
  dashSays: 'Your version', briefSays: 'The brief',
  keepMine: 'Keep mine', keepBrief: 'Keep the brief',

  // sync items
  syncHeld: (diff: string) => `Big drop held: ${diff}. Check it before you confirm.`,
  syncChanged: (diff: string) => `Data changed: ${diff}. OK to sync?`,
} as const;
