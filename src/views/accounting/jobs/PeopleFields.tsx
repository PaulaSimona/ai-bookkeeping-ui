// CON-4U — the job's people and dates, the same fields in the acceptance and
// in the job's "Change": Start, Finish, Crew (active crews, each with the
// hour's cost as the setup shows it), the foreman from that crew,
// Superintendent and Project manager (people with that office role).
//
// CON-14d (AM-527 E, AM-535 S-3): a role's field is there only while an active
// person has that role, or the job holds somebody in it; its first choice is
// "You". For a role without its field one line says the owner has it ("You are
// the superintendent and the project manager." when neither field is there),
// with "Add somebody" (Settings → Construction → People), standing where the
// missing field or fields would stand (AM-536 A 1). Said only once the lists
// are read. "The project manager may see prices" is gone: never sent.
//
// In the acceptance a chosen crew brings its foreman; in the job's "Change"
// a new crew empties the foreman until he is chosen again (`crewBrings`).
// Names stand on the screen only: a control is named by its visible label.
import { Link } from 'react-router-dom';
import { type FC } from 'react';
import {
  AREAS_URL,
  CREWS_URL,
  PERSONS_URL,
  useConstructionList,
  type Area,
  type Crew,
  type Person,
} from '@/hooks/useConstructionSetup';
import type { JobPerson } from '@/hooks/useJobs';
import { Field, fieldCls, linkCls } from '@/views/accounting/construction/parts';
import { CONSTRUCTION_TAB_PATH } from '@/views/accounting/construction/ConstructionSetupPage';
import * as T from './texts';

export interface PeopleValues {
  start: string;
  finish: string;
  crewId: string;
  foremanId: string;
  superId: string;
  pmId: string;
}

export const useJobLists = (enabled: boolean) => {
  const crews = useConstructionList<Crew>(CREWS_URL, enabled);
  const persons = useConstructionList<Person>(PERSONS_URL, enabled);
  const areas = useConstructionList<Area>(AREAS_URL, enabled);
  return {
    crews: crews.items.filter((c) => c.active),
    persons: persons.items,
    areas: areas.items.filter((a) => a.active),
    isLoading: crews.isLoading || persons.isLoading || areas.isLoading,
    error: crews.error ?? persons.error ?? areas.error,
    refetch: () => {
      crews.refetch();
      persons.refetch();
      areas.refetch();
    },
  };
};
export type JobLists = ReturnType<typeof useJobLists>;

// The crew's own foreman (a member whose role is Foreman), else nobody.
export const foremanOf = (crew: Crew | undefined): string => crew?.members.find((m) => m.role === 'foreman')?.person_id ?? '';

const byRole = (persons: Person[], role: 'superintendent' | 'project_manager') =>
  persons.filter((p) => p.active && p.office_roles.includes(role));

