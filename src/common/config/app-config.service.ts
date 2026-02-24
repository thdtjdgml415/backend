import { Injectable } from '@nestjs/common';

@Injectable()
export class AppConfigService {
  get port(): number {
    return Number(process.env.PORT ?? 8000);
  }

  get steamApiKey(): string {
    return this.require('STEAM_API_KEY');
  }

  get steamOpenIdReturnUrl(): string {
    return this.require('STEAM_OPENID_RETURN_URL');
  }

  get jwtSecret(): string {
    return this.require('JWT_SECRET');
  }

  get jwtExpiresIn(): string {
    return process.env.JWT_EXPIRES_IN ?? '1h';
  }

  get cookieSecure(): boolean {
    return (process.env.COOKIE_SECURE ?? 'false').toLowerCase() === 'true';
  }

  get cacheTtlSeconds(): number {
    return Number(process.env.CACHE_TTL_SECONDS ?? 300);
  }

  get frontendSuccessUrl(): string {
    return process.env.FRONTEND_SUCCESS_URL ?? '/app';
  }

  get databaseUrl(): string | null {
    return process.env.DATABASE_URL ?? null;
  }

  get catalogDefaultLang(): string {
    return process.env.CATALOG_DEFAULT_LANG ?? 'korean';
  }

  get detailWorkerConcurrency(): number {
    return Number(process.env.DETAIL_WORKER_CONCURRENCY ?? 3);
  }

  get detailRateLimitPerSecond(): number {
    return Number(process.env.DETAIL_RATE_LIMIT_PER_SECOND ?? 1);
  }

  get detailRequestIntervalSeconds(): number {
    return Number(process.env.DETAIL_REQUEST_INTERVAL_SECONDS ?? 1);
  }

  get detailMaxRetryCount(): number {
    return Number(process.env.DETAIL_MAX_RETRY_COUNT ?? 3);
  }

  get processingStaleMinutes(): number {
    return Number(process.env.PROCESSING_STALE_MINUTES ?? 15);
  }

  get enableCatalogScheduler(): boolean {
    return (process.env.ENABLE_CATALOG_SCHEDULER ?? 'false').toLowerCase() === 'true';
  }

  get workerEnabled(): boolean {
    return (process.env.WORKER_ENABLED ?? 'true').toLowerCase() === 'true';
  }

  get workerPollIntervalSeconds(): number {
    return Number(process.env.WORKER_POLL_INTERVAL_SECONDS ?? 10);
  }

  get workerRunAppListOnStart(): boolean {
    return (process.env.WORKER_RUN_APPLIST_ON_START ?? 'false').toLowerCase() === 'true';
  }

  get workerRunAppListIntervalHours(): number {
    return Number(process.env.WORKER_RUN_APPLIST_INTERVAL_HOURS ?? 24);
  }

  get workerClaimStaleRunningJobs(): boolean {
    return (process.env.WORKER_CLAIM_STALE_RUNNING_JOBS ?? 'true').toLowerCase() === 'true';
  }

  get workerRunningJobStaleMinutes(): number {
    return Number(process.env.WORKER_RUNNING_JOB_STALE_MINUTES ?? 30);
  }

  get adminApiKey(): string | null {
    return process.env.ADMIN_API_KEY ?? null;
  }

  private require(name: string): string {
    const value = process.env[name];
    if (!value) {
      throw new Error(`${name} is required`);
    }
    return value;
  }
}
