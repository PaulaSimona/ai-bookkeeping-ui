// /accounting/construction/setup — "Construction setup" (CON-1 screens,
// AM-453, AM-428, AM-422). Mounted inside RequireTier2.
//
// Only for the OWNER of a business whose construction settings say
// available: true and enabled: true. Anybody else goes where RequireTier2
// sends a user without access (/dashboard), with no flash of the page: until
// the settings are known only the loader shows, and nobody but the owner
// makes a construction call. A change of business starts the page afresh;
// answers of the first business still on their way are dropped. Nothing is
// kept outside this page's own state, so leaving it drops the rates.
import { useCallback, useMemo, useState, type FC } from 'react';
import { useSelector } from 'react-redux';
import { Link, Navigate } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { PageHeader } from '@/components/t2/PageHeader';
import { PageLoader } from '@/components/Loader';
import { type RootState } from '@/store/store';
import { useOrgContext } from '@/context/OrgContext';
import {
  AREAS_URL,
  CREWS_URL,
  MACHINES_URL,
  PERSONS_URL,
  WORK_TYPES_URL,
  SETTINGS_FAILED,
  useConstructionList,
  useConstructionSettings,
  type Area,
  type ConstructionSettings,
  type Crew,
  type Machine,
  type Person,
  type SettingsPayload,
  type WorkType,
} from '@/hooks/useConstructionSetup';
import { SETTINGS_PROJECTS_PATH } from '@/views/accounting/projects/shared';
import { CrewsSection } from './CrewsSection';
import { AreasSection, WorkTypesSection } from './ListsSections';
import { MachinesSection } from './MachinesSection';
import { OvertimeSection } from './OvertimeSection';
import { type WhoAnswer } from './CrewsSection';
import { Banner, button2Cls, linkCls } from './parts';
import { PeopleSection, personAnchor } from './PeopleSection';

// Where RequireTier2 sends a user without access.
export const DENIED_PATH = '/dashboard';

export const STEPS = [
  { id: 'people', label: 'People' },
  { id: 'crews', label: 'Crews' },
  { id: 'machines', label: 'Machines' },
  { id: 'work-types', label: 'Work types' },
  { id: 'areas', label: 'Areas' },
  { id: 'overtime', label: 'Overtime' },
];

export const NOT_COUNTED_TWICE_TITLE = 'So a cost is not counted twice';

const NotCountedTwice: FC = () => (
  <section aria-labelledby="not-twice-title" className="mt-8">
    <Card padding>
      <h2 id="not-twice-title" className="text-lg font-semibold text-gray-900">
        {NOT_COUNTED_TWICE_TITLE}
      </h2>
      <p className="mt-2 text-sm text-gray-700">
        The wages of your people, and the fuel and repairs of your own machines, are already in the cost per hour. So
        in Settings → Projects, the accounts for wages, fuel and repairs should have no job cost category.
      </p>
      <p className="mt-2 text-sm text-gray-700">
        <Link to={SETTINGS_PROJECTS_PATH} className={linkCls}>
          Open Settings → Projects
        </Link>
      </p>
      <p className="mt-2 text-xs text-gray-600">This card changes nothing by itself.</p>
    </Card>
  </section>
);

