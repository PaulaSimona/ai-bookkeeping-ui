// ConstructionStatusProvider (CON-3U, Paula's ruling "Shared read") — the one
// read of construction/settings/ for the active business, held for the
// Sidebar's "Estimates", the estimate screens and Settings → Construction.
//
// - No read until a screen asks for it (want): the Sidebar asks only for the
//   owner of a business with Tier 2 whose Projects is on; Settings asks for
//   the owner of a business with Tier 2. Nobody else causes a call.
// - One read per app load and business: an answer is kept for its business;
//   choosing that business again shows it without a new read. "Try again"
//   (retry) and refetch read again.
// - A saved switch is applied from the server's answer, so the menu item
//   comes and goes without a reload.
// - An answer belongs to the business it was asked for: it is kept under that
//   business and shown only while it is the active one.
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import api from '@/utils/api';
import { type RootState } from '@/store/store';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import {
  CONSTRUCTION_SETTINGS_URL,
  patchConstructionSettings,
  settingsAnswer,
  settingsOf,
  type LoadedSettings,
  type SettingsPayload,
} from '@/hooks/useConstructionSetup';
import { ConstructionStatusContext, type ConstructionStatusValue, type SharedSettingsView } from '@/hooks/constructionStatusContext';

const noop = () => {};
const NOTHING: SharedSettingsView = {
  settings: null,
  error: null,
  isLoading: false,
  failed: false,
  refetch: noop,
  retry: noop,
  save: (payload) => patchConstructionSettings(payload),
};

export const ConstructionStatusProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const activeOrgId = useOptionalOrgContext()?.activeOrgId ?? null;
  const [loaded, setLoaded] = useState<Record<string, LoadedSettings>>({});
  const [wants, setWants] = useState<Record<string, number>>({});
  // The read asked for each business: a new number asks again.
  const [asked, setAsked] = useState<Record<string, number>>({});
  const sent = useRef<Record<string, number>>({});
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const want = useCallback((orgId: string) => {
    setWants((w) => ({ ...w, [orgId]: (w[orgId] ?? 0) + 1 }));
    return () => setWants((w) => ({ ...w, [orgId]: Math.max(0, (w[orgId] ?? 1) - 1) }));
  }, []);

  const wanted = activeOrgId !== null && (wants[activeOrgId] ?? 0) > 0;
  const round = activeOrgId !== null ? asked[activeOrgId] ?? 0 : 0;
  useEffect(() => {
    if (!activeOrgId || !wanted) return;
    if (sent.current[activeOrgId] === round) return;
    sent.current[activeOrgId] = round;
    const orgId = activeOrgId;
    const keep = (answer: LoadedSettings) => {
      // Only the newest read of this business counts.
      if (!alive.current || sent.current[orgId] !== round) return;
      setLoaded((all) => ({ ...all, [orgId]: answer }));
    };
    api
      .get(CONSTRUCTION_SETTINGS_URL)
      .then((res) => {
        // A cancelled request is silence: the next want reads again.
        if (res === null) {
          delete sent.current[orgId];
          return;
        }
        keep(settingsAnswer(orgId, res));
      })
      .catch((err) => keep(settingsAnswer(orgId, err?.response)));
  }, [activeOrgId, wanted, round]);

  const again = useCallback((orgId: string, drop: boolean) => {
    if (drop) {
      setLoaded((all) => {
        const next = { ...all };
        delete next[orgId];
        return next;
      });
    }
    setAsked((a) => ({ ...a, [orgId]: (a[orgId] ?? 0) + 1 }));
  }, []);

  const save = useCallback(async (orgId: string, payload: SettingsPayload) => {
    const res = await patchConstructionSettings(payload);
    if (res?.status === 200 && alive.current) {
      setLoaded((all) => {
        const prev = all[orgId];
        if (!prev) return all;
        const settings = { ...settingsOf(res.data), available: prev.settings?.available === true || res.data?.available === true };
        return { ...all, [orgId]: { orgId, settings, error: null, denied: false } };
      });
    }
    return res;
  }, []);

  const view = useCallback(
    (orgId: string | null): SharedSettingsView => {
      if (!orgId || orgId !== activeOrgId) return NOTHING;
      const current = loaded[orgId] ?? null;
      return {
        settings: current?.settings ?? null,
        error: current?.error ?? null,
        isLoading: current === null,
        failed: current !== null && current.settings === null && !current.denied,
        refetch: () => again(orgId, false),
        retry: () => again(orgId, true),
        save: (payload) => save(orgId, payload),
      };
    },
    [activeOrgId, loaded, again, save],
  );

  const value = useMemo<ConstructionStatusValue>(() => ({ want, view }), [want, view]);
  return <ConstructionStatusContext.Provider value={value}>{children}</ConstructionStatusContext.Provider>;
};

// The Sidebar's question: is construction on for the business it shows? Only
// for the owner of a business with Tier 2 whose Projects is on; without a
// provider (a Sidebar drawn alone) nothing is read and the answer is no.
export const useEstimatesMenu = (): boolean => {
  const shared = useContext(ConstructionStatusContext);
  const user = useSelector((s: RootState) => s.auth.user);
  const hasTier2 = user?.user?.has_tier2 ?? user?.has_tier2 ?? false;
  const org = useOptionalOrgContext();
  const { projectsOn } = useProjectSettings();
  const orgId = shared && hasTier2 === true && org?.activeRole === 'owner' && projectsOn ? org.activeOrgId : null;
  useEffect(() => {
    if (shared && orgId) return shared.want(orgId);
    return undefined;
  }, [shared, orgId]);
  if (!shared || !orgId) return false;
  const { settings } = shared.view(orgId);
  return settings?.available === true && settings.enabled === true;
};
