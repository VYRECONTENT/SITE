import { PrismaClient, RoleName } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function upsertRole(name: RoleName) {
  await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
}

async function ensureUserRole(userId: string, role: RoleName) {
  const r = await prisma.role.findUnique({ where: { name: role } });
  if (!r) return;
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId, roleId: r.id } },
    update: {},
    create: { userId, roleId: r.id },
  });
}

async function removeUserRole(userId: string, role: RoleName) {
  const r = await prisma.role.findUnique({ where: { name: role } });
  if (!r) return;
  await prisma.userRole.deleteMany({ where: { userId, roleId: r.id } });
}

async function main() {
  // Roles
  await upsertRole(RoleName.SUPERADMIN);
  await upsertRole(RoleName.ADMIN);
  await upsertRole(RoleName.OPERATOR);
  await upsertRole(RoleName.AUDITOR);
  await upsertRole(RoleName.VALIDATOR);

  // Default profile (tenant)
  const profileSlug = process.env.SEED_PROFILE_SLUG ?? "amaro-maps";
  const profileName = process.env.SEED_PROFILE_NAME ?? "AmaroMaps";

  const profile = await prisma.profile.upsert({
    where: { slug: profileSlug },
    update: { name: profileName },
    create: { slug: profileSlug, name: profileName },
  });

  // Default admin
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "AmaroMaps";
  const adminPass = process.env.SEED_ADMIN_PASSWORD ?? "AmaroMaps0562@";
  const hash = await bcrypt.hash(adminPass, 12);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { profileId: profile.id },
    create: {
      name: "AmaroMaps",
      email: adminEmail,
      passwordHash: hash,
      isActive: true,
      profileId: profile.id,
    },
  });

  await ensureUserRole(admin.id, RoleName.ADMIN);

  // SUPERADMIN separado (recomendado) — se SEED_SUPERADMIN_EMAIL existir
  const superEmailRaw = String(process.env.SEED_SUPERADMIN_EMAIL ?? "").trim();
  const superPass = process.env.SEED_SUPERADMIN_PASSWORD ?? "change-me-superadmin";

  if (superEmailRaw) {
    const superHash = await bcrypt.hash(superPass, 12);
    const superAdmin = await prisma.user.upsert({
      where: { email: superEmailRaw },
      update: { profileId: profile.id },
      create: {
        name: "SuperAdmin",
        email: superEmailRaw,
        passwordHash: superHash,
        isActive: true,
        profileId: profile.id,
      },
    });

    await ensureUserRole(superAdmin.id, RoleName.SUPERADMIN);

    // Garante que o admin "morador" não vira SUPERADMIN por acidente.
    await removeUserRole(admin.id, RoleName.SUPERADMIN);

    console.log("Seed SUPERADMIN separado:", { superAdminEmail: superEmailRaw, superAdminPass: superPass });
  } else {
    // Compatibilidade: se não configurou SUPERADMIN separado, mantém o admin como SUPERADMIN.
    await ensureUserRole(admin.id, RoleName.SUPERADMIN);
  }

  // Initial cash per profile
  const existing = await prisma.initialCash.findFirst({
    where: { profileId: profile.id },
    orderBy: { setAt: "desc" },
  });
  if (!existing) {
    await prisma.initialCash.create({ data: { amount: "0.00", setById: admin.id, profileId: profile.id } });
  }

  // App config per profile
  const cfg = await prisma.appConfig.findFirst({ where: { profileId: profile.id } });
  if (!cfg) {
    await prisma.appConfig.create({
      data: {
        id: profile.id,
        profileId: profile.id,
        ownerContributionPercent: "0.0",
        taxPercent: "0.0",
        accountsJson: JSON.stringify(["Perfil 1", "Perfil 2", "Perfil 3"]),
      },
    });
  }

  console.log("Seed concluído:", { profile: { id: profile.id, slug: profile.slug }, adminEmail, adminPass });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
