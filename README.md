# FinOps V2 (Painel)

V2 adiciona:
- Layout em painel (sidebar/topbar), botões com fundo e hover
- Tickets (operações) com abertura/fechamento e cálculo de resultado
- Gestão de Operadores (admin): criar operador (login/senha), % e contribuição, permissões (ver caixa/flags)
- Caixa inicial global (admin)
- Saques/Repasse (admin) com lote e confirmação de pagamento (contribuição retida entra no caixa total)
- Flags (stub na V2; motor automático vem com Open Finance)

## Rodar (Windows)
1) Subir Postgres:
```powershell
docker compose -f infra/compose/docker-compose.dev.yml up -d
```

2) Instalar dependências:
```powershell
pnpm install
```

3) API:
```powershell
cd apps/api
copy ..\..\.env.example .env
pnpm prisma:generate
pnpm prisma:migrate
pnpm prisma:seed
pnpm dev
```

4) Web (novo terminal):
```powershell
cd apps/web
copy ..\..\.env.example .env.local
pnpm dev
```

Acessar: http://localhost:3000
Admin: AmaroMaps / AmaroMaps0562@


## Multi-tenant (Profiles) + SUPERADMIN
- O sistema é multi-tenant por **Profile** (isolamento via `profileId`).
- Usuário comum fica preso ao próprio `profileId`.
- **SUPERADMIN** pode alternar o Profile ativo pelo seletor **Tenant** (topbar). Isso envia o header `X-Profile-Id`.
- Endpoint para listar Profiles: `GET /profiles` (somente SUPERADMIN).

> Dica: no `.env`, a chave do JWT é `JWT_ACCESS_SECRET` (ou `JWT_SECRET` como compat).


## Nota (CORS em desenvolvimento)
A API permite automaticamente origens `http://localhost:*` e `http://127.0.0.1:*` em desenvolvimento, então você pode rodar o site em `3000` ou `3002` sem erro de "Failed to fetch".


## V3 (Tickets com OUTROS)
Quando a conta utilizada for OUTROS, o ticket permite:
- % da pessoa (sobre lucro)
- Meu investimento + Investimento da pessoa (soma = valor inicial)
- Checkbox: eu cubro 100% do fumo
O resultado líquido (o que conta para você/pool) é calculado automaticamente no fechamento.


## V3.3.1 - Tickets (fix)
- load() não valida formulário; apenas carrega /auth/me e /tickets
- validações ficam somente em criar ticket (e OUTROS)
