// Settings → Projects (J1c-1, D-J1C-1 as amended) — every Projects setting on
// one page, in four cards: the switch with its tracking date, the job types,
// the job cost category of each account, and a plain-words explanation.
//
// The owner and the accountant write; any other member reads (J1 sheet R22).
// The server decides: its message is shown once, in a banner, and a field
// error under its field (R-J1C-2/3). Nothing is shown as changed until the
// server has answered. Client lane only; presentational pieces from
// components/t2.
import { Fragment, useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { Card } from '@/components/t2/Card';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { TableRow, TableShell, type T2Column } from '@/components/t2/TableShell';
import { useOrgContext } from '@/context/OrgContext';
import {
  JOB_COST_CATEGORIES,
  NO_CATEGORY_LABEL,
  jobCostCategoryLabel,
  setAccountJobCostCategory,
  useAccountCategories,
  type AccountCategoryRow,
} from '@/hooks/useAccountCategories';
import {
  useProjectSettings,
  type DefaultCategorySet,
  type ProjectSettingsPayload,
} from '@/hooks/useProjectSettings';
import {
  archiveProjectType,
  createProjectType,
  renameProjectType,
  useProjectTypes,
  type ProjectTypeRow,
} from '@/hooks/useProjectTypes';
import {
  APPLY_MAX_LINES,
  applyCategoryFromDate,
  type AssignResult,
} from '@/hooks/useUnassignedLines';
import { readRefusal } from '@/utils/projectRefusal';
import { ConstructionSettingsCard } from './ConstructionSettingsCard';
import {
  attempt,
  canWriteProjects,
  ErrorBanner,
  FieldError,
  inputCls,
  labelCls,
  noticeOf,
  NoticeBanner,
  Pager,
  primaryButtonCls,
  ProjectsSettingsLink,
  secondaryButtonCls,
  SuccessMessage,
  type Notice,
} from '@/views/accounting/projects/shared';

const SectionCard: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <section>
    <Card padding>
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {children}
    </Card>
  </section>
);

const noteCls = 'mt-2 text-sm text-gray-600';

// ── a. Projects on / off, with the tracking date ─────────────────────────────
const SETTINGS_FIELDS = ['projects_enabled', 'projects_tracking_from'];

interface SwitchCardProps {
  canWrite: boolean;
  onTurnedOn: () => void;
}

