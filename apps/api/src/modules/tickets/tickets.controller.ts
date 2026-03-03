import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from "@nestjs/common";

import { TicketsService } from "./tickets.service";
import { JwtAuthGuard } from "../auth/jwtAuth.guard";
import { RolesGuard } from "../rbac/roles.guard";
import { Roles } from "../rbac/roles.decorator";
import { RoleName, TicketStatus } from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../../prisma/prisma.service";

@Controller("tickets")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.ADMIN, RoleName.OPERATOR)
export class TicketsController {
  constructor(
    private svc: TicketsService,
    private audit: AuditService,
    private prisma: PrismaService,
  ) {}

  @Get()
  async list(@Req() req: any, @Query("status") status?: TicketStatus) {
    const me = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      include: { roles: { include: { role: true } }, operatorProfile: true },
    });
    const isSuperadmin = !!me?.roles.some((r) => r.role.name === "SUPERADMIN");
    const isAdmin = isSuperadmin || !!me?.roles.some((r) => r.role.name === "ADMIN");
    const canSeeAll = isSuperadmin || !!me?.operatorProfile?.canSeeAllTickets;
    return this.svc.list({
      profileId: req.user.profileId,
      userId: req.user.id,
      isAdmin,
      canSeeAll,
      status,
    });
  }

  // Export simples para auditoria (CSV)
  @Get("export/csv")
  @Roles(RoleName.ADMIN)
  async exportCsv(
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="tickets_${from ?? "all"}_${to ?? "all"}.csv"`);
    return this.svc.exportCsv({
      profileId: req.user.profileId,
      from: from ? new Date(from) : null,
      to: to ? new Date(to) : null,
    });
  }

  @Post()
  async create(@Req() req: any, @Body() body: any) {
    const created = await this.svc.create(req.user.profileId, req.user.id, body);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "TICKET_CREATED",
      entityType: "Ticket",
      entityId: created.id,
      after: created,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return created;
  }

  @Patch(":id")
  async adminUpdate(@Req() req: any, @Body() body: any) {
    const me = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      include: { roles: { include: { role: true } }, operatorProfile: true },
    });
    const isSuperadmin = !!me?.roles.some((r) => r.role.name === "SUPERADMIN");
    const isAdmin = isSuperadmin || !!me?.roles.some((r) => r.role.name === "ADMIN");
    if (!isAdmin) {
      const canEdit = !!me?.operatorProfile?.canEditTickets;
      if (!canEdit) throw new ForbiddenException("Sem permissão para editar tickets.");
      const canSeeAll = !!me?.operatorProfile?.canSeeAllTickets;
      if (!canSeeAll) {
        const t = await this.prisma.ticket.findUnique({ where: { id: req.params.id }, select: { createdById: true, profileId: true } });
        if (!t || t.profileId !== req.user.profileId) throw new ForbiddenException("Ticket inválido.");
        if (t.createdById !== req.user.id) throw new ForbiddenException("Você só pode editar seus próprios tickets.");
      }
    }
    return this.svc.adminUpdate(req.user.profileId, req.params.id, body);
  }

  @Delete(":id")
  async adminDelete(@Req() req: any) {
    const me = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      include: { roles: { include: { role: true } }, operatorProfile: true },
    });
    const isSuperadmin = !!me?.roles.some((r) => r.role.name === "SUPERADMIN");
    const isAdmin = isSuperadmin || !!me?.roles.some((r) => r.role.name === "ADMIN");
    if (!isAdmin) {
      const canDel = !!me?.operatorProfile?.canDeleteTickets;
      if (!canDel) throw new ForbiddenException("Sem permissão para excluir tickets.");
      const canSeeAll = !!me?.operatorProfile?.canSeeAllTickets;
      if (!canSeeAll) {
        const t = await this.prisma.ticket.findUnique({ where: { id: req.params.id }, select: { createdById: true, profileId: true } });
        if (!t || t.profileId !== req.user.profileId) throw new ForbiddenException("Ticket inválido.");
        if (t.createdById !== req.user.id) throw new ForbiddenException("Você só pode excluir seus próprios tickets.");
      }
    }
    return this.svc.adminDelete(req.user.profileId, req.params.id);
  }

  @Post(":id/close")
  async close(@Req() req: any, @Param("id") id: string, @Body() body: { finalAmount: string }) {
    const updated = await this.svc.close(req.user.profileId, req.user.id, id, body.finalAmount);
    await this.audit.log({
      actorUserId: req.user?.id ?? null,
      profileId: req.user.profileId,
      action: "TICKET_CLOSED",
      entityType: "Ticket",
      entityId: updated.id,
      after: { status: updated.status, finalAmount: updated.finalAmount, resultAmount: updated.resultAmount },
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });
    return updated;
  }
}
