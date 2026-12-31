// INV-5W commit 2 (AM-564 B 7; F-S1, F-S4): "E-mail the link" refused with the
// code person_email_limit (link_service.EMAIL_LIMIT: no wait in it) says the
// day's sentence. Every other 429: as before, by its wait.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { mailLink } from './useForemanLink';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
const post = api.post as unknown as Mock<(...a: unknown[]) => Promise<unknown>>;
const DAY = 'You e-mailed this link 5 times today. Try again tomorrow, or press Copy link.';
const HOUR = 'Too many e-mails in one hour. Try again later.';
const SERVER = 'The link was e-mailed to Dave Miller 5 times in the last 24 hours. Try again tomorrow.';

beforeEach(() => post.mockReset());

describe('AM-564 B 7: a 429 of "E-mail the link"', () => {
  it.each([
    ['the code, no wait', DAY, { code: 'person_email_limit', detail: SERVER }, {}],
    ['the code, and a short wait beside it (F-S4)', DAY, { code: 'person_email_limit', detail: SERVER }, { 'retry-after': '600' }],
    ['no code, 3594 seconds (the user\'s hour)', HOUR, { detail: 'Request was throttled. Expected available in 3594 seconds.' }, {}],
    ['no code, 86400 seconds (the older server\'s day)', DAY, { detail: 'Request was throttled. Expected available in 86400 seconds.' }, {}],
    ['no code, the server\'s sentence without a wait', HOUR, { detail: SERVER }, {}],
    ['another code', HOUR, { code: 'something_else', detail: SERVER }, {}],
  ])('%s', async (_what, words, data, headers) => {
    post.mockResolvedValue({ status: 429, data, headers });
    expect(await mailLink('p1', () => true)).toEqual({ kind: 'refused', words });
  });

  it('the code on another status is not the day\'s limit: the server\'s own words', async () => {
    post.mockResolvedValue({ status: 409, data: { code: 'person_email_limit', detail: 'Other words.' }, headers: {} });
    expect(await mailLink('p1', () => true)).toEqual({ kind: 'refused', words: 'Other words.' });
  });
});
