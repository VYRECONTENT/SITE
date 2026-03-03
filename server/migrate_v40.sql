-- v40 migration (idempotent)

-- Required for gen_random_uuid() and crypt() below
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- AppConfig columns
ALTER TABLE "AppConfig" ADD COLUMN IF NOT EXISTS "taxPercent" numeric(10,4) NOT NULL DEFAULT 0;
ALTER TABLE "AppConfig" ADD COLUMN IF NOT EXISTS "accountsJson" text NOT NULL DEFAULT '["Amaro","Erika","Luiz","Outros"]';

-- Ticket: conta customizável
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "usedAccountLabel" text;
UPDATE "Ticket" SET "usedAccountLabel" = "usedAccount"::text
WHERE "usedAccountLabel" IS NULL;

-- Default admin user (AmaroMaps)
INSERT INTO "User" ("id", "email", "passwordHash", "createdAt", "updatedAt")
SELECT gen_random_uuid(), 'AmaroMaps', crypt('AmaroMaps0562@', gen_salt('bf', 10)), NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = 'AmaroMaps');

-- Ensure ADMIN role exists
INSERT INTO "Role" ("id", "name")
SELECT gen_random_uuid(), 'ADMIN'
WHERE NOT EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'ADMIN');

-- Attach ADMIN role to AmaroMaps
INSERT INTO "UserRole" ("userId", "roleId")
SELECT u."id", r."id"
FROM "User" u
JOIN "Role" r ON r."name" = 'ADMIN'
WHERE u."email" = 'AmaroMaps'
  AND NOT EXISTS (
    SELECT 1 FROM "UserRole" ur WHERE ur."userId" = u."id" AND ur."roleId" = r."id"
  );
