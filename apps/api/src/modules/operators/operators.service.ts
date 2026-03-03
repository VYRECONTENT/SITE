// REGRA DO GLOBAL POOL: a parcela global usa a base líquida sacável (profitWithdrawable) e não recebe contribuição novamente.
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { DashboardService } from "../dashboard/dashboard.service";
import * as bcrypt from "bcrypt";
import { RoleName } from "@prisma/client";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

@Injectable()
export class OperatorsService {
  constructor(private prisma: PrismaService, private dashboard: DashboardService) {}

  async list(profileId: number) {
    const users = await this.prisma.user.findMany({
      where: { profileId, roles: { some: { role: { name: RoleName.OPERATOR } } } },
      include: { operatorProfile: true, roles: { include: { role: true } } },
      orderBy: { createdAt: "desc" },
    });

    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: u.isActive,
      roles: u.roles.map((r) => r.role.name),
      profile: u.operatorProfile,
      createdAt: u.createdAt,
    }));
  }

  async create(profileId: number, input: { name: string; email: string; password: string }) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw new BadRequestException("Email já existe");

    const hash = await bcrypt.hash(input.password, 12);

    return this.prisma.user.create({
      data: {
        profileId,
        name: input.name,
        email: input.email,
        passwordHash: hash,
        isActive: true,
        roles: { create: [{ role: { connect: { name: RoleName.OPERATOR } } }] },
        operatorProfile: { create: { profileId } },
      },
      include: { operatorProfile: true, roles: { include: { role: true } } },
    });
  }

  async updateProfile(profileId: number, userId: string, patch: any) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { operatorProfile: true },
    });
    if (!u || u.profileId !== profileId) throw new NotFoundException("Operador não encontrado");
    if (!u.operatorProfile) throw new BadRequestException("Perfil inexistente");

    return this.prisma.operatorProfile.update({
      where: { userId },
      data: {
        ...(patch.percent !== undefined ? { percent: patch.percent } : {}),
        ...(patch.isContributor !== undefined ? { isContributor: patch.isContributor } : {}),
        ...(patch.contributionPercent !== undefined ? { contributionPercent: patch.contributionPercent } : {}),
        ...(patch.canSeeCashTotal !== undefined ? { canSeeCashTotal: patch.canSeeCashTotal } : {}),
        ...(patch.canSeeFlags !== undefined ? { canSeeFlags: patch.canSeeFlags } : {}),
        ...(patch.canSeeAllTickets !== undefined ? { canSeeAllTickets: patch.canSeeAllTickets } : {}),
        ...(patch.canEditTickets !== undefined ? { canEditTickets: patch.canEditTickets } : {}),
        ...(patch.canDeleteTickets !== undefined ? { canDeleteTickets: patch.canDeleteTickets } : {}),
        ...(patch.pixKey !== undefined ? { pixKey: patch.pixKey } : {}),
        ...(patch.isGlobal !== undefined ? { isGlobal: patch.isGlobal } : {}),
        ...(patch.globalPercent !== undefined ? { globalPercent: patch.globalPercent } : {}),
      },
    });
  }

  async setActive(profileId: number, userId: string, isActive: boolean) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || u.profileId !== profileId) throw new NotFoundException("Operador não encontrado");
    return this.prisma.user.update({ where: { id: userId }, data: { isActive } });
  }

  async deleteOperator(profileId: number, userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || u.profileId !== profileId) throw new NotFoundException("Operador não encontrado");

    await this.prisma.userRole.deleteMany({ where: { userId } });
    return this.prisma.user.delete({ where: { id: userId } });
  }

  async resetPassword(profileId: number, userId: string, newPassword: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || u.profileId !== profileId) throw new NotFoundException("Operador não encontrado");

    const hash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: hash } });
  }

  async getDetail(profileId: number, userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { operatorProfile: true, roles: { include: { role: true } } },
    });
    if (!user || user.profileId !== profileId) throw new NotFoundException("Operador não encontrado");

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

    const globalShare: Record<string, number> = {};
    for (const op of operators) {
      const gp = Number(op.operatorProfile?.globalPercent ?? 0);
      const isGlobal = !!op.operatorProfile?.isGlobal;
      globalShare[op.id] = isGlobal ? round2(operatorGlobalBase * gp) : 0;
    }

    // Pagamentos feitos (lotes)
    const paidPayouts = await this.prisma.payout.findMany({
      where: { status: "PAID", batch: { profileId } },
      select: { operatorUserId: true, netAmount: true },
    });

    const paidByOperator: Record<string, number> = {};
    for (const op of operators) paidByOperator[op.id] = 0;

    for (const p of paidPayouts) {
      paidByOperator[p.operatorUserId] = round2((paidByOperator[p.operatorUserId] ?? 0) + Number(p.netAmount));
    }

    // Pagamentos via solicitação
    const paidReqs = await this.prisma.withdrawalRequest.findMany({ where: { status: "PAID", profileId } });
    for (const wr of paidReqs) {
      const amt = Number(wr.approvedAmount ?? wr.requestedAmount);
      paidByOperator[wr.operatorUserId] = round2((paidByOperator[wr.operatorUserId] ?? 0) + amt);
    }

    const approvedReqs = await this.prisma.withdrawalRequest.findMany({ where: { status: "APPROVED", profileId } });
    const reservedApprovedByOperator: Record<string, number> = {};
    for (const op of operators) reservedApprovedByOperator[op.id] = 0;
    for (const wr of approvedReqs) {
      const amt = Number(wr.approvedAmount ?? wr.requestedAmount);
      reservedApprovedByOperator[wr.operatorUserId] = round2((reservedApprovedByOperator[wr.operatorUserId] ?? 0) + amt);
    }

    const individualGross = round2(individualShare[userId] ?? 0);
    const globalNet = round2(globalShare[userId] ?? 0);

    const prof = await this.prisma.operatorProfile.findUnique({ where: { userId } });
    const contribPct = clamp01(Number(prof?.contributionPercent ?? 0));
    // Correção: contribuição só incide sobre a parcela individual. A parcela global já usa base líquida sacável.
    const contrib = contribPct > 0 && individualGross > 0 ? round2(individualGross * contribPct) : 0;

    const totalEarned = round2(individualGross - contrib + globalNet);
    const paidTotal = round2(paidByOperator[userId] ?? 0);
    const reservedApproved = round2(reservedApprovedByOperator[userId] ?? 0);
    const balance = round2(totalEarned - paidTotal - reservedApproved);

    const historyPayouts = await this.prisma.payout.findMany({
      where: { operatorUserId: userId, batch: { profileId } },
      orderBy: { confirmedAt: "desc" },
      take: 50,
    });

    const historyReqs = await this.prisma.withdrawalRequest.findMany({
      where: { operatorUserId: userId, profileId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        isActive: user.isActive,
        roles: user.roles.map((r) => r.role.name),
      },
      profile: user.operatorProfile,
      metrics: {
        individualShare: individualShare[userId] ?? 0,
        globalShare: globalShare[userId] ?? 0,
        totalEarned,
        paidTotal,
        balance,
      },
      history: { payouts: historyPayouts, requests: historyReqs },
    };
  }
}
