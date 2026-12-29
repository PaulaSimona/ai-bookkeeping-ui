// Settings → Construction (AM-488; CON-1 screens, AM-453). The tab holds, top
// to bottom: the switch "Turn construction on" with Save (one compact card),
// then, only while construction is on, the whole setup. After switching on
// the setup stands there at once; after switching off it goes, with the
// sentence that nothing is deleted.
//
// Only the OWNER of a business with Tier 2 sees the tab, and only when the
// construction settings answer says available: true (a missing key is
// false). Settings (index.tsx) makes the one settings read and gives it here,
// so the tab bar and the tab never disagree. While Projects is off and
// construction is off, the tab says to switch Projects on first, with a
// button that opens the Projects tab. Nothing is shown as saved before the
// server's answer; two presses send one call; a 409 settings_changed reads
// again and keeps what was typed.
//
// CON-14c (AM-507 C 1): while construction is for sale, the OWNER whose
// answer says available: false sees the tab too, locked: the Construction
// card of the plans page ("Book a call", "Request setup"), no switch, no
// setup, and no construction call beyond Settings' one read. The card's
// buttons stand only from a ready status, for the owner, with no deletion
// open (the shared status read).
import { useId, useRef, useState, type FC, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { SETTINGS_FAILED, type ConstructionSettingsState } from '@/hooks/useConstructionSetup';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { ConstructionCard } from '@/pages/accounting/ConstructionCard';
import { SETTINGS_PROJECTS_PATH } from '@/views/accounting/projects/shared';
import { ConstructionSetup } from '@/views/accounting/construction/ConstructionSetup';
import { Banner, button2Cls, buttonCls, readSetupRefusal, useOneWrite } from '@/views/accounting/construction/parts';

export const SWITCH_PROJECTS_FIRST = 'Switch Projects on first.';
export const OFF_KEEPS = 'Switching construction off deletes nothing. Your people, crews, equipment and rates are kept.';

// A read that failed (not a "no"): said in the tab, with Try again (R-7).
export const ConstructionSettingsFailed: FC<{ retry: () => void }> = ({ retry }) => (
  <Card padding>
    <Banner text={SETTINGS_FAILED} className="" />
    <button type="button" className={`${button2Cls} mt-3`} onClick={retry}>
      Try again
    </button>
  </Card>
);

// CON-14c: the locked tab. Settings draws it only while the sale is on; the
// card itself stays drawn by that state (forSale), never by its own default.
export const ConstructionLockedTab: FC = () => {
  const { phase, data } = useSubscriptionStatus();
  const s = phase === 'ready' ? data : null;
  const canRequest = s !== null && s.can_manage === true && s.deletion_scheduled_for == null;
  return <ConstructionCard forSale canRequest={canRequest} />;
};

export const ConstructionSettingsTab: FC<{ construction: ConstructionSettingsState }> = ({ construction }) => {
  const activeOrgId = useOptionalOrgContext()?.activeOrgId ?? null;
  const { settings, failed, refetch, retry, save } = construction;
  const { projectsOn, isLoading: projectsLoading } = useProjectSettings();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<boolean | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'on' | 'off' | null>(null);
  const { busy, run } = useOneWrite();
  const switchId = useId();
  const errorId = useId();
  const saveRef = useRef<HTMLButtonElement>(null);

  if (failed) return <ConstructionSettingsFailed retry={retry} />;
  if (settings === null || !settings.available) return null;

  const enabled = draft ?? settings.enabled;
  const changed = enabled !== settings.enabled;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed || busy) return;
    setBanner(null);
    setFieldError(null);
    setSaved(null);
    const res = await run(() => save({ enabled }));
    if (res === 'busy') return;
    if (res?.status === 200) {
      setDraft(null);
      setSaved(enabled ? 'on' : 'off');
      return;
    }
    const refusal = readSetupRefusal(res, 'Could not save the construction setting.', ['enabled']);
    setBanner(refusal.banner);
    setFieldError(refusal.fields.enabled ?? null);
    // Another change was saved meanwhile: read again, keep the switch as set.
    if (refusal.code === 'settings_changed') refetch();
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby={`${switchId}-title`}>
        <Card padding>
          <h2 id={`${switchId}-title`} className="text-base font-semibold text-gray-900">
            Construction
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Your people, crews and equipment, and what an hour of each costs you. Only you see this.
          </p>

          {/* R-6 (AM-482 B 3): the line is chosen once Projects is read, so
              "Switch Projects on first" is never drawn while Projects is on. */}
          {projectsLoading && !settings.enabled ? (
            <p className="mt-3 text-sm text-gray-500">Loading…</p>
          ) : !projectsOn && !settings.enabled ? (
            <div className="mt-3">
              <p className="text-sm text-gray-700">{SWITCH_PROJECTS_FIRST}</p>
              {/* AM-488 A 5, A 7: really opens the Projects tab (Settings follows the address). */}
              <button type="button" className={`${button2Cls} mt-2`} onClick={() => navigate(SETTINGS_PROJECTS_PATH)}>
                Open the Projects tab
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="w-full text-sm text-gray-700">{settings.enabled ? 'Construction is on.' : 'Construction is off.'}</p>
              <div className="flex min-h-11 items-center gap-2">
                <input
                  id={switchId}
                  type="checkbox"
                  className="h-5 w-5 rounded border-gray-300"
                  checked={enabled}
                  aria-describedby={fieldError ? errorId : undefined}
                  onChange={(e) => {
                    if (busy) return;
                    setSaved(null);
                    setDraft(e.target.checked);
                  }}
                />
                <label htmlFor={switchId} className="text-sm font-medium text-gray-700">
                  Turn construction on
                </label>
              </div>
              {/* R-14: never `disabled` while sending, so the focus stays. */}
              <button ref={saveRef} type="submit" className={buttonCls} aria-disabled={busy || !changed}>
                Save
              </button>
              {fieldError && (
                <p id={errorId} className="w-full text-xs text-red-600">
                  {fieldError}
                </p>
              )}
              <Banner text={banner} className="w-full" />
            </form>
          )}

          {((settings.enabled && !enabled) || saved === 'off') && <p className="mt-3 text-sm text-gray-700">{OFF_KEEPS}</p>}
          {saved && (
            <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {saved === 'on' ? 'Construction is switched on.' : 'Construction is switched off.'}
            </p>
          )}
        </Card>
      </section>

      {/* A change of business starts everything afresh. */}
      {settings.enabled && <ConstructionSetup key={activeOrgId ?? 'none'} settings={settings} save={save} refetchSettings={refetch} />}
    </div>
  );
};
