import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type PropsWithChildren, type ReactNode, type Ref } from "react";
import { useRouter, type Href } from "expo-router";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance, type StyleProp, type ViewInstance, type ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useDemo } from "@/demo";
import { useAuth } from "@/auth";
import { useWorkData } from "@/work-api";
import { colors, compactWidth, desktopWidth, headingFont, radii, styles } from "@/theme";
import { BrandLogo } from "@/components/BrandLogo";
import { TourScrollContext, useTourAnchorRegistry, type TourMeasure, type TourRect } from "@/TourAnchors";
import { TourHelpActionContext, type GuidedTourScreenId } from "@/TourHelpAction";

export function Screen({ title, subtitle, eyebrow, headerAction, scrollToTop, tourScreenId, workspaceNavigation = false, children }: PropsWithChildren<{ title: string; subtitle?: string; eyebrow?: string; headerAction?: ReactNode; scrollToTop?: number; tourScreenId?: GuidedTourScreenId; workspaceNavigation?: boolean }>) {
  const router = useRouter();
  const { session, demoMode, signOut, exitDemo } = useAuth();
  const { sessionInfo, issue } = useWorkData();
  const tourHelpContext = useContext(TourHelpActionContext);
  const tourHelpAction = tourHelpContext?.action && (!tourScreenId || tourHelpContext.activeScreenId === tourScreenId)
    ? tourHelpContext.action
    : null;
  const { width, fontScale } = useWindowDimensions();
  const desktop = width >= desktopWidth;
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollOffset = useRef(0);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const tourAnchors = useTourAnchorRegistry();
  const demo = demoMode;
  const compactHeader = width < compactWidth || fontScale > 1.2;
  useEffect(() => {
    if (Platform.OS === "web") return;
    const shown = Keyboard.addListener("keyboardDidShow", (event) => setKeyboardHeight(event.endCoordinates.height));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboardHeight(0));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  useEffect(() => {
    if (scrollToTop === undefined || scrollToTop === 0) return;
    const frame = requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [scrollToTop]);

  const ensureTourTargetVisible = useCallback(async (measureTarget: TourMeasure, keyboardScreenY?: number) => {
    const scrollView = scrollRef.current as (ScrollViewInstance & { measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void }) | null;
    const target = await measureTarget();
    if (!target || !scrollView?.measureInWindow || viewportHeight.current <= 0) return;
    const viewport = await new Promise<TourRect | null>((resolve) => {
      if (!scrollView.measureInWindow) {
        resolve(null);
        return;
      }
      scrollView.measureInWindow((x, y, measuredWidth, measuredHeight) => {
        resolve([x, y, measuredWidth, measuredHeight].every(Number.isFinite) ? { x, y, width: measuredWidth, height: measuredHeight } : null);
      });
    });
    if (!viewport) return;

    const targetTop = target.y - viewport.y;
    const targetBottom = targetTop + target.height;
    const inset = 20;
    const visibleBottom = keyboardScreenY === undefined
      ? viewport.y + viewportHeight.current
      : Math.min(viewport.y + viewport.height, keyboardScreenY);
    const safeBottom = visibleBottom - viewport.y - inset;
    if (targetTop >= inset && targetBottom <= safeBottom) return;
    const desiredTop = target.height > viewportHeight.current - inset * 2
      ? inset
      : targetTop < inset ? inset : safeBottom - target.height;
    const delta = targetTop - desiredTop;
    if (Math.abs(delta) < 1) return;

    const maximumOffset = Math.max(0, contentHeight.current - viewportHeight.current);
    const nextOffset = Math.max(0, Math.min(maximumOffset, scrollOffset.current + delta));
    if (Math.abs(nextOffset - scrollOffset.current) < 1) return;
    scrollView.scrollTo({ y: nextOffset, animated: false });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, []);
  const tourScrollContext = useMemo(() => ({ ensureVisible: ensureTourTargetVisible }), [ensureTourTargetVisible]);

  return (
    <TourScrollContext.Provider value={tourScrollContext}>
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={screenStyles.shell}>
      {workspaceNavigation && desktop ? <WorkspaceNavigationRail selected="processos" /> : null}
      <View style={screenStyles.main}>
      <View style={[styles.demo, !demo && screenStyles.connectedBar]}>
        <View testID="workspace-session-bar" aria-busy={!demo && !sessionInfo} style={screenStyles.sessionBar}>
          {!desktop ? <BrandLogo size="tiny" /> : null}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {demo || !sessionInfo || issue ? <Text style={[styles.demoTitle, !demo && screenStyles.connectedTitle]}>{demo ? "Demonstração · dados inteiramente fictícios" : issue ? "Conexão com o escritório" : "Aguardando conexão segura com o escritório"}</Text> : null}
            {demo || issue || !sessionInfo ? <Text accessibilityLiveRegion="polite" style={styles.demoText}>{demo ? "Exemplos fictícios · somente nesta sessão" : issue ?? "Aguardando confirmação da sessão na API."}</Text> : null}
          </View>
          {desktop ? tourHelpAction : null}
          {session ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActionButton compact label="Sair" accessibilityLabel="Sair da conta" secondary onPress={() => {
              void signOut();
              router.replace("/");
            }} />
          </View> : demoMode ? <ActionButton compact label="Encerrar" accessibilityLabel="Encerrar demonstração" secondary onPress={exitDemo} /> : null}
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}>
        <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, desktop && screenStyles.desktopContent, keyboardHeight > 0 && { paddingBottom: 40 + keyboardHeight }]} keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
          onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; tourAnchors.notifyLayout(); }}
          onContentSizeChange={(_contentWidth, height) => { contentHeight.current = height; tourAnchors.notifyLayout(); }}
          onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; tourAnchors.notifyLayout(); }}>
          <View style={[screenStyles.pageHeader, compactHeader && screenStyles.pageHeaderCompact]}>
            <View style={brandStyles.titleCopy}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text accessibilityRole="header" style={[styles.title, desktop && screenStyles.desktopTitle]}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {headerAction || (!desktop && tourHelpAction) ? <View style={[screenStyles.headerActions, compactHeader && screenStyles.headerActionsCompact]}>
              {headerAction}
              {!desktop ? tourHelpAction : null}
            </View> : null}
          </View>
          {children}
          <Text style={styles.small}>{demo ? "As mudanças ficam somente nesta sessão. Ao recarregar ou fechar o app, os exemplos recomeçam." : "Dados exibidos pela API do escritório. Se a conexão ou sessão falhar, os registros não serão apresentados como salvos."}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
      </View>
      </View>
    </SafeAreaView>
    </TourScrollContext.Provider>
  );
}

