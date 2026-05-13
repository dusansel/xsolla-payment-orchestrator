import { InvalidStatusTransitionError } from './errors.js';
import { isValidStatusTransition } from './status-machine.js';
import { Payment, PaymentAccount, PaymentStatus, PaymentType } from './types.js';

export class PaymentStore {
  private readonly payments = new Map<string, Payment>();
  private readonly byRef = new Map<string, Payment>();
  private readonly accounts = new Map<string, PaymentAccount>();

  create(payment: Payment): Payment {
    this.payments.set(payment.paymentId, payment);
    return payment;
  }

  findById(paymentId: string): Payment | undefined {
    return this.payments.get(paymentId);
  }

  findByRef(ref: string): Payment | undefined {
    return this.byRef.get(ref);
  }

  update(paymentId: string, patch: Partial<Payment>): Payment {
    const current = this.payments.get(paymentId);
    if (!current) {
      throw new Error(`Payment ${paymentId} not found`);
    }

    const nextStatus = patch.status ?? current.status;
    if (!isValidStatusTransition(current.type, current.status, nextStatus)) {
      throw new InvalidStatusTransitionError(current.status, nextStatus);
    }

    const updated: Payment = {
      ...current,
      ...patch,
      status: nextStatus,
      updatedAt: Date.now(),
    };

    this.payments.set(paymentId, updated);
    if (updated.ref) {
      this.byRef.set(updated.ref, updated);
    }
    return updated;
  }

  upsertAccount(account: PaymentAccount): PaymentAccount {
    this.accounts.set(account.accountId, account);
    return account;
  }

  findAccountByToken(token: string): PaymentAccount | undefined {
    return [...this.accounts.values()].find(a => a.token === token);
  }
}

export function buildPayment(
  input: Omit<Payment, 'status' | 'createdAt' | 'updatedAt'> & { status?: PaymentStatus; type?: PaymentType },
): Payment {
  const now = Date.now();
  return {
    type: PaymentType.DEPOSIT,
    status: PaymentStatus.STARTED,
    ...input,
    createdAt: now,
    updatedAt: now,
  };
}
