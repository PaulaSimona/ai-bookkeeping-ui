// S98 G61b, commit 4: the staff review queue names one more reason, in exactly
// the words the prompt gives.
import { describe, expect, it } from 'vitest';
import { QUEUE_REASON_LABELS, queueReasonLabel } from './queueTotals';

const WORDS = 'The other side is this business itself. Check if it is a bill or a sale.';

describe('G61b: the queue reason own_business_counterparty', () => {
  it('has its own words, not the code made readable', () => {
    expect(QUEUE_REASON_LABELS.get('own_business_counterparty')).toBe(WORDS);
    expect(queueReasonLabel('own_business_counterparty')).toBe(WORDS);
  });

  it('the label that was there stays as it was', () => {
    expect(QUEUE_REASON_LABELS.get('total_mismatch')).toBe('Total does not match the document');
    expect(Array.from(QUEUE_REASON_LABELS.keys())).toEqual(['total_mismatch', 'own_business_counterparty']);
  });
});
