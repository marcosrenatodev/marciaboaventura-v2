import { useOfficeSearch } from "@/use-office-search";
import { useWorkData } from "@/work-api";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { clientHints, normalizeWorkspaceSearch, relationSearchKey } from "@/search";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { bodyFont, colors, radii, shadows, space, styles } from "@/theme";

export type RelationOption = { id: string; label: string; detail?: string };

type RelationPickerProps = {
  testID: string;
  label: string;
  emptyLabel: string;
  selectedId: string | null;
  options: RelationOption[];
  onSelect: (id: string | null) => void;
  actionLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
  inline?: boolean;
  fixed?: boolean;
};

export function ClientPicker(props: RelationPickerProps) {
  const { clients, fetchRecord } = useWorkData();
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<RelationOption>();
  const matches = useOfficeSearch(clients.length >= 100 ? term : "", "link", false, "client");
  const local = new Set(props.options.map(option => option.id));
  const extra = matches.items.filter(item => !local.has(item.id)).map(item => ({
    id: item.id, label: item.title, detail: item.detail,
  }));
  const hints = useMemo(() => clientHints(clients), [clients]);
  const contacts = useMemo(() => new Map(clients.map(client =>
    [client.id, client.email || client.phone || undefined])), [clients]);
  const options: RelationOption[] = [...props.options.map(option => ({
    ...option, detail: hints.get(option.id) ?? option.detail ?? contacts.get(option.id),
  })), ...extra];
  if (chosen && chosen.id === props.selectedId && !options.some(item => item.id === chosen.id)) options.push(chosen);
  return <RelationPicker {...props} options={options} remote={matches} onQuery={setTerm}
    onSelect={id => {
      const selected = extra.find(option => option.id === id);
      setChosen(selected);
      if (selected) void fetchRecord("client", selected.id).catch(() => {
        // Saving still checks the selected ID and active status in the current office.
      });
      props.onSelect(id);
    }} />;
}

