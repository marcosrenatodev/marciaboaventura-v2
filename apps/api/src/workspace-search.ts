import { WorkspaceSearchPageSchema, WorkspaceSearchSchema } from "../../../packages/contracts/src/index";

// D1 limits LIKE/GLOB patterns. Keep the user's term literal (including *, ? and [)
// and only fold the Portuguese characters needed for that search on SQLite's side.
const variants = { a: "áàãâ", e: "éê", i: "í", o: "óõô", u: "úü", c: "ç" };

export function searchNeedle(term: string) {
  const normalized = term.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
  return /^[0-9. -]+$/.test(normalized) && normalized.replace(/\D/g, "").length >= 7
    ? normalized.replace(/\D/g, "") : normalized;
}

// field is an internal SQL expression. Never interpolate user input into SQL.
export function foldedField(field: string, needle: string) {
  let sql = `lower(${field})`;
  for (const [letter, forms] of Object.entries(variants)) {
    if (!needle.includes(letter)) continue;
    for (const form of forms + forms.toUpperCase()) sql = `replace(${sql},'${form}','${letter}')`;
  }
  return sql;
}

const agendaJoins = `
  LEFT JOIN matters m ON m.tenant_id=t.tenant_id AND m.matter_id=COALESCE(t.matter_id,c.matter_id) AND m.deleted_at IS NULL
  LEFT JOIN court_case_clients cc ON cc.tenant_id=t.tenant_id AND cc.case_id=c.case_id
  LEFT JOIN matter_clients mc ON mc.tenant_id=t.tenant_id AND mc.matter_id=m.matter_id
  LEFT JOIN clients cl ON cl.tenant_id=t.tenant_id AND cl.client_id=COALESCE(t.client_id,cc.client_id,mc.client_id)`;

export function agendaFrom(kind: "task" | "appointment") {
  const task = kind === "task";
  return `FROM ${task ? "tasks" : "appointments"} t
    LEFT JOIN court_cases c ON c.tenant_id=t.tenant_id AND c.deleted_at IS NULL
      AND c.case_id=${task ? "COALESCE(t.case_id,t.deadline_case_id)" : "t.case_id"}
    ${agendaJoins}`;
}

function activities(kind: "task" | "appointment") {
  const task = kind === "task";
  const location = task ? "''" : "COALESCE(t.location,'')";
  return `SELECT '${kind}' AS type, t.${kind}_id AS id, t.title, 'active' AS status,
    ${task ? "t.scheduled_on" : "t.starts_at"} AS activityAt, NULL AS entryKind,
    trim(CASE t.status WHEN 'done' THEN 'Concluída' WHEN 'cancelled' THEN ${task ? "'Cancelada'" : "'Cancelado'"}
      WHEN 'in_progress' THEN 'Em andamento' WHEN 'scheduled' THEN 'Agendado' ELSE 'A fazer' END ||
      COALESCE(' · ' || cl.display_name,'') || COALESCE(' · ' || m.title,'') ||
      COALESCE(' · ' || COALESCE(c.label,c.case_number,c.court_name),'')) AS detail,
    t.title || ' ' || ${location} || ' ' || COALESCE(cl.display_name,'') || ' ' || COALESCE(m.title,'') ||
      ' ' || COALESCE(c.court_name,'') || ' ' || COALESCE(c.label,'') || ' ' || COALESCE(c.case_number,'') ||
      ' ' || replace(replace(COALESCE(c.case_number,''),'.',''),'-','') AS keywords
    ${agendaFrom(kind)}
    WHERE t.tenant_id=?1 AND t.deleted_at IS NULL`;
}

const clients = `SELECT 'client' AS type, client_id AS id, display_name AS title, status, NULL AS activityAt, NULL AS entryKind,
  COALESCE(NULLIF(email,''), phone, '') AS detail,
  display_name || ' ' || COALESCE(email,'') || ' ' || COALESCE(phone,'') || ' ' || replace(replace(replace(replace(COALESCE(phone,''),'-',''),' ',''),'(',''),')','') AS keywords
  FROM clients WHERE tenant_id=?1`;
