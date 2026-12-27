// Construction setup → Work types and Areas (CON-1 screens). Work types: a
// name and an optional code. Areas: letters and a name; the letters start the
// job numbers and cannot be changed later (the server refuses it).
import { useId, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  createArea,
  createWorkType,
  updateArea,
  updateWorkType,
  type Area,
  type ListState,
  type WorkType,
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
  useOneWrite,
} from './parts';

type Res = { status?: number; data?: unknown } | null;

// One row: its words, an inline change, archive or bring back.
const Row: FC<{
  title: string;
  subtitle?: string;
  active: boolean;
  editLabel: string;
  renderEdit: (close: () => void, titleId: string) => ReactNode;
  onActive: (active: boolean) => Promise<Res | 'busy'>;
}> = ({ title, subtitle, active, editLabel, renderEdit, onActive }) => {
  const [editing, setEditing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const editId = useId();
  const activeId = useId();
  const toggle = async () => {
    setBanner(null);
    setBusy(true);
    const res = await onActive(!active);
    setBusy(false);
    if (res === 'busy' || res?.status === 200) return;
    setBanner(readSetupRefusal(res, 'Could not save this change.').banner);
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 break-words text-sm font-medium text-gray-900">
            <span id={titleId}>{title}</span>
            {!active && <StatusBadge>Archived</StatusBadge>}
          </p>
          {subtitle && <p className="text-xs text-gray-600">{subtitle}</p>}
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <button id={editId} type="button" className={button2Cls} aria-labelledby={`${editId} ${titleId}`} onClick={() => setEditing(true)}>
              {editLabel}
            </button>
            <button
              id={activeId}
              type="button"
              className={button2Cls}
              aria-labelledby={`${activeId} ${titleId}`}
              disabled={busy}
              onClick={() => void toggle()}
            >
              {active ? 'Archive' : 'Bring back'}
            </button>
          </div>
        )}
      </div>
      {editing && <div className="mt-2">{renderEdit(() => setEditing(false), titleId)}</div>}
      <Banner text={banner} />
    </li>
  );
};

