// CON-3U — "New estimate": one box as in CON-1c (Project name, Client, Contact,
// Project address, Estimator) and one button, "Create and download the
// template". The estimate is made first, then its file comes; if only the
// file fails, the estimate stands and its row says "Download the template".
//
// A lost answer (no answer, or a 5xx without a code): the box reads the list
// and asks which estimate it is; it never makes a second number by itself.
// Two presses in one moment make one call (useOneWrite).
import { useId, useRef, useState, type FC, type FormEvent } from 'react';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import { PERSONS_URL, useConstructionList, type Person } from '@/hooks/useConstructionSetup';
import {
  CLIENTS_URL,
  createEstimate,
  listEstimates,
  lostAnswer,
  patchEstimate,
  readEstimate,
  type Counterparty,
  type Estimate,
  type EstimateHeader,
  type EstimateRow,
  type Res,
} from '@/hooks/useEstimates';
import { Banner, Field, button2Cls, buttonCls, fieldCls, useFocusFirstError, useOneWrite } from '@/views/accounting/construction/parts';
import * as T from './texts';

const TYPED = '__typed__';
const FIELDS = ['job_name', 'client_id', 'client_name', 'client_contact', 'site_address', 'estimator_id'];
const nameKey = (t: string) => t.replace(/\s+/gu, ' ').trim().toLowerCase();

// The server's words for a refused body: each problem at its field, the rest
// in one banner (construction/estimate_views._problems: {code, detail, problems}).
export const problemsOf = (res: Res, fallback: string): { banner: string | null; fields: Record<string, string> } => {
  const data = res?.data;
  const fields: Record<string, string> = {};
  if (data && typeof data === 'object' && Array.isArray(data.problems)) {
    const rest: string[] = [];
    for (const p of data.problems as { field?: string; detail?: string }[]) {
      if (typeof p?.detail !== 'string') continue;
      if (p.field && FIELDS.includes(p.field) && !fields[p.field]) fields[p.field] = p.detail;
      else rest.push(p.detail);
    }
    const banner = [typeof data.detail === 'string' ? data.detail : null, ...rest].filter(Boolean).join(' ');
    return { banner: banner || null, fields };
  }
  if (data && typeof data === 'object' && typeof data.detail === 'string') return { banner: data.detail, fields };
  return { banner: fallback, fields };
};

// ── The fields of the header, shared by "New estimate" and "Change the details" ─
type HeaderValues = ReturnType<typeof useHeaderValues>;
const useHeaderValues = (from: Estimate | null) => {
  const [job, setJob] = useState(from?.job_name ?? '');
  // AM-585: a typed name is the client the page shows, also when a link is there.
  const [client, setClient] = useState(from ? (from.client_name ? TYPED : (from.client_id ?? '')) : '');
  const [clientName, setClientName] = useState(from?.client_name ?? '');
  const [contact, setContact] = useState(from?.client_contact ?? '');
  const [site, setSite] = useState(from?.site_address ?? '');
  const [estimator, setEstimator] = useState(from?.estimator_id ?? '');
  return { job, setJob, client, setClient, clientName, setClientName, contact, setContact, site, setSite, estimator, setEstimator };
};

const useHeaderLists = () => {
  const clients = useConstructionList<Counterparty>(CLIENTS_URL);
  const people = useConstructionList<Person>(PERSONS_URL);
  const estimators = people.items.filter((p) => p.active && p.office_roles.includes('estimator'));
  return { clients, people, estimators };
};

