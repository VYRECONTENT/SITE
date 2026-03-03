"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import PanelShell from "@/components/PanelShell";
import { APP_VERSION } from "@/lib/version";

type Me = {
  user: { id: number; email: string; roles: string[] };
  profile: { id: number; name: string };
};

type AppConfig = {
  ownerContributionPercent: string;
  taxPercent: string;
  accountsJson: string;
};

type TaxByAccount = {
  account: string;
  grossProfit: number;
  taxDue: number;
  taxReserved: number;
};

type Dashboard = {
  cards?: {
    taxDueTotal?: number;
    taxReservedTotal?: number;
    taxByAccount?: TaxByAccount[];
  };
};

const DEFAULT_ACCOUNTS = ["Perfil 1", "Perfil 2", "Perfil 3"];

// Incidência anual — Exercício 2026 (ano-calendário 2025)
// Base de cálculo anual -> Alíquota -> Parcela a deduzir
const TAX_TABLE_ANNUAL_2026 = [
  { base: "Até R$ 28.467,20", aliquota: "0%", deducao: "R$ 0,00" },
  { base: "De R$ 28.467,21 até R$ 33.919,80", aliquota: "7,5%", deducao: "R$ 2.135,04" },
  { base: "De R$ 33.919,81 até R$ 45.012,60", aliquota: "15,0%", deducao: "R$ 4.679,03" },
  { base: "De R$ 45.012,61 até R$ 55.976,16", aliquota: "22,5%", deducao: "R$ 8.054,97" },
  { base: "Acima de R$ 55.976,16", aliquota: "27,5%", deducao: "R$ 10.853,78" },
];

function safeParseAccounts(accountsJson: string | null | undefined): string[] {
  try {
    const v = JSON.parse(accountsJson || "[]");
    if (!Array.isArray(v)) return [];
    return v
      .map((x) => String(x).trim())
      .filter(Boolean)
      .filter((s) => {
        const k = s.toLowerCase();
        return k !== "outros" && k !== "outro";
      });
  } catch {
    return [];
  }
}

function normalizeAccounts(input: string[]): string[] {
  const cleaned = (input ?? [])
    .map((s) => String(s ?? "").trim())
    .filter((s) => s.length > 0)
    .filter((s) => {
      const k = s.toLowerCase();
      return k !== "outros" && k !== "outro";
    })
    .slice(0, 50);

  return cleaned;
}

