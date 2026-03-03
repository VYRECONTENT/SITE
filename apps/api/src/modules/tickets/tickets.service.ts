import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { TicketCategory, TicketStatus, UsedAccount } from "@prisma/client";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

/**
 * Shared mode (co-invest): calcula lucro BRUTO do "meu lado".
 * otherFeePercent: 0..1 (ex.: 0.1 = 10%) aplicado SOMENTE sobre o lucro do outro lado (se positivo)
 */
function computeSharedGross(params: {
  initialAmount: number;
  finalAmount: number;
  myInvest: number;
  theirInvest: number;
  otherFeePercent: number;
  coverLoss100: boolean;
}) {
  const { initialAmount, finalAmount, myInvest, theirInvest, otherFeePercent, coverLoss100 } = params;

  const totalInvest = myInvest + theirInvest;
  if (totalInvest <= 0) return round2(finalAmount - initialAmount);

  const profitTotal = finalAmount - totalInvest;
  const theirShare = theirInvest / totalInvest;
  const theirProfit = profitTotal * theirShare;
  const fee = theirProfit > 0 ? theirProfit * otherFeePercent : 0;

  const myProfit = profitTotal - theirProfit + fee;

  const net = finalAmount - initialAmount;
  let gross = round2(myProfit);

  // Se eu cubro 100% do prejuízo, o bruto não pode ficar "melhor" que o net quando negativo.
  if (coverLoss100 && gross < net) gross = net;

  return gross;
}

function computeNetAndGross(t: {
  initialAmount: number;
  finalAmount: number;
  otherFeePercent?: number | null;
  myInvest?: number | null;
  theirInvest?: number | null;
  coverLoss100?: boolean;
}) {
  const baseNet = round2(t.finalAmount - t.initialAmount);
  let gross = baseNet;
  let net = baseNet;

  // Em modo compartilhado (com terceiro), o "líquido" do ticket deve refletir o meu resultado após divisão/taxa.
  // Por isso, quando aplicável, net passa a ser o gross calculado pelo modo compartilhado.

  if (
    t.otherFeePercent != null &&
    t.myInvest != null &&
    t.theirInvest != null &&
    Number.isFinite(t.otherFeePercent) &&
    Number.isFinite(t.myInvest) &&
    Number.isFinite(t.theirInvest) &&
    t.myInvest >= 0 &&
    t.theirInvest >= 0 &&
    t.myInvest + t.theirInvest > 0
  ) {
    gross = computeSharedGross({
      initialAmount: t.initialAmount,
      finalAmount: t.finalAmount,
      myInvest: t.myInvest,
      theirInvest: t.theirInvest,
      otherFeePercent: t.otherFeePercent,
      coverLoss100: !!t.coverLoss100,
    });
    // No compartilhado, o net exibido/contabilizado é o meu resultado final.
    net = gross;
  }

  return { net, gross };
}

@Injectable()
export class TicketsService {
  constructor(private prisma: PrismaService) {}

  async list(params: {
    profileId: number;
    userId: string;
    isAdmin: boolean;
    canSeeAll: boolean;
    status?: TicketStatus;
  }) {
    const where: any = { profileId: params.profileId };

    if (params.status) where.status = params.status;
    if (!params.isAdmin && !params.canSeeAll) where.createdById = params.userId;

    return this.prisma.ticket.findMany({
      where,
      orderBy: { openedAt: "desc" },
      include: { createdBy: true },
      take: 2000,
    });
  }

  async create(profileId: number, userId: string, body: any) {
    const initialAmount = Number(body.initialAmount);
    if (!Number.isFinite(initialAmount) || initialAmount < 0) {
      throw new BadRequestException("initialAmount inválido");
    }

    const category = (body.category as TicketCategory) ?? TicketCategory.OUTRO;
    const usedAccount = (body.usedAccount as UsedAccount) ?? UsedAccount.OUTROS;
    const usedAccountLabel = body.usedAccountLabel ? String(body.usedAccountLabel) : String(usedAccount);

    const otherFeePercent = body.otherFeePercent != null ? Number(body.otherFeePercent) : null;
    const myInvest = body.myInvest != null ? Number(body.myInvest) : null;
    const theirInvest = body.theirInvest != null ? Number(body.theirInvest) : null;
    const coverLoss100 = !!body.coverLoss100;

    // Co-invest: validações
    const sharedMode = otherFeePercent != null || myInvest != null || theirInvest != null;
    if (sharedMode) {
      const fee = Number(otherFeePercent);
      const myInv = Number(myInvest);
      const theirInv = Number(theirInvest);

      if (!Number.isFinite(fee) || fee < 0 || fee > 1) {
        throw new BadRequestException("otherFeePercent deve estar entre 0 e 1 (ex.: 0.1 = 10%)");
      }
      if (!Number.isFinite(myInv) || myInv < 0) throw new BadRequestException("myInvest inválido");
      if (!Number.isFinite(theirInv) || theirInv < 0) throw new BadRequestException("theirInvest inválido");
      if (round2(myInv + theirInv) !== round2(initialAmount)) {
        throw new BadRequestException("myInvest + theirInvest precisa ser igual ao initialAmount");
      }
    }

    return this.prisma.ticket.create({
      data: {
        profileId,
        createdById: userId,
        status: TicketStatus.OPEN,
        category,
        targetName: String(body.targetName ?? "").trim(),
        description: body.description ? String(body.description) : null,
        usedAccount,
        usedAccountLabel,

        otherFeePercent: otherFeePercent != null ? clamp01(otherFeePercent).toFixed(4) : null,
        myInvest: myInvest != null ? String(myInvest) : null,
        theirInvest: theirInvest != null ? String(theirInvest) : null,
        coverLoss100,

        initialAmount: initialAmount.toFixed(2),
      },
    });
  }

