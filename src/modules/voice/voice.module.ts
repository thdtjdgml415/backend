import { Module } from '@nestjs/common';
import { VoiceController } from './voice.controller';
import { VoiceSchemaService } from './voice-schema.service';
import { VoiceService } from './voice.service';

@Module({
  controllers: [VoiceController],
  providers: [VoiceSchemaService, VoiceService],
  exports: [VoiceService],
})
export class VoiceModule {}