export const PeopleFields: FC<{
  v: PeopleValues;
  onChange: (next: Partial<PeopleValues>) => void;
  lists: JobLists;
  fields: Record<string, string>;
  busy: boolean;
  crewBrings: 'foreman' | 'nobody';
  startRequired: boolean;
  // The job's own choices, kept on offer when a list no longer has them.
  keep?: { crew: { id: string; name: string } | null; foreman: JobPerson | null; superintendent: JobPerson | null; projectManager: JobPerson | null };
}> = ({ v, onChange, lists, fields, busy, crewBrings, startRequired, keep }) => {
  const crew = lists.crews.find((c) => c.id === v.crewId);
  const members = crew?.members ?? [];
  const supers = byRole(lists.persons, 'superintendent');
  const pms = byRole(lists.persons, 'project_manager');
  const keepCrew = keep?.crew && keep.crew.id === v.crewId && !crew ? keep.crew : null;
  const keepForeman = keep?.foreman && keep.foreman.id === v.foremanId && !members.some((m) => m.person_id === v.foremanId) ? keep.foreman : null;
  const keepSuper = keep?.superintendent && keep.superintendent.id === v.superId && !supers.some((p) => p.id === v.superId) ? keep.superintendent : null;
  const keepPm = keep?.projectManager && keep.projectManager.id === v.pmId && !pms.some((p) => p.id === v.pmId) ? keep.projectManager : null;
  const showSuper = supers.length > 0 || !!keep?.superintendent;
  const showPm = pms.length > 0 || !!keep?.projectManager;
  const known = !lists.isLoading && !lists.error;
  // The line in the superintendent's place (for him, or for both), else in the
  // project manager's place, after the superintendent's field.
  const superLine = known && !showSuper ? (showPm ? T.T_YOU_ARE_SUPER : T.T_YOU_ARE_BOTH) : null;
  const pmLine = known && showSuper && !showPm ? T.T_YOU_ARE_PM : null;
  const youAre = (words: string, both: boolean) => (
    <p className={`text-sm text-gray-800 sm:self-center${both ? ' sm:col-span-2' : ''}`}>
      {words}{' '}
      <Link to={CONSTRUCTION_TAB_PATH} className={linkCls}>
        {T.T_ADD_SOMEBODY}
      </Link>
    </p>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={T.T_START} error={fields.start_date}>
        {(p) => <input {...p} type="date" required={startRequired} className={fieldCls} value={v.start} aria-disabled={busy} onChange={(e) => onChange({ start: e.target.value })} />}
      </Field>
      <Field label={T.T_FINISH} error={fields.finish_date} hint={T.T_OPTIONAL}>
        {(p) => <input {...p} type="date" className={fieldCls} value={v.finish} min={v.start || undefined} aria-disabled={busy} onChange={(e) => onChange({ finish: e.target.value })} />}
      </Field>
      <Field label={T.T_CREW} error={fields.crew_id}>
        {(p) => (
          <select
            {...p}
            className={fieldCls}
            value={v.crewId}
            aria-disabled={busy}
            onChange={(e) => {
              const next = e.target.value;
              const chosen = lists.crews.find((c) => c.id === next);
              onChange({ crewId: next, foremanId: crewBrings === 'foreman' ? foremanOf(chosen) : '' });
            }}
          >
            <option value="">{T.T_NO_CREW}</option>
            {keepCrew && <option value={keepCrew.id}>{keepCrew.name}</option>}
            {lists.crews.map((c) => (
              <option key={c.id} value={c.id}>
                {T.crewOption(c.display_name || c.name, c.rate)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={T.T_FOREMAN} error={fields.foreman_id}>
        {(p) => (
          <select {...p} className={fieldCls} value={v.foremanId} aria-disabled={busy || (!crew && !keepForeman)} onChange={(e) => onChange({ foremanId: e.target.value })}>
            <option value="">{T.T_NO_FOREMAN}</option>
            {keepForeman && <option value={keepForeman.id}>{keepForeman.full_name}</option>}
            {members.map((m) => (
              <option key={m.person_id} value={m.person_id}>
                {m.full_name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {showSuper && (
      <Field label={T.T_SUPERINTENDENT} error={fields.superintendent_id}>
        {(p) => (
          <select {...p} className={fieldCls} value={v.superId} aria-disabled={busy} onChange={(e) => onChange({ superId: e.target.value })}>
            <option value="">{T.T_YOU}</option>
            {keepSuper && <option value={keepSuper.id}>{keepSuper.full_name}</option>}
            {supers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        )}
      </Field>
      )}
      {superLine && youAre(superLine, !showPm)}
      {showPm && (
      <Field label={T.T_PROJECT_MANAGER} error={fields.project_manager_id}>
        {(p) => (
          <select {...p} className={fieldCls} value={v.pmId} aria-disabled={busy} onChange={(e) => onChange({ pmId: e.target.value })}>
            <option value="">{T.T_YOU}</option>
            {keepPm && <option value={keepPm.id}>{keepPm.full_name}</option>}
            {pms.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        )}
      </Field>
      )}
      {pmLine && youAre(pmLine, false)}
    </div>
  );
};

// Who would get the job's e-mail: the foreman, else nobody (and why). With
// it, who gets a copy (AM-520 A F-13, job_email.plan): the superintendent and
// the project manager who have an address; neither: the owner who presses.
export const emailWords = (
  foremanId: string,
  persons: Person[],
  members: { person_id: string; full_name: string }[],
  copies: ({ full_name: string; email: string } | null | undefined)[] = [],
): { sends: boolean; words: string[] } => {
  if (!foremanId) return { sends: false, words: [T.T_NO_EMAIL, T.T_NO_EMAIL_NO_FOREMAN] };
  const person = persons.find((p) => p.id === foremanId);
  const name = person?.full_name ?? members.find((m) => m.person_id === foremanId)?.full_name ?? '';
  if (person && !person.email) return { sends: false, words: [T.T_NO_EMAIL, T.noEmailAddress(name)] };
  const cc = copies.filter((c): c is { full_name: string; email: string } => !!c && !!c.email).map((c) => c.full_name);
  return { sends: true, words: [T.emailGoesTo(name), T.copyWords(cc)] };
};
