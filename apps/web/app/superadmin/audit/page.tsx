"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

type AuditRow = {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  ip: string | null;
  userAgent: string | null;
  actor?: { id: string; email: string } | null;
};

export default function SuperadminAuditPage() {
  const [me, setMe] = useState<any>(null);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [action, setAction] = useState("");

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams();
      qs.set("take", "200");
      if (action.trim()) qs.set("action", action.trim());

      const data = (await apiFetch(`/audit?${qs.toString()}`)) as AuditRow[];
      setRows(data);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    apiFetch("/auth/me")
      .then((m) => setMe(m))
      .catch(() => {});
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <PanelShell title="Superadmin • Auditoria" me={me ?? undefined}>
      <div className="p-6">
        <div className="card">
          <div className="text-lg font-semibold mb-3">Filtro</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs opacity-70">Action</span>
              <input className="input" value={action} onChange={(e) => setAction(e.target.value)} placeholder='ex: AUTH_LOGIN_SUCCESS' />
            </label>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
              <button className="btn" onClick={load}>
                Atualizar
              </button>
              <button
                className="btn"
                onClick={() => {
                  setAction("");
                  // load after state update
                  setTimeout(load, 0);
                }}
              >
                Limpar
              </button>
            </div>
          </div>
          <div className="text-xs opacity-70 mt-3">
            Dica: para ver auditoria de outro tenant, ative o modo observador em <b>Superadmin → Observador</b> e depois clique em “Atualizar”.
          </div>
        </div>

        {err && (
          <div className="card" style={{ marginTop: 14, borderColor: "rgba(255,80,80,.35)" }}>
            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{err}</pre>
          </div>
        )}

        <div className="card" style={{ marginTop: 14 }}>
          <div className="text-lg font-semibold mb-3">Logs</div>
          {loading ? (
            <div className="text-sm opacity-70">Carregando...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left opacity-70">
                    <th className="py-2 pr-3">Quando</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Ator</th>
                    <th className="py-2 pr-3">Entidade</th>
                    <th className="py-2 pr-3">IP</th>
                    <th className="py-2 pr-3">User-Agent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{r.action}</td>
                      <td className="py-2 pr-3">{r.actor?.email ?? "(sistema)"}</td>
                      <td className="py-2 pr-3">
                        {r.entityType}:{r.entityId}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{r.ip ?? ""}</td>
                      <td className="py-2 pr-3" style={{ maxWidth: 420 }}>
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.userAgent ?? ""}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
}
