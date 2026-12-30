// Shared parts of the construction setup screens (CON-1 screens). Client
// lane, owner only. Built on the house parts of components/t2 and
// views/accounting/projects/shared; nothing here is used by Tier 1.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Card } from '@/components/t2/Card';
import { readRefusal, type Refusal } from '@/utils/projectRefusal';
import {
  ErrorBanner,
  inputCls,
  labelCls,
  primaryButtonCls,
  secondaryButtonCls,
} from '@/views/accounting/projects/shared';
import { formatMoney } from '@/views/accounting/projects/money';

// At 375 px every button and field is at least 44 px high.
// CON-3U (AM-498 G): a button that is off (aria-disabled: nothing changed,
// something missing, a request out) LOOKS off: pale, no hover, the
// not-allowed pointer. It stays focusable and keeps its name (R-14).
export const offCls =
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:shadow-none';
export const buttonCls = `${primaryButtonCls} min-h-11 ${offCls} aria-disabled:hover:bg-[var(--color-primary)]`;
export const button2Cls = `${secondaryButtonCls} min-h-11 px-4 text-sm ${offCls} aria-disabled:hover:bg-white`;
export const fieldCls = `${inputCls} min-h-11 w-full`;
export const linkCls = 'font-medium text-[var(--color-primary)] underline underline-offset-2';
export { labelCls };

// Money: the server's two-decimal string, grouped, never a number.
export const money = (value: string | null | undefined): string => formatMoney(value);

// ── What a refusal is shown as ───────────────────────────────────────────────
// The server's own words. A field error goes under the field the form has; a
// refusal that names no field (and DRF's non_field_errors) is one banner.
// The refusals of a unique name or code (setup_service's constraint
// refusals) name no field, but they are about the one typed: they go under
// it when the form has it.
export const CODE_FIELDS: Record<string, string> = {
  crew_name_taken: 'name',
  machine_name_taken: 'name',
  name_is_alias: 'name',
  alias_is_name: 'alias',
  alias_taken: 'alias',
  work_type_name_taken: 'name',
  work_type_code_taken: 'code',
  area_code_taken: 'code',
};

export const readSetupRefusal = (
  res: { status?: number; data?: unknown } | null | undefined,
  fallback: string,
  fields: string[] = [],
): Refusal => {
  const data = res?.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    let body = { ...(data as Record<string, unknown>) };
    const field = typeof body.code === 'string' ? CODE_FIELDS[body.code] : undefined;
    if (field && fields.includes(field) && typeof body.detail === 'string') {
      body = { code: body.code, [field]: [body.detail] };
    }
    const general = body.non_field_errors;
    if (Array.isArray(general) && typeof general[0] === 'string') {
      delete body.non_field_errors;
      body.detail = [typeof body.detail === 'string' ? body.detail : '', general[0]].filter(Boolean).join(' ');
    }
    return readRefusal({ status: res?.status, data: body }, fallback, fields);
  }
  return readRefusal(res, fallback, fields);
};

// ── One write at a time: two presses make one call ───────────────────────────
// The guard is a ref, so a second press in the same moment is refused before
// any render. Returns the response (the api interceptor resolves refusals),
// or null when the request rejected without one, or when a write was already
// on its way.
// CON-7U (AM-550 C 5): a row of the job's page keeps itself open while a
// write of its own is under way. Everywhere else nobody watches.
export const WriteWatch = createContext<(delta: 1 | -1) => void>(() => {});

export const useOneWrite = () => {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const watch = useContext(WriteWatch);
  const run = useCallback(async <T,>(call: () => Promise<T>): Promise<T | null | 'busy'> => {
    if (inFlight.current) return 'busy';
    inFlight.current = true;
    setBusy(true);
    watch(1);
    try {
      return await call();
    } catch (err) {
      return ((err as { response?: T } | null)?.response ?? null) as T | null;
    } finally {
      inFlight.current = false;
      setBusy(false);
      watch(-1);
    }
  }, [watch]);
  return { busy, run };
};

// ── The first field in error gets the focus (R-9, AM-482 B 3) ────────────────
// After a refusal, the first field marked aria-invalid in the form takes the
// focus, so on a phone the words under it come into view. `fields` is the
// form's field errors; a new object each time a refusal is shown.
export const useFocusFirstError = (fields: Record<string, string | undefined>) => {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!Object.values(fields).some(Boolean)) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [fields]);
  return formRef;
};

