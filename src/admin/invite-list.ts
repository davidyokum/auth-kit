/**
 * Reading a pasted list of addresses for "Add several at once" (ADR 0029). Pure and linear: the server
 * (`inviteMany`) and the form's live count both use it, so the count on the button is the count sent.
 *
 * Entries are separated by commas, semicolons, or new lines; inside an entry, white space separates
 * bare addresses. `Name <address>` gives the address, and a quoted name may hold a comma
 * (`"Lovelace, Ada" <ada@example.org>`). An entry whose name is itself a different address
 * (`boss@agency.gov <someone@elsewhere.example>`) is refused rather than guessed.
 */

/** The longest paste read at all: 50 addresses of 320 characters plus names fits well inside it. */
export const INVITE_MANY_MAX_CHARS = 32_000;

export interface InviteListParse {
  /** Each address-like piece, in order, as written (not yet checked or lowercased). */
  addresses: string[];
  /** Pieces that can't be read as one address, shortened for display. */
  unreadable: string[];
  /** True when the paste is longer than `INVITE_MANY_MAX_CHARS` (nothing else is read). */
  tooLong: boolean;
}

export type NamePredictionSource = 'explicit' | 'predicted' | 'none';

export interface PredictedName {
  readonly firstName: string;
  readonly lastName: string;
  readonly fullName: string;
  readonly source: NamePredictionSource;
}

export interface ParsedInviteEntry {
  readonly rawEmail: string;
  readonly email: string;
  readonly explicitName?: string;
  readonly predicted: PredictedName;
}

export interface InviteEntriesParse {
  readonly entries: readonly ParsedInviteEntry[];
  readonly unreadable: readonly string[];
  readonly tooLong: boolean;
}

const SEPARATORS = new Set([',', ';', '\n', '\r']);

const ROLE_LOCAL_PARTS = new Set([
  'info',
  'admin',
  'administrator',
  'support',
  'help',
  'hello',
  'contact',
  'sales',
  'billing',
  'noreply',
  'no-reply',
  'do-not-reply',
  'donotreply',
  'team',
  'office',
  'hr',
  'it',
  'webmaster',
  'postmaster',
  'security',
  'privacy',
  'sign-in',
  'signin',
  'notifications',
  'alerts',
  'mailer',
  'accounts',
  'feedback',
  'press',
  'media',
  'legal',
  'ops',
  'dev',
  'test',
  'root',
]);

