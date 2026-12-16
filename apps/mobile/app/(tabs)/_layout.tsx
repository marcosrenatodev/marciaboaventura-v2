import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, findNodeHandle, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/auth";
import { BrandLogo } from "@/components/BrandLogo";
import { colors, desktopWidth, radii, space, styles } from "@/theme";
import { GuidedTourOverlay } from "@/GuidedTourOverlay";

const destinations = [
  { name: "index", label: "Hoje", icon: "sunny-outline" },
  { name: "processos", label: "Processos", icon: "folder-open-outline" },
  { name: "clientes", label: "Clientes", icon: "people-outline" },
  { name: "agenda", label: "Agenda", icon: "calendar-outline" },
  { name: "financeiro", label: "Financeiro", icon: "wallet-outline" },
  { name: "arquivos", label: "Arquivos", icon: "document-text-outline" },
  { name: "pesquisa", label: "Pesquisa", icon: "search-outline" },
  { name: "conteudo", label: "Conteúdo", icon: "megaphone-outline" },
  { name: "seguranca", label: "Conta", icon: "shield-checkmark-outline" },
  { name: "configuracoes", label: "Configurações", icon: "settings-outline" },
] as const;
const mainMobileRoutes = ["index", "processos", "agenda", "financeiro"] as const;
const mobileRoutes = mainMobileRoutes.map(name => destinations.find(destination => destination.name === name)!);
const moreRoutes = destinations.filter(destination => !mobileRoutes.some(route => route.name === destination.name));
const officeRoutes = destinations.filter(destination => destination.name !== "seguranca" && destination.name !== "configuracoes");
const accountDestination = destinations.find(destination => destination.name === "seguranca")!;
const settingsDestination = destinations.find(destination => destination.name === "configuracoes")!;

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const sidebar = width >= desktopWidth;
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => subscription.remove();
  }, []);
  return (
    <GuidedTourOverlay>
      <View style={{ flex: 1 }}>
        <Tabs
          screenOptions={{ headerShown: false, tabBarPosition: sidebar ? "left" : "bottom" }}
          tabBar={(props) => <WorkspaceTabBar {...props} sidebar={sidebar} reduceMotion={reduceMotion} />}
        >
          {destinations.map((destination) => <Tabs.Screen key={destination.name} name={destination.name} options={{ title: destination.label }} />)}
        </Tabs>
      </View>
    </GuidedTourOverlay>
  );
}

function WorkspaceTabBar({ state, emitter, navigateToTab, sidebar, reduceMotion }: BottomTabBarProps & { sidebar: boolean; reduceMotion: boolean }) {
  const insets = useSafeAreaInsets();
  const { session, demoMode } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTrigger = useRef<ViewInstance>(null);
  const selectedName = state.routes[state.index]?.name;
  const moreDestinations = moreRoutes.filter((destination) => session || destination.name !== "seguranca");
  const isMoreActive = moreDestinations.some((destination) => destination.name === selectedName);
  const restoreMoreFocus = () => {
    const target = findNodeHandle(moreTrigger.current);
    if (Platform.OS === "web") moreTrigger.current?.focus?.();
    else {
      moreTrigger.current?.focus?.();
      if (Platform.OS === "ios" && target != null) AccessibilityInfo.setAccessibilityFocus(target);
      if (Platform.OS === "android") AccessibilityInfo.announceForAccessibility("Menu Mais áreas fechado");
    }
  };
  const goTo = (name: string) => {
    const route = state.routes.find((item) => item.name === name);
    if (!route) return;
    const isFocused = route.name === selectedName;
    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (!isFocused && !event.defaultPrevented) navigateToTab(route.key);
    setMoreOpen(false);
  };
  const closeMore = () => {
    setMoreOpen(false);
    if (Platform.OS === "web" || reduceMotion) requestAnimationFrame(() => requestAnimationFrame(restoreMoreFocus));
    else setTimeout(restoreMoreFocus, 350);
  };

  if (sidebar) return (
    <View style={[navigation.rail, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 8 }]}>
      <View style={navigation.brand}>
        <BrandLogo size="regular" />
        <View style={navigation.brandCopy}>
          <Text style={navigation.brandName}>Márcia Boaventura</Text>
          <Text style={navigation.brandSubtitle}>Advocacia · escritório</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={navigation.links} accessibilityRole="tablist" aria-label="Áreas do escritório">
        {officeRoutes.map((destination) => <RailLink key={destination.name} destination={destination} selected={selectedName === destination.name} onPress={() => goTo(destination.name)} />)}
      </ScrollView>
      {session ? <View style={navigation.account}>
        <RailLink destination={accountDestination} selected={selectedName === "seguranca"} onPress={() => goTo("seguranca")} />
        <RailLink destination={settingsDestination} selected={selectedName === "configuracoes"} onPress={() => goTo("configuracoes")} />
        <Text numberOfLines={1} style={navigation.profile}>{session.user.name}</Text>
      </View> : <Text style={navigation.profile}>{demoMode ? "Demonstração local" : "Escritório"}</Text>}
    </View>
  );

  return (
    <>
      <SafeAreaView edges={["bottom"]} style={navigation.bottom}>
        <View accessibilityRole="tablist" aria-label="Navegação principal" style={navigation.bottomItems}>
          {mobileRoutes.map((destination) => <BottomLink key={destination.name} destination={destination} selected={selectedName === destination.name} onPress={() => goTo(destination.name)} />)}
          <Pressable ref={moreTrigger} accessibilityRole="button" accessibilityLabel="Mais áreas" accessibilityState={{ expanded: moreOpen, selected: isMoreActive }}
            aria-selected={isMoreActive} onPress={() => setMoreOpen(true)} style={({ pressed }) => [navigation.bottomItem, isMoreActive && navigation.bottomActive, pressed && navigation.pressed]}>
            <View style={[navigation.iconPill, isMoreActive && navigation.iconPillActive]}>
              <Ionicons name="ellipsis-horizontal" size={22} color={isMoreActive ? colors.wine : colors.muted} />
            </View>
            <Text style={[navigation.bottomLabel, isMoreActive && navigation.bottomLabelActive]}>Mais</Text>
          </Pressable>
        </View>
      </SafeAreaView>
      <Modal visible={moreOpen} transparent animationType={reduceMotion ? "none" : "slide"} onRequestClose={closeMore}>
        <SafeAreaView style={navigation.scrim}>
          <View accessibilityRole={Platform.OS === "web" ? "dialog" : undefined} accessibilityViewIsModal accessibilityLabel="Mais áreas" style={navigation.sheet}>
            <View style={navigation.sheetHeader}>
              <Text accessibilityRole="header" style={styles.heading}>Mais áreas</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Fechar menu Mais áreas" onPress={closeMore} style={navigation.close}><Ionicons name="close" size={24} color={colors.ink} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={navigation.moreGrid}>
              {moreDestinations.map((destination) => <MoreLink key={destination.name} destination={destination} onPress={() => goTo(destination.name)} />)}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

function RailLink({ destination, selected, onPress }: { destination: (typeof destinations)[number]; selected: boolean; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={destination.label} accessibilityState={{ selected }} aria-selected={selected} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [navigation.railItem, selected && navigation.railSelected, pressed && navigation.pressed, focused && navigation.railFocused]}>
      <Ionicons accessible={false} name={destination.icon} size={20} color={selected ? colors.railGold : colors.railMuted} />
      <Text style={[navigation.railText, selected && navigation.railTextSelected]}>{destination.label}</Text>
      {selected ? <View style={navigation.marker} /> : null}
    </Pressable>
  );
}

