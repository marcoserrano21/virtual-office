// Domain model, validation mirror, and formatting helpers for Applications queue.
// DDD ubiquitous language: Application, Applicant, Review.
// Shared cleanly by worker/applications-store.ts, src/dashboard/applications-view.ts, and tests.

export const APPLICATION_STATUSES = ['new', 'reviewing', 'fit', 'maybe', 'no-fit', 'partner', 'approved'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: 'New',
  reviewing: 'Reviewing',
  fit: 'Fit',
  maybe: 'Maybe',
  'no-fit': 'No fit',
  partner: 'Partner',
  approved: 'Approved by Marco',
};

export interface ApplicationContact {
  name: string;
  business: string;
  email: string;
  phone: string;
  preferred: string;
  preferredOther: string;
  consent: boolean;
}

export interface ApplicationSocial {
  platforms: string[];
  platformOther: string;
  handle: string;
  link: string;
  rhythm: string;
}

export interface ApplicationAnswers {
  q1?: { who?: string; text?: string; area?: string };
  q2?: { none?: boolean; website?: string; google?: string; social?: string; other?: string; tools?: string };
  q3?: { picked?: string[]; other?: string };
  q4?: { picked?: string[]; text?: string };
  q5?: { picked?: string[]; other?: string; text?: string };
  q6?: { text?: string; handler?: string; reply?: string };
  q7?: { tracked?: string[]; other?: string; inquiries?: string; value?: string };
  q8?: { text?: string; constraints?: string };
  q9?: { picked?: string[]; other?: string };
  q10?: string;
  q11?: { when?: string; decider?: string; budget?: string; deadline?: string; access?: string };
  q12?: string;
  social?: ApplicationSocial;
}

export interface ApplicationIntakeInput {
  id: string;
  submittedAt: string;
  contact: ApplicationContact;
  answers: ApplicationAnswers;
  social: ApplicationSocial;
}

export interface ApplicationRecord {
  id: string;
  receivedAt: number;
  name: string;
  email: string;
  phone: string;
  business: string;
  answersJson: string;
  status: ApplicationStatus;
  duplicateOf: string | null;
  notes: string;
  updatedAt: number;
}

export const DUPLICATE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export function isApplicationStatus(raw: unknown): raw is ApplicationStatus {
  return typeof raw === 'string' && (APPLICATION_STATUSES as readonly string[]).includes(raw);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  // Normalize 11-digit US numbers with leading 1 to 10 digits for duplicate matching.
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits;
}

const stripCtrl = (raw: unknown, max: number): string =>
  typeof raw === 'string'
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
    : '';

const isEmailOk = (email: string): boolean => {
  if (!email || email.length > 254 || /\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels[labels.length - 1].length >= 2;
};

const isPhoneOk = (phone: string): boolean => {
  if (!phone || phone.length > 20 || !/^[0-9+\-().\s]+$/.test(phone)) return false;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  const last10 = digits.slice(-10);
  if (/^(\d)\1+$/.test(last10)) return false;
  if (['0123456789', '1234567890', '9876543210', '0987654321'].includes(last10)) return false;
  return true;
};

export function validateApplicationIntake(
  body: unknown,
): { ok: true; value: ApplicationIntakeInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'body must be a JSON object' };
  }
  const r = body as Record<string, unknown>;
  const id = stripCtrl(r.id, 64);
  if (!id || !/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
    return { ok: false, error: 'valid application id is required' };
  }
  const submittedAt = stripCtrl(r.submittedAt, 40) || new Date().toISOString();
  const c = r.contact && typeof r.contact === 'object' && !Array.isArray(r.contact)
    ? (r.contact as Record<string, unknown>)
    : null;
  if (!c) return { ok: false, error: 'contact object is required' };

  const name = stripCtrl(c.name, 80);
  if (!name) return { ok: false, error: 'applicant name is required' };
  const business = stripCtrl(c.business ?? '', 120);
  const email = stripCtrl(c.email, 254);
  if (!isEmailOk(email)) return { ok: false, error: 'valid applicant email is required' };
  const phone = stripCtrl(c.phone, 20);
  if (!isPhoneOk(phone)) return { ok: false, error: 'valid applicant phone is required' };
  const preferred = stripCtrl(c.preferred ?? 'Email', 40) || 'Email';
  const preferredOther = stripCtrl(c.preferredOther ?? '', 120);
  if (c.consent !== true) return { ok: false, error: 'consent must be true' };

  const answers = r.answers && typeof r.answers === 'object' && !Array.isArray(r.answers)
    ? (r.answers as ApplicationAnswers)
    : null;
  if (!answers) return { ok: false, error: 'answers object is required' };

  const socialRaw = r.social && typeof r.social === 'object' && !Array.isArray(r.social)
    ? (r.social as Record<string, unknown>)
    : {};
  const social: ApplicationSocial = {
    platforms: Array.isArray(socialRaw.platforms)
      ? socialRaw.platforms.filter((p): p is string => typeof p === 'string').slice(0, 12)
      : [],
    platformOther: stripCtrl(socialRaw.platformOther ?? '', 120),
    handle: stripCtrl(socialRaw.handle ?? '', 200),
    link: stripCtrl(socialRaw.link ?? '', 200),
    rhythm: stripCtrl(socialRaw.rhythm ?? '', 60),
  };

  return {
    ok: true,
    value: {
      id,
      submittedAt,
      contact: { name, business, email, phone, preferred, preferredOther, consent: true },
      answers,
      social,
    },
  };
}

