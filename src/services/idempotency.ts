export enum ClaimResult {
  ALREADY_DONE = 'ALREADY_DONE',
  SUCCESS = 'SUCCESS',
}

enum IdempotencyStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

interface IdempotencyRecord {
  status: IdempotencyStatus;
  inProgressExpiry: number;
}

/**
 * In-memory idempotency store with claim-and-steal semantics.
 * Mirrors production DynamoDB conditional-write pattern from lambda-pay.
 */
export class IdempotencyService {
  private readonly records = new Map<string, IdempotencyRecord>();

  async checkAndClaim(idempotencyKey: string): Promise<ClaimResult> {
    const existing = this.records.get(idempotencyKey);

    if (!existing) {
      this.records.set(idempotencyKey, {
        status: IdempotencyStatus.IN_PROGRESS,
        inProgressExpiry: Date.now(),
      });
      return ClaimResult.SUCCESS;
    }

    if (existing.status === IdempotencyStatus.DONE) {
      return ClaimResult.ALREADY_DONE;
    }

    existing.status = IdempotencyStatus.IN_PROGRESS;
    existing.inProgressExpiry = Date.now();
    return ClaimResult.SUCCESS;
  }

  async markCompleted(idempotencyKey: string): Promise<void> {
    this.records.set(idempotencyKey, {
      status: IdempotencyStatus.DONE,
      inProgressExpiry: Date.now(),
    });
  }
}
