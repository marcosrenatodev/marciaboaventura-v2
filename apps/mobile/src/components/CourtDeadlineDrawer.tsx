import { useRef, useState, type RefObject } from "react";
import { Pressable, StyleSheet, Text, View, type TextInputInstance, type ViewInstance } from "react-native";
import { CourtPublicationDeadlineSaveSchema, type CourtPublicationSchema } from "@marcia/contracts";
import type { z } from "zod";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { DateField } from "@/components/DateField";
import { FormDrawer } from "@/components/FormDrawer";
import { ActionButton } from "@/components/Ui";
import { colors, styles } from "@/theme";
import { dateInputToIso, formatDateInputDraft, isoDateToInput } from "@/zoned-time";

type Publication = z.infer<typeof CourtPublicationSchema>;
type SaveInput = z.infer<typeof CourtPublicationDeadlineSaveSchema>;
type CountMode = "calendar" | "weekdays";

function suggestDate(baseOn: string | null, days: string, mode: CountMode | null): string | null {
  const count = Number(days);
  if (!baseOn || !mode || !Number.isInteger(count) || count < 1 || count > 365) return null;
  const date = new Date(`${baseOn}T12:00:00Z`);
  let remaining = count;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (mode === "calendar" || (date.getUTCDay() !== 0 && date.getUTCDay() !== 6)) remaining--;
  }
  return date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null;
}

