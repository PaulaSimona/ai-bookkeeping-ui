// CON-3EU (AM-567 B) — the estimate goes to the client by e-mail: the window
// "E-mail the estimate" (the invoice's own "Send" window, SendWindow.tsx), and
// the line that says what was sent, to whom and when. The server's half:
// items/CON/con3e_report.md, "FOR THE SCREENS".
//
// 202 means "on its way", not "sent": the result is in the estimate's `emails`
// a few seconds later, so the page reads the estimate again, quietly, once.
import { useEffect, useRef, useState, type FC } from 'react';
import { useOrgNow } from '@/hooks/useOrgNow';
import { emailEstimate, lostAnswer, type Estimate, type EstimateEmail, type Res, type VersionStatus } from '@/hooks/useEstimates';
import { SendDialog } from '@/views/accounting/invoices/SendWindow';
import { localDay } from '@/views/accounting/jobs/reportTexts';
import { longDay } from './format';
import * as T from './texts';

export const QUIET_READ_MS = 4_000;

// The line of one version: its newest e-mail. Of a replaced version only what
// was sent is said: "send it again" would ask for what the server refuses.
export const lineOf = (emails: EstimateEmail[] | undefined, no: number, status: VersionStatus | undefined): EstimateEmail | null =>
  emails?.find((m) => m.version_no === no && (status !== 'replaced' || m.status === 'sent')) ?? null;

// AM-568 5: an e-mail still queued ten minutes after it was made is lost to us
// (the server was restarted in that moment): it is not "on its way" any more.
const LOST_AFTER_MS = 10 * 60_000;
const msLeft = (email: EstimateEmail): number => new Date(email.created_at).getTime() + LOST_AFTER_MS - Date.now();
export const isLost = (email: EstimateEmail): boolean => email.status === 'queued' && msLeft(email) <= 0;

export const EmailLine: FC<{ email: EstimateEmail; className?: string }> = ({ email, className = '' }) => {
  // A page left open says it when the ten minutes are over, without a read.
  const [, again] = useState(0);
  useEffect(() => {
    if (email.status !== 'queued') return;
    const left = msLeft(email);
    if (!(left > 0)) return;
    const t = window.setTimeout(() => again((n) => n + 1), left);
    return () => window.clearTimeout(t);
  }, [email]);
  const lost = isLost(email);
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
const sameSend = (a: EstimateEmail, b: EstimateEmail) => a.version_no === b.version_no && a.to === b.to && a.created_at === b.created_at;

interface Props {
  estimateId: string;
  no: number;
  emails: EstimateEmail[];
  clientEmail: string;
  note: string | null;
  onClose: () => void;
  // The server took it: its new row.
  onTaken: (email: EstimateEmail) => void;
  onWordsAgain: () => void;
  // Reads the estimate again, quietly; null: no good answer.
  reread: () => Promise<Estimate | null>;
  // One more read a few seconds after the press.
  rereadLater: () => void;
}

export const EmailWindow: FC<Props> = ({ estimateId, no, emails, clientEmail, note, onClose, onTaken, onWordsAgain, reread, rereadLater }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  // AM-568 3: the newest e-mail of this version failed: its address stands in
  // the field, to be checked.
  const newest = emails.find((m) => m.version_no === no);
  const orgRef = useOrgNow();
  // A press without an answer: the address, and what was known before it.
  const [lost, setLost] = useState<{ to: string; before: EstimateEmail[] } | null>(null);

  // It was sent after all: the estimate shows an e-mail of this version to this
  // address that was not there before the press. The window closes.
  const done =
    lost !== null &&
    emails.some((m) => m.version_no === no && m.to.toLowerCase() === lost.to.toLowerCase() && !lost.before.some((b) => sameSend(b, m)));
  useEffect(() => {
    if (done) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const send = async (to: string) => {
    if (inFlight.current) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setLost(null);
    let res: Res;
    try {
      res = await emailEstimate(estimateId, no, to);
    } catch (e) {
      res = (e as { response?: Res })?.response;
    }
    inFlight.current = false;
    if (!org || orgRef.current !== org) return;
    setBusy(false);
    if (res === null || lostAnswer(res)) {
      setError(T.T_EMAIL_NO_ANSWER);
      setLost({ to, before: emails });
      void reread();
      rereadLater();
      return;
    }
    if (res?.status !== undefined && res.status >= 200 && res.status < 300) {
      const row = res.data?.email;
      onTaken(row?.created_at ? row : { version_no: no, to, status: 'queued', created_at: '' });
      rereadLater();
      onClose();
      return;
    }
    setError(refusalOf(res));
    const code = res?.data?.code;
    if (code === 'client_terms_not_confirmed') onWordsAgain();
    // The page behind the window did not know: a newer version, or an e-mail from another window.
    if (code === 'estimate_version_replaced' || code === 'estimate_just_sent') void reread();
  };

  return (
    <SendDialog
      title={T.T_EMAIL_TITLE}
      fieldId="estimate-send-to"
      note={note}
      busy={busy}
      error={error}
      clientEmail={clientEmail}
      startWith={newest?.status === 'failed' ? newest.to : undefined}
      owner
      onClose={() => {
        if (!busy) onClose();
      }}
      onConfirm={(to) => void send(to)}
    />
  );
};