function BottomLink({ destination, selected, onPress }: { destination: (typeof destinations)[number]; selected: boolean; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={destination.label} accessibilityState={{ selected }} aria-selected={selected} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [navigation.bottomItem, pressed && navigation.pressed, focused && navigation.bottomFocused]}>
      <View style={[navigation.iconPill, selected && navigation.iconPillActive]}>
        <Ionicons accessible={false} name={destination.icon} size={21} color={selected ? colors.wine : colors.muted} />
      </View>
      <Text style={[navigation.bottomLabel, selected && navigation.bottomLabelActive]}>{destination.label}</Text>
    </Pressable>
  );
}

function MoreLink({ destination, onPress }: { destination: (typeof destinations)[number]; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={destination.label} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [navigation.moreItem, pressed && navigation.pressed, focused && navigation.moreFocused]}>
      <View style={navigation.moreIcon}><Ionicons accessible={false} name={destination.icon} size={20} color={colors.wine} /></View>
      <Text style={navigation.moreText}>{destination.label}</Text>
      <Ionicons accessible={false} name="chevron-forward" size={17} color={colors.muted} />
    </Pressable>
  );
}

const navigation = StyleSheet.create({
  rail: { width: 256, backgroundColor: colors.rail },
  brand: { paddingHorizontal: 18, paddingBottom: 22, gap: 12 },
  brandCopy: { borderLeftWidth: 2, borderLeftColor: colors.railGold, paddingLeft: 11 },
  brandName: { color: colors.railText, fontFamily: "Fraunces", fontSize: 18 },
  brandSubtitle: { color: colors.railMuted, fontSize: 12 },
  links: { gap: 4, paddingHorizontal: 12, paddingVertical: 8 },
  railItem: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: radii.control, borderWidth: 2, borderColor: "transparent" },
  railSelected: { backgroundColor: colors.railActive },
  railFocused: { borderColor: colors.railGold },
  railText: { flex: 1, color: colors.railMuted, fontSize: 15 },
  railTextSelected: { color: colors.railText, fontWeight: "700" },
  marker: { width: 4, height: 20, borderRadius: 2, backgroundColor: colors.railGold },
  account: { borderTopWidth: 1, borderColor: colors.railBorder, padding: 12 },
  profile: { color: colors.railMuted, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12 },
  bottom: { backgroundColor: colors.paper, borderTopWidth: 1, borderColor: colors.line },
  bottomItems: { minHeight: 60, maxWidth: 560, width: "100%", alignSelf: "center", flexDirection: "row", alignItems: "stretch" },
  bottomItem: { flex: 1, minWidth: 0, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: radii.control, borderWidth: 2, borderColor: "transparent" },
  bottomActive: { backgroundColor: colors.wineWash },
  bottomLabel: { color: colors.muted, fontSize: 11, fontWeight: "600", textAlign: "center" },
  bottomLabelActive: { color: colors.wine },
  iconPill: { minWidth: 42, minHeight: 25, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  iconPillActive: { backgroundColor: colors.wineWash },
  bottomFocused: { borderColor: colors.focus },
  pressed: { opacity: 0.78 },
  scrim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" },
  sheet: { width: "100%", maxWidth: 640, maxHeight: "90%", alignSelf: "center", backgroundColor: colors.canvas, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, padding: space.lg, gap: space.md },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  moreGrid: { gap: 8 },
  moreItem: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: "transparent", borderRadius: radii.card, paddingHorizontal: 12 },
  moreFocused: { borderColor: colors.focus, borderWidth: 2 },
  moreIcon: { width: 36, height: 36, borderRadius: radii.card, alignItems: "center", justifyContent: "center", backgroundColor: colors.goldWash },
  moreText: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: "500" },
});
