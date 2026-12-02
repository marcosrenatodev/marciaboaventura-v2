import type { PropsWithChildren } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { colors, radii, space } from "@/theme";

type SkeletonProps = {
  width?: number | `${number}%`;
  height?: number;
  radius?: "line" | "card" | "pill" | "circle";
  style?: ViewStyle;
  testID?: string;
};

/** Static placeholder. It does not animate or initiate data requests. */
export function Skeleton({ width = "100%", height = 16, radius = "line", style, testID }: SkeletonProps) {
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={testID}
    style={[skeleton.base, radius === "card" && skeleton.card, radius === "pill" && skeleton.pill, radius === "circle" && skeleton.circle,
      { width, height }, style]} />;
}

/** One accessible loading announcement for a group of decorative placeholders. */
export function SkeletonGroup({ label, children, testID }: PropsWithChildren<{ label: string; testID?: string }>) {
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityLiveRegion="polite"
    testID={testID} style={skeleton.group}>{children}</View>;
}

export function SkeletonLines({ count = 2 }: { count?: number }) {
  return <View style={skeleton.lines}>{Array.from({ length: count }, (_, index) => <Skeleton key={index} width={index === count - 1 ? "68%" : "100%"} />)}</View>;
}

const skeleton = StyleSheet.create({
  base: { backgroundColor: colors.line, opacity: 0.72 },
  card: { borderRadius: radii.control },
  pill: { borderRadius: 999 },
  circle: { borderRadius: 999 },
  group: { gap: space.md },
  lines: { gap: space.xs },
});
