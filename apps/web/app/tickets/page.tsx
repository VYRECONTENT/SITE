"use client";

import { useEffect, useMemo, useState } from "react";
import PanelShell from "@/components/PanelShell";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ToastProvider";

type Me = {
  user: {
    id: string;
    email: string;
    roles: string[];
    profileId: string;
    operatorProfile?: {
      isGlobal?: boolean;
      canEditTickets?: boolean;
      canDeleteTickets?: boolean;
    } | null;
  };
};


type Ticket = {
  id: string;
  category: string;
  status: "OPEN" | "CLOSED";
  targetName: string;
  description?: string | null;

  usedAccount: string;
  usedAccountLabel?: string | null;

  initialAmount: any;
  finalAmount?: any | null;

  otherFeePercent?: any | null;
  coverLoss100?: boolean | null;
  myInvest?: any | null;
  theirInvest?: any | null;

  resultAmount?: any | null;
  grossResultAmount?: any | null;

  openedAt: string;
  closedAt?: string | null;
};

type Config = {
  accounts?: string[];
};

function asNumber(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseStrict(raw: any): number | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  // pt-BR friendly: aceita R$, espaços, milhar e vírgula decimal
  const normalized = s
    .replace(/\s+/g, "")
    .replace(/^R\$/i, "")
    .replace(/\./g, "")
    .replace(/,/g, ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function asMoney(v: any): string {
  const n = asNumber(v);
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}

function asPercentInput(fraction: any): string {
  // fraction is stored like 0.15
  const n = asNumber(fraction);
  return (n * 100).toFixed(2);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeSharedGrossPreview(params: {
  initialAmount: number;
  finalAmount: number;
  myInvest: number;
  theirInvest: number;
  otherFeePercent: number;
  coverLoss100: boolean;
}) {
  const { initialAmount, finalAmount, myInvest, theirInvest, otherFeePercent, coverLoss100 } = params;
  const totalInvest = myInvest + theirInvest;
  if (totalInvest <= 0) return round2(finalAmount - initialAmount);

  const profitTotal = finalAmount - totalInvest;
  const theirShare = totalInvest > 0 ? theirInvest / totalInvest : 0;
  const theirProfit = profitTotal * theirShare;
  const fee = theirProfit > 0 ? theirProfit * otherFeePercent : 0;
  const net = finalAmount - initialAmount;

  let gross = round2(profitTotal - theirProfit + fee);
  if (coverLoss100 && gross < net) gross = net;
  return gross;
}

function computeTicketNetPreview(t: {
  initialAmount: number;
  finalAmount: number;
  otherFeePercent?: number | null;
  myInvest?: number | null;
  theirInvest?: number | null;
  coverLoss100?: boolean | null;
}) {
  const baseNet = round2(t.finalAmount - t.initialAmount);
  if (
    t.otherFeePercent != null &&
    t.myInvest != null &&
    t.theirInvest != null &&
    Number.isFinite(t.otherFeePercent) &&
    Number.isFinite(t.myInvest) &&
    Number.isFinite(t.theirInvest) &&
    t.myInvest >= 0 &&
    t.theirInvest >= 0 &&
    t.myInvest + t.theirInvest > 0
  ) {
    return computeSharedGrossPreview({
      initialAmount: t.initialAmount,
      finalAmount: t.finalAmount,
      otherFeePercent: t.otherFeePercent,
      myInvest: t.myInvest,
      theirInvest: t.theirInvest,
      coverLoss100: !!t.coverLoss100,
    });
  }
  return baseNet;
}


const categories: { value: string; label: string }[] = [
  { value: "GIROS_GRATIS", label: "Giros grátis" },
  { value: "CASHBACK", label: "Cashback" },
  { value: "SUPERODD", label: "SuperOdd" },
  { value: "BUG", label: "Bug" },
  { value: "SUREBET", label: "SureBet" },
  { value: "TORNEIO", label: "Torneio" },
  { value: "OUTRO", label: "Outro" },
];

const statusFilterOptions: { value: "ALL" | "OPEN" | "CLOSED"; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "OPEN", label: "Abertos" },
  { value: "CLOSED", label: "Fechados" },
];

export default function TicketsPage() {
  const [me, setMe] = useState<Me | null>(null);

  const roles = me?.user?.roles || [];
  const isAdmin = roles.includes("ADMIN") || roles.includes("SUPERADMIN");
  const isGlobalOperator = !!me?.user?.operatorProfile?.isGlobal;
  const isIndividualOperator = roles.includes("OPERATOR") && !isAdmin && !isGlobalOperator;

  const canEditTickets =
    !!me?.user?.operatorProfile?.canEditTickets ||
    isAdmin;

  const canDeleteTickets =
    !!me?.user?.operatorProfile?.canDeleteTickets ||
    isAdmin;

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OPEN" | "CLOSED">("ALL");

  const [config, setConfig] = useState<Config | null>(null);
  const accounts = useMemo(() => {
  const list = (config?.accounts ?? [])
    .map((x) => String(x ?? "").trim())
    .filter(Boolean);

  if (isIndividualOperator) {
    return list.filter((x) => {
      const k = x.trim().toLowerCase();
      return k !== "outros" && k !== "outro";
    });
  }

  const base = list.length > 0 ? list : ["Perfil 1", "Perfil 2", "Perfil 3"];
  const hasOutros = base.some((x) => x.trim().toLowerCase() === "outros");
  return hasOutros ? base : [...base, "Outros"];
}, [config, isIndividualOperator]);

  const legacyAccountLabel = useMemo(() => {
    const a1 = accounts[0] ?? "Perfil 1";
    const a2 = accounts[1] ?? a1;
    const a3 = accounts[2] ?? a1;
    return {
      AMARO: a1,
      LUIZ: a2,
      ERIKA: a3,
    } as Record<string, string>;
  }, [accounts]);

  // Create form
  const [category, setCategory] = useState(categories[0].value);
  const [targetName, setTargetName] = useState("");
  const [description, setDescription] = useState("");
  const [initialAmount, setInitialAmount] = useState("");
  const [accountLabel, setAccountLabel] = useState<string>("");

  const [hasThirdParty, setHasThirdParty] = useState(false);
  const [otherFeePct, setOtherFeePct] = useState("15");
  const [coverLoss100, setCoverLoss100] = useState(false);
  const [myInvest, setMyInvest] = useState("");
  const [theirInvest, setTheirInvest] = useState("");

  // Fechamento inline (valor final por ticket)
  const [closeDraft, setCloseDraft] = useState<Record<string, string>>({});

  // Row editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<any>({});

  async function load() {
    try {
      const [m, c] = await Promise.all([apiFetch("/auth/me"), apiFetch("/config")]);
      setMe(m);
      setConfig(c);

      // ensure account default exists
      const list = (c?.accounts ?? []).filter(Boolean);
      if (list.length > 0) setAccountLabel(list[0]);
      else setAccountLabel("");

      const t = await apiFetch(statusFilter === "ALL" ? "/tickets" : `/tickets?status=${statusFilter}`);
      setTickets(t);
    } catch (e: any) {
      toast.error(e?.message || "Erro ao carregar");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  useEffect(() => {
    // keep defaults coherent
    if (!hasThirdParty) {
      setCoverLoss100(false);
      setOtherFeePct("0");
      setTheirInvest("0");
      setMyInvest(initialAmount);
    } else {
      // if turning on, prefill with sane defaults
      setOtherFeePct((p) => (p === "0" ? "15" : p));
      setMyInvest((v) => (v ? v : initialAmount));
      setTheirInvest((v) => (v ? v : "0"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasThirdParty]);

  useEffect(() => {
    if (!hasThirdParty) setMyInvest(initialAmount);
  }, [initialAmount, hasThirdParty]);

  async function createTicket() {
    try {
      if (!targetName.trim()) throw new Error("Informe o alvo/casa do ticket");
      const initParsed = parseStrict(initialAmount);
      if (initParsed == null || initParsed < 0) throw new Error("Informe um valor inicial válido");
      const init = initParsed;
      if (isIndividualOperator && accounts.length === 0) {
        throw new Error("Cadastre ao menos 1 perfil em Configurações antes de abrir tickets.");
      }
      if (!(accountLabel || "").trim()) throw new Error("Selecione um perfil/conta válido.");
      if (isIndividualOperator) {
        const normalizedLabel = (accountLabel || "").trim().toLowerCase();
        if (normalizedLabel === "outros" || normalizedLabel === "outro") {
          throw new Error("Operadores individuais não podem usar o perfil 'Outros'.");
        }
        if (!accounts.includes(accountLabel)) {
          throw new Error("Selecione um dos seus perfis cadastrados em Configurações.");
        }
      }

      let payload: any = {
        category,
        targetName: targetName.trim(),
        description: description.trim() || null,
        // dynamic accounts are stored in usedAccountLabel; we keep usedAccount=OUTROS internally.
        usedAccount: "OUTROS",
        usedAccountLabel: (accountLabel || "").trim() || null,
        initialAmount: init,
      };

      if (hasThirdParty) {
        const feeParsed = parseStrict(otherFeePct);
        const myParsed = parseStrict(myInvest || initialAmount);
        const theirParsed = parseStrict(theirInvest);
        if (feeParsed == null || feeParsed < 0) throw new Error("Informe uma taxa válida para o terceiro");
        if (myParsed == null || myParsed < 0) throw new Error("Informe seu aporte corretamente");
        if (theirParsed == null || theirParsed < 0) throw new Error("Informe o aporte do terceiro corretamente");
        payload = {
          ...payload,
          otherFeePercent: feeParsed / 100,
          coverLoss100: !!coverLoss100,
          myInvest: myParsed,
          theirInvest: theirParsed,
        };
      }

      await apiFetch("/tickets", { method: "POST", body: payload });
      toast.success("Ticket criado");

      // reset
      setTargetName("");
      setDescription("");
      setInitialAmount("");
      setHasThirdParty(false);

      await load();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao criar ticket");
    }
  }

  function beginEdit(t: Ticket) {
    setEditingId(t.id);
    setEditDraft({
      category: t.category,
      targetName: t.targetName,
      description: t.description ?? "",
      usedAccountLabel:
        (String(t.usedAccountLabel ?? "").trim() ||
          legacyAccountLabel[t.usedAccount] ||
          (t.usedAccount === "OUTROS" ? "Outros" : "")),
      initialAmount: String(asNumber(t.initialAmount)),
      finalAmount: t.finalAmount == null ? "" : String(asNumber(t.finalAmount)),
      hasThirdParty: t.otherFeePercent != null || t.myInvest != null || t.theirInvest != null || !!t.coverLoss100,
      otherFeePct: asPercentInput(t.otherFeePercent ?? 0),
      coverLoss100: !!t.coverLoss100,
      myInvest: t.myInvest == null ? "" : String(asNumber(t.myInvest)),
      theirInvest: t.theirInvest == null ? "" : String(asNumber(t.theirInvest)),
      status: t.status,
    });
  }

  async function saveEdit(id: string) {
    try {
      if (isIndividualOperator) {
        const selected = String(editDraft.usedAccountLabel ?? "").trim();
        const normalized = selected.toLowerCase();
        if (!selected) throw new Error("Selecione um perfil/conta válido.");
        if (normalized === "outros" || normalized === "outro") {
          throw new Error("Operadores individuais não podem usar o perfil 'Outros'.");
        }
        if (accounts.length > 0 && !accounts.includes(selected)) {
          throw new Error("Selecione um dos seus perfis cadastrados em Configurações.");
        }
      }

      const payload: any = {
        category: editDraft.category,
        targetName: (editDraft.targetName || "").trim(),
        description: (editDraft.description || "").trim() || null,
        usedAccount: "OUTROS",
        usedAccountLabel: (editDraft.usedAccountLabel || "").trim() || null,
        initialAmount: asNumber(editDraft.initialAmount),
        // finalAmount can be null when OPEN
        finalAmount: editDraft.finalAmount === "" ? null : asNumber(editDraft.finalAmount),
        otherFeePercent: editDraft.hasThirdParty ? asNumber(editDraft.otherFeePct) / 100 : null,
        coverLoss100: editDraft.hasThirdParty ? !!editDraft.coverLoss100 : false,
        myInvest: editDraft.hasThirdParty ? (editDraft.myInvest === "" ? null : asNumber(editDraft.myInvest)) : null,
        theirInvest: editDraft.hasThirdParty ? (editDraft.theirInvest === "" ? null : asNumber(editDraft.theirInvest)) : null,
        status: editDraft.status,
      };

      await apiFetch(`/tickets/${id}`, { method: "PATCH", body: payload });
      toast.success("Ticket atualizado");
      setEditingId(null);
      setEditDraft({});
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar");
    }
  }

  async function deleteTicket(id: string) {
    if (!confirm("Excluir este ticket?")) return;
    try {
      await apiFetch(`/tickets/${id}`, { method: "DELETE" });
      toast.success("Ticket excluído");
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao excluir");
    }
  }

  async function closeTicketInline(id: string) {
    try {
      const raw = String(closeDraft[id] ?? "").trim();
      const finalParsed = parseStrict(raw);
      if (finalParsed == null || finalParsed < 0) throw new Error("Informe o valor final");
      const final = finalParsed;
      await apiFetch(`/tickets/${id}/close`, { method: "POST", body: { finalAmount: final } });
      toast.success("Ticket fechado");
      setCloseDraft((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao fechar ticket");
    }
  }

  const totalOpen = useMemo(() => {
    return tickets
      .filter((t) => t.status === "OPEN")
      .reduce((acc, t) => acc + asNumber(t.initialAmount), 0);
  }, [tickets]);

  const totalNet = useMemo(() => {
    return tickets
      .filter((t) => t.status === "CLOSED")
      .reduce((acc, t) => acc + asNumber(t.resultAmount ?? 0), 0);
  }, [tickets]);

  return (
    <PanelShell me={me} title="Operações (Tickets)">
      <div className="space-y-4">
        <div className="card">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-lg font-semibold">Tickets</div>
              <div className="text-sm opacity-70">
                Abertos: <b>{asMoney(totalOpen)}</b> • Resultado líquido (fechados): <b>{asMoney(totalNet)}</b>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-sm opacity-70">Filtro</label>
              <select
                className="select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
              >
                {statusFilterOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="card space-y-3">
          <div className="text-sm font-semibold">Abrir novo ticket</div>

          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label className="label">Categoria</label>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Conta / Perfil</label>
              <select
                className="select"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                disabled={isIndividualOperator && accounts.length === 0}
              >
                {isIndividualOperator && accounts.length === 0 ? (
                  <option value="">Cadastre um perfil em Configurações</option>
                ) : (
                  accounts.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))
                )}
              </select>
              <div className="text-xs opacity-70 mt-1">
                {isIndividualOperator
                  ? "Defina seus perfis em Configurações. Operadores individuais não usam o perfil 'Outros'."
                  : "Defina/edite os perfis em Configurações."}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="label">Alvo / Casa</label>
              <input className="input" value={targetName} onChange={(e) => setTargetName(e.target.value)} />
            </div>

            <div>
              <label className="label">Valor inicial (R$)</label>
              <input
                className="input"
                inputMode="decimal"
                value={initialAmount}
                onChange={(e) => setInitialAmount(e.target.value)}
                placeholder="Ex: 200"
              />
            </div>

            <div className="md:col-span-2">
              <label className="label">Observações</label>
              <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <label className="flex items-center gap-2 text-sm">
              <input className="big-check" type="checkbox" checked={hasThirdParty} onChange={(e) => setHasThirdParty(e.target.checked)} />
              Operação com terceiro (dividir lucro/perda)
            </label>

            {hasThirdParty && (
              <div className="mt-3 grid md:grid-cols-4 gap-3">
                <div>
                  <label className="label">Taxa do terceiro (%)</label>
                  <input className="input" inputMode="decimal" value={otherFeePct} onChange={(e) => setOtherFeePct(e.target.value)} />
                  <div className="text-xs opacity-70 mt-1">
                    Ex.: 15 significa 15% (será aplicado no lucro e/ou na perda conforme regra do sistema).
                  </div>
                </div>

                <div className="md:col-span-3 flex items-end">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      className="big-check"
                      type="checkbox"
                      checked={coverLoss100}
                      onChange={(e) => setCoverLoss100(e.target.checked)}
                    />
                    Cobrir 100% das perdas (terceiro assume toda a perda)
                  </label>
                </div>

                <div>
                  <label className="label">Meu investimento (R$)</label>
                  <input className="input" inputMode="decimal" value={myInvest} onChange={(e) => setMyInvest(e.target.value)} />
                </div>

                <div>
                  <label className="label">Investimento do terceiro (R$)</label>
                  <input className="input" inputMode="decimal" value={theirInvest} onChange={(e) => setTheirInvest(e.target.value)} />
                </div>

                <div className="md:col-span-2 text-xs opacity-70 flex items-center">
                  Regra: a divisão do resultado é proporcional ao investimento (meuInvest / (meuInvest + theirInvest)).
                </div>
              </div>
            )}
          </div>

          <div>
            <button className="btn primary" onClick={createTicket}>
              Criar ticket
            </button>
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table className="table table-tickets">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Categoria</th>
                  <th>Conta</th>
                  <th>Alvo</th>
                  <th className="text-center">Inicial</th>
                  <th className="text-center">Final</th>
                  <th className="text-center">Líquido</th>
                  <th className="text-center">Data</th>
                  <th className="text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => {
                  const status = t.status as any;
                  const initial = asNumber(t.initialAmount);
                  const account =
                    (String(t.usedAccountLabel ?? "").trim() ||
                      legacyAccountLabel[t.usedAccount] ||
                      (t.usedAccount === "OUTROS" ? "Outros" : String(t.usedAccount))) as string;
                  const when = (status === "CLOSED" && t.closedAt ? t.closedAt : t.openedAt) as string;
                
                  const draftFinalRaw = status === "OPEN" ? String(closeDraft[t.id] ?? "") : "";
                   const draftFinalNum = status === "OPEN" ? parseStrict(draftFinalRaw) : null;
                
                  const net =
                    status === "CLOSED"
                      ? asNumber(
                          t.resultAmount ??
                            (t.finalAmount != null
                              ? computeTicketNetPreview({
                                  initialAmount: initial,
                                  finalAmount: asNumber(t.finalAmount),
                                  otherFeePercent: t.otherFeePercent != null ? asNumber(t.otherFeePercent) : null,
                                  myInvest: t.myInvest != null ? asNumber(t.myInvest) : null,
                                  theirInvest: t.theirInvest != null ? asNumber(t.theirInvest) : null,
                                  coverLoss100: !!t.coverLoss100,
                                })
                              : 0),
                        )
                      : draftFinalNum != null
                        ? computeTicketNetPreview({
                            initialAmount: initial,
                            finalAmount: draftFinalNum,
                            otherFeePercent: t.otherFeePercent != null ? asNumber(t.otherFeePercent) : null,
                            myInvest: t.myInvest != null ? asNumber(t.myInvest) : null,
                            theirInvest: t.theirInvest != null ? asNumber(t.theirInvest) : null,
                            coverLoss100: !!t.coverLoss100,
                          })
                        : 0;
                
                  const canClose = status === "OPEN" && draftFinalNum != null && draftFinalNum >= 0;
                  const netClass =
                    status === "OPEN" && draftFinalNum == null
                       ? "text-center opacity-60"
                      : `text-center ${asNumber(net) >= 0 ? "text-emerald-300" : "text-rose-300"}`;
                
                  return (
                    <tr key={t.id}>
                      <td>
                        <span className={`pill ${status === "OPEN" ? "open" : "closed"}`}>{status}</span>
                      </td>
                      <td>{categories.find((c) => c.value === t.category)?.label ?? t.category}</td>
                      <td>{account}</td>
                      <td className="max-w-[320px] truncate" title={t.targetName}>
                        {t.targetName}
                      </td>
                      <td className="text-center tabular-nums">{asMoney(initial)}</td>
                      <td className="text-center tabular-nums">
                        {status === "OPEN" ? (
                          <input
                            className="input inline-sm text-right"
                            inputMode="decimal"
                            value={closeDraft[t.id] ?? ""}
                            onChange={(e) => setCloseDraft((prev) => ({ ...prev, [t.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") closeTicketInline(t.id);
                            }}
                            placeholder="Ex: 350"
                          />
                        ) : t.finalAmount == null ? (
                          "—"
                        ) : (
                          asMoney(t.finalAmount)
                        )}
                      </td>
                      <td className={netClass}>{status === "OPEN" && draftFinalNum == null ? "—" : asMoney(net)}</td>
                      <td className="text-xs opacity-70 text-center whitespace-nowrap">{new Date(when).toLocaleString("pt-BR")}</td>
                      <td className="whitespace-nowrap">
                        <div className="flex justify-center gap-2">
                          {status === "OPEN" && (
                            <button
                              className="btn primary"
                              disabled={!canClose}
                              title={!canClose ? "Informe o valor final na coluna 'Final'" : "Fechar ticket"}
                              onClick={() => closeTicketInline(t.id)}
                            >
                              Fechar
                            </button>
                          )}
                          {canEditTickets && (
                          <button className="btn ghost" onClick={() => beginEdit(t)}>
                            Editar
                          </button>
                          )}
                          {canDeleteTickets && (
                          <button className="btn danger" onClick={() => deleteTicket(t.id)}>
                            Excluir
                          </button>
                        )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {editingId && (
          <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4">
            <div className="card w-full max-w-2xl">
              <div className="flex items-center justify-between gap-3">
                <div className="text-lg font-semibold">Editar ticket</div>
                <button
                  className="btn ghost"
                  onClick={() => {
                    setEditingId(null);
                    setEditDraft({});
                  }}
                >
                  Fechar
                </button>
              </div>
        
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
                <div>
                  <label className="help">Status</label>
                  <select
                    className="select"
                    value={editDraft.status ?? "OPEN"}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, status: e.target.value }))}
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </div>
        
                <div>
                  <label className="help">Categoria</label>
                  <select
                    className="select"
                    value={editDraft.category ?? categories[0].value}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, category: e.target.value }))}
                  >
                    {categories.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
        
                <div>
                  <label className="help">Conta / Perfil</label>
                  <select
                    className="select"
                    value={editDraft.usedAccountLabel ?? accounts[0] ?? ""}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, usedAccountLabel: e.target.value }))}
                  >
                    {isIndividualOperator && accounts.length === 0 ? (
                      <option value="">Cadastre um perfil em Configurações</option>
                    ) : (
                      <>
                        {editDraft.usedAccountLabel &&
                          !accounts.includes(editDraft.usedAccountLabel) && (
                            <option value={editDraft.usedAccountLabel}>{editDraft.usedAccountLabel}</option>
                          )}
                        {accounts.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
        
                <div>
                  <label className="help">Valor inicial (R$)</label>
                  <input
                    className="input text-right"
                    inputMode="decimal"
                    value={editDraft.initialAmount ?? ""}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, initialAmount: e.target.value }))}
                  />
                </div>
        
                <div>
                  <label className="help">Valor final (R$)</label>
                  <input
                    className="input text-right"
                    inputMode="decimal"
                    value={editDraft.finalAmount ?? ""}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, finalAmount: e.target.value }))}
                    placeholder="Deixe vazio para manter em aberto"
                  />
                </div>
        
                <div className="md:col-span-2 border-t border-white/10 pt-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      className="big-check"
                      type="checkbox"
                      checked={!!editDraft.hasThirdParty}
                      onChange={(e) =>
                        setEditDraft((d: any) => ({
                          ...d,
                          hasThirdParty: e.target.checked,
                          otherFeePct: e.target.checked ? (d.otherFeePct ?? "15") : "0",
                          coverLoss100: e.target.checked ? !!d.coverLoss100 : false,
                          myInvest: e.target.checked ? (d.myInvest ?? d.initialAmount ?? "") : "",
                          theirInvest: e.target.checked ? (d.theirInvest ?? "0") : "",
                        }))
                      }
                    />
                    Operação com terceiro (dividir lucro/perda)
                  </label>

                  {!!editDraft.hasThirdParty && (
                    <div className="mt-3 grid md:grid-cols-4 gap-3">
                      <div>
                        <label className="help">Taxa do terceiro (%)</label>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={editDraft.otherFeePct ?? "15"}
                          onChange={(e) => setEditDraft((d: any) => ({ ...d, otherFeePct: e.target.value }))}
                        />
                      </div>

                      <div className="md:col-span-3 flex items-end">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            className="big-check"
                            type="checkbox"
                            checked={!!editDraft.coverLoss100}
                            onChange={(e) => setEditDraft((d: any) => ({ ...d, coverLoss100: e.target.checked }))}
                          />
                          Cobrir 100% das perdas (terceiro assume toda a perda)
                        </label>
                      </div>

                      <div>
                        <label className="help">Meu investimento (R$)</label>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={editDraft.myInvest ?? ""}
                          onChange={(e) => setEditDraft((d: any) => ({ ...d, myInvest: e.target.value }))}
                        />
                      </div>

                      <div>
                        <label className="help">Investimento do terceiro (R$)</label>
                        <input
                          className="input"
                          inputMode="decimal"
                          value={editDraft.theirInvest ?? ""}
                          onChange={(e) => setEditDraft((d: any) => ({ ...d, theirInvest: e.target.value }))}
                        />
                      </div>

                      <div className="md:col-span-2 text-xs opacity-70 flex items-center">
                        Regra: a divisão do resultado é proporcional ao investimento (meuInvest / (meuInvest + theirInvest)).
                      </div>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="help">Alvo / Casa</label>
                  <input
                    className="input"
                    value={editDraft.targetName ?? ""}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, targetName: e.target.value }))}
                  />
                </div>
        
                <div className="md:col-span-2">
                  <label className="help">Observações</label>
                  <textarea
                    className="textarea"
                    value={editDraft.description ?? ""}
                    onChange={(e) => setEditDraft((d: any) => ({ ...d, description: e.target.value }))}
                    placeholder="Observações"
                  />
                </div>
              </div>
        
              <div className="flex justify-end gap-2 mt-4">
                <button
                  className="btn ghost"
                  onClick={() => {
                    setEditingId(null);
                    setEditDraft({});
                  }}
                >
                  Cancelar
                </button>
                <button className="btn primary" onClick={() => saveEdit(editingId as string)}>
                  Salvar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PanelShell>
  );
}
