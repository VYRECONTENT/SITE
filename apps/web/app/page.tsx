
import Link from "next/link";

export default function Home() {
  return (
    <main className="login-shell">
      <div className="login-card" style={{ gridTemplateColumns: "1fr" }}>
        <div className="login-form" style={{ maxWidth: 720, margin: "0 auto" }}>
          <div className="brand-wrap">
            <div className="brand-mark">B</div>
            <div className="brand-copy">
              <div className="brand-title" style={{ color: "var(--text)", fontSize: "1.2rem" }}>BetOperationManager</div>
              <div className="brand-subtitle" style={{ color: "var(--muted)" }}>Painel operacional financeiro</div>
            </div>
          </div>
          <h1 className="page-title" style={{ marginTop: 26 }}>Acesse o painel principal.</h1>
          <p className="page-subtitle" style={{ marginBottom: 24 }}>
            Tickets, operadores, comissão, saques, perfis e auditoria em uma única experiência.
          </p>
          <Link className="btn primary" href="/login">Ir para login</Link>
        </div>
      </div>
    </main>
  );
}
