"use client";

import { useEffect, useMemo, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

type Me = {
  user: { id: string; email: string; roles: string[]; operatorProfile?: { isGlobal?: boolean } | null };
  profile: { id: number; name: string };
};

type AppConfig = {
  accounts: string[];
};

export default function OperatorSettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  const [accountsText, setAccountsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const isGlobal = !!me?.user?.operatorProfile?.isGlobal;
  const roles = me?.user?.roles || [];
  const isAdmin = roles.includes("ADMIN") || roles.includes("SUPERADMIN");

  const canEdit = useMemo(() => {
    // Admin ajusta na tela /settings. Aqui é para operadores.
    if (isAdmin) return false;
    // Operador global pode ver tudo, mas a lista "individual" não faz sentido editar aqui.
    return !isGlobal;
  }, [isAdmin, isGlobal]);

  useEffect(() => {
    (async () => {
      try {
        setErr(null);
        const meRes = await apiFetch("/auth/me");
        setMe(meRes as any);
        const cfgRes: AppConfig = await apiFetch("/config");
        setCfg(cfgRes);
        setAccountsText((cfgRes.accounts || []).join("\n"));
      } catch (e: any) {
        setErr(e?.message || "Erro ao carregar configurações.");
      }
    })();
  }, []);

  async function save() {
    try {
      setSaving(true);
      setMsg(null);
      setErr(null);
      const lines = accountsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const resp = await apiFetch("/config/accounts", {
        method: "POST",
        body: { accounts: lines },
      });
      setCfg(resp);
      setMsg("Salvo com sucesso.");
    } catch (e: any) {
      setErr(e?.message || "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PanelShell title="Configurações">
      <div className="page-head">
        <div>
          <h1 className="page-title">Configurações do operador</h1>
          <p className="page-subtitle">Gestão individual de perfis/contas para seleção nos tickets.</p>
        </div>
      </div>
      <div>

      {err && <div className="mb-3 text-red-400">{err}</div>}
      {msg && <div className="mb-3 text-green-400">{msg}</div>}

      <div className="card" style={{ padding: 20 }}>
        <div className="text-sm opacity-80 mb-2">
          {isGlobal
            ? "Você é operador do pool global: você pode ver todos os perfis/contas, mas não edita perfis individuais aqui."
            : "Defina seus próprios perfis/contas (apenas você verá estes perfis nos Tickets)."}
        </div>

        <label className="label">Perfis / Contas</label>
        <textarea
          className="input"
          style={{ minHeight: 180 }}
          value={accountsText}
          onChange={(e) => setAccountsText(e.target.value)}
          disabled={!canEdit}
        />

        <div className="mt-3 flex gap-2">
          <button className="btn" onClick={save} disabled={!canEdit || saving}>
            {saving ? "Salvando..." : "Salvar"}
          </button>
          {!canEdit && <span className="text-xs opacity-70 self-center">Edição indisponível.</span>}
        </div>
      </div>
      </div>
    </PanelShell>
  );
}
