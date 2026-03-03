import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { RoleName } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

type JwtPayload = { sub: string; email: string; roles?: RoleName[]; profileId?: number };

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    const secret = process.env.JWT_ACCESS_SECRET ?? process.env.JWT_SECRET;
    if (!secret) {
      // eslint-disable-next-line no-console
      console.error("[AUTH] JWT_ACCESS_SECRET missing. Configure JWT_ACCESS_SECRET (or legacy JWT_SECRET) in .env");
      throw new Error("JWT_ACCESS_SECRET missing");
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    // Sempre valida contra o banco:
    // - garante isActive
    // - garante que o Profile não expirou
    // - garante roles atualizadas
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        isActive: true,
        profileId: true,
        profile: { select: { isActive: true, accessUntil: true } },
        roles: { include: { role: true } },
        operatorProfile: true,
      },
    });

    if (!user || !user.isActive) throw new UnauthorizedException();

    if (!user.profile?.isActive) throw new UnauthorizedException("Acesso expirado");
    if (user.profile?.accessUntil && new Date() > new Date(user.profile.accessUntil)) {
      throw new UnauthorizedException("Acesso expirado");
    }

    const roles = user.roles.map((r) => r.role.name);
    return { id: user.id, email: user.email, roles, profileId: user.profileId, operatorProfile: (user as any).operatorProfile ?? null };
  }
}
