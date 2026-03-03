import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

type TaxDue = { taxDue: number; effectiveRate: number };

// IRPF (Incidência anual) - exercício 2026 (ano-calendário 2025)
// Fórmula: imposto = base * alíquota - dedução (nunca menor que 0)
const TAX_BRACKETS = [
  { upTo: 28467.2, rate: 0.0, deduction: 0 },
  { upTo: 33919.8, rate: 0.075, deduction: 2135.04 },
  { upTo: 45012.6, rate: 0.15, deduction: 4679.03 },
  { upTo: 55976.16, rate: 0.225, deduction: 8054.97 },
  { upTo: Infinity, rate: 0.275, deduction: 10853.78 },
];

function safeNum(v: any): number {
  const n = typeof v === "string" ? Number(v) : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function computeTaxDue(grossProfit: number, taxPercent01: number): TaxDue {
  if (grossProfit <= 0) return { taxDue: 0, effectiveRate: 0 };

  if (taxPercent01 > 0) {
    const taxDue = Math.max(0, grossProfit * taxPercent01);
    return { taxDue, effectiveRate: grossProfit > 0 ? taxDue / grossProfit : 0 };
  }

  for (const b of TAX_BRACKETS) {
    if (grossProfit <= b.upTo) {
      const taxDue = Math.max(0, grossProfit * b.rate - b.deduction);
      return { taxDue, effectiveRate: grossProfit > 0 ? taxDue / grossProfit : 0 };
    }
  }

  return { taxDue: 0, effectiveRate: 0 };
}

@Injectable()
export class SuperadminService {
  constructor(private prisma: PrismaService) {}

  async summary() {
    const profiles = await this.prisma.profile.findMany({
      orderBy: { id: "asc" },
      select: { id: true, name: true, slug: true, isActive: true, accessUntil: true },
    });

    const profileIds = profiles.map((p) => p.id);

    const usersCount = await this.prisma.user.count();
    const usersByProfile = await this.prisma.user.groupBy({
      by: ["profileId"],
      _count: { _all: true },
    });
    const usersByProfileMap = new Map<number, number>(usersByProfile.map((r) => [r.profileId, r._count._all]));

    const configs = await this.prisma.appConfig.findMany({
      where: { profileId: { in: profileIds } },
      select: { profileId: true, taxPercent: true },
    });
    const taxPctMap = new Map<number, number>(configs.map((c) => [c.profileId, safeNum(c.taxPercent)]));

    // Open tickets (money applied)
    const openAgg = await this.prisma.ticket.groupBy({
      by: ["profileId"],
      where: { status: "OPEN", profileId: { in: profileIds } },
      _sum: { initialAmount: true },
      _count: { _all: true },
    });
    const openMap = new Map<number, { count: number; sum: number }>(
      openAgg.map((r) => [r.profileId, { count: r._count._all, sum: safeNum(r._sum.initialAmount) }])
    );

    // Closed tickets (profits)
    const closedAgg = await this.prisma.ticket.groupBy({
      by: ["profileId"],
      where: { status: "CLOSED", profileId: { in: profileIds } },
      _sum: { resultAmount: true, grossResultAmount: true },
      _count: { _all: true },
    });
    const closedMap = new Map<number, { count: number; net: number; gross: number }>(
      closedAgg.map((r) => [
        r.profileId,
        {
          count: r._count._all,
          net: safeNum(r._sum.resultAmount),
          gross: safeNum(r._sum.grossResultAmount),
        },
      ])
    );

    // Tax reserve per profile: group by profile + account
    const taxAgg = await this.prisma.ticket.groupBy({
      by: ["profileId", "usedAccount", "usedAccountLabel"],
      where: { status: "CLOSED", profileId: { in: profileIds } },
      _sum: { grossResultAmount: true },
    });

    const byProfileAccountGross = new Map<number, Array<{ key: string; gross: number }>>();
    for (const r of taxAgg) {
      const gross = safeNum(r._sum.grossResultAmount);
      // Agrupa OUTROS por label (compat)
      const key = r.usedAccount === "OUTROS" ? (r.usedAccountLabel || "Outros") : r.usedAccount;
      const arr = byProfileAccountGross.get(r.profileId) || [];
      arr.push({ key, gross });
      byProfileAccountGross.set(r.profileId, arr);
    }

    const perProfile = profiles.map((p) => {
      const open = openMap.get(p.id) || { count: 0, sum: 0 };
      const closed = closedMap.get(p.id) || { count: 0, net: 0, gross: 0 };
      // Imposto é SEMPRE automático (tabela progressiva). TaxPercent é ignorado.
      const taxPct01 = 0;

      const byAcc = byProfileAccountGross.get(p.id) || [];
      let taxReservedTotal = 0;
      let grossProfitForTaxBase = 0;
      for (const a of byAcc) {
        grossProfitForTaxBase += a.gross;
        taxReservedTotal += computeTaxDue(a.gross, taxPct01).taxDue;
      }

      const effectiveTaxPercent = grossProfitForTaxBase > 0 ? taxReservedTotal / grossProfitForTaxBase : 0;

      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        isActive: p.isActive,
        accessUntil: p.accessUntil,
        usersCount: usersByProfileMap.get(p.id) ?? 0,
        openTickets: open.count,
        closedTickets: closed.count,
        moneyApplied: open.sum,
        netResult: closed.net,
        grossProfit: closed.gross,
        taxReservedTotal,
        effectiveTaxPercent,
      };
    });

    const totals = perProfile.reduce(
      (acc, r) => {
        acc.profiles += 1;
        acc.users += r.usersCount;
        acc.openTickets += r.openTickets;
        acc.closedTickets += r.closedTickets;
        acc.moneyApplied += r.moneyApplied;
        acc.netResult += r.netResult;
        acc.grossProfit += r.grossProfit;
        acc.taxReservedTotal += r.taxReservedTotal;
        return acc;
      },
      {
        profiles: 0,
        users: 0,
        openTickets: 0,
        closedTickets: 0,
        moneyApplied: 0,
        netResult: 0,
        grossProfit: 0,
        taxReservedTotal: 0,
      }
    );

    return {
      totals: {
        ...totals,
        usersTotalInDb: usersCount,
      },
      profiles: perProfile,
    };
  }
}
