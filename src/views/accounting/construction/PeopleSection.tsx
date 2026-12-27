// Construction setup → People (CON-1 screens; AM-428, AM-422 ruling 10).
// Name, phone, e-mail, office roles and the text consent; a person's cost per
// hour; "Remove this person's details", which asks first. The consent needs a
// phone, and a new number clears it: the screen says so before saving.
import { useRef, useState, type FC, type FormEvent } from 'react';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  addPersonRate,
  createPerson,
  erasePerson,
  personRatesUrl,
  updatePerson,
  type ListState,
  type OfficeRole,
  type Person,
  type PersonPayload,
} from '@/hooks/useConstructionSetup';
import {
  Banner,
  button2Cls,
  buttonCls,
  ConfirmDialog,
  Field,
  fieldCls,
  linkCls,
  readSetupRefusal,
  SetupSection,
  useOneWrite,
} from './parts';
import { RatesBlock } from './RatesBlock';

export const OFFICE_ROLES: { value: OfficeRole; label: string }[] = [
  { value: 'superintendent', label: 'Superintendent' },
  { value: 'project_manager', label: 'Project manager' },
  { value: 'estimator', label: 'Estimator' },
];
export const officeRoleLabel = (role: string) => OFFICE_ROLES.find((r) => r.value === role)?.label ?? role;

export const RATE_NOTE =
  'The full cost of an hour: wage, CPP, EI, WorkSafeBC and vacation pay. Only you see this.';
export const CONSENT_LABEL = 'This person agreed to get work texts on this phone';
export const NEW_NUMBER_NOTE =
  'A new number clears the agreement to get work texts. After you save, tick it again only if this person agreed to get work texts on the new number.';

export const personAnchor = (personId: string) => `person-${personId}`;

const PERSON_FIELDS = ['full_name', 'phone', 'email', 'text_consent', 'office_roles'];

// ── The person form (add and change) ─────────────────────────────────────────
const PersonForm: FC<{
  person: Person | null;
  onSaved: () => void;
  onCancel?: () => void;
}> = ({ person, onSaved, onCancel }) => {
  const [name, setName] = useState(person?.full_name ?? '');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [roles, setRoles] = useState<OfficeRole[]>(person?.office_roles ?? []);
  const [consent, setConsent] = useState(person?.text_consent ?? false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, run } = useOneWrite();

  const savedPhone = person?.phone ?? '';
  const newNumber = person !== null && phone.trim() !== savedPhone;
  // A new number clears the tick until the change is saved.
  const consentShown = newNumber ? false : consent;
  const consentLocked = !phone.trim() || newNumber;

  const payload = (): PersonPayload => {
    if (person === null) {
      const body: PersonPayload = { full_name: name.trim() };
      if (phone.trim()) body.phone = phone.trim();
      if (email.trim()) body.email = email.trim();
      if (roles.length) body.office_roles = roles;
      if (consentShown && phone.trim()) body.text_consent = true;
      return body;
    }
    const body: PersonPayload = {};
    if (name.trim() !== person.full_name) body.full_name = name.trim();
    if (newNumber) body.phone = phone.trim();
    if (email.trim() !== person.email) body.email = email.trim();
    const sortedRoles = [...roles].sort();
    if (sortedRoles.join() !== [...person.office_roles].sort().join()) body.office_roles = sortedRoles;
    if (consentShown !== person.text_consent) body.text_consent = consentShown;
    return body;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = payload();
    if (!name.trim() || Object.keys(body).length === 0) return;
    setFields({});
    setBanner(null);
    setSaved(null);
    const res = await run(() => (person ? updatePerson(person.id, body) : createPerson(body)));
    if (res === 'busy') return;
    if (res?.status === (person ? 200 : 201)) {
      if (person === null) {
        setName('');
        setPhone('');
        setEmail('');
        setRoles([]);
        setConsent(false);
      } else {
        setConsent(res.data?.text_consent === true);
      }
      setSaved(person ? 'Saved.' : 'The person is added.');
      onSaved();
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save this person.', PERSON_FIELDS);
    setFields(refusal.fields);
    setBanner(refusal.banner);
  };

  const toggleRole = (role: OfficeRole, on: boolean) =>
    setRoles((current) => (on ? [...current.filter((r) => r !== role), role] : current.filter((r) => r !== role)));

  return (
    <form
      onSubmit={submit}
      aria-label={person ? `Details of ${person.full_name}` : 'Add a person'}
      className="grid gap-3 sm:grid-cols-2"
    >
      <Field label="Name" error={fields.full_name}>
        {(p) => (
          <input {...p} type="text" autoComplete="off" className={fieldCls} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="Phone" error={fields.phone}>
        {(p) => (
          <input {...p} type="tel" autoComplete="off" className={fieldCls} value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} />
        )}
      </Field>
      <Field label="E-mail" error={fields.email}>
        {(p) => (
          <input {...p} type="email" autoComplete="off" className={fieldCls} value={email} disabled={busy} onChange={(e) => setEmail(e.target.value)} />
        )}
      </Field>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-700">Office roles</legend>
        <div className="mt-1 flex flex-wrap gap-x-4">
          {OFFICE_ROLES.map((role) => (
            <label key={role.value} className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                className="h-5 w-5 rounded border-gray-300"
                checked={roles.includes(role.value)}
                disabled={busy}
                onChange={(e) => toggleRole(role.value, e.target.checked)}
              />
              {role.label}
            </label>
          ))}
        </div>
        {fields.office_roles && <p className="mt-1 text-xs text-red-600">{fields.office_roles}</p>}
      </fieldset>
      <div className="sm:col-span-2">
        <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            className="h-5 w-5 rounded border-gray-300"
            checked={consentShown}
            disabled={busy || consentLocked}
            onChange={(e) => setConsent(e.target.checked)}
          />
          {CONSENT_LABEL}
        </label>
        {!phone.trim() && <p className="text-xs text-gray-600">Add a phone number first.</p>}
        {newNumber && person?.text_consent && <p className="text-xs text-amber-800">{NEW_NUMBER_NOTE}</p>}
        {fields.text_consent && <p className="mt-1 text-xs text-red-600">{fields.text_consent}</p>}
      </div>
      <div className="sm:col-span-2">
        <Banner text={banner} className="mb-3" />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonCls} disabled={busy || !name.trim() || Object.keys(payload()).length === 0}>
            {person ? 'Save' : 'Add the person'}
          </button>
          {onCancel && (
            <button type="button" className={button2Cls} disabled={busy} onClick={onCancel}>
              Close
            </button>
          )}
        </div>
        {saved && (
          <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {saved}
          </p>
        )}
      </div>
    </form>
  );
};

// ── "Remove this person's details" ───────────────────────────────────────────
const RemoveDetails: FC<{ person: Person; onRemoved: () => void }> = ({ person, onRemoved }) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const { busy, run } = useOneWrite();

  const confirm = async () => {
    setError(null);
    const res = await run(() => erasePerson(person.id));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setOpen(false);
      onRemoved();
      return;
    }
    setError(readSetupRefusal(res, "Could not remove this person's details.").banner);
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={button2Cls}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Remove this person's details
      </button>
      {open && (
        <ConfirmDialog
          title={`Remove the details of ${person.full_name}?`}
          confirmLabel="Remove the details"
          busy={busy}
          error={error}
          onConfirm={confirm}
          onClose={() => setOpen(false)}
          returnFocusTo={opener}
        >
          <p>Their name, phone number and e-mail address are removed. This cannot be undone.</p>
          <p>Their hours and their cost stay in your job records, without their name.</p>
        </ConfirmDialog>
      )}
    </>
  );
};

