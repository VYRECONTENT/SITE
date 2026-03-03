import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";
import { AuditService } from "../audit/audit.service";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN)
export class UsersController {
  constructor(private svc: UsersService, private audit: AuditService) {}

  @Get()
  async list(@Req() req: any) {
    const users = await this.svc.list(req.user.profileId);
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: u.isActive,
      roles: u.roles.map((r) => r.role.name),
      createdAt: u.createdAt,
      profileId: u.profileId,
    }));
  }

  @Post()
  async create(@Req() req: any, @Body() body: { name: string; email: string; password: string; roles: RoleName[] }) {
    const created = await this.svc.createUser(req.user.profileId, body);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      after: { id: created.id, email: created.email, roles: created.roles.map((r) => r.role.name) },
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    return { id: created.id, email: created.email };
  }
}
