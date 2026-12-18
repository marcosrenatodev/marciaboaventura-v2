import { useMemo, useRef, useState, type RefObject } from "react";
import { Keyboard, Pressable, Text, View, type TextInputInstance, type ViewInstance } from "react-native";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton } from "@/components/Ui";
import { dateInputToIso, formatDateInputDraft, isoDateToInput } from "@/zoned-time";
import { colors, monthGrid, radii, space, styles } from "@/theme";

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
  const trigger = useRef<ViewInstance>(null);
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
    <ActionButton ref={trigger} testID={testID ? `${testID}-calendar-toggle` : undefined} label={calendarOpen ? "Fechar calendário" : "Escolher data no calendário"} secondary compact
      accessibilityHint="Abre um calendário para selecionar a data. A data também pode ser digitada no formato dia, mês e ano."
      expanded={calendarOpen} disabled={disabled} onPress={() => {
        if (!calendarOpen) Keyboard.dismiss();
        setMonth(monthKeyFor(value));
        setCalendarOpen((open) => !open);
      }} />
    {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
    {calendarOpen && !disabled ? <View testID={testID ? `${testID}-calendar` : undefined} accessibilityLabel={`Calendário de ${label}`} style={dateStyles.calendar}>
      <View style={monthGrid.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={() => setMonth((current) => shiftMonth(current, -1))}
          style={({ pressed }) => [monthGrid.arrowButton, pressed && styles.pressed]}>
          <Text style={monthGrid.arrow}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.strong, monthGrid.title]}>{monthTitle(month)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mês seguinte" onPress={() => setMonth((current) => shiftMonth(current, 1))}
          style={({ pressed }) => [monthGrid.arrowButton, pressed && styles.pressed]}>
          <Text style={monthGrid.arrow}>›</Text>
        </Pressable>
      </View>
      <View style={monthGrid.grid}>
        <View style={monthGrid.row}>{weekdays.map((weekday) => <Text key={weekday} style={monthGrid.weekday}>{weekday}</Text>)}</View>
        {Array.from({ length: 6 }, (_, week) => <View key={week} style={monthGrid.row}>{days.slice(week * 7, week * 7 + 7).map((day) => <Pressable key={day.key} accessibilityRole="button"
          accessibilityLabel={isoDateToInput(day.key)} accessibilityState={{ selected: selectedIso === day.key }}
          testID={selectedIso === day.key ? `${testID ?? "date-field"}-selected-day` : undefined}
          onPress={() => {
            onChangeText(isoDateToInput(day.key));
            setCalendarOpen(false);
            requestAnimationFrame(() => trigger.current?.focus?.());
          }}
          style={({ pressed }) => [monthGrid.day, selectedIso === day.key && monthGrid.selected, pressed && styles.pressed]}>
          <Text style={[monthGrid.number, !day.inMonth && monthGrid.outside, selectedIso === day.key && monthGrid.selectedNumber]}>{day.date}</Text>
        </Pressable>)}</View>)}
      </View>
    </View> : null}
  </View>;
}

const dateStyles = {
  field: { minWidth: 0, gap: space.xs },
  calendar: { padding: space.xs, borderWidth: 1, borderColor: colors.line, borderRadius: radii.card,
    backgroundColor: colors.paper, gap: space.xs },
};
