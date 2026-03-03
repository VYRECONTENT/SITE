import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RoleName, TicketCategory, UsedAccount, WithdrawalRequestStatus } from "@prisma/client";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function ymd(d: Date) {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

type TaxBracket = { upTo: number; rate: number; deduction: number }; // upTo em BRL, rate em 0..1

/**
 * IRPF (Brasil) – tabela ANUAL (exercício 2026 / ano-calendário 2025)
 *
 * Fórmula por faixa: imposto = base * alíquota - dedução.
 * Abaixo do limite de isenção, o imposto devido é 0.
 *
 * Observação: isso é uma REGRA DE NEGÓCIO.
 * Se AppConfig.taxPercent > 0, ela prevalece como taxa fixa (override).
 */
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

/**
 * Reserva sugerida (informativa) — cresce desde o início para evitar “salto”
 * quando ultrapassar a faixa de isenção.
 *
 * Regra:
 * - Se fixedPercent > 0: aplica taxa fixa.
 * - Caso contrário: usa as mesmas alíquotas da tabela anual, mas inicia em 7,5%
 *   a partir de 0 e ajusta as deduções para manter continuidade entre faixas.
 */
const RESERVE_TAX_BRACKETS: TaxBracket[] = (() => {
  // Remove a faixa de isenção (0%) e reaproveita as alíquotas > 0.
  const taxable = DEFAULT_TAX_BRACKETS.filter((b) => b.rate > 0);
  if (taxable.length === 0) return [];
  const out: TaxBracket[] = [];

  // Primeira faixa: aplica a menor alíquota já a partir de 0, sem dedução.
  out.push({ upTo: taxable[0].upTo, rate: taxable[0].rate, deduction: 0 });

  let prevRate = taxable[0].rate;
  let prevDed = 0;
  let boundary = taxable[0].upTo;

  for (let i = 1; i < taxable.length; i++) {
    const b = taxable[i];
    // Continuidade: no limite da faixa anterior, o valor precisa bater.
    const ded = boundary * (b.rate - prevRate) + prevDed;
    out.push({ upTo: b.upTo, rate: b.rate, deduction: ded });

    prevRate = b.rate;
    prevDed = ded;
    boundary = b.upTo;
  }

  return out;
})();

function computeTaxReserved(base: number, fixedPercent?: number) {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return 0;

  const fp = Number(fixedPercent);
  if (Number.isFinite(fp) && fp > 0) return round2(b * clamp01(fp));

  const bracket = RESERVE_TAX_BRACKETS.find((x) => b <= x.upTo) ?? RESERVE_TAX_BRACKETS[RESERVE_TAX_BRACKETS.length - 1];
  if (!bracket) return 0;

  const reserved = b * bracket.rate - (bracket.deduction ?? 0);
  return Math.max(0, round2(reserved));
}

function accountKey(t: { usedAccount: UsedAccount; usedAccountLabel?: string | null }) {
  const key = (t.usedAccountLabel && t.usedAccountLabel.trim()) || String(t.usedAccount);
  return key === "OUTROS" ? "Outros" : key;
}

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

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

  private async computeOperatorGrossFromTickets(profileId: number) {
    const operators = await this.prisma.user.findMany({
      where: {
        profileId,
        roles: { some: { role: { name: RoleName.OPERATOR } } },
      },
      include: { operatorProfile: true },
    });

    const tickets = await this.prisma.ticket.findMany({
      where: { status: "CLOSED", profileId },
      select: { createdById: true, resultAmount: true, closedAt: true },
    });

    const byUserId = new Map<string, (typeof operators)[number]>();
    for (const op of operators) byUserId.set(op.id, op);

    const opProfileIds = operators
      .map((o) => (o as any).operatorProfile?.id as string | undefined)
      .filter((x): x is string => !!x);

    const histories = opProfileIds.length
      ? await this.prisma.operatorPercentHistory.findMany({
          where: { operatorProfileId: { in: opProfileIds } },
          orderBy: { effectiveFrom: "asc" },
        })
      : [];

    const histByOp: Record<string, { INDIVIDUAL: { at: Date; pct: number }[]; GLOBAL: { at: Date; pct: number }[] }> =
      {};
    for (const id of opProfileIds) histByOp[id] = { INDIVIDUAL: [], GLOBAL: [] };

    for (const h of histories as any[]) {
      const opId = h.operatorProfileId as string;
      const kind = String(h.kind) as "INDIVIDUAL" | "GLOBAL";
      if (!histByOp[opId]) histByOp[opId] = { INDIVIDUAL: [], GLOBAL: [] };
      histByOp[opId][kind].push({ at: new Date(h.effectiveFrom), pct: Number(h.percent ?? 0) });
    }

    const pctAt = (op: any, kind: "INDIVIDUAL" | "GLOBAL", when: Date) => {
      const opId = op?.operatorProfile?.id as string | undefined;
      const fallback = kind === "INDIVIDUAL" ? Number(op?.operatorProfile?.percent ?? 0) : Number(op?.operatorProfile?.globalPercent ?? 0);
      if (!opId) return fallback;
      const list = (histByOp[opId]?.[kind] ?? []) as { at: Date; pct: number }[];
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].at <= when) return list[i].pct;
      }
      return fallback;
    };

    const individualShare: Record<string, number> = {};
    const globalShare: Record<string, number> = {};
    for (const op of operators) {
      individualShare[op.id] = 0;
      globalShare[op.id] = 0;
    }

    const globalOps = operators.filter((o) => !!(o as any).operatorProfile?.isGlobal);

    let poolGlobal = 0;
    for (const t of tickets) {
      const net = Number(t.resultAmount ?? 0);
      const when = new Date(t.closedAt ?? new Date());

      const creator = byUserId.get(t.createdById);
      let ind = 0;
      if (creator) {
        const pct = clamp01(Number(pctAt(creator, "INDIVIDUAL", when)));
        ind = round2(net * pct);
        individualShare[creator.id] = round2((individualShare[creator.id] ?? 0) + ind);
      }

      const poolContribution = round2(net - ind);
      poolGlobal = round2(poolGlobal + poolContribution);

      for (const g of globalOps) {
        const gp = clamp01(Number(pctAt(g, "GLOBAL", when)));
        if (gp <= 0) continue;
        globalShare[g.id] = round2((globalShare[g.id] ?? 0) + round2(poolContribution * gp));
      }
    }

    // Contribuições: retidas apenas sobre lucro positivo do operador.
    const contributionById: Record<string, number> = {};
    const earnedNetById: Record<string, number> = {};
    for (const op of operators) {
      const gross = round2((individualShare[op.id] ?? 0) + (globalShare[op.id] ?? 0));
      const pct = clamp01(Number((op as any).operatorProfile?.contributionPercent ?? 0));
      const contrib = pct > 0 && gross > 0 ? round2(gross * pct) : 0;
      contributionById[op.id] = contrib;
      earnedNetById[op.id] = round2(gross - contrib);
    }

    const totalOperatorGross = round2(
      operators.reduce((acc, op) => acc + (individualShare[op.id] ?? 0) + (globalShare[op.id] ?? 0), 0),
    );
    const totalContribAccrued = round2(operators.reduce((acc, op) => acc + (contributionById[op.id] ?? 0), 0));

    return {
      operators,
      individualShare,
      globalShare,
      contributionById,
      earnedNetById,
      poolGlobal,
      totalOperatorGross,
      totalContribAccrued,
    };
  }

  private async computeTaxReserve(profileId: number, taxPercent01: number) {
    const pct = clamp01(taxPercent01);

    const grouped = await this.prisma.ticket.groupBy({
      by: ["usedAccount", "usedAccountLabel"],
      where: { status: "CLOSED", profileId },
      _sum: { grossResultAmount: true },
    });

    const map = new Map<string, number>();
    for (const g of grouped) {
      const key = accountKey({ usedAccount: g.usedAccount as any, usedAccountLabel: (g as any).usedAccountLabel });
      const grossProfit = Number(g._sum.grossResultAmount ?? 0);
      map.set(key, (map.get(key) ?? 0) + grossProfit);
    }

    const byAccount = Array.from(map.entries())
      .map(([account, grossProfit]) => {
        const taxDue = round2(computeTaxDue(grossProfit, pct));
        const taxReserved = round2(computeTaxReserved(grossProfit, pct));
        return { account, grossProfit: round2(grossProfit), taxDue, taxReserved };
      })
      .sort((a, b) => a.account.localeCompare(b.account));

    const taxDueTotal = round2(byAccount.reduce((acc, x) => acc + x.taxDue, 0));
    const taxReservedTotal = round2(byAccount.reduce((acc, x) => acc + x.taxReserved, 0));

    const basePositive = byAccount.reduce((acc, x) => acc + Math.max(0, x.grossProfit), 0);
    const effective = basePositive > 0 ? taxReservedTotal / basePositive : 0;

    return {
      taxPercent: pct > 0 ? pct : round2(effective),
      taxDueTotal,
      taxReservedTotal,
      byAccount,
    };
  }

  /**
   * Lucro sacável (owner) = Resultado líquido (tickets fechados)
   *   - saques registrados (lotes + solicitações aprovadas/pagas)
   *   - reinvestimento (caixa): contribuições retidas + % do owner
   *   - reserva de imposto
   *   - dinheiro aplicado (tickets abertos)
   */
  private async computeWithdrawableProfit(profileId: number) {
    const initial = await this.prisma.initialCash.findFirst({
      where: { profileId },
      orderBy: { setAt: "desc" },
    });
    const initialCash = round2(Number(initial?.amount ?? 0));

    const openTickets = await this.prisma.ticket.aggregate({
      where: { status: "OPEN", profileId },
      _sum: { initialAmount: true },
    });
    const moneyApplied = round2(Number(openTickets._sum.initialAmount ?? 0));

    const closedTicketsAgg = await this.prisma.ticket.aggregate({
      where: { status: "CLOSED", profileId },
      _sum: { resultAmount: true },
    });
    const totalResult = round2(Number(closedTicketsAgg._sum.resultAmount ?? 0));

    // Saques em lote (repasse + owner)
    const withdrawalsAgg = await this.prisma.withdrawalBatch.aggregate({
      where: { profileId },
      _sum: { totalAmount: true },
    });
    const withdrawnBatches = round2(Number(withdrawalsAgg._sum.totalAmount ?? 0));

    // Solicitações (fora de lote). Para não estourar o caixa, consideramos APPROVED e PAID como "reservado".
    const wr = await this.prisma.withdrawalRequest.findMany({
      where: {
        profileId,
        status: { in: [WithdrawalRequestStatus.APPROVED, WithdrawalRequestStatus.PAID] },
      },
      select: { approvedAmount: true, requestedAmount: true },
    });
    const withdrawnRequests = round2(wr.reduce((acc, x) => acc + Number(x.approvedAmount ?? x.requestedAmount), 0));
    const withdrawnTotal = round2(withdrawnBatches + withdrawnRequests);

    const cfg = await this.ensureConfig(profileId);
    const ownerContributionPercent = clamp01(Number(cfg.ownerContributionPercent ?? 0));
    // Imposto é SEMPRE automático (tabela progressiva). TaxPercent é ignorado.
    const taxPercent = 0;

    // Split: quanto do resultado líquido pertence aos operadores (bruto, antes da contribuição)
    // e quanto de "contribuições" fica retido (já descontado do operador).
    const split = await this.computeOperatorGrossFromTickets(profileId);
    // Contribuições retidas = o que foi descontado do operador (accrual), independentemente de ter sido pago em lote.
    const retainedContributions = round2(split.totalContribAccrued);
    const ownerGrossProfit = round2(totalResult - split.totalOperatorGross);
    const ownerRetained = round2(Math.max(0, ownerGrossProfit) * ownerContributionPercent);

    const tax = await this.computeTaxReserve(profileId, taxPercent);

    // Caixa total (reinvestimento) — por definição, não sacável.
    const cashTotal = round2(initialCash + retainedContributions + ownerRetained);

    // Lucro sacável (acumulado)
    const profitWithdrawable = round2(
      totalResult - withdrawnTotal - retainedContributions - ownerRetained - tax.taxReservedTotal - moneyApplied,
    );

    // Informativo: quanto foi pago para operadores (líquido)
    const opIds = split.operators.map((o) => o.id);
    const paidPayoutsOps = await this.prisma.payout.aggregate({
      where: { status: "PAID", operatorUserId: { in: opIds } },
      _sum: { netAmount: true },
    });
    const paidReqRows = await this.prisma.withdrawalRequest.findMany({
      where: { profileId, status: "PAID" },
      select: { operatorUserId: true, approvedAmount: true, requestedAmount: true },
    });
    const paidReqOps = paidReqRows
      .filter((x) => opIds.includes(x.operatorUserId))
      .reduce((acc, x) => acc + Number(x.approvedAmount ?? x.requestedAmount), 0);
    const operatorPaidNetTotal = round2(Number(paidPayoutsOps._sum.netAmount ?? 0) + paidReqOps);

    return {
      initialCash,
      moneyApplied,
      totalResult,
      withdrawnBatches,
      withdrawnRequests,
      withdrawnTotal,
      retainedContributions,
      ownerContributionPercent,
      ownerGrossProfit,
      ownerRetained,
      cashTotal,
      profitWithdrawable,
      operatorPaidNetTotal,
      taxPercent: tax.taxPercent,
      taxDueTotal: tax.taxDueTotal,
      taxReservedTotal: tax.taxReservedTotal,
      taxByAccount: tax.byAccount,
    };
  }

  async summary(params: { profileId: number; userId: string }) {
    const me = await this.prisma.user.findUnique({
      where: { id: params.userId },
      include: { roles: { include: { role: true } }, operatorProfile: true },
    });
    const isAdmin = !!me?.roles.some((r) => r.role.name === "ADMIN");
    const canSeeCash = isAdmin || !!me?.operatorProfile?.canSeeCashTotal;

    const fin = await this.computeWithdrawableProfit(params.profileId);

    return {
      canSeeCash,
      cards: {
        cashTotal: canSeeCash ? fin.cashTotal : null,
        moneyApplied: fin.moneyApplied,
        profitAccumulated: fin.profitWithdrawable,

        totalResult: fin.totalResult,
        withdrawnTotal: fin.withdrawnTotal,
        withdrawnBatches: fin.withdrawnBatches,
        withdrawnRequests: fin.withdrawnRequests,
        retainedContributions: fin.retainedContributions,
        operatorPaidTotal: fin.operatorPaidNetTotal,

        ownerContributionPercent: fin.ownerContributionPercent,
        ownerGrossProfit: fin.ownerGrossProfit,
        ownerRetained: fin.ownerRetained,

        taxPercent: fin.taxPercent,
        taxDueTotal: fin.taxDueTotal,
        taxReservedTotal: fin.taxReservedTotal,
        taxByAccount: fin.taxByAccount,
      },
    };
  }

  async profitWithdrawableBase(profileId: number) {
    const fin = await this.computeWithdrawableProfit(profileId);
    return fin.profitWithdrawable;
  }

  /**
   * Base correta do operador global:
   * lucro líquido sacável ANTES de descontar saques/solicitações já liquidados ou aprovados.
   *
   * Motivo:
   * - fin.profitWithdrawable já vem líquido e já abate withdrawnTotal
   * - o saldo do operador depois ainda desconta os saques dele (paid/approved)
   * - se usarmos fin.profitWithdrawable diretamente, o mesmo saque entra duas vezes
   */
  async operatorGlobalBase(profileId: number) {
    const fin = await this.computeWithdrawableProfit(profileId);
    return round2(fin.profitWithdrawable + fin.withdrawnTotal);
  }

  async analytics(params: { profileId: number; start?: string; end?: string }) {
    const cfg = await this.ensureConfig(params.profileId);
    // Imposto é SEMPRE automático (tabela progressiva). TaxPercent é ignorado.
    const taxPercent = 0;

    const now = new Date();
    const end = params.end ? new Date(`${params.end}T23:59:59.999Z`) : now;
    const start = params.start ? new Date(`${params.start}T00:00:00.000Z`) : new Date(now.getTime() - 29 * 24 * 3600 * 1000);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException("Período inválido");
    }
    if (start > end) throw new BadRequestException("Início maior que fim");

    const rows = await this.prisma.ticket.findMany({
      where: {
        profileId: params.profileId,
        status: "CLOSED",
        closedAt: {
          gte: start,
          lte: end,
        },
      },
      select: {
        closedAt: true,
        resultAmount: true,
        grossResultAmount: true,
        category: true,
        usedAccount: true,
        usedAccountLabel: true,
      },
      orderBy: { closedAt: "asc" },
      take: 5000,
    });

    const daily: Record<string, { profitNet: number; profitGross: number }> = {};
    const byCategory: Record<string, number> = {};
    const byAccount: Record<string, number> = {};

    for (const r of rows) {
      if (!r.closedAt) continue;
      const key = ymd(r.closedAt);
      const net = Number(r.resultAmount ?? 0);
      const gross = Number(r.grossResultAmount ?? 0);
      daily[key] = daily[key] ?? { profitNet: 0, profitGross: 0 };
      daily[key].profitNet = round2(daily[key].profitNet + net);
      daily[key].profitGross = round2(daily[key].profitGross + gross);

      const cat = (r.category as TicketCategory) ?? "OUTRO";
      byCategory[cat] = round2((byCategory[cat] ?? 0) + net);

      const acc = accountKey(r);
      byAccount[acc] = round2((byAccount[acc] ?? 0) + gross);
    }

    const dailyArr = Object.entries(daily)
      .map(([date, v]) => ({ date, profitNet: v.profitNet, profitGross: v.profitGross }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const byCategoryArr = Object.entries(byCategory)
      .map(([category, profitNet]) => ({ category: category as TicketCategory, profitNet }))
      .sort((a, b) => b.profitNet - a.profitNet);

    const byAccountArr = Object.entries(byAccount)
      .map(([account, grossProfit]) => {
        const taxDue = round2(computeTaxDue(grossProfit, taxPercent));
        const taxReserved = round2(computeTaxReserved(grossProfit, taxPercent));
        return { account, grossProfit: round2(grossProfit), taxDue, taxReserved };
      })
      .sort((a, b) => a.account.localeCompare(b.account));

    const totals = {
      profitNet: round2(dailyArr.reduce((acc, x) => acc + x.profitNet, 0)),
      profitGross: round2(dailyArr.reduce((acc, x) => acc + x.profitGross, 0)),
      taxDue: round2(byAccountArr.reduce((acc, x) => acc + x.taxDue, 0)),
      taxReserved: round2(byAccountArr.reduce((acc, x) => acc + x.taxReserved, 0)),
    };

    return {
      range: { start: ymd(start), end: ymd(end) },
      daily: dailyArr,
      byCategory: byCategoryArr,
      byAccount: byAccountArr,
      totals,
      taxPercent,
    };
  }
}