function brl(n: number) {
  return (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);

  const [ownerPct, setOwnerPct] = useState("0.0");
  const [accounts, setAccounts] = useState<string[]>(DEFAULT_ACCOUNTS);

  const [savingAccounts, setSavingAccounts] = useState(false);
  const [savingOwner, setSavingOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canEdit = useMemo(() => {
    const roles = (me as any)?.user?.roles ?? (me as any)?.roles ?? [];
    // SUPERADMIN tem acesso somente leitura às configurações do tenant
    if (roles.includes("SUPERADMIN")) return false;
    return roles.includes("ADMIN");
  }, [me]);

  useEffect(() => {
    (async () => {
      try {
        setError(null);

                const meRes = await apiFetch("/auth/me");
        setMe(meRes as any);

        // Config
        const cfgRes: AppConfig = await apiFetch("/config");
        setCfg(cfgRes);
        setOwnerPct(cfgRes.ownerContributionPercent ?? "0.0");

        const parsed = safeParseAccounts(cfgRes.accountsJson);
        setAccounts(parsed.length ? normalizeAccounts(parsed) : DEFAULT_ACCOUNTS);

        // Dashboard (para mostrar imposto estimado por perfil/conta)
        const dashRes: Dashboard = await apiFetch("/dashboard");
        setDashboard(dashRes);
      } catch (e: any) {
        setError(e?.message || "Falha ao carregar configurações");
      }
    })();
  }, []);

  async function saveAccounts() {
    if (!canEdit) return;

    const normalized = normalizeAccounts(accounts);

    if (normalized.length === 0) {
      setError("É obrigatório ter pelo menos 1 perfil.");
      return;
    }

    const lower = normalized.map((s) => s.toLowerCase());
    if (new Set(lower).size !== lower.length) {
      setError("Perfis não podem se repetir.");
      return;
    }

    setSavingAccounts(true);
    try {
      setError(null);
      const updated: AppConfig = await apiFetch("/config/accounts", {
        method: "POST",
        body: JSON.stringify({ accounts: normalized }),
      });
      setCfg(updated);
      setAccounts(normalizeAccounts(safeParseAccounts(updated.accountsJson)));

      // refresh dashboard
      const dashRes: Dashboard = await apiFetch("/dashboard");
      setDashboard(dashRes);
    } catch (e: any) {
      setError(e?.message || "Falha ao salvar perfis/contas");
    } finally {
      setSavingAccounts(false);
    }
  }

  async function saveOwnerContribution() {
    if (!canEdit) return;

    const n = Number(ownerPct);
    if (!Number.isFinite(n) || n < 0 || n > 1) {
      setError("Percentual do Owner inválido. Use um número entre 0 e 1.");
      return;
    }

    setSavingOwner(true);
    try {
      setError(null);
      const updated: AppConfig = await apiFetch("/config/owner-contribution", {
        method: "POST",
        body: JSON.stringify({ ownerContributionPercent: String(n) }),
      });
      setCfg(updated);
      setOwnerPct(updated.ownerContributionPercent ?? String(n));

      // refresh dashboard
      const dashRes: Dashboard = await apiFetch("/dashboard");
      setDashboard(dashRes);
    } catch (e: any) {
      setError(e?.message || "Falha ao salvar regra do Owner");
    } finally {
      setSavingOwner(false);
    }
  }

  function suggestNextAccountLabel(current: string[]) {
    const nonEmpty = (current ?? []).map((s) => String(s ?? "").trim()).filter(Boolean);
    const nextN = nonEmpty.length + 1;
    const first = nonEmpty[0] || "";
    const parts = first.split("•");
    const base = parts.length >= 2 ? parts[0].trim() : "";
    return base ? `${base} • Perfil ${nextN}` : `Perfil ${nextN}`;
  }

  function addAccount() {
    setAccounts((prev) => {
      if ((prev?.length || 0) >= 50) return prev;
      return [...prev, suggestNextAccountLabel(prev)];
    });
  }

  function removeAccount(idx: number) {
    setAccounts((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateAccount(idx: number, value: string) {
    setAccounts((prev) =>
      prev.map((acc, i) => (i === idx ? value : acc))
    );
  }


  const taxByAccount = dashboard?.cards?.taxByAccount ?? [];

  return (
    <PanelShell me={me ?? undefined} title={`Configurações · ${APP_VERSION}`}>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="card">
          <h2>Perfis (seleção nos Tickets)</h2>
          <p className="help">
            Essas opções aparecem no seletor de <b>Perfil</b> ao cadastrar Tickets.
            <br />
            Sugestão de padrão: <i>Nome da pessoa • Perfil 1</i>, <i>Nome da pessoa • Perfil 2</i>…
            <br />
            A opção <b>Outros</b> aparece sempre no seletor de Perfil (não precisa cadastrar aqui).
          </p>

          {!canEdit && (
            <p className="help">Você não tem permissão para alterar configurações deste tenant (precisa ser ADMIN/OPERATOR). SUPERADMIN tem acesso somente leitura.</p>
          )}
          <div
            className="grid"
            style={{ gap: 10, maxHeight: 260, overflow: "auto", paddingRight: 6 }}
          >
            {accounts.map((acc, idx) => (
              <div key={idx} className="row" style={{ alignItems: "end", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <label className="help" style={{ display: "block", marginBottom: 6 }}>
                    Perfil {idx + 1}
                  </label>
                  <input
                    className="input"
                    value={acc}
                    onChange={(e) => updateAccount(idx, e.target.value)}
                    disabled={!canEdit}
                    placeholder={`Perfil ${idx + 1}`}
                  />
                </div>

                {canEdit && (
                  <button
                    className="btn"
                    onClick={() => removeAccount(idx)}
                    disabled={savingAccounts || accounts.length <= 1}
                    title={accounts.length <= 1 ? "Você precisa ter pelo menos 1 perfil" : "Remover"}
                  >
                    Remover
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="row" style={{ gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn" onClick={addAccount} disabled={!canEdit || savingAccounts}>
              + Adicionar perfil
            </button>

            <button className="btn primary" onClick={saveAccounts} disabled={!canEdit || savingAccounts}>
              {savingAccounts ? "Salvando..." : "Salvar perfis"}
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Regras financeiras</h2>

          <div style={{ display: "grid", gap: 10 }}>
            <div>
              <label className="help" style={{ display: "block", marginBottom: 6 }}>
                Participação do Owner (0 a 1)
              </label>
              <input
                className="input"
                type="number"
                step="0.01"
                min={0}
                max={1}
                value={ownerPct}
                onChange={(e) => setOwnerPct(e.target.value)}
                disabled={!canEdit}
              />
              <p className="help" style={{ marginTop: 6 }}>
                Ex.: 0.20 = 20%
              </p>
            </div>

            <button className="btn primary" onClick={saveOwnerContribution} disabled={!canEdit || savingOwner}>
              {savingOwner ? "Salvando..." : "Salvar regra do Owner"}
            </button>
          </div>
        </div>

        <div className="card md:col-span-2">
          <h2>Imposto</h2>
          <p className="help">
            O imposto <b>não é configurável</b>. Abaixo mostramos:
            <br />
            • <b>Imposto devido</b>: cálculo oficial pela tabela progressiva anual.
            <br />
            • <b>Reserva sugerida</b>: provisão informativa que vai crescendo desde o início, para não “dar salto” quando ultrapassar a faixa de isenção.
          </p>

          <h3 style={{ marginTop: 10 }}>Tabela (anual) — Exercício 2026 (ano-calendário 2025)</h3>
          <table className="table" style={{ marginTop: 10 }}>
            <thead>
              <tr>
                <th>Base de cálculo</th>
                <th>Alíquota</th>
                <th>Dedução</th>
              </tr>
            </thead>
            <tbody>
              {TAX_TABLE_ANNUAL_2026.map((r) => (
                <tr key={r.base}>
                  <td>{r.base}</td>
                  <td>{r.aliquota}</td>
                  <td>{r.deducao}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {taxByAccount.length > 0 && (
            <>
              <h3 style={{ marginTop: 16 }}>Resumo (estimado) por perfil</h3>
              <table className="table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Perfil</th>
                    <th>Lucro bruto</th>
                    <th>Imposto devido</th>
                    <th>Reserva sugerida</th>
                  </tr>
                </thead>
                <tbody>
                  {taxByAccount.map((a) => (
                    <tr key={a.account}>
                      <td>{a.account}</td>
                      <td>{brl(a.grossProfit)}</td>
                      <td>{brl(a.taxDue)}</td>
                      <td>{brl(a.taxReserved)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p className="help" style={{ marginTop: 10 }}>
                Total devido: <b>{brl(dashboard?.cards?.taxDueTotal ?? 0)}</b> · Total reservado: <b>{brl(dashboard?.cards?.taxReservedTotal ?? 0)}</b>
              </p>
            </>
          )}
        </div>

        {error && (
          <div className="card md:col-span-2" style={{ borderColor: "#e11d48" }}>
            <p style={{ color: "#e11d48" }}>{error}</p>
          </div>
        )}

        <div className="card md:col-span-2">
          <h2>Info</h2>
          <p className="help">Perfil atual: {me?.profile?.name ?? "-"}</p>
          <p className="help">Usuário: {me?.user?.email ?? "-"}</p>
          <p className="help">Versão: {APP_VERSION}</p>
        </div>
      </div>
    </PanelShell>
  );
}
