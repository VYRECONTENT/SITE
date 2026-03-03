
"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { setAccessToken } from "@/lib/auth";

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="login-kpi">
      <div className="metric-label">{label}</div>
      <div className="value" style={{ fontSize: "1.25rem", marginTop: 8 }}>{value}</div>
      <div className="metric-hint" style={{ marginTop: 8 }}>{hint}</div>
    </div>
  );
}

export default function LoginPage() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const data: any = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: login, password }),
      });
      setAccessToken(data.accessToken);
      localStorage.setItem("refreshToken", data.refreshToken);
      const roles: string[] = data?.user?.roles ?? [];
      if (roles.includes("SUPERADMIN")) localStorage.setItem("activeProfileId", String(data?.user?.profileId ?? "1"));
      else localStorage.removeItem("activeProfileId");
      try { localStorage.setItem("me", JSON.stringify(data?.user ?? null)); } catch {}
      window.location.href = "/dashboard";
    } catch (e: any) {
      setErr(e.message ?? "Falha no login");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-hero">
          <div>
            <div className="brand-wrap">
              <div className="brand-mark">B</div>
              <div className="brand-copy">
                <div className="brand-title" style={{ color: "var(--text)", fontSize: "1.25rem" }}>BetOperationManager</div>
                <div className="brand-subtitle" style={{ color: "var(--muted)" }}>Controle financeiro e operacional premium</div>
              </div>
            </div>
            <h1 className="page-title" style={{ marginTop: 28, maxWidth: 560 }}>Controle total sobre tickets, operadores, saques e auditoria.</h1>
            <p className="page-subtitle" style={{ maxWidth: 560, fontSize: 15, lineHeight: 1.65 }}>
              Estrutura inspirada em produtos SaaS financeiros internacionais: leitura rápida, alta densidade informacional e foco operacional.
            </p>
            <div className="login-kpis">
              <Stat label="Fluxo" value="24/7" hint="Operação contínua com auditoria detalhada" />
              <Stat label="Módulos" value="7" hint="Dashboard, Tickets, Saques, Comissão e mais" />
              <Stat label="Dados" value="100%" hint="Lógica e contratos preservados" />
              <Stat label="Controle" value="Enterprise" hint="Permissões, observabilidade e histórico" />
            </div>
          </div>
          <div className="metric-hint">Ambiente protegido · Layout responsivo · Identidade premium</div>
        </div>

        <div className="login-form">
          <div className="page-head" style={{ marginBottom: 24 }}>
            <div>
              <h2 className="page-title" style={{ fontSize: "1.7rem" }}>Acessar painel</h2>
              <p className="page-subtitle">Entre com seu login operacional para continuar.</p>
            </div>
          </div>

          <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
            <label>
              <span className="label">Login</span>
              <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="seu@email.com" />
            </label>

            <label>
              <span className="label">Senha</span>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </label>

            <button className="btn primary" type="submit" disabled={loading} style={{ width: "100%", marginTop: 8 }}>
              {loading ? "Entrando..." : "Entrar no sistema"}
            </button>
          </form>

          {err && <div style={{ color: "var(--danger)", marginTop: 14, fontSize: 14 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}
