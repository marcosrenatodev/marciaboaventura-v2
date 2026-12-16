import { useEffect, useLayoutEffect, useRef } from "react";
import { useFonts } from "expo-font";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { InstrumentSans_400Regular } from "@expo-google-fonts/instrument-sans/400Regular";
import { InstrumentSans_600SemiBold } from "@expo-google-fonts/instrument-sans/600SemiBold";
import { Stack, usePathname, useRouter, useSegments } from "expo-router";
import { Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/auth";
import { DemoProvider } from "@/demo";
import { WorkDataProvider } from "@/work-api";
import { WorkspaceSearchNavigationProvider } from "@/WorkspaceSearchNavigation";
import { TourAnchorProvider } from "@/TourAnchors";
import { AuthOpening } from "@/AuthUi";
import { useHydrationReady } from "@/useHydrationReady";
import { colors } from "@/theme";

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces: Fraunces_500Medium,
    InstrumentSans: InstrumentSans_400Regular,
    InstrumentSansSemiBold: InstrumentSans_600SemiBold,
  });
  // The web export already includes the fonts. Keep its initial tree intact
  // while the browser finishes loading them.
  if (Platform.OS !== "web" && !fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DemoProvider>
          <TourAnchorProvider>
            <WorkDataProvider>
              <WorkspaceSearchNavigationProvider>
                <StatusBar style="dark" />
                <RouteProtection>
                  <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
                    <Stack.Screen name="index" />
                    <Stack.Screen name="login" />
                    <Stack.Screen name="setup" />
                    <Stack.Screen name="forgot-password" />
                    <Stack.Screen name="reset-password" />
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="processo/[id]" />
                    <Stack.Screen name="revisao" />
                  </Stack>
                </RouteProtection>
              </WorkspaceSearchNavigationProvider>
            </WorkDataProvider>
          </TourAnchorProvider>
        </DemoProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RouteProtection({ children }: React.PropsWithChildren) {
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const hydrationReady = useHydrationReady();
  const { checkingSession, session, demoMode } = useAuth();
  const firstSegment = segments[0] as string | undefined;
  const routeRoot = pathname.split("/").filter(Boolean)[0] ?? "";
  const authenticationRoute = pathname === "/login" || pathname === "/setup" || pathname === "/forgot-password" || pathname === "/reset-password";
  const privatePathRoots = ["agenda", "arquivos", "clientes", "configuracoes", "conteudo", "financeiro", "pesquisa", "processo", "processos", "revisao", "seguranca"];
  // URL paths are authoritative during auth-route transitions. Expo Router can
  // retain the old tab segments for a render after logout; use segments only
  // to identify the private tab index, whose URL is also `/`.
  const privateRoute = !authenticationRoute && (
    (pathname === "/" && firstSegment === "(tabs)") || privatePathRoots.includes(routeRoot)
  );
  const latestRoute = useRef({ pathname, segments: [...segments], authenticationRoute, privateRoute, checkingSession, hasSession: Boolean(session), demoMode });
  useLayoutEffect(() => {
    latestRoute.current = { pathname, segments: [...segments], authenticationRoute, privateRoute, checkingSession, hasSession: Boolean(session), demoMode };
  }, [authenticationRoute, checkingSession, demoMode, pathname, privateRoute, segments, session]);

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_E2E_AUTH_GUARD_TRACE === "1") {
      console.info("[auth-route-guard]", JSON.stringify(latestRoute.current));
    }
    if (routeRoot === "revisao" && !checkingSession && session && !demoMode) { router.replace("/(tabs)"); return; }
    if (!privateRoute || checkingSession || session || demoMode || authenticationRoute) return;

    // Route transitions can briefly keep the prior private segments after a
    // logout. Defer the redirect long enough for a selected public auth route
    // to commit, then verify the current route before sending the user home.
    const timer = setTimeout(() => {
      const current = latestRoute.current;
      if (current.authenticationRoute || !current.privateRoute || current.checkingSession || current.hasSession || current.demoMode) return;
      router.replace("/");
    }, 200);
    return () => clearTimeout(timer);
  }, [authenticationRoute, checkingSession, demoMode, pathname, privateRoute, routeRoot, router, segments, session]);

  // Match the static AuthOpening on the first client render regardless of how
  // quickly session storage responds. After hydration, keep auth routes mounted
  // during Better Auth refreshes so an MFA challenge survives the request.
  if (!hydrationReady || (checkingSession && !authenticationRoute) || (privateRoute && !session && !demoMode)) return <AuthOpening />;
  return children;
}
