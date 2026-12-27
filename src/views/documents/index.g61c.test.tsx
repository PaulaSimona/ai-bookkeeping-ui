// S98 G61c (AM-485, Tier 1 exception): an upload on /documents writes no token
// and no file name to the console. Sentry keeps console lines, so whatever is
// printed here would travel with the next error report of that tab.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { Documents } from './index';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const TOKEN = 'tok-CANARY-TOKEN';
const FILE_NAME = 'CANARY-FILE Dana Ruiz receipt.pdf';

type Spies = Record<'log' | 'info' | 'warn' | 'error' | 'debug', ReturnType<typeof vi.spyOn>>;
let spies: Spies;

beforeEach(() => {
  localStorage.setItem('ai-bk-token', TOKEN);
  get.mockReset();
  post.mockReset();
  get.mockResolvedValue({ status: 200, data: [] });
  spies = {
    log: vi.spyOn(console, 'log').mockImplementation(() => undefined),
    info: vi.spyOn(console, 'info').mockImplementation(() => undefined),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    error: vi.spyOn(console, 'error').mockImplementation(() => undefined),
    debug: vi.spyOn(console, 'debug').mockImplementation(() => undefined),
  };
});

const printed = () =>
  Object.values(spies).flatMap((s) =>
    s.mock.calls.map((args: unknown[]) => args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a) ?? String(a))).join(' ')),
  );

const upload = async () => {
  const user = userEvent.setup();
  const { container } = render(<MemoryRouter><Documents /></MemoryRouter>);
  await waitFor(() => expect(get).toHaveBeenCalledWith('/api/documents/'));
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File(['%PDF-1.4'], FILE_NAME, { type: 'application/pdf' }));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  // the upload still sends the file under its name (positive control)
  expect(post.mock.calls[0][0]).toBe('/api/documents/upload');
  expect((post.mock.calls[0][1] as { name: string }).name).toBe(FILE_NAME);
};

const nothingPrinted = () => {
  const lines = printed();
  expect(lines.filter((l) => l.includes('[upload]'))).toEqual([]);
  expect(lines.filter((l) => /CANARY|tok-/.test(l))).toEqual([]);
};

describe('the upload on /documents writes no token and no file name to the console', () => {
  it('a stored upload (201): nothing printed, the list is read again', async () => {
    post.mockResolvedValue({ status: 201, data: { id: 9, name: FILE_NAME } });
    await upload();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    nothingPrinted();
  });

  it('a refused upload: nothing printed; the server\'s words are shown as before', async () => {
    post.mockResolvedValue({ status: 400, data: { error_code: 'bad_file', error: `Could not read ${FILE_NAME}` } });
    await upload();
    expect(await screen.findByText(`Could not read ${FILE_NAME}`)).toBeInTheDocument();
    nothingPrinted();
  });

  it('a failed upload (the request throws): nothing printed; the fallback words are shown as before', async () => {
    post.mockRejectedValue(new Error(`network down while sending ${FILE_NAME} with Bearer ${TOKEN}`));
    await upload();
    expect(await screen.findByText('Upload failed. Please try again.')).toBeInTheDocument();
    nothingPrinted();
  });
});
