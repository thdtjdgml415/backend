import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { AppConfigService } from '../config/app-config.service';

@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.config.adminApiKey;
    if (!required) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const provided = req.headers['x-admin-key'];

    if (provided !== required) {
      throw new UnauthorizedException('Invalid admin api key');
    }

    return true;
  }
}
