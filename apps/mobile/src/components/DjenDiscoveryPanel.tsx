import { useRef, useState } from "react";
import { Linking, Platform, Pressable, Text, View, useWindowDimensions, type TextInputInstance } from "react-native";
import { DjenDiscoveryPageLimit, DjenDiscoveryRequestSchema, DjenDiscoveryResponseSchema, formatCnjCaseNumber } from "@marcia/contracts";
import type { z } from "zod";
import type { ClientItem, CourtCaseDiscovery, CourtCaseDiscoveryResolution, MatterItem, ProfessionalOab } from "@/work-api";
import { CourtCaseDiscoveryQueue, type CourtCaseDiscoveryTarget } from "@/components/CourtCaseDiscoveryQueue";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton, Card, ChoiceButton, Heading } from "@/components/Ui";
import { DateField } from "@/components/DateField";
import { colors, styles } from "@/theme";
import { dateInputToIso, isoDateToInput } from "@/zoned-time";

type Query = z.infer<typeof DjenDiscoveryRequestSchema>;
type Page = z.infer<typeof DjenDiscoveryResponseSchema>;
type Candidate = Page["items"][number];
type FieldErrors = Partial<Record<"oabNumber" | "oabState" | "startDate" | "endDate", string>>;
const portal = "https://comunica.pje.jus.br/";
const states = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"], ["BA", "Bahia"],
  ["CE", "Ceará"], ["DF", "Distrito Federal"], ["ES", "Espírito Santo"], ["GO", "Goiás"], ["MA", "Maranhão"],
  ["MT", "Mato Grosso"], ["MS", "Mato Grosso do Sul"], ["MG", "Minas Gerais"], ["PA", "Pará"], ["PB", "Paraíba"],
  ["PR", "Paraná"], ["PE", "Pernambuco"], ["PI", "Piauí"], ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"],
  ["RS", "Rio Grande do Sul"], ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"],
  ["SP", "São Paulo"], ["SE", "Sergipe"], ["TO", "Tocantins"],
] as const;

function labelForState(code: string) {
  const match = states.find(([state]) => state === code);
  return match ? match.join(" · ") : "";
}

function dateDaysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

