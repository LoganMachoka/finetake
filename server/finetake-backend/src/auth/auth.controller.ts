import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { CurrentUser, Public } from '../common/decorators';
import { AuthUser } from '../common/types';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const COOKIE = 'ft_rt';
const COOKIE_PATH = '/api/v1/auth';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({
    summary:
      'Create an account. Returns an access token; refresh token is set as an httpOnly cookie.',
  })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.register(dto, req.ip);
    this.setCookie(res, r.refreshToken);
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @ApiOperation({
    summary: 'Login. Locks the account for 15 min after 5 failed attempts.',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.login(dto, req.ip);
    this.setCookie(res, r.refreshToken);
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @ApiCookieAuth(COOKIE)
  @ApiOperation({
    summary: 'Rotate the refresh cookie and get a new access token.',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const r = await this.auth.refresh(req.cookies?.[COOKIE], req.ip);
      this.setCookie(res, r.refreshToken);
      return { accessToken: r.accessToken, user: r.user };
    } catch (e) {
      this.clearCookie(res);
      throw e instanceof UnauthorizedException
        ? e
        : new UnauthorizedException();
    }
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  @ApiOperation({
    summary: 'Revoke the current refresh-token family and clear the cookie.',
  })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(req.cookies?.[COOKIE]);
    this.clearCookie(res);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current authenticated user' })
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    return this.auth.publicUser(u);
  }

  private setCookie(res: Response, token: string) {
    const secure = this.config.get('COOKIE_SECURE', { infer: true });
    // secure=true (prod/https)  -> SameSite=None (required for cross-site XHR)
    // secure=false (dev/http)   -> SameSite=Lax  (browsers reject None without Secure)
    const sameSite: 'lax' | 'none' = secure ? 'none' : 'lax';

    res.cookie(COOKIE, token, {
      httpOnly: true,
      secure,
      sameSite,
      path: COOKIE_PATH,
      maxAge:
        this.config.get('REFRESH_TTL_DAYS', { infer: true }) * 86_400_000,
    });
  }

  private clearCookie(res: Response) {
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
  }
}