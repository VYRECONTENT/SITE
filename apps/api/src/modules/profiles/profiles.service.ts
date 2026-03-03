import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma, RoleName } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../prisma/prisma.service";

type CreateProfileInput = {
  slug: string;
  name: string;
  adminEmail?: string;
  adminPassword?: string;
};

type SetAdminUserInput = {
  email: string;
  password: string;
};

@Injectable()
export class ProfilesService {
  constructor(private prisma: PrismaService) {}

  async listAll() {
    return this.prisma.profile.findMany({
      select: { id: true, slug: true, name: true, isActive: true, accessUntil: true, createdAt: true, updatedAt: true },
      orderBy: { id: "asc" },
    });
  }

  private async ensureRole(tx: Prisma.TransactionClient, name: RoleName) {
    return tx.role.upsert({
      where: { name },
      update: {},
      create: { name },
      select: { id: true, name: true },
    });
  }

  private async setAdminUserTx(tx: Prisma.TransactionClient, profileId: number, input: SetAdminUserInput) {
    const email = String(input?.email ?? "").trim().toLowerCase();
    const password = String(input?.password ?? "").trim();

    if (!email) throw new BadRequestException("email é obrigatório");
    if (!password) throw new BadRequestException("senha é obrigatória");
    if (password.length < 6) throw new BadRequestException("senha muito curta (mínimo 6 caracteres)");

    const profile = await tx.profile.findUnique({ where: { id: profileId }, select: { id: true, name: true } });
    if (!profile) throw new BadRequestException("tenant não encontrado");

    // Email é único globalmente. Se já existir, só permitimos se for do mesmo tenant.
    const existing = await tx.user.findUnique({ where: { email }, select: { id: true, profileId: true } });
    if (existing && existing.profileId !== profileId) {
      throw new BadRequestException("Esse email já está sendo usado por outro tenant");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { passwordHash },
          select: { id: true, email: true, profileId: true, createdAt: true, updatedAt: true },
        })
      : await tx.user.create({
          data: {
            email,
            passwordHash,
            name: `Admin • ${profile.name}`,
            profileId,
          },
          select: { id: true, email: true, profileId: true, createdAt: true, updatedAt: true },
        });

    const role = await this.ensureRole(tx, RoleName.ADMIN);

    // garante vínculo do role ADMIN
    await tx.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
      select: { userId: true, roleId: true },
    });

    return user;
  }

  async create(input: CreateProfileInput) {
    const slug = String(input?.slug ?? "").trim();
    const name = String(input?.name ?? "").trim();

    const adminEmailRaw = input?.adminEmail;
    const adminPassRaw = input?.adminPassword;
    const adminEmail = adminEmailRaw ? String(adminEmailRaw).trim().toLowerCase() : "";
    const adminPassword = adminPassRaw ? String(adminPassRaw).trim() : "";

    if (!slug) throw new BadRequestException("slug é obrigatório");
    if (!name) throw new BadRequestException("name é obrigatório");

    // Regras simples para slug (não necessariamente exaustivas)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) {
      throw new BadRequestException("slug inválido. Use letras/números e hífen (ex: cliente-a)");
    }

    // se enviar credenciais, ambas são obrigatórias
    if ((adminEmail && !adminPassword) || (!adminEmail && adminPassword)) {
      throw new BadRequestException("Para criar o login do tenant, informe email e senha");
    }

    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.profile.create({
        data: { slug, name },
        select: { id: true, slug: true, name: true, isActive: true, accessUntil: true, createdAt: true, updatedAt: true },
      });

      if (adminEmail && adminPassword) {
        await this.setAdminUserTx(tx, profile.id, { email: adminEmail, password: adminPassword });
      }

      return profile;
    });
  }

  async setAdminUser(profileId: number, input: SetAdminUserInput) {
    return this.prisma.$transaction(async (tx) => {
      return this.setAdminUserTx(tx, profileId, input);
    });
  }

  async updateAccess(profileId: number, input: { isActive?: boolean; accessUntil?: string | null; days?: number | null }) {
    const data: any = {};

    if (typeof input?.isActive === "boolean") {
      data.isActive = input.isActive;
    }

    // Prioridade: days (se vier)
    if (input && Object.prototype.hasOwnProperty.call(input, "days")) {
      const d = input.days;
      if (d === null) {
        data.accessUntil = null; // lifetime
      } else {
        const n = Number(d);
        if (!Number.isFinite(n) || n < 0) throw new BadRequestException("days inválido");
        if (n === 0) data.accessUntil = null;
        else data.accessUntil = new Date(Date.now() + n * 24 * 60 * 60 * 1000);
      }
    } else if (input && Object.prototype.hasOwnProperty.call(input, "accessUntil")) {
      const raw = input.accessUntil;
      if (raw === null || String(raw).trim() === "") {
        data.accessUntil = null;
      } else {
        const dt = new Date(String(raw));
        if (isNaN(dt.getTime())) throw new BadRequestException("accessUntil inválido (use ISO date)");
        data.accessUntil = dt;
      }
    }

    return this.prisma.profile.update({
      where: { id: profileId },
      data,
      select: { id: true, slug: true, name: true, isActive: true, accessUntil: true, createdAt: true, updatedAt: true },
    });
  }
}
