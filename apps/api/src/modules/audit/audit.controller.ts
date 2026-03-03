import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";

@Controller("audit")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPERADMIN, RoleName.ADMIN)
export class AuditController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(
    @Req() req: any,
    @Query("take") take?: string,
    @Query("action") action?: string,
  ) {
    const t = Math.min(Math.max(parseInt(take ?? "50", 10) || 50, 1), 200);

    return this.prisma.auditLog.findMany({
      where: {
        profileId: req.user.profileId,
        ...(action ? { action } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: t,
      include: {
        actor: { select: { id: true, email: true } },
      },
    });
  }
}
