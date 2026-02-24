import { Module } from '@nestjs/common';
import { AppListSyncService } from './applist-sync.service';
import { AppDetailsSyncService } from './appdetails-sync.service';
import { CatalogSyncController } from './catalog-sync.controller';
import { CatalogSyncService } from './catalog-sync.service';
import { RateLimiterService } from './rate-limiter.service';

@Module({
  controllers: [CatalogSyncController],
  providers: [CatalogSyncService, AppListSyncService, AppDetailsSyncService, RateLimiterService],
  exports: [CatalogSyncService],
})
export class CatalogSyncModule {}
