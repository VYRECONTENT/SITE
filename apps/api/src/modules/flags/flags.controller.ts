import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";

@Controller("flags")
@UseGuards(JwtAuthGuard, RolesGuard)
export class FlagsController {
  @Get()
  @Roles(RoleName.ADMIN)
  async list() {
    return { open: [], closed: [] };
  }
}
