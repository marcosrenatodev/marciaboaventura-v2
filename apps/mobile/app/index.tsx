import { useEffect } from "react";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { AuthButton, AuthChoiceButton, AuthFrame, AuthOpening, StatusMessage } from "@/AuthUi";
import { useAuth } from "@/auth";
import { styles } from "@/theme";

export default function WelcomeScreen() {
  const router = useRouter();
  const { apiConfigured, checkingSession, connectionIssue, serviceMaintenance, checkServiceStatus, session, enterDemo } = useAuth();

  useEffect(() => { if (!checkingSession && session) router.replace("/(tabs)"); }, [checkingSession, router, session]);
  if (checkingSession) return <AuthOpening />;
  if (session) return null;

  return (
    <AuthFrame title="Acesse o escritório" subtitle="Entre para acessar seu espaço de trabalho.">
      {!apiConfigured && <StatusMessage>A conexão com o escritório está indisponível. Fale com quem administra o app.</StatusMessage>}
      {serviceMaintenance ? <>
        <StatusMessage>O sistema do escritório está em manutenção. Nenhuma operação nova foi aceita. Quando voltar, confira ações iniciadas pouco antes.</StatusMessage>
        <AuthButton label="Verificar se o sistema voltou" secondary onPress={() => void checkServiceStatus()} />
      </> : null}
      {apiConfigured && connectionIssue && !serviceMaintenance && <StatusMessage>Não foi possível verificar a sessão. Confira sua conexão e tente entrar novamente.</StatusMessage>}
      <AuthChoiceButton icon="log-in-outline" title="Entrar com e-mail" description="Acesse os dados do escritório com sua conta." onPress={() => router.push("/login")} disabled={!apiConfigured || serviceMaintenance} />
      <AuthChoiceButton icon="business-outline" title="Primeira configuração do escritório" description="Configure o acesso inicial para sua equipe." onPress={() => router.push("/setup")} disabled={!apiConfigured || serviceMaintenance} />
      {__DEV__ ? <>
        <View style={styles.dividerRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.dividerLine} /><Text style={styles.dividerLabel}>ou</Text><View style={styles.dividerLine} />
        </View>
        <View style={styles.demoChoice}>
          <Text style={styles.small}>Explore uma demonstração com exemplos inventados, somente nesta sessão e sem acesso aos dados do escritório.</Text>
          <AuthButton label="Explorar demonstração local" secondary onPress={() => { enterDemo(); router.replace("/(tabs)"); }} />
        </View>
      </> : null}
    </AuthFrame>
  );
}