export function CourtDeadlineDrawer({ publication, visible, active, returnFocusRef, onClose, onDiscard, onSave }: {
  publication: Publication;
  visible: boolean;
  active: boolean;
  returnFocusRef: RefObject<ViewInstance | null>;
  onClose: () => void;
  onDiscard: () => void;
  onSave: (input: SaveInput) => Promise<void>;
}) {
  const existing = publication.agendaDeadline;
  const citedStart = publication.deadlineMention?.startOn;
  const initialBase = existing?.baseOn ?? citedStart;
  const [title, setTitle] = useState(existing?.title ?? `Prazo · ${publication.communicationType ?? "Publicação DJEN"}`);
  const [base, setBase] = useState(initialBase ? isoDateToInput(initialBase) : "");
  const [due, setDue] = useState(existing ? isoDateToInput(existing.dueOn) : "");
  const [days, setDays] = useState("");
  const [mode, setMode] = useState<CountMode | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [issue, setIssue] = useState("");
  const inFlight = useRef(false);
  const baseInput = useRef<TextInputInstance>(null);
  const dueInput = useRef<TextInputInstance>(null);
  const baseOn = dateInputToIso(base);
  const dueOn = dateInputToIso(due);
  const suggestion = suggestDate(baseOn, days, mode);
  function changeDate(value: string, set: (text: string) => void) {
    set(formatDateInputDraft(value));
    setConfirmed(false);
    setIssue("");
  }

  async function save() {
    if (inFlight.current || !active) return;
    if (!baseOn) {
      setIssue("Informe a data base conferida na fonte oficial.");
      baseInput.current?.focus();
      return;
    }
    if (!dueOn) {
      setIssue("Informe o vencimento conferido.");
      dueInput.current?.focus();
      return;
    }
    if (dueOn < baseOn) {
      setIssue("O vencimento precisa ser igual ou posterior à data base.");
      dueInput.current?.focus();
      return;
    }
    const parsed = CourtPublicationDeadlineSaveSchema.safeParse({
      title, baseOn, dueOn, confirmed, expectedUpdatedAt: existing?.updatedAt ?? null,
    });
    if (!parsed.success) {
      setIssue(baseOn && dueOn && dueOn < baseOn
        ? "O vencimento precisa ser igual ou posterior à data base."
        : "Preencha o título e as datas válidas. Confirme a conferência antes de salvar.");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setIssue("");
    try { await onSave(parsed.data); }
    catch (error) { setIssue(error instanceof Error ? error.message : "Não foi possível salvar o prazo."); }
    finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const footer = discardPrompt
    ? <View style={styles.actionRow}>
      <ActionButton label="Continuar preenchendo" secondary onPress={() => setDiscardPrompt(false)} disabled={saving} />
      <ActionButton label="Sim, descartar" onPress={onDiscard} disabled={saving} />
    </View>
    : <View style={styles.actionRow}>
      <ActionButton label={saving ? "Salvando prazo…" : existing ? "Salvar prazo" : "Adicionar à Agenda"}
        disabled={saving || !active || !confirmed} onPress={() => void save()} />
      <ActionButton label="Descartar rascunho" secondary disabled={saving} onPress={() => setDiscardPrompt(true)} />
    </View>;

  return <FormDrawer visible={visible} title={existing ? "Editar prazo da Agenda" : "Criar prazo na Agenda"}
    testID="court-deadline-drawer" returnFocusRef={returnFocusRef} onClose={() => { if (!inFlight.current) onClose(); }} footer={footer}>
    <View style={styles.tight}>
      <Text style={styles.eyebrow}>Publicação do DJEN</Text>
      {citedStart ? <Text style={styles.text}>Início mencionado no texto: {isoDateToInput(citedStart)}.
        {publication.deadlineMention?.earlyReadingQualification ? " A publicação ressalva a leitura antecipada no Projudi." : ""}
      </Text> : <Text style={styles.small}>Preencha a data base consultando a comunicação oficial.</Text>}
    </View>
    <View style={styles.tight}>
      <Text style={styles.strong}>Nome do prazo</Text>
      <AccessibleTextInput accessibilityLabel="Nome do prazo" value={title} onChangeText={setTitle} maxLength={160}
        editable={!saving} style={styles.input} />
      <Text style={styles.strong}>Data base conferida</Text>
      <DateField inputRef={baseInput} testID="deadline-base-date" label="Data base conferida" value={base}
        onChangeText={(value) => changeDate(value, setBase)} disabled={saving}
        error={!baseOn && issue ? "Informe uma data base válida." : undefined} />
    </View>
    <View style={styles.tight}>
      <Text accessibilityRole="header" style={styles.strong}>Simular contagem</Text>
      <Text style={styles.small}>A simulação começa no dia seguinte à data base. A opção de segunda a sexta exclui apenas fins de semana. Confira feriados e suspensões.</Text>
      <AccessibleTextInput accessibilityLabel="Quantidade de dias" placeholder="Quantidade de dias" placeholderTextColor={colors.muted}
        value={days} onChangeText={(value) => setDays(value.replace(/\D/g, ""))} maxLength={3} keyboardType="number-pad"
        editable={!saving} style={styles.input} />
      <View style={deadlineStyles.actions}>
        <ActionButton label="Dias corridos" secondary={mode !== "calendar"} disabled={saving} onPress={() => setMode("calendar")} />
        <ActionButton label="Segunda a sexta" secondary={mode !== "weekdays"} disabled={saving} onPress={() => setMode("weekdays")} />
      </View>
      {suggestion ? <View style={styles.tight}>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>Vencimento sugerido: {isoDateToInput(suggestion)}.</Text>
        <ActionButton label="Usar data sugerida" secondary disabled={saving}
          onPress={() => changeDate(isoDateToInput(suggestion), setDue)} />
      </View> : null}
    </View>
    <View style={styles.tight}>
      <Text style={styles.strong}>Vencimento conferido</Text>
      <DateField inputRef={dueInput} testID="deadline-due-date" label="Vencimento conferido" value={due}
        onChangeText={(value) => changeDate(value, setDue)} disabled={saving}
        error={dueOn && baseOn && dueOn < baseOn ? "O vencimento precisa ser igual ou posterior à data base." : !dueOn && issue ? "Informe um vencimento válido." : undefined} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed, disabled: saving }}
        accessibilityLabel="Conferi a data base e o vencimento na fonte oficial" disabled={saving}
        onPress={() => setConfirmed((value) => !value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[deadlineStyles.confirmation, focused && styles.focused]}>
        <Text style={styles.buttonLabelSecondary} aria-hidden>{confirmed ? "☑" : "☐"}</Text>
        <Text style={[styles.text, styles.flexible]}>Conferi a data base e o vencimento na fonte oficial.</Text>
      </Pressable>
      {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
      {discardPrompt ? <Text accessibilityLiveRegion="assertive" style={styles.small}>Descartar as alterações deste painel?</Text> : null}
    </View>
  </FormDrawer>;
}

const deadlineStyles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  confirmation: { minHeight: 48, flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: 8 },
});
