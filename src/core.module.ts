import { Global, Module } from '@nestjs/common';
import { TokenService } from './common/auth/token.service';
import { InMemoryTtlCacheService } from './common/cache/in-memory-ttl-cache.service';
import { AppConfigService } from './common/config/app-config.service';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { AdminApiKeyGuard } from './common/guards/admin-api-key.guard';
import { SteamApiClient } from './integrations/steam/steam-api.client';
import { SteamCatalogClient } from './integrations/steam/steam-catalog.client';
import { DbService } from './infra/db/db.service';
import { CatalogSchemaService } from './infra/db/catalog-schema.service';

@Global()
@Module({
  providers: [
    AppConfigService,
    TokenService,
    InMemoryTtlCacheService,
    SteamApiClient,
    SteamCatalogClient,
    DbService,
    CatalogSchemaService,
    JwtAuthGuard,
    AdminApiKeyGuard,
  ],
  exports: [
    AppConfigService,
    TokenService,
    InMemoryTtlCacheService,
    SteamApiClient,
    SteamCatalogClient,
    DbService,
    CatalogSchemaService,
    JwtAuthGuard,
    AdminApiKeyGuard,
  ],
})
export class CoreModule {}
