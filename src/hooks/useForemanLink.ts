// useForemanLink (CON-6O commit 2, AM-542 D 5) — the foreman's link, asked for
// only at a press: "Copy link" shows the live link again (GET) or, when there
// is none yet (404 no_link), makes one (POST); "New link" makes a new one (the
// old one stops working on the server); "Stop this link" cancels it (DELETE).
// Routes and answers: link_views.py / link_service.py on origin/main.
//
// The link is never kept: not in a store, not in the console, not in an
// address, a title or an error report. It lives in the press that asked for
// it, and in the screen's state only when the clipboard refused it and the
// owner copies it by hand from a field.
//
// The copy works in Safari, which drops a clipboard write made after a wait:
// the write starts INSIDE the press with a ClipboardItem whose text is a
// promise, and the text comes when the server answers. A browser without
// ClipboardItem writes the text when it comes; when both fail the caller shows
// the link in a field.
import type { Res } from '@/hooks/useEstimates';
import { lostAnswer } from '@/hooks/useJobs';
import { emailLink, linkOf, makeLink, showLink, stopLink } from '@/hooks/useDailyReports';
import { T_EMAIL_DAY_LIMIT, T_EMAIL_HOUR_LIMIT } from '@/views/accounting/jobs/reportTexts';

export type LinkResult =
  | { kind: 'link'; link: string; note: string | null }
  | { kind: 'off' }
  | { kind: 'refused'; words: string | null }
  | { kind: 'lost' }
  | null; // another business chosen, or the screen gone: nothing to say

const noteOf = (res: Res): string | null => (typeof res?.data?.note === 'string' && res.data.note ? (res.data.note as string) : null);
const codeOf = (res: Res): string | null => (typeof res?.data?.code === 'string' ? (res.data.code as string) : null);
const wordsOf = (res: Res): string | null => (typeof res?.data?.detail === 'string' && res.data.detail ? (res.data.detail as string) : null);

const answerOf = (res: Res): LinkResult => {
  const link = linkOf(res);
  if ((res?.status === 200 || res?.status === 201) && link) return { kind: 'link', link, note: noteOf(res) };
  if (res?.status === 503 && codeOf(res) === 'links_not_configured') return { kind: 'off' };
  if (lostAnswer(res)) return { kind: 'lost' };
  return { kind: 'refused', words: wordsOf(res) };
};

// The live link, or a new one when there is none yet. `fresh`: always a new one.
export const fetchLink = async (personId: string, fresh: boolean, keep: () => boolean): Promise<LinkResult> => {
  try {
    if (!fresh) {
      const shown: Res = await showLink(personId);
      if (shown === null || !keep()) return null;
      if (!(shown?.status === 404 && codeOf(shown) === 'no_link')) return answerOf(shown);
    }
    const made: Res = await makeLink(personId);
    if (made === null || !keep()) return null;
    return answerOf(made);
  } catch {
    return keep() ? { kind: 'lost' } : null;
  }
};

export type StopResult = { kind: 'stopped' } | { kind: 'off' } | { kind: 'refused'; words: string | null } | { kind: 'lost' } | null;
export const cancelLink = async (personId: string, keep: () => boolean): Promise<StopResult> => {
  let res: Res;
  try {
    res = await stopLink(personId);
  } catch {
    return keep() ? { kind: 'lost' } : null;
  }
  if (res === null || !keep()) return null;
  if (res?.status === 204) return { kind: 'stopped' };
  if (res?.status === 503 && codeOf(res) === 'links_not_configured') return { kind: 'off' };
  if (lostAnswer(res)) return { kind: 'lost' };
  return { kind: 'refused', words: wordsOf(res) };
};

// AM-560 2 (F-R1): the seconds a 429 asks to wait: the Retry-After header when
// the page can read it, else the server's words ("Expected available in 86389
// seconds."); null when neither says.
const HOUR = 3600;
const waitOf = (res: Res): number | null => {
  const header = res?.headers?.['retry-after'];
  const fromHeader = typeof header === 'string' || typeof header === 'number' ? Number(header) : NaN;
  if (Number.isFinite(fromHeader)) return fromHeader;
  const said = /available in (\d+) seconds?\b/.exec(wordsOf(res) ?? '');
  return said ? Number(said[1]) : null;
};

// AM-556 C: "E-mail the link". The server sends it to the person's stored
// address; the screen never holds the link (202 carries none). A 429 is said
// in the app's words: a wait of more than an hour is the person's 5 a day,
// else (or no wait to read) the user's 10 an hour. INV-5W (AM-564 B 7): the
// server that counts the person's day itself says so by its code, without a wait.
const PERSON_DAY = 'person_email_limit';
export type EmailResult = { kind: 'sent' } | { kind: 'off' } | { kind: 'refused'; words: string | null } | { kind: 'lost' } | null;
export const mailLink = async (personId: string, keep: () => boolean): Promise<EmailResult> => {
  let res: Res;
  try {
    res = await emailLink(personId);
  } catch {
    return keep() ? { kind: 'lost' } : null;
  }
  if (res === null || !keep()) return null;
  if (res?.status === 202) return { kind: 'sent' };
  if (res?.status === 503 && codeOf(res) === 'links_not_configured') return { kind: 'off' };
  if (res?.status === 429) return { kind: 'refused', words: codeOf(res) === PERSON_DAY || (waitOf(res) ?? 0) > HOUR ? T_EMAIL_DAY_LIMIT : T_EMAIL_HOUR_LIMIT };
  if (lostAnswer(res)) return { kind: 'lost' };
  return { kind: 'refused', words: wordsOf(res) };
};

// ── The copy, started at the press ───────────────────────────────────────────
// Call it synchronously in the click handler. `give(text)` hands it the link
// when it comes, `give(null)` when there is none (the write then fails
// quietly). `done` says whether the clipboard took it.
export const copyAtPress = (): { give: (text: string | null) => void; done: Promise<boolean> } => {
  let resolve: (text: string) => void = () => {};
  let reject: () => void = () => {};
  const text = new Promise<string>((ok, no) => {
    resolve = ok;
    reject = () => no(new Error('no link'));
  });
  text.catch(() => {});
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  const Item = typeof window !== 'undefined' ? (window as unknown as { ClipboardItem?: new (items: Record<string, Promise<Blob>>) => unknown }).ClipboardItem : undefined;
  let early: Promise<boolean> | null = null;
  if (clip && typeof clip.write === 'function' && Item) {
    try {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
      blob.catch(() => {});
      early = clip.write([new Item({ 'text/plain': blob }) as ClipboardItem]).then(
        () => true,
        () => false,
      );
    } catch {
      early = null;
    }
  }
  let given: string | null | undefined;
  const done = (async () => {
    const value = await text.catch(() => null);
    given = value;
    if (value === null) return false;
    if (early && (await early)) return true;
    if (!clip || typeof clip.writeText !== 'function') return false;
    try {
      await clip.writeText(value);
      return true;
    } catch {
      return false;
    }
  })();
  return {
    give: (t) => {
      if (given !== undefined) return;
      if (t === null) reject();
      else resolve(t);
    },
    done,
  };
};

// "Text the link": the phone's messages app, never an address of ours.
export const smsDoor = {
  open: (url: string) => {
    window.location.href = url;
  },
};
export const smsUrl = (phone: string, body: string) => `sms:${phone}?&body=${encodeURIComponent(body)}`;
