import { describe, expect, it } from 'vitest';

import { isValidStatusTransition, TERMINAL_STATUSES } from '../src/domain/status-machine.js';
import { PaymentStatus, PaymentType } from '../src/domain/types.js';

describe('status machine', () => {
  it('allows STARTED → PENDING_REDIRECT for deposits', () => {
    expect(
      isValidStatusTransition(PaymentType.DEPOSIT, PaymentStatus.STARTED, PaymentStatus.PENDING_REDIRECT),
    ).toBe(true);
  });

  it('rejects SUCCEEDED → STARTED', () => {
    expect(
      isValidStatusTransition(PaymentType.DEPOSIT, PaymentStatus.SUCCEEDED, PaymentStatus.STARTED),
    ).toBe(false);
  });

  it('marks terminal statuses', () => {
    expect(TERMINAL_STATUSES.has(PaymentStatus.SUCCEEDED)).toBe(true);
    expect(TERMINAL_STATUSES.has(PaymentStatus.PENDING)).toBe(false);
  });
});