const matters = `SELECT 'matter' AS type, m.matter_id AS id, m.title, m.status, NULL AS activityAt, NULL AS entryKind,
  COALESCE(cl.display_name,'') AS detail, m.title || ' ' || COALESCE(cl.display_name,'') AS keywords
  FROM matters m LEFT JOIN matter_clients mc ON mc.tenant_id=m.tenant_id AND mc.matter_id=m.matter_id
  LEFT JOIN clients cl ON cl.tenant_id=m.tenant_id AND cl.client_id=mc.client_id
  WHERE m.tenant_id=?1 AND m.deleted_at IS NULL`;
const cases = `SELECT 'case' AS type, c.case_id AS id, COALESCE(NULLIF(c.label,''), c.case_number, c.court_name) AS title, c.status, NULL AS activityAt, NULL AS entryKind,
  trim(COALESCE(c.case_number || ' · ','') || c.court_name || COALESCE(' · ' || cl.display_name,'')) AS detail,
  COALESCE(c.case_number,'') || ' ' || replace(replace(COALESCE(c.case_number,''),'.',''),'-','') || ' ' ||
  COALESCE(c.label,'') || ' ' || c.court_name || ' ' || COALESCE(cl.display_name,'') || ' ' || COALESCE(m.title,'') AS keywords
  FROM court_cases c LEFT JOIN matters m ON m.tenant_id=c.tenant_id AND m.matter_id=c.matter_id AND m.deleted_at IS NULL
  LEFT JOIN court_case_clients cc ON cc.tenant_id=c.tenant_id AND cc.case_id=c.case_id
  LEFT JOIN matter_clients mc ON mc.tenant_id=c.tenant_id AND mc.matter_id=c.matter_id
  LEFT JOIN clients cl ON cl.tenant_id=c.tenant_id AND cl.client_id=COALESCE(cc.client_id,mc.client_id)
  WHERE c.tenant_id=?1 AND c.deleted_at IS NULL AND (?3='all' OR EXISTS (
    SELECT 1 FROM court_case_assignments a WHERE a.tenant_id=c.tenant_id AND a.case_id=c.case_id
      AND a.user_id=?2 AND (?3='working' OR a.role='lead')))`;

// The payer on a financial entry can differ from the current client of the case.
// Search only that stored payer, and keep the same visibility as the finance list.
const financial = `SELECT 'financial' AS type, f.entry_id AS id, f.description AS title, 'active' AS status,
  f.due_on AS activityAt, f.kind AS entryKind,
  COALESCE(cl.display_name, f.category, '') AS detail,
  f.description || ' ' || COALESCE(f.category,'') || ' ' || COALESCE(cl.display_name,'') ||
  ' ' || COALESCE(c.label,'') || ' ' || COALESCE(c.case_number,'') || ' ' ||
  replace(replace(COALESCE(c.case_number,''),'.',''),'-','') || ' ' || COALESCE(m.title,'') AS keywords
  FROM financial_entries f
  LEFT JOIN clients cl ON cl.tenant_id=f.tenant_id AND cl.client_id=f.client_id
  LEFT JOIN court_cases c ON c.tenant_id=f.tenant_id AND c.case_id=f.case_id AND c.deleted_at IS NULL
  LEFT JOIN matters m ON m.tenant_id=f.tenant_id AND m.matter_id=f.matter_id AND m.deleted_at IS NULL
  WHERE f.tenant_id=?1 AND f.deleted_at IS NULL AND (?7='owner' OR f.owner_only=0)`;