export interface ParsedAnswerSection {
  group: string;
  items: { label: string; value: string }[];
}

export function parseAnswersJson(raw: string): { contact?: Partial<ApplicationContact>; answers?: ApplicationAnswers; social?: ApplicationSocial } {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as { contact?: Partial<ApplicationContact>; answers?: ApplicationAnswers; social?: ApplicationSocial };
    }
  } catch {
    // malformed JSON falls back to empty
  }
  return {};
}

export function formatApplicationAnswers(rawJson: string): ParsedAnswerSection[] {
  const doc = parseAnswersJson(rawJson);
  const a = doc.answers ?? {};
  const s: Partial<ApplicationSocial> = doc.social ?? a.social ?? {};
  const fmtList = (list?: string[], other?: string) =>
    (list ?? []).map((p) => (p === 'Other' && other ? `Other: ${other}` : p)).join(', ');

  const socialParts: string[] = [];
  if (s.platforms?.length) socialParts.push(fmtList(s.platforms, s.platformOther));
  if (s.handle) socialParts.push(s.handle);
  else if (s.link) socialParts.push(s.link);
  if (s.rhythm) socialParts.push(s.rhythm);

  const q2Lines = a.q2?.none
    ? [`No links yet`, a.q2.tools ? `Tools: ${a.q2.tools}` : ''].filter(Boolean).join('\n')
    : [
        a.q2?.website ? `Website: ${a.q2.website}` : '',
        a.q2?.google ? `Google: ${a.q2.google}` : '',
        a.q2?.social ? `Social: ${a.q2.social}` : '',
        a.q2?.other ? `Other: ${a.q2.other}` : '',
        a.q2?.tools ? `Tools: ${a.q2.tools}` : '',
      ].filter(Boolean).join('\n');

  return [
    {
      group: 'Your business',
      items: [
        {
          label: 'What you sell',
          value: [a.q1?.who, a.q1?.text, a.q1?.area ? `Customers: ${a.q1.area}` : ''].filter(Boolean).join('\n') || 'Not provided',
        },
        { label: 'Your links', value: q2Lines || 'Not provided' },
        { label: 'Social profile', value: socialParts.join(' · ') || 'None shared' },
        { label: 'How customers find you', value: fmtList(a.q3?.picked, a.q3?.other) || 'Not provided' },
      ],
    },
    {
      group: 'Where it stalls',
      items: [
        { label: 'Want vs. happens', value: [fmtList(a.q4?.picked), a.q4?.text].filter(Boolean).join('\n') || 'Not provided' },
        { label: 'Where they hesitate', value: [fmtList(a.q5?.picked, a.q5?.other), a.q5?.text].filter(Boolean).join('\n') || 'Not provided' },
        {
          label: 'What you tried',
          value: [
            a.q6?.text,
            a.q6?.handler ? `Handles inquiries: ${a.q6.handler}` : '',
            a.q6?.reply ? `Typical reply: ${a.q6.reply}` : '',
          ].filter(Boolean).join('\n') || 'Not provided',
        },
        {
          label: 'Numbers you track',
          value: [
            fmtList(a.q7?.tracked, a.q7?.other),
            a.q7?.inquiries ? `Inquiries/month: ${a.q7.inquiries}` : '',
            a.q7?.value ? `Average sale: ${a.q7.value}` : '',
          ].filter(Boolean).join('\n') || 'Not provided',
        },
        {
          label: 'Working well',
          value: [a.q8?.text, a.q8?.constraints ? `Limits: ${a.q8.constraints}` : ''].filter(Boolean).join('\n') || 'Not provided',
        },
      ],
    },
    {
      group: 'What better looks like',
      items: [
        { label: 'Help you want', value: fmtList(a.q9?.picked, a.q9?.other) || 'Not provided' },
        { label: 'Worth it if (90 days)', value: a.q10 || 'Not provided' },
        {
          label: 'Timing and Discovery',
          value: [
            a.q11?.when ? `Start: ${a.q11.when}` : '',
            a.q11?.decider ? `Who can say yes: ${a.q11.decider}` : '',
            a.q11?.budget ? `Discovery in range: ${a.q11.budget}` : '',
            a.q11?.deadline ? `Deadline: ${a.q11.deadline}` : '',
            a.q11?.access ? `Access: ${a.q11.access}` : '',
          ].filter(Boolean).join('\n') || 'Not provided',
        },
        { label: 'Anything else', value: a.q12 || 'Nothing added' },
      ],
    },
  ];
}

