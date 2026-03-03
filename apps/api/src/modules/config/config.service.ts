import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class ConfigService {
  constructor(private prisma: PrismaService) {}

  private makeDefaultAccounts(profileName?: string): string[] {
    const base = String(profileName ?? "").trim();
    if (!base) return ["Perfil 1", "Perfil 2", "Perfil 3"];
    return [1, 2, 3].map((i) => `${base} • Perfil ${i}`);
  }

  private parseAccounts(accountsJson: string | null | undefined, defaults: string[]): string[] {
    try {
      const raw = JSON.parse(accountsJson || "[]");
      if (!Array.isArray(raw)) return defaults;

      const cleaned = raw
        .map((x) => String(x).trim())
        .filter((s) => s.length > 0)
        .filter((s) => {
          const k = s.toLowerCase();
          return k !== "outros" && k !== "outro";
        })
        .slice(0, 50); // limite de segurança

      return cleaned.length > 0 ? cleaned : defaults;
    } catch {
      return defaults;
    }
  }

  private ensureUniqueAccounts(accounts: string[]) {
    const normalized = accounts.map((a) => a.trim().toLowerCase());
    const uniq = new Set(normalized);
    if (uniq.size !== normalized.length) {
      throw new BadRequestException("Perfis não podem se repetir.");
    }
  }

  private toResponse(row: any, defaults: string[]) {
    return {
      ...row,
      accounts: this.parseAccounts(row?.accountsJson, defaults),
    };
  }


  private uniq(arr: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of arr) {
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  private normalizeAccounts(list: string[]): string[] {
    return this.uniq(
      (list || [])
        .map((x) => String(x).trim())
        .filter((s) => s.length > 0)
        .filter((s) => {
          const k = s.toLowerCase();
          return k !== "outros" && k !== "outro";
        })
        .slice(0, 50),
    );
  }

  private makeDefaultAccountsForUser(email?: string): string[] {
  const base = String(email || "").split("@")[0]?.trim();
  if (!base) return ["Perfil 1", "Perfil 2", "Perfil 3"];
  return [1, 2, 3].map((i) => `${base} • Perfil ${i}`);
}

private arraysEqualCI(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x, i) => x.trim().toLowerCase() === String(b[i] ?? "").trim().toLowerCase());
}

private isAutoDefaultAccounts(accounts: string[], email?: string): boolean {
  const std = ["Perfil 1", "Perfil 2", "Perfil 3"];
  const legacy = this.makeDefaultAccountsForUser(email);
  return this.arraysEqualCI(accounts, std) || this.arraysEqualCI(accounts, legacy);
}

private async getOperatorAccounts(profileId: number, userId: string, email?: string): Promise<string[]> {
  const op = await this.prisma.operatorProfile.findFirst({ where: { profileId, userId } });
  if (!op || !op.accountsJson || op.accountsJson === "[]") return [];

  const parsed = this.parseAccounts(op.accountsJson, []);
  if (parsed.length === 0) return [];

  if (this.isAutoDefaultAccounts(parsed, email)) {
    // limpa perfis gerados automaticamente por versões antigas
    await this.prisma.operatorProfile.update({
      where: { id: op.id },
      data: { accountsJson: JSON.stringify([]) },
    });
    return [];
  }

  return parsed;
}

private async getAllOperatorsAccounts(profileId: number): Promise<string[]> {
  const ops = await this.prisma.operatorProfile.findMany({
    where: { profileId },
    select: { accountsJson: true, user: { select: { email: true } } },
  });

  const all: string[] = [];
  for (const o of ops) {
    try {
      const raw = JSON.parse(o.accountsJson || "[]");
      if (!Array.isArray(raw)) continue;
      const parsed = raw.map((x) => String(x).trim()).filter(Boolean);
      if (parsed.length === 0) continue;
      if (this.isAutoDefaultAccounts(parsed, o.user?.email)) continue;
      all.push(...parsed);
    } catch {}
  }
  return this.normalizeAccounts(all);
}

