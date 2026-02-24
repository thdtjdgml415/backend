import { UnauthorizedException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { TokenService } from './token.service';

describe('TokenService', () => {
  let tokenService: TokenService;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret';
    process.env.JWT_EXPIRES_IN = '1h';
    tokenService = new TokenService(new AppConfigService());
  });

  it('signs and verifies token', () => {
    const token = tokenService.sign('76561198000000000');
    const payload = tokenService.verify(token);

    expect(payload.sub).toBe('76561198000000000');
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it('throws when token is malformed', () => {
    expect(() => tokenService.verify('not.a.jwt')).toThrow(UnauthorizedException);
  });
});