/** Clearly labeled sample records for demo/screenshots ONLY. Never seeded in production. */
export function sampleApplications(now = Date.now()): ApplicationRecord[] {
  const mk = (
    id: string,
    agoHours: number,
    name: string,
    business: string,
    email: string,
    phone: string,
    status: ApplicationStatus,
    duplicateOf: string | null,
    notes: string,
  ): ApplicationRecord => ({
    id,
    receivedAt: now - agoHours * 3_600_000,
    updatedAt: now - agoHours * 3_600_000,
    name,
    business,
    email,
    phone,
    status,
    duplicateOf,
    notes,
    answersJson: JSON.stringify({
      contact: { name, business, email, phone, preferred: 'Text', consent: true },
      answers: {
        q1: { who: 'My business', text: 'Sample: neighborhood bakery and espresso bar.', area: 'Orlando' },
        q2: { none: false, website: 'samplebakery.example.com', google: '', social: '@samplebakery', other: '', tools: 'Square' },
        q3: { picked: ['Google / Maps', 'Social media'], other: '' },
        q4: { picked: ['Buy or order'], text: 'Sample: people DM to ask prices instead of ordering.' },
        q5: { picked: ['No prices / unclear offer', 'Follow-up too slow'], other: '', text: 'Sample: menu pricing is buried.' },
        q6: { text: 'Sample: updated homepage hero, orders unchanged.', handler: 'Owner', reply: 'Same day' },
        q7: { tracked: ['Inquiries', 'Reviews'], other: '', inquiries: '40', value: '28' },
        q8: { text: 'Sample: weekend regulars and Google reviews.', constraints: 'Keep logo' },
        q9: { picked: ['Clearer website', 'Google / Maps visibility'], other: '' },
        q10: 'Sample: 15 more weekend pre-orders a month.',
        q11: { when: 'Within a month', decider: 'I can decide', budget: 'Yes', deadline: '', access: 'Ready to share' },
        q12: 'Sample record for preview only.',
      },
      social: { platforms: ['Instagram'], platformOther: '', handle: '@samplebakery', link: '', rhythm: 'Weekly' },
    }),
  });

  return [
    mk('sample-app-001', 2, 'Sample Owner', 'Sample Bakery (demo)', 'sample@example.com', '(407) 555-0248', 'new', null, ''),
    mk('sample-app-002', 26, 'Sample Owner', 'Sample Bakery (demo)', 'sample@example.com', '(407) 555-0248', 'reviewing', 'sample-app-001', 'Sample duplicate within 90 days.'),
    mk('sample-app-003', 72, 'Sample Partner', 'Sample Studio (demo)', 'partner@example.com', '(407) 555-0391', 'fit', null, 'Sample: strong Discovery fit.'),
  ];
}
