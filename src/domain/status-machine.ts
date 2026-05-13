import { PaymentStatus, PaymentType } from './types.js';

/** Legal status transitions per payment type — adapted from production lambda-pay FSM. */
const TRANSITIONS: Record<PaymentType, Partial<Record<PaymentStatus, PaymentStatus[]>>> = {
  [PaymentType.DEPOSIT]: {
    [PaymentStatus.STARTED]: [
      PaymentStatus.PENDING,
      PaymentStatus.PENDING_REDIRECT,
      PaymentStatus.PENDING_3DS,
      PaymentStatus.SUCCEEDED,
      PaymentStatus.FAILED,
      PaymentStatus.ABANDONED,
    ],
    [PaymentStatus.PENDING]: [PaymentStatus.SUCCEEDED, PaymentStatus.FAILED, PaymentStatus.ABANDONED],
    [PaymentStatus.PENDING_REDIRECT]: [
      PaymentStatus.PENDING,
      PaymentStatus.SUCCEEDED,
      PaymentStatus.FAILED,
      PaymentStatus.ABANDONED,
    ],
    [PaymentStatus.PENDING_3DS]: [PaymentStatus.SUCCEEDED, PaymentStatus.FAILED, PaymentStatus.ABANDONED],
    [PaymentStatus.FAILED]: [PaymentStatus.SUCCEEDED],
    [PaymentStatus.SUCCEEDED]: [],
    [PaymentStatus.ABANDONED]: [PaymentStatus.FAILED],
  },
  [PaymentType.WITHDRAWAL]: {
    [PaymentStatus.STARTED]: [PaymentStatus.PENDING, PaymentStatus.PENDING_REDIRECT, PaymentStatus.FAILED],
    [PaymentStatus.PENDING]: [PaymentStatus.SUCCEEDED, PaymentStatus.FAILED],
    [PaymentStatus.PENDING_REDIRECT]: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.ABANDONED],
    [PaymentStatus.SUCCEEDED]: [],
    [PaymentStatus.FAILED]: [],
    [PaymentStatus.ABANDONED]: [PaymentStatus.FAILED],
  },
};

export function isValidStatusTransition(
  type: PaymentType,
  fromStatus: PaymentStatus,
  toStatus: PaymentStatus,
): boolean {
  if (fromStatus === toStatus) {
    return true;
  }
  const allowed = TRANSITIONS[type][fromStatus];
  return allowed !== undefined && allowed.includes(toStatus);
}

export const TERMINAL_STATUSES = new Set<PaymentStatus>([
  PaymentStatus.SUCCEEDED,
  PaymentStatus.FAILED,
  PaymentStatus.ABANDONED,
]);
