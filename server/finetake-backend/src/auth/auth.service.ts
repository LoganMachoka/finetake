import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { AuditService } from '../common/audit.service';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto, ip?: string) {
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    try {
      const user = await this.prisma.user.create({
        data: { email: dto.email, passwordHash, handle: dto.handle, displayName: dto.displayName.trim(), role: dto.role as Role },
      });
      await this.audit.log('USER_REGISTERED', 'User', { actorId: user.id, entityId: user.id, ip });
      return this.issue(user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email or handle is already in use');
      }
      throw e;
    }
  }

  async login(dto: LoginDto, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    // Equalise timing whether or not the account exists.
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const now = new Date();

    if (user?.lockedUntil && user.lockedUntil > now) {
      await argon2.verify(hash, dto.password).catch(() => false);
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await argon2.verify(hash, dto.password).catch(() => false);
    if (!user || !ok || user.status !== 'ACTIVE') {
      if (user && !ok) {
        const failed = user.failedLogins + 1;
        await this.prisma.user.update({
          where: { id: user.id },
          data: failed >= MAX_FAILED
            ? { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) }
            : { failedLogins: failed },
        });
        await this.audit.log('LOGIN_FAILED', 'User', { entityId: user.id, ip });
      }
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.failedLogins > 0 || user.lockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    }
    await this.audit.log('LOGIN_SUCCESS', 'User', { actorId: user.id, entityId: user.id, ip });
    return this.issue(user);
  }

  /** Rotating refresh tokens with reuse detection: replaying a used token revokes the whole family. */
  async refresh(rawToken: string | undefined, ip?: string) {
    if (!rawToken) throw new UnauthorizedException();
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { user: true } });
    if (!record) throw new UnauthorizedException();

    if (record.revokedAt) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log('REFRESH_REUSE_DETECTED', 'User', { actorId: record.userId, entityId: record.userId, ip });
      throw new UnauthorizedException();
    }
    if (record.expiresAt < new Date() || record.user.status !== 'ACTIVE') throw new UnauthorizedException();

    // Atomic claim: only one concurrent request can rotate this token.
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: record.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) throw new UnauthorizedException();
    return this.issue(record.user, record.familyId, record.id);
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
    if (record) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  }

  private async issue(user: User, familyId: string = randomUUID(), replacedFrom?: string) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const refreshToken = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TTL_DAYS', { infer: true });
    const created = await this.prisma.refreshToken.create({
      data: { userId: user.id, familyId, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + days * 86_400_000) },
    });
    if (replacedFrom) await this.prisma.refreshToken.update({ where: { id: replacedFrom }, data: { replacedBy: created.id } });
    return { accessToken, refreshToken, user: this.publicUser(user) };
  }

  publicUser(u: User) {
    return { id: u.id, email: u.email, role: u.role, handle: u.handle, displayName: u.displayName, verified: u.verified };
  }

  private getDummyHash() {
    return (this.dummyHash ??= argon2.hash(randomBytes(16).toString('hex'), { type: argon2.argon2id }));
  }
}