function validateFields(oabNumber: string, oabState: string, startDate: string, endDate: string, stateSelectionPending: boolean): FieldErrors {
  const errors: FieldErrors = {};
  if (!/^[0-9]{1,12}$/.test(oabNumber) || !/[1-9]/.test(oabNumber)) errors.oabNumber = "Informe o número da OAB";
  if (stateSelectionPending || !states.some(([code]) => code === oabState)) errors.oabState = "Selecione a UF da inscrição";
  const start = dateInputToIso(startDate);
  const end = dateInputToIso(endDate);
  if (!start) errors.startDate = "Informe uma data inicial válida.";
  if (!end) errors.endDate = "Informe uma data final válida.";
  if (start && end && end < start) errors.endDate = "A data final precisa ser igual ou posterior à inicial";
  if (start && end && end >= start && (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1 > 31) {
    errors.endDate = "Escolha um período de até 31 dias";
  }
  return errors;
}

export function DjenDiscoveryPanel({ search, existingNumbers, selectionBlocked, profileOab, onOpenProfile, clients, matters, loadPending, resolve, dismiss }: {
  search: (query: Query) => Promise<Page>;
  existingNumbers: ReadonlySet<string>;
  selectionBlocked: boolean;
  profileOab: ProfessionalOab | null;
  onOpenProfile: () => void;
  clients: ClientItem[];
  matters: MatterItem[];
  loadPending: () => Promise<CourtCaseDiscovery[]>;
  resolve: (id: string, input: CourtCaseDiscoveryResolution) => Promise<unknown>;
  dismiss: (id: string, expectedUpdatedAt: string) => Promise<void>;
}) {
  const today = dateDaysAgo(0);
  const [oabNumber, setOabNumber] = useState(profileOab?.oabNumber ?? "");
  const [oabState, setOabState] = useState<string>(profileOab?.oabState ?? "");
  const [stateQuery, setStateQuery] = useState(() => labelForState(profileOab?.oabState ?? ""));
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [activeStateIndex, setActiveStateIndex] = useState(-1);
  const [stateSelectionPending, setStateSelectionPending] = useState(false);
  const [startDate, setStartDate] = useState(() => isoDateToInput(dateDaysAgo(29)));
  const [endDate, setEndDate] = useState(() => isoDateToInput(today));
  const [periodMode, setPeriodMode] = useState<"last30" | "custom">("last30");
  const [pages, setPages] = useState<Page[]>([]);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [issue, setIssue] = useState("");
  const inFlight = useRef(false);
  const { width } = useWindowDimensions();
  const numberInput = useRef<TextInputInstance>(null);
  const stateInput = useRef<TextInputInstance>(null);
  const startInput = useRef<TextInputInstance>(null);
  const endInput = useRef<TextInputInstance>(null);

  const latest = pages.at(-1);
  const candidates = new Map<string, Candidate>();
  for (const page of pages) {
    for (const item of page.items) {
      const previous = candidates.get(item.caseNumber);
      if (!previous || item.availableOn > previous.availableOn) candidates.set(item.caseNumber, item);
    }
  }
  const selectedState = states.find(([code]) => code === oabState);
  const selectedStateLabel = selectedState ? `${selectedState[0]} · ${selectedState[1]}` : "";
  const stateOptions = states.filter(([code, name]) => {
    const normalizedQuery = normalize(stateQuery);
    return !normalizedQuery || normalize(`${code} ${name}`).includes(normalizedQuery);
  });
  const activeState = activeStateIndex >= 0 ? stateOptions[activeStateIndex] : undefined;
  const activeStateId = activeState ? `djen-uf-option-${activeState[0]}` : undefined;
  const discoveryTargets: CourtCaseDiscoveryTarget[] = [...candidates.values()].map((item) => ({
    id: item.discoveryId,
    caseNumber: item.caseNumber,
    tribunalCode: item.tribunalCode,
    availableOn: item.availableOn,
    status: item.discoveryStatus,
    updatedAt: item.discoveryUpdatedAt,
    existingCaseId: item.existingCaseId,
  }));

  function cancelStateSelection() {
    setStateQuery(selectedState ? `${selectedState[0]} ${selectedState[1]}` : "");
    setStatePickerOpen(false);
    setStateSelectionPending(false);
    setActiveStateIndex(-1);
  }

  function chooseState(code: string, name: string) {
    setOabState(code);
    setStateQuery(`${code} · ${name}`);
    setStatePickerOpen(false);
    setStateSelectionPending(false);
    setActiveStateIndex(-1);
    setFieldErrors((current) => ({ ...current, oabState: undefined }));
    if (Platform.OS === "web" && !stateInput.current?.isFocused?.()) {
      stateInput.current?.focus();
      requestAnimationFrame(() => setStatePickerOpen(false));
    }
  }

  function setSearchOab(oab: ProfessionalOab | null) {
    setOabNumber(oab?.oabNumber ?? "");
    setOabState(oab?.oabState ?? "");
    setStateQuery(labelForState(oab?.oabState ?? ""));
    setStatePickerOpen(false);
    setStateSelectionPending(false);
    setActiveStateIndex(-1);
    setFieldErrors((current) => ({ ...current, oabNumber: undefined, oabState: undefined }));
    setIssue("");
  }

  function choosePeriod(mode: "last30" | "custom") {
    setPeriodMode(mode);
    if (mode === "last30") {
      setStartDate(isoDateToInput(dateDaysAgo(29)));
      setEndDate(isoDateToInput(dateDaysAgo(0)));
    }
    setFieldErrors({});
  }

  async function load(page: number) {
    if (inFlight.current) return;
    const errors = validateFields(oabNumber.trim(), oabState, startDate, endDate, stateSelectionPending);
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setIssue("");
      if (errors.oabNumber) numberInput.current?.focus();
      else if (errors.oabState) stateInput.current?.focus();
      else if (errors.startDate) startInput.current?.focus();
      else if (errors.endDate) endInput.current?.focus();
      return;
    }
    if (page !== 1 && (!latest || !latest.hasMore || page !== latest.page + 1)) {
      setIssue("Não foi possível continuar esta busca. Altere a busca para começar novamente.");
      return;
    }
    const start = dateInputToIso(startDate);
    const end = dateInputToIso(endDate);
    if (!start || !end) return;
    const parsed = DjenDiscoveryRequestSchema.safeParse({ oabNumber: oabNumber.trim(), oabState, startDate: start, endDate: end, page });
    if (!parsed.success) {
      setIssue("Não foi possível validar a consulta. Confira os campos destacados.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setIssue("");
    setFieldErrors({});
    try {
      const result = await search(parsed.data);
      if (result.page !== page) throw new Error("O DJEN não confirmou a página solicitada.");
      setPages((current) => page === 1 ? [result] : [...current, result]);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível consultar o DJEN.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <Card testID="djen-discovery-panel">
    <Heading>Encontrar processos por OAB</Heading>
    <Text style={styles.small}>Busca publicações do DJEN no período e reúne os números CNJ encontrados. Processos sem publicação nesse período podem ficar de fora. Você escolhe o que cadastrar.</Text>
    {!latest ? <>
      {profileOab && oabNumber === profileOab.oabNumber && oabState === profileOab.oabState && !stateSelectionPending
        ? <Text style={styles.small}>OAB do perfil preenchida.</Text> : null}
      <View style={styles.actionRow}>
        {oabNumber || oabState || stateQuery ? <ActionButton label="Limpar OAB da busca" secondary compact
          disabled={busy} onPress={() => setSearchOab(null)} /> : null}
        {profileOab && (oabNumber !== profileOab.oabNumber || oabState !== profileOab.oabState || stateSelectionPending)
          ? <ActionButton label="Usar OAB do perfil" secondary compact disabled={busy} onPress={() => setSearchOab(profileOab)} /> : null}
        {!profileOab ? <ActionButton label="Cadastrar OAB no perfil" secondary compact
          disabled={busy} onPress={onOpenProfile} /> : null}
      </View>
      <View style={styles.tight}>
        <Text style={styles.inputLabel}>Número da OAB</Text>
        <AccessibleTextInput ref={numberInput} testID="djen-oab-number" accessibilityLabel="Número da OAB" keyboardType="number-pad"
          value={oabNumber} onChangeText={(value) => { setOabNumber(value.replace(/\D/g, "")); setFieldErrors((current) => ({ ...current, oabNumber: undefined })); }}
          maxLength={12} editable={!busy} autoComplete="off" style={[styles.input, fieldErrors.oabNumber ? { borderColor: colors.error } : null]} />
        {fieldErrors.oabNumber ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{fieldErrors.oabNumber}</Text> : null}
      </View>
      <View style={styles.tight}>
        <Text style={styles.inputLabel}>UF da inscrição</Text>
        <AccessibleTextInput ref={stateInput} testID="djen-oab-state" accessibilityLabel="UF da inscrição. Busque por sigla ou nome do estado."
          placeholder="Buscar UF por sigla ou nome" placeholderTextColor={colors.muted} autoCapitalize="characters"
          role="combobox" aria-autocomplete="list" aria-controls="djen-uf-listbox"
          aria-activedescendant={statePickerOpen ? activeStateId : undefined}
          accessibilityState={{ expanded: statePickerOpen }} aria-expanded={statePickerOpen}
          value={statePickerOpen ? stateQuery : selectedStateLabel}
          onFocus={() => { setStatePickerOpen(true); setStateSelectionPending(false); setStateQuery(selectedState ? `${selectedState[0]} ${selectedState[1]}` : ""); setActiveStateIndex(-1); }}
          onPressIn={() => { if (!statePickerOpen) { setStatePickerOpen(true); setStateQuery(selectedState ? `${selectedState[0]} ${selectedState[1]}` : ""); setStateSelectionPending(false); setActiveStateIndex(-1); } }}
          onChangeText={(value) => { setStateQuery(value); setStateSelectionPending(true); setStatePickerOpen(true); setActiveStateIndex(-1); setFieldErrors((current) => ({ ...current, oabState: undefined })); }}
          onKeyPress={(event) => {
            const key = event.nativeEvent.key;
            if (key === "ArrowDown") {
              if (!statePickerOpen) { setStatePickerOpen(true); setActiveStateIndex(0); }
              else setActiveStateIndex((index) => index < 0 ? 0 : Math.min(stateOptions.length - 1, index + 1));
            } else if (key === "ArrowUp") {
              if (!statePickerOpen) { setStatePickerOpen(true); setActiveStateIndex(Math.max(0, stateOptions.length - 1)); }
              else setActiveStateIndex((index) => index < 0 ? Math.max(0, stateOptions.length - 1) : Math.max(0, index - 1));
            } else if (key === "Enter" && statePickerOpen && activeStateIndex >= 0) {
              const choice = stateOptions[activeStateIndex];
              if (choice) chooseState(choice[0], choice[1]);
            } else if (key === "Escape" && statePickerOpen) cancelStateSelection();
            else if (key === "Tab" && statePickerOpen) cancelStateSelection();
          }}
          editable={!busy} autoComplete="off" style={[styles.input, fieldErrors.oabState ? { borderColor: colors.error } : null]} />
        {statePickerOpen ? <View testID="djen-uf-options" nativeID="djen-uf-listbox" accessibilityRole="list" role={"listbox" as never} accessibilityLabel="Estados e Distrito Federal" style={discoveryStyles.options}>
          {stateOptions.length ? stateOptions.map(([code, name], index) => <Pressable key={code} nativeID={`djen-uf-option-${code}`} role="option"
            accessibilityLabel={`${code} · ${name}`} accessibilityState={{ selected: oabState === code }} aria-selected={oabState === code}
            testID={`djen-uf-${code}`} onPress={() => chooseState(code, name)}
            style={({ pressed }) => [discoveryStyles.ufOption, activeStateIndex === index && discoveryStyles.ufOptionActive, pressed && styles.pressed]}>
            <Text style={[styles.text, activeStateIndex === index && discoveryStyles.ufOptionText]}>{code} · {name}</Text>
          </Pressable>) : <Text style={styles.small}>Nenhuma UF corresponde à busca.</Text>}
        </View> : null}
        {stateSelectionPending && statePickerOpen ? <Text style={styles.small}>Selecione uma opção da lista ou pressione Escape para manter a UF atual.</Text> : null}
        {fieldErrors.oabState ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{fieldErrors.oabState}</Text> : null}
      </View>
      <View style={styles.tight}>
        <Text style={styles.inputLabel}>Período da busca</Text>
        <View style={width < 480 ? styles.stack : discoveryStyles.periodChoices}>
          <ChoiceButton label="Últimos 30 dias" role="radio" variant="segment" selected={periodMode === "last30"}
            testID="djen-period-last30" onPress={() => choosePeriod("last30")} />
          <ChoiceButton label="Personalizar período" role="radio" variant="segment" selected={periodMode === "custom"}
            testID="djen-period-custom" onPress={() => choosePeriod("custom")} />
        </View>
      </View>
      <View style={width < 480 ? styles.stack : discoveryStyles.dateColumns}>
        <DateField inputRef={startInput} testID="djen-start-date" label="Data inicial" value={startDate}
          onChangeText={(value) => { setStartDate(value); setPeriodMode("custom"); setFieldErrors((current) => ({ ...current, startDate: undefined, endDate: undefined })); }}
          disabled={busy} error={fieldErrors.startDate} />
        <DateField inputRef={endInput} testID="djen-end-date" label="Data final" value={endDate}
          onChangeText={(value) => { setEndDate(value); setPeriodMode("custom"); setFieldErrors((current) => ({ ...current, endDate: undefined })); }}
          disabled={busy} error={fieldErrors.endDate} />
      </View>
      <Text style={styles.small}>As datas serão enviadas à fonte no padrão AAAA-MM-DD. O período inclui as duas datas e aceita até 31 dias corridos.</Text>
      <ActionButton testID="djen-search-button" label={busy ? "Consultando…" : "Buscar publicações no DJEN"} disabled={busy}
        accessibilityHint="Envia o número da OAB, a UF e o período ao DJEN. Entradas inválidas não são consultadas."
        onPress={() => void load(1)} />
    </> : <>
      <Text accessibilityLiveRegion="polite" style={styles.strong}>
        {candidates.size} {candidates.size === 1 ? "processo encontrado" : "processos encontrados"} nas páginas consultadas
      </Text>
      <Text style={styles.small}>{startDate} a {endDate} · Página {latest.page}
        {latest.sourceCount === null ? "" : ` · ${latest.sourceCount} publicações informadas pela fonte`}</Text>
      <Text style={styles.small}>Fonte: DJEN · Consultado em {new Date(latest.checkedAt).toLocaleString("pt-BR")}</Text>
      <Text style={styles.small}>Cobertura não confirmada: esta busca não garante que todos os processos ou publicações da inscrição foram encontrados. Confira diretamente no portal oficial.</Text>
      {new Set(pages.flatMap((page) => page.sourceCount === null ? [] : [page.sourceCount])).size > 1 ? <Text accessibilityLiveRegion="polite" style={styles.small}>A quantidade informada pela fonte mudou durante a consulta. Os resultados podem ter mudado entre páginas; confira no portal ou faça uma nova busca.</Text> : null}
      {latest.hasMore && latest.page < DjenDiscoveryPageLimit ? <Text style={styles.small}>Ainda há páginas a consultar; a lista mostrada está incompleta.</Text> : null}
      {pages.some(({ omittedCount }) => omittedCount > 0) ? <Text style={styles.small}>A busca omitiu itens com restrição indicada ou sem dados suficientes para conferência.</Text> : null}
      {!candidates.size ? <Text style={styles.small}>Nenhum processo elegível nesta busca até agora. Confira a inscrição e o período ou consulte a fonte oficial.</Text> : null}
      {selectionBlocked ? <Text style={styles.small}>Conclua ou descarte o cadastro em andamento antes de usar um resultado.</Text> : null}
      {[...candidates.values()].map((item) => {
        const number = formatCnjCaseNumber(item.caseNumber);
        const registered = item.alreadyRegistered || existingNumbers.has(item.caseNumber);
        return <View key={item.caseNumber} style={styles.tight}>
          <Text style={styles.strong}>{item.tribunalCode} · {number}</Text>
          <Text style={styles.small}>Publicação encontrada em {isoDateToInput(item.availableOn)}{registered ? " · ficha existente" : ""}
            {item.discoveryStatus === "linked" ? " · triado" : item.discoveryStatus === "dismissed" ? " · ignorado" : " · aguardando triagem"}</Text>
        </View>;
      })}
      {latest.hasMore && latest.page < DjenDiscoveryPageLimit ? <ActionButton label={busy ? "Consultando…" : "Carregar próxima página"}
        disabled={busy} onPress={() => void load(latest.page + 1)} /> : null}
      {latest.hasMore && latest.page === DjenDiscoveryPageLimit ? <Text style={styles.small}>Limite de páginas atingido. Divida o período em buscas menores ou confira no portal.</Text> : null}
      <ActionButton label="Alterar busca por OAB" secondary disabled={busy} onPress={() => { setPages([]); setIssue(""); }} />
    </>}
    <CourtCaseDiscoveryQueue searchItems={discoveryTargets} clients={clients} matters={matters}
      blocked={selectionBlocked || busy} loadPending={loadPending} resolve={resolve} dismiss={dismiss} />
    {issue ? <Text accessibilityLiveRegion="assertive" role="alert" style={styles.error}>{issue}</Text> : null}
    <ActionButton label="Abrir portal oficial do DJEN" secondary onPress={() => {
      void Linking.openURL(portal).catch(() => setIssue("Não foi possível abrir o portal do DJEN."));
    }} />
  </Card>;
}

const discoveryStyles = {
  options: { gap: 6, maxHeight: 280, overflow: "scroll" as const, padding: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
  ufOption: { minHeight: 48, justifyContent: "center" as const, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.paper },
  ufOptionActive: { borderColor: colors.goldDark, backgroundColor: colors.goldWash },
  ufOptionText: { color: colors.goldDark, fontWeight: "700" as const },
  periodChoices: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 },
  dateColumns: { flexDirection: "row" as const, gap: 12 },
};
