// S98 G46 (Paula's exception, AM-263; U5): /register stores the Bookkeeping
// Service sign-up flag only after a successful registration, only for the
// exact marker ?plan=bookkeeping; the line under "Create account" reads
// "Bookkeeping Service: 15-day free trial" for a marker visitor and today's
// "Free trial — no credit card required" for everyone else. DENY first.
// Invented fixtures only; the registration call is mocked.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Register } from './Register';

const MARKER_LINE = 'Bookkeeping Service: 15-day free trial';
const TODAY_LINE = 'Free trial — no credit card required';

const LocationProbe = () => {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
};
const location = () => screen.getByTestId('location').textContent;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="/check-email" element={<p>check your e-mail page</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );

const fillAndSubmit = async (email = 'new.owner@example.test') => {
  fireEvent.change(screen.getByPlaceholderText('Jane'), { target: { value: 'Nadia' } });
  fireEvent.change(screen.getByPlaceholderText('Smith'), { target: { value: 'Owner' } });
  const [mail, confirmMail] = screen.getAllByPlaceholderText('you@company.com');
  fireEvent.change(mail, { target: { value: email } });
  fireEvent.change(confirmMail, { target: { value: email } });
  const [, region] = screen.getAllByRole('combobox');
  fireEvent.change(region, { target: { value: 'BC' } });
  fireEvent.change(screen.getByPlaceholderText('Min. 8 characters'), { target: { value: 'Str0ng!pass' } });
  fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'Str0ng!pass' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  });
};

const registered = (email: string) => ({ status: 201, data: { requires_verification: true, email } });

const flagKeys = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    .filter((k) => k.startsWith('t2.signupChoice.'))
    .sort();

let post: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  post = vi.spyOn(axios, 'post');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('DENY 3: nothing stored without a completed sign-up', () => {
  it('opened with the marker and left: nothing stored', () => {
    const { unmount } = renderAt('/register?plan=bookkeeping');
    expect(screen.getByText(MARKER_LINE)).toBeInTheDocument();
    unmount();
    expect(flagKeys()).toEqual([]);
    expect(post).not.toHaveBeenCalled();
  });

  it('a failed registration (400) with the marker: nothing stored, still on /register', async () => {
    post.mockRejectedValue({ response: { status: 400, data: { email: ['A user with this e-mail already exists.'] } } });
    renderAt('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(screen.getByText('A user with this e-mail already exists.')).toBeInTheDocument());
    expect(post).toHaveBeenCalledTimes(1);
    expect(flagKeys()).toEqual([]);
    expect(location()).toBe('/register?plan=bookkeeping');
  });

  it('a failed registration (500) with the marker: nothing stored', async () => {
    post.mockRejectedValue({ response: { status: 500, data: {} } });
    renderAt('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(screen.getByText('Something went wrong. Please try again.')).toBeInTheDocument());
    expect(flagKeys()).toEqual([]);
  });

  it('no marker + a successful registration: nothing stored, today\'s line', async () => {
    post.mockResolvedValue(registered('new.owner@example.test'));
    renderAt('/register');
    expect(screen.getByText(TODAY_LINE)).toBeInTheDocument();
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    expect(flagKeys()).toEqual([]);
  });
});

describe('DENY 4: only the exact marker counts', () => {
  it.each([
    ['receipts', '/register?plan=receipts'],
    ['empty', '/register?plan='],
    ['BOOKKEEPING', '/register?plan=BOOKKEEPING'],
    ['bookkeeping2', '/register?plan=bookkeeping2'],
  ])('plan=%s + success: nothing stored, today\'s line', async (_l, path) => {
    post.mockResolvedValue(registered('new.owner@example.test'));
    renderAt(path);
    expect(screen.getByText(TODAY_LINE)).toBeInTheDocument();
    expect(screen.queryByText(MARKER_LINE)).not.toBeInTheDocument();
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    expect(flagKeys()).toEqual([]);
  });
});

describe('14: the line under "Create account" (Register.tsx:162)', () => {
  it('without the marker: today\'s line, byte for byte, and not the new one', () => {
    renderAt('/register');
    const line = screen.getByText(TODAY_LINE);
    expect(line.textContent).toBe('Free trial — no credit card required');
    expect(line.tagName).toBe('P');
    expect(line.className).toBe('mt-1 text-sm text-gray-500');
    expect(document.body.textContent).not.toContain('Bookkeeping Service');
  });

  it('with the marker: exactly "Bookkeeping Service: 15-day free trial", and not today\'s line', () => {
    renderAt('/register?plan=bookkeeping');
    const line = screen.getByText(MARKER_LINE);
    expect(line.textContent).toBe('Bookkeeping Service: 15-day free trial');
    expect(line.tagName).toBe('P');
    expect(line.className).toBe('mt-1 text-sm text-gray-500');
    expect(screen.queryByText(TODAY_LINE)).not.toBeInTheDocument();
  });
});

describe('12: the positive path', () => {
  it('the marker + a successful registration: the flag for the server\'s lower-cased e-mail, then /check-email', async () => {
    // The server's answer, not what was typed, names the account.
    post.mockResolvedValue(registered('New.Owner@Example.TEST'));
    renderAt('/register?plan=bookkeeping');
    expect(flagKeys()).toEqual([]);
    await fillAndSubmit('typed.address@example.test');
    await waitFor(() => expect(location()).toBe('/check-email'));
    expect(flagKeys()).toEqual(['t2.signupChoice.new.owner@example.test']);
    const stored = Number(localStorage.getItem('t2.signupChoice.new.owner@example.test'));
    expect(Number.isFinite(stored)).toBe(true);
    expect(Math.abs(Date.now() - stored)).toBeLessThan(60_000);
  });

  it('storage that throws on write: no error, the visitor still reaches /check-email', async () => {
    post.mockResolvedValue(registered('new.owner@example.test'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    renderAt('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
  });
});
