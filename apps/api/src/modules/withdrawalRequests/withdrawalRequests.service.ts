// REGRA DO GLOBAL POOL: a parcela global usa a base líquida sacável (profitWithdrawable) e não recebe contribuição novamente.
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { DashboardService } from "../dashboard/dashboard.service";
import { RoleName, WithdrawalRequestStatus } from "@prisma/client";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

@Injectable()
export class WithdrawalRequestsService {
  constructor(private prisma: PrismaService, private dashboard: DashboardService) {}

  private async hasOpenTicketsBlock(profileId: number, operatorUserId: string): Promise<boolean> {
    const op = await this.prisma.operatorProfile.findUnique({ where: { userId: operatorUserId } });
    const isGlobal = !!op?.isGlobal;
    if (isGlobal) {
      const anyOpen = await this.prisma.ticket.findFirst({
        where: { status: "OPEN", profileId },
        select: { id: true },
      });
      return !!anyOpen;
    }

    const myOpen = await this.prisma.ticket.findFirst({
      where: { status: "OPEN", profileId, createdById: operatorUserId },
      select: { id: true },
    });
    return !!myOpen;
  }

  async computeBalances(profileId: number) {
    const operators = await this.prisma.user.findMany({
      where: { profileId, roles: { some: { role: { name: RoleName.OPERATOR } } } },
      include: { operatorProfile: true },
    });

    const closed = await this.prisma.ticket.findMany({ where: { status: "CLOSED", profileId } });
    const operatorGlobalBase = await this.dashboard.operatorGlobalBase(profileId);

    const individualShare: Record<string, number> = {};
    for (const op of operators) individualShare[op.id] = 0;

    for (const t of closed) {
      const net = Number(t.resultAmount ?? 0);
      const op = operators.find((o) => o.id === t.createdById);
      const pct = Number(op?.operatorProfile?.percent ?? 0);
      const share = round2(net * pct);
      individualShare[t.createdById] = round2((individualShare[t.createdById] ?? 0) + share);
    }

    // Regra correta do operador global:
    // aplica o percentual sobre a base líquida sacável ANTES dos saques já liquidados/aprovados.
    // Depois descontamos somente os saques do próprio operador uma única vez.
    const globalShare: Record<string, number> = {};
    for (const op of operators) {
      const gp = Number(op.operatorProfile?.globalPercent ?? 0);
      const isGlobal = !!op.operatorProfile?.isGlobal;
      globalShare[op.id] = isGlobal ? round2(operatorGlobalBase * gp) : 0;
    }

    const settledByOperator: Record<string, number> = {};
    const reservedApprovedByOperator: Record<string, number> = {};
    for (const op of operators) {
      settledByOperator[op.id] = 0;
      reservedApprovedByOperator[op.id] = 0;
    }

    const paidPayouts = await this.prisma.payout.findMany({
      where: { status: "PAID", batch: { profileId } },
      select: { operatorUserId: true, netAmount: true },
    });
    for (const p of paidPayouts) {
      settledByOperator[p.operatorUserId] = round2((settledByOperator[p.operatorUserId] ?? 0) + Number(p.netAmount));
    }

    const paidReqs = await this.prisma.withdrawalRequest.findMany({
      where: { status: WithdrawalRequestStatus.PAID, profileId },
    });
    for (const wr of paidReqs) {
      const amt = Number(wr.approvedAmount ?? wr.requestedAmount);
      settledByOperator[wr.operatorUserId] = round2((settledByOperator[wr.operatorUserId] ?? 0) + amt);
    }

    const approvedReqs = await this.prisma.withdrawalRequest.findMany({
      where: { status: WithdrawalRequestStatus.APPROVED, profileId },
    });
    for (const wr of approvedReqs) {
      const amt = Number(wr.approvedAmount ?? wr.requestedAmount);
      reservedApprovedByOperator[wr.operatorUserId] = round2(
        (reservedApprovedByOperator[wr.operatorUserId] ?? 0) + amt,
      );
    }

    const balances: Record<string, number> = {};
    const netBalances: Record<string, number> = {};
    const retainedByOperator: Record<string, number> = {};

    for (const op of operators) {
      const individualGross = round2(individualShare[op.id] ?? 0);
      const globalNet = round2(globalShare[op.id] ?? 0);
      const settled = round2(settledByOperator[op.id] ?? 0);
      const reservedApproved = round2(reservedApprovedByOperator[op.id] ?? 0);

      const contribPct = clamp01(Number(op.operatorProfile?.contributionPercent ?? 0));
      const individualContribution = contribPct > 0 && individualGross > 0 ? round2(individualGross * contribPct) : 0;
      const individualNet = round2(individualGross - individualContribution);

      retainedByOperator[op.id] = individualContribution;
      balances[op.id] = round2(individualGross + globalNet - settled - reservedApproved);
      netBalances[op.id] = round2(individualNet + globalNet - settled - reservedApproved);
    }

    return { balances, netBalances, retainedByOperator };
  }

