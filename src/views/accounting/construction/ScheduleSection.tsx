// Construction setup → Schedule (CON-8c; AM-571 4, AM-573 6): how the company
// plans its crews, and the days it does not work. Drawn only when the
// settings answer says plan_by (a server with the schedule). A press on "By
// the day" or "By the hour" saves at once; a day off is a day and a name.
import { useId, useState, type FC, type FormEvent } from 'react';
import api from '@/utils/api';
import { CONSTRUCTION_SETTINGS_URL, useConstructionList, type ConstructionSettings, type PlanBy, type SettingsPayload } from '@/hooks/useConstructionSetup';
import { DAYS_OFF_URL, addDayOff, takeOutDayOff, type DayOff } from '@/hooks/useSchedule';
import { S_BY_DAY, S_BY_HOUR, S_NO_ANSWER, S_PLAN_FAILED, S_PLAN_HINT, S_PLAN_QUESTION, listDayOf } from '@/views/accounting/schedule/texts';
import { Banner, button2Cls, buttonCls, Field, fieldCls, readSetupRefusal, SetupSection, TryAgainList, useFocusFirstError, useOneWrite } from './parts';

type Res = { status?: number; data?: any } | null | undefined;

export const DAYS_OFF_TITLE = 'Days you do not work';
export const SCHEDULE_SAVED = 'Saved.';
const CODE_FIELD: Record<string, string> = { day_off_taken: 'day' };
const PLANS: { value: PlanBy; words: string }[] = [
  { value: 'day', words: S_BY_DAY },
  { value: 'hour', words: S_BY_HOUR },
];

// No answer came: the server may have it all the same (R-6). The settings are
// read again only when the line is up: a failed read would take the whole
// set-up away, with what is half typed in it.
const readAgain = async (refetch: () => void) => {
  try {
    const res: Res = await api.get(CONSTRUCTION_SETTINGS_URL);
    if (res?.status === 200) refetch();
  } catch {
    // Still down: what is shown stays, and the words say that no answer came.
  }
};

