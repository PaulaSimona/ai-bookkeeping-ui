// S98 G50 (AM-352): the setup page offers a person's help (N3, mailto
// support@) under its unchanged header sentence, for every viewer. Texts are
// written out here, not imported, so a changed source text fails.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { Onboarding } from './Onboarding';

const ORG = '11111111-1111-4111-8111-111111111111';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));

const get = api.get as unknown as Mock;

const N3 = 'Not sure what to choose? Email Paula, our human bookkeeper, at support@ai-bookkeeping.ai.';
const HEADER = 'Three quick steps so the accounting agent can treat every document correctly.';

const serve = (role: 'owner' | 'accountant', hasTaxProfile: boolean, choice: string | null) => {
  get.mockImplementation((url: string) => {
    if (url === '/api/accounting/me/') {
      return Promise.resolve({
        status: 200,
        data: {
          org_id: ORG,
          org_name: 'Acme Ltd',
          role,
          base_currency: 'CAD',
          has_tax_profile: hasTaxProfile,
          opening_balance_choice: choice,
          books_start_date: choice ? '2026-01-01' : null,
        },
      });
    }
    if (url === '/api/accounting/tax-profile/') {
      return Promise.resolve(
        hasTaxProfile
          ? { status: 200, data: { country: 'CA', gst_hst_registered: true, province: 'ON', home_currency: 'CAD' } }
          : { status: 404, data: { detail: 'Not found.' } },
      );
    }
    if (url === '/api/accounting/accounts/') {
      return Promise.resolve({ status: 200, data: { count: 0, next: null, previous: null, results: [] } });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <Onboarding />
    </MemoryRouter>,
  );

beforeEach(() => {
  get.mockReset();
});

describe('DENY: no help line before the page has loaded', () => {
  it('while loading: the loader only, no help line', () => {
    get.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.queryByTestId('onboarding-help')).toBeNull();
    expect(screen.queryByText(/Email Paula/)).toBeNull();
  });
});

describe('H4: N3 with the mailto link under the unchanged header sentence', () => {
  it.each([
    ['owner', true, null],
    ['accountant', true, null],
    ['owner', false, null],
    ['accountant', false, null],
    ['owner', true, 'starting_fresh'],
  ] as const)('%s (tax profile %s, opening balance %s)', async (role, hasTaxProfile, choice) => {
    serve(role, hasTaxProfile, choice);
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Set up your books' })).toBeInTheDocument();
    const header = screen.getByText(HEADER);
    expect(header.tagName).toBe('P');
    expect(header.textContent).toBe(HEADER);
    const help = screen.getByTestId('onboarding-help');
    expect(help.textContent).toBe(N3);
    // Directly under the header sentence, inside the header block.
    expect(header.nextElementSibling).toBe(help);
    const mail = screen.getByRole('link', { name: 'support@ai-bookkeeping.ai' });
    expect(help.contains(mail)).toBe(true);
    expect(mail.getAttribute('href')).toBe('mailto:support@ai-bookkeeping.ai');
    expect(screen.getAllByText(/Email Paula/)).toHaveLength(1);
    if (role === 'accountant') {
      expect(screen.getByText(/Only the account owner can edit these settings/)).toBeInTheDocument();
    }
  });
});
