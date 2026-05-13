import { describe, expect, it } from 'vitest';

import { ClaimResult, IdempotencyService } from '../src/services/idempotency.js';

describe('IdempotencyService', () => {
  it('claims a new key', async () => {
    const service = new IdempotencyService();
    expect(await service.checkAndClaim('key-1')).toBe(ClaimResult.SUCCESS);
  });

  it('returns ALREADY_DONE after markCompleted', async () => {
    const service = new IdempotencyService();
    await service.checkAndClaim('key-2');
    await service.markCompleted('key-2');
    expect(await service.checkAndClaim('key-2')).toBe(ClaimResult.ALREADY_DONE);
  });

  it('steals orphaned IN_PROGRESS claims', async () => {
    const service = new IdempotencyService();
    expect(await service.checkAndClaim('key-3')).toBe(ClaimResult.SUCCESS);
    expect(await service.checkAndClaim('key-3')).toBe(ClaimResult.SUCCESS);
  });
});
