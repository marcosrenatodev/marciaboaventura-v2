import { useFirstVisit } from "@/use-first-visit";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { normalizeWorkspaceSearch } from "@/search";
import { AccessibleTextInput } from "@/components/AccessibleTextInput";
import { TourAnchor } from "@/TourAnchors";
import { useState } from "react";
import { Linking, Platform, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { LegalResearchCreateSchema, ResearchSourceCatalog, type ResearchCourtId } from "@marcia/contracts";
import { ActionButton, Card, ChoiceButton, Heading, Screen } from "@/components/Ui";
import { Skeleton, SkeletonGroup, SkeletonLines } from "@/components/Skeleton";
import { useAuth } from "@/auth";
import { useWorkData } from "@/work-api";
import { researchGuides } from "@/research-guides";
import { colors, radii, space, styles } from "@/theme";

const sources: { id: ResearchCourtId; name: string; scope: string }[] = [
  { id: "TJPR", name: "TJPR", scope: "Justiça estadual do Paraná" },
  { id: "TJSC", name: "TJSC", scope: "Justiça estadual de Santa Catarina" },
  { id: "TJRS", name: "TJRS", scope: "Justiça estadual do Rio Grande do Sul" },
  { id: "TRF4", name: "TRF4", scope: "Justiça Federal da 4ª Região" },
  { id: "STJ", name: "STJ", scope: "Tribunal Superior de Justiça" },
  { id: "STF", name: "STF", scope: "Supremo Tribunal Federal" },
];

export default function ResearchScreen() {
  const { width, fontScale } = useWindowDimensions();
  const wideSources = width >= 1240 && fontScale <= 1.2;
  const { demoMode } = useAuth();
  const api = useWorkData();
  const history = useFirstVisit(!demoMode && !!api.sessionInfo, api.loadLegalResearches);
  const [historySearch, setHistorySearch] = useState("");
  const [query, setQuery] = useState("");
  const [courtId, setCourtId] = useState<ResearchCourtId>("TJPR");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [editingResearchId, setEditingResearchId] = useState<string | null>(null);
  const [editingResearchVersion, setEditingResearchVersion] = useState<string | null>(null);
  const [editingQuery, setEditingQuery] = useState("");
  const [editingCourtId, setEditingCourtId] = useState<ResearchCourtId>("TJPR");
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  const [researchesSaving, setResearchesSaving] = useState(false);
  const [researchesMessage, setResearchesMessage] = useState("");
  const selectedSource = sources.find((source) => source.id === courtId)!;
  const sourceUrl = ResearchSourceCatalog[courtId];
  const researchGuide = researchGuides[courtId];

  async function copyTerms() {
    if (Platform.OS === "web") {
      try {
        await globalThis.navigator.clipboard.writeText(query.trim());
        setMessage("Consulta copiada. Cole os termos no campo de pesquisa do tribunal.");
      } catch {
        setMessage("O navegador bloqueou a cópia. Selecione os termos e copie manualmente.");
      }
      return;
    }
    try {
      await Share.share({ message: query.trim() });
      setMessage("Use a opção Copiar no menu de compartilhamento para levar os termos ao tribunal.");
    } catch {
      setMessage("Não foi possível abrir o menu de compartilhamento. Você pode selecionar os termos manualmente.");
    }
  }

  async function openSource() {
    try {
      await Linking.openURL(sourceUrl);
      setMessage(`Portal oficial ${courtId} aberto. A consulta não é enviada automaticamente.`);
    } catch {
      setMessage("Não foi possível abrir o portal agora. Tente novamente ou copie o endereço oficial.");
    }
  }

  async function saveSearch() {
    const parsed = LegalResearchCreateSchema.safeParse({ query, courtId });
    if (!parsed.success) {
      setMessage("Escreva uma questão com pelo menos duas letras antes de salvar.");
      return;
    }
    if (demoMode) {
      setMessage("Entre no escritório para salvar esta busca entre dispositivos. A demonstração não grava dados.");
      return;
    }
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      await api.createLegalResearch(parsed.data);
      setMessage("Busca salva no escritório. Os resultados precisam ser conferidos na fonte oficial.");
      setQuery("");
      setShowArchived(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar esta busca.");
    } finally {
      setSaving(false);
    }
  }

  async function loadArchivedSearches(nextArchived: boolean) {
    if (editingResearchId) { setResearchesMessage("Salve ou descarte a edição antes de trocar de lista."); return; }
    setResearchesSaving(true); setResearchesMessage("");
    try {
      await api.loadLegalResearches(nextArchived);
      setShowArchived(nextArchived);
      setEditingResearchId(null); setEditingResearchVersion(null); setPendingArchiveId(null);
    } catch (error) {
      setResearchesMessage(error instanceof Error ? error.message : "Não foi possível carregar as consultas arquivadas.");
    } finally { setResearchesSaving(false); }
  }

  async function loadMoreSavedSearches() {
    setResearchesMessage("");
    try {
      await api.loadMoreLegalResearches();
    } catch (error) {
      setResearchesMessage(error instanceof Error ? error.message : "Não foi possível carregar mais consultas salvas.");
    }
  }

  async function saveResearchEdit() {
    if (!editingResearchId || !editingResearchVersion || researchesSaving) return;
    const parsed = LegalResearchCreateSchema.safeParse({ query: editingQuery, courtId: editingCourtId });
    if (!parsed.success) { setResearchesMessage("Escreva uma questão com pelo menos duas letras antes de salvar."); return; }
    setResearchesSaving(true); setResearchesMessage("");
    try {
      await api.updateLegalResearch(editingResearchId, parsed.data, editingResearchVersion);
      setEditingResearchId(null); setEditingResearchVersion(null); setEditingQuery("");
      setConfirmDiscardEdit(false);
      setResearchesMessage("Alterações da consulta salvas.");
    } catch (error) {
      setResearchesMessage(error instanceof Error ? error.message : "Não foi possível atualizar a consulta salva.");
    } finally { setResearchesSaving(false); }
  }

  async function changeResearchStatus(item: typeof api.legalResearches[number], status: "active" | "archived") {
    if (researchesSaving) return;
    setResearchesSaving(true); setResearchesMessage("");
    try {
      await api.setLegalResearchStatus(item.id, status, item.updatedAt);
      setPendingArchiveId(null);
      if (status === "active") setShowArchived(false);
      setResearchesMessage(status === "archived" ? "Consulta arquivada. Você pode restaurá-la em Consultas arquivadas." : "Consulta restaurada nas buscas recentes.");
    } catch (error) {
      setResearchesMessage(error instanceof Error ? error.message : "Não foi possível alterar a consulta salva.");
    } finally { setResearchesSaving(false); }
  }

  const savedSearches = api.legalResearches.filter(item => showArchived ? item.archivedAt !== null : item.archivedAt === null);
  const historyTerm = normalizeWorkspaceSearch(historySearch);
  const visibleResearches = historyTerm ? savedSearches.filter(item => item.id === editingResearchId ||
    normalizeWorkspaceSearch(item.courtId + " " + item.query).includes(historyTerm)) : savedSearches;

  return <Screen eyebrow="Jurisprudência" title="Pesquisa jurídica" subtitle="Organize a busca e abra a fonte oficial do tribunal em poucos passos." tourScreenId="research">
    <Card>
      <Heading compact>Escolha o tribunal</Heading>
      <View accessibilityRole="radiogroup" style={researchStyles.sourceGrid}>
        {sources.map((source) => {
          const selected = courtId === source.id;
          return <ChoiceButton key={source.id} label={source.id} variant="segment" selected={selected}
            accessibilityLabel={`${source.name} — ${source.scope}`} onPress={() => { setCourtId(source.id); setMessage(""); setShowGuide(false); }}
            style={[researchStyles.sourceOption, wideSources && researchStyles.sourceOptionWide]} />;
        })}
      </View>
      <Text style={styles.small}>Selecionado: {selectedSource.name} · {selectedSource.scope}</Text>
      <View testID="research-source-guidance" style={styles.tight}>
        <Text style={styles.small}>{researchGuide.steps[0]}</Text>
        <ActionButton compact secondary label={showGuide ? `Ocultar orientações do ${selectedSource.name}` : `Mais orientações do ${selectedSource.name}`}
          expanded={showGuide} onPress={() => setShowGuide((value) => !value)} />
        {showGuide ? <View style={styles.tight}>
          {researchGuide.steps.slice(1).map((step, index) => <Text key={`${courtId}-${index}`} style={styles.small}>{index + 2}. {step}</Text>)}
          {researchGuide.caution ? <Text style={styles.small}>Atenção: {researchGuide.caution}</Text> : null}
          {researchGuide.officialGuideUrl ? <ActionButton label={`Ler guia oficial do ${selectedSource.name}`} secondary
            onPress={() => void Linking.openURL(researchGuide.officialGuideUrl!).catch(() => setMessage("Não foi possível abrir o guia oficial agora."))} /> : null}
        </View> : null}
      </View>
      <Heading compact>Escreva a questão</Heading>
      <Text style={styles.text}>Use termos jurídicos gerais. Não inclua nomes, documentos, informações de clientes ou peças sigilosas.</Text>
      <Text style={styles.inputLabel}>Questão jurídica</Text>
      <TourAnchor id="research.question">
        <AccessibleTextInput accessibilityLabel="Questão jurídica para pesquisar" placeholder="Ex.: responsabilidade civil por falha na prestação de serviço" placeholderTextColor={colors.muted}
          value={query} onChangeText={setQuery} autoComplete="off" autoCorrect={false} maxLength={600} multiline numberOfLines={4} textAlignVertical="top" style={researchStyles.questionInput} />
      </TourAnchor>
      <Text style={styles.small}>A consulta só será feita no portal que você abrir; este app não envia os termos nem copia ementas automaticamente.</Text>
      <View style={styles.actionRow}>
        <View style={researchStyles.actionItem}><ActionButton compact secondary icon="copy-outline" label="Copiar termos da busca" onPress={() => void copyTerms()} accessibilityHint="Copia os termos para você colar no portal oficial." /></View>
        <View style={researchStyles.actionItem}><TourAnchor id="research.open-source">
          <ActionButton gold compact icon="open-outline" label={`Abrir pesquisa oficial ${courtId}`} onPress={() => void openSource()} accessibilityHint="Abre o portal oficial. A pesquisa não é enviada automaticamente." />
        </TourAnchor></View>
      </View>
      <ActionButton compact secondary icon="bookmark-outline" label={saving ? "Salvando busca…" : "Salvar busca no escritório"} onPress={() => void saveSearch()} disabled={saving || history.pending} />
      {message ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text> : null}
    </Card>

    <Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Heading>{showArchived ? "Consultas arquivadas" : "Buscas recentes"}</Heading>
        {!demoMode ? <ActionButton label={showArchived ? "Voltar às buscas recentes" : "Ver consultas arquivadas"} secondary
          onPress={() => void loadArchivedSearches(!showArchived)} disabled={researchesSaving || api.legalResearchesLoading} /> : null}
      </View>
      {demoMode ? <Text style={styles.text}>Entre no escritório para salvar e encontrar consultas em outros dispositivos.</Text> : null}
      {!demoMode && (history.pending || (api.loading && !api.sessionInfo)) ? <SkeletonGroup testID="research-first-load-skeleton" label="Carregando buscas salvas">
        <Skeleton height={22} width="42%" /><SkeletonLines count={2} /><Skeleton height={52} radius="card" />
      </SkeletonGroup> : null}
      {!demoMode && api.loading && api.sessionInfo ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando buscas salvas…</Text> : null}
      {history.failed ? <View style={styles.tight}>
        <Text accessibilityLiveRegion="assertive" style={styles.error}>Não foi possível carregar o histórico de buscas.</Text>
        <ActionButton secondary label="Tentar carregar histórico" onPress={history.retry} />
      </View> : null}
      {!demoMode && api.issue ? <View style={styles.tight}><Text accessibilityLiveRegion="assertive" style={styles.text}>{api.issue}</Text><ActionButton label="Tentar novamente" secondary onPress={() => void api.refresh()} /></View> : null}
      {!demoMode && (savedSearches.length > 4 || historySearch) ? <BrowseToolbar label="Filtrar consultas salvas"
        placeholder="Termo ou tribunal" clearLabel="Limpar filtro de consultas" query={historySearch}
        onQueryChange={setHistorySearch} disabled={Boolean(editingResearchId) || researchesSaving} /> : null}
      {!demoMode && (researchesSaving || api.legalResearchesLoading) && visibleResearches.length > 0 ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando consultas salvas…</Text> : null}
      {!demoMode && researchesSaving && visibleResearches.length === 0 ? <Text accessibilityLiveRegion="polite" style={styles.small}>Atualizando consultas…</Text> : null}
      {!demoMode && !history.pending && !history.failed && !api.loading && !api.issue && !researchesSaving && visibleResearches.length === 0 ? <Text style={styles.text}>{historyTerm ? "Nenhuma consulta corresponde ao filtro nesta lista." : showArchived ? "Nenhuma consulta arquivada." : "Nenhuma busca salva ainda."}</Text> : null}
      {!demoMode && visibleResearches.map((item) => <View key={item.id} style={researchStyles.savedSearch}>
          {item.archivedAt ? <Text style={styles.badge}>Arquivada · pode ser restaurada</Text> : null}
          <Text style={styles.strong}>{item.query}</Text>
          <Text style={styles.small}>{item.courtId} · criada {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}</Text>
          {item.updatedAt !== item.createdAt ? <Text style={styles.small}>Atualizada {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.updatedAt))}</Text> : null}
          {!item.archivedAt ? <ActionButton compact icon="open-outline" label={`Abrir fonte oficial ${item.courtId}`} gold onPress={() => { void Linking.openURL(item.sourceUrl).catch(() => setMessage("Não foi possível abrir o portal salvo.")); }} /> : null}
          {!item.archivedAt ? <ActionButton label={`Editar consulta salva: ${item.query}`} secondary onPress={() => {
            if (editingResearchId === item.id) return;
            if (editingResearchId) { setResearchesMessage("Salve ou descarte a edição atual antes de abrir outra consulta."); return; }
            setConfirmDiscardEdit(false);
            setEditingResearchId(item.id); setEditingResearchVersion(item.updatedAt); setEditingQuery(item.query); setEditingCourtId(item.courtId); setPendingArchiveId(null); setResearchesMessage("");
          }} /> : null}
          {editingResearchId === item.id ? <View style={styles.tight}>
            <AccessibleTextInput accessibilityLabel="Editar termos da consulta salva" placeholder="Questão jurídica" placeholderTextColor={colors.muted}
              value={editingQuery} onChangeText={setEditingQuery} autoComplete="off" autoCorrect={false} maxLength={600} multiline numberOfLines={3}
              textAlignVertical="top" style={[styles.input, { minHeight: 96 }]} />
            <Text style={styles.small}>A edição altera somente a consulta salva. Confira os resultados novamente no portal oficial.</Text>
            <View accessibilityRole="radiogroup" style={researchStyles.editSources}>
              {sources.map((source) => <ChoiceButton key={source.id} label={source.id} selected={editingCourtId === source.id}
                accessibilityLabel={`Tribunal da consulta salva ${source.id}`} onPress={() => setEditingCourtId(source.id)} style={researchStyles.editSourceOption} />)}
            </View>
            <ActionButton label="Salvar alterações da consulta" onPress={() => void saveResearchEdit()} disabled={researchesSaving} />
            <ActionButton label="Cancelar edição da consulta" secondary disabled={researchesSaving} onPress={() => setConfirmDiscardEdit(true)} />
            {confirmDiscardEdit ? <View style={styles.tight}>
              <Text accessibilityLiveRegion="assertive" style={styles.small}>Descartar as alterações ainda não salvas desta consulta?</Text>
              <ActionButton label="Descartar alterações da consulta" disabled={researchesSaving} onPress={() => { setEditingResearchId(null); setEditingResearchVersion(null); setEditingQuery(""); setConfirmDiscardEdit(false); setResearchesMessage(""); }} />
              <ActionButton label="Continuar editando consulta" secondary disabled={researchesSaving} onPress={() => setConfirmDiscardEdit(false)} />
            </View> : null}
          </View> : null}
          {!item.archivedAt && pendingArchiveId === item.id ? <View style={styles.tight}>
            <Text style={styles.small}>Ela sairá das buscas recentes, mas ficará arquivada e poderá ser restaurada.</Text>
            <ActionButton label={`Confirmar arquivamento da consulta: ${item.query}`} onPress={() => void changeResearchStatus(item, "archived")} disabled={researchesSaving} />
            <ActionButton label="Cancelar arquivamento da consulta" secondary onPress={() => setPendingArchiveId(null)} />
          </View> : null}
          {!item.archivedAt && pendingArchiveId !== item.id ? <ActionButton label={`Arquivar consulta salva: ${item.query}`} secondary onPress={() => {
            if (editingResearchId) { setResearchesMessage("Salve ou descarte a edição atual antes de arquivar uma consulta."); return; }
            setPendingArchiveId(item.id);
          }} /> : null}
          {item.archivedAt ? <ActionButton label={`Restaurar consulta salva: ${item.query}`} secondary onPress={() => void changeResearchStatus(item, "active")} disabled={researchesSaving} /> : null}
        </View>)}
      {!demoMode && api.legalResearchesNextCursor ? <ActionButton
        label={api.legalResearchesLoading ? "Carregando…" : showArchived ? "Carregar mais consultas arquivadas" : "Carregar mais buscas"}
        secondary onPress={() => void loadMoreSavedSearches()} disabled={api.legalResearchesLoading || researchesSaving} /> : null}
      {researchesMessage ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{researchesMessage}</Text> : null}
    </Card>

    <Card>
      <Heading>Como conferir um precedente</Heading>
      <Text style={styles.text}>1. Abra o inteiro teor na fonte oficial e confira número, órgão, relatoria e datas.</Text>
      <Text style={styles.text}>2. Verifique se é repetitivo, repercussão geral, súmula, decisão colegiada ou decisão individual.</Text>
      <Text style={styles.text}>3. Procure distinções, decisões posteriores e entendimentos contrários antes de usar a referência.</Text>
      <Text style={styles.small}>O portal do TJSC também reúne súmulas, informativos, enunciados e jurisprudência em teses; o TRF4 permite filtrar ementa/inteiro teor e precedentes relevantes. O app não classifica autoridade nem atualidade dos resultados.</Text>
    </Card>
  </Screen>;
}

const researchStyles = StyleSheet.create({
  sourceGrid: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  sourceOption: { flexBasis: "28%", flexGrow: 1, minWidth: 75 },
  sourceOptionWide: { flexBasis: "13%", minWidth: 75 },
  questionInput: { minHeight: 112 },
  actionItem: { flexGrow: 1, flexBasis: 210, minWidth: 160 },
  editSources: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  editSourceOption: { flexBasis: "31%", flexGrow: 1, minWidth: 72, minHeight: 48, borderRadius: radii.control },
  savedSearch: { gap: space.xs, borderBottomWidth: 1, borderBottomColor: colors.line, borderRadius: radii.control, paddingBottom: space.md, marginBottom: space.md },
});
