import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { SecretTextInput } from "@/components/SecretTextInput";
import { BrandLogo } from "@/components/BrandLogo";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState, type ComponentProps, type PropsWithChildren } from "react";
import { Link, type Href } from "expo-router";
import { AccessibilityInfo, Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useHydrationReady } from "@/useHydrationReady";
import { bodyFont, colors, headingFont, radii, space } from "@/theme";

export function AuthOpening() {
  const [reduceMotion, setReduceMotion] = useState(true);
  const [showStatus, setShowStatus] = useState(false);
  const [logoOpacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowStatus(true), 700);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      logoOpacity.stopAnimation();
      logoOpacity.setValue(1);
      return;
    }
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(logoOpacity, { toValue: 0.9, duration: 1_100, useNativeDriver: false }),
      Animated.timing(logoOpacity, { toValue: 1, duration: 1_100, useNativeDriver: false }),
    ]));
    pulse.start();
    return () => {
      pulse.stop();
      logoOpacity.stopAnimation();
      logoOpacity.setValue(1);
    };
  }, [logoOpacity, reduceMotion]);

  return <View testID="auth-opening-shell" style={styles.openingRoot}>
    <View style={styles.openingCard}>
      <Animated.View testID="auth-opening-logo" style={{ opacity: logoOpacity }}>
        <BrandLogo size="regular" />
      </Animated.View>
      <View style={styles.openingCopy}>
        <Text style={styles.openingName}>Márcia Boaventura</Text>
        <Text style={styles.openingDescriptor}>Advocacia · escritório</Text>
      </View>
      {showStatus ? <Text testID="auth-opening-status" accessibilityRole="progressbar" accessibilityLabel="Preparando o acesso ao escritório" accessibilityLiveRegion="polite" style={styles.openingStatus}>
        Preparando o acesso ao escritório…
      </Text> : null}
    </View>
  </View>;
}

export function AuthFrame({ title, subtitle, children }: PropsWithChildren<{ title: string; subtitle: string }>) {
  const { width } = useWindowDimensions();
  const hydrationReady = useHydrationReady();
  const wide = hydrationReady && width >= 1024;
  return (
    <KeyboardAvoidingView style={[styles.root, !wide && styles.rootMobile]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {wide ? <View style={styles.hero}>
        <View style={styles.brandLockup}>
          <BrandLogo size="regular" />
          <View style={styles.brandCopy}>
            <Text style={[styles.brandName, styles.heroBrandName]}>Márcia Boaventura</Text>
            <Text style={[styles.brandDescriptor, styles.heroFoot]}>Advocacia · escritório</Text>
          </View>
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>ESCRITÓRIO DE ADVOCACIA</Text>
          <Text style={styles.heroTitle}>O dia do escritório, organizado em um só lugar.</Text>
          <Text style={styles.heroText}>Processos, agenda, financeiro e documentos com o cuidado de sempre.</Text>
        </View>
      </View> : null}
      <ScrollView style={wide ? styles.formRegion : undefined} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, !wide && styles.cardMobile]}>
          {!wide ? <View style={styles.brandLockup}>
            <BrandLogo size="regular" />
            <View style={styles.brandCopy}>
              <Text style={styles.brandName}>Márcia Boaventura</Text>
              <Text style={styles.brandDescriptor}>Advocacia · escritório</Text>
            </View>
          </View> : null}
          <View style={styles.titleGroup}>
              <Text testID={title === "Acesse o escritório" ? "auth-welcome-title" : undefined} accessibilityRole="header" style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthChoiceButton({ icon, title, description, onPress, disabled, testID }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  description: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title}. ${description}`}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.choice, focused && styles.focused, pressed && styles.pressed, disabled && styles.choiceDisabled]}>
    <View style={styles.choiceIcon}><Ionicons accessible={false} name={icon} size={21} color={colors.wine} /></View>
    <View style={styles.choiceCopy}>
      <Text style={styles.choiceTitle}>{title}</Text>
      <Text style={styles.choiceDescription}>{description}</Text>
    </View>
    <Ionicons accessible={false} name="chevron-forward" size={19} color={colors.muted} />
  </Pressable>;
}

export function Field({ label, value, onChangeText, secureTextEntry, keyboardType, autoCapitalize = "none", textContentType, hint, feedback }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "number-pad";
  autoCapitalize?: "none" | "words" | "characters";
  textContentType?: "password" | "newPassword";
  hint?: string;
  feedback?: { message: string; met: boolean; progress?: number };
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {secureTextEntry ? <SecretTextInput
        fieldLabel={label}
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        textContentType={textContentType ?? "password"}
        style={styles.input}
        placeholderTextColor={colors.muted}
      /> : <AccessibleTextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        textContentType={textContentType ?? (keyboardType === "email-address" ? "emailAddress" : "none")}
        style={styles.input}
        placeholderTextColor={colors.muted}
      />}
      {feedback ? (
        <View style={styles.field}>
          {feedback.progress !== undefined ? (
            <View aria-hidden style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${feedback.progress * 100}%` }, feedback.met && styles.progressMet]} />
            </View>
          ) : null}
          <Text style={[styles.feedback, feedback.met && styles.feedbackMet]}>{feedback.message}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function AuthButton({ label, onPress, secondary, disabled, testID }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; testID?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.button, secondary && styles.buttonSecondary, focused && styles.focused, pressed && styles.pressed,
        disabled && (secondary ? styles.disabledSecondary : styles.disabled)]}>
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary, disabled && !secondary && styles.buttonTextDisabled]}>{label}</Text>
    </Pressable>
  );
}

