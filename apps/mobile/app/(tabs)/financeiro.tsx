import { PermanentDeleteAction } from "@/components/PermanentDeleteAction";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { FinanceLinkFields, type FinanceCaseOption } from "@/components/FinanceLinkFields";
import { HonorariumPlanCard, type HonorariumPlanCardData } from "@/components/HonorariumPlanCard";
import { TourAnchor } from "@/TourAnchors";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Platform, StyleSheet, Text, useWindowDimensions, View, type TextInputInstance, type ViewInstance } from "react-native";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { FormDrawer } from "@/components/FormDrawer";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { DateField } from "@/components/DateField";
import { amountToReceive, financialEntries, formatMoney } from "@/demo";
import { useAuth } from "@/auth";
import { useWorkData, type FinancialSummary } from "@/work-api";
import { colors, desktopWidth, styles } from "@/theme";
import { dateInputToIso, isoDateToInput } from "@/zoned-time";
import { formatCentsInput, parseMoneyInput } from "@/money";
import { projectHonorariumInstallments, todayInSaoPaulo } from "@/financial-projection";
import { useLinkSearch } from "@/use-link-search";
import { normalizeWorkspaceSearch } from "@/search";
import { useWorkspaceSearchNavigation } from "@/WorkspaceSearchNavigation";

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? match[3] + "/" + match[2] + "/" + match[1] : value;
}

function dueLabel(dueOn: string | null | undefined, today: string) {
  if (!dueOn) return "Sem vencimento informado";
  if (dueOn < today) return "Vencida em " + formatDate(dueOn);
  if (dueOn === today) return "Vence hoje";
  return "Vence em " + formatDate(dueOn);
}

