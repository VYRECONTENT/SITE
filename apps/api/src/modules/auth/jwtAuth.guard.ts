import { BadRequestException, ExecutionContext, Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RoleName } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

/**
 * JWT guard + suporte a "switch tenant" para SUPERADMIN.
 *
 * Como funciona:
 * - Usuário normal: sempre fica preso ao próprio profileId.
 * - SUPERADMIN: pode escolher o tenant via header `X-Profile-Id` (ou query `?profileId=`).
 *
 * Importante: o header é ignorado para usuários que NÃO são SUPERADMIN.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(private prisma: PrismaService) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const ok = (await super.canActivate(context)) as boolean;
    if (!ok) return ok;

    const req = context.switchToHttp().getRequest();
    const user = req.user as { roles?: RoleName[]; profileId?: number } | undefined;
    if (!user) return ok;

    const roles = user.roles ?? [];
    if (!roles.includes(RoleName.SUPERADMIN)) return ok;

    // Header preferencial (case-insensitive no Node/Express)
    const headerVal = (req.headers?.["x-profile-id"] ?? req.headers?.["x-profileid"]) as any;
    // Fallback para query string (útil para debug)
    const queryVal = (req.query?.profileId ?? req.query?.profile) as any;

    const raw = headerVal ?? queryVal;
    if (raw === undefined || raw === null || String(raw).trim() === "") return ok;

    const pid = parseInt(String(raw), 10);
    if (!Number.isFinite(pid) || pid <= 0) {
      throw new BadRequestException("X-Profile-Id inválido (use um número inteiro > 0)");
    }

    // Valida existência do tenant para evitar consultas com profileId inexistente.
    const exists = await this.prisma.profile.findUnique({ where: { id: pid }, select: { id: true } });
    if (!exists) {
      throw new BadRequestException(`Profile ${pid} não existe`);
    }

    // “Impersonation” controlada: muda o profileId efetivo do request.
    user.profileId = pid;
    req.user = user;

    return ok;
  }
}