// ── The list ─────────────────────────────────────────────────────────────────
const PersonRow: FC<{
  person: Person;
  crewName: string | null;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}> = ({ person, crewName, open, onToggle, onChanged }) => (
  <li id={personAnchor(person.id)} className="scroll-mt-4 rounded-lg border border-gray-100 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 break-words font-medium text-gray-900">
          {person.full_name}
          {!person.active && <StatusBadge>Archived</StatusBadge>}
        </p>
        <p className="mt-0.5 break-words text-sm text-gray-600">
          {[person.office_roles.map(officeRoleLabel).join(', '), crewName ? `In ${crewName}` : null]
            .filter(Boolean)
            .join(' · ') || 'No office role, in no crew'}
        </p>
        {(person.phone || person.email) && (
          <p className="mt-0.5 break-all text-sm text-gray-600">{[person.phone, person.email].filter(Boolean).join(' · ')}</p>
        )}
      </div>
      <button type="button" className={button2Cls} aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${person.full_name}`} onClick={onToggle}>
        {open ? 'Close' : 'Open'}
      </button>
    </div>
    {open && (
      <div className="mt-4 space-y-6 border-t border-gray-100 pt-4">
        {person.active ? (
          <PersonForm key={person.id} person={person} onSaved={onChanged} />
        ) : (
          <p className="text-sm text-gray-600">This person's details were removed.</p>
        )}
        <RatesBlock
          url={personRatesUrl(person.id)}
          subject={person.full_name}
          addRate={(body) => addPersonRate(person.id, body)}
          note={RATE_NOTE}
        />
        {person.active && <RemoveDetails person={person} onRemoved={onChanged} />}
      </div>
    )}
  </li>
);

export const PeopleSection: FC<{
  people: ListState<Person>;
  crewOf: Map<string, string>;
  openId: string | null;
  setOpenId: (personId: string | null) => void;
}> = ({ people, crewOf, openId, setOpenId }) => {
  const [adding, setAdding] = useState(false);
  return (
    <SetupSection
      id="people"
      title="People"
      intro="Everyone who works for you: crew members and office staff."
    >
      <Banner text={people.error} className="mb-3" />
      {people.isLoading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : people.items.length === 0 ? (
        <p className="text-sm text-gray-600">Nobody yet. Add the first person below.</p>
      ) : (
        <ul aria-label="People" className="space-y-3">
          {people.items.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              crewName={crewOf.get(person.id) ?? null}
              open={openId === person.id}
              onToggle={() => setOpenId(openId === person.id ? null : person.id)}
              onChanged={people.refetch}
            />
          ))}
        </ul>
      )}
      {people.count > people.items.length && (
        <p className="mt-3 text-sm text-amber-800">
          {`Only the first ${people.items.length.toLocaleString('en-CA')} of ${people.count.toLocaleString('en-CA')} people are listed here.`}
        </p>
      )}
      <div className="mt-4">
        {adding ? (
          <div className="rounded-lg border border-gray-100 p-4">
            <h3 className="mb-3 text-sm font-semibold text-gray-900">Add a person</h3>
            <PersonForm person={null} onSaved={people.refetch} onCancel={() => setAdding(false)} />
          </div>
        ) : (
          <button type="button" className={buttonCls} onClick={() => setAdding(true)}>
            Add a person
          </button>
        )}
      </div>
    </SetupSection>
  );
};

export const PersonLink: FC<{ person: { id: string; name: string }; onOpen: (personId: string) => void }> = ({
  person,
  onOpen,
}) => (
  <a
    href={`#${personAnchor(person.id)}`}
    className={linkCls}
    onClick={() => onOpen(person.id)}
  >
    {person.name}
  </a>
);