  async close(profileId: number, userId: string, ticketId: string, finalAmountStr: string) {
    const t = await this.prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!t || t.profileId !== profileId) throw new NotFoundException("Ticket não encontrado");
    if (t.status !== TicketStatus.OPEN) throw new BadRequestException("Ticket já está fechado");

    // Só admin ou criador pode fechar
    if (t.createdById !== userId) {
      const me = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { roles: { include: { role: true } } },
      });
      const isAdmin = !!me?.roles.some((r) => r.role.name === "ADMIN");
      if (!isAdmin) throw new ForbiddenException("Sem permissão");
    }

    const finalAmount = Number(finalAmountStr);
    if (!Number.isFinite(finalAmount) || finalAmount < 0) throw new BadRequestException("finalAmount inválido");

    const { net, gross } = computeNetAndGross({
      initialAmount: Number(t.initialAmount),
      finalAmount,
      otherFeePercent: t.otherFeePercent != null ? Number(t.otherFeePercent) : null,
      myInvest: t.myInvest != null ? Number(t.myInvest) : null,
      theirInvest: t.theirInvest != null ? Number(t.theirInvest) : null,
      coverLoss100: t.coverLoss100,
    });

    return this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: TicketStatus.CLOSED,
        finalAmount: finalAmount.toFixed(2),
        resultAmount: net.toFixed(2),
        grossResultAmount: gross.toFixed(2),
        closedAt: new Date(),
      },
    });
  }

  async adminUpdate(profileId: number, ticketId: string, body: any) {
    const t = await this.prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!t || t.profileId !== profileId) throw new NotFoundException("Ticket não encontrado");

    const data: any = {};

    if (body.status) data.status = body.status as TicketStatus;
    if (body.category) data.category = body.category as TicketCategory;
    if (body.targetName != null) data.targetName = String(body.targetName);
    if (body.description !== undefined) data.description = body.description ? String(body.description) : null;
    if (body.usedAccount) data.usedAccount = body.usedAccount as UsedAccount;
    if (body.usedAccountLabel !== undefined) {
      const label = body.usedAccountLabel ? String(body.usedAccountLabel) : null;
      data.usedAccountLabel = label ?? String(data.usedAccount ?? t.usedAccount);
    }

    if (body.initialAmount != null) {
      const v = Number(body.initialAmount);
      if (!Number.isFinite(v) || v < 0) throw new BadRequestException("initialAmount inválido");
      data.initialAmount = v.toFixed(2);
    }

    if (body.finalAmount !== undefined) {
      const v = body.finalAmount == null ? null : Number(body.finalAmount);
      if (v != null && (!Number.isFinite(v) || v < 0)) throw new BadRequestException("finalAmount inválido");
      data.finalAmount = v == null ? null : v.toFixed(2);
    }

    if (body.otherFeePercent !== undefined) {
      const v = body.otherFeePercent == null ? null : Number(body.otherFeePercent);
      if (v != null && (!Number.isFinite(v) || v < 0 || v > 1))
        throw new BadRequestException("otherFeePercent deve estar entre 0 e 1");
      data.otherFeePercent = v == null ? null : clamp01(v).toFixed(4);
    }

    if (body.myInvest !== undefined) {
      const v = body.myInvest == null ? null : Number(body.myInvest);
      if (v != null && (!Number.isFinite(v) || v < 0)) throw new BadRequestException("myInvest inválido");
      data.myInvest = v == null ? null : v.toFixed(2);
    }

    if (body.theirInvest !== undefined) {
      const v = body.theirInvest == null ? null : Number(body.theirInvest);
      if (v != null && (!Number.isFinite(v) || v < 0)) throw new BadRequestException("theirInvest inválido");
      data.theirInvest = v == null ? null : v.toFixed(2);
    }

    if (body.coverLoss100 !== undefined) data.coverLoss100 = !!body.coverLoss100;

    // Se alterar valores, recalcular net/gross quando finalAmount existir
    const nextInitial = data.initialAmount != null ? Number(data.initialAmount) : Number(t.initialAmount);
    const nextFinal =
      data.finalAmount !== undefined
        ? data.finalAmount == null
          ? null
          : Number(data.finalAmount)
        : t.finalAmount != null
          ? Number(t.finalAmount)
          : null;

    const nextOtherFee =
      data.otherFeePercent !== undefined
        ? data.otherFeePercent == null
          ? null
          : Number(data.otherFeePercent)
        : t.otherFeePercent != null
          ? Number(t.otherFeePercent)
          : null;
    const nextMyInv =
      data.myInvest !== undefined
        ? data.myInvest == null
          ? null
          : Number(data.myInvest)
        : t.myInvest != null
          ? Number(t.myInvest)
          : null;
    const nextTheirInv =
      data.theirInvest !== undefined
        ? data.theirInvest == null
          ? null
          : Number(data.theirInvest)
        : t.theirInvest != null
          ? Number(t.theirInvest)
          : null;

    if (nextFinal != null) {
      const { net, gross } = computeNetAndGross({
        initialAmount: nextInitial,
        finalAmount: nextFinal,
        otherFeePercent: nextOtherFee,
        myInvest: nextMyInv,
        theirInvest: nextTheirInv,
        coverLoss100: body.coverLoss100 !== undefined ? !!body.coverLoss100 : t.coverLoss100,
      });
      data.resultAmount = net.toFixed(2);
      data.grossResultAmount = gross.toFixed(2);
      data.closedAt = t.closedAt ?? new Date();
      data.status = TicketStatus.CLOSED;
    }

    if ((data.status ?? t.status) === TicketStatus.OPEN) {
      // Se reabrir, limpa campos de fechamento.
      data.finalAmount = null;
      data.resultAmount = null;
      data.grossResultAmount = null;
      data.closedAt = null;
    }

    // Se não setou usedAccountLabel explicitamente, garante fallback.
    if (data.usedAccountLabel === undefined) {
      data.usedAccountLabel = t.usedAccountLabel ?? String(data.usedAccount ?? t.usedAccount);
    }

    return this.prisma.ticket.update({ where: { id: ticketId }, data });
  }

  async adminDelete(profileId: number, ticketId: string) {
    const t = await this.prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!t || t.profileId !== profileId) throw new NotFoundException("Ticket não encontrado");
    // Hard delete (simples). Caso queira auditoria completa, trocar para soft-delete.
    await this.prisma.ticket.delete({ where: { id: ticketId } });
    return { ok: true };
  }

  async exportCsv(params: { profileId: number; from: Date | null; to: Date | null }) {
    const where: any = { profileId: params.profileId };
    if (params.from || params.to) {
      where.closedAt = {
        ...(params.from ? { gte: params.from } : {}),
        ...(params.to ? { lte: params.to } : {}),
      };
    }

    const rows = await this.prisma.ticket.findMany({
      where,
      orderBy: { closedAt: "asc" },
      select: {
        id: true,
        status: true,
        category: true,
        targetName: true,
        usedAccountLabel: true,
        usedAccount: true,
        initialAmount: true,
        finalAmount: true,
        grossResultAmount: true,
        resultAmount: true,
        openedAt: true,
        closedAt: true,
        createdById: true,
      },
      take: 50000,
    });

    const esc = (v: any) => {
      if (v === null || v === undefined) return "";
      const s = String(v);
      if (s.includes(",") || s.includes("\n") || s.includes('"')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const header = [
      "id",
      "status",
      "category",
      "account",
      "targetName",
      "initialAmount",
      "finalAmount",
      "grossResultAmount",
      "resultAmount",
      "openedAt",
      "closedAt",
      "createdById",
    ];

    const lines = [header.join(",")];
    for (const r of rows) {
      const account = (r.usedAccountLabel ?? String(r.usedAccount)) as string;
      lines.push(
        [
          esc(r.id),
          esc(r.status),
          esc(r.category),
          esc(account),
          esc(r.targetName),
          esc(r.initialAmount),
          esc(r.finalAmount),
          esc(r.grossResultAmount),
          esc(r.resultAmount),
          esc(r.openedAt?.toISOString?.() ?? r.openedAt),
          esc(r.closedAt?.toISOString?.() ?? r.closedAt),
          esc(r.createdById),
        ].join(","),
      );
    }

    // BOM p/ Excel
    return "\ufeff" + lines.join("\n");
  }
}
