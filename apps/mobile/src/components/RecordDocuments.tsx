import { useCallback, useRef, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Text, View } from "react-native";
import { ActionButton } from "@/components/Ui";
import { styles } from "@/theme";
import { useWorkData, type DocumentFilter } from "@/work-api";

type RecordType = "client" | "matter" | "case";
const labels = { client: "do cliente", matter: "do assunto", case: "do processo" };
const direct = { client: "clientId", matter: "matterId", case: "caseId" } as const;

export function RecordDocuments({ type, id }: { type: RecordType; id: string }) {
  const { sessionInfo } = useWorkData();
  const [open, setOpen] = useState(false);
  const [related, setRelated] = useState(false);
  const [archived, setArchived] = useState(false);
  const field = type === "client" && related ? "relatedClientId" : direct[type];
  return <View style={styles.tight}>
    <View style={styles.actionRow}>
      <ActionButton compact secondary icon="folder-outline" expanded={open}
        label={open ? "Fechar arquivos" : `Arquivos ${labels[type]}`} onPress={() => setOpen(value => !value)} />
    </View>
    {open && sessionInfo ? <>
      {type === "client" ? <View style={styles.actionRow}>
        <ActionButton compact secondary={related} label="Do cliente" selected={!related} onPress={() => setRelated(false)} />
        <ActionButton compact secondary={!related} label="Dos processos e assuntos" selected={related} onPress={() => setRelated(true)} />
      </View> : null}
      <FileList key={JSON.stringify([sessionInfo.tenant, sessionInfo.user.id, field, id, archived])}
        field={field} id={id} archived={archived} />
      <View style={styles.actionRow}>
        <ActionButton compact secondary selected={archived} label={archived ? "Ocultar arquivados" : "Incluir arquivados"}
          onPress={() => setArchived(value => !value)} />
      </View>
    </> : null}
  </View>;
}

function FileList({ field, id, archived }: DocumentFilter & { archived: boolean }) {
  const { loadDocuments } = useWorkData();
  const router = useRouter();
  const [page, setPage] = useState<Awaited<ReturnType<typeof loadDocuments>>>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const load = useCallback(async (cursor?: string) => {
    const ticket = ++version.current;
    setLoading(true);
    setFailed(false);
    try {
      const result = await loadDocuments(archived, cursor, { field, id });
      if (ticket !== version.current) return;
      setPage(previous => !cursor || !previous ? result : {
        ...result, items: Array.from(new Map([...previous.items, ...result.items].map(file => [file.id, file])).values()),
      });
    } catch {
      if (ticket === version.current) setFailed(true);
    } finally {
      if (ticket === version.current) setLoading(false);
    }
  }, [archived, field, id, loadDocuments]);
  useFocusEffect(useCallback(() => {
    setPage(undefined);
    void load();
    return () => { version.current++; };
  }, [load]));
  return <View style={styles.tight}>
    {page?.items.map(file => <View key={file.id} style={styles.tight}>
      <ActionButton compact secondary label={file.fileName} accessibilityLabel={`Abrir arquivo: ${file.fileName}`}
        onPress={() => router.push({ pathname: "/arquivos", params: { item: file.id, origin: "record" } })} />
      <Text style={styles.small}>{[file.status === "archived" && "Arquivado", file.contextLabel,
        new Date(file.createdAt).toLocaleDateString("pt-BR")].filter(Boolean).join(" · ")}</Text>
    </View>)}
    {loading ? <Text accessibilityLiveRegion="polite" style={styles.small}>Buscando arquivos…</Text>
      : failed ? <>
        <Text accessibilityLiveRegion="assertive" style={styles.error}>Não foi possível buscar estes arquivos.</Text>
        <ActionButton compact secondary label="Tentar novamente" onPress={() => void load(page?.nextCursor ?? undefined)} />
      </> : page?.nextCursor ? <ActionButton compact secondary label="Ver mais arquivos" onPress={() => void load(page.nextCursor ?? undefined)} />
        : !page?.items.length ? <Text style={styles.small}>Nenhum arquivo neste vínculo.</Text> : null}
  </View>;
}
