import { ConflictException, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { loadEnvFile } from './common/config/load-env';
import { CatalogSyncService } from './modules/catalog-sync/catalog-sync.service';

const logger = new Logger('CatalogWorker');

async function bootstrapWorker() {
  loadEnvFile();

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  const config = app.get(AppConfigService);
  const catalogSyncService = app.get(CatalogSyncService);

  if (!config.workerEnabled) {
    logger.log('WORKER_ENABLED=false, worker exits without starting loop.');
    await app.close();
    return;
  }

  if (config.workerClaimStaleRunningJobs) {
    const recovered = await catalogSyncService.claimStaleRunningJobs();
    if (recovered > 0) {
      logger.warn(`Recovered stale running jobs: ${recovered}`);
    }
  }

  let shouldRun = true;
  const stop = async () => {
    shouldRun = false;
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void stop();
  });
  process.on('SIGTERM', () => {
    void stop();
  });

  let lastAppListRunAt = Date.now();
  if (config.workerRunAppListOnStart) {
    await runAppListAndDetails(catalogSyncService);
    lastAppListRunAt = Date.now();
  }

  logger.log(
    `Worker loop started (poll=${config.workerPollIntervalSeconds}s, applistInterval=${config.workerRunAppListIntervalHours}h)`,
  );

  while (shouldRun) {
    const cycleStartedAt = Date.now();
    try {
      const now = Date.now();
      const appListIntervalMs =
        config.workerRunAppListIntervalHours * 60 * 60 * 1000;
      const shouldRunAppList =
        appListIntervalMs > 0 && now - lastAppListRunAt >= appListIntervalMs;

      logger.log(
        `Worker cycle started (mode=${shouldRunAppList ? 'applist+details' : 'details-only'})`,
      );

      if (shouldRunAppList) {
        await runAppListAndDetails(catalogSyncService);
        lastAppListRunAt = Date.now();
      } else {
        await catalogSyncService.runDetailSync();
      }

      logger.log(`Worker cycle completed (${Date.now() - cycleStartedAt}ms)`);
    } catch (error) {
      if (error instanceof ConflictException) {
        logger.debug('Another worker/job is already running. Skip this cycle.');
      } else {
        logger.error(
          'Worker cycle failed',
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    await sleep(config.workerPollIntervalSeconds * 1000);
  }
}

async function runAppListAndDetails(catalogSyncService: CatalogSyncService) {
  try {
    await catalogSyncService.runAppListSync();
  } catch (error) {
    if (!(error instanceof ConflictException)) {
      throw error;
    }
  }

  await catalogSyncService.runDetailSync();
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

void bootstrapWorker();