export function AuthLink({ href, children }: PropsWithChildren<{ href: "/" | "/login" | "/setup" | "/forgot-password" | "/reset-password" }>) {
  return <Link href={href as Href} accessibilityRole="link" style={styles.link}>{children}</Link>;
}

export function StatusMessage({ children }: PropsWithChildren) {
  return <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.message}>{children}</Text>;
}

const styles = StyleSheet.create({
  openingRoot: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas, padding: space.xl },
  openingCard: { alignItems: "center", gap: space.md },
  openingCopy: { alignItems: "center", gap: 3 },
  openingName: { color: colors.ink, fontFamily: headingFont, fontSize: 22, textAlign: "center" },
  openingDescriptor: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, textAlign: "center" },
  openingStatus: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 20, marginTop: space.xs },
  root: { flex: 1, flexDirection: "row", backgroundColor: colors.canvas },
  rootMobile: { flexDirection: "column" },
  hero: { flex: 1, minWidth: 0, backgroundColor: colors.rail, paddingHorizontal: 56, paddingTop: 40, paddingBottom: 70, justifyContent: "space-between" },
  heroBrandName: { color: colors.railText },
  heroCopy: { maxWidth: 540, gap: space.sm },
  heroEyebrow: { color: colors.railGold, fontFamily: bodyFont, fontSize: 12, fontWeight: "700", letterSpacing: 1.5 },
  heroTitle: { color: colors.railText, fontFamily: headingFont, fontSize: 50, lineHeight: 58 },
  heroText: { color: colors.railMuted, fontFamily: bodyFont, fontSize: 18, lineHeight: 28 },
  heroFoot: { color: colors.railMuted, fontFamily: bodyFont, fontSize: 13 },
  formRegion: { flex: 1, minWidth: 430, backgroundColor: colors.canvas },
  scroll: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  card: { width: "100%", maxWidth: 490, alignSelf: "center", gap: space.lg },
  cardMobile: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: radii.panel, padding: space.xl },
  brandLockup: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.sm },
  brandCopy: { flex: 1, gap: 2 },
  brandName: { color: colors.ink, fontFamily: headingFont, fontSize: 19 },
  brandDescriptor: { color: colors.muted, fontFamily: bodyFont, fontSize: 13 },
  titleGroup: { gap: 6 },
  title: { color: colors.ink, fontFamily: headingFont, fontSize: 34, fontWeight: "500" },
  subtitle: { color: colors.muted, fontFamily: bodyFont, fontSize: 16, lineHeight: 24 },
  field: { gap: 7 },
  label: { color: colors.ink, fontFamily: bodyFont, fontSize: 15, fontWeight: "700" },
  feedback: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 20 },
  feedbackMet: { color: colors.green, fontWeight: "600" },
  progressTrack: { height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: colors.line },
  progressFill: { height: 4, backgroundColor: colors.wine },
  progressMet: { backgroundColor: colors.green },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.controlLine, borderRadius: radii.button, color: colors.ink, backgroundColor: colors.paper, paddingHorizontal: 14, fontFamily: bodyFont, fontSize: 16 },
  button: { minHeight: 54, borderWidth: 1, borderColor: colors.wine, borderRadius: radii.button, backgroundColor: colors.wine, alignItems: "center", justifyContent: "center", paddingHorizontal: space.md },
  buttonSecondary: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.wine },
  buttonText: { color: colors.primaryForeground, fontFamily: bodyFont, fontSize: 16, fontWeight: "700", textAlign: "center" },
  buttonTextSecondary: { color: colors.wine },
  buttonTextDisabled: { color: colors.paper },
  focused: { borderWidth: 3, borderColor: colors.focus },
  pressed: { transform: [{ scale: 0.99 }] },
  disabled: { opacity: 1, backgroundColor: colors.disabledPrimary, borderColor: colors.controlLine },
  disabledSecondary: { opacity: 1, backgroundColor: colors.disabledSecondary, borderColor: colors.controlLine },
  choice: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderColor: colors.controlLine, borderRadius: radii.card, backgroundColor: colors.paper, paddingHorizontal: space.sm, paddingVertical: space.xs },
  choiceIcon: { width: 42, height: 42, borderRadius: radii.control, alignItems: "center", justifyContent: "center", backgroundColor: colors.wineWash },
  choiceCopy: { flex: 1, minWidth: 0, gap: 2 },
  choiceTitle: { color: colors.ink, fontFamily: bodyFont, fontSize: 16, fontWeight: "700" },
  choiceDescription: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, lineHeight: 18 },
  choiceDisabled: { backgroundColor: colors.disabledSecondary },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.line },
  dividerLabel: { color: colors.muted, fontFamily: bodyFont, fontSize: 13 },
  link: { color: colors.wine, textDecorationLine: "underline", fontFamily: bodyFont, fontSize: 15, fontWeight: "700", alignSelf: "flex-start", paddingVertical: 10 },
  message: { color: colors.wine, backgroundColor: colors.wineWash, borderRadius: radii.control, padding: space.sm, fontFamily: bodyFont, fontSize: 15, lineHeight: 22 },
});
