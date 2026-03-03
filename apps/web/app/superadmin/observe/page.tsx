"use client";

import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import { getActiveProfileId, setActiveProfileId } from "@/lib/auth";
import { useEffect, useMemo, useState } from "react";

type Me = {
  user: {
    id: string;
    email: string;
    roles: string[];
  };
};

type Profile = {
  id: number;
  name: string;
  slug: string;
  isActive: boolean;
  accessUntil: string | null;
};

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString();
}

export default function SuperadminObservePage() {
    const [me, setMe] = useState<Me | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState<string>("");

  async function load() {
    setLoading(true);
    setError(null);
    try {
              const m = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
      const ps: Profile[] = await apiFetch("/profiles");
      setProfiles(ps);
      setActive(getActiveProfileId() ?? "");
    } catch (e: any) {
      setError(e?.message || "Falha ao carregar tenants.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return profiles;
    return profiles.filter((p) => {
      return String(p.id).includes(term) || p.name.toLowerCase().includes(term) || p.slug.toLowerCase().includes(term);
    });
  }, [profiles, q]);

  function activate(id: number) {
    const v = String(id);
    setActiveProfileId(v);
    setActive(v);
  }

  function clear() {
    setActiveProfileId("");
    setActive("");
  }

  return (
    <PanelShell title="Superadmin • Observador" me={me ?? undefined}>
      <div style={{ padding: 24, display: "grid", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div className="h1">Modo observador</div>
            <div className="help">
              Aqui você escolhe qual tenant fica “ativo” para navegar em Dashboard / Tickets / Saldo como observador.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button className="btn" onClick={load} disabled={loading}>
              Atualizar
            </button>
          </div>
        </div>

        {error && <div className="card">{error}</div>}

        <div className="card">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div>
              <div className="help">Tenant ativo</div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{active ? `Profile #${active}` : "(nenhum)"}</div>
            </div>
            <div style={{ flex: 1 }} />
            <input className="input" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por id, nome ou slug" />
            <button className="btn" onClick={clear}>
              Limpar
            </button>
          </div>
        </div>

        <div className="card">
          <div className="h2">Tenants</div>
          <div className="help">Clique em “Ativar” para trocar o tenant observado.</div>

          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nome</th>
                  <th>Slug</th>
                  <th>Ativo</th>
                  <th>Acesso até</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>{p.id}</td>
                    <td>{p.name}</td>
                    <td>{p.slug}</td>
                    <td>{p.isActive ? "Sim" : "Não"}</td>
                    <td>{fmtDate(p.accessUntil)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn" onClick={() => activate(p.id)}>
                        {String(p.id) === active ? "Ativo" : "Ativar"}
                      </button>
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
