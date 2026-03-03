import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { RoleName } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { Roles } from "../rbac/roles.decorator";
import { RolesGuard } from "../rbac/roles.guard";
import { ProfilesService } from "./profiles.service";

/**
 * Endpoints de tenants (Profiles).
 *
 * IMPORTANTE: apenas SUPERADMIN.
 */
@Controller("profiles")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPERADMIN)
export class ProfilesController {
  constructor(private svc: ProfilesService) {}

  @Get()
  async list() {
    return this.svc.listAll();
  }

  @Post()
  async create(@Body() body: { slug: string; name: string; adminEmail?: string; adminPassword?: string }) {
    return this.svc.create(body);
  }

  /**
   * Define (cria/atualiza) o login/senha de um Tenant (usuário ADMIN do profile).
   * Apenas SUPERADMIN.
   */
  @Post(":id/admin-user")
  async setAdminUser(@Param("id", ParseIntPipe) id: number, @Body() body: { email: string; password: string }) {
    return this.svc.setAdminUser(id, body);
  }

  // Controle de acesso (lifetime / dias) — apenas SUPERADMIN
  @Patch(":id/access")
  async updateAccess(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { isActive?: boolean; accessUntil?: string | null; days?: number | null },
  ) {
    return this.svc.updateAccess(id, body);
  }
}