const HeaderFields: FC<{
  v: HeaderValues;
  fields: Record<string, string>;
  busy: boolean;
  clients: { items: Counterparty[]; isLoading: boolean };
  estimators: Person[];
  peopleLoading: boolean;
  keepId?: string | null;
  keepName?: string;
}> = ({ v, fields, busy, clients, estimators, peopleLoading, keepId = null, keepName = '' }) => {
  const { job, setJob, client, setClient, clientName, setClientName, contact, setContact, site, setSite, estimator, setEstimator } = v;
  const people = { isLoading: peopleLoading };
  // An estimator no longer in the list (archived, or the role taken away)
  // stays shown as the estimate's own, so nothing changes without a choice.
  const shownEstimators = keepId && !estimators.some((x) => x.id === keepId) ? [...estimators, { id: keepId, full_name: keepName } as Person] : estimators;
  return (
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={T.T_JOB} error={fields.job_name}>
          {(p) => <input {...p} className={fieldCls} value={job} maxLength={200} onChange={(e) => setJob(e.target.value)} readOnly={busy} />}
        </Field>
        <Field label={T.T_CLIENT} error={fields.client_id}>
          {(p) => (
            <select {...p} className={fieldCls} value={client} onChange={(e) => setClient(e.target.value)} disabled={clients.isLoading}>
              <option value="">{T.T_CLIENT_NONE}</option>
              {clients.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={TYPED}>{T.T_CLIENT_TYPED}</option>
            </select>
          )}
        </Field>
        {client === TYPED && (
          <Field label={T.T_CLIENT_NAME} error={fields.client_name}>
            {(p) => <input {...p} className={fieldCls} value={clientName} maxLength={200} onChange={(e) => setClientName(e.target.value)} readOnly={busy} />}
          </Field>
        )}
        <Field label={T.T_CONTACT} error={fields.client_contact}>
          {(p) => <input {...p} className={fieldCls} value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} readOnly={busy} />}
        </Field>
        <Field label={T.T_SITE} error={fields.site_address}>
          {(p) => <input {...p} className={fieldCls} value={site} maxLength={500} onChange={(e) => setSite(e.target.value)} readOnly={busy} />}
        </Field>
        <Field label={T.T_ESTIMATOR} error={fields.estimator_id} hint={T.T_ESTIMATOR_HINT}>
          {(p) => (
            <select {...p} className={fieldCls} value={estimator} onChange={(e) => setEstimator(e.target.value)} disabled={people.isLoading}>
              <option value="">{T.T_ESTIMATOR_NONE}</option>
              {shownEstimators.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.full_name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
  );
};

export const NewEstimateBox: FC<{
  onMade: (estimate: Pick<Estimate, 'id' | 'number'>) => void;
  onCancel: () => void;
}> = ({ onMade, onCancel }) => {
  const { activeOrgId } = useOrgContext();
  const { clients, people, estimators } = useHeaderLists();
  const v = useHeaderValues(null);
  const { job, client, clientName, contact, site, estimator } = v;
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<EstimateRow[] | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const sentJob = useRef<string | null>(null);
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const titleId = useId();
  const askId = useId();

  const body = (): EstimateHeader => {
    const out: EstimateHeader = { job_name: job.trim() };
    if (client === TYPED) out.client_name = clientName.trim();
    else if (client) out.client_id = client;
    if (contact.trim()) out.client_contact = contact.trim();
    if (site.trim()) out.site_address = site.trim();
    if (estimator) out.estimator_id = estimator;
    return out;
  };

  // After a lost answer: the newest estimates are read and those of the name
  // sent are offered; nothing is made again without a press.
  const check = async () => {
    const org = orgRef.current;
    setCheckFailed(false);
    const res: Res = await listEstimates(1, null);
    if (orgRef.current !== org || res === null) return;
    if (res?.status !== 200 || !Array.isArray(res.data?.results)) {
      setCheckFailed(true);
      return;
    }
    const sent = nameKey(sentJob.current ?? job);
    const same = (res.data.results as EstimateRow[]).filter((r) => nameKey(r.job_name) === sent);
    if (same.length === 0) {
      sentJob.current = null;
      setBanner(T.T_NOT_SAVED);
      return;
    }
    setCandidates(same);
  };

  // again: "No, make it now" after the question (the question is closed first).
  const make = async (again = false) => {
    if (busy || (candidates && !again)) return;
    if (!job.trim()) {
      setFields({ job_name: T.T_JOB_NEEDED });
      return;
    }
    const org = orgRef.current;
    setFields({});
    setBanner(null);
    setCheckFailed(false);
    const sending = body();
    sentJob.current = sending.job_name;
    const res = await run(() => createEstimate(sending));
    if (res === 'busy' || orgRef.current !== org) return;
    if (res === null) return;
    if (res?.status === 201 && res.data?.id) {
      sentJob.current = null;
      onMade({ id: res.data.id, number: res.data.number });
      return;
    }
    if (lostAnswer(res)) {
      await check();
      return;
    }
    const refused = problemsOf(res, T.T_CREATE_FAILED);
    setFields(refused.fields);
    setBanner(refused.banner);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void make();
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-labelledby={titleId} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 id={titleId} className="text-lg font-semibold text-gray-900">
        {T.T_BOX_TITLE}
      </h2>
      <Banner text={clients.error || people.error ? T.T_LISTS_FAILED : null} />
      <HeaderFields v={v} fields={fields} busy={busy} clients={clients} estimators={estimators} peopleLoading={people.isLoading} />
      <Banner text={banner} />
      {checkFailed && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Banner text={T.T_CHECK_FAILED} className="" />
          <button type="button" className={button2Cls} onClick={() => void check()}>
            {T.T_CHECK_AGAIN}
          </button>
        </div>
      )}
      {candidates && (
        <div role="group" aria-labelledby={askId} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p id={askId} className="text-sm font-medium text-amber-900">
            {T.T_LOST_ASK}
          </p>
          <ul className="mt-2 space-y-2">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm text-gray-700">
                <span>
                  <span className="font-medium text-gray-900">{c.number}</span> {c.job_name}
                  {c.client_name ? ` · ${c.client_name}` : ''}
                </span>
                <button
                  type="button"
                  className={button2Cls}
                  onClick={() => {
                    setCandidates(null);
                    sentJob.current = null;
                    onMade({ id: c.id, number: c.number });
                  }}
                >
                  {T.T_YES_THIS}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`${button2Cls} mt-2`}
            onClick={() => {
              setCandidates(null);
              void make(true);
            }}
          >
            {T.T_NO_MAKE}
          </button>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {/* R-14: never `disabled` while sending, so the focus stays. */}
        <button type="submit" className={buttonCls} aria-disabled={busy || !job.trim() || candidates !== null}>
          {T.T_CREATE}
        </button>
        <button type="button" className={button2Cls} onClick={() => !busy && onCancel()}>
          {T.T_CANCEL}
        </button>
      </div>
    </form>
  );
};

// ── "Change the details" (commit 2): the same fields, one PATCH ──────────────
// Only what changed is sent. The note says what a change reaches: the next
// version, never a client page already made (AM-471 3).
export const DetailsBox: FC<{
  estimate: Estimate;
  onSaved: (estimate: Estimate, notes: { detail?: string }[]) => void;
  onCancel: () => void;
}> = ({ estimate, onSaved, onCancel }) => {
  const { activeOrgId } = useOrgContext();
  const { clients, people, estimators } = useHeaderLists();
  const v = useHeaderValues(estimate);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const titleId = useId();
  const noteId = useId();

  const changes = (): Partial<EstimateHeader> => {
    const out: Partial<EstimateHeader> = {};
    if (v.job.trim() !== estimate.job_name) out.job_name = v.job.trim();
    if (v.client === TYPED) {
      // The name changed: an old link goes with it. The name as it was: nothing is sent.
      if (v.clientName.trim() !== estimate.client_name) {
        if (estimate.client_id) out.client_id = null;
        out.client_name = v.clientName.trim();
      }
    } else if (v.client) {
      if (v.client !== estimate.client_id || estimate.client_name) {
        out.client_id = v.client;
        if (estimate.client_name) out.client_name = '';
      }
    } else if (estimate.client_id || estimate.client_name) {
      if (estimate.client_id) out.client_id = null;
      if (estimate.client_name) out.client_name = '';
    }
    if (v.contact.trim() !== estimate.client_contact) out.client_contact = v.contact.trim();
    if (v.site.trim() !== estimate.site_address) out.site_address = v.site.trim();
    if ((v.estimator || null) !== estimate.estimator_id) out.estimator_id = v.estimator || null;
    return out;
  };
  const pending = changes();
  const nothing = Object.keys(pending).length === 0;

  const save = async () => {
    if (busy || nothing) return;
    if (!v.job.trim()) {
      setFields({ job_name: T.T_JOB_NEEDED });
      return;
    }
    const org = orgRef.current;
    setFields({});
    setBanner(null);
    const sending = pending;
    const res = await run(() => patchEstimate(estimate.id, sending));
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 200 && res.data?.id) {
      onSaved(res.data as Estimate, Array.isArray(res.data.notes) ? res.data.notes : []);
      return;
    }
    if (lostAnswer(res)) {
      // The estimate is read: saved when it holds what was sent.
      const now: Res = await readEstimate(estimate.id);
      if (orgRef.current !== org || now === null) return;
      const held = now?.status === 200 ? (now.data as Record<string, unknown>) : null;
      if (held && Object.entries(sending).every(([k, value]) => (held[k] ?? null) === (value ?? null))) {
        onSaved(held as unknown as Estimate, []);
        return;
      }
      setBanner(T.T_DETAILS_LOST);
      return;
    }
    const refused = problemsOf(res, T.T_DETAILS_FAILED);
    setFields(refused.fields);
    setBanner(refused.banner);
  };

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      noValidate
      aria-labelledby={titleId}
      aria-describedby={noteId}
      className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
    >
      <h2 id={titleId} className="text-lg font-semibold text-gray-900">
        {T.T_DETAILS_TITLE}
      </h2>
      <p id={noteId} className="mt-1 text-sm text-gray-600">
        {T.T_DETAILS_NOTE}
      </p>
      <Banner text={clients.error || people.error ? T.T_LISTS_FAILED : null} />
      <HeaderFields
        v={v}
        fields={fields}
        busy={busy}
        clients={clients}
        estimators={estimators}
        peopleLoading={people.isLoading}
        keepId={estimate.estimator_id}
        keepName={estimate.estimator_name}
      />
      <Banner text={banner} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className={buttonCls} aria-disabled={busy || nothing || !v.job.trim()}>
          {T.T_SAVE_DETAILS}
        </button>
        <button type="button" className={button2Cls} onClick={() => !busy && onCancel()}>
          {T.T_CANCEL}
        </button>
      </div>
    </form>
  );
};