export default function FinanceScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ quick?: string | string[]; outstanding?: string; entryId?: string | string[]; clientId?: string | string[]; caseId?: string | string[] }>();
  const quickAction = Array.isArray(params.quick) ? params.quick[0] : params.quick;
  const entryId = firstParam(params.entryId);
  const scopedClientId = firstParam(params.clientId);
  const scopedCaseId = firstParam(params.caseId);
  const hasQuickAction = quickAction === "income" || quickAction === "expense";
  const { searchQueries, setSearchQuery, financeStatus: statusFilter, setFinanceStatus: setStatusFilter } = useWorkspaceSearchNavigation();
  const outstanding = params.outstanding === "income" || params.outstanding === "expense" ? params.outstanding : null;
  const filterOutstanding = (type: "income" | "expense" | undefined) => {
    setStatusFilter(type ? "planned" : "all");
    setSearchQuery("finance", "");
    router.setParams({ outstanding: type, entryId: undefined });
  };
  const searchQuery = searchQueries.finance;
  const normalizedSearch = normalizeWorkspaceSearch(searchQuery);
  const descriptionInput = useRef<TextInputInstance>(null);
  const amountInput = useRef<TextInputInstance>(null);
  const dueDateInput = useRef<TextInputInstance>(null);
  const entryFormTrigger = useRef<ViewInstance>(null);
  const { width } = useWindowDimensions();
  const { demoMode } = useAuth();
  const api = useWorkData();
  const financeSessionReady = Boolean(api.sessionInfo);
  const financeSessionTenantId = api.sessionInfo?.tenant.id;
  const canManageFinance = api.canManageFinance;
  const loadFinancialEntries = api.loadFinancialEntries;
  const loadFinancialSummary = api.loadFinancialSummary;
  const { loadCourtCase, fetchRecord } = api;
  const loadHonorariumPlans = api.loadHonorariumPlans;
  const hasLoadedWorkspace = financeSessionReady;
  const initialWorkspaceLoad = api.loading && !hasLoadedWorkspace;
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [category, setCategory] = useState("");
  const [linkedClientId, setLinkedClientId] = useState<string | null>(scopedClientId ?? null);
  const [linkedCaseId, setLinkedCaseId] = useState<string | null>(scopedCaseId ?? null);
  const [formDraftActive, setFormDraftActive] = useState(false);
  const [linkNotice, setLinkNotice] = useState("");
  const [entryMode, setEntryMode] = useState<"general" | "honorarium_plan">("general");
  const [installmentCountInput, setInstallmentCountInput] = useState("6");
  const [firstInstallmentDueOn, setFirstInstallmentDueOn] = useState("");
  const [entryAmountInput, setEntryAmountInput] = useState("");
  const [entryStatus, setEntryStatus] = useState<"planned" | "paid">("planned");
  const [entryDueOn, setEntryDueOn] = useState("");
  const [entryReceivedOn, setEntryReceivedOn] = useState("");
  const [planPreview, setPlanPreview] = useState<ReturnType<typeof projectHonorariumInstallments> | null>(null);
  const [planIdempotencyKey, setPlanIdempotencyKey] = useState<string | null>(null);
  const [extraCase, setExtraCase] = useState<typeof api.courtCases[number]>();
  const financeCourtCases = useMemo(() => extraCase && extraCase.tenantId === financeSessionTenantId
    && !api.courtCases.some(item => item.id === extraCase.id) ? [extraCase, ...api.courtCases] : api.courtCases,
  [extraCase, financeSessionTenantId, api.courtCases]);
  const links = useLinkSearch(api.clients, api.matters, financeCourtCases);
  const [caseRetry, setCaseRetry] = useState(0);
  const [financeCourtCasesIssue, setFinanceCourtCasesIssue] = useState("");
  const [loadedHonorariumPlans, setLoadedHonorariumPlans] = useState<HonorariumPlanCardData[]>([]);
  const [honorariumPlansLoading, setHonorariumPlansLoading] = useState(false);
  const [honorariumPlansIssue, setHonorariumPlansIssue] = useState("");
  const [financialSummaryResult, setFinancialSummaryResult] = useState<{ key: string; data: FinancialSummary | null; issue: string } | null>(null);
  const [financialSummaryRetry, setFinancialSummaryRetry] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const quickScope = hasQuickAction ? JSON.stringify([quickAction, scopedClientId, scopedCaseId]) : undefined;
  const initialQuickKind = quickAction === "expense" ? "expense" : "income";
  const [kindSelection, setKindSelection] = useState<{ route: string | undefined; kind: "income" | "expense"; resumedDraft: boolean }>(
    () => ({ route: undefined, kind: initialQuickKind, resumedDraft: false }),
  );
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingEntryVersion, setEditingEntryVersion] = useState<string | null>(null);
  const [formNavigationVersion, setFormNavigationVersion] = useState(0);
  const [formIssue, setFormIssue] = useState("");
  const [amountIssue, setAmountIssue] = useState("");
  const [dueDateIssue, setDueDateIssue] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [entryMessages, setEntryMessages] = useState<Record<string, string>>({});
  const [payment, setPayment] = useState<{ id: string; version: string } | null>(null);
  const [pendingCancellationEntryId, setPendingCancellationEntryId] = useState<string | null>(null);
  const [statusSavingEntryId, setStatusSavingEntryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const hasFinancialDraft = Boolean(editingEntryId || description.trim() || amount.trim() || dueOn.trim() || category.trim()
    || entryAmountInput.trim() || entryDueOn.trim() || entryReceivedOn.trim()
    || (formDraftActive && (linkedClientId || linkedCaseId || entryMode === "honorarium_plan" || firstInstallmentDueOn.trim() || installmentCountInput !== "6")));
  if (kindSelection.route !== quickScope) {
    if (hasQuickAction && !hasFinancialDraft) {
      const source = financeCourtCases.find(c => c.id === scopedCaseId);
      const payer = source?.clientId ?? api.matters.find(m => m.id === source?.matterId)?.client?.id;
      setLinkedClientId(scopedClientId ?? payer ?? null);
      setLinkedCaseId(scopedCaseId ?? null);
      setFormDraftActive(true);
    }
    setKindSelection({
      route: quickScope,
      kind: hasFinancialDraft ? kindSelection.kind : initialQuickKind,
      resumedDraft: hasQuickAction && hasFinancialDraft,
    });
  }
  const kind = kindSelection.kind;
  const setKind = (value: "income" | "expense") => {
    setKindSelection((current) => ({ ...current, kind: value }));
    if (value === "expense") { setEntryMode("general"); setPlanPreview(null); setPlanIdempotencyKey(null); }
  };
  const isFormOpen = formOpen || hasQuickAction;
  const targetId = isFormOpen ? linkedCaseId : scopedCaseId;
  const missingId = canManageFinance && targetId && !financeCourtCases.some(item => item.id === targetId) ? targetId : null;
  const financeCourtCasesLoading = Boolean(missingId && !financeCourtCasesIssue);
  useEffect(() => {
    if (demoMode || !financeSessionReady || !missingId) return;
    let active = true;
    void loadCourtCase(missingId).then(async item => {
      if (!active) return;
      if (isFormOpen && item.clientId && !api.clients.some(client => client.id === item.clientId)) {
        await fetchRecord("client", item.clientId);
      }
      if (!active) return;
      setExtraCase(item);
      setFinanceCourtCasesIssue("");
      if (isFormOpen && !editingEntryId && item.clientId && !linkedClientId) {
        setLinkedClientId(item.clientId);
        setLinkNotice("O cliente principal deste processo foi preenchido para conferência.");
      }
    }).catch(() => {
      if (active) setFinanceCourtCasesIssue("Não foi possível conferir o processo selecionado.");
    });
    return () => { active = false; };
  }, [demoMode, financeSessionReady, missingId, caseRetry, loadCourtCase, fetchRecord, api.clients, isFormOpen, editingEntryId, linkedClientId]);
  useEffect(() => {
    if (demoMode || !isFormOpen || Platform.OS === "web") return;
    const frame = requestAnimationFrame(() => descriptionInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [demoMode, isFormOpen, quickAction]);
  const clearQuickAction = () => {
    if (hasQuickAction) router.setParams({ quick: undefined });
  };
  const openForm = () => {
    if (!hasFinancialDraft) {
      const scopedCase = financeCourtCases.find((courtCase) => courtCase.id === scopedCaseId);
      const scopedCaseMatter = scopedCase?.matterId ? api.matters.find((matter) => matter.id === scopedCase.matterId) : null;
      setLinkedClientId(scopedClientId ?? scopedCase?.clientId ?? scopedCaseMatter?.client?.id ?? null);
      setLinkedCaseId(scopedCaseId ?? null);
      setEntryMode("general");
      setPlanPreview(null); setPlanIdempotencyKey(null);
      setFormDraftActive(true);
    }
    setFormOpen(true);
    setFormIssue("");
    setNoticeMessage("");
    setFormNavigationVersion((version) => version + 1);
  };
  const closeForm = () => {
    setFormOpen(false);
    setFormIssue("");
    clearQuickAction();
  };
  const resetForm = () => {
    setDescription(""); setAmount(""); setDueOn(""); setCategory(""); setKind("income"); setEditingEntryId(null); setEditingEntryVersion(null);
    setLinkedClientId(scopedClientId ?? null); setLinkedCaseId(scopedCaseId ?? null); setFormDraftActive(false); setLinkNotice("");
    setEntryMode("general"); setInstallmentCountInput("6"); setFirstInstallmentDueOn(""); setEntryAmountInput("");
    setEntryStatus("planned"); setEntryDueOn(""); setEntryReceivedOn(""); setPlanPreview(null); setPlanIdempotencyKey(null);
    setConfirmDiscard(false); setAmountIssue(""); setDueDateIssue(""); setFormIssue("");
  };
  const changeEntryStatus = (entryId: string, status: "paid" | "cancelled", expectedUpdatedAt: string) => {
    if (statusSavingEntryId) return;
    setStatusSavingEntryId(entryId);
    setEntryMessages((current) => ({ ...current, [entryId]: "" }));
    void api.setFinancialStatus(entryId, status, expectedUpdatedAt)
      .then(() => {
        setEntryMessages((current) => ({
          ...current,
          [entryId]: status === "cancelled" ? "Lançamento cancelado." : "Lançamento atualizado.",
        }));
        setPendingCancellationEntryId(null); setPayment(null);
      }, (error: unknown) => {
        setEntryMessages((current) => ({
          ...current,
          [entryId]: error instanceof Error ? error.message : "Não foi possível atualizar o lançamento.",
        }));
      })
      .finally(() => setStatusSavingEntryId(null));
  };
  const saveEntry = () => {
    const amountCents = parseMoneyInput(amount);
    const normalizedDueOn = dueOn.trim() ? dateInputToIso(dueOn) : null;
    const validDueOn = !dueOn.trim() || normalizedDueOn !== null;
    if (!description.trim() || saving) {
      setFormIssue("Informe uma descrição para o lançamento."); return;
    }
    if (amountCents === null) {
      setAmountIssue("Informe um valor maior que zero, como 1.250,00, com até duas casas decimais."); amountInput.current?.focus(); return;
    }
    setAmountIssue("");
    if (!validDueOn) {
      setDueDateIssue("Informe uma data válida ou deixe o vencimento em branco."); dueDateInput.current?.focus(); return;
    }
    setDueDateIssue("");
    if (editingEntryId && !api.financialEntries.some((entry) => entry.id === editingEntryId && entry.status === "planned")) {
      setFormIssue("Esse lançamento não está mais previsto. Atualize a lista antes de editar."); return;
    }
    if (editingEntryId && !editingEntryVersion) { setFormIssue("Feche e abra novamente esta edição para conferir a versão atual."); return; }
    const selectedCase = financeCourtCases.find((courtCase) => courtCase.id === linkedCaseId);
    const selectedCaseClientId = selectedCase?.clientId ?? (selectedCase?.matterId ? api.matters.find((matter) => matter.id === selectedCase.matterId)?.client?.id ?? null : null);
    if (linkedCaseId && linkedClientId && selectedCaseClientId && selectedCaseClientId !== linkedClientId) {
      setFormIssue("O cliente selecionado não corresponde ao processo. Revise os vínculos antes de salvar."); return;
    }
    setSaving(true); setFormIssue(""); setNoticeMessage("");
    const payload = { description, amountCents, kind, dueOn: normalizedDueOn || null, category: category.trim() || null,
      clientId: api.canManageFinance ? linkedClientId : null, caseId: api.canManageFinance ? linkedCaseId : null,
      matterId: api.canManageFinance ? selectedCase?.matterId ?? null : null };
    const wasEditing = Boolean(editingEntryId);
    const operation = editingEntryId && editingEntryVersion
      ? api.updateFinancialEntry(editingEntryId, payload, editingEntryVersion)
      : api.createFinancialEntry(payload);
    void operation.then(() => {
      resetForm(); setFormOpen(false); clearQuickAction();
      if (entryId && !wasEditing) filterOutstanding(undefined);
      setNoticeMessage(wasEditing ? "Alterações salvas." : "Lançamento salvo.");
    }, (error: unknown) => setFormIssue(error instanceof Error ? error.message : "Não foi possível salvar o lançamento."))
      .finally(() => setSaving(false));
  };
  const createPlanIdempotencyKey = () => `honorarium-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const readHonorariumPlanInput = () => {
    const amountCents = parseMoneyInput(amount);
    const parsedEntryCents = entryAmountInput.trim() ? parseMoneyInput(entryAmountInput) : 0;
    const count = Number(installmentCountInput);
    const firstDueIso = dateInputToIso(firstInstallmentDueOn);
    const normalizedEntryDueOn = entryDueOn.trim() ? dateInputToIso(entryDueOn) : null;
    const normalizedEntryReceivedOn = entryStatus === "paid" ? dateInputToIso(entryReceivedOn) : null;
    if (!linkedClientId) { setFormIssue("Selecione o cliente que pagará os honorários."); return; }
    if (!description.trim()) { setFormIssue("Informe a descrição dos honorários."); return; }
    if (amountCents === null) { setFormIssue("Informe um total maior que zero, com até duas casas decimais."); amountInput.current?.focus(); return; }
    if (entryAmountInput.trim() && parsedEntryCents === null) { setFormIssue("Informe uma entrada maior que zero, com até duas casas decimais, ou deixe o campo vazio."); return; }
    const entryCents = parsedEntryCents ?? 0;
    if (entryCents >= amountCents) { setFormIssue("A entrada precisa ser menor que o valor total, para restar saldo nas parcelas."); return; }
    if (!Number.isInteger(count) || count < 1 || count > 36 || amountCents - entryCents < count) {
      setFormIssue("Use de 1 a 36 parcelas positivas. O saldo após a entrada precisa cobrir ao menos um centavo por parcela."); return;
    }
    if (!firstDueIso) { setFormIssue("Informe o primeiro vencimento em uma data civil válida."); return; }
    if (entryDueOn.trim() && !normalizedEntryDueOn) { setFormIssue("Informe um vencimento válido para a entrada ou deixe o campo vazio."); return; }
    if (entryCents > 0 && entryStatus === "paid" && !normalizedEntryReceivedOn) { setFormIssue("Informe a data em que a entrada foi recebida."); return; }
    if (entryCents === 0 && entryStatus === "paid") { setFormIssue("Informe o valor da entrada antes de marcar como recebida."); return; }
    if (entryStatus === "planned" && entryReceivedOn.trim()) { setFormIssue("A data recebida só se aplica a uma entrada já recebida."); return; }
    return { amountCents, entryCents, entryStatus, entryDueOn: normalizedEntryDueOn, entryReceivedOn: normalizedEntryReceivedOn, count, firstDueIso };
  };
  const openPlanPreview = () => {
    const input = readHonorariumPlanInput();
    if (!input) return;
    const selectedCase = financeCourtCases.find((courtCase) => courtCase.id === linkedCaseId);
    const selectedCaseClientId = selectedCase?.clientId ?? (selectedCase?.matterId ? api.matters.find((matter) => matter.id === selectedCase.matterId)?.client?.id ?? null : null);
    if (linkedCaseId && selectedCaseClientId !== linkedClientId) { setFormIssue("O processo precisa estar vinculado ao cliente pagador selecionado."); return; }
    try {
      const projection = projectHonorariumInstallments(input.amountCents - input.entryCents, input.count, input.firstDueIso);
      setPlanPreview(projection);
      setPlanIdempotencyKey((current) => current ?? createPlanIdempotencyKey());
      setFormIssue("");
    } catch {
      setFormIssue("Não foi possível projetar as parcelas. Confira o total, a quantidade e a data.");
    }
  };
  const saveHonorariumPlan = () => {
    if (!planPreview || !planIdempotencyKey || !linkedClientId || saving) return;
    const input = readHonorariumPlanInput();
    if (!input) {
      setFormIssue("A prévia ficou desatualizada. Volte e confira os campos antes de confirmar."); return;
    }
    const selectedCase = financeCourtCases.find((courtCase) => courtCase.id === linkedCaseId);
    const selectedCaseClientId = selectedCase?.clientId ?? (selectedCase?.matterId ? api.matters.find((matter) => matter.id === selectedCase.matterId)?.client?.id ?? null : null);
    if (linkedCaseId && selectedCaseClientId !== linkedClientId) { setFormIssue("O vínculo do processo mudou. Atualize e confira a prévia novamente."); return; }
    let confirmedProjection: ReturnType<typeof projectHonorariumInstallments>;
    try { confirmedProjection = projectHonorariumInstallments(input.amountCents - input.entryCents, input.count, input.firstDueIso); }
    catch { setFormIssue("Não foi possível recalcular a prévia. Volte e confira os campos antes de confirmar."); return; }
    if (JSON.stringify(confirmedProjection) !== JSON.stringify(planPreview)) {
      setPlanPreview(confirmedProjection);
      setFormIssue("A prévia foi atualizada com os campos válidos. Confira as parcelas antes de confirmar novamente.");
      return;
    }
    setSaving(true); setFormIssue(""); setNoticeMessage("");
    void api.createHonorariumPlan({ clientId: linkedClientId, caseId: linkedCaseId, description: description.trim(), totalCents: input.amountCents,
      entryCents: input.entryCents, entryStatus: input.entryStatus, entryDueOn: input.entryDueOn, entryReceivedOn: input.entryReceivedOn,
      installmentCount: input.count, firstDueOn: input.firstDueIso, idempotencyKey: planIdempotencyKey })
      .then(plan => {
        setLoadedHonorariumPlans(current => [plan, ...current.filter(item => item.id !== plan.id)]);
        resetForm(); setFormOpen(false); clearQuickAction();
        if (entryId) filterOutstanding(undefined);
        const entryNotice = input.entryCents > 0
          ? ` · Entrada de ${formatMoney(input.entryCents)} ${input.entryStatus === "paid" ? `recebida em ${formatDate(input.entryReceivedOn ?? "")}` : "em aberto"}`
          : "";
        setNoticeMessage(`Plano de honorários confirmado. ${input.count} ${input.count === 1 ? "parcela criada" : "parcelas criadas"} · primeiro vencimento em ${formatDate(input.firstDueIso)}${entryNotice}.`);
      }, (error: unknown) => setFormIssue(error instanceof Error ? error.message : "Não foi possível salvar o plano de honorários."))
      .finally(() => setSaving(false));
  };
  const updateHonorariumStatus = async (entryId: string, status: "planned" | "paid" | "cancelled", expectedUpdatedAt: string) => {
    await api.setFinancialStatus(entryId, status, expectedUpdatedAt);
    try { setLoadedHonorariumPlans(await api.loadHonorariumPlans({ clientId: scopedClientId, caseId: scopedCaseId })); }
    catch { setHonorariumPlansIssue("A baixa foi atualizada. O resumo não carregou agora; atualize o Financeiro para conferir os totais."); }
  };
  const updateHonorariumDueOn = async (entryId: string, input: { dueOn: string }, expectedUpdatedAt: string) => {
    const updatedPlan = await api.updateHonorariumInstallment(entryId, input, expectedUpdatedAt);
    setLoadedHonorariumPlans((items) => items.map((item) => item.id === updatedPlan.id ? updatedPlan : item));
  };
  const updateHonorariumDownPayment = async (planId: string, input: { status?: "planned" | "paid" | "cancelled"; dueOn?: string | null; receivedOn?: string | null }, expectedUpdatedAt: string) => {
    await api.updateHonorariumDownPayment(planId, input, expectedUpdatedAt);
    try { setLoadedHonorariumPlans(await api.loadHonorariumPlans({ clientId: scopedClientId, caseId: scopedCaseId })); }
    catch { setHonorariumPlansIssue("A entrada foi atualizada, mas o resumo não carregou agora. Atualize o Financeiro para conferir os totais."); }
  };
  useEffect(() => {
    if (entryId || demoMode || !canManageFinance || !financeSessionReady) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setHonorariumPlansLoading(true);
      setHonorariumPlansIssue("");
      try {
        const items = await loadHonorariumPlans({ clientId: scopedClientId, caseId: scopedCaseId });
        if (active) setLoadedHonorariumPlans(items);
      } catch (error) {
        if (active) setHonorariumPlansIssue(error instanceof Error ? error.message : "Não foi possível carregar os planos de honorários.");
      } finally {
        if (active) setHonorariumPlansLoading(false);
      }
    });
    return () => { active = false; };
  }, [canManageFinance, demoMode, financeSessionReady, financeSessionTenantId, loadHonorariumPlans, scopedCaseId, scopedClientId, entryId]);
  useEffect(() => {
    if (demoMode || !financeSessionReady || (!entryId && !scopedClientId && !scopedCaseId)) return;
    void loadFinancialEntries({ clientId: scopedClientId, caseId: scopedCaseId, entryId });
  }, [demoMode, financeSessionReady, financeSessionTenantId, loadFinancialEntries, scopedCaseId, scopedClientId, entryId]);
  const financialSummaryKey = `${financeSessionTenantId ?? ""}:${scopedClientId ?? ""}:${scopedCaseId ?? ""}`;
  useEffect(() => {
    if (entryId || demoMode || !financeSessionReady) return;
    let active = true;
    void loadFinancialSummary({ clientId: scopedClientId, caseId: scopedCaseId }).then((data) => {
      if (active) setFinancialSummaryResult({ key: financialSummaryKey, data, issue: "" });
    }, (error: unknown) => {
      if (active) setFinancialSummaryResult({ key: financialSummaryKey, data: null,
        issue: error instanceof Error ? error.message : "Não foi possível calcular os totais financeiros." });
    });
    return () => { active = false; };
  }, [api.financialRevision, demoMode, financialSummaryKey, financeSessionReady, financialSummaryRetry, loadFinancialSummary, scopedCaseId, scopedClientId, entryId]);
  if (!demoMode) {
    const summaryResult = financialSummaryResult?.key === financialSummaryKey ? financialSummaryResult : null;
    const financialSummary = summaryResult?.data ?? null;
    const financialSummaryLoading = !summaryResult;
    const financialSummaryIssue = summaryResult?.issue ?? "";
    const scopedEntries = api.financialEntries.filter((entry) => (!scopedClientId || entry.clientId === scopedClientId)
      && (!scopedCaseId || entry.caseId === scopedCaseId));
    const searchedEntries = scopedEntries.filter((entry) => entryId ? entry.id === entryId :
      (outstanding ? entry.kind === outstanding && entry.status === "planned" : statusFilter === "all" || entry.status === statusFilter) && (!normalizedSearch || links.financeKey(entry).includes(normalizedSearch)));
    const plannedIncomeCents = financialSummary?.plannedIncomeCents ?? 0;
    const plannedExpenseCents = financialSummary?.plannedExpenseCents ?? 0;
    const plannedBalanceCents = plannedIncomeCents - plannedExpenseCents;
    const today = todayInSaoPaulo();
    const hasDraft = hasFinancialDraft;
    const financeCaseCatalog = api.canManageFinance ? financeCourtCases : [];
    const toFinanceCaseOption = (courtCase: typeof api.courtCases[number]): FinanceCaseOption => {
      const matter = courtCase.matterId ? api.matters.find((item) => item.id === courtCase.matterId) : null;
      const caseLabel = courtCase.label?.trim() || courtCase.caseNumber?.trim() || `${courtCase.courtName}${courtCase.jurisdiction ? ` · ${courtCase.jurisdiction}` : ""}`;
      return { id: courtCase.id, label: caseLabel, detail: [courtCase.caseNumber !== caseLabel && courtCase.caseNumber, matter?.title, courtCase.courtName].filter(Boolean).join(" · "),
        clientId: courtCase.clientId ?? matter?.client?.id ?? null, matterId: courtCase.matterId };
    };
    const allFinanceCases: FinanceCaseOption[] = financeCaseCatalog.map(toFinanceCaseOption);
    const financeCases = financeCaseCatalog.filter((courtCase) => courtCase.status === "active").map(toFinanceCaseOption);
    const activeClients = api.clients.filter((client) => client.status === "active").map(({ id, displayName }) => ({ id, displayName }));
    const scopedPlans: HonorariumPlanCardData[] = api.canManageFinance ? loadedHonorariumPlans.filter((plan) => (!scopedClientId || plan.clientId === scopedClientId)
      && (!scopedCaseId || plan.caseId === scopedCaseId)) : [];
    const scopedClient = api.clients.find((client) => client.id === scopedClientId);
    const scopedCase = allFinanceCases.find((courtCase) => courtCase.id === scopedCaseId);
    const scopedCaseArchived = financeCaseCatalog.some((courtCase) => courtCase.id === scopedCaseId && courtCase.status === "archived");
    const scopeLabel = [scopedClientId ? `Cliente: ${scopedClient?.displayName ?? "cliente selecionado"}${scopedClient?.status === "archived" ? " · Arquivado" : ""}` : "",
      scopedCaseId ? `Processo: ${scopedCase?.label ?? "processo selecionado"}${scopedCaseArchived ? " · Arquivado" : ""}` : ""].filter(Boolean).join(" · ");
    const selectLinkedClient = (nextClientId: string | null) => {
      setLinkedClientId(nextClientId);
      setFormDraftActive(true);
      setLinkNotice("");
      const selectedCase = financeCases.find((courtCase) => courtCase.id === linkedCaseId);
      if (selectedCase && selectedCase.clientId !== nextClientId) {
        setLinkedCaseId(null);
        setLinkNotice(nextClientId ? "O processo foi removido porque pertence a outro cliente." : "O processo vinculado a esse cliente também foi removido do lançamento.");
      }
      setPlanPreview(null); setPlanIdempotencyKey(null);
    };
    const selectLinkedCase = (nextCaseId: string | null) => {
      setFinanceCourtCasesIssue("");
      setLinkedCaseId(nextCaseId);
      setFormDraftActive(true);
      setLinkNotice("");
      const selectedCase = financeCases.find((courtCase) => courtCase.id === nextCaseId);
      if (selectedCase?.clientId && linkedClientId !== selectedCase.clientId) {
        setLinkedClientId(selectedCase.clientId);
        setLinkNotice("O cliente principal deste processo foi preenchido para conferência.");
      } else if (selectedCase && !selectedCase.clientId && linkedClientId) {
        setLinkedClientId(null);
        setLinkNotice("Este processo não tem cliente principal. O vínculo do cliente foi limpo; confira os dois campos.");
      }
      setPlanPreview(null); setPlanIdempotencyKey(null);
    };
    const invalidatePlanPreview = () => { setPlanPreview(null); setPlanIdempotencyKey(null); setFormIssue(""); };
    const wideEntryForm = width >= desktopWidth;
    const entryForm = isFormOpen ? <View testID="finance-entry-form"><Card>
        {formIssue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{formIssue}</Text> : null}
        {planPreview ? <View testID="honorarium-plan-preview" style={styles.tight}>
          <Heading compact>Prévia das parcelas</Heading>
          <Text style={styles.small}>Cliente: {activeClients.find((client) => client.id === linkedClientId)?.displayName ?? "Cliente selecionado"}{scopedPlans.find((plan) => plan.caseId === linkedCaseId)?.caseLabel ? ` · ${scopedPlans.find((plan) => plan.caseId === linkedCaseId)?.caseLabel}` : linkedCaseId ? ` · ${financeCases.find((item) => item.id === linkedCaseId)?.label ?? "Processo selecionado"}` : " · Sem processo"}</Text>
          <Text style={styles.strong}>{description.trim()} · Total {formatMoney(parseMoneyInput(amount) ?? 0)}</Text>
          {entryAmountInput.trim() && (parseMoneyInput(entryAmountInput) ?? 0) > 0 ? <View style={styles.tight}>
            <Text style={styles.strong}>Entrada · {formatMoney(parseMoneyInput(entryAmountInput) ?? 0)}</Text>
            <Text style={styles.small}>{entryStatus === "paid"
              ? `Recebida em ${formatDate(dateInputToIso(entryReceivedOn) ?? "")}`
              : `Em aberto${entryDueOn.trim() ? ` · vence em ${formatDate(dateInputToIso(entryDueOn) ?? "")}` : " · sem vencimento informado"}`}</Text>
            <Text style={styles.small}>Saldo das parcelas · {formatMoney((parseMoneyInput(amount) ?? 0) - (parseMoneyInput(entryAmountInput) ?? 0))}</Text>
          </View> : null}
          <Text style={styles.small}>Calendário mensal ancorado no dia {planPreview[0]?.dueOn.slice(-2)}; em meses curtos, usa o último dia. Diferença de centavos fica na última parcela.</Text>
          <View style={styles.tight}>
            {planPreview.map((installment) => <View key={installment.installmentNo} testID="honorarium-preview-installment" style={financeStyles.previewRow}>
              <Text style={styles.strong}>Parcela {installment.installmentNo} de {installment.installmentCount}</Text>
              <Text style={styles.small}>Vencimento {formatDate(installment.dueOn)} · {formatMoney(installment.amountCents)}</Text>
            </View>)}
          </View>
          <Text style={styles.small}>Confira as datas e os valores. A confirmação cria receitas previstas; não registra recebimento.</Text>
        </View> : <View style={wideEntryForm ? styles.formColumns : styles.stack}>
          <View style={[styles.tight, wideEntryForm && styles.flexible]}>
          <Heading compact>Dados do lançamento</Heading>
          <Text style={styles.inputLabel}>Vai entrar ou sair dinheiro?</Text>
          <View style={width < 480 ? styles.stack : styles.columns}>
            <ActionButton label={kind === "income" ? "Receita selecionada" : "Receita"} secondary disabled={saving || Boolean(editingEntryId)} onPress={() => setKind("income")} />
            <ActionButton label={kind === "expense" ? "Despesa selecionada" : "Despesa"} secondary disabled={saving || Boolean(editingEntryId)} onPress={() => setKind("expense")} />
          </View>
          {kind === "income" && api.canManageFinance && !editingEntryId ? <View style={styles.tight}>
            <Text style={styles.inputLabel}>Forma de lançamento</Text>
            <View style={width < 480 ? styles.stack : financeStyles.actions}>
              <ActionButton label={entryMode === "general" ? "Lançamento avulso selecionado" : "Lançamento avulso"} secondary
                selected={entryMode === "general"} disabled={saving} onPress={() => { setEntryMode("general"); invalidatePlanPreview(); }} />
              <ActionButton label={entryMode === "honorarium_plan" ? "Parcelar honorários selecionado" : "Parcelar honorários"} secondary
                selected={entryMode === "honorarium_plan"} disabled={saving} onPress={() => { setEntryMode("honorarium_plan"); setKind("income"); setFormDraftActive(true); invalidatePlanPreview(); }} />
            </View>
          </View> : null}
          <Text style={styles.inputLabel}>{entryMode === "honorarium_plan" ? "Descrição dos honorários" : "Descrição"}</Text>
          <AccessibleTextInput ref={descriptionInput} accessibilityLabel={entryMode === "honorarium_plan" ? "Descrição dos honorários" : "Descrição do lançamento"}
            placeholder={entryMode === "honorarium_plan" ? "Ex.: Honorários contratuais" : "Ex.: Honorários"} placeholderTextColor={colors.muted}
            value={description} onChangeText={(value) => { setDescription(value); setFormDraftActive(true); setFormIssue(""); invalidatePlanPreview(); }} editable={!saving} maxLength={160} style={styles.input} />
          <Text style={styles.inputLabel}>{entryMode === "honorarium_plan" ? "Valor total dos honorários (R$)" : "Valor (R$)"}</Text>
          <TourAnchor id="finance.amount">
            <AccessibleTextInput ref={amountInput} accessibilityLabel={entryMode === "honorarium_plan" ? "Valor total em reais e centavos" : "Valor em reais e centavos"}
              placeholder="Ex.: 1.250,00" placeholderTextColor={colors.muted}
              value={amount} onChangeText={(value) => { setAmount(value.replace(/[^\d,.]/g, "")); setFormDraftActive(true); setAmountIssue(""); setFormIssue(""); invalidatePlanPreview(); }}
              editable={!saving} keyboardType="decimal-pad" maxLength={17} style={[styles.input, amountIssue ? { borderColor: colors.error } : null]} />
            {amountIssue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{amountIssue}</Text> : null}
          </TourAnchor>
          {entryMode === "honorarium_plan" ? <View style={styles.tight}>
            <Text style={styles.inputLabel}>Entrada (R$) · opcional</Text>
            <AccessibleTextInput accessibilityLabel="Valor da entrada em reais e centavos" placeholder="Ex.: 600,00" placeholderTextColor={colors.muted}
              value={entryAmountInput} onChangeText={(value) => {
                const nextAmount = value.replace(/[^\d,.]/g, "");
                setEntryAmountInput(nextAmount);
                if (!nextAmount.trim()) { setEntryStatus("planned"); setEntryDueOn(""); setEntryReceivedOn(""); }
                setFormDraftActive(true); invalidatePlanPreview();
              }}
              editable={!saving} keyboardType="decimal-pad" maxLength={17} style={styles.input} />
            <Text style={styles.small}>A entrada é separada das parcelas do saldo. Deixe vazio se não houver entrada.</Text>
            {entryAmountInput.trim() ? <>
              <Text style={styles.inputLabel}>Situação da entrada</Text>
              <View style={width < 480 ? styles.stack : styles.columns}>
                <ActionButton label={entryStatus === "planned" ? "Entrada em aberto selecionada" : "Entrada em aberto"} secondary selected={entryStatus === "planned"} disabled={saving}
                  onPress={() => { setEntryStatus("planned"); setEntryReceivedOn(""); setFormDraftActive(true); invalidatePlanPreview(); }} />
                <ActionButton label={entryStatus === "paid" ? "Entrada recebida selecionada" : "Entrada recebida"} secondary selected={entryStatus === "paid"} disabled={saving}
                  onPress={() => { setEntryStatus("paid"); setEntryReceivedOn((value) => value || isoDateToInput(todayInSaoPaulo())); setFormDraftActive(true); invalidatePlanPreview(); }} />
              </View>
              {entryStatus === "paid"
                ? <DateField testID="honorarium-entry-received-date" label="Data recebida" value={entryReceivedOn}
                  onChangeText={(value) => { setEntryReceivedOn(value); setFormDraftActive(true); invalidatePlanPreview(); }} disabled={saving} />
                : <DateField testID="honorarium-entry-due-date" label="Vencimento da entrada" optional value={entryDueOn}
                  onChangeText={(value) => { setEntryDueOn(value); setFormDraftActive(true); invalidatePlanPreview(); }} disabled={saving} />}
            </> : null}
          </View> : null}
          </View>
          <View style={[styles.tight, wideEntryForm && styles.flexible]}>
          <Heading compact>Vínculos e vencimentos</Heading>
          {api.canManageFinance ? <>
            <FinanceLinkFields clients={activeClients} courtCases={financeCases} clientId={linkedClientId} caseId={linkedCaseId}
              onClientChange={selectLinkedClient} onCaseChange={selectLinkedCase} requireClientForCase={entryMode === "honorarium_plan"}
              disabled={saving || financeCourtCasesLoading} />
            {financeCourtCasesLoading ? <Text testID="finance-cases-loading" accessibilityLiveRegion="polite" style={styles.small}>Conferindo o processo selecionado…</Text> : null}
            {missingId && financeCourtCasesIssue ? <View testID="finance-cases-error" style={styles.tight}>
              <Text accessibilityLiveRegion="assertive" style={styles.error}>{financeCourtCasesIssue}</Text>
              <ActionButton label="Tentar carregar o processo" secondary disabled={financeCourtCasesLoading}
                onPress={() => { setFinanceCourtCasesIssue(""); setCaseRetry(value => value + 1); }} />
              <ActionButton label="Remover vínculo com o processo" secondary onPress={() => selectLinkedCase(null)} />
            </View> : null}
          </>
            : <Text style={styles.small}>Vínculos com clientes e processos e honorários ficam disponíveis apenas à conta responsável do escritório.</Text>}
          {linkNotice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{linkNotice}</Text> : null}
          {entryMode === "honorarium_plan" ? <View style={styles.tight}>
            <Text style={styles.inputLabel}>Quantidade de parcelas</Text>
            <AccessibleTextInput accessibilityLabel="Quantidade de parcelas" placeholder="Quantidade de parcelas" placeholderTextColor={colors.muted}
              value={installmentCountInput} onChangeText={(value) => { setInstallmentCountInput(value.replace(/\D/g, "").slice(0, 2)); setFormDraftActive(true); invalidatePlanPreview(); }}
              editable={!saving} keyboardType="number-pad" maxLength={2} style={styles.input} />
            <DateField testID="honorarium-first-due-date" label="Primeiro vencimento" value={firstInstallmentDueOn}
              onChangeText={(value) => { setFirstInstallmentDueOn(value); setFormDraftActive(true); setFormIssue(""); invalidatePlanPreview(); }} disabled={saving} />
            <Text style={styles.small}>De 1 a 36 parcelas mensais em BRL. O saldo depois da entrada é dividido em centavos inteiros e a última parcela recebe eventual diferença.</Text>
            <Text style={styles.small}>Baixas são manuais e integrais. Esta tela não aplica juros, pagamentos parciais, Pix ou conciliação.</Text>
          </View> : <>
            <DateField inputRef={dueDateInput} testID="finance-due-date" label="Data de vencimento" optional value={dueOn}
              onChangeText={(value) => { setDueOn(value); setDueDateIssue(""); setFormIssue(""); }} disabled={saving} error={dueDateIssue} />
            <Text style={styles.inputLabel}>Categoria · opcional</Text>
            <AccessibleTextInput accessibilityLabel="Categoria opcional do lançamento" placeholder="Categoria (opcional) · ex.: honorários" placeholderTextColor={colors.muted}
              value={category} onChangeText={(value) => { setCategory(value); setFormDraftActive(true); }} editable={!saving} maxLength={80} style={styles.input} />
            <Text style={styles.small}>O valor será convertido para centavos inteiros (BRL). Lançamentos avulsos podem ficar sem vínculo.</Text>
          </>}
          </View>
        </View>}
        {confirmDiscard ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="assertive" style={styles.small}>Descartar este rascunho? As alterações ainda não salvas serão apagadas.</Text>
        </View> : null}
      </Card></View> : null;
    const entryFormFooter = confirmDiscard
      ? <View style={styles.actionRow}>
        <ActionButton label="Descartar rascunho do lançamento" disabled={saving} onPress={() => { resetForm(); closeForm(); }} />
        <ActionButton label="Continuar preenchendo lançamento" secondary disabled={saving} onPress={() => setConfirmDiscard(false)} />
      </View>
      : planPreview ? <View style={styles.actionRow}>
        <ActionButton label={saving ? "Salvando plano…" : "Confirmar plano de honorários"} disabled={saving} onPress={saveHonorariumPlan} />
        <ActionButton label="Voltar e ajustar" secondary disabled={saving} onPress={() => { setPlanPreview(null); setFormIssue(""); }} />
      </View>
      : <View style={styles.actionRow}>
        <ActionButton label={saving ? "Salvando…" : entryMode === "honorarium_plan" ? "Pré-visualizar parcelas" : editingEntryId ? "Salvar alterações" : "Cadastrar lançamento"}
          disabled={saving || Boolean(missingId)} onPress={entryMode === "honorarium_plan" ? openPlanPreview : saveEntry} />
        <ActionButton label={editingEntryId ? "Cancelar edição" : "Cancelar cadastro"} secondary disabled={saving} onPress={() => setConfirmDiscard(true)} />
      </View>;
    return <Screen eyebrow="Gestão" title="Financeiro" subtitle="Receitas e despesas previstas, com vencimentos em destaque." scrollToTop={formNavigationVersion} tourScreenId="finance"
      headerAction={<View style={financeStyles.actions}>
      {!isFormOpen && !hasDraft ? <ActionButton label="Lançar despesa" icon="remove-circle-outline" compact secondary onPress={() => { setKind("expense"); openForm(); }} /> : null}
      <TourAnchor id="finance.new-entry">
        <ActionButton label={isFormOpen ? "Fechar formulário de lançamento" : editingEntryId ? "Continuar edição do lançamento" : hasDraft ? "Continuar lançamento" : "Novo lançamento"}
          accessibilityHint={isFormOpen ? "Fecha o formulário e mantém o rascunho para continuar depois." : "Abre o formulário para registrar uma receita ou despesa."}
          ref={entryFormTrigger} secondary={isFormOpen} disabled={saving} onPress={() => isFormOpen ? closeForm() : openForm()} />
      </TourAnchor></View>}>
      {noticeMessage ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{noticeMessage}</Text> : null}
      {kindSelection.resumedDraft ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Você já tem um rascunho financeiro. Confira o tipo antes de salvar ou descarte-o para começar outro.</Text> : null}
      {scopeLabel ? <Card testID="finance-scope-filter">
        <Text accessibilityRole="header" style={styles.inputLabel}>Financeiro filtrado</Text>
        <Text style={styles.text}>{scopeLabel}</Text>
        <Text style={styles.small}>Valores, parcelas e lançamentos abaixo usam este recorte.</Text>
        <ActionButton label="Remover filtro e ver o escritório todo" secondary onPress={() => {
          router.setParams({ clientId: undefined, caseId: undefined });
          void loadFinancialEntries({});
          if (!hasDraft) { setLinkedClientId(null); setLinkedCaseId(null); }
        }} />
      </Card> : null}
      {!entryId ? <View style={styles.tight}>
        <Heading compact>Visão geral</Heading>
        <Text style={styles.small}>Todos os vencimentos, inclusive lançamentos sem data.</Text>
        {initialWorkspaceLoad ? <SkeletonGroup label="Carregando valores previstos" testID="finance-metrics-skeleton">
          <View style={width >= 640 ? financeStyles.metricsRow : styles.stack}>
            {[0, 1, 2].map((item) => <View key={item} style={[financeStyles.metric, financeStyles.metricSkeleton]}>
              <Skeleton width="72%" height={14} />
              <Skeleton width="48%" height={30} radius="card" />
              <Skeleton width="60%" height={14} />
            </View>)}
          </View>
        </SkeletonGroup> : api.sessionInfo && hasLoadedWorkspace ? <View style={width >= 640 ? financeStyles.metricsRow : styles.stack}>
          <View style={[financeStyles.metric, financeStyles.incomeMetric]}>
            <Text style={styles.eyebrow}>A RECEBER</Text>
            <Text accessibilityLabel="Total de receitas previstas" style={[styles.amount, financeStyles.incomeAmount]}>{financialSummaryLoading ? "Calculando…" : financialSummaryIssue ? "—" : formatMoney(plannedIncomeCents)}</Text>
            <ActionButton compact secondary label="Ver receitas em aberto" onPress={() => filterOutstanding("income")} />
          </View>
          <View style={[financeStyles.metric, financeStyles.expenseMetric]}>
            <Text style={styles.eyebrow}>A PAGAR</Text>
            <Text accessibilityLabel="Total de despesas previstas" style={[styles.amount, financeStyles.expenseAmount]}>{financialSummaryLoading ? "Calculando…" : financialSummaryIssue ? "—" : formatMoney(plannedExpenseCents)}</Text>
            <ActionButton compact secondary label="Ver despesas em aberto" onPress={() => filterOutstanding("expense")} />
          </View>
          <View style={[financeStyles.metric, financeStyles.balanceMetric]}>
            <Text style={styles.eyebrow}>DIFERENÇA PREVISTA</Text>
            <Text accessibilityLabel="Diferença prevista dos lançamentos em aberto" style={[styles.amount, financeStyles.balanceAmount]}>{financialSummaryLoading ? "Calculando…" : financialSummaryIssue ? "—" : formatMoney(plannedBalanceCents)}</Text>
            <Text style={styles.small}>Receitas menos despesas em aberto</Text>
          </View>
        </View> : null}
        {financialSummaryIssue ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>{financialSummaryIssue}</Text>
          <ActionButton label="Atualizar totais financeiros" secondary onPress={() => setFinancialSummaryRetry((version) => version + 1)} />
        </View> : financialSummaryLoading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Calculando valores do escopo…</Text>
          : api.sessionInfo && hasLoadedWorkspace ? financialSummary && financialSummary.overdueCount > 0
            ? <Text accessibilityLiveRegion="polite" style={styles.badge}>{financialSummary.overdueCount === 1 ? "1 lançamento vencido" : `${financialSummary.overdueCount} lançamentos vencidos`} · confira primeiro</Text>
            : <Text style={styles.small}>Nenhum lançamento vencido.</Text> : null}
        <Text style={styles.small}>{scopeLabel ? "Totais limitados ao filtro aplicado." : "Totais de todo o escritório."} Excluem lançamentos recebidos, pagos ou cancelados. Sem integração bancária ou conciliação.</Text>
      </View> : null}
      <FormDrawer size="wide" visible={isFormOpen} title={editingEntryId ? "Editar lançamento" : "Novo lançamento"} testID="finance-entry-dialog"
        waitStatus={saving ? { title: "Salvando lançamento…", detail: "Aguarde a confirmação." } : undefined}
        initialFocusRef={descriptionInput} returnFocusRef={entryFormTrigger} onClose={closeForm}
        footer={isFormOpen ? entryFormFooter : undefined}>{entryForm}</FormDrawer>
      {api.canManageFinance && !entryId ? <View style={styles.tight}>
        <Heading>Honorários parcelados</Heading>
        {honorariumPlansLoading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando planos de honorários…</Text> : null}
        {honorariumPlansIssue ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>{honorariumPlansIssue}</Text>
          <ActionButton label="Tentar carregar os honorários novamente" secondary onPress={() => {
            setHonorariumPlansLoading(true); setHonorariumPlansIssue("");
            void loadHonorariumPlans({ clientId: scopedClientId, caseId: scopedCaseId })
              .then((items) => setLoadedHonorariumPlans(items))
              .catch((error: unknown) => setHonorariumPlansIssue(error instanceof Error ? error.message : "Não foi possível carregar os planos de honorários."))
              .finally(() => setHonorariumPlansLoading(false));
          }} />
        </View> : null}
        {!honorariumPlansLoading && !honorariumPlansIssue && scopedPlans.length === 0 ? <Text style={styles.small}>Nenhum plano de honorários neste escopo. A entrada e as parcelas são acompanhadas em cada plano.</Text> : null}
        {scopedPlans.map((plan) => <HonorariumPlanCard key={plan.id} plan={plan} today={today}
          onSetFinancialStatus={updateHonorariumStatus} onUpdateDueOn={updateHonorariumDueOn} onUpdateDownPayment={updateHonorariumDownPayment} />)}
      </View> : null}
      <Card>
        <Heading>Lançamentos</Heading>
        {entryId ? <View style={styles.actionRow}>
          <Text accessibilityLiveRegion="polite" style={styles.strong}>Lançamento selecionado em Hoje</Text>
          <ActionButton compact secondary label="Ver todos os lançamentos" onPress={() => filterOutstanding(undefined)} />
        </View> : outstanding ? <View style={styles.actionRow}>
          <Text accessibilityLiveRegion="polite" style={styles.strong}>{outstanding === "income" ? "Receitas em aberto" : "Despesas em aberto"}</Text>
          <ActionButton compact secondary label="Limpar filtro de lançamentos" onPress={() => filterOutstanding(undefined)} />
        </View> : null}
        <BrowseToolbar label="Buscar lançamentos por descrição, categoria, cliente ou processo" query={searchQuery}
          onQueryChange={(value) => {
            if (entryId) filterOutstanding(undefined);
            setSearchQuery("finance", value);
          }} placeholder="Descrição, categoria, cliente ou processo" clearLabel="Limpar busca do financeiro">
          <View style={financeStyles.actions}>
            {([{ id: "all", label: "Todos" }, { id: "planned", label: "Previstos" }, { id: "paid", label: "Baixados" }, { id: "cancelled", label: "Cancelados" }] as const).map(({ id, label }) =>
              <ActionButton key={id} label={label} compact secondary={(outstanding ? "planned" : statusFilter) !== id}
                selected={(outstanding ? "planned" : statusFilter) === id} onPress={() => {
                  if (outstanding || entryId) router.setParams({ outstanding: undefined, entryId: undefined });
                  setStatusFilter(id);
                }} />)}
          </View>
        </BrowseToolbar>
        {!entryId && searchQuery ? <Text style={styles.small}>Resultados para “{searchQuery}”. Os totais acima consideram {scopeLabel ? "o filtro aplicado" : "todo o escritório"}.</Text> : null}
        {initialWorkspaceLoad ? <SkeletonGroup label="Carregando lançamentos" testID="finance-entries-skeleton">
          {[0, 1, 2].map((item) => <View key={item} style={styles.tight}>
            <Skeleton width="54%" height={18} />
            <SkeletonLines count={2} />
          </View>)}
        </SkeletonGroup> : null}
        {api.loading && hasLoadedWorkspace ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando lançamentos…</Text> : null}
        {api.issue ? <View style={styles.tight}><Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} /></View> : null}
        {api.financialEntriesLoading && hasLoadedWorkspace ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando lançamentos{scopeLabel ? " deste filtro" : ""}…</Text> : null}
        {api.financialEntriesIssue ? <View style={styles.tight}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>{api.financialEntriesIssue}</Text>
          <ActionButton label="Tentar carregar os lançamentos novamente" secondary disabled={api.financialEntriesLoading || api.financialEntriesLoadingMore}
            onPress={() => void (api.financialEntriesNextCursor ? api.loadMoreFinancialEntries()
              : loadFinancialEntries({ clientId: scopedClientId, caseId: scopedCaseId, entryId }))} />
        </View> : null}
        {api.financialEntriesLoadingMore ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando a próxima página…</Text> : null}
        {api.sessionInfo && hasLoadedWorkspace && !api.financialEntriesLoading && !api.financialEntriesIssue && searchedEntries.length === 0
          ? <Text style={styles.text}>{entryId ? "Este lançamento não está disponível." : searchQuery ? "Nenhum lançamento corresponde à busca." : statusFilter === "all" ? "Ainda não há lançamentos." : "Nenhum lançamento neste status."}</Text> : null}
        {api.sessionInfo && [...searchedEntries].sort((x, y) => (x.status === "planned" ? 0 : 1) - (y.status === "planned" ? 0 : 1) || (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999")).map((entry) => <View key={entry.id} testID="financial-entry-row" style={styles.tight}>
          <View style={financeStyles.rowHeading}>
            <View style={styles.flexible}>
              <Text style={styles.strong}>{entry.description}</Text>
              <Text style={styles.small}>{entry.kind === "expense" ? "Despesa" : "Receita"}</Text>
            </View>
            <Text style={[styles.amount, entry.kind === "expense" ? financeStyles.expenseAmount : financeStyles.incomeAmount]}>{formatMoney(entry.amountCents)}</Text>
          </View>
          {entry.clientId || entry.caseId ? <Text style={styles.small}>{links.financeLabel(entry)}</Text> : null}
          {entry.category ? <Text style={styles.small}>Categoria: {entry.category}</Text> : null}
          <Text accessibilityLabel={`Status do lançamento ${entry.description}: ${entry.status === "paid" ? (entry.kind === "income" ? "Recebido" : "Pago") : entry.status === "cancelled" ? "Cancelado" : "Previsto"}`}
            style={styles.small}>{entry.status === "paid" ? (entry.kind === "income" ? "Recebido" : "Pago") : entry.status === "cancelled" ? "Cancelado" : "Previsto"}</Text>
          {entryMessages[entry.id] ? <Text accessibilityLiveRegion="polite" style={styles.small}>{entryMessages[entry.id]}</Text> : null}
          {entry.status !== "paid" && entry.status !== "cancelled" ? <Text style={styles.small}>{dueLabel(entry.dueOn, today)}</Text> : null}
          {entry.planId ? <Text style={styles.small}>Parcela de plano de honorários · use as ações do plano para confirmar ou corrigir.</Text> : null}
          {!entry.planId && api.canManageFinance ? <PermanentDeleteAction
            kind="lançamento" name={entry.description} version={entry.updatedAt}
            remove={(version) => api.permanentlyDeleteRecord("financial-entries", entry.id, version)}
            onDeleted={() => setNoticeMessage("Lançamento excluído definitivamente.")} /> : null}
          {entry.status === "planned" && !entry.planId ? <View style={financeStyles.actions}>
            <ActionButton label="Editar" accessibilityLabel={`Editar lançamento: ${entry.description}`} compact secondary disabled={saving || Boolean(entry.planId)} onPress={() => {
              if (editingEntryId === entry.id) { openForm(); return; }
              if (hasDraft) {
                setNoticeMessage("Há um rascunho de lançamento. Continue ou descarte o rascunho antes de editar outro registro.");
                return;
              }
              setEditingEntryId(entry.id); setDescription(entry.description); setAmount(formatCentsInput(entry.amountCents));
              setDueOn(isoDateToInput(entry.dueOn ?? "")); setCategory(entry.category ?? ""); setKind(entry.kind);
              setLinkedClientId(entry.clientId ?? null); setLinkedCaseId(entry.caseId ?? null); setFormDraftActive(true); setEntryMode("general");
              setLinkNotice(entry.clientId || entry.caseId ? "" : "Sem vínculo confirmado. Revise o cliente e o processo antes de salvar.");
              setPlanPreview(null); setPlanIdempotencyKey(null); setEditingEntryVersion(entry.updatedAt); setFormIssue(""); setFormOpen(true);
              setFormNavigationVersion((version) => version + 1);
            }} />
            <ActionButton label={entry.kind === "income" ? "Marcar como recebido" : "Marcar como pago"} accessibilityLabel={entry.kind === "income" ? `Marcar como recebido: ${entry.description}` : `Marcar como pago: ${entry.description}`} compact secondary disabled={saving || Boolean(statusSavingEntryId)} onPress={() => {
              setPendingCancellationEntryId(null);
              setPayment({ id: entry.id, version: entry.updatedAt });
            }} />
            {payment?.id === entry.id && payment.version === entry.updatedAt ? <View style={styles.tight}>
              <Text accessibilityLiveRegion="polite" style={styles.strong}>Você {entry.kind === "income" ? "recebeu" : "pagou"} os {formatMoney(entry.amountCents)} completos?</Text>
              <Text style={styles.small}>A confirmação registra o valor integral hoje. Se o valor foi parcial, mantenha o lançamento em aberto.</Text>
              <ActionButton label={entry.kind === "income" ? "Confirmar recebimento integral" : "Confirmar pagamento integral"}
                disabled={saving || Boolean(statusSavingEntryId)} onPress={() => changeEntryStatus(entry.id, "paid", payment.version)} />
              <ActionButton label="Manter em aberto" secondary disabled={Boolean(statusSavingEntryId)} onPress={() => setPayment(null)} />
            </View> : null}
            {pendingCancellationEntryId === entry.id ? <View style={styles.tight}>
              <Text style={styles.small}>Cancelar este lançamento previsto? Ele permanecerá no histórico.</Text>
              <ActionButton label={`Confirmar cancelamento: ${entry.description}`} disabled={saving || Boolean(statusSavingEntryId)} onPress={() => {
                changeEntryStatus(entry.id, "cancelled", entry.updatedAt);
              }} />
              <ActionButton label={`Manter lançamento: ${entry.description}`} secondary disabled={Boolean(statusSavingEntryId)} onPress={() => setPendingCancellationEntryId(null)} />
            </View> : <ActionButton label="Cancelar lançamento" accessibilityLabel={`Cancelar lançamento: ${entry.description}`} compact secondary disabled={saving || Boolean(statusSavingEntryId)} onPress={() => {
              setPayment(null); setPendingCancellationEntryId(entry.id);
              setEntryMessages((current) => ({ ...current, [entry.id]: "" }));
            }} />}
          </View> : null}
          <View style={styles.divider} />
        </View>)}
        {api.financialEntriesNextCursor && !api.financialEntriesIssue ? <ActionButton label={api.financialEntriesLoadingMore ? "Carregando mais lançamentos…" : "Carregar mais lançamentos"}
          accessibilityHint={scopeLabel ? "Busca a próxima página de lançamentos deste filtro." : "Busca a próxima página de lançamentos do escritório."}
          secondary disabled={api.financialEntriesLoading || api.financialEntriesLoadingMore} onPress={() => void api.loadMoreFinancialEntries()} /> : null}
      </Card>
    </Screen>;
  }
  return (
    <Screen title="Financeiro" subtitle="Uma visão simples, com valores fictícios." tourScreenId="finance">
      <Card>
        <Text style={styles.eyebrow}>PARA RECEBER NO EXEMPLO</Text>
        <Text style={styles.amount}>{formatMoney(amountToReceive)}</Text>
        <Text style={styles.small}>Não há conta conectada, conciliação ou cobrança.</Text>
      </Card>
      <Card>
        <Heading>Lançamentos de exemplo</Heading>
        {financialEntries.map((entry) => <View key={entry.id} style={styles.stack}>
          <View style={styles.tight}>
            <Text style={styles.strong}>{entry.title}</Text>
            <Text style={styles.text}>{entry.kind === "expense" ? "Despesa" : "Receita"} · {formatMoney(entry.amountCents)}</Text>
            <Text style={styles.badge}>{entry.status} · fictício</Text>
          </View>
          <View style={styles.divider} />
        </View>)}
        <Text style={styles.small}>Origem: dados criados para esta demonstração. Nenhum recebimento foi verificado.</Text>
      </Card>
    </Screen>
  );
}

const financeStyles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  rowHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  previewRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  metricsRow: { flexDirection: "row", alignItems: "stretch", gap: 12 },
  metric: { flex: 1, minWidth: 0, padding: 14, borderRadius: 12, gap: 8 },
  metricSkeleton: { backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.line },
  incomeMetric: { backgroundColor: colors.greenWash },
  expenseMetric: { backgroundColor: colors.wineWash },
  balanceMetric: { backgroundColor: colors.goldWash },
  incomeAmount: { color: colors.green, fontSize: 26 },
  expenseAmount: { color: colors.error, fontSize: 26 },
  balanceAmount: { color: colors.goldDark, fontSize: 26 },
});
