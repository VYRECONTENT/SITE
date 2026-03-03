
"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

function brl(n: number) {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function clsMoney(n: number) { return n < 0 ? "money-neg" : "money-pos"; }

export default function WithdrawalsPage() {
  const [me, setMe] = useState<any>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [requestHistory, setRequestHistory] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [totalAmountStr, setTotalAmountStr] = useState("");
  const [note, setNote] = useState("");

  async function load() {
    const m = await apiFetch("/auth/me");
    setMe((m as any).user ?? m);
    const list = await apiFetch("/withdrawals/batches");
    setBatches(list);
    const reqsAll = await apiFetch("/withdrawal-requests");
    setRequestHistory((Array.isArray(reqsAll) ? reqsAll : []).filter((x: any) => ["APPROVED", "PAID", "DENIED"].includes(x.status)));
    const s = await apiFetch("/dashboard/summary");
    setSummary(s);
  }

  useEffect(() => {
    load().catch((e: any) => setErr(e.message));
  }, []);

  async function createBatch() {
    setErr(null);
    try {
      const available = Number(summary?.cards?.profitAccumulated ?? 0);
      if (Number(totalAmountStr) > available) throw new Error("Valor maior do que o lucro disponível.");
      await apiFetch("/withdrawals/batches", { method: "POST", body: JSON.stringify({ totalAmount: totalAmountStr, note: note || null }) });
      setTotalAmountStr("");
      setNote("");
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  async function confirmPayment(batchId: string, operatorUserId: string) {
    setErr(null);
    try {
      await apiFetch("/withdrawals/confirm", { method: "POST", body: JSON.stringify({ batchId, operatorUserId }) });
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  async function cancelBatch(batchId: string) {
    setErr(null);
    try {
      if (!window.confirm("Cancelar este lote? Isso remove os repasses pendentes e devolve o valor ao disponível.")) return;
      await apiFetch("/withdrawals/cancel", { method: "POST", body: JSON.stringify({ batchId }) });
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  if (!me) return <div className="container">Carregando...</div>;

  const openBatches = batches.filter((b) => b.status === "OPEN" || b.status === "PARTIAL");

  return (
    <PanelShell me={me} title="Saques">
      <div className="page-head">
        <div>
          <h1 className="page-title">Saques e repasses</h1>
          <p className="page-subtitle">Criação de lotes, confirmação de pagamentos e histórico completo das solicitações.</p>
        </div>
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16 }}>{err}</div>}

      <div className="metric-grid">
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Lucro sacável</div><div className="metric-icon" /></div><div className={"metric-value " + clsMoney(Number(summary?.cards?.profitAccumulated ?? 0))}>{brl(Number(summary?.cards?.profitAccumulated ?? 0))}</div><div className="metric-hint">Contribuições: {brl(Number(summary?.cards?.retainedContributions ?? 0))} · Owner: {brl(Number(summary?.cards?.ownerRetained ?? 0))}</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Lotes em aberto</div><div className="metric-icon" style={{ color: "var(--warning)", background: "var(--warning-soft)" }} /></div><div className="metric-value">{openBatches.length}</div><div className="metric-hint">Batches que ainda possuem repasses pendentes.</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Histórico de solicitações</div><div className="metric-icon" style={{ color: "var(--success)", background: "var(--success-soft)" }} /></div><div className="metric-value">{requestHistory.length}</div><div className="metric-hint">APPROVED, PAID e DENIED visíveis para auditoria.</div></div>
      </div>

      <div className="two-col" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Criar lote de saque</div>
              <div className="page-subtitle">Distribuição consolidada para operadores com saldo positivo.</div>
            </div>
          </div>
          <div className="three-col">
            <label><span className="label">Valor total sacado</span><input className="input" value={totalAmountStr} onChange={(e) => setTotalAmountStr(e.target.value)} /></label>
            <label style={{ gridColumn: "span 2" as any }}><span className="label">Observação</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contexto opcional" /></label>
          </div>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <div className="metric-hint">O lote cria automaticamente repasses para operadores com saldo positivo. Contribuição aplica apenas para contribuintes.</div>
            <button className="btn primary" onClick={createBatch}>Criar lote</button>
          </div>
        </div>

        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Leitura financeira</div>
              <div className="page-subtitle">Entenda o que já foi comprometido e o que ainda pode ser distribuído.</div>
            </div>
          </div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}><div className="metric-hint">• O lote aberto pode ser cancelado se ainda não houver payout pago.</div></div>
          <div className="surface" style={{ padding: 18, marginBottom: 12 }}><div className="metric-hint">• Solicitações aprovadas e pagas aparecem no histórico abaixo.</div></div>
          <div className="surface" style={{ padding: 18 }}><div className="metric-hint">• O saldo utilizado nos lotes já respeita retenções, base global e regras dos operadores.</div></div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="page-title" style={{ fontSize: "1.15rem" }}>Histórico de lotes</div>
            <div className="page-subtitle">Todos os repasses criados com ações operacionais diretas.</div>
          </div>
        </div>

        {batches.map((b: any) => (
          <div className="surface" key={b.id} style={{ padding: 18, marginBottom: 14 }}>
            <div className="toolbar">
              <div>
                <div className="metric-value money-out" style={{ fontSize: "1.25rem" }}>-{brl(Number(b.totalAmount))}</div>
                <div className="metric-hint">{new Date(b.createdAt).toLocaleString()} · Status {b.status}{b.note ? ` · ${b.note}` : ""}</div>
              </div>
              <div>
                {(b.status === "OPEN" || b.status === "PARTIAL") && !((b.payouts ?? []).some((p: any) => p.status === "PAID")) ? (
                  <button className="btn danger" onClick={() => cancelBatch(b.id)}>Cancelar lote</button>
                ) : null}
              </div>
            </div>
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="table">
                <thead>
                  <tr><th>Operador</th><th className="text-right">Bruto</th><th className="text-right">Contrib.</th><th className="text-right">Líquido</th><th>Status</th><th>Ação</th></tr>
                </thead>
                <tbody>
                  {(b.payouts ?? []).map((p: any) => (
                    <tr key={p.id}>
                      <td>{p.operator?.name} ({p.operator?.email})</td>
                      <td className="text-right money-out">-{brl(Number(p.grossAmount))}</td>
                      <td className="text-right">{brl(Number(p.contributionAmount))}</td>
                      <td className="text-right money-out">-{brl(Number(p.netAmount))}</td>
                      <td><span className={"pill " + String(p.status || "").toLowerCase()}>{p.status}</span></td>
                      <td>{p.status === "PENDING" ? <button className="btn primary" onClick={() => confirmPayment(b.id, p.operatorUserId)}>Confirmo pagamento</button> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="page-title" style={{ fontSize: "1.15rem" }}>Histórico de solicitações</div>
            <div className="page-subtitle">Rastro completo dos pedidos já aprovados, pagos ou negados.</div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Operador</th><th className="text-right">Solicitado</th><th className="text-right">Aprovado</th><th>Status</th><th>Criado</th><th>Pago em</th></tr>
            </thead>
            <tbody>
              {requestHistory.map((x: any) => (
                <tr key={x.id + "-req-history"}>
                  <td>{x.operator?.name} ({x.operator?.email})</td>
                  <td className="text-right">{brl(Number(x.requestedAmount))}</td>
                  <td className="text-right">{x.approvedAmount ? brl(Number(x.approvedAmount)) : "—"}</td>
                  <td><span className={"pill " + String(x.status || "").toLowerCase()}>{x.status}</span></td>
                  <td>{new Date(x.createdAt).toLocaleString()}</td>
                  <td>{x.paidAt ? new Date(x.paidAt).toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PanelShell>
  );
}
