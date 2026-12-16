// S98 G15 B5-UI (AM-210 OD-B5-17, AM-240): Settings → Security → Delete account.
// The 7-day account deletion of the backend's B5b routes:
//   GET    /api/accounting/account-deletion/           {"deletion": null | {status, scheduled_for, ...}}
//   GET    /api/accounting/account-deletion/preview/   what a request would delete and leave
//   POST   /api/accounting/account-deletion/           {password, confirm}
//   DELETE /api/accounting/account-deletion/           cancel while pending
// Every on-screen sentence is from items/G15/G15_B5UI_TEXTS_APPROVED_2026-12-16.md;
// every error sentence is the server's own `detail`, shown as it comes. Dates are
// the UTC calendar date ("12 March 2027"), as the mails write them, whatever the
// browser's zone. The password lives in this component's state only and is
// cleared on close, on success and on a refusal.
// AM-244 (the review's follow-ups): a status that could not be read shows no
// button; the POST and cancel answers are followed by the status they carry;
// focus returns to the section's button; the messages are announced.
import { type FC, type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '@/utils/api';
import { Field, Input, Section, Spinner, ToastBanner, useToast } from './ui';

const URL_STATUS = '/api/accounting/account-deletion/';
const URL_PREVIEW = '/api/accounting/account-deletion/preview/';
const CONFIRM_WORD = 'DELETE';

type Deletion = {
  status: string;
  requested_at: string;
  scheduled_for: string;
  plan_end_pending: boolean;
};

type PreviewSubscription = {
  status: string;
  current_period_end: string | null;
  ends_before_the_deletion: boolean;
};

type PreviewBusiness = {
  name: string;
  documents: number;
  posted_entries: number;
  bank_connections: number;
  other_members: { count: number; roles: Record<string, number> };
  subscriptions: PreviewSubscription[];
};

type Preview = {
  businesses_deleted: PreviewBusiness[];
  businesses_left: { name: string }[];
  receipt_automation_subscription: boolean;
  completes_at: string;
  export_path: string;
  notice: string;
};

// The UTC calendar date, as account_deletion.py _date writes it in the mails.
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const utcDate = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// The server's own sentence, or nothing: the UI writes no error text of its own.
const detailOf = (res: unknown): string | null => {
  const detail = (res as { data?: { detail?: unknown } } | undefined)?.data?.detail;
  return typeof detail === 'string' && detail !== '' ? detail : null;
};
const statusOf = (res: unknown): number | undefined =>
  (res as { status?: number } | undefined)?.status;

// The one sentence of an open deletion that is no longer pending (the server's
// deletion_started sentence, approved in section 4).
const STARTED = 'The deletion has started and can no longer be cancelled.';

const RED_BUTTON =
  'inline-flex h-[42px] items-center gap-2 rounded-lg bg-red-600 px-5 text-sm font-semibold text-white ' +
  'transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50';
const PLAIN_BUTTON =
  'inline-flex h-[42px] items-center rounded-lg border border-gray-200 px-5 text-sm font-semibold ' +
  'text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60';

// AM-242: a count of exactly 1 takes the singular; every other count (0 too)
// takes the plural, as approved.
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const BusinessLines: FC<{ business: PreviewBusiness }> = ({ business }) => {
  const others = business.other_members?.count ?? 0;
  const accountants = business.other_members?.roles?.accountant ?? 0;
  return (
    <li>
      <p>
        {`${business.name}: ${counted(business.documents, 'document', 'documents')}, ${counted(business.posted_entries, 'posted entry', 'posted entries')}, ${counted(business.bank_connections, 'bank connection', 'bank connections')}`}
      </p>
      {others > 0 && (
        <p className="pl-4">
          {others === 1 ? '1 other person loses access' : `${others} other people lose access`}
          {accountants > 0 && ` (${counted(accountants, 'accountant', 'accountants')})`}
        </p>
      )}
      {business.subscriptions.map((sub, i) => (
        <p key={i} className="pl-4">
          {sub.ends_before_the_deletion && sub.current_period_end
            ? `Bookkeeping Service plan: ends on ${utcDate(sub.current_period_end)} and will not renew.`
            : 'Bookkeeping Service plan: will not renew. It ends when the account is deleted, with no refund for the unused part.'}
        </p>
      ))}
    </li>
  );
};

export const DeleteAccountSection: FC = () => {
  const { toast, showSuccess } = useToast();
  const titleId = useId();
  const windowRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const [loaded, setLoaded] = useState(false);
  // F-1: the status GET gave no 200 (no response, 5xx, 429): whether a deletion
  // is open is unknown, so neither button is offered.
  const [unknown, setUnknown] = useState(false);
  // F-6: the button that takes focus once the panel has closed.
  const [focusNext, setFocusNext] = useState<'opener' | 'cancel' | null>(null);
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.get(URL_STATUS);
        if (!alive) return;
        if (statusOf(res) === 200) {
          setDeletion((res as { data: { deletion: Deletion | null } }).data.deletion ?? null);
        } else {
          setUnknown(true);
          setSectionError(detailOf(res));
        }
      } catch {
        // A rejected call (an expired session): unknown, nothing invented.
        if (alive) setUnknown(true);
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (preview) windowRef.current?.querySelector<HTMLInputElement>('input[type="password"]')?.focus();
  }, [preview]);

  useEffect(() => {
    if (!focusNext) return;
    (focusNext === 'opener' ? openerRef : cancelRef).current?.focus();
    setFocusNext(null);
  }, [focusNext, preview, deletion]);

  const closeWindow = () => {
    setPreview(null);
    setPassword('');
    setConfirm('');
    setFormError(null);
  };

  // "Keep my account" and Escape (F-13): close, clear, focus back (F-6).
  const keepAccount = () => {
    closeWindow();
    setFocusNext('opener');
  };

  const onWindowKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && !busy) {
      e.preventDefault();
      keepAccount();
    }
  };

  const openWindow = async () => {
    setBusy(true);
    setSectionError(null);
    try {
      const res = await api.get(URL_PREVIEW);
      const code = statusOf(res);
      if (code === 200) {
        setPreview((res as { data: Preview }).data);
      } else if (
        code === 409 &&
        (res as { data?: { code?: unknown } } | undefined)?.data?.code === 'account_deletion_refused'
      ) {
        // F-10: only this refusal sends the person to support and removes the button.
        setRefusal(detailOf(res));
      } else {
        setSectionError(detailOf(res));
      }
    } catch {
      // Nothing invented: the button stays.
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = password !== '' && confirm === CONFIRM_WORD && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await api.post(URL_STATUS, { password, confirm });
      const code = statusOf(res);
      const opened = (res as { data?: { deletion?: Deletion | null } } | undefined)?.data?.deletion;
      if ((code === 201 || code === 200) && opened) {
        closeWindow();
        // F-5: the answer's own status decides what follows.
        if (opened.status === 'cancelled') {
          setDeletion(null);
          setFocusNext('opener');
        } else {
          setDeletion(opened);
          if (opened.status === 'pending') setFocusNext('cancel');
        }
        // F-3: the mail goes only with a new request (201) that is pending.
        if (code === 201 && opened.status === 'pending') {
          showSuccess(
            `Your account will be deleted on or shortly after ${utcDate(opened.scheduled_for)}. We sent you an e-mail with the details.`,
          );
        }
      } else {
        setPassword('');
        setFormError(detailOf(res));
      }
    } catch {
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  const cancelDeletion = async () => {
    setBusy(true);
    setSectionError(null);
    try {
      const res = await api.delete(URL_STATUS);
      if (statusOf(res) === 200) {
        setDeletion(null);
        setRefusal(null);
        showSuccess('The deletion is cancelled. Your account and your books stay as they are.');
        setFocusNext('opener');
      } else {
        const code = statusOf(res);
        setSectionError(detailOf(res));
        // F-4: 404, no deletion to cancel → section 1; 409, it has started →
        // the started state (a UI marker: any status but pending).
        if (code === 404) setDeletion(null);
        else if (code === 409) setDeletion((d) => (d ? { ...d, status: 'deletion_started' } : d));
      }
    } catch {
      // Nothing invented.
    } finally {
      setBusy(false);
    }
  };

  const errorLine = (text: string | null) =>
    text ? (
      <p role="alert" className="text-sm font-medium text-red-600">
        {text}
      </p>
    ) : null;

  let body;
  if (!loaded) {
    body = <Spinner />;
  } else if (unknown) {
    body = errorLine(sectionError);
  } else if (deletion && deletion.status === 'pending') {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-gray-700">
          {`Your account will be deleted on or shortly after ${utcDate(deletion.scheduled_for)}. Until then you can sign in and download your reports and documents.`}
        </p>
        {errorLine(sectionError)}
        <button ref={cancelRef} type="button" className={PLAIN_BUTTON} onClick={cancelDeletion} disabled={busy}>
          Cancel deletion
        </button>
      </div>
    );
  } else if (deletion) {
    // The server's 409 sentence is this sentence: shown once, as the alert.
    body = (
      <div className="space-y-4">
        {sectionError !== STARTED && <p className="text-sm text-gray-700">{STARTED}</p>}
        {errorLine(sectionError)}
      </div>
    );
  } else {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-gray-700">
          Delete your account and the books of every business you own alone. You have 7 days to change your mind.
        </p>
        {errorLine(sectionError)}
        {refusal ? (
          <p role="alert" className="text-sm font-medium text-red-600">
            <Link to="/support" className="underline">
              {refusal}
            </Link>
          </p>
        ) : (
          !preview && (
            <button ref={openerRef} type="button" className={RED_BUTTON} onClick={openWindow} disabled={busy}>
              Delete my account…
            </button>
          )
        )}
        {preview && (
          <div
            ref={windowRef}
            role="dialog"
            onKeyDown={onWindowKeyDown}
            aria-labelledby={titleId}
            className="space-y-4 rounded-xl border border-red-200 bg-red-50/40 p-5 text-sm text-gray-800"
          >
            <h3 id={titleId} className="text-base font-semibold text-gray-900">
              Delete your account?
            </h3>
            <p>
              {`Your account will be deleted on or shortly after ${utcDate(preview.completes_at)}. Until then you can sign in, download your reports and documents, and cancel the deletion in Settings.`}
            </p>
            {preview.businesses_deleted.length > 0 && (
              <div>
                <p className="font-semibold">Deleted, with all their books:</p>
                <ul className="mt-1 space-y-2">
                  {preview.businesses_deleted.map((b, i) => (
                    <BusinessLines key={i} business={b} />
                  ))}
                </ul>
              </div>
            )}
            {preview.businesses_left.length > 0 && (
              <div>
                <p className="font-semibold">You only leave these businesses (they are not deleted):</p>
                <ul className="mt-1 space-y-1">
                  {preview.businesses_left.map((b, i) => (
                    <li key={i}>{b.name}</li>
                  ))}
                </ul>
              </div>
            )}
            {preview.receipt_automation_subscription && (
              <p>Receipt Automation plan: will not renew. It ends when the account is deleted, with no refund for the unused part.</p>
            )}
            <p>
              <span>{preview.notice}</span>{' '}
              <Link to={preview.export_path} className="font-semibold text-[var(--color-primary)] hover:underline">
                Go to your reports
              </Link>
            </p>
            <form onSubmit={submit} className="max-w-sm space-y-4">
              <Field label="Password">
                <Input
                  type="password"
                  aria-label="Password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field label="Type DELETE to confirm">
                <Input
                  type="text"
                  aria-label="Type DELETE to confirm"
                  autoComplete="off"
                  spellCheck={false}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </Field>
              {errorLine(formError)}
              <div className="flex gap-2 pt-1">
                <button type="button" className={PLAIN_BUTTON} onClick={keepAccount} disabled={busy}>
                  Keep my account
                </button>
                <button type="submit" className={RED_BUTTON} disabled={!canSubmit}>
                  {busy && <Spinner light />}
                  Delete my account
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Section title="Delete account">{body}</Section>
      <ToastBanner toast={toast} />
      {/* F-7: the toast's text, announced (ToastBanner has no live region). */}
      <div role="status" className="sr-only">
        {toast?.message ?? ''}
      </div>
    </>
  );
};
