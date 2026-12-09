// S98 FX-UI item 1 (AM-110 #2): BusinessIdentityForm shows a string `detail`
// whole (it showed its first letter); an array still shows its first entry.
// useSaveOrgProfile status-checks the resolved response, so refusals are
// mocked in that shape. Invented fixtures only.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { BusinessIdentityForm } from './BusinessIdentityForm';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), patch: vi.fn() } }));

const patch = api.patch as unknown as Mock<(url: string, body: unknown) => Promise<unknown>>;

const PROFILE = {
  legal_name: 'Invented Holdings Ltd.',
  street_address: '1 Example Street',
  city: 'Exampleville',
  postal_code: 'A1A 1A1',
  name: 'Invented Holdings',
  province_state: 'ON',
  country: 'CA',
};

const submitWith = async (status: number, data: unknown) => {
  patch.mockResolvedValue({ status, data });
  render(
    <MemoryRouter>
      <BusinessIdentityForm profile={PROFILE} isOwner onSaved={vi.fn()} />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save business identity' }));
  await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
};

beforeEach(() => patch.mockReset());

describe('BusinessIdentityForm refusals (item 1)', () => {
  it('a string detail (403) is shown whole, not its first letter', async () => {
    await submitWith(403, { detail: 'Not available on your plan.' });
    expect(await screen.findByText('Not available on your plan.')).toBeInTheDocument();
    expect(screen.queryByText('N')).not.toBeInTheDocument();
  });

  it('an array detail shows its first entry', async () => {
    await submitWith(400, { detail: ['The first sentence.', 'The second sentence.'] });
    expect(await screen.findByText('The first sentence.')).toBeInTheDocument();
    expect(screen.queryByText('The second sentence.')).not.toBeInTheDocument();
  });

  it('a field error still shows its first entry under the field', async () => {
    await submitWith(400, { city: ['Ensure this field has no more than 100 characters.'] });
    expect(await screen.findByText('Ensure this field has no more than 100 characters.')).toBeInTheDocument();
  });
});
