import { useCallback, useEffect, useState } from "react";
import { Platform, Text } from "react-native";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { styles } from "@/theme";
import { useWorkData } from "@/work-api";

type CalendarStatus = { configured: boolean; email: string | null };

export function GoogleCalendarSettings({ onBack, failed }: { onBack: () => void; failed: boolean }) {
  const { googleCalendarRequest } = useWorkData();
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState(failed ? "O Google não concluiu a conexão. Tente conectar novamente." : "");
  const refresh = useCallback(async () => {
    try { setStatus(await googleCalendarRequest<CalendarStatus>()); }
    catch { setIssue("Não foi possível conferir a conexão com o Google Agenda."); }
  }, [googleCalendarRequest]);
  useEffect(() => {
    let active = true;
    void googleCalendarRequest<CalendarStatus>().then(
      (result) => { if (active) setStatus(result); },
      () => { if (active) setIssue("Não foi possível conferir a conexão com o Google Agenda."); },
    );
    return () => { active = false; };
  }, [googleCalendarRequest]);

  const connect = async () => {
    setBusy(true);
    setIssue("");
    try {
      const { authorizationUrl } = await googleCalendarRequest<{ authorizationUrl: string }>("connect");
      if (new URL(authorizationUrl).origin !== "https://accounts.google.com") throw new Error("invalid_google_origin");
      window.location.assign(authorizationUrl);
    } catch { setIssue("Não foi possível abrir a conexão com o Google."); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true);
    setIssue("");
    try {
      await googleCalendarRequest("disconnect");
      await refresh();
    } catch { setIssue("Não foi possível desconectar a conta agora."); }
    finally { setBusy(false); }
  };

  return <Screen eyebrow="Integrações" title="Google Agenda" subtitle="Escolha em cada cadastro o que vai para seu calendário principal."
    headerAction={<ActionButton label="Voltar para configurações" secondary onPress={onBack} />}>
    <Card>
      <Heading>Conta Google</Heading>
      {issue ? <Text accessibilityLiveRegion="polite" style={styles.error}>{issue}</Text> : null}
      {!status ? <ActionButton label="Conferir conexão" secondary onPress={() => { void refresh(); }} /> : null}
      {status && !status.configured ? <Text style={styles.text}>A conexão está aguardando a configuração do Google no servidor.</Text> : null}
      {status?.configured && status.email ? <>
        <Text style={styles.text}>Conectada como {status.email}</Text>
        <ActionButton label="Desconectar Google Agenda" secondary disabled={busy} onPress={() => { void disconnect(); }} />
      </> : null}
      {status?.configured && !status.email && Platform.OS === "web" ? <ActionButton label="Conectar Google Agenda" disabled={busy} onPress={() => { void connect(); }} /> : null}
      {status?.configured && !status.email && Platform.OS !== "web" ? <Text style={styles.text}>Abra o escritório no navegador para conectar sua conta Google.</Text> : null}
    </Card>
  </Screen>;
}
