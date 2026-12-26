// The width of a sideways scroller's visible part, as the CSS variable
// --ledger-visible (J1c-3a F5). A ledger whose rows scroll sideways at phone
// width pins the open entry's panel to it (`sticky left-0
// max-w-[var(--ledger-visible,100%)]`), so the panel — and the line editor in
// it — stays in view while the rows scroll. Shared by the client ledger and
// the accountant's ledger.
import { type CSSProperties, useEffect, useRef, useState } from 'react';

export const PINNED_PANEL_CLS = 'sticky left-0 max-w-[var(--ledger-visible,100%)]';

// `deps`: whatever decides whether the scroller exists (it renders only once a
// non-empty list is in).
export const useVisibleWidth = (deps: readonly unknown[]) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [visibleWidth, setVisibleWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setVisibleWidth(el.clientWidth));
    observer.observe(el);
    setVisibleWidth(el.clientWidth);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const style = visibleWidth ? ({ '--ledger-visible': `${visibleWidth}px` } as CSSProperties) : undefined;
  return { scrollerRef, style };
};
