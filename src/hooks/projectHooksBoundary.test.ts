// R-J1C-1: the customer Projects hooks stay out of staff code, and the staff
// Projects hook stays out of customer code. Read from the sources themselves,
// so a new import anywhere in src/ is caught. (The staff side is also held by
// staffTaxBoundary.test.ts; this file adds the customer side.)
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const CUSTOMER_HOOKS = [
  'useProjectSettings',
  'useProjects',
  'useProjectTypes',
  'useAccountCategories',
  'useUnassignedLines',
  'useProjectPicker',
  'useDocumentProject',
];

const STAFF_FOLDERS = ['/src/views/internal/', '/src/components/internal/'];

const importsOf = (source: string): string[] =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);

describe('the customer Projects hooks stay in customer code', () => {
  it('reads the source tree and finds every hook', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    for (const hook of CUSTOMER_HOOKS) {
      expect(Object.keys(sources)).toContain(`/src/hooks/${hook}.ts`);
    }
  });

  it('no staff file imports one of them', () => {
    const offenders: string[] = [];
    for (const [path, source] of Object.entries(sources)) {
      if (!STAFF_FOLDERS.some((folder) => path.startsWith(folder))) continue;
      for (const target of importsOf(source)) {
        if (CUSTOMER_HOOKS.some((hook) => target.endsWith(`/${hook}`))) {
          offenders.push(`${path} imports ${target}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no customer Projects hook imports a staff hook', () => {
    const offenders: string[] = [];
    for (const hook of CUSTOMER_HOOKS) {
      const source = sources[`/src/hooks/${hook}.ts`] ?? '';
      for (const target of importsOf(source)) {
        if (/\/useStaff[A-Z]/.test(target) || target.includes('/internal/')) {
          offenders.push(`${hook} imports ${target}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
