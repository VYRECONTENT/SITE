
"use client";

import { useEffect, useMemo, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import Link from "next/link";

export default function OperatorsPage() {
  const [me, setMe] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function load() {
    setErr(null);
    const m = await apiFetch("/auth/me");
    setMe((m as any).user ?? m);
    const list = await apiFetch("/operators");
    setItems(Array.isArray(list) ? list : []);
  }

  useEffect(() => {
    load().catch((e: any) => setErr(e.message));
  }, []);

  async function create() {
    setErr(null);
    try {
      await apiFetch("/operators", { method: "POST", body: JSON.stringify({ name, email, password }) });
      setName(""); setEmail(""); setPassword("");
      await load();
    } catch (e: any) { setErr(e.message); }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q));
  }, [items, search]);

  const activeCount = items.filter((u) => !!u.isActive).length;
  const inactiveCount = items.length - activeCount;

  if (!me) return <div className="container">Carregando...</div>;

  return (
    <PanelShell me={me} title="Operadores">
      <div className="page-head">
        <div>
          <h1 className="page-title">Gestão de operadores</h1>
          <p className="page-subtitle">Cadastro, ativação e acesso ao painel operacional de cada operador.</p>
        </div>
        <div className="page-actions">
          <button className="btn primary" onClick={create} disabled={!name || !email || !password}>Novo operador</button>
        </div>
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16 }}>{err}</div>}

      <div className="metric-grid">
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Total de operadores</div><div className="metric-icon" /></div><div className="metric-value">{items.length}</div><div className="metric-hint">Base ativa do tenant atual.</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Operadores ativos</div><div className="metric-icon" style={{ color: "var(--success)", background: "var(--success-soft)" }} /></div><div className="metric-value">{activeCount}</div><div className="metric-hint">Usuários aptos a operar e solicitar saque.</div></div>
        <div className="card metric-card"><div className="metric-top"><div className="metric-label">Operadores inativos</div><div className="metric-icon" style={{ color: "var(--warning)", background: "var(--warning-soft)" }} /></div><div className="metric-value">{inactiveCount}</div><div className="metric-hint">Cadastros aguardando reativação ou revisão.</div></div>
      </div>

      <div className="two-col" style={{ marginTop: 18 }}>
        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Novo operador</div>
              <div className="page-subtitle">Cadastro rápido sem alterar a lógica atual.</div>
            </div>
          </div>
          <div className="three-col">
            <label><span className="label">Nome</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label><span className="label">Login</span><input className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label><span className="label">Senha</span><input className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          </div>
        </div>

        <div className="card">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <div className="page-title" style={{ fontSize: "1.15rem" }}>Busca rápida</div>
              <div className="page-subtitle">Localize por nome ou login.</div>
            </div>
          </div>
          <input className="input" placeholder="Buscar operador por nome ou email..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="page-title" style={{ fontSize: "1.15rem" }}>Lista de operadores</div>
            <div className="page-subtitle">Tabela operacional com acesso direto ao painel individual.</div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Operador</th><th>Login</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 700 }}>{u.name}</td>
                  <td style={{ color: "var(--muted)" }}>{u.email}</td>
                  <td><span className={"pill " + (u.isActive ? "active" : "inactive")}>{u.isActive ? "Ativo" : "Inativo"}</span></td>
                  <td><Link className="btn" href={`/operators/${u.id}`}>Abrir painel</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PanelShell>
  );
}
