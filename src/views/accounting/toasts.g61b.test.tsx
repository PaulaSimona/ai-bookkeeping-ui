// S98 G61b, commit 4 (G61 review R-6): under 768 px a toast stood over the new
// 56-px menu bar (top 20 px), and a long one covered the menu button. Under
// 768 px, screen only, the four toasts of the signed-in pages stand below the
// bar (4.5rem = 72 px); from 768 px up they stay at top-5. The staff console's
// toast (components/internal/ui.tsx) has no menu bar above it and is left
// alone. MEASURED in a real browser for the report (375: top 20 → 72; 768 and
// 1024: 20 on both commits). Two toasts are exported and rendered; the two
// that live inside their page are read from the source.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToastBanner } from '@/views/settings/ui';
import { LocalToast } from '@/views/accounting/invoices/InvoiceActions';

const PHONE_TOP = 'not-print:max-md:top-[4.5rem]';
const src = (path: string) => readFileSync(resolve(__dirname, '..', '..', '..', path), 'utf8');
// Every class list in a file that places something fixed at the top right.
const toastClassLists = (path: string) =>
  Array.from(src(path).matchAll(/className=\{?[`"]([^`"]*\bfixed\b[^`"]*)[`"]/g))
    .map((m) => m[1].split(/\s+/))
    .filter((c) => c.includes('right-5') && c.includes('top-5'));

describe('G61b R-6: the toasts stand below the phone menu bar', () => {
  it('settings: the toast is at top-5, and under 768 px at 4.5rem', () => {
    render(<ToastBanner toast={{ message: 'Saved.', type: 'success' }} />);
    const toast = screen.getByText('Saved.').closest('div.fixed') as HTMLElement;
    expect(toast).toHaveClass('fixed', 'right-5', 'top-5', PHONE_TOP);
  });

  it('invoices: the toast is at top-5, and under 768 px at 4.5rem', () => {
    render(<LocalToast toast={{ message: 'Invoice sent.', variant: 'success' }} />);
    const toast = screen.getByText('Invoice sent.');
    expect(toast).toHaveClass('fixed', 'right-5', 'top-5', PHONE_TOP);
  });

  for (const path of ['src/views/accounting/BankConnections.tsx', 'src/pages/accounting/TaxProfile.tsx']) {
    it(`${path}: its one toast has the phone place too`, () => {
      const lists = toastClassLists(path);
      expect(lists).toHaveLength(1);
      expect(lists[0]).toContain(PHONE_TOP);
      expect(lists[0].filter((c) => c.startsWith('not-print:max-md:'))).toEqual([PHONE_TOP]);
    });
  }

  it('the staff console’s toast is left alone', () => {
    const lists = toastClassLists('src/components/internal/ui.tsx');
    expect(lists).toHaveLength(1);
    expect(lists[0].some((c) => c.includes('max-md'))).toBe(false);
  });
});
