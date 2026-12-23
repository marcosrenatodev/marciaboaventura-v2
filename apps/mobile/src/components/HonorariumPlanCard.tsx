import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { DateField } from "@/components/DateField";
import { dateInputToIso, isoDateToInput } from "@/zoned-time";
import { formatMoney } from "@/money";
import { installmentDisplayState, type InstallmentDisplayState } from "@/financial-projection";
import { colors, radii, space, styles } from "@/theme";

export type HonorariumPlanCardInstallment = {
  id: string;
  installmentNo: number;
  installmentCount: number;
  amountCents: number;
  dueOn: string | null;
  status: "planned" | "paid" | "cancelled";
  occurredAt: string | null;
  updatedAt: string;
};

/**
 * Reusable plan summary for Financeiro, a client record, or a process record.
 * Counts and money totals come from the owner-scoped API summary; actions use
 * the versioned WorkContext mutations and never infer a confirmed legal deadline.
 */
export type HonorariumPlanCardData = {
  id: string;
  clientId: string;
  clientName: string;
  caseId: string | null;
  caseLabel: string | null;
  description: string;
  totalCents: number;
  installmentCount: number;
  paidCount: number;
  openCount: number;
  overdueCount: number;
  cancelledCount: number;
  receivedCents: number;
  receivableCents: number;
  nextDueOn: string | null;
  downPayment?: {
    id: string;
    amountCents: number;
    status: "planned" | "paid" | "cancelled";
    dueOn: string | null;
    receivedOn: string | null;
    updatedAt: string;
  } | null;
  installments: HonorariumPlanCardInstallment[];
};

