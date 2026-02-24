import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { LoggerMiddleware } from './common/middlewares/logger.middleware';
import { CoreModule } from './core.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CatalogSyncModule } from './modules/catalog-sync/catalog-sync.module';
import { GamesModule } from './modules/games/games.module';
import { VoiceModule } from './modules/voice/voice.module';

@Module({
  imports: [
    CoreModule,
    AuthModule,
    GamesModule,
    CatalogModule,
    CatalogSyncModule,
    VoiceModule,
  ],
  controllers: [AppController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
