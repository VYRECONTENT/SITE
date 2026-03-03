import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { WithdrawalRequestsService } from "./withdrawalRequests.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";

@Controller("withdrawal-requests")
@UseGuards(JwtAuthGuard, RolesGuard)
export class WithdrawalRequestsController {
  constructor(private svc: WithdrawalRequestsService) {}

  @Get("me-history")
  @Roles(RoleName.OPERATOR, RoleName.ADMIN)
  async meHistory(@Req() req: any) {
    return this.svc.myHistory(req.user.profileId, req.user.id);
  }

  @Get("me")
  @Roles(RoleName.OPERATOR, RoleName.ADMIN)
  async me(@Req() req: any) {
    return this.svc.myStatus(req.user.profileId, req.user.id);
  }

  @Post()
  @Roles(RoleName.OPERATOR, RoleName.ADMIN)
  async create(@Req() req: any, @Body() body: { amount: string; note?: string | null }) {
    return this.svc.create(req.user.profileId, req.user.id, body.amount, body.note ?? null);
  }

  @Get()
  @Roles(RoleName.ADMIN)
  async list(@Req() req: any) {
    return this.svc.adminList(req.user.profileId);
  }

  @Post("approve")
  @Roles(RoleName.ADMIN)
  async approve(@Req() req: any, @Body() body: { id: string; approvedAmount?: string | null }) {
    return this.svc.approve(req.user.profileId, req.user.id, body.id, body.approvedAmount ?? null);
  }

  @Post("deny")
  @Roles(RoleName.ADMIN)
  async deny(@Req() req: any, @Body() body: { id: string; note?: string | null }) {
    return this.svc.deny(req.user.profileId, req.user.id, body.id, body.note ?? null);
  }

  @Post("mark-paid")
  @Roles(RoleName.ADMIN)
  async markPaid(@Req() req: any, @Body() body: { id: string }) {
    return this.svc.markPaid(req.user.profileId, req.user.id, body.id);
  }
}
