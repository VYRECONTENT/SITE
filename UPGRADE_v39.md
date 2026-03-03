# Upgrade v39 (sem perder dados)

Este upgrade corrige o cálculo de **Lucro sacável** (antigo “Lucro acumulado”) e adiciona:

- Reserva de imposto (% configurável)
- Endpoint de analytics + gráficos (lucro por dia)
- Quebras por **categoria** e por **conta utilizada**
- Ajustes de consistência (pagamentos e saldos passam a usar **NET**, evitando distorções com contribuição)

## 1) Backup

Faça backup do Postgres antes de qualquer alteração.

## 2) Migração mínima (SQL)

Se você não estiver usando migrations do Prisma em produção, aplique a alteração abaixo diretamente no banco:

```sql
ALTER TABLE "AppConfig"
  ADD COLUMN IF NOT EXISTS "taxPercent" DECIMAL(65,30) NOT NULL DEFAULT 0;
```

> `taxPercent` é 0-1 (ex.: 0.15 = 15%).

## 3) Deploy

1. Suba o código da v39.
2. Rode `pnpm install` (na pasta raiz do monorepo).
3. API:
   - `pnpm --filter @finops/api prisma:generate`
   - reinicie o serviço.
4. Web:
   - build/restart do Next.js.

## 4) Pós-upgrade

No painel **Configurações**, defina:

- **% contribuição do owner** (reinvestimento)
- **% imposto (reserva)**

O dashboard passa a mostrar:

- Lucro sacável (já descontando reinvestimento e imposto)
- Gráfico por dia e tabelas por categoria/conta
