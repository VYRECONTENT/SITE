import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { WithdrawalsService } from "./withdrawals.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName } from "@prisma/client";
import { AuditService } from "../audit/audit.service";

@Controller("withdrawals")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN)
export class WithdrawalsController {
  constructor(
    private svc: WithdrawalsService,
    private audit: AuditService
  ) {}

  @Get()
  async list(@Req() req: any) {
    return this.svc.listBatches(req.user.profileId);
  }

  // Compat (frontend antigo): /withdrawals/batches
  @Get("batches")
  async listBatches(@Req() req: any) {
    return this.svc.listBatches(req.user.profileId);
  }

  @Get("available")
  async available(@Req() req: any) {
    const available = await this.svc.computeOwnerAvailable(req.user.profileId);
    return { available };
  }

  @Post()
  async createBatch(
    @Req() req: any,
    @Body() body: { totalAmount: string; note?: string | null }
  ) {
    const batch = await this.svc.createBatch(
      req.user.profileId,
      req.user.id,
      body
    );

    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "WITHDRAWAL_BATCH_CREATED",
      entityType: "WithdrawalBatch",
      entityId: batch?.id ?? "",   // 🔥 CORRIGIDO
      after: batch ?? null,         // 🔥 CORRIGIDO
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    return batch;
  }

  // Compat (frontend antigo): POST /withdrawals/batches
  @Post("batches")
  async createBatchCompat(
    @Req() req: any,
    @Body() body: { totalAmount: string; note?: string | null }
  ) {
    return this.createBatch(req, body);
  }

  @Post("cancel")
  async cancelBatch(@Req() req: any, @Body() body: { batchId: string }) {
    const result = await this.svc.cancelBatch(req.user.profileId, body.batchId);

    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "WITHDRAWAL_BATCH_CANCELLED",
      entityType: "WithdrawalBatch",
      entityId: body.batchId,
      after: { ok: true },
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    return result;
  }

  @Post("confirm")
  async confirmPayout(
    @Req() req: any,
    @Body() body: { batchId: string; operatorUserId: string }
  ) {
    const payout = await this.svc.confirmPayout(
      req.user.profileId,
      body.batchId,
      body.operatorUserId,
      req.user.id
    );

    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "PAYOUT_CONFIRMED",
      entityType: "Payout",
      entityId: payout?.id ?? "",  // 🔥 SEGURANÇA EXTRA
      after: payout ?? null,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    return payout;
  }
}
