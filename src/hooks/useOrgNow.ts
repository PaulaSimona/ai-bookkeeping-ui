// CON-3U — the business a late answer may still act for. The estimate pages
// are made again when another business is chosen (EstimatesGate keys them by
// the business), so a component waiting for an answer may be gone when it
// comes: its ref then holds null, and the answer does nothing (no page opens,
// no file is asked for, no words are shown) — a plain ref kept the old
// business and let it through.
import { useEffect, useRef } from 'react';
import { useOrgContext } from '@/context/OrgContext';

export const useOrgNow = () => {
  const { activeOrgId } = useOrgContext();
  const ref = useRef<string | null>(activeOrgId);
  ref.current = activeOrgId;
  useEffect(() => {
    ref.current = activeOrgId;
    return () => {
      ref.current = null;
    };
  }, [activeOrgId]);
  return ref;
};
