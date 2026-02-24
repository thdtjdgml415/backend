import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { VoiceSchemaService } from '../voice/voice-schema.service';

@Module({
  controllers: [CatalogController],
  providers: [CatalogService, VoiceSchemaService],
})
export class CatalogModule {}
