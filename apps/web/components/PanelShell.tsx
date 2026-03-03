
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clearSession, getAccessToken } from "@/lib/auth";
import { useEffect, useMemo, useState } from "react";
import { APP_VERSION } from "@/lib/version";
import { apiFetch } from "@/lib/api";

type Props = {
  children: React.ReactNode;
  me?: any;
  title?: string;
};

function Icon({ name }: { name: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
  } as any;

  switch (name) {
    case "dashboard":
      return <svg {...common}><path d="M4 4h7v7H4V4Zm9 0h7v4h-7V4ZM13 10h7v10h-7V10ZM4 13h7v7H4v-7Z" stroke="currentColor" strokeWidth="1.8" /></svg>;
    case "tickets":
      return <svg {...common}><path d="M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v2a2 2 0 0 0 0 4v2a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-2a2 2 0 0 0 0-4V7Z" stroke="currentColor" strokeWidth="1.8" /><path d="M9 8h6M9 12h6" stroke="currentColor" strokeWidth="1.8" /></svg>;
    case "balance":
      return <svg {...common}><path d="M12 3v18" stroke="currentColor" strokeWidth="1.8" /><path d="M5 7h7a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h11" stroke="currentColor" strokeWidth="1.8" /></svg>;
    case "withdraw":
      return <svg {...common}><path d="M12 3v10" stroke="currentColor" strokeWidth="1.8" /><path d="M8 9l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 17h16" stroke="currentColor" strokeWidth="1.8" /></svg>;
    case "operators":
      return <svg {...common}><path d="M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z" stroke="currentColor" strokeWidth="1.8" /><path d="M4 21a8 8 0 0 1 16 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
    case "flags":
      return <svg {...common}><path d="M6 3v18" stroke="currentColor" strokeWidth="1.8" /><path d="M6 4h11l-1.5 3L17 10H6" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;
    case "settings":
      return <svg {...common}><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" stroke="currentColor" strokeWidth="1.8" /><path d="M19.4 15a7.9 7.9 0 0 0 .1-2l2-1.5-2-3.5-2.4.7a7.6 7.6 0 0 0-1.7-1L15 5h-6l-.4 2.7a7.6 7.6 0 0 0-1.7 1L4.5 8l-2 3.5 2 1.5a7.9 7.9 0 0 0 .1 2L2.5 16.5l2 3.5 2.4-.7a7.6 7.6 0 0 0 1.7 1L9 22h6l.4-2.7a7.6 7.6 0 0 0 1.7-1l2.4.7 2-3.5-2.1-1.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>;
    case "menu":
      return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
    case "moon":
      return <svg {...common}><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case "sun":
      return <svg {...common}><path d="M12 4V2M12 22v-2M4 12H2m20 0h-2M5.6 5.6 4.2 4.2m15.6 15.6-1.4-1.4M18.4 5.6l1.4-1.4M4.2 19.8l1.4-1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" /></svg>;
    case "bell":
      return <svg {...common}><path d="M6 16.5h12l-1.2-1.2a2 2 0 0 1-.6-1.4V11a4.2 4.2 0 1 0-8.4 0v2.9a2 2 0 0 1-.6 1.4L6 16.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M10 18.5a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
    case "chevron":
      return <svg {...common}><path d="m9 10 3 3 3-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    default:
      return <svg {...common}><path d="M4 12h16" stroke="currentColor" strokeWidth="1.8" /></svg>;
  }
}

