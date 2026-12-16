import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ActionButton, Card, Heading } from "@/components/Ui";
import { CourtCaseAssignmentPicker, type CourtAssignmentDraft, type CourtAssignmentMember } from "@/components/CourtCaseAssignmentPicker";
import { bodyFont, colors, radii, space, styles } from "@/theme";

export type CourtCaseAssignmentSnapshot = {
  caseId: string;
  leadUserId: string | null;
  leadDisplayName: string | null;
  collaborators: { userId: string; displayName: string }[];
  updatedAt: string;
};

export function CourtCaseAssignmentPanel({ caseId, members, canManage, loadAssignments, saveAssignments }: {
  caseId: string;
  members: CourtAssignmentMember[];
  canManage: boolean;
  loadAssignments: (caseId: string) => Promise<CourtCaseAssignmentSnapshot>;
  saveAssignments: (caseId: string, input: CourtAssignmentDraft, expectedUpdatedAt: string) => Promise<CourtCaseAssignmentSnapshot>;
}) {
  const [snapshot, setSnapshot] = useState<CourtCaseAssignmentSnapshot | null>(null);
  const [draft, setDraft] = useState<CourtAssignmentDraft>({ leadUserId: null, collaboratorUserIds: [] });
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadIssue, setLoadIssue] = useState("");
  const [saveIssue, setSaveIssue] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadIssue("");
    try {
      const result = await loadAssignments(caseId);
      setSnapshot(result);
      setDraft({ leadUserId: result.leadUserId, collaboratorUserIds: result.collaborators.map((item) => item.userId) });
      setEditing(false);
      setMessage("");
    } catch (error) {
      setLoadIssue(error instanceof Error ? error.message : "Não foi possível carregar as responsabilidades deste processo.");
    } finally {
      setLoading(false);
    }
  }, [caseId, loadAssignments]);

  useEffect(() => {
    let cancelled = false;
    void loadAssignments(caseId).then((result) => {
      if (cancelled) return;
      setSnapshot(result);
      setDraft({ leadUserId: result.leadUserId, collaboratorUserIds: result.collaborators.map((item) => item.userId) });
      setEditing(false);
      setMessage("");
    }).catch((error: unknown) => {
      if (!cancelled) setLoadIssue(error instanceof Error ? error.message : "Não foi possível carregar as responsabilidades deste processo.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [caseId, loadAssignments]);

  const beginEditing = () => {
    if (!canManage || !snapshot) return;
    setDraft({ leadUserId: snapshot.leadUserId, collaboratorUserIds: snapshot.collaborators.map((item) => item.userId) });
    setSaveIssue("");
    setMessage("");
    setEditing(true);
  };

  const cancelEditing = () => {
    if (saving || !snapshot) return;
    setDraft({ leadUserId: snapshot.leadUserId, collaboratorUserIds: snapshot.collaborators.map((item) => item.userId) });
    setEditing(false);
    setSaveIssue("");
    setMessage("");
  };

  const save = async () => {
    if (!canManage || !snapshot || saving) return;
    setSaving(true);
    setSaveIssue("");
    setMessage("");
    try {
      const result = await saveAssignments(caseId, draft, snapshot.updatedAt);
      setSnapshot(result);
      setDraft({ leadUserId: result.leadUserId, collaboratorUserIds: result.collaborators.map((item) => item.userId) });
      setEditing(false);
      setMessage("Responsabilidades atualizadas.");
    } catch (error) {
      setSaveIssue(error instanceof Error ? error.message : "Não foi possível salvar as responsabilidades. O rascunho continua aberto.");
    } finally {
      setSaving(false);
    }
  };

  const leadName = snapshot?.leadDisplayName
    ?? members.find((member) => member.userId === snapshot?.leadUserId)?.displayName
    ?? null;

  return <Card testID="court-case-assignments-panel" style={panelStyles.card}>
    <View style={styles.actionRow}>
      <View style={styles.flexible}>
        <Text style={styles.eyebrow}>Equipe do processo</Text>
        <Heading compact>Responsável e colaboradores</Heading>
      </View>
      {canManage && snapshot && !editing && !loading ? <Pressable testID="court-case-assignments-edit"
        accessibilityRole="button" accessibilityLabel="Editar responsável e colaboradores"
        onPress={beginEditing} style={({ pressed }) => [panelStyles.iconAction, pressed && styles.pressed]}>
        <Ionicons accessible={false} name="create-outline" size={19} color={colors.wine} />
      </Pressable> : null}
    </View>
    {loading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando responsabilidades…</Text> : null}
    {loadIssue && !editing ? <View style={styles.tight}>
      <Text accessibilityLiveRegion="assertive" style={styles.error}>{loadIssue}</Text>
      <ActionButton label={loading ? "Atualizando…" : "Tentar carregar responsabilidades"} secondary disabled={loading} onPress={() => void refresh()} />
    </View> : null}
    {!loading && !snapshot && !loadIssue ? <Text style={styles.small}>Ainda não há dados de atribuição disponíveis.</Text> : null}
    {snapshot && !editing && !loading ? <View style={styles.tight}>
      <Text style={styles.text}><Text style={panelStyles.label}>Responsável principal: </Text>{leadName ?? "Sem responsável"}</Text>
      <Text style={styles.text}><Text style={panelStyles.label}>Colaboradores: </Text>{snapshot.collaborators.length
        ? snapshot.collaborators.map((item) => item.displayName).join(", ")
        : "Nenhum"}</Text>
      {!canManage ? <Text style={styles.small}>Somente a conta responsável pelo escritório pode alterar estas atribuições.</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text> : null}
    </View> : null}
    {editing ? <View style={styles.stack}>
      <CourtCaseAssignmentPicker testID="court-case-detail-assignment-picker" members={members} value={draft} onChange={setDraft}
        disabled={saving} loading={loading} />
      {saveIssue ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{saveIssue} O rascunho continua aberto.</Text> : null}
      <Text style={styles.small}>A substituição das atribuições é salva em conjunto. Se a pessoa responsável anterior deve continuar colaborando, marque-a explicitamente.</Text>
      <View style={styles.actionRow}>
        <ActionButton testID="court-case-assignments-save" label={saving ? "Salvando responsabilidades…" : "Salvar atribuições"} disabled={saving || loading} onPress={() => void save()} />
        <ActionButton label="Cancelar edição" secondary disabled={saving} onPress={cancelEditing} />
      </View>
    </View> : null}
  </Card>;
}

const panelStyles = StyleSheet.create({
  card: { gap: space.sm },
  label: { color: colors.ink, fontFamily: bodyFont, fontWeight: "700" },
  iconAction: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.controlLine, borderRadius: radii.button, backgroundColor: colors.paper },
});
