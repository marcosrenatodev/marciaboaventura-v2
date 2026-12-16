import { useState } from "react";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { normalizeWorkspaceSearch } from "@/search";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RelationPicker } from "@/components/RelationPicker";
import { bodyFont, colors, radii, space, styles } from "@/theme";

export type CourtAssignmentMember = {
  userId: string;
  displayName: string;
  membershipRole: "owner" | "member";
};

export type CourtAssignmentDraft = {
  leadUserId: string | null;
  collaboratorUserIds: string[];
};

export function CourtCaseAssignmentPicker({
  testID = "court-case-assignment-picker",
  members,
  value,
  onChange,
  disabled = false,
  loading = false,
  issue = null,
  onRetry,
}: {
  testID?: string;
  members: CourtAssignmentMember[];
  value: CourtAssignmentDraft;
  onChange: (value: CourtAssignmentDraft) => void;
  disabled?: boolean;
  loading?: boolean;
  issue?: string | null;
  onRetry?: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = normalizeWorkspaceSearch(query);
  const searchable = members.length > 4;
  const visibleMembers = searchable ? members.filter(member => needle
    ? normalizeWorkspaceSearch(member.displayName).includes(needle)
    : value.collaboratorUserIds.includes(member.userId)) : members;
  const options = members.map((member) => ({
    id: member.userId,
    label: member.displayName,
    detail: member.membershipRole === "owner" ? "Responsável pelo escritório" : "Membro do escritório",
  }));

  const chooseLead = (leadUserId: string | null) => {
    onChange({
      leadUserId,
      collaboratorUserIds: value.collaboratorUserIds.filter((userId) => userId !== leadUserId),
    });
  };

  const toggleCollaborator = (userId: string) => {
    if (disabled || userId === value.leadUserId) return;
    const collaboratorUserIds = value.collaboratorUserIds.includes(userId)
      ? value.collaboratorUserIds.filter((candidate) => candidate !== userId)
      : [...value.collaboratorUserIds, userId];
    onChange({ ...value, collaboratorUserIds });
  };

  return <View testID={testID} style={assignmentStyles.container}>
    <Text accessibilityRole="header" style={styles.inputLabel}>Responsável e colaboradores</Text>

    {loading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Carregando pessoas do escritório…</Text> : null}
    {issue ? <View style={styles.tight}>
      <Text accessibilityLiveRegion="assertive" style={styles.error}>{issue}</Text>
      {onRetry ? <Pressable accessibilityRole="button" accessibilityLabel="Tentar carregar pessoas do escritório novamente"
        onPress={onRetry} disabled={disabled} style={({ pressed }) => [assignmentStyles.retry, pressed && styles.pressed]}>
        <Ionicons accessible={false} name="refresh-outline" size={17} color={colors.wine} />
        <Text style={assignmentStyles.retryLabel}>Tentar novamente</Text>
      </Pressable> : null}
    </View> : null}
    {!loading && !issue && members.length === 0 ? <View style={assignmentStyles.empty}>
      <Text style={styles.strong}>Nenhuma pessoa disponível</Text>
      <Text style={styles.small}>Peça à pessoa responsável pelo escritório para conferir os acessos da equipe.</Text>
    </View> : null}
    {members.length > 0 ? <>
      <RelationPicker testID={`${testID}-lead`} label="Responsável principal" emptyLabel="Sem responsável"
        selectedId={value.leadUserId} options={options}
        disabled={disabled || loading || Boolean(issue)} onSelect={chooseLead} />
      <View style={assignmentStyles.collaboratorSection}>
        <Text style={styles.inputLabel}>Colaboradores</Text>
        {searchable ? <BrowseToolbar label="Buscar colaborador" clearLabel="Limpar busca de colaboradores"
          placeholder="Digite o nome da pessoa" query={query} onQueryChange={setQuery} disabled={disabled || loading || Boolean(issue)} /> : null}
        {searchable && needle && !visibleMembers.length ? <Text style={styles.small}>Nenhuma pessoa encontrada.</Text> : null}
        {visibleMembers.map((member) => {
          const isLead = member.userId === value.leadUserId;
          const checked = value.collaboratorUserIds.includes(member.userId);
          const label = isLead ? `${member.displayName}, responsável principal` : member.displayName;
          return <Pressable key={member.userId} testID={`${testID}-collaborator-${member.userId}`}
            accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled: disabled || isLead || loading || Boolean(issue) }}
            aria-checked={checked} aria-disabled={disabled || isLead || loading || Boolean(issue)}
            disabled={disabled || isLead || loading || Boolean(issue)} onPress={() => toggleCollaborator(member.userId)}
            style={({ pressed }) => [assignmentStyles.member, pressed && styles.pressed, isLead && assignmentStyles.memberDisabled]}>
            <View style={[assignmentStyles.check, checked && assignmentStyles.checkSelected]}>
              {checked ? <Ionicons accessible={false} name="checkmark" size={15} color={colors.primaryForeground} /> : null}
            </View>
            <View style={styles.flexible}>
              <Text numberOfLines={1} style={assignmentStyles.memberName}>{member.displayName}</Text>
              <Text style={assignmentStyles.memberDetail}>{isLead ? "Já é a pessoa responsável" : member.membershipRole === "owner" ? "Responsável pelo escritório" : "Membro do escritório"}</Text>
            </View>
          </Pressable>;
        })}
      </View>
    </> : null}
  </View>;
}

const assignmentStyles = StyleSheet.create({
  container: { gap: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radii.card, backgroundColor: colors.canvas, padding: space.md },
  collaboratorSection: { gap: space.xxs },
  member: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: space.xxs,
    borderWidth: 1, borderColor: colors.line, borderRadius: radii.control, backgroundColor: colors.paper },
  memberDisabled: { backgroundColor: colors.goldWash, borderColor: colors.goldDark },
  memberName: { color: colors.ink, fontFamily: bodyFont, fontSize: 15, fontWeight: "600" },
  memberDetail: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 17 },
  check: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.controlLine, borderRadius: radii.control, backgroundColor: colors.paper },
  checkSelected: { borderColor: colors.wine, backgroundColor: colors.wine },
  empty: { gap: space.xxs, padding: space.sm, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line, borderRadius: radii.button, backgroundColor: colors.paper },
  retry: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, borderWidth: 1, borderColor: colors.controlLine,
    borderRadius: radii.button, backgroundColor: colors.paper, paddingHorizontal: space.sm },
  retryLabel: { color: colors.wine, fontFamily: bodyFont, fontSize: 14, fontWeight: "700" },
});
