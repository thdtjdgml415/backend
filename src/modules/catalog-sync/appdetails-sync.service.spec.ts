import { AppDetailsSyncService } from './appdetails-sync.service';

describe('AppDetailsSyncService retry schedule', () => {
  it('returns increasing backoff', () => {
    const service = new AppDetailsSyncService(
      {} as never,
      {} as never,
      {} as never,
      {
        processingStaleMinutes: 15,
        detailWorkerConcurrency: 3,
        detailRateLimitPerSecond: 2,
        detailMaxRetryCount: 3,
      } as never,
      {} as never,
    );

    const now = Date.now();
    const first = (service as unknown as { getRetryAt: (attempt: number) => Date }).getRetryAt(1).getTime();
    const second = (service as unknown as { getRetryAt: (attempt: number) => Date }).getRetryAt(2).getTime();
    const third = (service as unknown as { getRetryAt: (attempt: number) => Date }).getRetryAt(3).getTime();

    expect(first - now).toBeGreaterThanOrEqual(55_000);
    expect(second - first).toBeGreaterThanOrEqual(200_000);
    expect(third - second).toBeGreaterThanOrEqual(500_000);
  });
});
