import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { CatalogService } from './catalog.service';

@Controller('catalog/apps')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  async listApps(
    @Query('query') query?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
    @Query('type') type?: string,
    @Query('isFree') isFreeRaw?: string,
    @Query('released') releasedRaw?: string,
  ) {
    const page = Math.max(1, Number(pageRaw ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeRaw ?? 20)));

    return this.catalogService.listApps({
      query,
      page,
      pageSize,
      type,
      isFree: parseOptionalBoolean(isFreeRaw),
      released: parseOptionalBoolean(releasedRaw),
    });
  }

  @Get(':appId/inspect')
  async inspectApp(@Param('appId', ParseIntPipe) appId: number) {
    return this.catalogService.inspectApp(appId);
  }

  @Get(':appId')
  async getApp(@Param('appId', ParseIntPipe) appId: number) {
    return this.catalogService.getApp(appId);
  }
}

function parseOptionalBoolean(value?: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  return undefined;
}
