import { useState, type PropsWithChildren } from "react";
import { Text, View } from "react-native";
import { BrowseToolbar } from "@/components/BrowseToolbar";
import { Card, ChoiceButton, Heading, Screen } from "@/components/Ui";
import { normalizeWorkspaceSearch } from "@/search";
import { styles } from "@/theme";

// Dados inventados para a conversa de produto. As atribuições pertencem à demonstração.
const cases = [
  { id: "demo-revisional", title: "Revisão contratual", responsible: "Márcia", role: "lead", nextStep: "Revisar a minuta do acordo" },
  { id: "demo-inventario", title: "Inventário extrajudicial", responsible: "Isabela", role: "support", nextStep: "Conferir a documentação" },
  { id: "demo-cobranca", title: "Cobrança de honorários", responsible: "Márcia", role: "lead", nextStep: "Organizar os comprovantes" },
  { id: "demo-recurso", title: "Recurso previdenciário", responsible: "Rafael", role: "support", nextStep: "Preparar a minuta do recurso" },
] as const;

const views = [
  { id: "mine", label: "Meus processos", description: "Processos em que você é a responsável principal." },
  { id: "work", label: "Processos em que trabalho", description: "Inclui os processos que você conduz e aqueles em que colabora." },
] as const;

export function ProcessScopeDemo({ children }: PropsWithChildren) {
  const [collection, setCollection] = useState<"cases" | "matters">("cases");
  const [view, setView] = useState<(typeof views)[number]>(views[0]);
  const [query, setQuery] = useState("");
  const search = normalizeWorkspaceSearch(query);
  const matching = cases
    .filter((item) => view.id === "work" || item.role === "lead")
    .filter((item) => normalizeWorkspaceSearch(`${item.title} ${item.responsible} ${item.nextStep}`).includes(search));

  return <Screen eyebrow="Acervo" title="Processos e assuntos" tourScreenId="cases">
    <View accessibilityRole="radiogroup" accessibilityLabel="Coleções da demonstração" style={styles.actionRow}>
      <ChoiceButton label="Processos" variant="segment" selected={collection === "cases"} onPress={() => setCollection("cases")} />
      <ChoiceButton label="Assuntos" variant="segment" selected={collection === "matters"} onPress={() => setCollection("matters")} />
    </View>
    {collection === "matters" ? children : <>
      <View style={styles.tight}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Visões de processos" style={styles.actionRow}>
          {views.map((option) => <ChoiceButton key={option.id} label={option.label} variant="segment"
            style={styles.flexible} selected={view.id === option.id} onPress={() => setView(option)} />)}
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.small}>{view.description}</Text>
      </View>
      <BrowseToolbar query={query} onQueryChange={setQuery} label="Buscar processos fictícios"
        clearLabel="Limpar busca de processos" placeholder="Buscar por nome ou responsável" />
      <View style={styles.tight}>
        <Text accessibilityLiveRegion="polite" style={styles.small}>{matching.length} {matching.length === 1 ? "processo fictício" : "processos fictícios"}</Text>
        {matching.map((item) => <Card key={item.id} style={styles.tight}>
          <View style={styles.actionRow}>
            <View style={styles.flexible}><Heading compact>{item.title}</Heading></View>
            <Text style={styles.badge}>{item.role === "lead" ? "Responsável" : "Colaboração"}</Text>
          </View>
          <Text style={styles.small}>Responsável principal: {item.responsible}</Text>
          <Text style={styles.text}>Minha próxima ação: {item.nextStep}</Text>
        </Card>)}
        {matching.length === 0 ? <Card><Heading compact>Nenhum processo nesta visão</Heading>
          <Text style={styles.small}>Altere a busca ou escolha outra visão.</Text>
        </Card> : null}
      </View>
    </>}
  </Screen>;
}
