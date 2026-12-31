// INV-5W commit 4 (AM-566 5): the time limit of the five requests, with the real
// wrapper (utils/api.tsx, unchanged): it takes the limit given with the request,
// and a request past it comes back as undefined, not as a rejection.
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from '@/utils/api';
import { createCreditNote, createInvoice, issueInvoice, recordInvoicePayment, sendInvoice, voidInvoice } from './useSalesInvoices';

const FIVE: [string, () => Promise<unknown>][] = [
  ['issue', () => issueInvoice('inv-1')],
  ['void', () => voidInvoice('inv-1', 'Wrong client')],
  ['payments', () => recordInvoicePayment('inv-1', { amount: '10', payment_date: '2026-12-30' })],
  ['credit-notes', () => createCreditNote('inv-1', [])],
  ['send', () => sendInvoice('inv-1', 'ap@harbourview.example')],
];
const before = api.defaults.adapter;
let seen: InternalAxiosRequestConfig[];

beforeEach(() => {
  seen = [];
  api.defaults.adapter = (config) => {
    seen.push(config);
    return Promise.reject(new AxiosError('timeout of 60000ms exceeded', AxiosError.ECONNABORTED, config));
  };
});
afterEach(() => { api.defaults.adapter = before; });

describe('AM-566 5: a time limit of 60 seconds', () => {
  it.each(FIVE)('%s: the limit reaches the request; past it, no answer (undefined) and no second request', async (what, ask) => {
    await expect(ask()).resolves.toBeUndefined();
    expect(seen.map((c) => [c.url, c.timeout])).toEqual([[`/api/accounting/sales-invoices/inv-1/${what}/`, 60000]]);
  });

  it('no other request gets one: the wrapper is as it was', async () => {
    await createInvoice({} as Parameters<typeof createInvoice>[0]);
    expect(seen.map((c) => c.timeout)).toEqual([0]);
    expect(api.defaults.timeout).toBe(0);
  });
});
