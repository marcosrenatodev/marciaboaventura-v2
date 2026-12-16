import { useState, type PropsWithChildren } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { colors, compactWidth, radii, space, styles } from "@/theme";

export function BrowseToolbar({ query, onQueryChange, label, clearLabel, placeholder, children, disabled = false }: PropsWithChildren<{
  disabled?: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  label: string;
  clearLabel: string;
  placeholder: string;
}>) {
  const { width } = useWindowDimensions();
  const horizontal = width >= compactWidth;
  const [focused, setFocused] = useState(false);
  const [clearFocused, setClearFocused] = useState(false);
  return <View style={[toolbar.region, horizontal && toolbar.horizontal]}>
    <View style={[toolbar.search, horizontal && styles.flexible, focused && styles.focused]}>
      <Ionicons accessible={false} name="search-outline" size={18} color={colors.muted} />
      <AccessibleTextInput editable={!disabled} accessibilityLabel={label} value={query} onChangeText={onQueryChange}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        placeholder={placeholder} placeholderTextColor={colors.muted}
        autoCorrect={false} autoComplete="off" returnKeyType="search" maxLength={120} style={[styles.input, toolbar.input]} />
      {query ? <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={clearLabel}
        onFocus={() => setClearFocused(true)} onBlur={() => setClearFocused(false)} onPress={() => onQueryChange("")}
        style={[toolbar.clear, clearFocused && styles.focused]}>
        <Ionicons accessible={false} name="close" size={18} color={colors.wine} />
      </Pressable> : null}
    </View>
    {children}
  </View>;
}

const toolbar = StyleSheet.create({
  region: { gap: space.xs },
  horizontal: { flexDirection: "row", alignItems: "center" },
  search: { flexDirection: "row", alignItems: "center", paddingLeft: space.sm, borderRadius: radii.card,
    minHeight: 48, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.paper },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: space.xs, paddingHorizontal: space.xs,
    borderWidth: 0, backgroundColor: "transparent" },
  clear: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.control,
    borderWidth: 2, borderColor: "transparent" },
});
