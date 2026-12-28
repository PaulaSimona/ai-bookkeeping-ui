// CON-3U (Paula's ruling, "Shared read"): the context of the one construction
// settings read of the active business, shared by the Sidebar ("Estimates"),
// the estimate screens and Settings → Construction. The provider is
// useConstructionStatus.tsx; this file holds only the context, so that
// useConstructionSetup.ts and the provider do not import each other.
import { createContext } from 'react';
import type { ConstructionSettings, SettingsPayload, patchConstructionSettings } from '@/hooks/useConstructionSetup';

export interface SharedSettingsView {
  settings: ConstructionSettings | null;
  error: string | null;
  isLoading: boolean;
  failed: boolean;
  refetch: () => void;
  retry: () => void;
  // The same answer as the page's own save (the api client's resolved response).
  save: (payload: SettingsPayload) => ReturnType<typeof patchConstructionSettings>;
}

export interface ConstructionStatusValue {
  // A screen asks for the read of this business; the answer is the release.
  want: (orgId: string) => () => void;
  // What is held for this business (null: nothing is asked for it).
  view: (orgId: string | null) => SharedSettingsView;
}

// null: no provider mounted (a page drawn alone in its own tests): the
// screens then read for themselves, as before CON-3U.
export const ConstructionStatusContext = createContext<ConstructionStatusValue | null>(null);
