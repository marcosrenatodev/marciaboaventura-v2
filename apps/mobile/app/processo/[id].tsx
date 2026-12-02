import { useLocalSearchParams } from "expo-router";
import { CourtCaseDetailScreen } from "../(tabs)/processos";

export default function CourtCaseDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CourtCaseDetailScreen id={id} />;
}
