// S98 G61b, commit 4 (G61 review R-5, R-13). R-5: the root was min-h-screen;
// inside the frame, under the 56-px menu bar, a short page then scrolled by
// 56 px of nothing. min-h-full fills <main> instead (MEASURED: grey to the
// bottom at 320–1280, empty scroll 56 → 0 under 768, from 768 up unchanged).
// R-13: at 320 px the three steps needed 310 px in 272; under 360 px each step
// is a column, circle over label. From 360 px up nothing changes.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { Onboarding } from './Onboarding';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));

const get = api.get as unknown as Mock;
const NARROW = /^max-\[22\.5rem\]:/;

const renderPage = async () => {
  get.mockImplementation((url: string) => {
    if (url === '/api/accounting/me/') {
      return Promise.resolve({
        status: 200,
        data: { org_id: 'o', org_name: 'Acme Ltd', role: 'owner', base_currency: 'CAD', has_tax_profile: false, opening_balance_choice: null, books_start_date: null },
      });
    }
    if (url === '/api/accounting/accounts/') {
      return Promise.resolve({ status: 200, data: { count: 0, next: null, previous: null, results: [] } });
    }
    return Promise.resolve({ status: 404, data: { detail: 'Not found.' } });
  });
  const view = render(
    <MemoryRouter>
      <Onboarding />
    </MemoryRouter>,
  );
  await screen.findByText('Opening balance');
  return view;
};

const stepButton = (label: string) => screen.getByText(label).closest('button') as HTMLElement;

beforeEach(() => {
  get.mockReset();
});

describe('G61b R-5: the onboarding page fills <main>, not the screen', () => {
  it('its root is min-h-full with the grey background, never min-h-screen', async () => {
    const { container } = await renderPage();
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('min-h-full', 'bg-gray-50');
    expect(root).not.toHaveClass('min-h-screen');
    // Its height classes exactly (G61b review R-8: h-screen, h-dvh or min-h-dvh
    // next to min-h-full would bring the 56 px of empty scroll back).
    const heights = Array.from(root.classList).filter((c) => /^(min-|max-)?h-/.test(c.split(':').pop() as string));
    expect(heights).toEqual(['min-h-full']);
  });
});

describe('G61b R-13: the steps fit at 320 px', () => {
  it('under 360 px each step is a column, circle over label', async () => {
    await renderPage();
    for (const label of ['Tax profile', 'Opening balance', 'Connect a bank']) {
      const b = stepButton(label);
      expect(Array.from(b.classList).filter((c) => NARROW.test(c))).toEqual([
        'max-[22.5rem]:flex-col',
        'max-[22.5rem]:gap-1',
        'max-[22.5rem]:text-center',
      ]);
    }
  });

  it('under 360 px the row aligns the steps at the top and the lines meet the circles', async () => {
    await renderPage();
    const row = stepButton('Opening balance').parentElement as HTMLElement;
    expect(row).toHaveClass('max-[22.5rem]:items-start');
    const lines = Array.from(row.children).filter((el) => el.tagName === 'DIV');
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toHaveClass('flex-1', 'h-px', 'max-[22.5rem]:mt-3.5');
  });

  it('from 360 px up the row and the steps keep their classes', async () => {
    await renderPage();
    const row = stepButton('Opening balance').parentElement as HTMLElement;
    expect(Array.from(row.classList).filter((c) => !NARROW.test(c))).toEqual(['flex', 'items-center', 'gap-3', 'mb-8']);
    expect(stepButton('Tax profile')).toHaveClass('flex', 'items-center', 'gap-2');
  });
});