const workspaceRailDestinations = [
  { id: "today", label: "Hoje", icon: "sunny-outline", href: "/(tabs)" },
  { id: "processos", label: "Processos", icon: "folder-open-outline", href: "/processos" },
  { id: "agenda", label: "Agenda", icon: "calendar-outline", href: "/agenda" },
  { id: "financeiro", label: "Financeiro", icon: "wallet-outline", href: "/financeiro" },
  { id: "arquivos", label: "Arquivos", icon: "document-text-outline", href: "/arquivos" },
  { id: "pesquisa", label: "Pesquisa", icon: "search-outline", href: "/pesquisa" },
  { id: "conteudo", label: "Conteúdo", icon: "megaphone-outline", href: "/conteudo" },
  { id: "conta", label: "Conta", icon: "shield-checkmark-outline", href: "/seguranca" },
] as const;

function WorkspaceNavigationRail({ selected }: { selected: (typeof workspaceRailDestinations)[number]["id"] }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, demoMode } = useAuth();
  return <View style={[screenStyles.workspaceRail, { paddingBottom: Math.max(8, insets.bottom) }]}>
    <View style={screenStyles.railBrand}>
      <BrandLogo size="regular" />
      <View style={screenStyles.railBrandCopy}>
        <Text style={screenStyles.railBrandName}>Márcia Boaventura</Text>
        <Text style={screenStyles.railBrandSubtitle}>Advocacia · escritório</Text>
      </View>
    </View>
    <View accessibilityRole="tablist" aria-label="Áreas do escritório" style={screenStyles.railLinks}>
      {workspaceRailDestinations.slice(0, 7).map((destination) => <WorkspaceRailLink key={destination.id} destination={destination}
        selected={selected === destination.id} onPress={() => router.replace(destination.href as Href)} />)}
    </View>
    <View style={screenStyles.railAccount}>
      <WorkspaceRailLink destination={workspaceRailDestinations[7]} selected={selected === "conta"}
        onPress={() => router.replace(workspaceRailDestinations[7].href as Href)} />
      <Text numberOfLines={1} style={screenStyles.railProfile}>{session?.user.name ?? (demoMode ? "Demonstração local" : "Escritório")}</Text>
    </View>
  </View>;
}

