// S98 FX-UI item 4 (AM-120 #4, I-3): the tax-profile read costs up to 7 lock
// queries per call (FX-1d check 5), so useTaxProfile stays on the three
// screens that show the tax form and is never mounted in a layout, the
// Sidebar or a gate. Read from the sources themselves, so a new call anywhere
// in src/ is caught.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const MOUNT_SITES = [
  '/src/pages/accounting/Onboarding.tsx',
  '/src/pages/accounting/TaxProfile.tsx',
  '/src/views/settings/TaxProfileTab.tsx',
];

const isTest = (path: string) => /\.test\.tsx?$/.test(path);

describe('useTaxProfile mount sites', () => {
  it('reads the source tree', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(Object.keys(sources)).toContain('/src/hooks/useTaxProfile.ts');
  });

  it('is called only on the three tax-form screens', () => {
    const callers = Object.entries(sources)
      .filter(([path, source]) => !isTest(path) && /\buseTaxProfile\s*\(/.test(source))
      .map(([path]) => path)
      .filter((path) => path !== '/src/hooks/useTaxProfile.ts')
      .sort();
    expect(callers).toEqual(MOUNT_SITES);
  });

  it('useSaveTaxProfile is called only by the tax form', () => {
    const callers = Object.entries(sources)
      .filter(([path, source]) => !isTest(path) && /\buseSaveTaxProfile\s*\(/.test(source))
      .map(([path]) => path)
      .filter((path) => path !== '/src/hooks/useTaxProfile.ts')
      .sort();
    expect(callers).toEqual(['/src/components/accounting/TaxProfileForm.tsx']);
  });
});
