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

type TaxBracket = { upTo: number; rate: number; deduction: number };

// IRPF anual (exercício 2026 / ano-calendário 2025)
const DEFAULT_TAX_BRACKETS: TaxBracket[] = [
  { upTo: 28467.2, rate: 0.0, deduction: 0.0 },
  { upTo: 33919.8, rate: 0.075, deduction: 2135.04 },
  { upTo: 45012.6, rate: 0.15, deduction: 4679.03 },
  { upTo: 55976.16, rate: 0.225, deduction: 8054.97 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.275, deduction: 10853.78 },
];

function computeTaxDue(base: number, fixedPercent?: number) {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return 0;

  const fp = Number(fixedPercent);
  if (Number.isFinite(fp) && fp > 0) return round2(b * clamp01(fp));

  const br =
    DEFAULT_TAX_BRACKETS.find((x) => b <= x.upTo) ?? DEFAULT_TAX_BRACKETS[DEFAULT_TAX_BRACKETS.length - 1];
  const due = b * clamp01(br.rate) - Number(br.deduction ?? 0);
  return Math.max(0, round2(due));
}

@Injectable()
export class WithdrawalsService {
  constructor(private prisma: PrismaService, private dashboard: DashboardService) {}

  private async ensureConfig(profileId: number) {
    const cfg = await this.prisma.appConfig.findUnique({ where: { profileId } });
    if (cfg) return cfg;
    return this.prisma.appConfig.create({
      data: {
        id: profileId,
        profileId,
        ownerContributionPercent: "0.0",
        taxPercent: "0.0",
          // Perfis padrão usados por Tickets/Saques (sem opção "Outros")
          accountsJson: JSON.stringify(["Perfil 1", "Perfil 2", "Perfil 3"]),
      },
    });
  }

