"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import PanelShell from "@/components/PanelShell";
import Link from "next/link";

function brl(n: number) {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function toPctStr(d: any) {
  const n = Number(d ?? 0);
  return (n * 100).toString();
}
function fromPctStr(s: string) {
  const n = Number(String(s).replace(",", "."));
  if (!Number.isFinite(n)) return "0.0";
  return (n / 100).toFixed(4);
}

export default function OperatorDetail({ params }: any) {
  const id = params.id as string;
  const [me, setMe] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setErr(null);
            const m = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
    const d = await apiFetch(`/operators/${id}`);
    setData(d);
  }

  useEffect(() => {
    load().catch((e: any) => setErr(e.message));
  }, [id]);

  async function patch(patch: any) {
    setErr(null);
    try {
      await apiFetch("/operators/profile", { method: "POST", body: JSON.stringify({ userId: id, patch }) });
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  async function setActive(isActive: boolean) {
    await apiFetch("/operators/active", { method: "POST", body: JSON.stringify({ userId: id, isActive }) });
    await load();
  }

  async function resetPassword() {
    const newPassword = prompt("Nova senha:");
    if (!newPassword) return;
    await apiFetch("/operators/reset-password", { method: "POST", body: JSON.stringify({ userId: id, newPassword }) });
    alert("Senha alterada.");
  }

  async function removeOperator() {
    if (!confirm("Remover operador?")) return;
    await apiFetch("/operators/delete", { method: "POST", body: JSON.stringify({ userId: id }) });
    window.location.href = "/operators";
  }

  if (!me) return <div className="container">Carregando...</div>;

  return (
    <PanelShell me={me}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ marginTop: 0 }}>{data?.user?.name ?? "Operador"}</h1>
          <div style={{ color: "var(--muted)" }}>{data?.user?.email ?? ""}</div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link className="btn" href="/operators">Voltar</Link>
          <button className="btn" onClick={resetPassword}>Reset senha</button>
          <button className="btn danger" onClick={removeOperator}>Remover</button>
        </div>
      </div>

      {err && <p style={{ color: "var(--danger)" }}>{err}</p>}

      <div className="card" style={{ marginTop: 12 }}>
        <h3>PIX</h3>
        <input className="input" placeholder="cpf/email/chave aleatória" value={String(data?.profile?.pixKey ?? "")} onChange={(e) => patch({ pixKey: e.target.value })} />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Percentuais</h3>
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1fr 1fr" }}>
          <label>% individual<input className="input" placeholder="Ex: 15" value={toPctStr(data?.profile?.percent)} onChange={(e) => patch({ percent: fromPctStr(e.target.value) })} /></label>
          <label>% contribuição<input className="input" placeholder="Ex: 12,5" value={toPctStr(data?.profile?.contributionPercent)} onChange={(e) => patch({ contributionPercent: fromPctStr(e.target.value) })} /></label>

          <label>Operador global?
            <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 6 }}>
              <input className="big-check" type="checkbox" checked={!!data?.profile?.isGlobal} onChange={(e) => patch({ isGlobal: e.target.checked })} />
              <span style={{ color: "var(--muted)", fontSize: 12 }}>Recebe % do pool global</span>
            </div>
          </label>
          <label>% global<input className="input" placeholder="Ex: 10" value={toPctStr(data?.profile?.globalPercent)} onChange={(e) => patch({ globalPercent: fromPctStr(e.target.value) })} /></label>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Permissões</h3>
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1fr 1fr" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.user?.isActive} onChange={(e) => setActive(e.target.checked)} />
            <span>Ativo</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.profile?.canSeeCashTotal} onChange={(e) => patch({ canSeeCashTotal: e.target.checked })} />
            <span>Ver caixa</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.profile?.canSeeFlags} onChange={(e) => patch({ canSeeFlags: e.target.checked })} />
            <span>Ver flags</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.profile?.canSeeAllTickets} onChange={(e) => patch({ canSeeAllTickets: e.target.checked })} />
            <span>Ver todos tickets</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.profile?.canEditTickets} onChange={(e) => patch({ canEditTickets: e.target.checked })} />
            <span>Pode editar tickets</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input className="big-check" type="checkbox" checked={!!data?.profile?.canDeleteTickets} onChange={(e) => patch({ canDeleteTickets: e.target.checked })} />
            <span>Pode excluir tickets</span>
          </div>

        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Resumo</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
          <div className="card"><h3>Individual</h3><div className="value">{brl(Number(data?.metrics?.individualShare ?? 0))}</div></div>
          <div className="card"><h3>Global</h3><div className="value">{brl(Number(data?.metrics?.globalShare ?? 0))}</div></div>
          <div className="card"><h3>Saldo</h3><div className="value">{brl(Number(data?.metrics?.balance ?? 0))}</div></div>
        </div>
      </div>
    </PanelShell>
  );
}
