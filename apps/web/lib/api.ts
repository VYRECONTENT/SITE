import { getAccessToken, clearSession, setAccessToken } from "@/lib/auth";

const RAW_API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").trim();

function getApiBase(): string {
  // 1) Se o usuário definiu um base explícito, respeita.
  // - http(s)://...  (direto)
  // - /api           (para reverse proxy)
  const v = RAW_API_BASE;
  const isAuto = !v || v.toUpperCase() === "AUTO";

  if (!isAuto) {
    if (typeof window !== "undefined") {
      if (v.startsWith("http://") || v.startsWith("https://")) return v;
      if (v.startsWith("/")) return `${window.location.origin}${v}`;
    }
    return v;
  }

  // 2) AUTO: assume mesmo host e porta 3001 para a API.
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:3001`;
  }
  return "http://localhost:3001";
}

export type ApiFetchOptions = Omit<RequestInit, "body"> & {
  // Permite passar objeto direto; aqui a gente serializa como JSON automaticamente.
  body?: any;
};

function normalizeBody(body: any, headers: Record<string, string>): BodyInit | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "string") return body;

  // Tipos já aceitos pelo fetch
  if (typeof FormData !== "undefined" && body instanceof FormData) return body;
  if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) return body;
  if (typeof Blob !== "undefined" && body instanceof Blob) return body;
  if (typeof ArrayBuffer !== "undefined" && body instanceof ArrayBuffer) return body;
  if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(body)) return body as unknown as BodyInit;

  // Default: JSON
  if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
  return JSON.stringify(body);
}

export async function apiFetch(path: string, opts: ApiFetchOptions = {}) {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as any),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  // Switch-tenant (apenas SUPERADMIN no backend). Para usuários comuns, o header é ignorado.
  if (typeof window !== "undefined") {
    const activeProfileId = localStorage.getItem("activeProfileId");
    if (activeProfileId) headers["X-Profile-Id"] = activeProfileId;
  }

  const API_BASE = getApiBase();

  const body = normalizeBody(opts.body, headers);
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers, body, cache: "no-store" });

  // tenta refresh simples se 401 e tiver refreshToken
  if (res.status === 401 && typeof window !== "undefined") {
    const refreshToken = localStorage.getItem("refreshToken");
    if (refreshToken) {
      const r = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (r.ok) {
        const data = await r.json();
        setAccessToken(data.accessToken);
        localStorage.setItem("refreshToken", data.refreshToken);
        return apiFetch(path, opts);
      } else {
        clearSession();
        throw new Error("Sessão expirada");
      }
    }
  }

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(txt || `HTTP ${res.status}`);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res.text();
}