const NAME_TOKEN_RE = /^[\p{L}'-]+$/u;
const HAS_LETTER_RE = /\p{L}/u;

/** Splits on separators outside quotes and angle brackets, in one pass. */
function entriesOf(text: string): string[] {
  const entries: string[] = [];
  let current = '';
  let inQuote = false;
  let inAngle = false;
  for (const ch of text) {
    if (ch === '"' && !inAngle) inQuote = !inQuote;
    else if (ch === '<' && !inQuote) inAngle = true;
    else if (ch === '>' && !inQuote) inAngle = false;
    if (SEPARATORS.has(ch) && !inQuote && !inAngle) {
      entries.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  entries.push(current);
  return entries.map((e) => e.trim()).filter((e) => e !== '');
}

const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}…` : s);

interface RawEntryPiece {
  rawEmail: string;
  explicitName?: string;
}

function scanInviteEntries(text: string): { pieces: RawEntryPiece[]; unreadable: string[]; tooLong: boolean } {
  if (text.length > INVITE_MANY_MAX_CHARS) return { pieces: [], unreadable: [], tooLong: true };
  const pieces: RawEntryPiece[] = [];
  const unreadable: string[] = [];
  for (const entry of entriesOf(text)) {
    const open = entry.indexOf('<');
    if (open === -1) {
      for (const piece of entry.split(/\s+/)) if (piece !== '') pieces.push({ rawEmail: piece });
      continue;
    }
    const close = entry.indexOf('>', open);
    const inside = close === -1 ? '' : entry.slice(open + 1, close).trim();
    const after = close === -1 ? '' : entry.slice(close + 1).trim();
    const name = entry.slice(0, open).trim().replace(/^"(.*)"$/, '$1').trim();
    // One address per bracketed entry, nothing after it, and a name that isn't some other address.
    if (inside === '' || after !== '' || entry.indexOf('<', open + 1) !== -1 || (name.includes('@') && name.toLowerCase() !== inside.toLowerCase())) {
      unreadable.push(short(entry));
      continue;
    }
    const explicitName = name !== '' && name.toLowerCase() !== inside.toLowerCase() ? name : undefined;
    pieces.push({ rawEmail: inside, ...(explicitName !== undefined && { explicitName }) });
  }
  return { pieces, unreadable, tooLong: false };
}

/** The addresses in pasted text. Linear in the length of the text; refuses a paste over the cap. */
export function parseInviteList(text: string): InviteListParse {
  const scanned = scanInviteEntries(text);
  return {
    addresses: scanned.pieces.map((p) => p.rawEmail),
    unreadable: scanned.unreadable,
    tooLong: scanned.tooLong,
  };
}

function capitalizeSegment(segment: string): string {
  if (segment === '') return '';
  const lower = segment.toLowerCase();
  const first = lower.charAt(0).toUpperCase();
  const rest = lower.slice(1);
  // Handle McDonald / McBride prefixes of length >= 4.
  if (lower.startsWith('mc') && lower.length >= 4 && HAS_LETTER_RE.test(lower.charAt(2))) {
    return `Mc${lower.charAt(2).toUpperCase()}${lower.slice(3)}`;
  }
  return `${first}${rest}`;
}

/** Title-cases a single name part, preserving hyphens, apostrophes, Unicode letters, and Mc- prefixes. */
export function titleCaseNamePart(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed
    .split('-')
    .map((hyphenPart) =>
      hyphenPart
        .split("'")
        .map((aposPart) => capitalizeSegment(aposPart))
        .join("'"),
    )
    .join('-');
}

/** Splits a display name into `{ firstName, lastName }`, flipping `"Last, First"` when applicable. */
export function splitFullName(name: string): { firstName: string; lastName: string } {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { firstName: '', lastName: '' };
  const commaIdx = clean.indexOf(',');
  if (commaIdx !== -1 && clean.indexOf(',', commaIdx + 1) === -1) {
    const last = clean.slice(0, commaIdx).trim();
    const first = clean.slice(commaIdx + 1).trim();
    if (last !== '' && first !== '') {
      return { firstName: first, lastName: last };
    }
  }
  const tokens = clean.split(' ').filter(Boolean);
  if (tokens.length <= 1) {
    return { firstName: tokens[0] ?? '', lastName: '' };
  }
  return { firstName: tokens[0]!, lastName: tokens.slice(1).join(' ') };
}

const NO_PREDICTION: PredictedName = { firstName: '', lastName: '', fullName: '', source: 'none' };

/**
 * Predicts `{ firstName, lastName, fullName, source }` from an email address (or an explicit
 * display name from `Name <address>`). Never guesses on unseparated single-token local parts or
 * generic role mailboxes (`info@`, `admin@`, `noreply@`, etc.).
 */
export function predictNameFromEmail(email: string, explicitName?: string): PredictedName {
  const trimmedEmail = email.trim();
  const trimmedExplicit = explicitName?.trim();
  if (
    trimmedExplicit &&
    trimmedExplicit.toLowerCase() !== trimmedEmail.toLowerCase() &&
    !trimmedExplicit.includes('@')
  ) {
    const { firstName, lastName } = splitFullName(trimmedExplicit);
    const fullName = [firstName, lastName].filter(Boolean).join(' ');
    if (fullName !== '') {
      return { firstName, lastName, fullName, source: 'explicit' };
    }
  }

  const at = trimmedEmail.indexOf('@');
  if (at <= 0) return NO_PREDICTION;
  const rawLocal = trimmedEmail.slice(0, at);
  const local = rawLocal.split('+')[0] ?? '';
  if (!local || ROLE_LOCAL_PARTS.has(local.toLowerCase())) return NO_PREDICTION;

  let rawTokens: string[];
  if (local.includes('.') || local.includes('_')) {
    rawTokens = local.split(/[._]+/);
  } else if (local.includes('-')) {
    rawTokens = local.split(/-+/);
  } else if (/[a-z][A-Z]/.test(local)) {
    rawTokens = local.split(/(?=[A-Z])/);
  } else {
    return NO_PREDICTION;
  }

  const tokens: string[] = [];
  for (const part of rawTokens) {
    const stripped = part.replace(/\d+$/g, '').trim();
    if (stripped === '') continue;
    if (!NAME_TOKEN_RE.test(stripped) || !HAS_LETTER_RE.test(stripped)) {
      return NO_PREDICTION;
    }
    tokens.push(stripped);
  }

  if (tokens.length < 2) return NO_PREDICTION;

  const firstName = titleCaseNamePart(tokens[0]!);
  let lastName: string;
  if (tokens.length === 2) {
    lastName = titleCaseNamePart(tokens[1]!);
  } else {
    const middle = tokens.slice(1, -1);
    const allMiddleInitials = middle.every((t) => [...t].length === 1);
    lastName = allMiddleInitials
      ? titleCaseNamePart(tokens[tokens.length - 1]!)
      : tokens.slice(1).map(titleCaseNamePart).join(' ');
  }

  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  return fullName ? { firstName, lastName, fullName, source: 'predicted' } : NO_PREDICTION;
}

/**
 * Reads pasted email entries and attaches explicit or predicted names, deduplicated by lowercased
 * email address while preserving first-seen order.
 */
export function parseInviteEntries(text: string): InviteEntriesParse {
  const scanned = scanInviteEntries(text);
  if (scanned.tooLong) return { entries: [], unreadable: [], tooLong: true };

  const entries: ParsedInviteEntry[] = [];
  const seen = new Set<string>();
  for (const piece of scanned.pieces) {
    const lower = piece.rawEmail.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    entries.push({
      rawEmail: piece.rawEmail,
      email: lower,
      ...(piece.explicitName !== undefined && { explicitName: piece.explicitName }),
      predicted: predictNameFromEmail(piece.rawEmail, piece.explicitName),
    });
  }
  return { entries, unreadable: scanned.unreadable, tooLong: false };
}