const documents = `SELECT 'document' AS type, t.document_id AS id, t.file_name AS title,
  CASE t.status WHEN 'ready' THEN 'active' ELSE 'archived' END AS status,
  NULL AS activityAt, NULL AS entryKind,
  COALESCE(cl.display_name, m.title, c.case_number, c.label, '') AS detail,
  t.file_name || ' ' || COALESCE(cl.display_name,'') || ' ' || COALESCE(m.title,'') ||
  ' ' || COALESCE(c.court_name,'') || ' ' || COALESCE(c.label,'') || ' ' || COALESCE(c.case_number,'') ||
  ' ' || replace(replace(COALESCE(c.case_number,''),'.',''),'-','') AS keywords
  FROM documents t LEFT JOIN court_cases c ON c.tenant_id=t.tenant_id AND c.case_id=t.case_id AND c.deleted_at IS NULL
  ${agendaJoins}
  WHERE t.tenant_id=?1 AND t.status IN ('ready','archived')`;

export async function workspaceSearch(db: D1Database, tenant: string, user: string, role: string, body: unknown) {
  const input = WorkspaceSearchSchema.safeParse(body);
  if (!input.success) return null;
  const { cursor, ...query } = input.data;
  const pageSize = query.limit ?? 16;
  const needle = searchNeedle(query.term);
  if (!needle) return null;
  const fingerprint = new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(JSON.stringify([3, tenant, user, role, query]))));
  const key = btoa(String.fromCharCode(...fingerprint));
  let after = "";
  if (cursor) {
    try {
      const decoded = atob(cursor);
      if (!decoded.startsWith(key) || !/^[012]:(case|client|matter|task|appointment|financial|document):[a-zA-Z0-9_-]{1,128}$/.test(decoded.slice(key.length))) return null;
      after = decoded.slice(key.length);
    } catch { return null; }
  }
  // A payer filter is valid only for a cases-only link request, never alongside finance.
  const caseSource = query.caseClientId ? cases + " AND COALESCE(cc.client_id,mc.client_id)=?7" : cases;
  const parts = { case: caseSource, client: clients, matter: matters, task: activities("task"), appointment: activities("appointment"), document: documents, financial };
  const selects = Array.from(new Set(query.types), type => parts[type]);
  // Keep each compound query small even when Hoje requests every collection.
  const sources = selects.length <= 4 ? selects.join(" UNION ALL ")
    : `SELECT * FROM (${selects.slice(0, 4).join(" UNION ALL ")}) UNION ALL SELECT * FROM (${selects.slice(4).join(" UNION ALL ")})`;
  const matchTitle = foldedField("title", needle);
  const { results } = await db.prepare(`WITH records AS (${sources}), matched AS (
    SELECT type,id,title,detail,status,activityAt,entryKind,
      CASE WHEN ${matchTitle}=?5 THEN 0 WHEN instr(${matchTitle}, ?5)=1 THEN 1 ELSE 2 END AS priority
    FROM records WHERE (?4 IS NULL OR status=?4) AND instr(${foldedField("keywords", needle)}, ?5) > 0
  )
    SELECT *, priority || ':' || type || ':' || id AS position FROM matched
    WHERE priority || ':' || type || ':' || id > ?6 ORDER BY priority,type,id LIMIT ?${7 + (query.types.includes("financial") || query.caseClientId ? 1 : 0)}`)
    .bind(tenant, user, query.scope, query.includeArchived && query.purpose === "find" ? query.archivedOnly ? "archived" : null : "active", needle, after,
      ...(query.types.includes("financial") ? [role] : query.caseClientId ? [query.caseClientId] : []), pageSize + 1)
    .all<{ type: string; id: string; title: string; detail: string; status: string; activityAt: string | null; entryKind: string | null; position: string }>();
  const items = results.slice(0, pageSize).map(({ type, id, title, detail, status, activityAt, entryKind }) => ({
    type, id, title, detail, archived: status === "archived", ...(activityAt ? { activityAt } : {}), ...(entryKind ? { entryKind } : {}),
  }));
  const last = items.at(-1);
  return WorkspaceSearchPageSchema.parse({ items, checkedAt: new Date().toISOString(),
    nextCursor: last && results.length > items.length ? btoa(key + results[items.length - 1]!.position) : null });
}
