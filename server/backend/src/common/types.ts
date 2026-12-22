import { Role } from '@prisma/client';
import { Request } from 'express';

export interface AuthUser {
  id: string;
  role: Role;
}
export type AuthedRequest = Request & { user?: AuthUser };
