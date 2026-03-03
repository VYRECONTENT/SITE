-- Bet Operation Manager - migrate_v41.sql
--
-- v41: atualização de regra de imposto (IRPF anual por padrão) e ajustes de cálculo.
-- Esta migração mantém também a criação de roles e do usuário ADMIN "AmaroMaps" (idempotente).

BEGIN;

-- Garante roles padrões
INSERT INTO "Role" (id, name) VALUES
  (gen_random_uuid(), 'ADMIN')
ON CONFLICT (name) DO NOTHING;

INSERT INTO "Role" (id, name) VALUES
  (gen_random_uuid(), 'OPERATOR')
ON CONFLICT (name) DO NOTHING;

INSERT INTO "Role" (id, name) VALUES
  (gen_random_uuid(), 'VALIDATOR')
ON CONFLICT (name) DO NOTHING;

INSERT INTO "Role" (id, name) VALUES
  (gen_random_uuid(), 'AUDITOR')
ON CONFLICT (name) DO NOTHING;

-- Cria usuário AmaroMaps e atribui roles (ADMIN, VALIDATOR, AUDITOR)
DO $$
DECLARE
  admin_user_id uuid;
  admin_role_id uuid;
  validator_role_id uuid;
  auditor_role_id uuid;
BEGIN
  SELECT id INTO admin_user_id FROM "User" WHERE email = 'amaro@amaro.com';

  IF admin_user_id IS NULL THEN
    INSERT INTO "User" (id, name, email, "passwordHash")
    VALUES (
      gen_random_uuid(),
      'AmaroMaps',
      'amaro@amaro.com',
      -- senha: AmaroMaps@2025 (bcrypt)
      '$2a$10$hFl6G6lwkpuGvHaqhTPBtO6B/pb0t1t9pH.35G5y.0P/1/w.2tYIi'
    )
    RETURNING id INTO admin_user_id;
  END IF;

  SELECT id INTO admin_role_id FROM "Role" WHERE name = 'ADMIN';
  SELECT id INTO validator_role_id FROM "Role" WHERE name = 'VALIDATOR';
  SELECT id INTO auditor_role_id FROM "Role" WHERE name = 'AUDITOR';

  IF admin_role_id IS NOT NULL THEN
    INSERT INTO "UserRole" ("userId", "roleId")
    VALUES (admin_user_id, admin_role_id)
    ON CONFLICT DO NOTHING;
  END IF;

  IF validator_role_id IS NOT NULL THEN
    INSERT INTO "UserRole" ("userId", "roleId")
    VALUES (admin_user_id, validator_role_id)
    ON CONFLICT DO NOTHING;
  END IF;

  IF auditor_role_id IS NOT NULL THEN
    INSERT INTO "UserRole" ("userId", "roleId")
    VALUES (admin_user_id, auditor_role_id)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

COMMIT;
