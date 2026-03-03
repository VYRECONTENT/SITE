"use client";

import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import { useEffect, useMemo, useState } from "react";

type Me = { id: number; email: string; roles: string[]; profileId: number };

type Profile = {
  id: number;
  slug: string;
  name: string;
  isActive: boolean;
  accessUntil: string | null;
  createdAt?: string;
};

export default function SuperadminProfilesPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createSlug, setCreateSlug] = useState("");
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");

  const [creating, setCreating] = useState(false);

  // definir/resetar credenciais de um tenant já criado
  const [accessProfileId, setAccessProfileId] = useState<string>("");
  const [accessEmail, setAccessEmail] = useState("");
  const [accessPassword, setAccessPassword] = useState("");
  const [savingAccess, setSavingAccess] = useState(false);
  const [accessMsg, setAccessMsg] = useState<string | null>(null);

  const [edits, setEdits] = useState<Record<number, { isActive: boolean; accessUntil: string; days: string }>>({});

  const isSuperadmin = useMemo(() => (me?.roles || []).includes("SUPERADMIN"), [me]);

  useEffect(() => {
    (async () => {
      try {
        setError(null);
                const m: Me  = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
        const ps: Profile[] = await apiFetch("/profiles");
        setProfiles(ps);
      } catch (e: any) {
        setError(e?.message || "Falha ao carregar tenants.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    setEdits((prev) => {
      const next = { ...prev };
      for (const p of profiles) {
        if (next[p.id]) continue;
        next[p.id] = {
          isActive: p.isActive,
          accessUntil: p.accessUntil ? new Date(p.accessUntil).toISOString().slice(0, 10) : "",
          days: "",
        };
      }
      return next;
    });
  }, [profiles]);

  async function handleCreate() {
    try {
      setError(null);
      setSuccess(null);

      const slug = createSlug.trim();
      const name = createName.trim();
      const email = createEmail.trim().toLowerCase();
      const password = createPassword.trim();

      if (!slug || !name) {
        setError("Slug e nome são obrigatórios.");
        return;
      }

      if ((email && !password) || (!email && password)) {
        setError("Para criar o login do tenant, informe email e senha.");
        return;
      }

      setCreating(true);
      const p: Profile = await apiFetch("/profiles", {
        method: "POST",
        body: {
          slug,
          name,
          adminEmail: email || undefined,
          adminPassword: password || undefined,
        },
      });
      setProfiles((prev) => [...prev, p]);

      if (email && password) {
        setSuccess(`Tenant criado. Login do Tenant: ${email} • Senha: ${password}`);
      } else {
        setSuccess("Tenant criado. Agora defina o login/senha no quadro 'Acesso do Tenant'.");
      }

      setCreateSlug("");
      setCreateName("");
      setCreateEmail("");
      setCreatePassword("");
    } catch (e: any) {
      setError(e?.message || "Falha ao criar tenant.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSetTenantAccess() {
    try {
      setError(null);
      setAccessMsg(null);

      const pid = Number(accessProfileId);
      const email = accessEmail.trim().toLowerCase();
      const password = accessPassword.trim();

      if (!pid) {
        setError("Selecione um tenant.");
        return;
      }
      if (!email || !password) {
        setError("Email e senha são obrigatórios.");
        return;
      }

      setSavingAccess(true);
      await apiFetch(`/profiles/${pid}/admin-user`, {
        method: "POST",
        body: { email, password },
      });

      setAccessMsg(`Acesso atualizado. Login do Tenant: ${email} • Senha: ${password}`);
      setAccessPassword("");
    } catch (e: any) {
      setError(e?.message || "Falha ao definir acesso do tenant.");
    } finally {
      setSavingAccess(false);
    }
  }


  async function saveProfile(id: number) {
    try {
      setError(null);
      const ed = edits[id];
      if (!ed) return;

      const body: any = {
        isActive: ed.isActive,
      };

      // days tem prioridade quando preenchido
      const daysStr = ed.days.trim();
      if (daysStr.length > 0) {
        body.days = daysStr === "0" ? null : Number(daysStr);
      } else {
        body.accessUntil = ed.accessUntil || null;
      }

      const updated: Profile = await apiFetch(`/profiles/${id}/access`, { method: "POST", body });
      setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
      setEdits((prev) => ({ ...prev, [id]: { ...prev[id], days: "" } }));
    } catch (e: any) {
      setError(e?.message || "Falha ao salvar.");
    }
  }

  return (
    <PanelShell me={me} title="Superadmin • Tenants">
      <div className="grid" style={{ gap: 12 }}>
        {!isSuperadmin && <div className="card">Acesso negado.</div>}

        {isSuperadmin && (
          <>
            <div className="grid" style={{ gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}>
              <div className="card">
                <h2>Criar tenant</h2>
                <p className="help">
                  Cria o Tenant (Profile) e, opcionalmente, já cria o <b>login/senha</b> do tenant (usuário ADMIN).
                </p>

                <div className="grid" style={{ gap: 10 }}>
                  <div className="row" style={{ gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <label className="help">Slug</label>
                      <input
                        className="input"
                        value={createSlug}
                        onChange={(e) => setCreateSlug(e.target.value)}
                        placeholder="ex: cliente-a"
                      />
                    </div>
                    <div style={{ flex: 2 }}>
                      <label className="help">Nome</label>
                      <input
                        className="input"
                        value={createName}
                        onChange={(e) => setCreateName(e.target.value)}
                        placeholder="ex: João da Silva"
                      />
                    </div>
                  </div>

                  <div className="row" style={{ gap: 10 }}>
                    <div style={{ flex: 2 }}>
                      <label className="help">Login do Tenant (email)</label>
                      <input
                        className="input"
                        value={createEmail}
                        onChange={(e) => setCreateEmail(e.target.value)}
                        placeholder="ex: joao@cliente.com"
                        autoCapitalize="none"
                        autoCorrect="off"
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className="help">Senha</label>
                      <input
                        className="input"
                        value={createPassword}
                        onChange={(e) => setCreatePassword(e.target.value)}
                        placeholder="mínimo 6"
                        type="password"
                      />
                    </div>
                  </div>

                  <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                    <button className="btn primary" onClick={handleCreate} disabled={creating}>
                      {creating ? "Criando..." : "Criar"}
                    </button>
                    <a className="btn" href="/login" target="_blank" rel="noreferrer">
                      Abrir tela de login
                    </a>
                  </div>

                  {success && <div className="alert ok">{success}</div>}
                </div>
              </div>

              <div className="card">
                <h2>Acesso do Tenant</h2>
                <p className="help">
                  Use quando o tenant já existe (ou quando você quer <b>resetar a senha</b>). Isso cria/atualiza o
                  usuário ADMIN do tenant.
                </p>

                <div className="grid" style={{ gap: 10 }}>
                  <div>
                    <label className="help">Tenant</label>
                    <select
                      className="input"
                      value={accessProfileId}
                      onChange={(e) => setAccessProfileId(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name} ({p.slug})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="row" style={{ gap: 10 }}>
                    <div style={{ flex: 2 }}>
                      <label className="help">Email</label>
                      <input
                        className="input"
                        value={accessEmail}
                        onChange={(e) => setAccessEmail(e.target.value)}
                        placeholder="email do tenant"
                        autoCapitalize="none"
                        autoCorrect="off"
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className="help">Nova senha</label>
                      <input
                        className="input"
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                        placeholder="mínimo 6"
                        type="password"
                      />
                    </div>
                  </div>

                  <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                    <button className="btn primary" onClick={handleSetTenantAccess} disabled={savingAccess}>
                      {savingAccess ? "Salvando..." : "Salvar acesso"}
                    </button>
                  </div>

                  {accessMsg && <div className="alert ok">{accessMsg}</div>}
                </div>
              </div>
            </div>

            <div className="card">
              <h2>Tenants</h2>
              <p className="help">
                Controle isActive e accessUntil. <i>days</i> sobrescreve accessUntil (days=null = lifetime).
              </p>

              {loading ? (
                <div>Carregando...</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Slug</th>
                        <th>Nome</th>
                        <th>Ativo</th>
                        <th>AccessUntil</th>
                        <th>Days</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {profiles.map((p) => {
                        const ed = edits[p.id] || {
                          isActive: p.isActive,
                          accessUntil: p.accessUntil ? new Date(p.accessUntil).toISOString().slice(0, 10) : "",
                          days: "",
                        };
                        return (
                          <tr key={p.id}>
                            <td>{p.id}</td>
                            <td>{p.slug}</td>
                            <td>{p.name}</td>
                            <td>
                              <input
                                type="checkbox"
                                checked={ed.isActive}
                                onChange={(e) =>
                                  setEdits((prev) => ({
                                    ...prev,
                                    [p.id]: { ...(prev[p.id] ?? { isActive: false, accessUntil: "", days: "" }), isActive: e.target.checked },
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input"
                                type="date"
                                value={ed.accessUntil}
                                onChange={(e) =>
                                  setEdits((prev) => ({
                                    ...prev,
                                    [p.id]: { ...(prev[p.id] ?? { isActive: false, accessUntil: "", days: "" }), accessUntil: e.target.value },
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input"
                                value={ed.days}
                                onChange={(e) =>
                                  setEdits((prev) => ({
                                    ...prev,
                                    [p.id]: { ...(prev[p.id] ?? { isActive: false, accessUntil: "", days: "" }), days: e.target.value },
                                  }))
                                }
                                placeholder="ex: 30"
                              />
                            </td>
                            <td style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <button className="btn" onClick={() => saveProfile(p.id)}>
                                Salvar
                              </button>
                              <a className="btn" href={`/superadmin/observe?profileId=${p.id}`}>
                                Observador
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {error && <div className="alert err">{error}</div>}
      </div>
    </PanelShell>
  );
}