function NavLink({ href, label, icon, exact, onNavigate }: { href: string; label: string; icon: string; exact?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname?.startsWith(href + "/");
  return (
    <Link className={active ? "active" : ""} href={href} onClick={onNavigate}>
      <span className="nav-icn"><Icon name={icon} /></span>
      <span className="nav-text">{label}</span>
    </Link>
  );
}

function applyTheme(next: "dark" | "light") {
  const html = document.documentElement;
  if (next === "light") html.classList.add("light");
  else html.classList.remove("light");
  localStorage.setItem("theme", next);
}

export default function PanelShell({ children, me: meProp }: Props) {
  const [me, setMe] = useState<any | null | undefined>(() => {
    if (meProp != null) return meProp;
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("me");
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return undefined;
  });
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [profiles, setProfiles] = useState<any[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (meProp != null) setMe(meProp);
  }, [meProp]);

  useEffect(() => {
    if (meProp != null) return;
    const hasToken = !!getAccessToken();
    (async () => {
      try {
        const m = await apiFetch("/auth/me");
        setMe(m);
        try { localStorage.setItem("me", JSON.stringify(m)); } catch {}
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        const isAuthError = msg.startsWith("401") || msg.startsWith("403");
        if (!hasToken || isAuthError) {
          setMe(null);
          if (typeof window !== "undefined" && window.location.pathname !== "/login") {
            window.location.href = "/login";
          }
        }
      }
    })();
  }, [meProp]);

  const roles: string[] = me?.user?.roles ?? me?.roles ?? [];
  const isSuperadmin = roles.includes("SUPERADMIN");
  const isAdmin = roles.includes("ADMIN") || isSuperadmin;
  const displayEmail = me?.user?.email ?? me?.email ?? "";
  const profileId = String(me?.user?.profileId ?? "");
  const profileName = me?.profile?.name ?? "Tenant";
  const initials = (displayEmail?.[0] || profileName?.[0] || "B").toUpperCase();

  const activeProfileName = useMemo(() => {
    if (!isSuperadmin) return profileName;
    if (!activeProfileId) return profileName;
    const p = profiles.find((x: any) => String(x.id) === String(activeProfileId));
    return p?.name || profileName;
  }, [profiles, activeProfileId, isSuperadmin, profileName]);

  useEffect(() => {
    const saved = (localStorage.getItem("theme") as any) || "light";
    const t = saved === "dark" ? "dark" : "light";
    setTheme(t);
    applyTheme(t);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isSuperadmin) {
      localStorage.removeItem("activeProfileId");
      setProfiles([]);
      setActiveProfileId("");
      return;
    }
    const current = localStorage.getItem("activeProfileId") || profileId;
    if (current) localStorage.setItem("activeProfileId", current);
    setActiveProfileId(current);
    (async () => {
      try {
        const list = await apiFetch("/profiles");
        setProfiles(Array.isArray(list) ? list : []);
      } catch {
        setProfiles([]);
      }
    })();
  }, [isSuperadmin, profileId]);

  const closeMobile = () => setMobileOpen(false);

  return (
    <div className={"panel-shell" + (mobileOpen ? " mobile-open" : "") }>
      {mobileOpen && <button className="mobile-overlay mobile-only" onClick={closeMobile} aria-label="Fechar navegação" />}

      <aside className={"sidebar" + (mobileOpen ? " is-open" : "") }>
        <div className="sidebar-head">
          <div className="brand-wrap">
            <div className="brand-mark">B</div>
            <div className="brand-copy">
              <div className="brand-title">BetOperationManager</div>
              <div className="brand-subtitle">Financial Operations Suite</div>
            </div>
          </div>
          <div className="user-pill">{displayEmail}</div>
        </div>

        <div className="nav">
          <div className="nav-section">Menu principal</div>
          <NavLink href="/dashboard" icon="dashboard" label="Dashboard" onNavigate={closeMobile} />
          <NavLink href="/tickets" icon="tickets" label="Tickets" onNavigate={closeMobile} />
          {roles.includes("OPERATOR") && !isAdmin && <NavLink href="/withdrawal-requests" icon="withdraw" label="Solicitar saque" onNavigate={closeMobile} />}
          {roles.includes("OPERATOR") && !isAdmin && <NavLink href="/operator-settings" icon="settings" label="Configurações" onNavigate={closeMobile} />}
          {isAdmin && <NavLink href="/operators" icon="operators" label="Operadores" onNavigate={closeMobile} />}
          {isAdmin && <NavLink href="/withdrawals" icon="withdraw" label="Saques" onNavigate={closeMobile} />}
          {isAdmin && <NavLink href="/admin/withdrawal-requests" icon="withdraw" label="Solicitações" onNavigate={closeMobile} />}
          {isAdmin && <NavLink href="/flags" icon="flags" label="Flags" onNavigate={closeMobile} />}
          {isAdmin && <NavLink href="/settings" icon="settings" label="Comissão" onNavigate={closeMobile} />}

          {isSuperadmin && <div className="nav-section">Superadmin</div>}
          {isSuperadmin && <NavLink href="/superadmin" icon="settings" label="Gestão geral" exact onNavigate={closeMobile} />}
          {isSuperadmin && <NavLink href="/superadmin/profiles" icon="settings" label="Tenants" onNavigate={closeMobile} />}
          {isSuperadmin && <NavLink href="/superadmin/observe" icon="dashboard" label="Observar painéis" onNavigate={closeMobile} />}
          {isSuperadmin && <NavLink href="/superadmin/audit" icon="flags" label="Auditoria" onNavigate={closeMobile} />}
        </div>

        <div className="sidebar-logout">
          <button
            className="btn danger"
            onClick={() => {
              clearSession();
              try {
                localStorage.removeItem("me");
                localStorage.removeItem("activeProfileId");
              } catch {}
              window.location.href = "/login";
            }}
          >
            Sair
          </button>
        </div>

        <div className="sidebar-footer">
          <div className="footer-note">Powered by VYRE</div>
          <div className="footer-note footer-version">{APP_VERSION}</div>
        </div>
      </aside>

      <section className="panel-main">
        <div className="topbar">
          <div className="topbar-left">
            <button className="icon-btn mobile-only" onClick={() => setMobileOpen(true)} aria-label="Abrir navegação">
              <Icon name="menu" />
            </button>
            <button className="icon-btn desktop-only" aria-label="Menu lateral">
              <Icon name="menu" />
            </button>
            <div className="tenant-chip">
              <div className="tenant-mark">{activeProfileName?.[0]?.toUpperCase() || initials}</div>
              <div className="tenant-copy">
                <div className="tenant-name">{activeProfileName || "Tenant"}</div>
                <div className="tenant-meta">{isSuperadmin ? "Tenant ativo" : "Painel operacional"}</div>
              </div>
              {isSuperadmin && (
                <select
                  className="select"
                  value={activeProfileId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setActiveProfileId(v);
                    localStorage.setItem("activeProfileId", v);
                    window.location.reload();
                  }}
                  style={{ minWidth: 170, height: 38, paddingTop: 6, paddingBottom: 6 }}
                  title="Alternar tenant"
                >
                  {profiles.length === 0 ? (
                    <option value={activeProfileId || profileId}>{activeProfileName || `Profile #${activeProfileId || profileId}`}</option>
                  ) : (
                    profiles.map((p: any) => <option key={String(p.id)} value={String(p.id)}>{p.name}</option>)
                  )}
                </select>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <div className="theme-toggle">
              <span className="label">Escuro</span>
              <button
                className={"switch " + (theme === "light" ? "on" : "")}
                role="switch"
                aria-checked={theme === "light"}
                onClick={() => {
                  const next = theme === "light" ? "dark" : "light";
                  setTheme(next);
                  applyTheme(next);
                }}
                title="Alternar tema"
              />
              <span className="label">Claro</span>
            </div>
            <button className="icon-btn" aria-label="Tema">
              <Icon name={theme === "light" ? "moon" : "sun"} />
            </button>
            <button className="icon-btn has-dot" aria-label="Notificações">
              <Icon name="bell" />
            </button>
            <div className="user-chip-top">
              <div className="user-avatar">{initials}</div>
              <div className="copy">
                <div className="tenant-name">{me?.name ?? me?.user?.name ?? profileName}</div>
                <div className="tenant-meta">{isAdmin ? "Owner" : "Operator"}</div>
              </div>
              <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Mais opções">
                <Icon name="chevron" />
              </button>
            </div>
          </div>
        </div>

        <div className="main">
          <div className="shell-inner">{children}</div>
        </div>
      </section>
    </div>
  );
}