const SwitchCard: FC<SwitchCardProps> = ({ canWrite, onTurnedOn }) => {
  const { settings, isLoading, error, save } = useProjectSettings();
  // What the user changed and has not saved yet; the rest shows the server's value.
  const [draft, setDraft] = useState<{ enabled?: boolean; date?: string }>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // The accounts that received a default category in the last turn-on (R-J1C-5).
  const [defaults, setDefaults] = useState<DefaultCategorySet[] | null>(null);
  const switchId = useId();
  const dateId = useId();
  const switchErrorId = useId();
  const dateErrorId = useId();

  if (settings === null) {
    return (
      <SectionCard title="Projects">
        {error ? (
          <ErrorBanner className="mt-3">{error}</ErrorBanner>
        ) : (
          <p className={noteCls}>
            {isLoading ? 'Loading…' : 'The Projects settings are not available.'}
          </p>
        )}
      </SectionCard>
    );
  }

  const savedDate = settings.projects_tracking_from ?? '';
  const enabled = draft.enabled ?? settings.projects_enabled;
  const date = draft.date ?? savedDate;

  const payload: ProjectSettingsPayload = {};
  if (enabled !== settings.projects_enabled) payload.projects_enabled = enabled;
  if (date !== savedDate) payload.projects_tracking_from = date || null;
  const changed = Object.keys(payload).length > 0;
  const needsDate = enabled && !date;
  const turningOff = settings.projects_enabled && !enabled;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !changed || needsDate) return;
    setBusy(true);
    setNotice(null);
    setFieldErrors({});
    setDefaults(null);
    const res = await attempt(() => save(payload));
    setBusy(false);
    if (res?.status === 200) {
      setDraft({});
      if (payload.projects_enabled === true) {
        const set = res.data?.default_categories_set;
        setDefaults(Array.isArray(set) ? set : []);
        onTurnedOn();
      }
      return;
    }
    const refusal = readRefusal(res, 'Could not save the Projects settings.', SETTINGS_FIELDS);
    setNotice(noticeOf(refusal));
    setFieldErrors(refusal.fields);
  };

  return (
    <SectionCard title="Projects">
      <p className={noteCls}>{settings.projects_on ? 'Projects is on.' : 'Projects is off.'}</p>

      {!canWrite && (
        <p className={noteCls}>{`Tracking date: ${settings.projects_tracking_from ?? 'not set'}`}</p>
      )}

      {canWrite && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <NoticeBanner notice={notice} />

          <div>
            <div className="flex items-center gap-2">
              <input
                id={switchId}
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300"
                checked={enabled}
                disabled={busy}
                aria-describedby={fieldErrors.projects_enabled ? switchErrorId : undefined}
                onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              />
              <label htmlFor={switchId} className="text-sm font-medium text-gray-700">
                Turn Projects on
              </label>
            </div>
            {fieldErrors.projects_enabled && (
              <FieldError id={switchErrorId}>{fieldErrors.projects_enabled}</FieldError>
            )}
          </div>

          <div>
            <label htmlFor={dateId} className={labelCls}>
              Tracking date
            </label>
            <input
              id={dateId}
              type="date"
              className={`mt-1 ${inputCls}`}
              value={date}
              disabled={busy}
              aria-describedby={fieldErrors.projects_tracking_from ? dateErrorId : undefined}
              onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
            />
            {fieldErrors.projects_tracking_from && (
              <FieldError id={dateErrorId}>{fieldErrors.projects_tracking_from}</FieldError>
            )}
            {needsDate && (
              <p className="mt-1 text-xs text-gray-600">Choose a tracking date to turn Projects on.</p>
            )}
          </div>

          {turningOff && (
            <p className="text-sm text-gray-700">
              Turning Projects off deletes nothing. Your projects, job types and categories are kept,
              and the Projects screens are hidden until you turn it on again.
            </p>
          )}

          <button type="submit" className={primaryButtonCls} disabled={busy || !changed || needsDate}>
            Save
          </button>
        </form>
      )}

      {defaults !== null &&
        (defaults.length === 0 ? (
          <p className={noteCls}>No account received a default job cost category.</p>
        ) : (
          <div className="mt-4">
            <p className="text-sm text-gray-700">
              Projects was turned on. These accounts were given a default job cost category:
            </p>
            <ul
              aria-label="Accounts that received a default job cost category"
              className="mt-1 list-disc pl-5 text-sm text-gray-700"
            >
              {defaults.map((row) => (
                <li key={row.id}>{`${row.code} — ${jobCostCategoryLabel(row.category)}`}</li>
              ))}
            </ul>
          </div>
        ))}
    </SectionCard>
  );
};

// ── A message or a form about one row stands directly under that row ─────────
// Manager's addition, 2026-12-27: under the whole list (below the pager) it
// could be off the screen. In a list that scrolls sideways (minWidth) the
// panel is pinned to the visible width of the list (`pinned`: sticky left,
// 100cqw of the @container around the list), so at 375 px it needs no
// sideways scroll.
const RowPanel: FC<{ pinned?: boolean; children: ReactNode }> = ({ pinned = false, children }) => (
  <div
    className={`space-y-3 border-b border-gray-50 px-4 py-3 ${pinned ? 'sticky left-0 w-[100cqw]' : ''}`}
    data-row-panel=""
  >
    {children}
  </div>
);

// A message about the row, announced (role="status").
const RowStatus: FC<{ tone: 'ok' | 'error'; children: ReactNode }> = ({ tone, children }) => (
  <p
    role="status"
    className={`rounded-lg px-4 py-3 text-sm ${
      tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
    }`}
  >
    {children}
  </p>
);

const noticeWords = (notice: Exclude<Notice, null>): ReactNode =>
  notice.kind === 'off' ? (
    <>
      Projects is turned off. Turn it on in <ProjectsSettingsLink />.
    </>
  ) : (
    notice.text
  );

