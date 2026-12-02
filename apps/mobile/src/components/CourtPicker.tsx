import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextInputInstance, type ViewInstance } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { TourAnchor } from "@/TourAnchors";
import { courtsForCaseRegistration, findCourtRegistration } from "@/court-portal-options";
import { bodyFont, colors, radii, shadows, space, styles } from "@/theme";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton } from "@/components/Ui";

type PickerMode = "closed" | "list" | "custom";
const triggerId = "court-picker-trigger";
const listId = "court-picker-listbox";

export function CourtPicker({ courtName, jurisdiction, triggerRef, onSelect, onPendingChange, disabled = false }: {
  courtName: string;
  jurisdiction: string;
  triggerRef: RefObject<ViewInstance | null>;
  onSelect: (name: string, jurisdiction: string) => void;
  onPendingChange: (pending: boolean) => void;
  disabled?: boolean;
}) {
  const known = findCourtRegistration(courtName);
  const [mode, setMode] = useState<PickerMode>("closed");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [customName, setCustomName] = useState("");
  const [customRegion, setCustomRegion] = useState("");
  const [focused, setFocused] = useState(false);
  const customField = useRef<TextInputInstance>(null);
  const escapeOwned = useRef(false);
  const open = mode !== "closed";
  const customIndex = courtsForCaseRegistration.length;

  const close = useCallback((returnFocus: boolean) => {
    setMode("closed");
    setActiveIndex(-1);
    onPendingChange(false);
    if (returnFocus && Platform.OS === "web") requestAnimationFrame(() => triggerRef.current?.focus?.());
  }, [onPendingChange, triggerRef]);

  const choose = useCallback((index: number) => {
    const selected = courtsForCaseRegistration[index];
    if (selected) {
      onSelect(selected.name, selected.jurisdiction);
      close(true);
      return;
    }
    setCustomName(known ? "" : courtName);
    setCustomRegion(known ? "" : jurisdiction);
    setMode("custom");
    onPendingChange(true);
    requestAnimationFrame(() => customField.current?.focus());
  }, [close, courtName, jurisdiction, known, onPendingChange, onSelect]);

  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const scope = document.getElementById(triggerId)?.closest("[data-testid='court-picker']");
    function onPointerDown(event: PointerEvent) {
      if (scope && event.target instanceof Node && !scope.contains(event.target)) close(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!scope?.contains(document.activeElement)) return;
      if (event.key === "Escape") {
        escapeOwned.current = true;
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      } else if (mode === "list" && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((index) => index < 0
          ? (step > 0 ? 0 : customIndex)
          : (index + step + customIndex + 1) % (customIndex + 1));
      } else if (mode === "list" && event.key === "Enter" && activeIndex >= 0 && document.activeElement?.id === triggerId) {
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
  }, [open, mode, activeIndex, customIndex, choose, close]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    function onKeyUp(event: KeyboardEvent) {
      if (event.key !== "Escape" || !escapeOwned.current) return;
      escapeOwned.current = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    document.addEventListener("keyup", onKeyUp, true);
    return () => document.removeEventListener("keyup", onKeyUp, true);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || mode !== "list" || activeIndex < 0) return;
    document.getElementById(`court-choice-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, mode]);

  return <View testID="court-picker" style={[styles.tight, open && picker.activeLayer]}>
    <Text style={styles.inputLabel}>Tribunal</Text>
    <TourAnchor id="cases.tribunal">
      <Pressable ref={triggerRef} nativeID={triggerId} testID={triggerId}
        accessibilityRole="button" role={Platform.OS === "web" ? "combobox" : undefined}
        accessibilityLabel={courtName ? `Tribunal: ${known?.code ?? courtName}` : "Selecionar tribunal"}
        accessibilityState={{ expanded: open, disabled }} aria-controls={mode === "list" ? listId : undefined}
        aria-expanded={open}
        aria-activedescendant={mode === "list" && activeIndex >= 0 ? `court-choice-${activeIndex}` : undefined}
        disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onPress={() => {
          if (open) { close(false); return; }
          setMode("list");
          setActiveIndex(-1);
        }}
        style={({ pressed }) => [styles.input, picker.trigger, focused && styles.focused, pressed && styles.pressed]}>
        <View style={styles.flexible}>
          {courtName ? <>
            <Text numberOfLines={1} style={picker.optionTitle}>{known?.code ?? courtName}</Text>
            {known ? <Text numberOfLines={1} style={picker.optionDetail}>{known.name}</Text> : null}
          </> : <Text style={styles.small}>Selecionar tribunal</Text>}
        </View>
        <Ionicons accessible={false} name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
      </Pressable>
    </TourAnchor>
    {open && !disabled ? <View style={[picker.popover, Platform.OS === "web" && picker.anchored]}>
      {mode === "list" ? <ScrollView testID="court-picker-options" nativeID={listId} style={picker.options}
        role={Platform.OS === "web" ? "listbox" as never : undefined}
        accessibilityLabel="Tribunais disponíveis" keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {courtsForCaseRegistration.map((court, index) => <Pressable key={court.code} nativeID={`court-choice-${index}`} testID={`court-option-${court.code}`}
          accessibilityRole="button" role={Platform.OS === "web" ? "option" : undefined}
          accessibilityLabel={`${court.code} · ${court.name}`} accessibilityState={{ selected: known?.code === court.code }} aria-selected={known?.code === court.code}
          onPress={() => choose(index)} style={({ pressed }) => [picker.option, (pressed || activeIndex === index) && picker.optionActive]}>
          <View style={styles.flexible}>
            <Text style={picker.optionTitle}>{court.code}</Text>
            <Text style={picker.optionDetail}>{court.name}</Text>
          </View>
          {known?.code === court.code ? <Ionicons accessible={false} name="checkmark" size={18} color={colors.goldDark} /> : null}
        </Pressable>)}
        <Pressable nativeID={`court-choice-${customIndex}`} accessibilityRole="button" role={Platform.OS === "web" ? "option" : undefined}
          accessibilityLabel="Outro tribunal" onPress={() => choose(customIndex)} style={({ pressed }) => [picker.option, picker.other, (pressed || activeIndex === customIndex) && picker.optionActive]}>
          <Ionicons accessible={false} name="add" size={17} color={colors.wine} />
          <Text style={styles.brand}>Outro tribunal</Text>
        </Pressable>
      </ScrollView> : <View style={picker.custom}>
        <Text style={styles.inputLabel}>Nome do tribunal</Text>
        <AccessibleTextInput ref={customField} testID="court-name-input" accessibilityLabel="Nome do outro tribunal" value={customName} onChangeText={setCustomName}
          maxLength={160} placeholder="Ex.: TRT9 ou Vara do Trabalho" placeholderTextColor={colors.muted} style={styles.input} />
        <Text style={styles.inputLabel}>Região ou UF (opcional)</Text>
        <AccessibleTextInput accessibilityLabel="Região do outro tribunal" value={customRegion} onChangeText={setCustomRegion}
          maxLength={120} placeholder="Ex.: PR" placeholderTextColor={colors.muted} style={styles.input} />
        <View style={styles.actionRow}>
          <ActionButton label="Cancelar tribunal personalizado" secondary compact onPress={() => close(true)} />
          <ActionButton label="Usar tribunal" compact disabled={!customName.trim()} onPress={() => {
            onSelect(customName.trim(), customRegion.trim());
            close(true);
          }} />
        </View>
      </View>}
    </View> : null}
  </View>;
}

const picker = StyleSheet.create({
  activeLayer: { zIndex: 15 },
  trigger: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingVertical: space.xs },
  anchored: { position: "absolute", top: "100%", left: 0, right: 0, zIndex: 15 },
  popover: { backgroundColor: colors.paper,
    borderWidth: 1, borderColor: colors.line, borderRadius: radii.button, padding: space.xxs, ...shadows.raised },
  options: { maxHeight: 300 },
  option: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 48, paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radii.control },
  optionActive: { backgroundColor: colors.goldWash },
  optionTitle: { color: colors.ink, fontFamily: bodyFont, fontSize: 14, fontWeight: "600" },
  optionDetail: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 16 },
  other: { borderTopWidth: 1, borderTopColor: colors.line },
  custom: { padding: space.xs, gap: space.xs },
});
