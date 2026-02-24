import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { AppConfigService } from '../config/app-config.service';

type TokenPayload = {
  sub: string;
  iat: number;
  exp: number;
};

@Injectable()
export class TokenService {
  constructor(private readonly config: AppConfigService) {}

  sign(steamId: string): string {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + this.parseDuration(this.config.jwtExpiresIn);
    const payload: TokenPayload = { sub: steamId, iat: now, exp };

    const header = this.base64UrlEncode(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    );
    const body = this.base64UrlEncode(JSON.stringify(payload));
    const signature = this.signPart(`${header}.${body}`);

    return `${header}.${body}.${signature}`;
  }

  verify(token: string): TokenPayload {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Invalid token format');
    }

    const [header, body, signature] = parts;
    const expected = this.signPart(`${header}.${body}`);
    if (signature !== expected) {
      throw new UnauthorizedException('Invalid token signature');
    }

    let payload: TokenPayload;
    try {
      payload = JSON.parse(this.base64UrlDecode(body)) as TokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid token payload');
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      throw new UnauthorizedException('Token expired');
    }

    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token subject');
    }

    return payload;
  }

  private signPart(value: string): string {
    const digest = createHmac('sha256', this.config.jwtSecret)
      .update(value)
      .digest('base64');
    return this.toBase64Url(digest);
  }

  private parseDuration(duration: string): number {
    const match = duration.trim().match(/^(\d+)([smhd])$/i);
    if (!match) {
      return 3600;
    }

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };

    return amount * multipliers[unit];
  }

  private base64UrlEncode(value: string): string {
    return this.toBase64Url(Buffer.from(value).toString('base64'));
  }

  private base64UrlDecode(value: string): string {
    const padding =
      value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + padding;
    return Buffer.from(base64, 'base64').toString('utf8');
  }

  private toBase64Url(base64Value: string): string {
    return base64Value
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
}