const PlanBySetting: FC<{ settings: ConstructionSettings; save: (payload: SettingsPayload) => Promise<Res>; refetch: () => void }> = ({ settings, save, refetch }) => {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // What was pressed shows at once; a refusal puts the server's answer back.
  const [pressed, setPressed] = useState<PlanBy | null>(null);
  const { busy, run } = useOneWrite();
  const name = useId();
  const hint = useId();
  const choose = async (plan_by: PlanBy) => {
    if (busy || plan_by === settings.plan_by) return;
    setError(null);
    setSaved(false);
    setPressed(plan_by);
    const res = await run(() => save({ plan_by }));
    setPressed(null);
    if (res === 'busy') return;
    if (res?.status === 200) {
      setSaved(true);
      return;
    }
    if (!res) {
      setError(S_NO_ANSWER);
      void readAgain(refetch);
      return;
    }
    const refusal = readSetupRefusal(res, S_PLAN_FAILED, ['plan_by']);
    setError(refusal.fields.plan_by ?? refusal.banner ?? S_PLAN_FAILED);
  };
  const shown = pressed ?? settings.plan_by;
  return (
    <fieldset aria-describedby={hint}>
      <legend className="text-base font-semibold text-gray-900">{S_PLAN_QUESTION}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {PLANS.map((p) => (
          <label
            key={p.value}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-[var(--color-primary)] ${
              shown === p.value ? 'border-[var(--color-primary)] bg-blue-50 text-gray-900' : 'border-gray-200 bg-white text-gray-700'
            }`}
          >
            <input type="radio" name={name} value={p.value} checked={shown === p.value} aria-disabled={busy} onChange={() => void choose(p.value)} className="h-4 w-4" />
            {p.words}
          </label>
        ))}
      </div>
      <p id={hint} className="mt-2 text-xs text-gray-600">
        {S_PLAN_HINT}
      </p>
      {saved && (
        <p role="status" className="mt-2 text-sm font-medium text-emerald-700">
          {SCHEDULE_SAVED}
        </p>
      )}
      <Banner text={error} />
    </fieldset>
  );
};

const DayOffRow: FC<{ row: DayOff; today: string; busy: boolean; onTakeOut: () => void }> = ({ row, today, busy, onTakeOut }) => {
  const rowId = useId();
  const buttonId = useId();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span id={rowId} className="min-w-0 break-words text-sm text-gray-900">
        <span className="font-medium">{listDayOf(row.day, today)}</span> · {row.name}
      </span>
      <button id={buttonId} type="button" aria-labelledby={`${buttonId} ${rowId}`} aria-disabled={busy} className={button2Cls} onClick={() => !busy && onTakeOut()}>
        Take out
      </button>
    </li>
  );
};

const DaysOff: FC<{ today: string }> = ({ today }) => {
  const list = useConstructionList<DayOff>(DAYS_OFF_URL);
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [earlier, setEarlier] = useState(false);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const past = list.items.filter((d) => d.day < today);
  const shown = earlier ? list.items : list.items.filter((d) => d.day >= today);

  const refuse = (res: Res, fallback: string) => {
    const field = CODE_FIELD[res?.data?.code as string];
    if (!res) setBanner(S_NO_ANSWER);
    else if (field) setFields({ [field]: res.data.detail });
    else {
      const refusal = readSetupRefusal(res, fallback, ['day', 'name']);
      setFields(refusal.fields);
      setBanner(refusal.banner);
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !day || !name.trim()) return;
    setFields({});
    setBanner(null);
    const res = (await run(() => addDayOff({ day, name: name.trim() }) as Promise<Res>)) as Res | 'busy';
    if (res === 'busy') return;
    if (res?.status === 201) {
      setDay('');
      setName('');
    } else refuse(res, 'Could not add this day.');
    // After a refusal or no answer the list says what is true.
    list.refetch();
  };
  const takeOut = async (row: DayOff) => {
    setFields({});
    setBanner(null);
    const res = (await run(() => takeOutDayOff(row.id) as Promise<Res>)) as Res | 'busy';
    if (res === 'busy') return;
    // 404: somebody took it out already, which is what was asked.
    if (res?.status !== 204 && res?.status !== 404) refuse(res, 'Could not take this day out.');
    list.refetch();
  };
  const off = busy || !day || !name.trim();
  return (
    <div className="mt-6 border-t border-gray-100 pt-5">
      <h3 id="days-off-title" className="text-base font-semibold text-gray-900">
        {DAYS_OFF_TITLE}
      </h3>
      {list.error ? (
        <div className="mt-2">
          <Banner text={list.error} className="" />
          <TryAgainList words="the days you do not work" onRetry={list.refetch} />
        </div>
      ) : list.isLoading ? (
        <p className="mt-2 text-sm text-gray-500">Loading…</p>
      ) : (
        <>
          {shown.length === 0 && <p className="mt-2 text-sm text-gray-600">No day yet.</p>}
          <ul aria-labelledby="days-off-title" className="mt-1 divide-y divide-gray-50">
            {shown.map((row) => (
              <DayOffRow key={row.id} row={row} today={today} busy={busy} onTakeOut={() => void takeOut(row)} />
            ))}
          </ul>
          {past.length > 0 && !earlier && (
            <button type="button" className={`${button2Cls} mt-1`} onClick={() => setEarlier(true)}>
              Show {past.length} earlier
            </button>
          )}
        </>
      )}
      <form ref={formRef} noValidate onSubmit={submit} aria-label="Add a day you do not work" className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-start">
        <Field label="Day" error={fields.day}>
          {(p) => <input {...p} type="date" className={fieldCls} value={day} aria-disabled={busy} onChange={(e) => !busy && setDay(e.target.value)} />}
        </Field>
        <Field label="Name" error={fields.name}>
          {(p) => <input {...p} type="text" maxLength={80} placeholder="Family Day" className={fieldCls} value={name} aria-disabled={busy} onChange={(e) => !busy && setName(e.target.value)} />}
        </Field>
        <button type="submit" className={`${buttonCls} sm:mt-6`} aria-disabled={off}>
          Add
        </button>
        <Banner text={banner} className="sm:col-span-3" />
      </form>
    </div>
  );
};

export const ScheduleSection: FC<{ settings: ConstructionSettings; save: (payload: SettingsPayload) => Promise<Res>; refetch: () => void; today: string }> = ({ settings, save, refetch, today }) => (
  <SetupSection id="schedule" title="Schedule">
    <PlanBySetting settings={settings} save={save} refetch={refetch} />
    <DaysOff today={today} />
  </SetupSection>
);
