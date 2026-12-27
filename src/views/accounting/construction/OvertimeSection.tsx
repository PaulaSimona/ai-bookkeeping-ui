// Construction setup → Overtime (CON-1 screens). The five numbers with their
// defaults, and one worked example that follows the numbers as they are
// typed. Hours and multipliers are read as strings (hundredths), never as
// floats. A 409 settings_changed reads the settings again and keeps what was
// typed.
import { useState, type FC, type FormEvent } from 'react';
import {
  OVERTIME_DEFAULTS,
  OVERTIME_FIELDS,
  type ConstructionSettings,
  type OvertimeField,
  type SettingsPayload,
} from '@/hooks/useConstructionSetup';
import {
  Banner,
  buttonCls,
  Field,
  fieldCls,
  fromHundredths,
  readSetupRefusal,
  SetupSection,
  toHundredths,
  useFocusFirstError,
  useOneWrite,
} from './parts';

export const OVERTIME_LABELS: Record<OvertimeField, string> = {
  ot_multiplier: 'Overtime pay, times the regular rate',
  dt_multiplier: 'Double-time pay, times the regular rate',
  ot_after_day_hours: 'Overtime after this many hours in a day',
  dt_after_day_hours: 'Double time after this many hours in a day',
  ot_after_week_hours: 'Overtime after this many hours in a week',
};
export const WEEKLY_NOTE = 'The weekly limit is saved. Hours are not counted by week yet.';

const hours = (h: number) => `${fromHundredths(h)} ${h === 100 ? 'hour' : 'hours'}`;

// "A 13-hour day is paid as 8 hours at the regular rate, 4 hours at 1.5 times
// the rate and 1 hour at 2 times the rate." Null when the numbers do not make
// a day (not numbers, or overtime after double time, or above 24 hours).
export const overtimeExample = (values: Record<OvertimeField, string>): string | null => {
  const otAfter = toHundredths(values.ot_after_day_hours);
  const dtAfter = toHundredths(values.dt_after_day_hours);
  const otTimes = toHundredths(values.ot_multiplier);
  const dtTimes = toHundredths(values.dt_multiplier);
  if (otAfter === null || dtAfter === null || otTimes === null || dtTimes === null) return null;
  if (otAfter <= 0 || dtAfter < otAfter || dtAfter > 2400) return null;
  const day = Math.min(dtAfter + 100, 2400);
  const regular = Math.min(day, otAfter);
  const overtime = Math.min(day, dtAfter) - otAfter;
  const doubleTime = day - dtAfter;
  // AM-482 B 7: a multiplier of 1 is "the regular rate", never "1 times the
  // rate"; "an" before 8, 11 and 18 ("An 11.5-hour day").
  const at = (times: number) => (times === 100 ? 'the regular rate' : `${fromHundredths(times)} times the rate`);
  const parts = [`${hours(regular)} at the regular rate`];
  if (overtime > 0) parts.push(`${hours(overtime)} at ${at(otTimes)}`);
  if (doubleTime > 0) parts.push(`${hours(doubleTime)} at ${at(dtTimes)}`);
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  const dayWords = fromHundredths(day);
  const article = /^(8|11|18)(\.|$)/.test(dayWords) ? 'An' : 'A';
  return `${article} ${dayWords}-hour day is paid as ${list}.`;
};

export const OvertimeSection: FC<{
  settings: ConstructionSettings;
  save: (payload: SettingsPayload) => Promise<{ status?: number; data?: unknown } | null>;
  refetch: () => void;
}> = ({ settings, save, refetch }) => {
  const [draft, setDraft] = useState<Partial<Record<OvertimeField, string>>>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);

  const shown = Object.fromEntries(
    OVERTIME_FIELDS.map((f) => [f, draft[f] ?? settings[f]]),
  ) as Record<OvertimeField, string>;
  const payload: SettingsPayload = {};
  for (const f of OVERTIME_FIELDS) {
    if (draft[f] !== undefined && draft[f]!.trim() !== settings[f]) payload[f] = draft[f]!.trim();
  }
  const changed = Object.keys(payload).length > 0;
  const example = overtimeExample(shown);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed) return;
    setFields({});
    setBanner(null);
    setSaved(null);
    const res = await run(() => save(payload));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setDraft({});
      setSaved('The overtime numbers are saved.');
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save the overtime numbers.', [...OVERTIME_FIELDS]);
    setFields(refusal.fields);
    setBanner(refusal.banner);
    // Another change was saved meanwhile: read again; what was typed stays.
    if (refusal.code === 'settings_changed') refetch();
  };

  return (
    <SetupSection id="overtime" title="Overtime" intro="When overtime and double time start, and what they pay.">
      <form ref={formRef} onSubmit={submit} aria-label="Overtime numbers" className="grid gap-4 sm:grid-cols-2">
        {OVERTIME_FIELDS.map((f) => (
          <Field
            key={f}
            label={OVERTIME_LABELS[f]}
            error={fields[f]}
            hint={f === 'ot_after_week_hours' ? `Default: ${OVERTIME_DEFAULTS[f]}. ${WEEKLY_NOTE}` : `Default: ${OVERTIME_DEFAULTS[f]}`}
          >
            {(p) => (
              <input
                {...p}
                type="text"
                inputMode="decimal"
                className={`${fieldCls} text-right tabular-nums`}
                value={shown[f]}
                disabled={busy}
                onChange={(e) => {
                  setSaved(null);
                  setDraft((d) => ({ ...d, [f]: e.target.value }));
                }}
              />
            )}
          </Field>
        ))}
        <div className="sm:col-span-2">
          <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700" aria-live="polite">
            {example ?? 'Put the numbers right to see an example.'}
          </p>
          <Banner text={banner} />
          <button type="submit" className={`${buttonCls} mt-3`} disabled={busy || !changed}>
            Save the overtime numbers
          </button>
          {saved && (
            <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {saved}
            </p>
          )}
        </div>
      </form>
    </SetupSection>
  );
};
