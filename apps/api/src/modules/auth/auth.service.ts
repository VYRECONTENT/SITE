import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { UsersService } from "../users/users.service";
import { RoleName } from "@prisma/client";

export type JwtPayload = { sub: string; email: string; roles: RoleName[]; profileId: number };

@Injectable()
export class AuthService {
  constructor(private jwt: JwtService, private users: UsersService) {}

  private accessSecret() {
    const s = process.env.JWT_ACCESS_SECRET ?? process.env.JWT_SECRET;
    if (!s) throw new Error("JWT_ACCESS_SECRET missing (set JWT_ACCESS_SECRET or legacy JWT_SECRET in .env)");
    return s;
  }
  private refreshSecret() {
    const s = process.env.JWT_REFRESH_SECRET;
    if (!s) throw new Error("JWT_REFRESH_SECRET missing");
    return s;
  }

  async validateUser(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    if (!user || !user.isActive) return null;

    // Controle de acesso por tenant (Profile)
    if (!user.profile?.isActive) return null;
    if (user.profile?.accessUntil && new Date() > new Date(user.profile.accessUntil)) return null;

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return null;
    const roles = user.roles.map((ur) => ur.role.name);
    return { id: user.id, email: user.email, name: user.name, roles, profileId: user.profileId };
  }

  async login(email: string, password: string) {
    const u = await this.validateUser(email, password);
    if (!u) throw new UnauthorizedException("Credenciais inválidas");

    const payload: JwtPayload = { sub: u.id, email: u.email, roles: u.roles, profileId: u.profileId };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.accessSecret(),
      expiresIn: "15m",
    });
    const refreshToken = await this.jwt.signAsync(payload, {
      secret: this.refreshSecret(),
      expiresIn: "30d",
    });

    await this.users.touchLastLogin(u.id);
    return {
      accessToken,
      refreshToken,
      user: { id: u.id, email: u.email, name: u.name, roles: u.roles, profileId: u.profileId },
    };
  }

  async refresh(refreshToken: string) {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, { secret: this.refreshSecret() });
      const user = await this.users.findById(payload.sub);
      if (!user || !user.isActive) throw new UnauthorizedException("Sessão inválida");
      if (!user.profile?.isActive) throw new UnauthorizedException("Acesso expirado");
      if (user.profile?.accessUntil && new Date() > new Date(user.profile.accessUntil)) {
        throw new UnauthorizedException("Acesso expirado");
      }
      const roles = user.roles.map((ur) => ur.role.name);
      const newPayload: JwtPayload = { sub: user.id, email: user.email, roles, profileId: user.profileId };

      const accessToken = await this.jwt.signAsync(newPayload, {
        secret: this.accessSecret(),
        expiresIn: "15m",
      });
      const newRefreshToken = await this.jwt.signAsync(newPayload, {
        secret: this.refreshSecret(),
        expiresIn: "30d",
      });

      return { accessToken, refreshToken: newRefreshToken };
    } catch {
      throw new UnauthorizedException("Refresh inválido");
    }
  }
}
