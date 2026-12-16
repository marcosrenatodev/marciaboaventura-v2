import { useState } from "react";
import { Text } from "react-native";
import { useAuth } from "@/auth";
import { CourtJobsSettings } from "@/CourtJobsSettings";
import { IntegrationsSettings } from "@/IntegrationsSettings";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { useWorkData } from "@/work-api";
import { styles } from "@/theme";

type SettingsSection = "home" | "integrations" | "court-jobs";

export default function SettingsScreen() {
  const { demoMode } = useAuth();
  const { loading, sessionInfo } = useWorkData();
  const [section, setSection] = useState<SettingsSection>("home");

  if (demoMode) return <Screen eyebrow="Escritório" title="Configurações" subtitle="Integrações e consultas do escritório ficam disponíveis na conta conectada.">
    <Card>
      <Heading>Demonstração sem conexões</Heading>
      <Text style={styles.text}>Esta sessão usa exemplos fictícios e não acessa credenciais, Drives ou consultas automáticas.</Text>
    </Card>
  </Screen>;

  if (loading && !sessionInfo) return <Screen eyebrow="Escritório" title="Configurações" subtitle="Carregando o acesso do escritório.">
    <Card><Text accessibilityLiveRegion="polite" style={styles.text}>Aguarde enquanto confirmamos sua sessão.</Text></Card>
  </Screen>;

  if (sessionInfo?.tenant.role !== "owner") return <Screen eyebrow="Escritório" title="Configurações" subtitle="Preferências e conexões do escritório.">
    <Card>
      <Heading>Acesso de responsável necessário</Heading>
      <Text style={styles.text}>Somente a conta responsável pelo escritório pode alterar integrações e consultas automáticas.</Text>
    </Card>
  </Screen>;

  if (section === "integrations") {
    return <IntegrationsSettings onBack={() => setSection("home")} onCourtJobs={() => setSection("court-jobs")} />;
  }

  if (section === "court-jobs") {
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
  </Screen>;
}
