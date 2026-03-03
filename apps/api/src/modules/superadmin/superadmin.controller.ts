import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";
import { SuperadminService } from "./superadmin.service";

@Controller("superadmin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPERADMIN)
export class SuperadminController {
  constructor(private service: SuperadminService) {}

  @Get("summary")
  async summary() {
    return this.service.summary();
  }
}
