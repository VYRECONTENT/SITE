"use client";

import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Me = {
  user: {
    id: string;
    email: string;
    roles: string[];
  };
};

type SuperadminSummary = {
  totals: {
    profiles: number;
    users: number;
    usersTotalInDb: number;
    openTickets: number;
    closedTickets: number;
    moneyApplied: number;
    netResult: number;
    grossProfit: number;
    taxReservedTotal: number;
  };
  profiles: Array<{
    id: number;
    name: string;
    slug: string;
    isActive: boolean;
    accessUntil: string | null;
    usersCount: number;
    openTickets: number;
    closedTickets: number;
    moneyApplied: number;
    netResult: number;
    grossProfit: number;
    taxReservedTotal: number;
    effectiveTaxPercent: number;
  }>;
};

function fmtMoney(n: number) {
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString();
}

export default function SuperadminHomePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [data, setData] = useState<SuperadminSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
              const m = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
      const s = await apiFetch("/superadmin/summary");
      setData(s);
    } catch (e: any) {
      setError(e?.message || "Falha ao carregar resumo do Superadmin.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const totals = data?.totals;

  const sortedProfiles = useMemo(() => {
    const rows = data?.profiles ? [...data.profiles] : [];
    rows.sort((a, b) => {
      // Ativos primeiro, depois por nome
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return rows;
  }, [data]);

  return (
    <PanelShell title="Superadmin" me={me ?? undefined}>
      <div style={{ padding: 24, display: "grid", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="h1">Superadmin</div>
            <div className="help">Painel de gestão geral (visão contábil e gestão de tenants).</div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Link className="btn" href="/superadmin/profiles">
              Tenants
            </Link>
            <Link className="btn" href="/superadmin/observe">
              Observador
            </Link>
            <Link className="btn" href="/superadmin/audit">
              Auditoria
            </Link>
            <button className="btn" onClick={load} disabled={loading}>
              Atualizar
            </button>
          </div>
        </div>

        {error && <div className="card">{error}</div>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div className="card">
            <div className="help">Tenants</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? totals.profiles : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Usuários (somando tenants)</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? totals.users : "—"}</div>
            <div className="help">(Total no banco: {totals ? totals.usersTotalInDb : "—"})</div>
          </div>
          <div className="card">
            <div className="help">Tickets abertos</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? totals.openTickets : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Tickets fechados</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? totals.closedTickets : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Dinheiro aplicado (abertos)</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? fmtMoney(totals.moneyApplied) : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Lucro (net)</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? fmtMoney(totals.netResult) : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Lucro (gross)</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? fmtMoney(totals.grossProfit) : "—"}</div>
          </div>
          <div className="card">
            <div className="help">Imposto reservado (total)</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{totals ? fmtMoney(totals.taxReservedTotal) : "—"}</div>
          </div>
        </div>

        <div className="card">
          <div className="h2">Tenants (visão geral)</div>
          <div className="help">Este painel é para números e gestão. Para “entrar” em um tenant, use a aba Observador.</div>

          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Tenant</th>
                  <th>Slug</th>
                  <th>Ativo</th>
                  <th>Acesso até</th>
                  <th>Usuários</th>
                  <th>Open</th>
                  <th>Closed</th>
                  <th>Aplicado</th>
                  <th>Lucro net</th>
                  <th>Imposto</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {sortedProfiles.map((p) => (
                  <tr key={p.id}>
                    <td>{p.id}</td>
                    <td>{p.name}</td>
                    <td>{p.slug}</td>
                    <td>{p.isActive ? "Sim" : "Não"}</td>
                    <td>{fmtDate(p.accessUntil)}</td>
                    <td>{p.usersCount}</td>
                    <td>{p.openTickets}</td>
                    <td>{p.closedTickets}</td>
                    <td>{fmtMoney(p.moneyApplied)}</td>
                    <td>{fmtMoney(p.netResult)}</td>
                    <td>{fmtMoney(p.taxReservedTotal)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Link className="btn" href={`/superadmin/observe?profileId=${p.id}`}>
                        Observar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PanelShell>
  );
}
