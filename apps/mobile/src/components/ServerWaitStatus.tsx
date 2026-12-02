import { useEffect } from "react";
import { AccessibilityInfo, ActivityIndicator, Platform, Text, View } from "react-native";
import { colors, styles } from "@/theme";

export function ServerWaitStatus({ title, detail }: { title: string; detail: string }) {
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(`${title} ${detail}`);
  }, [title, detail]);

  return <View style={styles.serverWait}>
    <ActivityIndicator size="small" color={colors.goldDark} accessible={false} importantForAccessibility="no" />
    <View style={[styles.flexible, styles.tight]}>
      <Text accessibilityLiveRegion="polite" role={Platform.OS === "web" ? "status" : undefined} style={styles.strong}>{title}</Text>
      <Text style={styles.small}>{detail}</Text>
    </View>
  </View>;
}