// ── Work types ───────────────────────────────────────────────────────────────
const WorkTypeForm: FC<{ workType: WorkType | null; titleId?: string; onSaved: () => void; onClose?: () => void }> = ({
  workType,
  titleId,
  onSaved,
  onClose,
}) => {
  const wordsId = useId();
  const [name, setName] = useState(workType?.name ?? '');
  const [code, setCode] = useState(workType?.code ?? '');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();

  const body = () => {
    if (!workType) return code.trim() ? { name: name.trim(), code: code.trim() } : { name: name.trim() };
    const out: { name?: string; code?: string } = {};
    if (name.trim() !== workType.name) out.name = name.trim();
    if (code.trim() !== workType.code) out.code = code.trim();
    return out;
  };
  const changed = Object.keys(body()).length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !changed) return;
    setFields({});
    setBanner(null);
    const sent = body();
    const res = await run(() => (workType ? updateWorkType(workType.id, sent) : createWorkType(sent as { name: string })));
    if (res === 'busy') return;
    if (res?.status === (workType ? 200 : 201)) {
      if (!workType) {
        setName('');
        setCode('');
      }
      onSaved();
      onClose?.();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save this work type.', ['name', 'code']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  return (
    <form
      onSubmit={submit}
      {...(workType && titleId ? { 'aria-labelledby': `${wordsId} ${titleId}` } : { 'aria-label': 'Add a work type' })}
      className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end"
    >
      {workType && <Hidden id={wordsId}>Change</Hidden>}
      <Field label={workType ? 'Name' : 'New work type'} error={fields.name}>
        {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Code (if you use one)" error={fields.code}>
        {(p) => <input {...p} type="text" className={fieldCls} value={code} disabled={busy} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={workType ? button2Cls : buttonCls} disabled={busy || !name.trim() || !changed}>
          {workType ? 'Save' : 'Add'}
        </button>
        {onClose && (
          <button type="button" className={button2Cls} disabled={busy} onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
      <Banner text={banner} className="sm:col-span-3" />
    </form>
  );
};

export const WorkTypesSection: FC<{ workTypes: ListState<WorkType> }> = ({ workTypes }) => {
  const { run } = useOneWrite();
  return (
    <SetupSection id="work-types" title="Work types" intro="The kinds of work you do, such as paving, grading or concrete.">
      {/* D-4: a list that failed shows no empty line and offers to read it again. */}
      {workTypes.error ? (
        <div className="mb-3">
          <Banner text={workTypes.error} className="" />
          <TryAgainList words="the list of work types" onRetry={workTypes.refetch} />
        </div>
      ) : workTypes.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : workTypes.items.length === 0 ? (
        <p className="text-sm text-gray-600">No work type yet.</p>
      ) : (
        <ul aria-label="Work types" className="divide-y divide-gray-50">
          {workTypes.items.map((w) => (
            <Row
              key={w.id}
              title={w.name}
              subtitle={w.code ? `Code ${w.code}` : undefined}
              active={w.active}
              editLabel="Change"
              renderEdit={(close, titleId) => <WorkTypeForm workType={w} titleId={titleId} onSaved={workTypes.refetch} onClose={close} />}
              onActive={async (active) => {
                const res = await run(() => updateWorkType(w.id, { active }));
                if (res !== 'busy' && res?.status === 200) workTypes.refetch();
                return res as Res | 'busy';
              }}
            />
          ))}
        </ul>
      )}
      <div className="mt-4">
        <WorkTypeForm workType={null} onSaved={workTypes.refetch} />
      </div>
    </SetupSection>
  );
};

// ── Areas ────────────────────────────────────────────────────────────────────
export const AREA_NOTE = "The letters start your job numbers: GVA-01.27. They can't be changed later.";

const AreaAdd: FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setFields({});
    setBanner(null);
    const res = await run(() => createArea({ code: code.trim(), name: name.trim() }));
    if (res === 'busy') return;
    if (res?.status === 201) {
      setCode('');
      setName('');
      onSaved();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not add the area.', ['code', 'name']);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };
  return (
    <form onSubmit={submit} aria-label="Add an area" className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <Field label="Letters" error={fields.code} hint="1 to 6 letters">
        {(p) => (
          <input {...p} type="text" maxLength={6} className={`${fieldCls} uppercase`} value={code} disabled={busy} onChange={(e) => setCode(e.target.value)} />
        )}
      </Field>
      <Field label="Area name" error={fields.name}>
        {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <button type="submit" className={buttonCls} disabled={busy || !code.trim() || !name.trim()}>
        Add
      </button>
      <Banner text={banner} className="sm:col-span-3" />
    </form>
  );
};

const AreaRename: FC<{ area: Area; titleId: string; onSaved: () => void; onClose: () => void }> = ({ area, titleId, onSaved, onClose }) => {
  const wordsId = useId();
  const [name, setName] = useState(area.name);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || name.trim() === area.name) return;
    setFieldError(undefined);
    setBanner(null);
    const res = await run(() => updateArea(area.id, { name: name.trim() }));
    if (res === 'busy') return;
    if (res?.status === 200) {
      onSaved();
      onClose();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not rename the area.', ['name']);
    setFieldError(refusal.fields.name);
    setBanner(refusal.banner);
  };
  return (
    <form onSubmit={submit} aria-labelledby={`${wordsId} ${titleId}`} className="flex flex-wrap items-end gap-2">
      <Hidden id={wordsId}>Rename</Hidden>
      <Field label="Area name" error={fieldError}>
        {(p) => <input {...p} type="text" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <button type="submit" className={button2Cls} disabled={busy || !name.trim() || name.trim() === area.name}>
        Save
      </button>
      <button type="button" className={button2Cls} disabled={busy} onClick={onClose}>
        Cancel
      </button>
      <Banner text={banner} className="w-full" />
    </form>
  );
};

export const AreasSection: FC<{ areas: ListState<Area> }> = ({ areas }) => {
  const { run } = useOneWrite();
  return (
    <SetupSection id="areas" title="Areas" intro={AREA_NOTE}>
      {/* D-4: a list that failed shows no empty line and offers to read it again. */}
      {areas.error ? (
        <div className="mb-3">
          <Banner text={areas.error} className="" />
          <TryAgainList words="the list of areas" onRetry={areas.refetch} />
        </div>
      ) : areas.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : areas.items.length === 0 ? (
        <p className="text-sm text-gray-600">No area yet.</p>
      ) : (
        <ul aria-label="Areas" className="divide-y divide-gray-50">
          {areas.items.map((a) => (
            <Row
              key={a.id}
              title={`${a.code} · ${a.name}`}
              active={a.active}
              editLabel="Rename"
              renderEdit={(close, titleId) => <AreaRename area={a} titleId={titleId} onSaved={areas.refetch} onClose={close} />}
              onActive={async (active) => {
                const res = await run(() => updateArea(a.id, { active }));
                if (res !== 'busy' && res?.status === 200) areas.refetch();
                return res as Res | 'busy';
              }}
            />
          ))}
        </ul>
      )}
      <div className="mt-4">
        <AreaAdd onSaved={areas.refetch} />
      </div>
    </SetupSection>
  );
};