export function HonorariumPlanCard({
  plan,
  today,
  onSetFinancialStatus,
  onUpdateDueOn,
  onUpdateDownPayment,
  testID,
}: {
  plan: HonorariumPlanCardData;
  today: string;
  onSetFinancialStatus: (entryId: string, status: "planned" | "paid" | "cancelled", expectedUpdatedAt: string) => Promise<void>;
  onUpdateDueOn: (entryId: string, input: { dueOn: string }, expectedUpdatedAt: string) => Promise<void>;
  onUpdateDownPayment: (planId: string, input: { status?: "planned" | "paid" | "cancelled"; dueOn?: string | null; receivedOn?: string | null }, expectedUpdatedAt: string) => Promise<void>;
  testID?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ entry: HonorariumPlanCardInstallment; status: "planned" | "paid" | "cancelled" } | null>(null);
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [dueChangeConfirmationId, setDueChangeConfirmationId] = useState<string | null>(null);
  const [editedDueOn, setEditedDueOn] = useState("");
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [downPaymentAction, setDownPaymentAction] = useState<{ kind: "paid" | "planned" | "cancelled" | "edit_received"; date: string } | null>(null);
  const [editingDownPaymentDue, setEditingDownPaymentDue] = useState(false);
  const [downPaymentDueInput, setDownPaymentDueInput] = useState("");
  const [message, setMessage] = useState("");
  const [issue, setIssue] = useState("");
  const activeInstallments = useMemo(() => plan.installments.filter((item) => item.status !== "cancelled"), [plan.installments]);
  const cancelledInstallments = useMemo(() => plan.installments.filter((item) => item.status === "cancelled"), [plan.installments]);
  const futureCount = Math.max(0, plan.openCount - plan.overdueCount);
  const overdueLabel = `${plan.overdueCount} ${plan.overdueCount === 1 ? "vencida" : "vencidas"}`;
  const cancelledLabel = `${plan.cancelledCount} ${plan.cancelledCount === 1 ? "cancelada" : "canceladas"}`;
  const share = (count: number) => `${Math.min(100, Math.max(0, count / Math.max(plan.installmentCount, 1) * 100))}%` as `${number}%`;

  const stateText = (installment: HonorariumPlanCardInstallment, state: InstallmentDisplayState) => {
    if (state === "paid") return "Paga";
    if (state === "cancelled") return "Cancelada";
    if (state === "overdue") return "Vencida";
    if (state === "due_today") return "Vence hoje";
    if (state === "unscheduled") return "Sem vencimento informado";
    return `A vencer · ${formatDate(installment.dueOn)}`;
  };

  const statusTone = (state: InstallmentDisplayState) => {
    if (state === "paid") return { icon: "checkmark-circle" as const, color: colors.green };
    if (state === "overdue") return { icon: "alert-circle" as const, color: colors.error };
    if (state === "due_today") return { icon: "time" as const, color: colors.goldDark };
    if (state === "cancelled") return { icon: "close-circle" as const, color: colors.muted };
    return { icon: "time-outline" as const, color: colors.muted };
  };

  const confirmAction = async () => {
    if (!pendingAction || busyEntryId) return;
    const { entry, status } = pendingAction;
    setBusyEntryId(entry.id);
    setIssue("");
    setMessage("");
    try {
      await onSetFinancialStatus(entry.id, status, entry.updatedAt);
      setMessage(status === "paid" ? `Parcela ${entry.installmentNo} de ${plan.installmentCount} marcada como recebida.`
        : status === "planned" ? `Recebimento da parcela ${entry.installmentNo} desfeito.`
          : `Parcela ${entry.installmentNo} cancelada.`);
      setPendingAction(null);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível atualizar a parcela.");
    } finally {
      setBusyEntryId(null);
    }
  };

  const saveDueDate = async (entry: HonorariumPlanCardInstallment) => {
    const dueOn = dateInputToIso(editedDueOn);
    if (!dueOn) {
      setIssue("Informe uma data válida no formato dia, mês e ano.");
      return;
    }
    setBusyEntryId(entry.id);
    setIssue("");
    setMessage("");
    try {
      await onUpdateDueOn(entry.id, { dueOn }, entry.updatedAt);
      setMessage(`Vencimento da parcela ${entry.installmentNo} atualizado.`);
      setEditingDueId(null);
      setDueChangeConfirmationId(null);
      setEditedDueOn("");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível alterar o vencimento.");
    } finally {
      setBusyEntryId(null);
    }
  };

  const confirmDownPaymentAction = async () => {
    const entry = plan.downPayment;
    if (!entry || !downPaymentAction || busyEntryId) return;
    const receivedOn = downPaymentAction.kind === "paid" || downPaymentAction.kind === "edit_received"
      ? dateInputToIso(downPaymentAction.date) : null;
    if ((downPaymentAction.kind === "paid" || downPaymentAction.kind === "edit_received") && !receivedOn) {
      setIssue("Informe uma data válida para o recebimento da entrada.");
      return;
    }
    const status = downPaymentAction.kind === "edit_received" ? "paid" : downPaymentAction.kind;
    setBusyEntryId(entry.id);
    setIssue("");
    setMessage("");
    try {
      await onUpdateDownPayment(plan.id, {
        status,
        ...(status === "paid" ? { receivedOn } : { receivedOn: null }),
      }, entry.updatedAt);
      setMessage(status === "paid" ? `Entrada recebida em ${formatDate(receivedOn ?? "")}.`
        : status === "planned" ? "Recebimento da entrada desfeito."
          : "Entrada cancelada.");
      setDownPaymentAction(null);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível atualizar a entrada.");
    } finally {
      setBusyEntryId(null);
    }
  };

  const saveDownPaymentDueDate = async () => {
    const entry = plan.downPayment;
    const dueOn = dateInputToIso(downPaymentDueInput);
    if (!entry || !dueOn || busyEntryId) {
      setIssue("Informe uma data válida para o vencimento da entrada.");
      return;
    }
    setBusyEntryId(entry.id);
    setIssue("");
    setMessage("");
    try {
      await onUpdateDownPayment(plan.id, { dueOn }, entry.updatedAt);
      setMessage(`Vencimento da entrada atualizado para ${formatDate(dueOn)}.`);
      setEditingDownPaymentDue(false);
      setDownPaymentDueInput("");
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível alterar o vencimento da entrada.");
    } finally {
      setBusyEntryId(null);
    }
  };

  const renderInstallment = (installment: HonorariumPlanCardInstallment) => {
    const state = installmentDisplayState(installment.status, installment.dueOn, today);
    const tone = statusTone(state);
    const actionPending = pendingAction?.entry.id === installment.id;
    const isBusy = busyEntryId === installment.id;
    return <View key={installment.id} testID="honorarium-installment" style={card.installment}>
      <View style={card.installmentHeading}>
        <View style={styles.flexible}>
          <Text style={styles.strong}>Parcela {installment.installmentNo} de {plan.installmentCount} · {stateText(installment, state)}</Text>
          <Text style={styles.small}>Vencimento {formatDate(installment.dueOn)} · {formatMoney(installment.amountCents)}</Text>
          {installment.status === "paid" && installment.occurredAt ? <Text style={styles.small}>Recebida em {formatInstant(installment.occurredAt)}</Text> : null}
        </View>
        <View accessibilityLabel={`${stateText(installment, state)} · ${installment.installmentNo} de ${plan.installmentCount}`} style={card.statusIcon}>
          <Ionicons accessible={false} name={tone.icon} size={20} color={tone.color} />
        </View>
      </View>
      {installment.status === "planned" ? <View style={card.actions}>
        <ActionButton label="Marcar como recebido" accessibilityLabel={`Marcar parcela ${installment.installmentNo} de ${plan.installmentCount} como recebida`} compact secondary disabled={Boolean(busyEntryId)} onPress={() => { setPendingAction({ entry: installment, status: "paid" }); setIssue(""); }} />
        <ActionButton label="Alterar vencimento" accessibilityLabel={`Alterar vencimento da parcela ${installment.installmentNo} de ${plan.installmentCount}`} compact secondary disabled={Boolean(busyEntryId)} onPress={() => { setEditingDueId(installment.id); setEditedDueOn(isoDateToInput(installment.dueOn ?? "")); setIssue(""); }} />
        <ActionButton label="Cancelar parcela" accessibilityLabel={`Cancelar parcela ${installment.installmentNo} de ${plan.installmentCount}`} compact secondary disabled={Boolean(busyEntryId)} onPress={() => { setPendingAction({ entry: installment, status: "cancelled" }); setIssue(""); }} />
      </View> : installment.status === "paid" ? <View style={card.actions}>
        <ActionButton label="Desfazer recebimento" accessibilityLabel={`Desfazer recebimento da parcela ${installment.installmentNo} de ${plan.installmentCount}`} compact secondary disabled={Boolean(busyEntryId)} onPress={() => { setPendingAction({ entry: installment, status: "planned" }); setIssue(""); }} />
      </View> : null}
      {editingDueId === installment.id ? <View style={styles.tight}>
        <DateField label={`Novo vencimento da parcela ${installment.installmentNo}`} value={editedDueOn}
          onChangeText={(value) => { setEditedDueOn(value); setDueChangeConfirmationId(null); }}
          disabled={isBusy || dueChangeConfirmationId === installment.id} testID={`honorarium-due-${installment.installmentNo}`} />
        {dueChangeConfirmationId === installment.id ? <View style={card.confirmation}>
          <Text style={styles.small}>Confirmar vencimento da parcela {installment.installmentNo} de {plan.installmentCount} para {formatDate(dateInputToIso(editedDueOn) ?? "")}? O recebimento continua em aberto.</Text>
          <View style={card.actions}>
            <ActionButton label={`Confirmar novo vencimento da parcela ${installment.installmentNo}`} disabled={isBusy} onPress={() => void saveDueDate(installment)} />
            <ActionButton label="Voltar e ajustar data" secondary disabled={isBusy} onPress={() => setDueChangeConfirmationId(null)} />
          </View>
        </View> : <ActionButton label="Revisar novo vencimento" disabled={isBusy} onPress={() => {
          if (!dateInputToIso(editedDueOn)) { setIssue("Informe uma data válida no formato dia, mês e ano."); return; }
          setIssue(""); setDueChangeConfirmationId(installment.id);
        }} />}
        <View style={card.actions}>
          <ActionButton label="Manter vencimento" secondary disabled={isBusy} onPress={() => { setEditingDueId(null); setEditedDueOn(""); setDueChangeConfirmationId(null); setIssue(""); }} />
        </View>
      </View> : null}
      {actionPending ? <View style={card.confirmation}>
        <Text accessibilityLiveRegion="polite" style={styles.small}>{confirmationText(installment, pendingAction!.status, today)}</Text>
        <View style={card.actions}>
          <ActionButton label={pendingAction!.status === "paid" ? "Confirmar recebimento" : pendingAction!.status === "planned" ? "Confirmar reversão" : "Confirmar cancelamento"}
            accessibilityLabel={`${pendingAction!.status === "paid" ? "Confirmar recebimento" : pendingAction!.status === "planned" ? "Confirmar reversão do recebimento" : "Confirmar cancelamento"} da parcela ${installment.installmentNo} de ${plan.installmentCount}`}
            disabled={isBusy} onPress={() => void confirmAction()} />
          <ActionButton label="Voltar" secondary disabled={isBusy} onPress={() => setPendingAction(null)} />
        </View>
      </View> : null}
      <View style={styles.divider} />
    </View>;
  };

  const renderDownPayment = () => {
    const entry = plan.downPayment;
    if (!entry) return null;
    const state = installmentDisplayState(entry.status, entry.dueOn, today);
    const stateLabel = state === "paid" ? "Recebida" : state === "cancelled" ? "Cancelada" : state === "overdue" ? "Vencida"
      : state === "due_today" ? "Vence hoje" : state === "unscheduled" ? "Em aberto · sem vencimento" : `Em aberto · vence ${formatDate(entry.dueOn)}`;
    const tone = statusTone(state);
    const actionPending = Boolean(downPaymentAction);
    const isBusy = busyEntryId === entry.id;
    return <View testID="honorarium-down-payment" style={card.installment}>
      <View style={card.installmentHeading}>
        <View style={styles.flexible}>
          <Text style={styles.strong}>Entrada · {stateLabel}</Text>
          <Text style={styles.small}>{formatMoney(entry.amountCents)}{entry.status === "paid" && entry.receivedOn ? ` · Recebida em ${formatDate(entry.receivedOn)}` : ""}</Text>
        </View>
        <View accessibilityLabel={`Entrada ${stateLabel}`} style={card.statusIcon}>
          <Ionicons accessible={false} name={tone.icon} size={20} color={tone.color} />
        </View>
      </View>
      {entry.status === "planned" ? <View style={card.actions}>
        <ActionButton label="Marcar entrada como recebida" compact secondary disabled={Boolean(busyEntryId)} onPress={() => {
          setDownPaymentAction({ kind: "paid", date: isoDateToInput(today) }); setIssue("");
        }} />
        <ActionButton label="Alterar vencimento da entrada" compact secondary disabled={Boolean(busyEntryId)} onPress={() => {
          setEditingDownPaymentDue(true); setDownPaymentDueInput(isoDateToInput(entry.dueOn ?? "")); setIssue("");
        }} />
        <ActionButton label="Cancelar entrada" compact secondary disabled={Boolean(busyEntryId)} onPress={() => {
          setDownPaymentAction({ kind: "cancelled", date: "" }); setIssue("");
        }} />
      </View> : entry.status === "paid" ? <View style={card.actions}>
        <ActionButton label="Corrigir data recebida" compact secondary disabled={Boolean(busyEntryId)} onPress={() => {
          setDownPaymentAction({ kind: "edit_received", date: isoDateToInput(entry.receivedOn ?? today) }); setIssue("");
        }} />
        <ActionButton label="Desfazer recebimento da entrada" compact secondary disabled={Boolean(busyEntryId)} onPress={() => {
          setDownPaymentAction({ kind: "planned", date: "" }); setIssue("");
        }} />
      </View> : null}
      {editingDownPaymentDue && entry.status === "planned" ? <View style={styles.tight}>
        <DateField testID="honorarium-entry-edit-due-date" label="Novo vencimento da entrada" value={downPaymentDueInput}
          onChangeText={setDownPaymentDueInput} disabled={isBusy} />
        <View style={card.actions}>
          <ActionButton label="Salvar vencimento da entrada" disabled={isBusy} onPress={() => void saveDownPaymentDueDate()} />
          <ActionButton label="Manter vencimento da entrada" secondary disabled={isBusy} onPress={() => { setEditingDownPaymentDue(false); setDownPaymentDueInput(""); }} />
        </View>
      </View> : null}
      {actionPending ? <View style={card.confirmation}>
        {downPaymentAction?.kind === "paid" || downPaymentAction?.kind === "edit_received" ? <>
          <Text style={styles.small}>{downPaymentAction.kind === "edit_received" ? "Corrigir a data do recebimento da entrada." : `Confirme o recebimento de ${formatMoney(entry.amountCents)}.`}</Text>
          <DateField testID="honorarium-entry-confirm-received-date" label="Data recebida" value={downPaymentAction.date}
            onChangeText={(value) => setDownPaymentAction((current) => current ? { ...current, date: value } : null)} disabled={isBusy} />
        </> : <Text style={styles.small}>{downPaymentAction?.kind === "cancelled"
          ? `Cancelar a entrada de ${formatMoney(entry.amountCents)}? Ela permanecerá no histórico.`
          : `Desfazer o recebimento de ${formatMoney(entry.amountCents)}? A entrada volta a ficar em aberto.`}</Text>}
        <View style={card.actions}>
          <ActionButton label={downPaymentAction?.kind === "paid" ? "Confirmar recebimento da entrada"
            : downPaymentAction?.kind === "edit_received" ? "Salvar data recebida da entrada"
              : downPaymentAction?.kind === "cancelled" ? "Confirmar cancelamento da entrada" : "Confirmar reversão da entrada"}
            disabled={isBusy} onPress={() => void confirmDownPaymentAction()} />
          <ActionButton label="Voltar" secondary disabled={isBusy} onPress={() => setDownPaymentAction(null)} />
        </View>
      </View> : null}
      <View style={styles.divider} />
    </View>;
  };

  return <Card testID={testID ?? "honorarium-plan-card"}>
    <View style={card.titleRow}>
      <View style={styles.flexible}>
        <Text style={styles.eyebrow}>HONORÁRIOS PARCELADOS</Text>
        <Heading compact>{plan.description}</Heading>
      </View>
      <Text style={card.total}>{formatMoney(plan.totalCents)}</Text>
    </View>
    <Text style={styles.small}>{plan.clientName}{plan.caseLabel ? ` · ${plan.caseLabel}` : " · Sem processo"}</Text>
    {plan.downPayment ? <Text style={styles.small}>Entrada · {formatMoney(plan.downPayment.amountCents)} · {plan.downPayment.status === "paid"
      ? `recebida${plan.downPayment.receivedOn ? ` em ${formatDate(plan.downPayment.receivedOn)}` : ""}`
      : plan.downPayment.status === "cancelled" ? "cancelada" : `em aberto${plan.downPayment.dueOn ? ` · vence ${formatDate(plan.downPayment.dueOn)}` : ""}`}</Text> : null}
    <Text accessibilityLiveRegion="polite" style={styles.strong}>{plan.paidCount} de {plan.installmentCount} parcelas pagas · {plan.openCount} faltam · {overdueLabel}</Text>
    <Text style={styles.small}>{cancelledLabel} · denominador original: {plan.installmentCount} parcelas</Text>
    <View accessibilityRole="progressbar" accessibilityLabel={`${plan.paidCount} pagas, ${plan.overdueCount} vencidas, ${futureCount} a vencer e ${plan.cancelledCount} canceladas, de ${plan.installmentCount} parcelas originais`}
      accessibilityValue={{ min: 0, max: plan.installmentCount, now: Math.min(plan.installmentCount, plan.paidCount + plan.openCount + plan.cancelledCount) }}
      style={card.progressTrack}>
      {plan.paidCount > 0 ? <View accessible={false} style={[card.progressPaid, { width: share(plan.paidCount) }]} /> : null}
      {plan.overdueCount > 0 ? <View accessible={false} style={[card.progressOverdue, { width: share(plan.overdueCount) }]} /> : null}
      {futureCount > 0 ? <View accessible={false} style={[card.progressFuture, { width: share(futureCount) }]} /> : null}
      {plan.cancelledCount > 0 ? <View accessible={false} style={[card.progressCancelled, { width: share(plan.cancelledCount) }]} /> : null}
    </View>
    <View style={card.legend}>
      <Legend icon="checkmark-circle" label={`${plan.paidCount} pagas`} color={colors.green} />
      <Legend icon="alert-circle" label={overdueLabel} color={colors.error} />
      <Legend icon="time-outline" label={`${futureCount} a vencer`} color={colors.muted} />
      {plan.cancelledCount > 0 ? <Legend icon="close-circle" label={cancelledLabel} color={colors.muted} /> : null}
    </View>
    <View style={card.amounts}>
      <View style={card.amountBox}>
        <Text style={styles.eyebrow}>RECEBIDO</Text>
        <Text accessibilityLabel={`Recebido ${formatMoney(plan.receivedCents)}`} style={[styles.amount, card.received]}>{formatMoney(plan.receivedCents)}</Text>
      </View>
      <View style={card.amountBox}>
        <Text style={styles.eyebrow}>A RECEBER</Text>
        <Text accessibilityLabel={`A receber ${formatMoney(plan.receivableCents)}`} style={[styles.amount, card.receivable]}>{formatMoney(plan.receivableCents)}</Text>
      </View>
    </View>
    <Text style={styles.small}>{plan.nextDueOn ? `Próximo vencimento · ${formatDate(plan.nextDueOn)}` : "Nenhum próximo vencimento."}</Text>
    {message ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    <ActionButton label={expanded ? "Ocultar parcelas" : "Ver parcelas"} accessibilityHint="Mostra vencimentos, estados e ações de cada parcela do plano." secondary expanded={expanded} onPress={() => setExpanded((value) => !value)} />
    {expanded ? <View testID="honorarium-installments" style={styles.tight}>
      {renderDownPayment()}
      <Text style={styles.inputLabel}>Parcelas em aberto e pagas</Text>
      {activeInstallments.length ? activeInstallments.map(renderInstallment) : <Text style={styles.small}>Não há parcelas em aberto ou pagas.</Text>}
      {cancelledInstallments.length ? <View style={styles.tight}>
        <Text style={styles.inputLabel}>Parcelas canceladas · fora do cálculo do saldo</Text>
        {cancelledInstallments.map(renderInstallment)}
      </View> : null}
    </View> : null}
  </Card>;
}

function Legend({ icon, label, color }: { icon: "checkmark-circle" | "alert-circle" | "time-outline" | "close-circle"; label: string; color: string }) {
  return <View accessibilityLabel={label} style={card.legendItem}>
    <Ionicons accessible={false} name={icon} size={16} color={color} />
    <Text style={styles.small}>{label}</Text>
  </View>;
}

function confirmationText(installment: HonorariumPlanCardInstallment, status: "planned" | "paid" | "cancelled", today: string) {
  const amount = formatMoney(installment.amountCents);
  const date = formatDate(today);
  if (status === "paid") return `Confirme o recebimento de ${amount} em ${date}. Recebeu o valor completo? Se recebeu só uma parte, mantenha a parcela em aberto.`;
  if (status === "planned") return `Desfazer o recebimento de ${amount}? A parcela volta a ficar aberta e poderá aparecer como vencida conforme o vencimento.`;
  return `Cancelar a parcela de ${amount}? Ela ficará no histórico, fora do saldo a receber; o total original do plano continuará sendo ${installment.installmentCount} parcelas.`;
}

function formatDate(value: string | null) {
  if (!value) return "Sem data";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function formatInstant(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(date);
}

const card = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  total: { color: colors.wine, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] },
  progressTrack: { height: 14, width: "100%", flexDirection: "row", overflow: "hidden", borderRadius: radii.pill, backgroundColor: colors.line },
  progressPaid: { height: "100%", flexShrink: 0, backgroundColor: colors.green },
  progressOverdue: { height: "100%", flexShrink: 0, backgroundColor: colors.error },
  progressFuture: { height: "100%", flexShrink: 0, backgroundColor: colors.goldWash },
  progressCancelled: { height: "100%", flexShrink: 0, backgroundColor: colors.controlLine },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  legendItem: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: space.xxs },
  amounts: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  amountBox: { flexGrow: 1, flexBasis: 180, gap: space.xxs, padding: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radii.button, backgroundColor: colors.canvas },
  received: { color: colors.green, fontSize: 22 },
  receivable: { color: colors.wine, fontSize: 22 },
  installment: { gap: space.xs, paddingVertical: space.xs },
  installmentHeading: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  statusIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radii.control, backgroundColor: colors.canvas },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs },
  confirmation: { gap: space.xs, borderWidth: 1, borderColor: colors.goldDark, borderRadius: radii.button, backgroundColor: colors.goldWash, padding: space.sm },
});