const SetupBody: FC<{
  settings: ConstructionSettings;
  save: (payload: SettingsPayload) => Promise<{ status?: number; data?: unknown } | null>;
  refetchSettings: () => void;
}> = ({ settings, save, refetchSettings }) => {
  const people = useConstructionList<Person>(PERSONS_URL);
  const crews = useConstructionList<Crew>(CREWS_URL);
  const machines = useConstructionList<Machine>(MACHINES_URL);
  const workTypes = useConstructionList<WorkType>(WORK_TYPES_URL);
  const areas = useConstructionList<Area>(AREAS_URL);
  const [openPersonId, setOpenPersonId] = useState<string | null>(null);

  // Which crew each person is in now (open places of active crews).
  const crewOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const crew of crews.items) {
      if (!crew.active) continue;
      for (const member of crew.members) map.set(member.person_id, crew.display_name);
    }
    return map;
  }, [crews.items]);

  const refetchPeopleAndCrews = useCallback(() => {
    people.refetch();
    crews.refetch();
  }, [people, crews]);

  // "Who?" answers, per crew. An answer holds for the crew object it was
  // asked for: the next crews read makes it stale (asked again on a press).
  const [who, setWho] = useState<Record<string, WhoAnswer>>({});
  const onWho = useCallback((answer: WhoAnswer) => setWho((prev) => ({ ...prev, [answer.crew.id]: answer })), []);

  // AM-475 (4): the people the screen already knows have no rate, from the
  // crews' answer (a crew of one whose cost is null) and from "Who?". No
  // extra call per person.
  const noRate = useMemo(() => {
    const ids = new Set<string>();
    for (const crew of crews.items) {
      if (crew.rate !== null || crew.members.length === 0) continue;
      if (crew.members.length === 1) ids.add(crew.members[0].person_id);
      const answer = who[crew.id];
      if (answer?.crew === crew && answer.missing) answer.missing.forEach((id) => ids.add(id));
    }
    return ids;
  }, [crews.items, who]);

  const openPerson = useCallback((personId: string) => {
    setOpenPersonId(personId);
    document.getElementById(personAnchor(personId))?.scrollIntoView?.({ block: 'start' });
  }, []);

  const activePeople = people.items.filter((p) => p.active).length;
  const activeCrews = crews.items.filter((c) => c.active).length;
  const counts = `People: ${activePeople} · Crews: ${activeCrews} · Machines: ${machines.items.length}`;
  const loading = people.isLoading || crews.isLoading || machines.isLoading;

  return (
    <>
      <Card padding className="mt-2">
        <h2 className="text-base font-semibold text-gray-900">The order to follow</h2>
        <ol className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm text-gray-700">
          {STEPS.map((step, i) => (
            <li key={step.id}>
              <a href={`#${step.id}`} className={linkCls}>
                {`${i + 1}. ${step.label}`}
              </a>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm font-medium text-gray-900" aria-live="polite">
          {loading ? 'Loading…' : counts}
        </p>
      </Card>

      <PeopleSection
        people={people}
        crewOf={crewOf}
        noRate={noRate}
        openId={openPersonId}
        setOpenId={setOpenPersonId}
        onChanged={refetchPeopleAndCrews}
        onRateSaved={crews.refetch}
      />
      <CrewsSection
        crews={crews}
        people={people}
        crewOf={crewOf}
        who={who}
        onWho={onWho}
        onChanged={refetchPeopleAndCrews}
        onOpenPerson={openPerson}
      />
      <MachinesSection machines={machines} />
      <WorkTypesSection workTypes={workTypes} />
      <AreasSection areas={areas} />
      <OvertimeSection settings={settings} save={save} refetch={refetchSettings} />
      <NotCountedTwice />
    </>
  );
};

export const ConstructionSetupPage: FC = () => {
  const user = useSelector((s: RootState) => s.auth.user);
  const hasTier2 = user?.user?.has_tier2 ?? user?.has_tier2 ?? false;
  const { activeOrgId, activeRole } = useOrgContext();
  const isOwner = hasTier2 === true && activeRole === 'owner' && activeOrgId !== null;
  const { settings, isLoading, failed, refetch, retry, save } = useConstructionSettings(isOwner);

  if (!isOwner) return <Navigate to={DENIED_PATH} replace />;
  if (isLoading) return <PageLoader />;
  // R-7 (AM-482 B 3): only a real "no" sends the person away. A read that
  // failed (500, 502, 429, a dropped connection) says so, with Try again.
  if (!failed && (!settings || !settings.available || !settings.enabled)) return <Navigate to={DENIED_PATH} replace />;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <p className="mb-3 text-sm">
          <Link to={SETTINGS_PROJECTS_PATH} className="font-medium text-[var(--color-primary)] hover:underline">
            ← Settings → Projects
          </Link>
        </p>
        <PageHeader
          title="Construction setup"
          subtitle="Your people, crews and machines, and what an hour of each costs you. Only you see this page."
        />
        {failed || !settings ? (
          <Card padding className="mt-2">
            <Banner text={SETTINGS_FAILED} className="" />
            <button type="button" className={`${button2Cls} mt-3`} onClick={retry}>
              Try again
            </button>
          </Card>
        ) : (
          /* A change of business starts everything afresh. */
          <SetupBody key={activeOrgId} settings={settings} save={save} refetchSettings={refetch} />
        )}
      </div>
    </div>
  );
};
