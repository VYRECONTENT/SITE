import { Body, Controller, ForbiddenException, Get, Post, Req, UseGuards } from "@nestjs/common";
import { ConfigService } from "./config.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";

@Controller("config")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ConfigController {
  constructor(private svc: ConfigService) {}

  @Get()
  @Roles(RoleName.ADMIN, RoleName.OPERATOR, RoleName.SUPERADMIN)
  async get(@Req() req: any) {
    return this.svc.getForUser(req.user.profileId, req.user);
  }

  @Post("owner-contribution")
  @Roles(RoleName.ADMIN, RoleName.OPERATOR)
  async setOwner(@Req() req: any, @Body() body: { ownerContributionPercent: string }) {
    if (req.user?.roles?.includes(RoleName.SUPERADMIN)) {
      throw new ForbiddenException("SUPERADMIN tem acesso somente leitura às configurações do tenant.");
    }

    return this.svc.setOwnerContributionPercent(req.user.profileId, body.ownerContributionPercent);
  }

  @Post("tax-percent")
  @Roles(RoleName.ADMIN, RoleName.OPERATOR)
  async setTax(@Req() req: any, @Body() body: { taxPercent: string }) {
    if (req.user?.roles?.includes(RoleName.SUPERADMIN)) {
      throw new ForbiddenException("SUPERADMIN tem acesso somente leitura às configurações do tenant.");
    }

    return this.svc.setTaxPercent(req.user.profileId, body.taxPercent);
  }

  @Post("accounts")
  @Roles(RoleName.ADMIN, RoleName.OPERATOR)
  async setAccounts(@Req() req: any, @Body() body: { accounts: string[] }) {
    if (req.user?.roles?.includes(RoleName.SUPERADMIN)) {
      throw new ForbiddenException("SUPERADMIN tem acesso somente leitura às configurações do tenant.");
    }

    return this.svc.setAccountsForUser(req.user.profileId, req.user, body.accounts);
  }
}