// ── Accessible names without a name in an attribute (R-4, AM-482 B 4) ────────
// No aria-label on these screens carries a person's, a machine's or a crew's
// name (Sentry keeps aria-label in its click breadcrumbs). A control is named
// by aria-labelledby: its own words and the id of the visible name. Words a
// control does not show stand in a hidden span (referenced, so still read).
export const Hidden: FC<{ id: string; children: string }> = ({ id, children }) => (
  <span id={id} hidden>
    {children}
  </span>
);

// D-4, D-6: a list that could not be read offers to read it again; the
// button's name starts with its visible words and says what is read.
export const TryAgainList: FC<{ words: string; onRetry: () => void }> = ({ words, onRetry }) => {
  const id = useId();
  const wordsId = useId();
  return (
    <>
      <Hidden id={wordsId}>{words}</Hidden>
      <button id={id} type="button" className={`${button2Cls} mt-2`} aria-labelledby={`${id} ${wordsId}`} onClick={onRetry}>
        Try again
      </button>
    </>
  );
};

// ── Days as the browser's date, as YYYY-MM-DD strings ────────────────────────
// The day after or before a YYYY-MM-DD day, across a month's and a year's end.
export const addDays = (iso: string, days: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

// ── Layout ───────────────────────────────────────────────────────────────────
// A link of the progress card: it scrolls to the part and puts the focus on
// its heading, and never touches the address (AM-491 F-7).
export const goToPart = (id: string) => {
  const heading = document.getElementById(`${id}-title`);
  if (!heading) return;
  heading.scrollIntoView?.({ block: 'start' });
  heading.focus({ preventScroll: true });
};

export const SetupSection: FC<{ id: string; title: string; intro?: ReactNode; children: ReactNode }> = ({
  id,
  title,
  intro,
  children,
}) => (
  <section id={id} aria-labelledby={`${id}-title`} className="mt-8 scroll-mt-4">
    <Card padding>
      <h2 id={`${id}-title`} tabIndex={-1} className="text-lg font-semibold text-gray-900">
        {title}
      </h2>
      {intro && <div className="mt-1 text-sm text-gray-600">{intro}</div>}
      <div className="mt-4">{children}</div>
    </Card>
  </section>
);

export const Banner: FC<{ text: string | null; className?: string }> = ({ text, className = 'mt-3' }) =>
  text ? <ErrorBanner className={className}>{text}</ErrorBanner> : null;

// A labelled field with its own error under it.
export const Field: FC<{
  label: string;
  error?: string;
  hint?: ReactNode;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}> = ({ label, error, hint, children }) => {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={fieldId} className={labelCls}>
        {label}
      </label>
      <div className="mt-1">
        {children({ id: fieldId, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-gray-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
};

// ── A dialog that asks first ─────────────────────────────────────────────────
// Focus goes to the safe choice when it opens and back to the button that
// opened it when it closes (the caller keeps that button's ref). Escape is
// "Cancel". R-14: Tab and Shift+Tab stay inside the dialog, and its buttons
// are never `disabled` while it sends (aria-disabled), so the focus stays.
export const ConfirmDialog: FC<{
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
  returnFocusTo: React.RefObject<HTMLElement>;
}> = ({ title, children, confirmLabel, busy, error, onConfirm, onClose, returnFocusTo }) => {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const back = returnFocusTo.current;
    return () => {
      back?.focus();
    };
  }, [returnFocusTo]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose();
          if (e.key === 'Tab') {
            const stops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button, [href], input, select, textarea'));
            if (stops.length === 0) return;
            const first = stops[0];
            const last = stops[stops.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <h2 id={titleId} className="text-base font-semibold text-gray-900">
          {title}
        </h2>
        <div className="mt-2 space-y-2 text-sm text-gray-700">{children}</div>
        <Banner text={error} />
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && onClose()}>
            Cancel
          </button>
          <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => !busy && onConfirm()}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Hours and multipliers as strings (the overtime example) ──────────────────
// Read as hundredths, so no float ever touches them.
const DECIMAL = /^\s*(\d{1,4})(?:\.(\d{1,2}))?\s*$/;
export const toHundredths = (value: string): number | null => {
  const match = DECIMAL.exec(value);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
};
// 800 → "8", 750 → "7.5", 1225 → "12.25"
export const fromHundredths = (value: number): string => {
  const whole = Math.floor(value / 100);
  const cents = value % 100;
  if (cents === 0) return String(whole);
  return `${whole}.${String(cents).padStart(2, '0').replace(/0$/, '')}`;
};
