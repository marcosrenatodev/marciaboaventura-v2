import { useEffect, useMemo, useRef, useState } from "react";
import { useOfficeSearch } from "@/use-office-search";
import { Platform, type ViewInstance, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { ActionButton } from "@/components/Ui";
import { clientHints, normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { bodyFont, colors, radii, space, styles } from "@/theme";
import { useWorkData, type TaskItem } from "@/work-api";
import type { TaskLink } from "@/WorkspaceSearchNavigation";
import { isoDateToInput } from "@/zoned-time";

export function TaskOrigin({ origin, compact = false }: { compact?: boolean; origin: NonNullable<TaskItem["origin"]> }) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(!compact);
  if (!expanded) return <ActionButton compact secondary label="Ver publicação de origem · DJEN" onPress={() => setExpanded(true)} />;
  return <View style={styles.tight}>
    <Text style={styles.eyebrow}>DJEN · {origin.tribunalCode} {origin.environment === "homologation" ? "· Homologação" : ""}</Text>
    <Text style={styles.text}>{origin.communicationType || "Publicação"}
      {origin.availableOn ? " · disponibilizada em " + isoDateToInput(origin.availableOn) : ""}</Text>
    <Text style={styles.small}>Consultada em {new Date(origin.lastSeenAt).toLocaleString("pt-BR")}</Text>
    {origin.deadlineSourceInactive ? <Text style={styles.error}>Publicação inativa ou cancelada.</Text> : null}
    {origin.deadlineMention ? <Text style={styles.small}>Início citado no texto · {isoDateToInput(origin.deadlineMention.startOn)}
      {origin.deadlineMention.earlyReadingQualification ? " · sujeito à leitura antecipada" : ""}. Confira antes de registrar um prazo.</Text> : null}
    <ActionButton secondary compact label="Ver certidão do DJEN" onPress={() => {
      setFailed(false);
      void Linking.openURL(origin.certificateUrl).catch(() => setFailed(true));
    }} />
    {compact ? <ActionButton compact secondary label="Recolher publicação" onPress={() => setExpanded(false)} /> : null}
    {failed ? <Text accessibilityLiveRegion="assertive" style={styles.error}>Não foi possível abrir a certidão.</Text> : null}
  </View>;
}

type Choice = { kind: "Processo" | "Assunto" | "Cliente"; title: string; detail: string; label: string; link: TaskLink; active: boolean };


export function AgendaContextPicker({ value, disabled, onChange, entry, onPending }: {
  entry: "tarefa" | "compromisso" | "documento";
  onPending?: (pending: boolean) => void;
  value: TaskLink; disabled: boolean; onChange: (link: TaskLink) => void;
}) {
  const api = useWorkData();
  const router = useRouter();
  const [changing, setChanging] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const scope = useRef<ViewInstance>(null);
  const [limit, setLimit] = useState(4);
  const { clients, matters, courtCases } = api;
  const choices = useMemo(() => {
    const hints = clientHints(clients);
    const clientNames = new Map(clients.map(c => [c.id, c.displayName]));
    const folders = new Map(matters.map(m => [m.id, m]));
    const cases = value.courtCase && !courtCases.some(c => c.id === value.courtCase?.id)
      ? [value.courtCase, ...courtCases] : courtCases;
    const groups: Choice[][] = [
      cases.map(c => {
        const matter = c.matterId ? folders.get(c.matterId) : null;
        const client = c.clientId ? clientNames.get(c.clientId) ?? (matter?.client?.id === c.clientId ? matter.client.displayName : "Cliente vinculado")
          : matter?.client?.displayName ?? "Sem cliente vinculado";
        const title = c.caseNumber || c.label || c.courtName;
        const detail = [client, c.caseNumber && c.label, c.courtName !== title && c.courtName, matter?.title, c.jurisdiction].filter(Boolean).join(" · ");
        return { kind: "Processo" as const, title, detail, label: ["Processo", title, detail].filter(Boolean).join(" · "),
          link: { caseId: c.id, matterId: null, courtCase: c }, active: c.status === "active" };
      }),
      matters.map(m => ({ kind: "Assunto" as const, title: m.title, detail: m.client?.displayName ?? "Sem cliente vinculado",
        label: ["Assunto", m.title, m.client?.displayName].filter(Boolean).join(" · "),
        link: { matterId: m.id }, active: m.status !== "archived" })),
      clients.map(c => ({ kind: "Cliente" as const, title: c.displayName, detail: hints.get(c.id) || c.email || c.phone || "",
        label: ["Cliente", c.displayName, hints.get(c.id)].filter(Boolean).join(" · "), link: { clientId: c.id, matterId: null }, active: c.status === "active" })),
    ];
    return groups.map(group => group.map(choice => ({ ...choice, searchKey: relationSearchKey(choice.label, choice.detail) })));
  }, [clients, matters, courtCases, value.courtCase]);
  const selected = value.caseId ? choices[0].find(c => c.link.caseId === value.caseId)
    : value.matterId ? choices[1].find(c => c.link.matterId === value.matterId)
    : value.clientId ? choices[2].find(c => c.link.clientId === value.clientId) : null;
  const label = selected?.label ?? value.contextLabel ?? (value.caseId ? "Processo vinculado" : value.clientId ? "Cliente vinculado" : value.matterId ? "Assunto vinculado" : null);
  const open = !label || changing;
  const normalized = normalizeWorkspaceSearch(query);
  const remote = useOfficeSearch(open ? query : "", "link");
  const results = useMemo(() => {
    if (!open || !normalized) return [];
    const groups = choices.map(group => group.filter(c => c.active && c.searchKey.includes(normalized)));
    const rows: Choice[] = [];
    for (let i = 0; rows.length <= limit && groups.some(group => group[i]); i++) {
      for (const group of groups) if (group[i]) rows.push(group[i]);
    }
    const ids = new Set(rows.map(row => row.kind + (row.link.caseId || row.link.clientId || row.link.matterId)));
    for (const item of remote.items) {
      const kind = item.type === "case" ? "Processo" : item.type === "matter" ? "Assunto" : "Cliente";
      if (ids.has(kind + item.id)) continue;
      const label = [kind, item.title, item.detail].filter(Boolean).join(" · ");
      const link = { matterId: item.type === "matter" ? item.id : null, clientId: item.type === "client" ? item.id : null,
        caseId: item.type === "case" ? item.id : null, contextLabel: label };
      rows.push({ kind, title: item.title, detail: item.detail, active: true, label, link });
    }
    return rows;
  }, [choices, normalized, limit, open, remote.items]);
  function choose(link: TaskLink) {
    onChange({ ...link, origin: value.origin });
    onPending?.(false);
    setChanging(false);
    setQuery("");
    setLimit(4);
  }
  function update(text: string) {
    setQuery(text);
    setHighlight(-1);
    setLimit(4);
    onPending?.(!!text.trim());
  }
  useEffect(() => {
    if (Platform.OS !== "web" || disabled || !open || !normalized) return;
    const root = scope.current as unknown as HTMLElement | null;
    const handle = (e: KeyboardEvent) => {
      if (e.isComposing || !root?.contains(document.activeElement) || document.activeElement?.tagName !== "INPUT") return;
      const count = Math.min(limit, results.length);
      if (e.key === "Escape") { update(""); setChanging(false); }
      else if (count && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const step = e.key === "ArrowDown" ? 1 : -1;
        const index = highlight < 0 ? (step > 0 ? 0 : count - 1) : (highlight + step + count) % count;
        setHighlight(index);
        root.querySelectorAll('[role="button"][aria-label^="Vincular "]')[index]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && highlight >= 0 && highlight < count) choose(results[highlight]!.link);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener("keydown", handle, true);
    return () => document.removeEventListener("keydown", handle, true);
  });
  return <View ref={scope} style={styles.tight}>
    <Text style={styles.inputLabel}>Vincular a (opcional)</Text>
    {label ? <View style={[styles.card, styles.priority]}>
      <Text style={styles.strong}>{label}{selected && !selected.active ? " · Arquivado" : ""}</Text>
      <View style={styles.actionRow}>
        <ActionButton secondary compact disabled={disabled} label={changing ? "Fechar busca" : "Alterar"} onPress={() => { setChanging(!changing); update(""); }} />
        <ActionButton secondary compact disabled={disabled} label="Remover vínculo" onPress={() => choose({ matterId: null })} />
      </View>
      {entry !== "documento" && value.caseId && selected?.link.courtCase && !selected.link.courtCase.clientId && !matters.some(m => m.id === selected.link.courtCase?.matterId && m.client) ? <ActionButton compact secondary disabled={disabled}
        label="Revisar vínculo na ficha" onPress={() => router.push({ pathname: "/processo/[id]", params: { id: value.caseId! } })} /> : null}
    </View> : null}
    {open ? <BrowseToolbar label={entry === "documento" ? "Buscar vínculo do documento" : entry === "tarefa" ? "Buscar vínculo da tarefa" : "Buscar vínculo do compromisso"}
      clearLabel="Limpar busca de vínculo" placeholder="Digite nome, número ou assunto"
      disabled={disabled} query={query} onQueryChange={update} /> : null}
    {open && normalized ? <>
      <Text accessibilityLiveRegion="polite" style={styles.small}>{remote.pending ? "Buscando…" : `${Math.min(limit, results.length)} opções visíveis`}
        {highlight >= 0 && results[highlight] ? " · " + results[highlight].label : ""}</Text>
      {results.slice(0, limit).map(({ kind, title, detail, label: accessibleLabel, link }, index) => <Pressable
        key={kind + (link.caseId ?? link.matterId ?? link.clientId)}
        accessibilityRole="button"
        accessibilityLabel={`Vincular ${entry} a ${accessibleLabel}`}
        disabled={disabled}
        onPress={() => choose(link)}
        style={({ pressed }) => [taskContextStyles.result, (pressed || index === highlight) && taskContextStyles.resultPressed, disabled && taskContextStyles.resultDisabled]}>
        <View>
          <View style={taskContextStyles.resultHeading}>
            <Text style={taskContextStyles.kind}>{kind}</Text>
            <Text numberOfLines={1} style={taskContextStyles.resultTitle}>{title}</Text>
          </View>
          {detail ? <Text numberOfLines={1} style={taskContextStyles.resultDetail}>{detail}</Text> : null}
        </View>
      </Pressable>)}
      {remote.failed ? <ActionButton compact secondary label="Busca parcial · tentar novamente" onPress={remote.retry} /> : null}
      {onPending ? <ActionButton compact secondary label={label ? "Manter vínculo atual" : "Continuar sem vínculo"}
        disabled={disabled} onPress={() => { update(""); setChanging(false); }} /> : null}
      {!remote.pending && !remote.failed && !results.length && !api.courtCasesLoading && !api.courtCasesIssue ? <Text style={styles.small}>Nenhum vínculo encontrado nos registros carregados.</Text> : null}
      {results.length > limit ? <ActionButton secondary compact label="Mostrar mais opções" onPress={() => setLimit(limit + 4)} />
        : remote.loadMore ? <ActionButton compact secondary label="Ver mais" disabled={disabled || remote.pending} onPress={remote.loadMore} />
        : api.courtCasesNextCursor && (normalized.length < 2 || remote.failed) ? <ActionButton secondary compact disabled={disabled || api.courtCasesLoading}
          label={api.courtCasesLoading ? "Carregando…" : "Carregar mais processos desta visão"} onPress={() => void api.loadMoreCourtCases()} /> : null}
      {api.courtCasesIssue ? <Text style={styles.error}>{api.courtCasesIssue}</Text> : null}
    </> : null}
  </View>;
}

const taskContextStyles = StyleSheet.create({
  result: {
    minHeight: 60,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.control,
    backgroundColor: colors.paper,
    justifyContent: "center",
  },
  resultPressed: { borderColor: colors.goldDark, backgroundColor: colors.goldWash },
  resultDisabled: { opacity: 0.55 },
  resultHeading: { flexDirection: "row", alignItems: "center", gap: space.xs },
  kind: { flexShrink: 0, overflow: "hidden", borderRadius: radii.pill, paddingHorizontal: space.xs, paddingVertical: 2, color: colors.wine, backgroundColor: colors.wineWash, fontFamily: bodyFont, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  resultTitle: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: bodyFont, fontSize: 15, fontWeight: "600", lineHeight: 19 },
  resultDetail: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 16 },
});
