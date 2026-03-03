import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { CashService } from "./cash.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";
import { AuditService } from "../audit/audit.service";

@Controller("cash")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN, RoleName.SUPERADMIN)
export class CashController {
  constructor(private svc: CashService, private audit: AuditService) {}

  @Get("initial")
  async getInitial(@Req() req: any) {
    return this.svc.getInitialCash(req.user.profileId);
  }

  @Post("initial")
  async setInitial(@Req() req: any, @Body() body: { amount: string }) {
    const created = await this.svc.setInitialCash(req.user.profileId, req.user.id, body.amount);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "INITIAL_CASH_SET",
      entityType: "InitialCash",
      entityId: created.id,
      after: created,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return created;
  }
}
