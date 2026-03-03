import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import { DashboardService } from "./dashboard.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";

@Controller("dashboard")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN, RoleName.OPERATOR, RoleName.AUDITOR, RoleName.VALIDATOR, RoleName.SUPERADMIN)
export class DashboardController {
  constructor(private svc: DashboardService) {}

  // Compat: algumas telas antigas chamam GET /dashboard.
  // Mantemos como alias de /dashboard/summary.
  @Get()
  async summaryAlias(@Req() req: any) {
    return this.svc.summary({ profileId: req.user.profileId, userId: req.user.id });
  }

  @Get("summary")
  async summary(@Req() req: any) {
    return this.svc.summary({ profileId: req.user.profileId, userId: req.user.id });
  }

  @Get("analytics")
  async analytics(@Req() req: any, @Query() q: { start?: string; end?: string }) {
    return this.svc.analytics({ profileId: req.user.profileId, start: q.start, end: q.end });
  }
}
