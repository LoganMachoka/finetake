import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC } from '../decorators';
import { AuthedRequest } from '../types';

/**
 * Global guard. Every route requires a valid access token unless @Public().
 * On @Public() routes a valid token is still parsed (optional auth) so handlers
 * can personalise responses; an invalid token on a public route is ignored.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}


  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC,
      [ctx.getHandler(), ctx.getClass()],
    );
  
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice(7)
      : undefined;
  
    console.log('[JWT GUARD]', {
      path: req.url,
      method: req.method,
      isPublic,
      hasAuthorizationHeader: !!header,
      hasBearerToken: !!token,
      existingUser: req.user,
    });
  
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException();
    }
  
    try {
      const payload = await this.jwt.verifyAsync<{
        sub: string;
        role: any;
      }>(token, {
        algorithms: ['HS256'],
      });
  
      console.log('[JWT VERIFIED]', {
        sub: payload.sub,
        role: payload.role,
      });
  
      req.user = {
        id: payload.sub,
        role: payload.role,
      };
  
      console.log('[JWT USER ATTACHED]', req.user);
  
      return true;
    } catch (error) {
      console.error('[JWT ERROR]', error);
  
      if (isPublic) return true;
      throw new UnauthorizedException();
    }
  }
  
}
