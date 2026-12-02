import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { bodyFont, colors, radii, shadows, space, styles } from "@/theme";

export type RelationOption = { id: string; label: string; detail?: string };

export function RelationPicker({ testID, label, emptyLabel, selectedId, options, onSelect, actionLabel, onAction, disabled = false }: {
  testID: string;
  label: string;
  emptyLabel: string;
  selectedId: string | null;
  options: RelationOption[];
  onSelect: (id: string | null) => void;
  actionLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [focused, setFocused] = useState(false);
  const triggerRef = useRef<ViewInstance | null>(null);
  const choices = [{ id: "", label: emptyLabel }, ...options];
  const optionCount = options.length + 1;
  const selected = options.find((option) => option.id === selectedId);
  const selectedLabel = selected?.label ?? emptyLabel;

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setActiveIndex(-1);
    if (returnFocus && Platform.OS === "web") requestAnimationFrame(() => triggerRef.current?.focus?.());
  }, []);

  const choose = useCallback((index: number) => {
    if (index === 0) onSelect(null);
    else {
      const option = options[index - 1];
      if (!option) return;
      onSelect(option.id);
    }
    close(true);
  }, [close, onSelect, options]);

  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const scope = document.getElementById(`${testID}-trigger`)?.closest(`[data-testid='${testID}']`);
    function onPointerDown(event: PointerEvent) {
      if (scope && event.target instanceof Node && !scope.contains(event.target)) close(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!scope?.contains(document.activeElement)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => index < 0
          ? (step > 0 ? 0 : optionCount - 1)
          : (index + step + optionCount) % optionCount);
      } else if (event.key === "Enter" && activeIndex >= 0 && document.activeElement?.id === `${testID}-trigger`) {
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
  }, [activeIndex, optionCount, close, open, testID, choose]);

  useEffect(() => {
    if (Platform.OS !== "web" || !open || activeIndex < 0) return;
    document.getElementById(`${testID}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, testID]);

  return <View testID={testID} style={[styles.tight, open && picker.activeLayer]}>
    <Text style={styles.inputLabel}>{label}</Text>
    <Pressable ref={triggerRef} nativeID={`${testID}-trigger`} testID={`${testID}-trigger`}
      accessibilityRole="button" role={Platform.OS === "web" ? "combobox" : undefined}
      accessibilityLabel={`${label}: ${selectedLabel}`}
      accessibilityState={{ expanded: open, disabled }}
      aria-expanded={open} aria-controls={open ? `${testID}-options` : undefined}
      aria-activedescendant={open && activeIndex >= 0 ? `${testID}-option-${activeIndex}` : undefined}
      disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => { setOpen((value) => !value); setActiveIndex(-1); }}
      style={({ pressed }) => [styles.input, picker.trigger, focused && styles.focused, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={picker.value}>{selectedLabel}</Text>
      <Ionicons accessible={false} name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
    </Pressable>
    {open && !disabled ? <View style={[picker.popover, Platform.OS === "web" && picker.anchored]}>
      <ScrollView testID={`${testID}-options`} nativeID={`${testID}-options`} style={picker.options}
        role={Platform.OS === "web" ? "listbox" as never : undefined}
        accessibilityLabel={`${label} opções`} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {choices.map((option, index) => <Pressable key={option.id || "none"}
          nativeID={`${testID}-option-${index}`} testID={`${testID}-option-${index}`}
          accessibilityRole="button" role={Platform.OS === "web" ? "option" : undefined}
          accessibilityLabel={option.label} accessibilityState={{ selected: option.id === (selectedId ?? "") }}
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