function WorkspaceRailLink({ destination, selected, onPress }: {
  destination: (typeof workspaceRailDestinations)[number]; selected: boolean; onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="tab" accessibilityLabel={destination.label} accessibilityState={{ selected }} aria-selected={selected}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [screenStyles.railItem, selected && screenStyles.railSelected, focused && styles.focused, pressed && styles.pressed]}>
    <Ionicons accessible={false} name={destination.icon as keyof typeof Ionicons.glyphMap} size={20} color={selected ? colors.railGold : colors.railMuted} />
    <Text style={[screenStyles.railText, selected && screenStyles.railTextSelected]}>{destination.label}</Text>
    {selected ? <View style={screenStyles.railMarker} /> : null}
  </Pressable>;
}

const brandStyles = StyleSheet.create({
  titleCopy: { flex: 1, minWidth: 0, gap: 4 },
});

const screenStyles = StyleSheet.create({
  desktopContent: { maxWidth: 1200, paddingHorizontal: 40, paddingTop: 32 },
  desktopTitle: { fontSize: 40, lineHeight: 48 },
  shell: { flex: 1, flexDirection: "row", minWidth: 0 },
  main: { flex: 1, minWidth: 0 },
  workspaceRail: { width: 256, backgroundColor: colors.rail, paddingTop: 18 },
  railBrand: { paddingHorizontal: 18, paddingBottom: 22, gap: 12 },
  railBrandCopy: { borderLeftWidth: 2, borderLeftColor: colors.railGold, paddingLeft: 11 },
  railBrandName: { color: colors.railText, fontFamily: headingFont, fontSize: 18 },
  railBrandSubtitle: { color: colors.railMuted, fontSize: 12 },
  railLinks: { flex: 1, gap: 4, paddingHorizontal: 12, paddingVertical: 8 },
  railItem: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: radii.control, borderWidth: 2, borderColor: "transparent" },
  railSelected: { backgroundColor: colors.railActive },
  railText: { flex: 1, color: colors.railMuted, fontSize: 15 },
  railTextSelected: { color: colors.railText, fontWeight: "700" },
  railMarker: { width: 3, height: 24, borderRadius: 2, backgroundColor: colors.railGold },
  railAccount: { borderTopWidth: 1, borderTopColor: colors.railBorder, paddingTop: 10, paddingHorizontal: 12, gap: 8 },
  railProfile: { paddingHorizontal: 12, color: colors.railMuted, fontSize: 12 },
  sessionBar: { width: "100%", maxWidth: 1152, minHeight: 48, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 12 },
  connectedBar: { backgroundColor: colors.canvas },
  connectedTitle: { color: colors.ink },
  pageHeader: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 20, paddingBottom: 6 },
  pageHeaderCompact: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  headerActions: { maxWidth: 480, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 8 },
  headerActionsCompact: { width: "100%", maxWidth: undefined, justifyContent: "flex-start" },
});

export function Card({ children, style, testID }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; testID?: string }>) {
  return <View testID={testID} style={[styles.card, style]}>{children}</View>;
}

