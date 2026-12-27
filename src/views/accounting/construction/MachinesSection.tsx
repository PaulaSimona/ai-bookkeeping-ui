// Construction setup → Equipment (CON-1 screens; CON-1c, AM-487 B 4, D-5,
// AM-489 B 4). "Equipment" wherever a person reads it; codes, addresses and
// tables keep the server's word (machines). One box and one button for a
// piece of equipment, for adding and for editing, the same order: Name, Owned
// or rented, Cost per hour; adding, Status (Available) and the day the first
// cost counts from stand under "More"; editing, Status stands in the box and
// "More" holds the older costs and the other names (the names an estimate
// file may use). One press saves the equipment, then its cost, never one
// twice: what is saved stays, a refusal stands at its field with one line of
// what is saved, and a lost answer is checked by a read before anything is
// sent again. The row, on one line where it fits: "Excavator 5 t · Owned ·
// $120.00 an hour · Available", "In repair" a yellow tag. The costs: the
// list's `rate` when it is there, else one read per row, at most 4 at a time.
import { useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { useOrgContext } from '@/context/OrgContext';
import {
  addMachineAlias,
  addMachineRate,
  createMachine,
  deleteMachineAlias,
  MACHINES_URL,
  machineRatesUrl,
  oneYearBefore,
  updateMachine,
  type ListState,
  type Machine,
  type MachineStatus,
  type Ownership,
  type RowCost,
  type RowCosts,
} from '@/hooks/useConstructionSetup';
import api from '@/utils/api';
import {
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  Hidden,
  NO_ANSWER,
  readSetupRefusal,
  SetupSection,
  TryAgainList,
  useFocusFirstError,
  useOneWrite,
} from './parts';
import {
  afterCostSaved,
  capital,
  CostHistory,
  CostLine,
  findNew,
  FIRST_COST_HINT,
  join,
  sameName,
  twoDecimals,
  type Res,
} from './PeopleSection';

export const OWNERSHIP: { value: Ownership; label: string }[] = [
  { value: 'owned', label: 'Owned' },
  { value: 'rented', label: 'Rented' },
];
export const MACHINE_STATUS: { value: MachineStatus; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'in_repair', label: 'In repair' },
  { value: 'retired', label: 'Retired' },
];
const label = (list: { value: string; label: string }[], value: string) =>
  list.find((x) => x.value === value)?.label ?? value;

export const RENTED_NOTE = 'In a job, a rented piece of equipment costs its bill. This cost is for estimates.';
export const OWNED_NOTE = 'What an hour of this equipment costs you when it works on a job.';
export const equipmentAnchor = (machineId: string) => `equipment-${machineId}`;

// ── The status in a row ──────────────────────────────────────────────────────
const StatusWords: FC<{ status: MachineStatus }> = ({ status }) => {
  if (status === 'in_repair') {
    return <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">In repair</span>;
  }
  if (status === 'retired') return <StatusBadge>Retired</StatusBadge>;
  return <span>{label(MACHINE_STATUS, status)}</span>;
};

// ── The box ──────────────────────────────────────────────────────────────────
type Step = 'equipment' | 'cost';
interface Progress {
  saved: Machine | null;
  done: Set<Step>;
  unknown: Set<Step>;
  known: Set<string> | null;
  sentCost: { rate: string; from: string | null } | null;
  costAnswer: { rate: string; effective_from: string } | null;
}
const freshProgress = (): Progress => ({ saved: null, done: new Set(), unknown: new Set(), known: null, sentCost: null, costAnswer: null });
const BOX_FIELD: Record<string, string> = { name: 'name', ownership: 'ownership', status: 'status', rate: 'cost' };

