// CON-3EU (AM-567 B) — the estimate goes to the client by e-mail: the window
// "E-mail the estimate" (the invoice's own "Send" window, SendWindow.tsx), and
// the line that says what was sent, to whom and when. The server's half:
// items/CON/con3e_report.md, "FOR THE SCREENS".
//
// 202 means "on its way", not "sent": the result is in the estimate's `emails`
// a few seconds later, so the page reads the estimate again, quietly, after 4,
// 15 and 45 seconds, until an answer says sent or failed (CON-3EV, AM-570 1).
import { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOrgNow } from '@/hooks/useOrgNow';
import { emailEstimate, lostAnswer, type Estimate, type EstimateEmail, type Res, type VersionStatus } from '@/hooks/useEstimates';
import { SendDialog } from '@/views/accounting/invoices/SendWindow';
import { localDay } from '@/views/accounting/jobs/reportTexts';
import { clientPath } from './EstimatesListPage';
import { longDay } from './format';
import * as T from './texts';

export const QUIET_READ_MS = 4_000;
const QUIET_READS_MS = [QUIET_READ_MS, 15_000, 45_000];

// The line of one version: its newest e-mail. Of a replaced version only what
// was sent is said: "send it again" would ask for what the server refuses.
export const lineOf = (emails: EstimateEmail[] | undefined, no: number, status: VersionStatus | undefined): EstimateEmail | null =>
  emails?.find((m) => m.version_no === no && (status !== 'replaced' || m.status === 'sent')) ?? null;

// AM-568 5: an e-mail still queued ten minutes after it was made is lost to us
// (the server was restarted in that moment): it is not "on its way" any more.
// AM-570 1: that is only said when the page has asked the server after the ten
// minutes: `readAt` is when its last read (answered or failed) went out.
const LOST_AFTER_MS = 10 * 60_000;
const lostFrom = (email: EstimateEmail): number => new Date(email.created_at).getTime() + LOST_AFTER_MS;
const isLost = (email: EstimateEmail, readAt: number): boolean => email.status === 'queued' && readAt >= lostFrom(email);

const sameSend = (a: EstimateEmail, b: EstimateEmail) => a.version_no === b.version_no && a.to === b.to && a.created_at === b.created_at;

// The server's new row, first; a read that was faster may have brought it already.
export const withNew = (emails: EstimateEmail[] | undefined, email: EstimateEmail): EstimateEmail[] =>
  emails?.some((m) => sameSend(m, email)) ? emails : [email, ...(emails ?? [])];

// The quiet reads of a page that shows "on its way" (AM-570 1): 4, 15 and 45
// seconds after it began to, and once when the ten minutes are over. They stop
// when no e-mail is on its way any more, and when the page is left.
// `unanswered`: a press without an answer; the e-mail may still turn up.
// `read` says false when the page cannot read now: it is asked again.
export const useQuietReads = (emails: EstimateEmail[] | undefined, readAt: number, read: () => boolean, unanswered = '') => {
  const latest = useRef(read);
  latest.current = read;
  const waiting = (emails ?? []).filter((m) => m.status === 'queued' && !isLost(m, readAt));
  const newest = waiting[0] ? `${waiting[0].version_no} ${waiting[0].to} ${waiting[0].created_at}` : '';
  const key = newest || unanswered ? `${newest}|${unanswered}` : '';
  const end = Math.min(...waiting.map(lostFrom).filter(Number.isFinite));

  const readAfter = (delays: number[]) => {
    let retry: number | undefined;
    const ask = () => {
      window.clearTimeout(retry);
      if (!latest.current()) retry = window.setTimeout(ask, QUIET_READ_MS);
    };
    const timers = delays.map((ms) => window.setTimeout(ask, ms));
    return () => [...timers, retry].forEach((t) => window.clearTimeout(t));
  };
  // The timers belong to the key, not to a render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (key ? readAfter(QUIET_READS_MS) : undefined), [key]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (Number.isFinite(end) ? readAfter([Math.max(0, end - Date.now())]) : undefined), [end, readAt]);
};

export const EmailLine: FC<{ email: EstimateEmail; readAt: number; className?: string }> = ({ email, readAt, className = '' }) => {
  const lost = isLost(email, readAt);
  const color = email.status === 'failed' ? 'text-red-700' : lost ? 'text-amber-900' : 'text-gray-700';
  return (
    <span className={`block [overflow-wrap:anywhere] ${color} ${className}`}>
      {email.status === 'sent'
        ? T.sentTo(email.to, longDay(localDay(email.created_at)))
        : email.status === 'failed'
          ? T.notSentTo(email.to)
          : lost
            ? T.maybeNotSent(email.to)
            : T.estimateOnItsWay(email.to)}
    </span>
  );
};

// The server's words: of the field when it names one, else its sentence.
const refusalOf = (res: Res): string => {
  const problem = Array.isArray(res?.data?.problems) ? res.data.problems[0]?.detail : null;
  if (typeof problem === 'string') return problem;
  return typeof res?.data?.detail === 'string' ? res.data.detail : T.T_EMAIL_REFUSED;
};