export function Heading({ children, numberOfLines, compact = false }: PropsWithChildren<{ numberOfLines?: number; compact?: boolean }>) {
  return <Text accessibilityRole="header" numberOfLines={numberOfLines} style={[styles.heading, compact && styles.headingCompact]}>{children}</Text>;
}

export function ActionButton({ label, accessibilityLabel, onPress, secondary, gold, icon, accessibilityHint, disabled, compact, testID, ref, expanded, selected }: {
  label: string; accessibilityLabel?: string; onPress: () => void; secondary?: boolean; gold?: boolean; icon?: ComponentProps<typeof Ionicons>["name"]; accessibilityHint?: string; disabled?: boolean; compact?: boolean; testID?: string;
  ref?: Ref<ViewInstance>; expanded?: boolean; selected?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable ref={ref} testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityHint={accessibilityHint} accessibilityState={{ disabled: Boolean(disabled), expanded, selected }} aria-pressed={selected}
      disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.button, compact && styles.buttonCompact, secondary && styles.buttonSecondary, gold && styles.buttonGold, focused && styles.focused,
        pressed && styles.pressed, disabled && (secondary ? styles.buttonSecondaryDisabled : styles.buttonDisabled)]}>
      <View style={styles.buttonContent}>
        {icon ? <Ionicons accessible={false} name={icon} size={compact ? 17 : 19} color={disabled ? colors.muted : gold ? colors.goldForeground : secondary ? colors.wine : colors.primaryForeground} /> : null}
        <Text style={[styles.buttonLabel, compact && styles.buttonLabelCompact, secondary && styles.buttonLabelSecondary, gold && styles.buttonLabelGold,
          disabled && !secondary && styles.buttonLabelDisabled]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function ChoiceButton({ label, description, selected, onPress, accessibilityLabel, role = "radio", variant = "card", style, testID }: {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  role?: "radio" | "checkbox" | "button";
  variant?: "card" | "segment";
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  const choiceStyle = variant === "segment" ? styles.segment : styles.choiceCard;
  const selectedStyle = variant === "segment" ? styles.segmentSelected : styles.choiceCardSelected;
  const labelStyle = variant === "segment" ? styles.segmentLabel : styles.choiceLabel;
  const selectedLabelStyle = variant === "segment" ? styles.segmentLabelSelected : styles.choiceLabelSelected;
  return <Pressable testID={testID} accessibilityRole={role} accessibilityState={role === "checkbox" ? { checked: selected } : role === "radio" ? { selected } : undefined}
    accessibilityLabel={accessibilityLabel ?? label} aria-selected={role === "radio" ? selected : undefined}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [choiceStyle, selected && selectedStyle, focused && styles.focused, pressed && styles.pressed, style]}>
    <Text style={[labelStyle, selected && selectedLabelStyle]}>{label}</Text>
    {description ? <Text style={styles.choiceDetail}>{description}</Text> : null}
  </Pressable>;
}

function TaskRow({ task, onPress }: { task: { id: string; title: string; detail: string; done: boolean }; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: task.done }}
      accessibilityLabel={`${task.title}. ${task.detail}`}
      accessibilityHint="Altera apenas esta tarefa fictícia; toque novamente para desfazer."
      onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.task, task.done && styles.taskDone, focused && styles.focused, pressed && styles.pressed]}>
      <Ionicons accessible={false} name={task.done ? "checkbox" : "square-outline"} size={26} color={task.done ? colors.green : colors.wine} />
      <View style={[styles.flexible, styles.tight]}>
        <Text style={styles.strong}>{task.title}</Text>
        <Text style={styles.small}>{task.detail}</Text>
        <Text style={styles.small}>{task.done ? "Concluída no exemplo · toque para desfazer" : "A fazer no exemplo"}</Text>
      </View>
    </Pressable>
  );
}

export function TaskList() {
  const { tasks, toggleTask } = useDemo();
  return <View style={styles.stack}>{tasks.map((task) => <TaskRow key={task.id} task={task} onPress={() => toggleTask(task.id)} />)}</View>;
}
