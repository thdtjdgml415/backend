import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    process.env.STEAM_API_KEY = 'dummy';
    process.env.STEAM_OPENID_RETURN_URL =
      'http://localhost:8000/auth/steam/callback';
    process.env.JWT_SECRET = 'secret';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/health (GET)', () => {
    return request(app.getHttpAdapter().getInstance())
      .get('/health')
      .expect(200);
  });

  it('/games (GET) should return 401 without auth', () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    return request(app.getHttpAdapter().getInstance())
      .get('/games')
      .expect(401);
  });
});
