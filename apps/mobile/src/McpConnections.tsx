import { useCallback, useEffect, useState } from "react";
import { Text } from "react-native";
import { ActionButton, Card, Heading, Screen } from "@/components/Ui";
import { useWorkData, type McpConnection } from "@/work-api";
import { styles } from "@/theme";

const statusLabels = { active: "Ativa", pending: "Aguardando conexão", expired: "Expirada", revoked: "Revogada" };
const scopeLabels: Record<string, string> = {
  "office:connect": "Conectar ao escritório", "cases:read": "Ler processos", "publications:read": "Ler publicações",
  "clients:read": "Ler clientes", "matters:read": "Ler assuntos", "agenda:read": "Ler agenda",
  "finance:read": "Ler financeiro", "office:write": "Alterar registros", "deadlines:write": "Registrar prazos",
  "datajud:query": "Consultar DataJud", "djen:query": "Consultar DJEN", "offline_access": "Manter a conexão sem login ativo",
};

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString("pt-BR") : "Ainda não utilizada";
}

export function McpConnections({ onBack }: { onBack: () => void }) {
  const { loadMcpConnections, revokeMcpConnection } = useWorkData();
  const [items, setItems] = useState<McpConnection[]>([]);
  const [requestKey, setRequestKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState<number | null>(null);
  const loading = requestKey !== loadedKey;
  const [issue, setIssue] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => {
    setIssue("");
    setRequestKey((value) => value + 1);
  }, []);
  useEffect(() => {
    let active = true;
    loadMcpConnections().then((connections) => {
      if (active) setItems(connections);
    }).catch(() => {
      if (active) setIssue("Não foi possível carregar as conexões autorizadas.");
    }).finally(() => { if (active) setLoadedKey(requestKey); });
    return () => { active = false; };
  }, [loadMcpConnections, requestKey]);

  async function revoke(grantId: string) {
    setBusy(true);
    setIssue("");
    try {
      await revokeMcpConnection(grantId);
      setConfirmId(null);
      reload();
    } catch { setIssue("Não foi possível revogar a conexão. Tente novamente."); }
    finally { setBusy(false); }
  }

  return <Screen eyebrow="Integração" title="Conexões autorizadas" subtitle="Gerencie o acesso do ChatGPT aos registros do escritório."
    headerAction={<ActionButton label="Voltar para configurações" icon="arrow-back-outline" secondary compact onPress={onBack} />}>
    {issue ? <Card><Text style={styles.error} accessibilityLiveRegion="assertive">{issue}</Text></Card> : null}
    <ActionButton label="Atualizar conexões" icon="refresh-outline" secondary disabled={loading || busy} onPress={() => void reload()} />
    {loading ? <Card><Text style={styles.text} accessibilityLiveRegion="polite">Carregando conexões…</Text></Card> : null}
    {!loading && !issue && items.length === 0 ? <Card><Heading>Nenhuma conexão autorizada</Heading><Text style={styles.text}>Inicie a autorização pelo ChatGPT.</Text></Card> : null}
    {items.map((item) => <Card key={item.grantId}>
      <Heading compact>{item.clientId.startsWith("https://chatgpt.com/oauth/") ? "ChatGPT" : item.clientId}</Heading>
      <Text style={styles.text}>{statusLabels[item.status]}</Text>
      <Text style={styles.small}>Autorização: {dateLabel(item.authorizedAt)}</Text>
      <Text style={styles.small}>Última utilização: {dateLabel(item.lastUsedAt)}</Text>
      <Text style={styles.small}>Permissões: {item.scopes.map((scope) => scopeLabels[scope] ?? scope).join(" · ")}</Text>
      {item.status === "active" || item.status === "pending" ? confirmId === item.grantId ? <>
        <Text style={styles.text}>Revogar esta conexão? Uma nova autorização será necessária para voltar a usar o ChatGPT.</Text>
        <ActionButton label="Confirmar revogação" disabled={busy} onPress={() => void revoke(item.grantId)} />
        <ActionButton label="Cancelar" secondary disabled={busy} onPress={() => setConfirmId(null)} />
      </> : <ActionButton label="Revogar conexão" secondary disabled={busy || loading} onPress={() => setConfirmId(item.grantId)} /> : null}
    </Card>)}
  </Screen>;
}
