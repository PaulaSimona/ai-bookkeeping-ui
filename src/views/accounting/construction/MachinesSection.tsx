// Construction setup → Machines (CON-1 screens). Name, owned or rented,
// status, cost per hour (0 is allowed), and other names: the names an
// estimate file may use. A rented machine says that in a job it costs its
// bill, and that this rate is for estimates.
import { useId, useState, type FC, type FormEvent } from 'react';
import {
  addMachineAlias,
  addMachineRate,
  createMachine,
  deleteMachineAlias,
  machineRatesUrl,
  updateMachine,
  useRates,
  type ListState,
  type Machine,
  type MachineStatus,
  type Ownership,
} from '@/hooks/useConstructionSetup';
import {
  Banner,
  button2Cls,
  buttonCls,
  Field,
  fieldCls,
  Hidden,
  readSetupRefusal,
  SetupSection,
  TryAgainList,
  useFocusFirstError,
  useOneWrite,
} from './parts';
import { RatesBlock, todayRateText } from './RatesBlock';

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

export const RENTED_NOTE = 'In a job, a rented machine costs its bill. This rate is for estimates.';
const OWNED_NOTE = 'What an hour of this machine costs you when it works on a job.';

// ── Name, owned or rented, status ────────────────────────────────────────────
const MachineForm: FC<{ machine: Machine | null; nameId?: string; onSaved: () => void }> = ({ machine, nameId, onSaved }) => {
  const [name, setName] = useState(machine?.name ?? '');
  const [ownership, setOwnership] = useState<Ownership>(machine?.ownership ?? 'owned');
  const [status, setStatus] = useState<MachineStatus>(machine?.status ?? 'available');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const wordsId = useId();

  const body = () => {
    if (!machine) return { name: name.trim(), ownership, status };
    const out: { name?: string; ownership?: Ownership; status?: MachineStatus } = {};
    if (name.trim() !== machine.name) out.name = name.trim();
    if (ownership !== machine.ownership) out.ownership = ownership;
    if (status !== machine.status) out.status = status;
    return out;
  };
  const changed = Object.keys(body()).length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !changed) return;
    setFields({});
    setBanner(null);
    const sent = body();
    const res = await run(() =>
      machine ? updateMachine(machine.id, sent) : createMachine(sent as { name: string; ownership: Ownership }),
    );
    if (res === 'busy') return;
    if (res?.status === (machine ? 200 : 201)) {
      if (!machine) setName('');
      onSaved();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save this machine.', ['name', 'ownership', 'status']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      {...(machine && nameId ? { 'aria-labelledby': `${wordsId} ${nameId}` } : { 'aria-label': 'Add a machine' })}
      className="grid gap-3 sm:grid-cols-3"
    >
      {machine && <Hidden id={wordsId}>Details of</Hidden>}
      <Field label="Name" error={fields.name}>
        {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Owned or rented" error={fields.ownership}>
        {(p) => (
          <select {...p} className={fieldCls} value={ownership} disabled={busy} onChange={(e) => setOwnership(e.target.value as Ownership)}>
            {OWNERSHIP.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Status" error={fields.status}>
        {(p) => (
          <select {...p} className={fieldCls} value={status} disabled={busy} onChange={(e) => setStatus(e.target.value as MachineStatus)}>
            {MACHINE_STATUS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="sm:col-span-3">
        <Banner text={banner} className="mb-2" />
        <button type="submit" className={machine ? button2Cls : buttonCls} disabled={busy || !name.trim() || !changed}>
          {machine ? 'Save' : 'Add the machine'}
        </button>
      </div>
    </form>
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
    // A refusal about the name typed (taken, a machine's name) stands under
    // it; any other (the limit) in the banner of this machine's names.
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
      <p className="text-xs text-gray-600">The names your estimate file may use for this machine.</p>
      {machine.aliases.length > 0 && (
        <ul aria-labelledby={`${namesOfId} ${nameId}`} className="mt-2 flex flex-wrap gap-2">
          {machine.aliases.map((a) => (
            <li key={a.id} className="flex items-center gap-1 rounded-full bg-gray-100 pl-3 text-sm text-gray-800">
              <span id={`${aliasIdBase}-${a.id}`}>{a.alias}</span>
              <button
                type="button"
                className="min-h-11 min-w-11 rounded-full px-2 text-gray-500 hover:text-gray-900"
                aria-labelledby={`${removeId} ${aliasIdBase}-${a.id}`}
                disabled={busy}
                onClick={() => void remove(a.id)}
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
          {(p) => <input {...p} type="text" className={fieldCls} value={alias} disabled={busy} onChange={(e) => setAlias(e.target.value)} />}
        </Field>
        <button type="submit" className={button2Cls} disabled={busy || !alias.trim()}>
          Add the name
        </button>
      </form>
    </div>
  );
};

// ── A machine ────────────────────────────────────────────────────────────────
const MachineRow: FC<{ machine: Machine; onChanged: () => void }> = ({ machine, onChanged }) => {
  const [open, setOpen] = useState(false);
  const { rates } = useRates(open ? null : machineRatesUrl(machine.id));
  const nameId = useId();
  const toggleId = useId();
  return (
    <li className="rounded-lg border border-gray-100 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p id={nameId} className="break-words font-medium text-gray-900">
            {machine.name}
          </p>
          <p className="text-sm text-gray-600">{`${label(OWNERSHIP, machine.ownership)} · ${label(MACHINE_STATUS, machine.status)}`}</p>
          {!open && <p className="text-sm tabular-nums text-gray-900">{rates ? todayRateText(rates) : ' '}</p>}
        </div>
        <button
          id={toggleId}
          type="button"
          className={button2Cls}
          aria-expanded={open}
          aria-labelledby={`${toggleId} ${nameId}`}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Close' : 'Open'}
        </button>
      </div>
      {open && (
        <div className="mt-4 space-y-6 border-t border-gray-100 pt-4">
          <MachineForm key={`${machine.name}-${machine.ownership}-${machine.status}`} machine={machine} nameId={nameId} onSaved={onChanged} />
          <RatesBlock
            url={machineRatesUrl(machine.id)}
            subjectId={nameId}
            addRate={(body) => addMachineRate(machine.id, body)}
            note={machine.ownership === 'rented' ? RENTED_NOTE : OWNED_NOTE}
          />
          <OtherNames machine={machine} nameId={nameId} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
};

export const MachinesSection: FC<{ machines: ListState<Machine> }> = ({ machines }) => (
  <SetupSection id="machines" title="Machines" intro="Your own machines and the ones you rent.">
    {/* D-4: a list that failed shows no empty line and offers to read it again. */}
    {machines.error ? (
      <div className="mb-3">
        <Banner text={machines.error} className="" />
        <TryAgainList words="the list of machines" onRetry={machines.refetch} />
      </div>
    ) : machines.isLoading ? (
      <p className="text-sm text-gray-500">Loading…</p>
    ) : machines.items.length === 0 ? (
      <p className="text-sm text-gray-600">No machine yet.</p>
    ) : (
      <ul aria-label="Machines" className="space-y-3">
        {machines.items.map((machine) => (
          <MachineRow key={machine.id} machine={machine} onChanged={machines.refetch} />
        ))}
      </ul>
    )}
    {machines.count > machines.items.length && (
      <p className="mt-3 text-sm text-amber-800">{`Only the first ${machines.items.length} of ${machines.count} machines are listed here.`}</p>
    )}
    <div className="mt-4 rounded-lg border border-gray-100 p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-900">Add a machine</h3>
      <MachineForm machine={null} onSaved={machines.refetch} />
    </div>
  </SetupSection>
);
