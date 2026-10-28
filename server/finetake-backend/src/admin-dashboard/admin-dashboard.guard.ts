
import {
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Injectable,
    UnauthorizedException,
  } from '@nestjs/common';
  import { Role } from '@prisma/client';
  import type { AuthedRequest } from '../common/types';
  
  @Injectable()
  export class AdminDashboardGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const request =
        context.switchToHttp().getRequest<AuthedRequest>();
  
      if (!request.user?.id || !request.user.role) {
        throw new UnauthorizedException(
          'Authentication is required.',
        );
      }
  
      if (request.user.role !== Role.SUPER_ADMIN) {
        throw new ForbiddenException(
          'This endpoint is available to super administrators only.',
        );
      }
  
      return true;
    }
  }
  