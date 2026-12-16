import { useState } from "react";
import { Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/auth";
import { CourtJobsSettings } from "@/CourtJobsSettings";
import { IntegrationsSettings } from "@/IntegrationsSettings";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { McpPendingActions } from "@/McpPendingActions";
import { useWorkData } from "@/work-api";
import { styles } from "@/theme";

type SettingsSection = "home" | "integrations" | "court-jobs" | "mcp-actions";

export default function SettingsScreen() {
  const { demoMode } = useAuth();
  const { loading, sessionInfo } = useWorkData();
  const params = useLocalSearchParams<{ section?: string | string[] }>();
  const router = useRouter();
  const requestedSection = Array.isArray(params.section) ? params.section[0] : params.section;
  const [section, setSection] = useState<SettingsSection>("home");
  const activeSection: SettingsSection = requestedSection === "mcp-actions" ? "mcp-actions" : section;

  function backToSettings() {
    setSection("home");
    void router.setParams({ section: undefined });
  }

  if (demoMode) return <Screen eyebrow="Escritório" title="Configurações" subtitle="Integrações e consultas do escritório ficam disponíveis na conta conectada.">
    <Card>
      <Heading>Demonstração sem conexões</Heading>
      <Text style={styles.text}>Esta sessão usa exemplos fictícios e não acessa credenciais, Drives ou consultas automáticas.</Text>
    </Card>
  </Screen>;

  if (loading && !sessionInfo) return <Screen eyebrow="Escritório" title="Configurações" subtitle="Carregando o acesso do escritório.">
    <Card><Text accessibilityLiveRegion="polite" style={styles.text}>Aguarde enquanto confirmamos sua sessão.</Text></Card>
  </Screen>;

  // A aprovação do MCP é pessoal e pode ser feita por qualquer membro autenticado.
  // Credenciais, integrações e agendamentos continuam limitados ao owner abaixo.
  if (activeSection === "mcp-actions") return <McpPendingActions onBack={backToSettings} />;

  if (sessionInfo?.tenant.role !== "owner") return <Screen eyebrow="Escritório" title="Configurações" subtitle="Preferências e conexões do escritório.">
    <Card>
      <Heading>Pedidos do ChatGPT</Heading>
      <Text style={styles.text}>Revise e aprove somente as alterações que você pediu ao ChatGPT. Cada pedido mostra os dados antes de autorizar.</Text>
      <ActionButton label="Revisar pedidos" icon="chatbubble-ellipses-outline" onPress={() => setSection("mcp-actions")} />
    </Card>
    <Card>
      <Heading>Configurações do escritório</Heading>
      <Text style={styles.text}>Somente a conta responsável pode alterar integrações e consultas automáticas.</Text>
    </Card>
  </Screen>;

  if (activeSection === "integrations") {
    return <IntegrationsSettings onBack={() => setSection("home")} onCourtJobs={() => setSection("court-jobs")} />;
  }

  if (activeSection === "court-jobs") {
    return <CourtJobsSettings onBack={() => setSection("home")} />;
  }

  return <Screen eyebrow="Escritório" title="Configurações" subtitle="Acesse as conexões e acompanhe as consultas do escritório.">
    <Card>
      <Heading>Integrações</Heading>
      <Text style={styles.text}>Configure Google Drive e Microsoft OneDrive, confira conexões e gerencie credenciais.</Text>
      <ActionButton label="Abrir integrações" icon="cloud-outline" onPress={() => setSection("integrations")} />
    </Card>
    <Card>
      <Heading>Central de automações</Heading>
      <Text style={styles.text}>Configure os horários das consultas automáticas e acompanhe o histórico técnico de cada fonte.</Text>
      <ActionButton label="Abrir central de automações" icon="time-outline" secondary onPress={() => setSection("court-jobs")} />
    </Card>
    <Card>
      <Heading>Pedidos do ChatGPT</Heading>
      <Text style={styles.text}>Confira e autorize no app as alterações preparadas pelo plugin, uma por vez.</Text>
      <ActionButton label="Revisar pedidos" icon="chatbubble-ellipses-outline" secondary onPress={() => setSection("mcp-actions")} />
    </Card>
  </Screen>;
}
