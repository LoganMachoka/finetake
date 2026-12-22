import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  log(
    action: string,
    entity: string,
    opts: {
      actorId?: string;
      entityId?: string;
      ip?: string;
      meta?: Prisma.InputJsonValue;
    } = {}
  ) {
    // Audit must never break the primary flow.
    return this.prisma.auditLog
      .create({ data: { action, entity, ...opts } })
      .catch(() => undefined);
  }
}
