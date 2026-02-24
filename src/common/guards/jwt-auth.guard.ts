import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { TokenService } from '../auth/token.service';

export type AuthenticatedUser = {
  steamId: string;
};

export type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokenService: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request.headers.cookie);

    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    const payload = this.tokenService.verify(token);
    request.user = { steamId: payload.sub };

    return true;
  }

  private extractToken(cookieHeader?: string): string | null {
    if (!cookieHeader) {
      return null;
    }

    const cookies = cookieHeader.split(';').map((v) => v.trim());
    const accessCookie = cookies.find((cookie) =>
      cookie.startsWith('access_token='),
    );

    if (!accessCookie) {
      return null;
    }

    const [, rawToken] = accessCookie.split('=');
    return decodeURIComponent(rawToken ?? '');
  }
}