export const EquipmentBox: FC<{
  mode: 'add' | 'edit';
  machine: Machine | null;
  cost: RowCost | null;
  machines: Machine[];
  today: string;
  nameId?: string;
  onSaved: (outcome: { machine: Machine; cost: { rate: string; effective_from: string } | null; complete: boolean }) => void;
  onCancel?: () => void;
}> = ({ mode, machine, cost, machines, today, nameId, onSaved, onCancel }) => {
  const { activeOrgId } = useOrgContext();
  const knownRate = cost?.state === 'known' ? cost.rate : null;
  const [name, setName] = useState(machine?.name ?? '');
  const [ownership, setOwnership] = useState<Ownership>(machine?.ownership ?? 'owned');
  const [status, setStatus] = useState<MachineStatus>(machine?.status ?? 'available');
  const [rate, setRate] = useState(knownRate ?? '');
  const [costFrom, setCostFrom] = useState(oneYearBefore(today));
  const [costWhen, setCostWhen] = useState<'today' | 'date'>('today');
  const [costDate, setCostDate] = useState(today);
  const [more, setMore] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const progress = useRef<Progress>(freshProgress());
  const alive = useRef(true);
  const orgRef = useRef(activeOrgId);
  orgRef.current = activeOrgId;
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const nameRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const wordsId = useId();
  const moreId = useId();

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(() => {
    if (mode === 'edit') nameRef.current?.focus();
  }, [mode]);
  // A refusal under "More" (adding) opens it, so its field takes the focus.
  useEffect(() => {
    if (mode === 'add' && (fields.status || fields.costFrom)) setMore(true);
  }, [fields, mode]);
  useEffect(() => {
    if (banner && Object.keys(fields).length === 0) bannerRef.current?.focus();
  }, [banner, fields]);

  const base = progress.current.saved ?? machine;
  const costChanged = rate.trim() !== '' && (knownRate === null || twoDecimals(rate) !== twoDecimals(knownRate));
  const equipmentBody = () => {
    if (base === null) return { name: name.trim(), ownership, status };
    const out: { name?: string; ownership?: Ownership; status?: MachineStatus } = {};
    if (name.trim() !== base.name) out.name = name.trim();
    if (ownership !== base.ownership) out.ownership = ownership;
    if (status !== base.status) out.status = status;
    return out;
  };
  const plan = (): Step[] => {
    const p = progress.current;
    const steps: Step[] = [];
    if (base === null || Object.keys(equipmentBody()).length > 0) steps.push('equipment');
    if (mode === 'add' ? rate.trim() !== '' : costChanged) steps.push('cost');
    return steps.filter((s) => !p.done.has(s) || (s === 'equipment' && p.saved !== null && Object.keys(equipmentBody()).length > 0));
  };
  const pending = plan();

  const pieceOf = (step: Step, what: string) => (step === 'cost' ? 'the cost' : mode === 'add' ? what : `the details of ${what}`);
  const savedLine = (steps: Step[], what: string): string | null => {
    const p = progress.current;
    const saved = steps.filter((s) => p.done.has(s)).map((s) => pieceOf(s, what));
    // A step whose answer never came back may be saved: never "not saved".
    const maybe = steps.filter((s) => !p.done.has(s) && p.unknown.has(s)).map((s) => pieceOf(s, what));
    const missing = steps.filter((s) => !p.done.has(s) && !p.unknown.has(s)).map((s) => pieceOf(s, what));
    if (saved.length === 0 && maybe.length === 0) return null;
    return [
      saved.length ? `${capital(join(saved))} ${saved.length > 1 ? 'are' : 'is'} saved.` : '',
      maybe.length ? `${capital(join(maybe))} may be saved.` : '',
      missing.length ? `${capital(join(missing))} ${missing.length > 1 ? 'are' : 'is'} not saved yet.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  const refused = (res: Res, step: Step) => {
    const refusal =
      res === undefined
        ? readSetupRefusal(res, NO_ANSWER)
        : step === 'equipment'
        ? readSetupRefusal(res, 'Could not save this equipment.', ['name', 'ownership', 'status'])
        : readSetupRefusal(res, 'Could not save the cost.', ['rate', 'effective_from']);
    const boxFields: Record<string, string> = {};
    const words: string[] = refusal.banner ? [refusal.banner] : [];
    for (const [key, message] of Object.entries(refusal.fields)) {
      if (key === 'effective_from') boxFields[mode === 'add' ? 'costFrom' : 'costDate'] = message;
      else if (BOX_FIELD[key]) boxFields[BOX_FIELD[key]] = message;
      else words.push(message);
    }
    setFields(boxFields);
    setBanner(words.length ? words.join(' ') : null);
  };

  // A step sent whose answer never came: was it saved? Read, then decide.
  const check = async (step: Step): Promise<boolean | 'failed'> => {
    const p = progress.current;
    if (step === 'equipment' && mode === 'add' && !p.saved) {
      const found = await findNew<Machine>(MACHINES_URL, p.known ?? new Set(), (x) => sameName(x.name, name));
      if (found === 'failed') return 'failed';
      if (found) p.saved = found;
      return !!found;
    }
    const id = p.saved?.id ?? machine?.id;
    if (step === 'cost' && id && p.sentCost) {
      const res: Res = await api.get(machineRatesUrl(id));
      if (res?.status !== 200) return 'failed';
      const rows: { rate: string; effective_from: string }[] = Array.isArray(res.data?.history) ? res.data.history : [];
      const hit = rows.find((r) => r.rate === p.sentCost!.rate && (p.sentCost!.from === null || r.effective_from === p.sentCost!.from));
      if (hit) p.costAnswer = { rate: hit.rate, effective_from: hit.effective_from };
      return !!hit;
    }
    return false;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    const steps = plan();
    if (steps.length === 0) return;
    const p = progress.current;
    if (!p.known) p.known = new Set(machines.map((x) => x.id));
    const org = orgRef.current;
    const here = () => alive.current && orgRef.current === org;
    setFields({});
    setBanner(null);
    setLine(null);
    setAdded(null);
    const what = name.trim();
    const all = [...steps, ...[...p.done].filter((s) => !steps.includes(s))];

    const outcome = await run(async () => {
      for (const step of steps) {
        if (!here()) return 'gone';
        if (p.unknown.has(step)) {
          // eslint-disable-next-line no-await-in-loop
          const was = await check(step);
          if (!here()) return 'gone';
          if (was === 'failed') {
            setBanner('Could not check what was saved. Try again.');
            return 'stopped';
          }
          p.unknown.delete(step);
          if (was) {
            p.done.add(step);
            continue;
          }
        }
        let res: Res;
        if (step === 'equipment') {
          const body = equipmentBody();
          // eslint-disable-next-line no-await-in-loop
          res = await (base === null ? createMachine(body as { name: string; ownership: Ownership }) : updateMachine(base.id, body));
        } else {
          const body: { rate: string; effective_from?: string } = { rate: rate.trim() };
          if (mode === 'add') body.effective_from = costFrom;
          else if (knownRate === null) body.effective_from = oneYearBefore(today);
          else if (costWhen === 'date') body.effective_from = costDate;
          p.sentCost = { rate: twoDecimals(rate), from: body.effective_from ?? null };
          // eslint-disable-next-line no-await-in-loop
          res = await addMachineRate((p.saved ?? machine)!.id, body);
        }
        if (!here() || res === null) return 'gone';
        if (res === undefined) p.unknown.add(step);
        const ok = step === 'equipment' && base !== null ? 200 : 201;
        if (res?.status !== ok) {
          refused(res, step);
          return 'stopped';
        }
        p.done.add(step);
        if (step === 'equipment') p.saved = res.data as Machine;
        else p.costAnswer = { rate: res.data?.rate, effective_from: res.data?.effective_from };
      }
      return 'done';
    });

    if (outcome === 'gone' || outcome === 'busy' || !alive.current) return;
    const saved = p.saved ?? machine;
    if (outcome === 'done') {
      onSaved({ machine: saved as Machine, cost: p.costAnswer, complete: true });
      if (mode === 'add') {
        setName('');
        setRate('');
        setOwnership('owned');
        setStatus('available');
        setCostFrom(oneYearBefore(today));
        setMore(false);
        progress.current = freshProgress();
        setAdded(`${what} is added.`);
        nameRef.current?.focus();
      }
      return;
    }
    setLine(savedLine(all, what));
    if (all.some((s) => p.done.has(s)) && saved) onSaved({ machine: saved, cost: p.costAnswer, complete: false });
  };

  const ro = busy;
  const statusField = (
    <Field label="Status" error={fields.status}>
      {(p) => (
        <select {...p} className={fieldCls} value={status} onChange={(e) => !ro && setStatus(e.target.value as MachineStatus)}>
          {MACHINE_STATUS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  return (
    <div className="rounded-lg border-2 border-[var(--color-primary)] bg-white p-4">
      {mode === 'add' && <h3 className="mb-3 text-sm font-semibold text-gray-900">Add equipment</h3>}
      <form
        ref={formRef}
        onSubmit={submit}
        {...(mode === 'edit' && nameId ? { 'aria-labelledby': `${wordsId} ${nameId}` } : { 'aria-label': 'Add equipment' })}
        className="grid gap-3 sm:grid-cols-3"
      >
        {mode === 'edit' && <Hidden id={wordsId}>Edit</Hidden>}
        <Field label="Name" error={fields.name}>
          {(p) => <input {...p} ref={nameRef} type="text" autoComplete="off" className={fieldCls} value={name} readOnly={ro} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Owned or rented" error={fields.ownership}>
          {(p) => (
            <select {...p} className={fieldCls} value={ownership} onChange={(e) => !ro && setOwnership(e.target.value as Ownership)}>
              {OWNERSHIP.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Cost per hour" error={fields.cost} hint={ownership === 'rented' ? RENTED_NOTE : OWNED_NOTE}>
          {(p) => (
            <input
              {...p}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={`${fieldCls} text-right tabular-nums`}
              value={rate}
              readOnly={ro}
              onChange={(e) => setRate(e.target.value)}
            />
          )}
        </Field>
        {mode === 'edit' && statusField}
        {mode === 'edit' && knownRate !== null && costChanged && (
          <fieldset className="sm:col-span-3">
            <legend className="text-sm font-medium text-gray-700">The new cost counts from</legend>
            <div className="mt-1 flex flex-wrap items-center gap-x-4">
              <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
                <input type="radio" name={`${moreId}-when`} checked={costWhen === 'today'} onChange={() => !ro && setCostWhen('today')} />
                From today
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
                <input type="radio" name={`${moreId}-when`} checked={costWhen === 'date'} onChange={() => !ro && setCostWhen('date')} />
                Another date
              </label>
              {costWhen === 'date' && (
                <Field label="Date" error={fields.costDate}>
                  {(p) => <input {...p} type="date" className={fieldCls} value={costDate} readOnly={ro} onChange={(e) => setCostDate(e.target.value)} />}
                </Field>
              )}
            </div>
          </fieldset>
        )}
        <div className="sm:col-span-3">
          <button type="button" className={button2Cls} aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)}>
            More
          </button>
          {mode === 'add' && more && (
            <div id={moreId} className="mt-3 grid gap-3 sm:grid-cols-3">
              {statusField}
              <Field label="The cost counts from" error={fields.costFrom} hint={FIRST_COST_HINT}>
                {(p) => <input {...p} type="date" className={fieldCls} value={costFrom} readOnly={ro} onChange={(e) => setCostFrom(e.target.value)} />}
              </Field>
            </div>
          )}
        </div>
        <div className="sm:col-span-3">
          <div ref={bannerRef} tabIndex={-1}>
            <Banner text={banner} className="mb-3" />
          </div>
          {line && (
            <p role="status" className="mb-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {line}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {/* R-14: never `disabled` while sending, so the focus stays. */}
            <button type="submit" className={buttonCls} aria-disabled={busy || !name.trim() || pending.length === 0}>
              {mode === 'add' ? 'Add the equipment' : 'Save'}
            </button>
            {onCancel && (
              <button type="button" className={button2Cls} onClick={() => !busy && onCancel()}>
                Cancel
              </button>
            )}
          </div>
          {added && (
            <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {added}
            </p>
          )}
        </div>
      </form>
      {/* Editing, "More" holds the older costs and the other names: the
          other names have their own form, which may not stand inside the box's. */}
      {mode === 'edit' && more && machine && nameId && (
        <div id={moreId} className="mt-4 space-y-6 border-t border-gray-100 pt-4">
          <CostHistory url={machineRatesUrl(machine.id)} />
          <OtherNames machine={machine} nameId={nameId} onChanged={() => onSaved({ machine, cost: null, complete: false })} />
        </div>
      )}
    </div>
  );
};

// ── Other names ──────────────────────────────────────────────────────────────
const OtherNames: FC<{ machine: Machine; nameId: string; onChanged: () => void }> = ({ machine, nameId, onChanged }) => {
  const namesOfId = useId();
  const addForId = useId();
  const removeId = useId();
  const aliasIdBase = useId();
  const [alias, setAlias] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!alias.trim()) return;
    setFieldError(undefined);
    setBanner(null);
    const res = await run(() => addMachineAlias(machine.id, alias.trim()));
    if (res === 'busy') return;
    if (res?.status === 201) {
      setAlias('');
      onChanged();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not add this other name.', ['alias']);
    // A refusal about the name typed (taken, the name of a piece of
    // equipment) stands under it; any other (the limit) in the banner.
    setFieldError(refusal.fields.alias);
    setBanner(refusal.banner);
  };

  const remove = async (aliasId: string) => {
    setBanner(null);
    const res = await run(() => deleteMachineAlias(machine.id, aliasId));
    if (res === 'busy') return;
    if (res?.status === 204) {
      onChanged();
      return;
    }
    setBanner(readSetupRefusal(res, 'Could not remove this other name.').banner);
  };

  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-900">Other names</h4>
      <Hidden id={namesOfId}>Other names of</Hidden>
      <Hidden id={addForId}>Add another name for</Hidden>
      <Hidden id={removeId}>Remove the other name</Hidden>
      <p className="text-xs text-gray-600">The names your estimate file may use for this equipment.</p>
      {machine.aliases.length > 0 && (
        <ul aria-labelledby={`${namesOfId} ${nameId}`} className="mt-2 flex flex-wrap gap-2">
          {machine.aliases.map((a) => (
            <li key={a.id} className="flex items-center gap-1 rounded-full bg-gray-100 pl-3 text-sm text-gray-800">
              <span id={`${aliasIdBase}-${a.id}`}>{a.alias}</span>
              <button
                type="button"
                className="min-h-11 min-w-11 rounded-full px-2 text-gray-500 hover:text-gray-900"
                aria-labelledby={`${removeId} ${aliasIdBase}-${a.id}`}
                aria-disabled={busy}
                onClick={() => !busy && void remove(a.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <Banner text={banner} />
      <form onSubmit={add} aria-labelledby={`${addForId} ${nameId}`} className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Another name" error={fieldError}>
          {(p) => <input {...p} type="text" className={fieldCls} value={alias} readOnly={busy} onChange={(e) => setAlias(e.target.value)} />}
        </Field>
        <button type="submit" className={button2Cls} aria-disabled={busy || !alias.trim()}>
          Add the name
        </button>
      </form>
    </div>
  );
};

// ── A row ────────────────────────────────────────────────────────────────────
const EquipmentRow: FC<{
  machine: Machine;
  cost: RowCost;
  editing: boolean;
  saved: string | null;
  onRetry: () => void;
  onEdit: () => void;
  renderBox: (nameId: string) => ReactNode;
}> = ({ machine, cost, editing, saved, onRetry, onEdit, renderBox }) => {
  const nameId = useId();
  const editId = useId();
  return (
    <li id={equipmentAnchor(machine.id)} className="scroll-mt-4 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-700" data-row-line="">
          <span id={nameId} className="break-words font-medium text-gray-900">
            {machine.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>{label(OWNERSHIP, machine.ownership)}</span>
          <span aria-hidden="true">·</span>
          <CostLine cost={cost} nameId={nameId} onRetry={onRetry} />
          <span aria-hidden="true">·</span>
          <StatusWords status={machine.status} />
        </p>
        {!editing && (
          <button id={editId} type="button" className={button2Cls} aria-expanded={false} aria-labelledby={`${editId} ${nameId}`} onClick={onEdit} data-edit={machine.id}>
            Edit
          </button>
        )}
      </div>
      {saved && !editing && (
        <p role="status" className="mt-2 text-sm text-emerald-700">
          {saved}
        </p>
      )}
      {editing && <div className="mt-3">{renderBox(nameId)}</div>}
    </li>
  );
};

// ── The section ──────────────────────────────────────────────────────────────
export const MachinesSection: FC<{ machines: ListState<Machine>; costs: RowCosts; today: string }> = ({ machines, costs, today }) => {
  const [editId, setEditId] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; words: string } | null>(null);
  // The server's answer for a piece just saved stands until the list is read again.
  const [fresh, setFresh] = useState<{ items: Machine[]; map: Record<string, Machine> }>({ items: machines.items, map: {} });
  const freshMap = fresh.items === machines.items ? fresh.map : {};
  const keep = (answer: Machine) =>
    setFresh((prev) => ({ items: machines.items, map: { ...(prev.items === machines.items ? prev.map : {}), [answer.id]: answer } }));
  const focusRow = (id: string) => {
    window.setTimeout(() => document.querySelector<HTMLButtonElement>(`[data-edit="${id}"]`)?.focus(), 0);
  };
  const shown = machines.items.map((listed) => freshMap[listed.id] ?? listed);
  return (
    <SetupSection id="machines" title="Equipment" intro="Your own equipment and the equipment you rent.">
      {/* D-4: a list that failed shows no empty line and offers to read it again. */}
      {machines.error ? (
        <div className="mb-3">
          <Banner text={machines.error} className="" />
          <TryAgainList words="the list of equipment" onRetry={machines.refetch} />
        </div>
      ) : machines.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-600">No equipment yet.</p>
      ) : (
        <ul aria-label="Equipment" className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
          {shown.map((machine) => (
            <EquipmentRow
              key={machine.id}
              machine={machine}
              cost={costs.costOf(machine.id)}
              editing={editId === machine.id}
              saved={saved?.id === machine.id ? saved.words : null}
              onRetry={() => costs.retry(machine.id)}
              onEdit={() => {
                setSaved(null);
                setEditId(machine.id);
              }}
              renderBox={(nameId) => (
                <EquipmentBox
                  key={`${machine.id}-${costs.costOf(machine.id).state}`}
                  mode="edit"
                  machine={machine}
                  cost={costs.costOf(machine.id)}
                  machines={machines.items}
                  today={today}
                  nameId={nameId}
                  onSaved={({ machine: answer, cost, complete }) => {
                    keep(answer);
                    if (cost) afterCostSaved(costs, machine.id, cost, today);
                    machines.refetch();
                    if (complete) {
                      setEditId(null);
                      setSaved({ id: machine.id, words: `${answer.name} is saved.` });
                      focusRow(machine.id);
                    }
                  }}
                  onCancel={() => {
                    setEditId(null);
                    focusRow(machine.id);
                  }}
                />
              )}
            />
          ))}
        </ul>
      )}
      {!machines.error && machines.count > machines.items.length && (
        <p className="mt-3 text-sm text-amber-800">{`Only the first ${machines.items.length} of ${machines.count} pieces of equipment are listed here.`}</p>
      )}
      <div className="mt-4">
        <EquipmentBox
          mode="add"
          machine={null}
          cost={null}
          machines={machines.items}
          today={today}
          onSaved={({ machine, cost }) => {
            // The screen knows this row's cost from its own write: no read.
            costs.setKnown(machine.id, cost && cost.effective_from <= today ? cost.rate : null);
            machines.refetch();
          }}
        />
      </div>
    </SetupSection>
  );
};