async getForUser(profileId: number, actor: { id: string; email?: string; roles?: string[]; operatorProfile?: any }) {
    const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
    const defaults = this.makeDefaultAccounts(profile?.name);

    const row = await this.prisma.appConfig.findUnique({ where: { profileId } });
    const cfg = row ? row : await this.prisma.appConfig.create({
      data: {
        id: profileId,
        profileId,
        ownerContributionPercent: "0.0",
        taxPercent: "0.0",
        accountsJson: JSON.stringify(defaults),
      },
    });

    const tenantAccounts = this.parseAccounts(cfg.accountsJson, defaults);
    const roles = actor?.roles ?? [];
    const isAdmin = roles.includes("ADMIN") || roles.includes("SUPERADMIN");
    const isOperator = roles.includes("OPERATOR");
    const isGlobal = !!actor?.operatorProfile?.isGlobal;

    let visibleAccounts = tenantAccounts;

    if (isOperator && !isAdmin) {
      if (isGlobal) {
        const opsAccounts = await this.getAllOperatorsAccounts(profileId);
        visibleAccounts = this.normalizeAccounts([...tenantAccounts, ...opsAccounts]);
      } else {
        visibleAccounts = await this.getOperatorAccounts(profileId, actor.id, actor.email);
      }
    } else {
      // ADMIN/SUPERADMIN: vê todos (tenant + operadores) para seleção nos tickets
      const opsAccounts = await this.getAllOperatorsAccounts(profileId);
      visibleAccounts = this.normalizeAccounts([...tenantAccounts, ...opsAccounts]);
    }

    const base = this.toResponse(cfg, defaults) as any;
    base.accounts = visibleAccounts;
    base.tenantAccounts = tenantAccounts;
    return base;
  }

  async get(profileId: number) {
    // Mantido por compatibilidade interna. Para UI use getForUser.

    const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
    const defaults = this.makeDefaultAccounts(profile?.name);

    const row = await this.prisma.appConfig.findUnique({ where: { profileId } });
    if (row) return this.toResponse(row, defaults);

    // cria config padrão para o profile
    const created = await this.prisma.appConfig.create({
      data: {
        id: profileId,
        profileId,
        ownerContributionPercent: "0.0",
        // Imposto é SEMPRE calculado automaticamente pela tabela progressiva.
        // Mantemos taxPercent=0 para sinalizar esse comportamento no backend.
        taxPercent: "0.0",

        // Perfis/Contas usados nos Tickets (obrigatório existir pelo menos 1).
        accountsJson: JSON.stringify(defaults),
      },
    });

    return this.toResponse(created, defaults);
  }

  async setOwnerContributionPercent(profileId: number, pctStr: string) {
    const n = Number(pctStr);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new BadRequestException("Percentual inválido (use 0-1)");
    await this.get(profileId);
    const updated = await this.prisma.appConfig.update({
      where: { profileId },
      data: { ownerContributionPercent: pctStr },
    });

    // defaults precisam respeitar nome do profile
    const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
    const defaults = this.makeDefaultAccounts(profile?.name);

    return this.toResponse(updated, defaults);
  }

  async setTaxPercent(profileId: number, pctStr: string) {
    const n = Number(pctStr);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new BadRequestException("Percentual inválido (use 0-1)");

    // O app NÃO permite configurar imposto manualmente.
    // Mantemos essa rota por compatibilidade, mas bloqueamos qualquer valor != 0.
    if (n !== 0) throw new BadRequestException("Imposto é automático (tabela progressiva). TaxPercent deve ser 0.");

    await this.get(profileId);
    const updated = await this.prisma.appConfig.update({
      where: { profileId },
      data: { taxPercent: "0.0" },
    });

    const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
    const defaults = this.makeDefaultAccounts(profile?.name);

    return this.toResponse(updated, defaults);
  }


  async setAccountsForUser(profileId: number, actor: { id: string; roles?: string[]; operatorProfile?: any }, accounts: string[]) {
    const roles = actor?.roles ?? [];
    const isAdmin = roles.includes("ADMIN");
    const isSuperadmin = roles.includes("SUPERADMIN");
    const isOperator = roles.includes("OPERATOR");
    const isGlobal = !!actor?.operatorProfile?.isGlobal;

    if (isSuperadmin) {
      throw new BadRequestException("SUPERADMIN tem acesso somente leitura às configurações do tenant.");
    }

    if (!Array.isArray(accounts)) throw new BadRequestException("accounts deve ser um array");
    const cleaned = this.normalizeAccounts(accounts);
    if (cleaned.length === 0) throw new BadRequestException("É obrigatório ter pelo menos 1 perfil.");
    this.ensureUniqueAccounts(cleaned);

    if (isAdmin) {
      await this.get(profileId);
      const updated = await this.prisma.appConfig.update({
        where: { profileId },
        data: { accountsJson: JSON.stringify(cleaned) },
      });

      const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
      const defaults = this.makeDefaultAccounts(profile?.name);

      const base = this.toResponse(updated, defaults) as any;
      base.accounts = cleaned;
      base.tenantAccounts = cleaned;
      return base;
    }

    if (isOperator) {
      if (isGlobal) {
        throw new BadRequestException("Operador do pool global não edita perfis individuais.");
      }
      const op = await this.prisma.operatorProfile.findFirst({ where: { profileId, userId: actor.id } });
      if (!op) throw new BadRequestException("Operador não encontrado.");
      await this.prisma.operatorProfile.update({ where: { id: op.id }, data: { accountsJson: JSON.stringify(cleaned) } });
      // retorna config visível do usuário
      return this.getForUser(profileId, actor);
    }

    throw new BadRequestException("Sem permissão.");
  }

  async setAccounts(profileId: number, accounts: string[]) {
    if (!Array.isArray(accounts)) throw new BadRequestException("accounts deve ser um array");

    const cleaned = accounts
      .map((x) => String(x).trim())
      .filter((s) => s.length > 0)
      .filter((s) => {
        const k = s.toLowerCase();
        return k !== "outros" && k !== "outro";
      })
      .slice(0, 50);

    if (cleaned.length === 0) {
      throw new BadRequestException("É obrigatório ter pelo menos 1 perfil.");
    }

    this.ensureUniqueAccounts(cleaned);

    await this.get(profileId);
    const updated = await this.prisma.appConfig.update({
      where: { profileId },
      data: { accountsJson: JSON.stringify(cleaned) },
    });

    const profile = await this.prisma.profile.findUnique({ where: { id: profileId }, select: { name: true } });
    const defaults = this.makeDefaultAccounts(profile?.name);

    return this.toResponse(updated, defaults);
  }
}
