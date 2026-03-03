import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { OperatorsService } from "./operators.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";
import { AuditService } from "../audit/audit.service";

@Controller("operators")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN)
export class OperatorsController {
  constructor(private svc: OperatorsService, private audit: AuditService) {}

  @Get()
  async list(@Req() req: any) {
    const items = await this.svc.list(req.user.profileId);
    return items.map((u: any) => ({ id: u.id, name: u.name, email: u.email, isActive: u.isActive }));
  }

  @Get(":id")
  async detail(@Req() req: any, @Param("id") id: string) {
    return this.svc.getDetail(req.user.profileId, id);
  }

  @Post()
  async create(@Req() req: any, @Body() body: { name: string; email: string; password: string }) {
    const created = await this.svc.create(req.user.profileId, body);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "OPERATOR_CREATED",
      entityType: "User",
      entityId: created.id,
      after: { id: created.id, email: created.email },
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return { id: created.id, email: created.email };
  }

  @Post("profile")
  async updateProfile(@Req() req: any, @Body() body: { userId: string; patch: any }) {
    const updated = await this.svc.updateProfile(req.user.profileId, body.userId, body.patch);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "OPERATOR_PROFILE_UPDATED",
      entityType: "OperatorProfile",
      entityId: updated.id,
      after: updated,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return updated;
  }

  @Post("active")
  async setActive(@Req() req: any, @Body() body: { userId: string; isActive: boolean }) {
    const updated = await this.svc.setActive(req.user.profileId, body.userId, body.isActive);
    return { id: updated.id, isActive: updated.isActive };
  }

  @Post("delete")
  async delete(@Req() req: any, @Body() body: { userId: string }) {
    const deleted = await this.svc.deleteOperator(req.user.profileId, body.userId);
    return { ok: true, deletedId: deleted.id };
  }

  @Post("reset-password")
  async resetPassword(@Req() req: any, @Body() body: { userId: string; newPassword: string }) {
    await this.svc.resetPassword(req.user.profileId, body.userId, body.newPassword);
    return { ok: true };
  }
}
