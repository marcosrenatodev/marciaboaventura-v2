import type { PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, styles } from "@/theme";

export function TimelineEntry({ children, date, source, last }: PropsWithChildren<{
  date: string;
  source: string;
  last: boolean;
}>) {
  return (
    <View testID="timeline-entry" style={timeline.entry}>
      <View aria-hidden style={timeline.rail}>
        <View style={timeline.dot} />
        {!last ? <View style={timeline.line} /> : null}
      </View>
      <View style={timeline.content}>
        <Text style={styles.eyebrow}>{source}</Text>
        {date ? <Text style={styles.small}>{date}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const timeline = StyleSheet.create({
  entry: { flexDirection: "row", gap: 12 },
  rail: { width: 16, alignItems: "center", paddingTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.gold, borderWidth: 1, borderColor: colors.goldDark },
  line: { flex: 1, width: 1, backgroundColor: colors.line },
  content: { flex: 1, minWidth: 0, gap: 7, paddingBottom: 18 },
});
