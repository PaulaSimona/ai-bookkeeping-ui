// Settings → Projects: the card "Construction" (CON-1 screens, AM-453).
//
// Only the OWNER of a business with Tier 2 sees it, and only when the
// construction settings answer says available: true (a missing key is
// false). For anybody else there is no card, no link, no word, and no
// construction call at all; for the owner the one call is the settings read.
// While Projects is off and construction is off, the card says to switch
// Projects on first. It holds the on/off switch and the link to the page.
// Nothing is shown as saved before the server's answer; two presses send one
// call; a 409 settings_changed reads again and keeps what was typed.
import { useId, useState, type FC, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { useConstructionSettings } from '@/hooks/useConstructionSetup';
import { Banner, buttonCls, linkCls, readSetupRefusal, useOneWrite } from '@/views/accounting/construction/parts';

export const CONSTRUCTION_SETUP_PATH = '/accounting/construction/setup';

export const ConstructionSettingsCard: FC = () => {
  // The Projects tab is mounted only for a user with Tier 2 (settings/index,
  // the has_tier2 gate of the Tier 2 tabs), so the role is the one test here.
  const { activeRole } = useOrgContext();
  const isOwner = activeRole === 'owner';
  const { settings, refetch, save } = useConstructionSettings(isOwner);
  const { projectsOn, isLoading: projectsLoading } = useProjectSettings();
  const [draft, setDraft] = useState<boolean | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, run } = useOneWrite();
  const switchId = useId();
  const errorId = useId();

  if (!isOwner || settings === null || !settings.available) return null;

  const enabled = draft ?? settings.enabled;
  const changed = enabled !== settings.enabled;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed) return;
    setBanner(null);
    setFieldError(null);
    setSaved(null);
    const res = await run(() => save({ enabled }));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setDraft(null);
      setSaved(enabled ? 'Construction is switched on.' : 'Construction is switched off.');
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save the construction setting.', ['enabled']);
    setBanner(refusal.banner);
    setFieldError(refusal.fields.enabled ?? null);
    // Another change was saved meanwhile: read again, keep the switch as set.
    if (refusal.code === 'settings_changed') refetch();
  };

  return (
    <section aria-labelledby={`${switchId}-title`}>
      <Card padding>
        <h2 id={`${switchId}-title`} className="text-base font-semibold text-gray-900">
          Construction
        </h2>
        <p className="mt-2 text-sm text-gray-600">
          Your crews, machines and what an hour of work costs you. Only you see this.
        </p>

        {/* R-6 (AM-482 B 3): the line is chosen once Projects is read, so
            "Switch Projects on first" is never drawn while Projects is on. */}
        {projectsLoading && !settings.enabled ? (
          <p className="mt-3 text-sm text-gray-500">Loading…</p>
        ) : !projectsOn && !settings.enabled ? (
          <p className="mt-3 text-sm text-gray-700">
            Switch Projects on first, in the card above. Then you can switch construction on.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <p className="text-sm text-gray-700">
              {settings.enabled ? 'Construction is on.' : 'Construction is off.'}
            </p>
            <Banner text={banner} className="" />
            <div>
              <div className="flex min-h-11 items-center gap-2">
                <input
                  id={switchId}
                  type="checkbox"
                  className="h-5 w-5 rounded border-gray-300"
                  checked={enabled}
                  disabled={busy}
                  aria-describedby={fieldError ? errorId : undefined}
                  onChange={(e) => {
                    setSaved(null);
                    setDraft(e.target.checked);
                  }}
                />
                <label htmlFor={switchId} className="text-sm font-medium text-gray-700">
                  Turn construction on
                </label>
              </div>
              {fieldError && (
                <p id={errorId} className="mt-1 text-xs text-red-600">
                  {fieldError}
                </p>
              )}
            </div>
            {settings.enabled && !enabled && (
              <p className="text-sm text-gray-700">
                Switching construction off deletes nothing. Your people, crews, machines and rates are kept.
              </p>
            )}
            <button type="submit" className={buttonCls} disabled={busy || !changed}>
              Save
            </button>
          </form>
        )}

        {saved && (
          <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {saved}
          </p>
        )}

        {settings.enabled && (
          <p className="mt-4 text-sm">
            <Link to={CONSTRUCTION_SETUP_PATH} className={linkCls}>
              Open construction setup
            </Link>
          </p>
        )}
      </Card>
    </section>
  );
};