  async myHistory(profileId: number, operatorUserId: string) {
    return this.prisma.withdrawalRequest.findMany({
      where: { profileId, operatorUserId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }

  async myStatus(profileId: number, operatorUserId: string) {
    const open = await this.prisma.withdrawalRequest.findFirst({
      where: {
        profileId,
        operatorUserId,
        status: { in: [WithdrawalRequestStatus.PENDING, WithdrawalRequestStatus.APPROVED] },
      },
      orderBy: { createdAt: "desc" },
    });

    const { netBalances } = await this.computeBalances(profileId);
    const availableRaw = Math.max(0, netBalances?.[operatorUserId] ?? 0);
    const reserved = open ? Number(open.approvedAmount ?? open.requestedAmount) : 0;
    const pendingReserve = open?.status === WithdrawalRequestStatus.PENDING ? reserved : 0;
    const available = Math.max(0, availableRaw - pendingReserve);

    const blockedByOpenTickets = await this.hasOpenTicketsBlock(profileId, operatorUserId);
    const availableFinal = blockedByOpenTickets ? 0 : available;

    return { openRequest: open, available: availableFinal, reserved, blockedByOpenTickets };
  }

  async create(profileId: number, operatorUserId: string, amount: string, note?: string | null) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) throw new BadRequestException("Valor inválido");

    const existing = await this.prisma.withdrawalRequest.findFirst({
      where: {
        profileId,
        operatorUserId,
        status: { in: [WithdrawalRequestStatus.PENDING, WithdrawalRequestStatus.APPROVED] },
      },
    });
    if (existing) throw new BadRequestException("Você já tem uma solicitação em andamento.");

    const blocked = await this.hasOpenTicketsBlock(profileId, operatorUserId);
    if (blocked) throw new BadRequestException("Solicitação bloqueada: existem tickets em aberto.");

    const { netBalances } = await this.computeBalances(profileId);
    const available = Math.max(0, netBalances?.[operatorUserId] ?? 0);
    if (n > available) throw new BadRequestException("Valor acima do disponível para saque.");

    return this.prisma.withdrawalRequest.create({
      data: { profileId, operatorUserId, requestedAmount: n.toFixed(2), note: note ?? null },
    });
  }

  async adminList(profileId: number) {
    return this.prisma.withdrawalRequest.findMany({
      where: { profileId },
      include: { operator: true, decidedBy: true, paidBy: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }

  async approve(profileId: number, adminId: string, id: string, approvedAmount?: string | null) {
    const wr = await this.prisma.withdrawalRequest.findUnique({ where: { id } });
    if (!wr || wr.profileId !== profileId) throw new NotFoundException("Solicitação não encontrada");
    if (wr.status !== WithdrawalRequestStatus.PENDING) throw new BadRequestException("Status inválido");

    const { netBalances } = await this.computeBalances(profileId);
    const available = Math.max(0, netBalances?.[wr.operatorUserId] ?? 0);

    const amt = approvedAmount ? Number(approvedAmount) : Number(wr.requestedAmount);
    if (!Number.isFinite(amt) || amt <= 0) throw new BadRequestException("Valor aprovado inválido");
    if (amt > available) throw new BadRequestException("Valor aprovado acima do disponível");

    return this.prisma.withdrawalRequest.update({
      where: { id },
      data: {
        status: WithdrawalRequestStatus.APPROVED,
        approvedAmount: amt.toFixed(2),
        decidedAt: new Date(),
        decidedById: adminId,
      },
    });
  }

  async deny(profileId: number, adminId: string, id: string, note?: string | null) {
    const wr = await this.prisma.withdrawalRequest.findUnique({ where: { id } });
    if (!wr || wr.profileId !== profileId) throw new NotFoundException("Solicitação não encontrada");
    if (wr.status !== WithdrawalRequestStatus.PENDING) throw new BadRequestException("Status inválido");

    return this.prisma.withdrawalRequest.update({
      where: { id },
      data: {
        status: WithdrawalRequestStatus.DENIED,
        decidedAt: new Date(),
        decidedById: adminId,
        note: note ?? wr.note,
      },
    });
  }

  async markPaid(profileId: number, adminId: string, id: string) {
    const wr = await this.prisma.withdrawalRequest.findUnique({ where: { id } });
    if (!wr || wr.profileId !== profileId) throw new NotFoundException("Solicitação não encontrada");
    if (wr.status !== WithdrawalRequestStatus.APPROVED)
      throw new BadRequestException("Somente APPROVED pode ser pago");

    return this.prisma.withdrawalRequest.update({
      where: { id },
      data: { status: WithdrawalRequestStatus.PAID, paidAt: new Date(), paidById: adminId },
    });
  }
}