// ── b. Job types ─────────────────────────────────────────────────────────────
interface ListCardProps {
  canWrite: boolean;
  // Projects is not on: the server refuses these writes (409 projects_off).
  locked: boolean;
  // Projects is known to be off, so the one-line reason is shown.
  showReason: boolean;
}

type JobTypeAction = { kind: 'rename'; id: string; name: string } | { kind: 'archive'; id: string };

const JobTypesCard: FC<ListCardProps> = ({ canWrite, locked, showReason }) => {
  const { items, count, page, setPage, pageSize, isLoading, error, refetch } = useProjectTypes();
  const { refetch: refetchSettings } = useProjectSettings();
  const [newName, setNewName] = useState('');
  const [action, setAction] = useState<JobTypeAction | null>(null);
  const [busy, setBusy] = useState(false);
  // A refusal stands where the write was asked for: under its row (a row's
  // id) or by the add form ('add').
  const [notice, setNotice] = useState<{ place: string; notice: Notice } | null>(null);
  const [nameError, setNameError] = useState<{ where: 'add' | 'rename'; text: string } | null>(null);
  const newNameId = useId();
  const nameErrorId = useId();

  // One write at a time; the list changes only when the server has accepted it.
  // `where` is the name field the write has, if it has one.
  const run = async (
    where: 'add' | 'rename' | null,
    place: string,
    call: () => ReturnType<typeof createProjectType>,
    okStatus: number,
    fallback: string,
    onDone: () => void,
  ) => {
    setBusy(true);
    setNotice(null);
    setNameError(null);
    const res = await attempt(call);
    setBusy(false);
    if (res?.status === okStatus) {
      onDone();
      refetch();
      return;
    }
    const refusal = readRefusal(res, fallback, where ? ['name'] : []);
    setNotice({ place, notice: noticeOf(refusal) });
    if (where && refusal.fields.name) setNameError({ where, text: refusal.fields.name });
    // The server says Projects is off: read the shared value again, so the
    // menu and this page follow.
    if (refusal.code === 'projects_off') refetchSettings();
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (busy || locked || !name) return;
    void run('add', 'add', () => createProjectType(name), 201, 'Could not add the job type.', () =>
      setNewName(''),
    );
  };

  const rename = (event: FormEvent, row: ProjectTypeRow) => {
    event.preventDefault();
    if (action?.kind !== 'rename' || busy || locked) return;
    const name = action.name.trim();
    if (!name) return;
    if (name === row.name) {
      setAction(null);
      return;
    }
    void run(
      'rename',
      row.id,
      () => renameProjectType(row.id, name),
      200,
      'Could not rename the job type.',
      () => setAction(null),
    );
  };

  const archive = (row: ProjectTypeRow) => {
    if (busy || locked) return;
    void run(null, row.id, () => archiveProjectType(row.id), 200, 'Could not archive the job type.', () =>
      setAction(null),
    );
  };

  const columns: T2Column[] = canWrite
    ? [{ label: 'Name', fr: 3 }, { label: '', fr: 2, align: 'right' }]
    : [{ label: 'Name' }];

  const nameCell = (row: ProjectTypeRow) => {
    if (action?.id === row.id && action.kind === 'rename') {
      const hasError = nameError?.where === 'rename';
      return (
        <form onSubmit={(event) => rename(event, row)} className="flex flex-wrap items-start gap-2">
          <div>
            <input
              type="text"
              aria-label={`New name for ${row.name}`}
              className={inputCls}
              value={action.name}
              disabled={busy}
              aria-describedby={hasError ? nameErrorId : undefined}
              onChange={(e) => setAction({ kind: 'rename', id: row.id, name: e.target.value })}
            />
            {hasError && <FieldError id={nameErrorId}>{nameError.text}</FieldError>}
          </div>
          <button
            type="submit"
            className={secondaryButtonCls}
            disabled={busy || !action.name.trim()}
          >
            Save name
          </button>
          <button
            type="button"
            className={secondaryButtonCls}
            disabled={busy}
            onClick={() => setAction(null)}
          >
            Cancel
          </button>
        </form>
      );
    }
    return (
      <div>
        <div className="flex items-center gap-2">
          <div>{row.name}</div>
          {row.archived && <StatusBadge>Archived</StatusBadge>}
        </div>
        {action?.id === row.id && action.kind === 'archive' && (
          <p className="mt-1 text-xs text-gray-600">
            An archived job type can no longer be chosen for a project, and it cannot be restored
            here.
          </p>
        )}
      </div>
    );
  };

  const actionsCell = (row: ProjectTypeRow) => {
    if (row.archived) return null;
    if (action?.id === row.id && action.kind === 'rename') return null;
    if (action?.id === row.id && action.kind === 'archive') {
      return (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={secondaryButtonCls}
            disabled={busy || locked}
            onClick={() => archive(row)}
          >
            Confirm archive
          </button>
          <button
            type="button"
            className={secondaryButtonCls}
            disabled={busy}
            onClick={() => setAction(null)}
          >
            Cancel
          </button>
        </div>
      );
    }
    return (
      <div className="flex justify-end gap-2">
        <button
          type="button"
          aria-label={`Rename ${row.name}`}
          className={secondaryButtonCls}
          disabled={busy || locked}
          onClick={() => {
            setNameError(null);
            setAction({ kind: 'rename', id: row.id, name: row.name });
          }}
        >
          Rename
        </button>
        <button
          type="button"
          aria-label={`Archive ${row.name}`}
          className={secondaryButtonCls}
          disabled={busy || locked}
          onClick={() => setAction({ kind: 'archive', id: row.id })}
        >
          Archive
        </button>
      </div>
    );
  };

  const addHasError = nameError?.where === 'add';

  return (
    <SectionCard title="Job types">
      <p className={noteCls}>Your own names for the kinds of job you do.</p>
      {canWrite && showReason && (
        <p className={noteCls}>Turn Projects on to change job types.</p>
      )}
      {error && <ErrorBanner className="mt-3">{error}</ErrorBanner>}

      <div className="mt-4 rounded-lg border border-gray-100">
        <TableShell
          columns={columns}
          isEmpty={items.length === 0}
          empty={isLoading ? 'Loading…' : error ? 'Nothing to show.' : 'No job types yet.'}
        >
          {items.map((row) => (
            <Fragment key={row.id}>
              <TableRow
                columns={columns}
                cells={canWrite ? [nameCell(row), actionsCell(row)] : [nameCell(row)]}
              />
              {notice?.place === row.id && notice.notice && (
                <RowPanel>
                  <NoticeBanner notice={notice.notice} />
                </RowPanel>
              )}
            </Fragment>
          ))}
        </TableShell>
      </div>
      <Pager page={page} pageSize={pageSize} count={count} setPage={setPage} />

      {canWrite && notice?.place === 'add' && <NoticeBanner notice={notice.notice} className="mt-4" />}
      {canWrite && (
        <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor={newNameId} className={labelCls}>
              New job type
            </label>
            <input
              id={newNameId}
              type="text"
              className={`mt-1 ${inputCls}`}
              value={newName}
              disabled={locked || busy}
              aria-describedby={addHasError ? nameErrorId : undefined}
              onChange={(e) => setNewName(e.target.value)}
            />
            {addHasError && <FieldError id={nameErrorId}>{nameError.text}</FieldError>}
          </div>
          <button
            type="submit"
            className={primaryButtonCls}
            disabled={locked || busy || !newName.trim()}
          >
            Add job type
          </button>
        </form>
      )}
    </SectionCard>
  );
};

