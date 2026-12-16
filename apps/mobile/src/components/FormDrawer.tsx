import { useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren, type ReactNode, type RefObject } from "react";
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance, type ViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ServerWaitStatus } from "@/components/ServerWaitStatus";
import { TourScrollContext, useTourAnchorRegistry, type TourMeasure, type TourRect } from "@/TourAnchors";
import { colors, desktopWidth, headingFont, radii, shadows, space } from "@/theme";
import { TourPortalContext } from "@/TourPortal";

export function FormDrawer({ visible, pageKey, title, onClose, returnFocusRef, initialFocusRef, testID, waitStatus, closeLabel = "Fechar painel", footer, children }: PropsWithChildren<{
  visible: boolean;
  pageKey?: string;
  title: string;
  onClose: () => void;
  returnFocusRef?: RefObject<ViewInstance | null>;
  initialFocusRef?: RefObject<ViewInstance | null>;
  testID: string;
  closeLabel?: string;
  waitStatus?: { title: string; detail: string };
  /** Actions rendered outside the scrolling fields, above the device safe area. */
  footer?: ReactNode;
}>) {
  const { width } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [closeFocused, setCloseFocused] = useState(false);
  const previousVisible = useRef(false);
  const visibleSince = useRef(0);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const scrollOffset = useRef(0);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const tourAnchors = useTourAnchorRegistry();
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  const tourPortal = useContext(TourPortalContext);
  const registerTourPortal = tourPortal?.registerPortal;

  const ensureTourTargetVisible = useCallback(async (measureTarget: TourMeasure, keyboardScreenY?: number) => {
    const scrollView = scrollRef.current as (ScrollViewInstance & {
      measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
    }) | null;
    const target = await measureTarget();
    if (!target || !scrollView?.measureInWindow || viewportHeight.current <= 0) return;
    const viewport = await new Promise<TourRect | null>((resolve) => {
      if (!scrollView.measureInWindow) {
        resolve(null);
        return;
      }
      scrollView.measureInWindow((x, y, width, height) => {
        resolve([x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null);
      });
    });
    if (!viewport) return;

    const targetTop = target.y - viewport.y;
    const targetBottom = targetTop + target.height;
    const inset = 20;
    const visibleBottom = keyboardScreenY === undefined
      ? viewport.y + viewport.height
      : Math.min(viewport.y + viewport.height, keyboardScreenY);
    const safeBottom = visibleBottom - viewport.y - inset;
    if (targetTop >= inset && targetBottom <= safeBottom) return;
    const desiredTop = target.height > viewportHeight.current - inset * 2
      ? inset
      : targetTop < inset ? inset : safeBottom - target.height;
    const delta = targetTop - desiredTop;
    if (Math.abs(delta) < 1) return;

    const maximumOffset = Math.max(0, contentHeight.current - viewport.height);
    const nextOffset = Math.max(0, Math.min(maximumOffset, scrollOffset.current + delta));
    if (Math.abs(nextOffset - scrollOffset.current) < 1) return;
    scrollView.scrollTo({ y: nextOffset, animated: false });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, []);
  const tourScrollContext = useMemo(() => ({ ensureVisible: ensureTourTargetVisible }), [ensureTourTargetVisible]);

  useEffect(() => {
    if (!registerTourPortal) return;
    registerTourPortal(testID, visible);
    return () => registerTourPortal(testID, false);
  }, [registerTourPortal, testID, visible]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (visible) {
      previousVisible.current = true;
      visibleSince.current = performance.now();
      if (reduceMotion) {
        const frame = requestAnimationFrame(() => {
          setMounted(true);
          progress.setValue(1);
          requestAnimationFrame(tourAnchors.notifyLayout);
        });
        return () => cancelAnimationFrame(frame);
      }
      progress.setValue(0);
      const frame = requestAnimationFrame(() => {
        setMounted(true);
        Animated.timing(progress, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(({ finished }) => {
          if (finished) tourAnchors.notifyLayout();
        });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!previousVisible.current) return;
    previousVisible.current = false;
    const finishClose = () => {
      setMounted(false);
      requestAnimationFrame(() => returnFocusRef?.current?.focus?.());
    };
    if (reduceMotion) {
      progress.setValue(0);
      const frame = requestAnimationFrame(finishClose);
      return () => cancelAnimationFrame(frame);
    }
    const animation = Animated.timing(progress, { toValue: 0, duration: 300, easing: Easing.in(Easing.cubic), useNativeDriver: false });
    animation.start(({ finished }) => { if (finished) finishClose(); });
    return () => animation.stop();
  }, [progress, reduceMotion, returnFocusRef, tourAnchors, visible]);

  const close = () => {
    if (!waitStatus) onClose();
  };

  const desktop = width >= desktopWidth;
  const panelWidth = Math.min(width, 520) + space.xs;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [panelWidth, 0] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [360, 0] });
  const scrimOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return <Modal visible={mounted} transparent animationType="none" onRequestClose={close}
    onShow={Platform.OS === "web" && initialFocusRef ? () => {
      requestAnimationFrame(() => initialFocusRef.current?.focus?.());
    } : undefined}>
    <KeyboardAvoidingView style={drawer.keyboardRegion} behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}>
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={drawer.scrim}>
      <Animated.View pointerEvents="none" style={[drawer.scrimColor, { opacity: scrimOpacity }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="Fechar painel de formulário" disabled={Boolean(waitStatus)} onPress={() => {
        // On narrow screens the slide-in can mount beneath the pointer-up from the action that opened it.
        // Ignore that opening gesture while preserving outside-tap dismissal after the transition.
        if (performance.now() - visibleSince.current < 450) return;
        close();
      }} style={drawer.backdrop} />
      <Animated.View accessibilityRole={Platform.OS === "web" ? "dialog" : undefined} accessibilityViewIsModal accessibilityLabel={title} testID={mounted ? testID : undefined}
        style={[drawer.panel, desktop ? drawer.panelDesktop : drawer.panelMobile, { transform: [{ translateX: desktop ? translateX : 0 }, { translateY: desktop ? 0 : translateY }] }]}>
        <View style={drawer.header}>
          <Text accessibilityRole="header" style={drawer.title}>{title}</Text>
          <Pressable testID={`${testID}-close-button`} accessibilityRole="button" accessibilityLabel={closeLabel}
            accessibilityHint={waitStatus ? undefined : "O rascunho será mantido para você continuar depois."}
            onFocus={() => setCloseFocused(true)} onBlur={() => setCloseFocused(false)} disabled={Boolean(waitStatus)}
            onPress={close} style={[drawer.closeButton, closeFocused && drawer.closeFocused, waitStatus && drawer.closeDisabled]}>
            <Text aria-hidden style={drawer.closeIcon}>×</Text>
          </Pressable>
        </View>
        {waitStatus ? <ServerWaitStatus {...waitStatus} /> : null}
        <TourScrollContext.Provider value={tourScrollContext}>
        <ScrollView key={pageKey} ref={scrollRef} style={drawer.scroll} contentContainerStyle={drawer.content} keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
          onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; tourAnchors.notifyLayout(); }}
          onContentSizeChange={(_width, height) => { contentHeight.current = height; tourAnchors.notifyLayout(); }}
          onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; tourAnchors.notifyLayout(); }}>
          {children}
        </ScrollView>
        </TourScrollContext.Provider>
        {footer ? <View testID={`${testID}-footer`} style={[drawer.footer, desktop && drawer.footerDesktop]}>{footer}</View> : null}
      </Animated.View>
      {visible && tourPortal?.layer ? <View pointerEvents="box-none" style={drawer.tourLayer}>{tourPortal.layer}</View> : null}
    </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

