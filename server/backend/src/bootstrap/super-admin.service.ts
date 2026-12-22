import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as argon2 from "argon2";
import { Env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";

/** Ensures exactly one SUPER_ADMIN exists (created from env on first boot). A DB partial unique index enforces the invariant. */
@Injectable()
export class SuperAdminBootstrap implements OnApplicationBootstrap {
  private readonly log = new Logger("SuperAdmin");
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>
  ) {}

  async onApplicationBootstrap() {
    const email = this.config.get("SUPER_ADMIN_EMAIL", { infer: true });
    const password = this.config.get("SUPER_ADMIN_PASSWORD", { infer: true });
    if (!email || !password) return;
    if (
      await this.prisma.user.findFirst({
        where: { role: "SUPER_ADMIN" },
        select: { id: true },
      })
    )
      return;
    try {
      await this.prisma.user.create({
        data: {
          email: email.toLowerCase(),
          passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
          role: "SUPER_ADMIN",
          handle: "finetake",
          displayName: "Finetake",
          verified: true,
        },
      });
      this.log.log(
        "Super admin created. Remove SUPER_ADMIN_PASSWORD from the environment and rotate it after first login."
      );
    } catch (e) {
      this.log.warn(
        `Super admin bootstrap skipped: ${e instanceof Error ? e.message : e}`
      );
    }
  }
}
