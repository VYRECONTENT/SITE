
"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

function brl(n: number) {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function WithdrawalRequestsPage() {
  const [me, setMe] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [history, setHistory] = useState<any[]>([]);

  async function load() {
    setErr(null);
    setOk(null);
    const m = await apiFetch("/auth/me");
    setMe((m as any).user ?? m);
    const d = await apiFetch("/withdrawal-requests/me");
    setData(d);
    const h = await apiFetch("/withdrawal-requests/me-history");
    setHistory(Array.isArray(h) ? h : []);
  }

  useEffect(() => {
    load().catch((e: any) => setErr(e.message));
  }, []);

  async function request() {
    setErr(null);
    setOk(null);
    try {
      await apiFetch("/withdrawal-requests", { method: "POST", body: JSON.stringify({ amount, note: note || null }) });
      setAmount("");
      setNote("");
      setOk("Solicitação enviada.");
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  if (!me) return <div className="container">Carregando...</div>;

  const available = Number(data?.available ?? 0);
  const reserved = Number(data?.reserved ?? 0);
  const open = (data?.openRequest && data.openRequest.status !== "PAID") ? data.openRequest : null;
  const blockedByOpenTickets = !!data?.blockedByOpenTickets;

  return (
    <PanelShell me={me} title="Solicitar saque">
      <div className="page-head">
        <div>
          <h1 className="page-title">Solicitar saque</h1>
          <p className="page-subtitle">Fluxo individual de solicitação, aprovação e histórico financeiro do operador.</p>
        </div>
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16 }}>{err}</div>}
      {ok && <div className="card" style={{ color: "var(--success)", marginBottom: 16 }}>{ok}</div>}

      <div className="metric-grid">
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Disponível</div><div className="metric-icon" /></div><div className="metric-value">{brl(available)}</div><div className="metric-hint">Base liberada para nova solicitação.</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Reservado</div><div className="metric-icon" style={{ color: "var(--warning)", background: "var(--warning-soft)" }} /></div><div className="metric-value">{brl(reserved)}</div><div className="metric-hint">Valor em análise, aprovado ou pendente de liquidação.</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Solicitação atual</div><div className="metric-icon" style={{ color: open ? "var(--success)" : "var(--muted)" }} /></div><div className="metric-value" style={{ fontSize: "1.4rem" }}>{open ? open.status : "Nenhuma"}</div><div className="metric-hint">{open ? `Valor ${brl(Number(open.approvedAmount ?? open.requestedAmount))}` : "Sem solicitação em andamento."}</div></div>
      </div>

      <div className="two-col" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Nova solicitação</div>
              <div className="page-subtitle">Cada operador mantém uma solicitação ativa por vez.</div>
            </div>
          </div>
          <div className="three-col">
            <label><span className="label">Valor</span><input className="input" placeholder="Ex: 200" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label style={{ gridColumn: "span 2" as any }}><span className="label">Observação</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contexto opcional" /></label>
          </div>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <div className="metric-hint">Você só pode ter 1 solicitação por vez. Tickets em aberto bloqueiam novas solicitações.</div>
            <button className="btn primary" disabled={!!open || blockedByOpenTickets} onClick={request}>Solicitar saque</button>
          </div>
          {!!open && <div className="metric-hint" style={{ color: "var(--danger)", marginTop: 10 }}>Você já possui uma solicitação em andamento.</div>}
          {blockedByOpenTickets && <div className="metric-hint" style={{ color: "var(--danger)", marginTop: 10 }}>Solicitação bloqueada enquanto houver tickets em aberto.</div>}
        </div>

        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Regras do fluxo</div>
              <div className="page-subtitle">Leitura rápida para evitar conflitos operacionais.</div>
            </div>
          </div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}><div className="metric-hint">• O sistema reserva automaticamente valores aprovados ou em análise.</div></div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}><div className="metric-hint">• O histórico abaixo já mostra solicitações pagas, aprovadas e negadas.</div></div>
          <div className="surface" style={{ padding: 18 }}><div className="metric-hint">• O saldo disponível não pode ser usado para nova solicitação enquanto houver bloqueios.</div></div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="page-title" style={{ fontSize: "1.15rem" }}>Histórico de saques</div>
            <div className="page-subtitle">Extrato completo das solicitações do operador.</div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Quando</th><th className="text-right">Valor</th><th>Status</th></tr>
            </thead>
            <tbody>
              {history.map((x: any) => (
                <tr key={x.id}>
                  <td>{new Date(x.createdAt).toLocaleString()}</td>
                  <td className="text-right">{brl(Number(x.approvedAmount ?? x.requestedAmount))}</td>
                  <td><span className={"pill " + String(x.status || "").toLowerCase()}>{x.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PanelShell>
  );
}
