import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { ProfessionalOabSchema } from "@marcia/contracts";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { styles } from "@/theme";
import type { ProfessionalOab } from "@/work-api";

export function ProfessionalOabCard({ saved, save }: {
  saved: ProfessionalOab | null;
  save: (oab: ProfessionalOab | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ oabNumber: string; oabState: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const values = draft ?? saved ?? { oabNumber: "", oabState: "" };
  const changed = values.oabNumber !== (saved?.oabNumber ?? "") || values.oabState !== (saved?.oabState ?? "");

  function change(field: "oabNumber" | "oabState", value: string) {
    setDraft({ ...values, [field]: value });
    setIssue("");
    setNotice("");
  }

  function saveDraft() {
    const parsed = ProfessionalOabSchema.safeParse(values);
    if (!parsed.success) {
      setIssue("Informe o número da OAB e uma UF válida, como PR.");
      return;
    }
    void submit(parsed.data);
  }

  async function submit(oab: ProfessionalOab | null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setIssue("");
    setNotice("");
    try {
      await save(oab);
      setDraft(null);
      setNotice(oab === null ? "OAB removida do perfil." : "OAB salva no perfil.");
    } catch {
      setIssue("Não foi possível salvar a alteração. Tente novamente.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <Card>
    <Heading>OAB do perfil</Heading>
    <Text style={styles.small}>O app preenche esta inscrição quando você abre a busca por OAB.</Text>
    <View style={styles.tight}>
      <Text style={styles.inputLabel}>Número da OAB</Text>
      <AccessibleTextInput accessibilityLabel="Número da OAB do perfil" style={styles.input}
        value={values.oabNumber} onChangeText={(value) => change("oabNumber", value.replace(/\D/g, ""))}
        keyboardType="number-pad" maxLength={12} editable={!busy} />
      <Text style={styles.inputLabel}>UF da inscrição</Text>
      <AccessibleTextInput accessibilityLabel="UF da OAB do perfil" style={styles.input}
        value={values.oabState} onChangeText={(value) => change("oabState", value.toUpperCase().replace(/[^A-Z]/g, ""))}
        autoCapitalize="characters" autoCorrect={false} maxLength={2} editable={!busy} placeholder="PR" />
    </View>
    {issue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    <View style={styles.actionRow}>
      <ActionButton label={busy ? "Salvando…" : "Salvar OAB"} disabled={!changed || busy} onPress={saveDraft} />
      {saved ? <ActionButton label="Remover OAB do perfil" secondary disabled={busy} onPress={() => void submit(null)} /> : null}
    </View>
  </Card>;
}
