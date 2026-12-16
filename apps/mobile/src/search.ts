export function normalizeWorkspaceSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim().replace(/\s+/g, " ");
}

// Include the unmasked number so that a CNJ pasted as digits also matches.
export function relationSearchKey(...fields: (string | undefined | null)[]) {
  const normalized = normalizeWorkspaceSearch(fields.filter(Boolean).join(" "));
  return normalized.replace(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g, (cnj) => cnj + " " + cnj.replace(/\D/g, ""));
}

// Only use the contact as a hint. A choice always resolves to the selected ID.
export function clientHints(clients: readonly { id: string; displayName: string; email?: string | null; phone?: string | null }[]) {
  const counts = new Map<string, number>();
  for (const client of clients) {
    const name = normalizeWorkspaceSearch(client.displayName);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const hints = new Map<string, string>();
  for (const client of clients) {
    if (counts.get(normalizeWorkspaceSearch(client.displayName)) === 1) continue;
    hints.set(client.id, [client.email || client.phone, "Cadastro " + client.id.slice(-8)].filter(Boolean).join(" · "));
  }
  return hints;
}