// ── c2. Apply a category to existing lines from a date (J1c-2, R-J1C-7) ──────
// The account's category goes onto its posted lines from the date on, through
// the server's assignment path. At most 2,000 lines per call: a 409 carries
// the count and the form asks for a later date. A reason is asked for only
// when the server answers reason_required. The server's count is shown.
const lineWord = (n: number) => `${n.toLocaleString('en-CA')} ${n === 1 ? 'line' : 'lines'}`;

// R-16 (AM-482 B 3): the answer is kept by the card, keyed by the account
// (`done`, `onDone`), so it is not lost when the page of the list changes
// while the apply is on its way.
const ApplyFromDateForm: FC<{
  row: AccountCategoryRow;
  done: string | null;
  onDone: (text: string | null) => void;
  onClose: () => void;
}> = ({ row, done, onDone, onClose }) => {
  const { refetch: refetchSettings } = useProjectSettings();
  const [fromDate, setFromDate] = useState('');
  const [reason, setReason] = useState('');
  const [needReason, setNeedReason] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A second click of the same tick must not send again.
  const sending = useRef(false);
  const dateId = useId();
  const dateErrorId = useId();
  const reasonId = useId();
  // Manager's addition, 2026-12-27: the date field takes the focus when the
  // form opens.
  const dateRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    dateRef.current?.focus();
  }, []);
  // J1c-3a F11: the Reason field takes the focus when it appears.
  const reasonRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (needReason) reasonRef.current?.focus();
  }, [needReason]);
  const label = jobCostCategoryLabel(row.job_cost_category);
  const ready = fromDate !== '' && (!needReason || reason.trim() !== '');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current || !ready) return;
    sending.current = true;
    setBusy(true);
    setNotice(null);
    setDateError(null);
    onDone(null);
    const body = needReason ? { from_date: fromDate, reason: reason.trim() } : { from_date: fromDate };
    const res = await attempt(() => applyCategoryFromDate(row.account_id, body));
    sending.current = false;
    setBusy(false);
    if (res?.status === 200) {
      const result = res.data as AssignResult;
      setNeedReason(false);
      setReason('');
      onDone(`${row.code} ${row.name}: ${lineWord(result.changed ?? 0)} changed.`);
      return;
    }
    const refusal = readRefusal(res, 'Could not apply the category.', ['from_date']);
    if (refusal.fields.from_date) setDateError(refusal.fields.from_date);
    if (refusal.code === 'too_many_lines') {
      const counted = (res?.data as { count?: unknown } | undefined)?.count;
      const many = typeof counted === 'number' ? lineWord(counted) : 'Too many lines';
      setNotice({
        kind: 'error',
        text: `${many} would change, more than the ${APPLY_MAX_LINES.toLocaleString('en-CA')} that can change at once. Choose a later date.`,
      });
      return;
    }
    if (refusal.code === 'reason_required') setNeedReason(true);
    if (refusal.code === 'projects_off') refetchSettings();
    setNotice(noticeOf(refusal));
  };

  return (
    <form
      aria-label={`Apply ${label} to existing lines of ${row.code}`}
      className="space-y-3 rounded-lg border border-gray-100 bg-white p-4"
      onSubmit={(e) => void submit(e)}
    >
      {/* J1c-3a F6 (AM-431 ruling 3): the ruled words about lines that
          already have another category. */}
      <p className="text-sm text-gray-700">
        {`Apply ${label} to the posted lines of ${row.code} ${row.name} from a date. `}
        {`Lines from that date that already have another category, or 'Not a job cost', get ${label} too. `}
        {'Lines before that date keep what they have.'}
      </p>
      <NoticeBanner notice={notice} />
      {done && <SuccessMessage>{done}</SuccessMessage>}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={dateId} className={labelCls}>
            From date
          </label>
          <input
            ref={dateRef}
            id={dateId}
            type="date"
            className={`mt-1 ${inputCls}`}
            value={fromDate}
            disabled={busy}
            aria-describedby={dateError ? dateErrorId : undefined}
            onChange={(e) => setFromDate(e.target.value)}
          />
          {dateError && <FieldError id={dateErrorId}>{dateError}</FieldError>}
        </div>
        {needReason && (
          <div className="min-w-[12rem] flex-1">
            <label htmlFor={reasonId} className={labelCls}>
              Reason
            </label>
            <input
              ref={reasonRef}
              id={reasonId}
              type="text"
              maxLength={500}
              className={`mt-1 w-full ${inputCls}`}
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}
        <button type="submit" className={primaryButtonCls} disabled={busy || !ready}>
          Apply
        </button>
        <button type="button" className={secondaryButtonCls} disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
};

// ── c. Job cost category by account ──────────────────────────────────────────
const CATEGORY_COLUMNS: T2Column[] = [
  { label: 'Account', fr: 3 },
  { label: 'Job cost category', fr: 2 },
];

const AccountCategoriesCard: FC<ListCardProps> = ({ canWrite, locked, showReason }) => {
  const { items, count, page, setPage, pageSize, isLoading, error, refetch } = useAccountCategories();
  const { refetch: refetchSettings } = useProjectSettings();
  const [busy, setBusy] = useState(false);
  // A refusal of a change and the server's answer to the last accepted one,
  // each under the row that was changed.
  const [notice, setNotice] = useState<{ id: string; notice: Notice } | null>(null);
  const [saved, setSaved] = useState<{ id: string; text: string } | null>(null);
  // The account whose "apply from a date" form is open (one at a time).
  const [applying, setApplying] = useState<AccountCategoryRow | null>(null);
  // R-16: the last apply's answer, by account; it outlives the page.
  const [applied, setApplied] = useState<{ id: string; text: string } | null>(null);
  // Each row's "Apply to existing lines…" button, to give the focus back.
  const openers = useRef(new Map<string, HTMLButtonElement>());
  const closeApply = () => {
    const id = applying?.account_id;
    setApplying(null);
    if (id) openers.current.get(id)?.focus();
  };

  const change = async (row: AccountCategoryRow, value: string) => {
    if (busy || locked) return;
    setBusy(true);
    setNotice(null);
    setSaved(null);
    const res = await attempt(() => setAccountJobCostCategory(row.account_id, value || null));
    setBusy(false);
    if (res?.status === 200) {
      const code = res.data?.code ?? row.code;
      const label = jobCostCategoryLabel(res.data?.job_cost_category ?? null);
      const lines = res.data?.posted_lines_not_affected ?? 0;
      setSaved({ id: row.account_id, text: `${code} saved as ${label}. Posted lines not affected: ${lines}.` });
      refetch();
      return;
    }
    const refusal = readRefusal(res, 'Could not save the job cost category.');
    setNotice({ id: row.account_id, notice: noticeOf(refusal) });
    if (refusal.code === 'projects_off') refetchSettings();
  };

  const accountCell = (row: AccountCategoryRow) => (
    <div className="flex flex-wrap items-center gap-2">
      <div className="font-medium tabular-nums text-gray-900">{row.code}</div>
      <div>{row.name}</div>
      {!row.is_active && <StatusBadge>Inactive</StatusBadge>}
    </div>
  );

  const categoryCell = (row: AccountCategoryRow) => {
    if (!canWrite) return <span>{jobCostCategoryLabel(row.job_cost_category)}</span>;
    const stored = row.job_cost_category;
    const known = stored === null || JOB_COST_CATEGORIES.some((c) => c.value === stored);
    const select = (
      // The row shows the server's value; it changes when the list is read again.
      <select
        aria-label={`Job cost category for ${row.code} ${row.name}`}
        className={inputCls}
        value={stored ?? ''}
        disabled={locked || busy}
        onChange={(e) => void change(row, e.target.value)}
      >
        <option value="">{NO_CATEGORY_LABEL}</option>
        {JOB_COST_CATEGORIES.map((category) => (
          <option key={category.value} value={category.value}>
            {category.label}
          </option>
        ))}
        {!known && <option value={stored}>{stored}</option>}
      </select>
    );
    if (!stored || locked) return select;
    return (
      <div className="flex flex-col items-start gap-1.5">
        {select}
        <button
          ref={(el) => {
            if (el) openers.current.set(row.account_id, el);
            else openers.current.delete(row.account_id);
          }}
          type="button"
          aria-label={`Apply ${jobCostCategoryLabel(stored)} to existing lines of ${row.code} ${row.name} from a date`}
          aria-expanded={applying?.account_id === row.account_id}
          className={`${secondaryButtonCls} min-h-11 text-left sm:min-h-0`}
          disabled={busy}
          onClick={() => setApplying(row)}
        >
          Apply to existing lines…
        </button>
      </div>
    );
  };

  return (
    <SectionCard title="Job cost category by account">
      <p className={noteCls}>
        The kind of job cost each account stands for. A change applies to new lines; lines that are
        already posted keep what they have.
      </p>
      {canWrite && showReason && (
        <p className={noteCls}>Turn Projects on to change job cost categories.</p>
      )}
      {error && <ErrorBanner className="mt-3">{error}</ErrorBanner>}
      {/* R-16: an apply whose row is not on this page of the list (the page
          changed while it was on its way) still says what it changed. */}
      {applied && !items.some((row) => row.account_id === applied.id) && (
        <div className="mt-3">
          <RowStatus tone="ok">{applied.text}</RowStatus>
        </div>
      )}

      <div className="@container mt-4 rounded-lg border border-gray-100">
        <TableShell
          columns={CATEGORY_COLUMNS}
          minWidth="34rem"
          isEmpty={items.length === 0}
          empty={
            isLoading ? 'Loading…' : error ? 'Nothing to show.' : 'No account can carry a job cost category.'
          }
        >
          {items.map((row) => {
            const rowSaved = saved?.id === row.account_id ? saved.text : null;
            const rowNotice = notice?.id === row.account_id ? notice.notice : null;
            const rowApply = canWrite && !locked && applying?.account_id === row.account_id;
            const rowApplied = applied?.id === row.account_id ? applied.text : null;
            return (
              <Fragment key={row.account_id}>
                <TableRow columns={CATEGORY_COLUMNS} cells={[accountCell(row), categoryCell(row)]} />
                {(rowSaved || rowNotice || rowApply || rowApplied) && (
                  <RowPanel pinned>
                    {rowSaved && <RowStatus tone="ok">{rowSaved}</RowStatus>}
                    {rowNotice && <RowStatus tone="error">{noticeWords(rowNotice)}</RowStatus>}
                    {rowApply ? (
                      <ApplyFromDateForm
                        key={applying.account_id}
                        row={applying}
                        done={rowApplied}
                        onDone={(text) => setApplied(text === null ? null : { id: row.account_id, text })}
                        onClose={closeApply}
                      />
                    ) : (
                      rowApplied && <RowStatus tone="ok">{rowApplied}</RowStatus>
                    )}
                  </RowPanel>
                )}
              </Fragment>
            );
          })}
        </TableShell>
      </div>
      <Pager page={page} pageSize={pageSize} count={count} setPage={setPage} />
    </SectionCard>
  );
};

// ── d. What Projects does ────────────────────────────────────────────────────
const ExplanationCard: FC = () => (
  <SectionCard title="How Projects works">
    <div className="mt-2 space-y-2 text-sm text-gray-600">
      <p>
        Projects keeps a list of your jobs. Each project has a number, a name, and if you wish a
        reference, a customer, a job type and its dates.
      </p>
      <p>
        A job type is your own name for a kind of job. A job cost category says what kind of job
        cost an account holds: materials, labour, subcontractors, equipment, permits and fees, or
        other direct cost.
      </p>
      <p>
        The tracking date is the day Projects starts counting: from that day on, income and job cost
        lines that have no project are counted as not yet assigned to a project. Earlier lines are
        left as they are.
      </p>
      <p>
        Turning Projects off hides the Projects screens. Everything you set up here is kept and
        comes back when you turn Projects on again.
      </p>
    </div>
  </SectionCard>
);

export const ProjectsSettingsTab: FC = () => {
  const { activeOrgId, activeRole } = useOrgContext();
  const { settings, projectsOn } = useProjectSettings();
  // Bumped when Projects was just turned on: the account list is read again,
  // so it shows the default categories the server set.
  const [categoriesKey, setCategoriesKey] = useState(0);

  const canWrite = canWriteProjects(activeRole);
  const locked = !projectsOn;
  const showReason = settings !== null && !projectsOn;

  return (
    // A change of the active org starts every card afresh.
    <div key={activeOrgId ?? 'none'} className="space-y-6">
      <SwitchCard canWrite={canWrite} onTurnedOn={() => setCategoriesKey((k) => k + 1)} />
      {/* CON-1 screens (AM-453): the owner's card, only when construction is available. */}
      <ConstructionSettingsCard />
      <JobTypesCard canWrite={canWrite} locked={locked} showReason={showReason} />
      <AccountCategoriesCard
        key={categoriesKey}
        canWrite={canWrite}
        locked={locked}
        showReason={showReason}
      />
      <ExplanationCard />
    </div>
  );
};
