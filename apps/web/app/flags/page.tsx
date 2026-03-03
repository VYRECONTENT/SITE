"use client";

import { useEffect, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";

export default function FlagsPage() {
  const [me, setMe] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
                const m = await apiFetch("/auth/me");
        setMe((m as any).user ?? m);
        const f = await apiFetch("/flags");
        setData(f);
      } catch (e: any) {
        setErr(e.message);
      }
    })();
  }, []);

  if (!me) return <div className="container">Carregando...</div>;

  return (
    <PanelShell me={me}>
      <h1 style={{ marginTop: 0 }}>Flags (Admin)</h1>
      {err && <p style={{ color: "var(--danger)" }}>{err}</p>}

      <div className="card">
        <h3>Status</h3>
        <p style={{ color: "var(--muted)" }}>
          V2: tela e endpoint existem, mas ainda sem motor automático. Flags automáticas entram com Open Finance.
        </p>
        <pre style={{ color: "var(--muted)", fontSize: 12, whiteSpace: "pre-wrap" }}>{JSON.stringify(data, null, 2)}</pre>
      </div>
    </PanelShell>
  );
}