const drawer = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end", alignItems: "stretch" },
  keyboardRegion: { flex: 1 },
  scrimColor: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  panel: { backgroundColor: colors.canvas, borderColor: colors.line, paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, ...shadows.raised },
  panelDesktop: { alignSelf: "flex-end", width: 512, maxWidth: "100%", flex: 1, margin: space.xs, borderWidth: 1, borderRadius: radii.panel },
  panelMobile: { width: "100%", height: "94%", maxHeight: "94%", borderTopWidth: 1, borderTopLeftRadius: radii.panel, borderTopRightRadius: radii.panel, paddingBottom: space.sm },
  header: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  title: { flex: 1, color: colors.ink, fontFamily: headingFont, fontSize: 22 },
  closeButton: { width: 48, height: 48, borderRadius: radii.control, borderWidth: 2, borderColor: "transparent",
    alignItems: "center", justifyContent: "center" },
  closeFocused: { borderColor: colors.focus },
  closeDisabled: { opacity: 0.5 },
  closeIcon: { color: colors.muted, fontSize: 23 },
  scroll: { flex: 1, minHeight: 0 },
  content: { gap: space.md, paddingBottom: 28 },
  footer: { flexShrink: 0, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm, paddingBottom: space.xs, backgroundColor: colors.canvas },
  footerDesktop: { alignItems: "flex-end" },
  tourLayer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 20, elevation: 20 },
});
