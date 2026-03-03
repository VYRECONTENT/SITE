
"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import ProfitLineChart from "@/components/ProfitLineChart";

function brl(n: number | null) {
  if (n === null) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function Metric({ title, value, hint, accent = "accent", className = "" }: { title: string; value: string; hint?: string; accent?: "accent" | "success" | "danger" | "warning"; className?: string }) {
  const map: Record<string, { bg: string; border: string; color: string }> = {
    accent: { bg: "color-mix(in srgb, var(--accent) 10%, transparent)", border: "color-mix(in srgb, var(--accent) 18%, transparent)", color: "var(--accent)" },
    success: { bg: "var(--success-soft)", border: "color-mix(in srgb, var(--success) 18%, transparent)", color: "var(--success)" },
    danger: { bg: "var(--danger-soft)", border: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)" },
    warning: { bg: "var(--warning-soft)", border: "color-mix(in srgb, var(--warning) 18%, transparent)", color: "var(--warning)" },
  };
  const tone = map[accent];
  return (
    <div className={"card metric-card " + className}>
      <div className="metric-top">
        <div className="metric-label">{title}</div>
        <div className="metric-icon" style={{ background: tone.bg, borderColor: tone.border, color: tone.color }} />
      </div>
      <div className={"metric-value " + (value.startsWith("-") ? "money-neg" : "")}>{value}</div>
      {hint ? <div className="metric-hint">{hint}</div> : null}
    </div>
  );
}

export default function DashboardPage() {
  const [me, setMe] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const todayISO = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d.toISOString().slice(0, 10);
  });
  const [end, setEnd] = useState<string>(() => todayISO);

  async function load() {
    setErr(null);
    try {
      const m = await apiFetch("/auth/me");
      setMe((m as any).user ?? m);
      const s = await apiFetch("/dashboard/summary");
      setSummary(s);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function loadAnalytics(nextStart = start, nextEnd = end) {
    setErr(null);
    try {
      const a = await apiFetch(`/dashboard/analytics?start=${encodeURIComponent(nextStart)}&end=${encodeURIComponent(nextEnd)}`);
      setAnalytics(a);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
    loadAnalytics();
    const t = setInterval(() => load(), 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!me) return;
    loadAnalytics(start, end);
  }, [start, end]);

  if (!me) return <div className="container">Carregando...</div>;

  const cards = summary?.cards ?? {};
  const periodProfit = analytics?.totals?.profitNet ?? 0;
  const daily = analytics?.daily ?? [];

  return (
    <PanelShell me={me} title="Dashboard">
      <div className="page-head">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Visão executiva com alta densidade financeira e filtros por período.</p>
        </div>
        <div className="page-actions">
          <div className="toolbar-group">
            <label>
              <span className="label">Início</span>
              <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              <span className="label">Fim</span>
              <input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          <div className="toolbar-group">
            <button className="btn" onClick={() => setStart(() => {
              const d = new Date();
              d.setDate(d.getDate() - 6);
              return d.toISOString().slice(0, 10);
            })}>7d</button>
            <button className="btn" onClick={() => setStart(() => {
              const d = new Date();
              d.setDate(d.getDate() - 29);
              return d.toISOString().slice(0, 10);
            })}>30d</button>
          </div>
        </div>
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16 }}>{err}</div>}

      <div className="metric-grid">
        <Metric title="Caixa total" value={brl(cards.cashTotal ?? null)} hint={summary?.canSeeCash ? "Saldo consolidado visível para o tenant atual." : "Oculto por permissão."} accent="accent" />
        <Metric title="Lucro sacável" value={brl(cards.profitAccumulated ?? 0)} hint="Lucro bruto menos imposto, retenções, saques e dinheiro aplicado." accent={(Number(cards.profitAccumulated ?? 0) < 0 ? "danger" : "success") as any} />
        <Metric title="Reserva de imposto" value={brl(cards.taxReservedTotal ?? 0)} hint={`Taxa atual: ${(Number(cards.taxPercent ?? 0) * 100).toFixed(2)}%`} accent="warning" />
        <Metric title="Dinheiro aplicado" value={brl(cards.moneyApplied ?? 0)} hint="Soma do valor inicial dos tickets abertos." accent="accent" />
        <Metric title="Contribuições retidas" value={brl(cards.retainedContributions ?? 0)} hint="Parte retida dos operadores que retorna ao caixa." accent="accent" />
        <Metric title="Reinvestimento owner" value={brl(cards.ownerRetained ?? 0)} hint={`Taxa: ${(Number(cards.ownerContributionPercent ?? 0) * 100).toFixed(2)}%`} accent="accent" />
      </div>

      <div className="split-grid" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="page-head" style={{ marginBottom: 14 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.18rem" }}>Evolução financeira</div>
              <div className="page-subtitle">Lucro líquido diário no período selecionado.</div>
            </div>
            <div className="pill approved">Total {brl(periodProfit)}</div>
          </div>
          <div style={{ color: "var(--muted)", fontSize: 12, marginBottom: 12 }}>
            Imposto reservado: {brl(analytics?.totals?.taxReserved ?? 0)}
          </div>
          <ProfitLineChart labels={daily.map((x: any) => x.date)} values={daily.map((x: any) => Number(x.profitNet ?? 0))} />
        </div>

        <div className="card">
          <div className="page-head" style={{ marginBottom: 10 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.18rem" }}>Resumo operacional</div>
              <div className="page-subtitle">Leitura rápida de composição e performance.</div>
            </div>
          </div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}>
            <div className="metric-label">Resultado do período</div>
            <div className={"metric-value " + (Number(periodProfit) < 0 ? "money-neg" : "money-pos")} style={{ fontSize: "1.8rem", marginTop: 8 }}>
              {brl(Number(periodProfit))}
            </div>
            <div className="metric-hint">Base usada no gráfico diário e nos totais por categoria/conta.</div>
          </div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}>
            <div className="metric-label">Regras contábeis</div>
            <div className="metric-hint" style={{ marginTop: 8 }}>
              O lucro sacável é calculado em cima do bruto já descontando imposto, contribuições, reinvestimento do owner, saques e dinheiro aplicado.
            </div>
          </div>
          <div className="surface" style={{ padding: 18 }}>
            <div className="metric-label">Leitura de risco</div>
            <div className="metric-hint" style={{ marginTop: 8 }}>
              Use o filtro por período para reconciliar o comportamento do caixa, do lucro sacável e das saídas confirmadas.
            </div>
          </div>
        </div>
      </div>

      <div className="two-col" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.14rem" }}>Lucro por categoria</div>
              <div className="page-subtitle">Quebra líquida das categorias operadas.</div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Categoria</th><th className="text-right">Lucro</th></tr>
              </thead>
              <tbody>
                {(analytics?.byCategory ?? []).map((c: any) => (
                  <tr key={c.category}>
                    <td>{String(c.category)}</td>
                    <td className={"text-right " + (Number(c.profitNet) < 0 ? "money-neg" : "money-pos")}>{brl(Number(c.profitNet))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.14rem" }}>Lucro por conta + imposto</div>
              <div className="page-subtitle">Imposto só incide quando a conta fecha positiva.</div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Conta</th><th className="text-right">Bruto</th><th className="text-right">Imposto</th></tr>
              </thead>
              <tbody>
                {(analytics?.byAccount ?? []).map((a: any) => (
                  <tr key={a.account ?? a.usedAccount}>
                    <td>{String(a.account ?? a.usedAccount)}</td>
                    <td className={"text-right " + (Number(a.grossProfit) < 0 ? "money-neg" : "money-pos")}>{brl(Number(a.grossProfit))}</td>
                    <td className="text-right">{brl(Number(a.taxReserved ?? 0))}</td>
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
