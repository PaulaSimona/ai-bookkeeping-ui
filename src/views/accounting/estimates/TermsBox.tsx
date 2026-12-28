// CON-3U commit 4 — the company's three standing sentences (the taxes line,
// extra work, acceptance; client_terms.py): each with its default, 300
// characters (the server's max_length), and one button, "Use these words":
// the changed sentences in one PATCH (a sentence equal to its default is
// sent as '' so it follows the company, as the server stores defaults), then
// one POST confirm. Until they are confirmed no client page or PDF is shown.
// A lost answer: the words are read again; confirmed means done.
//
// Shown on the client's page while the words are not confirmed, and on the
// list page behind "Words on your estimates" (Settings is outside CON-3U's
// files; report §1).
import { useEffect, useId, useState, type FC } from 'react';
import { useOrgNow } from '@/hooks/useOrgNow';
import { confirmTerms, lostAnswer, patchTerms, readTerms, TERM_FIELDS, type Res, type TermField, type Terms } from '@/hooks/useEstimates';
import { Banner, button2Cls, buttonCls, fieldCls, useOneWrite } from '@/views/accounting/construction/parts';
import { longDay } from './format';
import * as T from './texts';

const LABELS: Record<TermField, string> = { taxes: T.T_TERM_TAXES, extra_work: T.T_TERM_EXTRA, acceptance: T.T_TERM_ACCEPTANCE };

// One read of the words for the business shown; null while it is out.
export const useTerms = (on: boolean) => {
  const orgRef = useOrgNow();
  const [state, setState] = useState<{ terms: Terms | null; error: string | null }>({ terms: null, error: null });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    void readTerms().then((res: Res) => {
      if (cancelled || res === null) return;
      if (res?.status === 200 && res.data && typeof res.data.confirmed === 'boolean') setState({ terms: res.data as Terms, error: null });
      else setState((s) => ({ terms: s.terms, error: typeof res?.data?.detail === 'string' && res?.status === 403 ? res.data.detail : T.T_TERMS_FAILED }));
    });
    return () => {
      cancelled = true;
    };
  }, [on, revision, orgRef]);
  return { ...state, set: (terms: Terms) => setState({ terms, error: null }), reload: () => setRevision((r) => r + 1) };
};

export const TermsBox: FC<{ terms: Terms; onConfirmed: (terms: Terms) => void; onCancel?: () => void }> = ({ terms, onConfirmed, onCancel }) => {
  const orgRef = useOrgNow();
  const [text, setText] = useState<Record<TermField, string>>({ taxes: terms.taxes, extra_work: terms.extra_work, acceptance: terms.acceptance });
  const [fields, setFields] = useState<Partial<Record<TermField, string>>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const titleId = useId();
  const leadId = useId();
  const max = terms.max_length || 300;

  const changes = (): Partial<Record<TermField, string>> => {
    const out: Partial<Record<TermField, string>> = {};
    for (const k of TERM_FIELDS) {
      const now = text[k].replace(/\s+/gu, ' ').trim();
      if (now === terms[k]) continue;
      out[k] = now === terms.defaults[k] ? '' : now;
    }
    return out;
  };
  const tooLong = TERM_FIELDS.some((k) => text[k].trim().length > max);

  const save = async () => {
    if (busy || tooLong) return;
    const org = orgRef.current;
    setFields({});
    setBanner(null);
    const sending = changes();
    const res = await run(async () => {
      if (Object.keys(sending).length) {
        const patched: Res = await patchTerms(sending);
        if (patched?.status !== 200) return { step: 'patch' as const, res: patched };
      }
      return { step: 'confirm' as const, res: (await confirmTerms()) as Res };
    });
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res.res === null) return;
    if (res.res?.status === 200 && res.res.data?.confirmed === true) {
      onConfirmed(res.res.data as Terms);
      return;
    }
    if (lostAnswer(res.res)) {
      // The words are read again: confirmed and as sent means done.
      const now: Res = await readTerms();
      if (orgRef.current !== org || now === null) return;
      const held = now?.status === 200 ? (now.data as Terms) : null;
      if (held?.confirmed && TERM_FIELDS.every((k) => !(k in sending) || held[k] === (sending[k] || held.defaults[k]))) {
        onConfirmed(held);
        return;
      }
      setBanner(T.T_WORDS_LOST);
      return;
    }
    const data = res.res?.data;
    if (data && typeof data === 'object') {
      const at: Partial<Record<TermField, string>> = {};
      for (const k of TERM_FIELDS) if (Array.isArray(data[k]) && typeof data[k][0] === 'string') at[k] = data[k][0];
      setFields(at);
      const general = typeof data.detail === 'string' ? data.detail : Array.isArray(data.non_field_errors) ? data.non_field_errors[0] : null;
      setBanner(general ?? (Object.keys(at).length ? null : T.T_WORDS_NOT_SAVED));
      return;
    }
    setBanner(T.T_WORDS_NOT_SAVED);
  };

  return (
    <form
      aria-labelledby={titleId}
      aria-describedby={leadId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="rounded-xl border border-amber-200 bg-white p-4 sm:p-6"
    >
      <h2 id={titleId} className="text-lg font-semibold text-gray-900">
        {T.T_WORDS_TITLE}
      </h2>
      <p id={leadId} className="mt-1 text-sm text-gray-700">
        {T.T_WORDS_LEAD}
      </p>
      {terms.confirmed && terms.confirmed_at && <p className="mt-1 text-xs text-gray-600">{T.wordsConfirmedOn(longDay(terms.confirmed_at))}</p>}
      <div className="mt-4 space-y-4">
        {TERM_FIELDS.map((k) => (
          <Sentence
            key={k}
            label={LABELS[k]}
            value={text[k]}
            fallback={terms.defaults[k]}
            max={max}
            error={fields[k]}
            onChange={(v) => setText((t) => ({ ...t, [k]: v }))}
          />
        ))}
      </div>
      <Banner text={banner} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className={buttonCls} aria-disabled={busy || tooLong}>
          {T.T_USE_WORDS}
        </button>
        {onCancel && (
          <button type="button" className={button2Cls} onClick={() => !busy && onCancel()}>
            {T.T_CANCEL}
          </button>
        )}
      </div>
    </form>
  );
};

const Sentence: FC<{ label: string; value: string; fallback: string; max: number; error?: string; onChange: (v: string) => void }> = ({
  label,
  value,
  fallback,
  max,
  error,
  onChange,
}) => {
  const id = useId();
  const hintId = useId();
  const errorId = useId();
  const left = max - value.trim().length;
  const isDefault = value.replace(/\s+/gu, ' ').trim() === fallback;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-800">
        {label}
      </label>
      <textarea
        id={id}
        rows={4}
        className={`mt-1 ${fieldCls} min-h-[7.5rem] py-2`}
        value={value}
        aria-invalid={!!error || left < 0}
        aria-describedby={[hintId, error ? errorId : ''].filter(Boolean).join(' ')}
        onChange={(e) => onChange(e.target.value)}
      />
      <div id={hintId} className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
        <span>{!value.trim() ? T.T_TERM_EMPTY : isDefault ? T.T_IS_DEFAULT : T.defaultIs(fallback)}</span>
        <span className={left < 0 ? 'font-medium text-red-700' : ''}>{T.charactersLeft(left)}</span>
      </div>
      {!isDefault && (
        <button type="button" className="mt-1 text-xs font-medium text-[var(--color-primary)] underline underline-offset-2" onClick={() => onChange(fallback)}>
          {T.T_USE_DEFAULT}
        </button>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};
