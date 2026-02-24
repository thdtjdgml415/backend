import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminApiKeyGuard } from '../../common/guards/admin-api-key.guard';
import { CatalogSyncService } from './catalog-sync.service';

@Controller('admin/catalog/sync')
@UseGuards(AdminApiKeyGuard)
export class CatalogSyncController {
  constructor(private readonly catalogSyncService: CatalogSyncService) {}

  @Post('applist')
  async syncAppList() {
    return this.catalogSyncService.runAppListSync();
  }

  @Post('details')
  async syncDetails() {
    return this.catalogSyncService.runDetailSync();
  }

  @Get('jobs/:jobId')
  async getJob(@Param('jobId') jobId: string) {
    const job = await this.catalogSyncService.getJob(jobId);
    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return job;
  }
}
