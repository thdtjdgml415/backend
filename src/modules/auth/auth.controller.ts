import {
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { AppConfigService } from '../../common/config/app-config.service';
import { AuthService } from './auth.service';
import type { AuthMeResponse } from './auth.types';
import { VoiceService } from '../voice/voice.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: AppConfigService,
    private readonly voiceService: VoiceService,
  ) {}

  @Get('steam')
  steamLogin(@Res() res: Response) {
    return res.redirect(this.authService.buildSteamLoginUrl());
  }

  @Get('steam/callback')
  async steamCallback(
    @Query() query: Record<string, string | string[] | undefined>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.authService.handleSteamCallback(query);

    res.cookie('access_token', encodeURIComponent(result.token), {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      maxAge: 1000 * 60 * 60,
      path: '/',
    });

    const mode = typeof query.mode === 'string' ? query.mode : undefined;
    if (mode === 'json') {
      return res.json({
        steamId: result.steamId,
        authenticated: true,
      });
    }

    const acceptsJson = req.headers.accept?.includes('application/json');
    if (acceptsJson) {
      return res.json({
        steamId: result.steamId,
        authenticated: true,
      });
    }

    return res.redirect(this.config.frontendSuccessUrl);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  async logout(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    await this.voiceService.leaveAllActiveRoomsForUser(user.steamId);

    res.clearCookie('access_token', {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      path: '/',
    });

    return res.json({
      success: true,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): AuthMeResponse {
    return {
      steamId: user.steamId,
    };
  }
}