export function RelationPicker({ testID, label, emptyLabel, selectedId, options, onSelect, actionLabel, onAction, disabled = false, inline = false, fixed = false, remote, onQuery }: RelationPickerProps & {
  remote?: ReturnType<typeof useOfficeSearch>;
  onQuery?: (text: string) => void;
}) {
  const instanceId = `relation-${useId().replace(/:/g, "")}`;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [focused, setFocused] = useState(false);
  const scopeRef = useRef<ViewInstance | null>(null);
  const triggerRef = useRef<ViewInstance | null>(null);
  const [query, setQuery] = useState("");
  const searchable = !fixed;
  const [limit, setLimit] = useState(4);
  const needle = normalizeWorkspaceSearch(query);
  const choices = useMemo<RelationOption[]>(() => {
    const clear = { id: "", label: emptyLabel };
    if (!searchable) return [clear, ...options];
    if (!needle) return selectedId ? [clear] : [];
    const serverIds = new Set(remote?.items.map(item => item.id));
    return options.filter(option => serverIds.has(option.id) || relationSearchKey(option.label, option.detail).includes(needle));
  }, [emptyLabel, needle, options, searchable, selectedId, remote?.items]);
  const optionCount = Math.min(choices.length, searchable ? limit : choices.length);
  const selected = options.find((option) => option.id === selectedId);
  const selectedLabel = selected?.label ?? emptyLabel;

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setLimit(4);
    setQuery(""); onQuery?.("");
    setActiveIndex(-1);
    if (returnFocus && Platform.OS === "web") requestAnimationFrame(() => triggerRef.current?.focus?.());
  }, [onQuery]);

  const choose = useCallback((index: number) => {
    const option = choices[index];
    if (disabled || !option) return;
    onSelect(option.id || null);
    close(true);
  }, [close, onSelect, choices, disabled]);

  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const scope = scopeRef.current as unknown as HTMLElement | null;
    function onPointerDown(event: PointerEvent) {
      if (scope && event.target instanceof Node && !scope.contains(event.target)) close(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing || !scope?.contains(document.activeElement)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!optionCount) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => index < 0
          ? (step > 0 ? 0 : optionCount - 1)
          : (index + step + optionCount) % optionCount);
      } else if (event.key === "Enter" && activeIndex >= 0 && [
        `${instanceId}-trigger`, `${instanceId}-search`,
      ].includes(document.activeElement?.id ?? "")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        choose(activeIndex);
      }
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [activeIndex, optionCount, close, open, instanceId, choose]);

  useEffect(() => {
    if (Platform.OS !== "web" || !open || activeIndex < 0) return;
    document.getElementById(`${instanceId}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, instanceId]);

  const anchored = Platform.OS === "web" && !inline && !searchable;

  return <View ref={scopeRef} testID={testID} style={[styles.tight, open && anchored && picker.activeLayer]}>
    <Text style={styles.inputLabel}>{label}</Text>
    <Pressable ref={triggerRef} nativeID={`${instanceId}-trigger`} testID={`${testID}-trigger`}
      accessibilityRole="button" role={Platform.OS === "web" ? "combobox" : undefined}
      accessibilityLabel={`${label}: ${selectedLabel}`}
      accessibilityState={{ expanded: open, disabled }}
      aria-expanded={open} aria-controls={open ? `${instanceId}-options` : undefined}
      aria-activedescendant={open && activeIndex >= 0 ? `${instanceId}-option-${activeIndex}` : undefined}
      disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => { if (open) close(false); else setOpen(true); }}
      style={({ pressed }) => [styles.input, picker.trigger, focused && styles.focused, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={picker.value}>{selectedLabel}</Text>
      <Ionicons accessible={false} name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
    </Pressable>
    {open && !disabled ? <View style={[picker.popover, anchored && picker.anchored]}>
      {searchable ? <AccessibleTextInput autoFocus nativeID={`${instanceId}-search`} testID={`${testID}-search`}
        accessibilityLabel={`Buscar em ${label}`} placeholder="Digite para buscar" placeholderTextColor={colors.muted}
        autoComplete="off" autoCorrect={false} maxLength={120} style={styles.input} value={query}
        aria-controls={`${instanceId}-options`} aria-activedescendant={activeIndex >= 0 ? `${instanceId}-option-${activeIndex}` : undefined}
        onChangeText={text => { setQuery(text); onQuery?.(text); setLimit(4); setActiveIndex(-1); }} /> : null}
      {remote?.pending ? <Text accessibilityLiveRegion="polite" style={styles.small}>Buscando…</Text> : null}
      {remote?.failed ? <Pressable accessibilityRole="button" onPress={remote.retry} style={picker.action}>
        <Text style={picker.actionLabel}>Busca parcial · tentar novamente</Text>
      </Pressable> : null}
      {searchable && needle && !optionCount && !remote?.pending && !remote?.failed ? <Text accessibilityLiveRegion="polite" style={styles.small}>Nenhum resultado nesta lista.</Text> : null}
      <ScrollView testID={`${testID}-options`} nativeID={`${instanceId}-options`} style={picker.options}
        role={Platform.OS === "web" ? "listbox" as never : undefined}
        accessibilityLabel={`${label} opções`} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {choices.slice(0, optionCount).map((option, index) => <Pressable key={option.id || "none"}
          nativeID={`${instanceId}-option-${index}`} testID={`${testID}-option-${index}`}
          accessibilityRole="button" role={Platform.OS === "web" ? "option" : undefined}
          accessibilityLabel={option.label} accessibilityHint={option.detail} accessibilityState={{ selected: option.id === (selectedId ?? "") }}
          aria-selected={option.id === (selectedId ?? "")}
          onPress={() => choose(index)}
          style={({ pressed }) => [picker.option, (pressed || activeIndex === index) && picker.optionActive]}>
          <View style={styles.flexible}>
            <Text numberOfLines={1} style={[picker.optionTitle, option.id === (selectedId ?? "") && picker.optionSelected]}>{option.label}</Text>
            {option.detail ? <Text numberOfLines={1} style={picker.optionDetail}>{option.detail}</Text> : null}
          </View>
          {option.id === (selectedId ?? "") ? <Ionicons accessible={false} name="checkmark" size={18} color={colors.goldDark} /> : null}
        </Pressable>)}
      </ScrollView>
      {searchable && choices.length > optionCount ? <Pressable accessibilityRole="button" onPress={() => setLimit(v => v + 4)}
        style={picker.action}><Text style={picker.actionLabel}>Ver mais</Text></Pressable> : null}
      {remote?.loadMore && !remote.pending && !remote.failed && choices.length <= optionCount ? <Pressable accessibilityRole="button" onPress={remote.loadMore}
        style={picker.action}><Text style={picker.actionLabel}>Mais resultados</Text></Pressable> : null}
      {actionLabel && onAction && !disabled ? <Pressable testID={`${testID}-action`} accessibilityRole="button"
        accessibilityLabel={actionLabel} onPress={() => { close(true); onAction(); }}
        style={({ pressed }) => [picker.action, pressed && picker.optionActive]}>
        <Ionicons accessible={false} name="add-circle-outline" size={18} color={colors.wine} />
        <Text style={picker.actionLabel}>{actionLabel}</Text>
      </Pressable> : null}
    </View> : null}
  </View>;
}

const picker = StyleSheet.create({
  activeLayer: { zIndex: 15 },
  trigger: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: space.xs },
  value: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: bodyFont, fontSize: 14, fontWeight: "500" },
  popover: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line,
    borderRadius: radii.button, padding: space.xxs, ...shadows.raised },
  anchored: { position: "absolute", top: "100%", left: 0, right: 0, zIndex: 15 },
  options: { maxHeight: 216 },
  option: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 48,
    paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radii.control },
  optionActive: { backgroundColor: colors.goldWash },
  optionSelected: { color: colors.wine, fontWeight: "700" },
  optionTitle: { color: colors.ink, fontFamily: bodyFont, fontSize: 14, fontWeight: "600" },
  optionDetail: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 16 },
  action: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 48, marginTop: space.xxs,
    paddingHorizontal: space.sm, borderTopWidth: 1, borderTopColor: colors.line, borderRadius: radii.control },
  actionLabel: { color: colors.wine, fontFamily: bodyFont, fontSize: 14, fontWeight: "700" },
});
