import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { loadEnvFile } from './common/config/load-env';

async function bootstrap() {
  loadEnvFile();
  const app = await NestFactory.create(AppModule);
  const config = app.get(AppConfigService);

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors({
    origin: true,
    credentials: true,
  });

  await app.listen(config.port);
}

void bootstrap();