  async listBatches(profileId: number) {
    return this.prisma.withdrawalBatch.findMany({
      where: { profileId },
      include: {
        createdBy: true,
        payouts: { include: { operator: { include: { operatorProfile: true } }, confirmedBy: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }

  private async computeOperatorBalances(profileId: number) {
    const operators = await this.prisma.user.findMany({
      where: { profileId, roles: { some: { role: { name: RoleName.OPERATOR } } } },
      include: { operatorProfile: true },
    });

    const tickets = await this.prisma.ticket.findMany({
      where: { status: "CLOSED", profileId },
      select: { createdById: true, resultAmount: true },
    });

    const operatorGlobalBase = await this.dashboard.operatorGlobalBase(profileId);

    const individualShare: Record<string, number> = {};
    for (const op of operators) individualShare[op.id] = 0;

    for (const t of tickets) {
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

    const settledByOperator: Record<string, number> = {};
    const reservedApprovedByOperator: Record<string, number> = {};
    for (const op of operators) {
      settledByOperator[op.id] = 0;
      reservedApprovedByOperator[op.id] = 0;
    }

    const alreadyPaid = await this.prisma.payout.findMany({
      where: { status: "PAID", batch: { profileId } },
      select: { operatorUserId: true, netAmount: true },
    });
    for (const p of alreadyPaid) {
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

    const balancesNet: Record<string, number> = {};
    const payoutGross: Record<string, number> = {};
    const payoutContribution: Record<string, number> = {};

    for (const op of operators) {
      const individualGross = round2(individualShare[op.id] ?? 0);
      const globalNet = round2(globalShare[op.id] ?? 0);
      const contribPct = clamp01(Number(op.operatorProfile?.contributionPercent ?? 0));
      const individualContributionTotal = contribPct > 0 && individualGross > 0 ? round2(individualGross * contribPct) : 0;
      const individualNetTotal = round2(individualGross - individualContributionTotal);

      const settled = round2(settledByOperator[op.id] ?? 0);
      const reservedApproved = round2(reservedApprovedByOperator[op.id] ?? 0);
      let deduction = round2(settled + reservedApproved);

      // Consome primeiro a parte individual (que carrega contribuição), depois a global.
      const remainingIndividualNet = Math.max(0, round2(individualNetTotal - deduction));
      deduction = Math.max(0, round2(deduction - individualNetTotal));
      const remainingGlobalNet = Math.max(0, round2(globalNet - deduction));

      const netBalance = round2(remainingIndividualNet + remainingGlobalNet);
      balancesNet[op.id] = netBalance;

      const individualGrossOutstanding =
        contribPct > 0 && contribPct < 1 && remainingIndividualNet > 0
          ? round2(remainingIndividualNet / (1 - contribPct))
          : remainingIndividualNet;
      const individualContributionOutstanding = round2(individualGrossOutstanding - remainingIndividualNet);

      payoutGross[op.id] = round2(individualGrossOutstanding + remainingGlobalNet);
      payoutContribution[op.id] = round2(individualContributionOutstanding);
    }

    return { operators, balancesNet, payoutGross, payoutContribution };
  }

  /**
   * Disponível (owner) para novo lote.
   *
   * IMPORTANTE: não subtrai dinheiro aplicado em tickets abertos.
   * A criação de lote já bloqueia se existir ticket aberto no profile.
   */
  async computeOwnerAvailable(profileId: number) {
    const closedAgg = await this.prisma.ticket.aggregate({
      where: { status: "CLOSED", profileId },
      _sum: { resultAmount: true },
    });
    const totalResult = round2(Number(closedAgg._sum.resultAmount ?? 0));

    const cfg = await this.ensureConfig(profileId);
    const ownerContributionPercent = clamp01(Number(cfg.ownerContributionPercent ?? 0));
    // Imposto é SEMPRE automático (tabela progressiva). TaxPercent é ignorado.
    const taxPercent = 0;

    // Total retirado (lotes)
    const withdrawalsAgg = await this.prisma.withdrawalBatch.aggregate({
      where: { profileId },
      _sum: { totalAmount: true },
    });
    const withdrawnBatches = round2(Number(withdrawalsAgg._sum.totalAmount ?? 0));

    // Solicitações aprovadas/pagas (reservado)
    const wr = await this.prisma.withdrawalRequest.findMany({
      where: {
        profileId,
        status: { in: [WithdrawalRequestStatus.APPROVED, WithdrawalRequestStatus.PAID] },
      },
      select: { approvedAmount: true, requestedAmount: true },
    });
    const withdrawnRequests = round2(wr.reduce((acc, x) => acc + Number(x.approvedAmount ?? x.requestedAmount), 0));

    const withdrawnTotal = round2(withdrawnBatches + withdrawnRequests);

    // Retenção de contribuição (reinvestimento)
    const { operators, balancesNet, payoutGross, payoutContribution } = await this.computeOperatorBalances(profileId);

    // Para calcular retenção acumulada, precisamos do bruto (antes de subtrair contrib) — aqui estimamos a partir do net atual.
    // Porém o net atual já descontou pagos históricos. Para reserva do caixa, o que importa é a retenção total do período.
    // Solução: recomputar contribuição sobre o GROSS EARNED (antes dos pagamentos), do mesmo jeito que Dashboard.

    // Vamos recomputar a partir dos tickets diretamente (mais correto do que tentar derivar do net balance).
    const tickets = await this.prisma.ticket.findMany({ where: { status: "CLOSED", profileId }, select: { createdById: true, resultAmount: true } });

    const byId = new Map<string, (typeof operators)[number]>();
    for (const op of operators) byId.set(op.id, op);

    const earnedGrossByOp: Record<string, number> = {};
    for (const op of operators) earnedGrossByOp[op.id] = 0;

    let poolGlobal = 0;
    for (const t of tickets) {
      const net = Number(t.resultAmount ?? 0);
      const op = byId.get(t.createdById);
      const pct = Number(op?.operatorProfile?.percent ?? 0);
      const share = round2(net * pct);
      earnedGrossByOp[t.createdById] = round2((earnedGrossByOp[t.createdById] ?? 0) + share);
      poolGlobal = round2(poolGlobal + (net - share));
    }

    for (const op of operators) {
      const gp = Number(op.operatorProfile?.globalPercent ?? 0);
      const isGlobal = !!op.operatorProfile?.isGlobal;
      if (isGlobal) earnedGrossByOp[op.id] = round2((earnedGrossByOp[op.id] ?? 0) + poolGlobal * gp);
    }

    const retainedContributions = round2(
      operators.reduce((acc, op) => {
        const gross = earnedGrossByOp[op.id] ?? 0;
        const pct = clamp01(Number(op.operatorProfile?.contributionPercent ?? 0));
        const contrib = pct > 0 && gross > 0 ? gross * pct : 0;
        return acc + contrib;
      }, 0),
    );

    // Lucro bruto do owner (antes de retenção)
    const totalOperatorGross = round2(
      operators.reduce((acc, op) => {
        const gross = earnedGrossByOp[op.id] ?? 0;
        return acc + gross;
      }, 0),
    );

    const ownerGrossProfit = round2(totalResult - totalOperatorGross);
    const ownerRetained = round2(Math.max(0, ownerGrossProfit) * ownerContributionPercent);

    // Reserva de imposto por conta (sobre lucro GROSS)
    const grouped = await this.prisma.ticket.groupBy({
      by: ["usedAccount", "usedAccountLabel"],
      where: { status: "CLOSED", profileId },
      _sum: { grossResultAmount: true },
    });

    const map = new Map<string, number>();
    for (const g of grouped) {
      const key = (g as any).usedAccountLabel || (g.usedAccount as any);
      const grossProfit = Number(g._sum.grossResultAmount ?? 0);
      map.set(key, (map.get(key) ?? 0) + grossProfit);
    }

    const taxReservedTotal = round2(
      Array.from(map.values()).reduce((acc, grossProfit) => acc + computeTaxDue(grossProfit, taxPercent), 0),
    );

    const available = round2(Math.max(0, totalResult - withdrawnTotal - retainedContributions - ownerRetained - taxReservedTotal));

    return available;
  }

  async createBatch(profileId: number, adminId: string, input: { totalAmount: string; note?: string | null }) {
    const open = await this.prisma.ticket.findFirst({ where: { status: "OPEN", profileId }, select: { id: true } });
    if (open) throw new BadRequestException("Não é possível criar lote: existem tickets em aberto.");

    const available = await this.computeOwnerAvailable(profileId);
    if (Number.isNaN(Number(input.totalAmount))) throw new BadRequestException("Valor inválido");
    if (Number(input.totalAmount) > available) throw new BadRequestException("Valor maior do que o lucro disponível.");

    const batch = await this.prisma.withdrawalBatch.create({
      data: { profileId, totalAmount: input.totalAmount, note: input.note ?? null, createdById: adminId },
    });

    const { operators, balancesNet, payoutGross, payoutContribution } = await this.computeOperatorBalances(profileId);

    let allocated = 0;

    for (const op of operators) {
      const net = round2(balancesNet[op.id] ?? 0);
      if (net <= 0) continue;

      const gross = round2(payoutGross[op.id] ?? net);
      const contribution = round2(payoutContribution[op.id] ?? 0);

      allocated = round2(allocated + net);

      await this.prisma.payout.create({
        data: {
          batchId: batch.id,
          operatorUserId: op.id,
          grossAmount: gross.toFixed(2),
          contributionAmount: contribution.toFixed(2),
          netAmount: net.toFixed(2),
        },
      });
    }

    const total = Number(input.totalAmount);
    const ownerAmount = round2(total - allocated);
    if (ownerAmount < 0) throw new BadRequestException("Valor total insuficiente para pagar operadores");

    // Owner payout (admin) para rastreabilidade
    await this.prisma.payout.create({
      data: {
        batchId: batch.id,
        operatorUserId: adminId,
        grossAmount: ownerAmount.toFixed(2),
        contributionAmount: "0.00",
        netAmount: ownerAmount.toFixed(2),
      },
    });

    return this.prisma.withdrawalBatch.findUnique({
      where: { id: batch.id },
      include: { payouts: { include: { operator: { include: { operatorProfile: true } } } } },
    });
  }

  async cancelBatch(profileId: number, batchId: string) {
    const batch = await this.prisma.withdrawalBatch.findUnique({
      where: { id: batchId },
      include: { payouts: true },
    });
    if (!batch || batch.profileId !== profileId) throw new NotFoundException("Lote não encontrado");

    const hasPaid = batch.payouts.some((p) => p.status === "PAID");
    if (hasPaid) {
      throw new BadRequestException("Não é possível cancelar um lote com pagamentos já confirmados.");
    }

    await this.prisma.payout.deleteMany({ where: { batchId } });
    await this.prisma.withdrawalBatch.delete({ where: { id: batchId } });
    return { ok: true };
  }

  async confirmPayout(profileId: number, batchId: string, operatorUserId: string, confirmedById: string) {
    const p = await this.prisma.payout.findFirst({
      where: { batchId, operatorUserId, batch: { profileId } },
    });
    if (!p) throw new NotFoundException("Payout não encontrado");
    if (p.status === "PAID") return p;

    const updated = await this.prisma.payout.update({
      where: { batchId_operatorUserId: { batchId, operatorUserId } },
      data: { status: "PAID", confirmedAt: new Date(), confirmedById },
    });

    const all = await this.prisma.payout.findMany({ where: { batchId } });
    const paidCount = all.filter((x) => x.status === "PAID").length;
    const newStatus = all.length > 0 && paidCount === all.length ? "PAID" : "PARTIAL";
    await this.prisma.withdrawalBatch.update({ where: { id: batchId }, data: { status: newStatus as any } });

    return updated;
  }
}
