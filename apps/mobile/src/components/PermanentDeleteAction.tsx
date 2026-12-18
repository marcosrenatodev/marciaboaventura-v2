import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { ActionButton } from "@/components/Ui";
import { styles } from "@/theme";

export function PermanentDeleteAction({ kind, name, version, remove, onDeleted }: {
  kind: "cliente" | "processo" | "lançamento";
  name: string;
  version: string;
  remove: (version: string) => Promise<void>;
  onDeleted?: () => void;
}) {
  const [confirmedVersion, setConfirmedVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const inFlight = useRef(false);

  async function confirm() {
    if (inFlight.current || confirmedVersion !== version) return;
    inFlight.current = true;
    setBusy(true);
    setIssue("");
    try {
      await remove(confirmedVersion);
      setConfirmedVersion(null);
      onDeleted?.();
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Não foi possível confirmar a exclusão.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (confirmedVersion === null) return <View style={styles.actionRow}>
    <ActionButton label="Excluir definitivamente" accessibilityLabel={`Excluir definitivamente: ${name}`}
      secondary compact onPress={() => setConfirmedVersion(version)} />
  </View>;

  return <View style={styles.tight}>
    <Text style={styles.strong}>{`Excluir o ${kind} “${name}”? Esta ação não pode ser desfeita.`}</Text>
    {kind === "lançamento" ? <Text style={styles.small}>O valor será retirado dos totais financeiros.</Text> : null}
    {kind === "processo" ? <Text style={styles.small}>Se o processo veio de uma busca por OAB, o resultado volta para as pendências do DJEN.</Text> : null}
    {confirmedVersion !== version ? <Text accessibilityLiveRegion="assertive" style={styles.error}>
      O registro mudou. Feche esta confirmação e confira os dados atualizados.
    </Text> : null}
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    <View style={styles.actionRow}>
      <ActionButton label="Manter registro" secondary compact disabled={busy} onPress={() => { setConfirmedVersion(null); setIssue(""); }} />
      <ActionButton label={busy ? "Excluindo…" : "Confirmar exclusão"} compact
        disabled={busy || confirmedVersion !== version} onPress={() => void confirm()} />
    </View>
  </View>;
}