// A press without an answer (AM-570 4): the version, the addresses it went to,
// the e-mails known before it, and when. The page keeps it, not the window: the
// next press may come from a window opened again.
export interface LostPress {
  no: number;
  to: string[];
  before: EstimateEmail[];
  at: number;
  tries: number;
}
// It was sent after all: an e-mail of this version, to this address, made after
// the press. "After" by what was known before it, and by the time: the phone's
// clock and the server's may be some minutes apart.
export const wasSent = (lost: LostPress, emails: EstimateEmail[]): boolean =>
  emails.some(
    (m) =>
      m.version_no === lost.no &&
      lost.to.includes(m.to.toLowerCase()) &&
      !lost.before.some((b) => sameSend(b, m)) &&
      new Date(m.created_at).getTime() >= lost.at - LOST_AFTER_MS,
  );

interface Props {
  estimateId: string;
  no: number;
  emails: EstimateEmail[];
  clientEmail: string;
  note: string | null;
  // The version in force, when this one was replaced.
  replacedBy: number | null;
  lost: LostPress | null;
  onLost: (lost: LostPress | null) => void;
  onClose: () => void;
  // The server took it: its new row.
  onTaken: (email: EstimateEmail) => void;
  onWordsAgain: () => void;
  // Reads the estimate again, quietly; null: no good answer.
  reread: () => Promise<Estimate | null>;
}

export const EmailWindow: FC<Props> = ({ estimateId, no, emails, clientEmail, note, replacedBy, lost, onLost, onClose, onTaken, onWordsAgain, reread }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ words: string; replaced?: boolean } | null>(null);
  // The address that was pressed: the field holds it while the request is out,
  // and under a refusal, whose words speak of it (AM-570 3).
  const [pressed, setPressed] = useState<string | null>(null);
  const inFlight = useRef(false);
  const orgRef = useOrgNow();
  // AM-570 2: the newest e-mail of this version failed and the client has no
  // address: the one that failed stands in the field, to be checked.
  const newest = emails.find((m) => m.version_no === no);

  // AM-570 3: the window is open at once; the estimate is read again behind it.
  // An e-mail the page had shown before is no open question any more.
  useEffect(() => {
    if (lost && wasSent(lost, emails)) onLost(null);
    void reread();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The answer to a press of this window was lost, and a read shows the e-mail: the window closes.
  const [lostHere, setLostHere] = useState(false);
  const done = lostHere && !busy && lost !== null && wasSent(lost, emails);
  useEffect(() => {
    if (done) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const send = async (to: string) => {
    if (inFlight.current) return;
    const org = orgRef.current;
    const earlier = lost?.no === no ? lost : null;
    const now: LostPress = earlier ?? { no, to: [], before: emails, at: Date.now(), tries: 0 };
    const noAnswer = (addresses: string[]) => {
      setError({ words: T.T_EMAIL_NO_ANSWER });
      setPressed(null);
      onLost({ ...now, to: addresses, tries: now.tries + 1 });
    };
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setPressed(to);
    // AM-570 4: the press before had no answer: look first, so nothing goes twice.
    const seen = earlier ? await reread() : null;
    if (!org || orgRef.current !== org) return;
    if (earlier && (!seen || wasSent(earlier, seen.emails ?? []))) {
      inFlight.current = false;
      setBusy(false);
      if (!seen) return noAnswer(earlier.to);
      onLost(null);
      onClose();
      return;
    }
    let res: Res;
    try {
      res = await emailEstimate(estimateId, no, to);
    } catch (e) {
      res = (e as { response?: Res })?.response;
    }
    inFlight.current = false;
    if (orgRef.current !== org) return;
    setBusy(false);
    if (res === null || lostAnswer(res)) {
      noAnswer([...now.to, to.toLowerCase()]);
      setLostHere(true);
      void reread();
      return;
    }
    if (res?.status !== undefined && res.status >= 200 && res.status < 300) {
      const row = res.data?.email;
      onLost(null);
      onTaken(row?.created_at ? row : { version_no: no, to, status: 'queued', created_at: '' });
      onClose();
      return;
    }
    const code = res?.data?.code;
    setError({ words: refusalOf(res), replaced: code === 'estimate_version_replaced' });
    if (code === 'client_terms_not_confirmed') onWordsAgain();
    // The page behind the window did not know: a newer version, or an e-mail from another window.
    if (code === 'estimate_version_replaced' || code === 'estimate_just_sent') void reread();
  };

  // AM-570 5: beside "V1 was replaced by V2. Send V2." the way to V2.
  const words: ReactNode =
    error?.replaced && replacedBy !== null ? (
      <>
        {error.words}{' '}
        <Link to={clientPath(estimateId, replacedBy)} onClick={onClose} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">
          {T.openVersion(replacedBy)}
        </Link>
      </>
    ) : (
      error?.words
    );

  return (
    <SendDialog
      title={T.T_EMAIL_TITLE}
      fieldId="estimate-send-to"
      note={note}
      busy={busy}
      error={words}
      clientEmail={clientEmail}
      invoiceEmail={newest?.status === 'failed' ? newest.to : undefined}
      pressed={pressed}
      owner
      onClose={() => {
        if (!busy) onClose();
      }}
      onConfirm={(to) => void send(to)}
    />
  );
};
