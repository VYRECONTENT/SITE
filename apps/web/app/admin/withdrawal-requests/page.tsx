"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

function brl(n: number) {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function AdminWithdrawalRequests() {
  const [me, setMe] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [approvedAmountById, setApprovedAmountById] = useState<Record<string, string>>({});

  async function load() {
    setErr(null);
            const m = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
    const list = await apiFetch("/withdrawal-requests");
    const arr = Array.isArray(list) ? list : [];
    setItems(arr);
  }

  useEffect(() => {
    load().catch((e: any) => setErr(e.message));
  }, []);

  async function approve(id: string) {
    const approvedAmount = approvedAmountById[id] ?? "";
    await apiFetch("/withdrawal-requests/approve", {
      method: "POST",
      body: JSON.stringify({ id, approvedAmount: approvedAmount || null }),
    });
    await load();
  }

  async function deny(id: string) {
    const note = prompt("Motivo (opcional):") ?? "";
    await apiFetch("/withdrawal-requests/deny", { method: "POST", body: JSON.stringify({ id, note: note || null }) });
    await load();
  }

  async function markPaid(id: string) {
    if (!confirm("Marcar como PAGO?")) return;
    await apiFetch("/withdrawal-requests/mark-paid", { method: "POST", body: JSON.stringify({ id }) });
    await load();
  }

  if (!me) return <div className="container">Carregando...</div>;

  const activeItems = items.filter((x) => x.status === "PENDING" || x.status === "APPROVED");
  const historyItems = items;

  return (
    <PanelShell me={me}>
      <h1 style={{ marginTop: 0 }}>Solicitações de Saque (Admin)</h1>
      {err && <p style={{ color: "var(--danger)" }}>{err}</p>}

      <div className="card">
        <h3>Lista</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Operador</th>
              <th>Solicitado</th>
              <th>Aprovado</th>
              <th>Status</th>
              <th>Quando</th>
              <th>Aprovado (editar)</th><th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {activeItems.map((x) => (
              <tr key={x.id}>
                <td>{x.operator?.name} ({x.operator?.email})</td>
                <td>{brl(Number(x.requestedAmount))}</td>
                <td>{x.approvedAmount ? brl(Number(x.approvedAmount)) : "—"}</td>
                <td>
                  {x.status === "PENDING" ? (
                    <input className="input" style={{ maxWidth: 140 }} placeholder={String(x.requestedAmount)} value={approvedAmountById[x.id] ?? ""} onChange={(e) => setApprovedAmountById((s) => ({ ...s, [x.id]: e.target.value }))} />
                  ) : "—"}
                </td>
                <td>{x.status}</td>
                <td>{x.decidedAt ? new Date(x.decidedAt).toLocaleString() : new Date(x.createdAt).toLocaleString()}</td>
                <td style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {x.status === "PENDING" && (
                    <>
                      <button className="btn primary" onClick={() => approve(x.id)}>Aprovar</button>
                      <button className="btn danger" onClick={() => deny(x.id)}>Negar</button>
                    </>
                  )}
                  {x.status === "APPROVED" && (
                    <button className="btn primary" onClick={() => markPaid(x.id)}>Confirmo pagamento</button>
                  )}
                  {(x.status === "DENIED" || x.status === "PAID") && "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Histórico completo</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Operador</th>
              <th>Solicitado</th>
              <th>Aprovado</th>
              <th>Status</th>
              <th>Criado em</th>
              <th>Pago em</th>
            </tr>
          </thead>
          <tbody>
            {historyItems.map((x) => (
              <tr key={x.id + "-history"}>
                <td>{x.operator?.name} ({x.operator?.email})</td>
                <td>{brl(Number(x.requestedAmount))}</td>
                <td>{x.approvedAmount ? brl(Number(x.approvedAmount)) : "—"}</td>
                <td>{x.status}</td>
                <td>{new Date(x.createdAt).toLocaleString()}</td>
                <td>{x.paidAt ? new Date(x.paidAt).toLocaleString() : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

    </PanelShell>
  );
}
