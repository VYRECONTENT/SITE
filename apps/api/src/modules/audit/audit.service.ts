import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type AuditParams = {
  actorUserId: string | null;
  profileId: number;
  action: string;
  entityType: string;
  entityId: string;
  before?: any;
  after?: any;
  ip?: string | null;
  userAgent?: string | null;
};

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  async log(p: AuditParams) {
    await this.prisma.auditLog.create({
      data: {
        actorUserId: p.actorUserId,
        profileId: p.profileId,
        action: p.action,
        entityType: p.entityType,
        entityId: p.entityId,
        before: p.before ?? null,
        after: p.after ?? null,
        ip: p.ip ?? null,
        userAgent: p.userAgent ?? null,
      },
    });
  }
}
