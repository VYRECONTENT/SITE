-- v42 migration (idempotent)
-- Adds multi-profile (tenant) support + ensures older columns exist (v40/v41)

-- Required for gen_random_uuid() and crypt() below
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Ensure Ticket.usedAccountLabel exists (from v40)
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "usedAccountLabel" text;
UPDATE "Ticket" SET "usedAccountLabel" = "usedAccount"::text
WHERE "usedAccountLabel" IS NULL;

-- 2) Ensure AppConfig extra columns exist (from v40)
ALTER TABLE "AppConfig" ADD COLUMN IF NOT EXISTS "taxPercent" numeric(10,4) NOT NULL DEFAULT 0;
ALTER TABLE "AppConfig" ADD COLUMN IF NOT EXISTS "accountsJson" text NOT NULL DEFAULT '["Amaro","Erika","Luiz","Outros"]';

-- 3) Create Profile table
CREATE TABLE IF NOT EXISTS "Profile" (
  "id" serial PRIMARY KEY,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true,
  "accessUntil" timestamp,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);

-- v42.1: garantir colunas de acesso (idempotente)
ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true;
ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS "accessUntil" timestamp;

-- Default profile = id 1
INSERT INTO "Profile" ("id", "slug", "name", "createdAt", "updatedAt")
SELECT 1, 'amaro-maps', 'AmaroMaps', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "Profile" WHERE "id" = 1);

-- Bump sequence to max(id)
SELECT setval(pg_get_serial_sequence('"Profile"','id'), GREATEST((SELECT COALESCE(MAX("id"),1) FROM "Profile"), 1));

-- 4) Add profileId columns (default 1)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "OperatorProfile" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "InitialCash" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "WithdrawalBatch" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "WithdrawalRequest" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;
ALTER TABLE "AppConfig" ADD COLUMN IF NOT EXISTS "profileId" integer NOT NULL DEFAULT 1;

-- Backfill any NULLs just in case
UPDATE "User" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "OperatorProfile" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "InitialCash" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "Ticket" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "WithdrawalBatch" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "WithdrawalRequest" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "AuditLog" SET "profileId" = 1 WHERE "profileId" IS NULL;
UPDATE "AppConfig" SET "profileId" = 1 WHERE "profileId" IS NULL;

-- 5) Indexes / constraints (best-effort)
CREATE INDEX IF NOT EXISTS "User_profileId_idx" ON "User" ("profileId");
CREATE INDEX IF NOT EXISTS "OperatorProfile_profileId_idx" ON "OperatorProfile" ("profileId");
CREATE INDEX IF NOT EXISTS "InitialCash_profileId_idx" ON "InitialCash" ("profileId");
CREATE INDEX IF NOT EXISTS "Ticket_profileId_idx" ON "Ticket" ("profileId");
CREATE INDEX IF NOT EXISTS "WithdrawalBatch_profileId_idx" ON "WithdrawalBatch" ("profileId");
CREATE INDEX IF NOT EXISTS "WithdrawalRequest_profileId_idx" ON "WithdrawalRequest" ("profileId");
CREATE INDEX IF NOT EXISTS "AuditLog_profileId_idx" ON "AuditLog" ("profileId");

-- AppConfig: one config per profile
CREATE UNIQUE INDEX IF NOT EXISTS "AppConfig_profileId_key" ON "AppConfig" ("profileId");

-- 6) Ensure SUPERADMIN role exists and assign to default admin user
INSERT INTO "Role" ("id", "name")
SELECT gen_random_uuid(), 'SUPERADMIN'
WHERE NOT EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'SUPERADMIN');

-- Ensure ADMIN role exists (in case older DB)
INSERT INTO "Role" ("id", "name")
SELECT gen_random_uuid(), 'ADMIN'
WHERE NOT EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'ADMIN');

-- Default admin user (AmaroMaps) - only if missing
INSERT INTO "User" ("id", "name", "email", "passwordHash", "createdAt", "updatedAt", "profileId")
SELECT gen_random_uuid(), 'AmaroMaps', 'AmaroMaps', crypt('AmaroMaps0562@', gen_salt('bf', 10)), NOW(), NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'AmaroMaps');

-- Attach ADMIN and SUPERADMIN roles to AmaroMaps
INSERT INTO "UserRole" ("id", "userId", "roleId")
SELECT gen_random_uuid(), u."id", r."id"
FROM "User" u
JOIN "Role" r ON r."name" = 'ADMIN'
WHERE u."email" = 'AmaroMaps'
  AND NOT EXISTS (
    SELECT 1 FROM "UserRole" ur WHERE ur."userId" = u."id" AND ur."roleId" = r."id"
  );

INSERT INTO "UserRole" ("id", "userId", "roleId")
SELECT gen_random_uuid(), u."id", r."id"
FROM "User" u
JOIN "Role" r ON r."name" = 'SUPERADMIN'
WHERE u."email" = 'AmaroMaps'
  AND NOT EXISTS (
    SELECT 1 FROM "UserRole" ur WHERE ur."userId" = u."id" AND ur."roleId" = r."id"
  );

-- 7) Ensure InitialCash exists for profile 1
INSERT INTO "InitialCash" ("id", "amount", "setById", "setAt", "profileId")
SELECT gen_random_uuid(), 0, u."id", NOW(), 1
FROM "User" u
WHERE u."email" = 'AmaroMaps'
  AND NOT EXISTS (SELECT 1 FROM "InitialCash" WHERE "profileId" = 1);

-- 8) Ensure AppConfig exists for profile 1
INSERT INTO "AppConfig" ("id", "profileId", "ownerContributionPercent", "taxPercent", "accountsJson", "updatedAt")
SELECT 1, 1, 0, 0, '["Amaro","Luiz","Erika","Outros"]', NOW()
WHERE NOT EXISTS (SELECT 1 FROM "AppConfig" WHERE "profileId" = 1);
