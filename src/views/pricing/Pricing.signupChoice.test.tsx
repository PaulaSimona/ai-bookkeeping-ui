// S98 G46 (Paula's exception, AM-263; U5 pricing/index.tsx:91): signed out,
// the three Bookkeeping Service buttons on /pricing go to
// /register?plan=bookkeeping; signed in, to /accounting/subscription (as
// today). The three Receipt Automation buttons go to the bare /register.
// S98 G60 (AM-444): restated — each Bookkeeping Service button carries its
// own size (Starter, Growth, Pro in page order), signed out and signed in.
// Invented fixtures only.
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { Pricing } from './index';

const LocationProbe = () => {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
};
const location = () => screen.getByTestId('location').textContent;

const renderPricing = (signedIn: boolean) => {
  const store = makeStore();
  store.dispatch(
    setUser(signedIn ? { user: { email: 'someone@example.test', has_tier2: false, memberships: [] } } : null),
  );
  store.dispatch(setInProgress(false));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/pricing']}>
        <Routes>
          <Route path="*" element={<Pricing />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  );
};

// Each button pressed in turn: where it sends the visitor.
const targetsOf = (name: string) =>
  screen.getAllByRole('button', { name }).map((button) => {
    fireEvent.click(button);
    return location();
  });

describe('/pricing buttons', () => {
  it('signed out: the three Bookkeeping Service buttons → /register?plan=bookkeeping with their own size', () => {
    renderPricing(false);
    expect(targetsOf('Start 15-Day Free Trial')).toEqual([
      '/register?plan=bookkeeping&size=starter',
      '/register?plan=bookkeeping&size=growth',
      '/register?plan=bookkeeping&size=pro',
    ]);
  });

  it('signed in: the three Bookkeeping Service buttons → /accounting/subscription with their own size', () => {
    renderPricing(true);
    expect(targetsOf('Start 15-Day Free Trial')).toEqual([
      '/accounting/subscription?size=starter',
      '/accounting/subscription?size=growth',
      '/accounting/subscription?size=pro',
    ]);
  });

  it.each([[false], [true]])('signed in %s: the three Receipt Automation buttons → the bare /register', (signedIn) => {
    renderPricing(signedIn);
    expect(targetsOf('Start Free Trial')).toEqual(['/register', '/register', '/register']);
  });
});
