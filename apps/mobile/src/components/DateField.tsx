import { useMemo, useState, type RefObject } from "react";
import { Pressable, Text, View, type TextInputInstance } from "react-native";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton } from "@/components/Ui";
import { dateInputToIso, formatDateInputDraft, isoDateToInput } from "@/zoned-time";
import { colors, styles } from "@/theme";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function monthKeyFor(value: string) {
  const iso = dateInputToIso(value);
  if (iso) return iso.slice(0, 7);
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

function monthTitle(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year!, month! - 1, 1)))
    .replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase("pt-BR"));
}

function shiftMonth(key: string, offset: number) {
  const [year, month] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year!, month! - 1 + offset, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthDays(key: string) {
  const [year, month] = key.split("-").map(Number);
  const first = new Date(Date.UTC(year!, month! - 1, 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(year!, month! - 1, 1 - mondayOffset));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + index));
    return {
      date: date.getUTCDate(),
      key: date.toISOString().slice(0, 10),
      inMonth: date.getUTCMonth() === month! - 1,
    };
  });
}

export function DateField({ label, value, onChangeText, disabled = false, optional = false, error, testID, inputRef }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  disabled?: boolean;
  optional?: boolean;
  error?: string;
  testID?: string;
  inputRef?: RefObject<TextInputInstance | null>;
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [month, setMonth] = useState(() => monthKeyFor(value));
  const days = useMemo(() => monthDays(month), [month]);
  const selectedIso = dateInputToIso(value);

  return <View style={dateStyles.field}>
    <Text style={styles.inputLabel}>{label}{optional ? " · opcional" : ""}</Text>
    <AccessibleTextInput ref={inputRef} testID={testID} accessibilityLabel={`${label}${optional ? " (opcional)" : ""} · DD/MM/AAAA`}
      placeholder="DD/MM/AAAA" placeholderTextColor={colors.muted} value={value}
      onChangeText={(text) => onChangeText(formatDateInputDraft(text))} editable={!disabled}
      keyboardType="numbers-and-punctuation" maxLength={10} style={[styles.input, error ? { borderColor: colors.error } : null]} />
    <ActionButton testID={testID ? `${testID}-calendar-toggle` : undefined} label={calendarOpen ? "Fechar calendário" : "Escolher data no calendário"} secondary compact
      accessibilityHint="Abre um calendário para selecionar a data. A data também pode ser digitada no formato dia, mês e ano."
      expanded={calendarOpen} disabled={disabled} onPress={() => {
        setMonth(monthKeyFor(value));
        setCalendarOpen((open) => !open);
      }} />
    {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
    {calendarOpen && !disabled ? <View testID={testID ? `${testID}-calendar` : undefined} accessibilityLabel={`Calendário de ${label}`} style={dateStyles.calendar}>
      <View style={dateStyles.monthHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={() => setMonth((current) => shiftMonth(current, -1))}
          style={({ pressed }) => [dateStyles.monthButton, pressed && styles.pressed]}>
          <Text style={dateStyles.monthArrow}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.strong}>{monthTitle(month)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês seguinte" onPress={() => setMonth((current) => shiftMonth(current, 1))}
          style={({ pressed }) => [dateStyles.monthButton, pressed && styles.pressed]}>
          <Text style={dateStyles.monthArrow}>›</Text>
        </Pressable>
      </View>
      <View style={dateStyles.grid}>
        {weekdays.map((weekday) => <Text key={weekday} style={dateStyles.weekday}>{weekday}</Text>)}
        {days.map((day) => <Pressable key={day.key} accessibilityRole="button"
          accessibilityLabel={isoDateToInput(day.key)} accessibilityState={{ selected: selectedIso === day.key }}
          testID={selectedIso === day.key ? `${testID ?? "date-field"}-selected-day` : undefined}
          onPress={() => { onChangeText(isoDateToInput(day.key)); setCalendarOpen(false); }}
          style={({ pressed }) => [dateStyles.day, !day.inMonth && dateStyles.outside, selectedIso === day.key && dateStyles.selected, pressed && styles.pressed]}>
          <Text style={[dateStyles.dayText, selectedIso === day.key && dateStyles.selectedText]}>{day.date}</Text>
        </Pressable>)}
      </View>
    </View> : null}
  </View>;
}

const dateStyles = {
  field: { gap: 6 },
  calendar: { padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.canvas, gap: 8 },
  monthHeader: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 8 },
  monthButton: { width: 44, height: 44, alignItems: "center" as const, justifyContent: "center" as const, borderRadius: 10, backgroundColor: colors.wineWash },
  monthArrow: { color: colors.wine, fontSize: 28, lineHeight: 32 },
  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 2 },
  weekday: { flexBasis: "13.4%" as const, flexGrow: 1, minWidth: 34, paddingVertical: 8, color: colors.muted, fontSize: 12, fontWeight: "700" as const, textAlign: "center" as const },
  day: { flexBasis: "13.4%" as const, flexGrow: 1, minWidth: 34, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const, borderWidth: 2, borderColor: "transparent", borderRadius: 10, backgroundColor: colors.paper },
  outside: { backgroundColor: colors.canvas },
  selected: { backgroundColor: colors.wine, borderColor: colors.gold },
  dayText: { color: colors.ink, fontSize: 14, fontWeight: "600" as const },
  selectedText: { color: colors.paper },
};
