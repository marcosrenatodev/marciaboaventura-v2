import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { E2E_D1_DIR } from "./constants";

const apiDirectory = resolve(process.cwd(), "apps/api");
const evidenceDirectory = resolve(process.cwd(), ".local/visual-review/plano-15/P00");
const fixedCreatedAt = "2025-01-01T00:00:00.000Z";

function sqlText(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function isoAtSecond(base: string, seconds: number) {
  return new Date(Date.parse(base) + seconds * 1000).toISOString();
}

export function executeP00D1(sql: string) {
  mkdirSync(evidenceDirectory, { recursive: true });
  const fixtureSqlPath = join(evidenceDirectory, "p00-fixture.sql");
  writeFileSync(fixtureSqlPath, sql + "\n", { encoding: "utf8", mode: 0o600 });
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--file", fixtureSqlPath], {
    cwd: apiDirectory,
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: "pipe",
  });
}

export function queryP00D1(sql: string): Array<Record<string, unknown>> {
  const output = execFileSync("pnpm", [
    "exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to", E2E_D1_DIR, "--json", "--command", sql,
  ], {
    cwd: apiDirectory,
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(output) as Array<{ results?: Array<Record<string, unknown>> }> | { results?: Array<Record<string, unknown>> };
  return (Array.isArray(parsed) ? parsed : [parsed]).flatMap((result) => result.results ?? []);
}

function businessDateInSaoPaulo() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export type Plan15P00Fixture = {
  businessDate: string;
  nextBusinessDate: string;
  todayStartsAt: string;
  todayEndsAt: string;
  targetCaseId: string;
  targetCaseTitle: string;
  targetTaskId: string;
  targetTaskTitle: string;
  targetAppointmentId: string;
  targetAppointmentTitle: string;
  duplicateClientTitle: string;
  deepAccentClientTitle: string;
  tenantCount: number;
  perTenant: { courtCases: number; clients: number; tasks: number; appointments: number };
};

export function seedPlan15P00Fixture(ownerTenantId: string, ownerUserId: string, ownerEmail: string, isolationEmail: string): Plan15P00Fixture {
  const owner = queryP00D1(`SELECT tenant_id, user_id FROM tenant_memberships JOIN user ON user.id = user_id WHERE email = ${sqlText(ownerEmail)}`)[0];
  const secondOfficeOwner = queryP00D1(`SELECT tenant_id, user_id FROM tenant_memberships JOIN user ON user.id = user_id WHERE email = ${sqlText(isolationEmail)}`)[0];
  if (!owner || owner.tenant_id !== ownerTenantId || owner.user_id !== ownerUserId) throw new Error("O escritório da conta E2E não corresponde à sessão autenticada.");
  if (!secondOfficeOwner || secondOfficeOwner.tenant_id === ownerTenantId) throw new Error("O segundo escritório sintético E2E não está disponível.");
  const offices = [
    { id: String(owner.tenant_id), userId: String(owner.user_id), suffix: "a" },
    { id: String(secondOfficeOwner.tenant_id), userId: String(secondOfficeOwner.user_id), suffix: "b" },
  ];
  const organizationCount = Number(queryP00D1("SELECT COUNT(*) AS count FROM organizations")[0]?.count ?? 0);
  if (organizationCount !== 2) throw new Error(`O baseline P00 espera uma D1 com dois escritórios sintéticos; encontrou ${organizationCount}.`);

  const businessDate = businessDateInSaoPaulo();
  const nextBusinessDate = new Date(Date.parse(`${businessDate}T12:00:00-03:00`) + 86_400_000).toISOString().slice(0, 10);
  const todayStartsAt = `${businessDate}T00:00:00-03:00`;
  const todayEndsAt = `${nextBusinessDate}T00:00:00-03:00`;
  const targetCaseId = "p15-p00-case-137";
  const targetCaseTitle = "E2E Plano 15 P00 processo 137";
  const targetTaskId = "p15-p00-task-001";
  const targetTaskTitle = "E2E Plano 15 P00 tarefa antiga marcada para hoje";
  const targetAppointmentId = "p15-p00-appointment-001";
  const targetAppointmentTitle = "E2E Plano 15 P00 compromisso antigo de hoje";
  const duplicateClientTitle = "Cliente Ipê · demonstração";
  const deepAccentClientTitle = "Educação Ipê · demonstração";
  const sql: string[] = [];

  for (const office of offices) {
    const collaboratorId = `p15-p00-collaborator-${office.suffix}`;
    const collaboratorEmail = `p15-p00-${office.suffix}@example.test`;
    sql.push(`INSERT OR IGNORE INTO user (id, name, email, emailVerified, image, createdAt, updatedAt)
      VALUES (${sqlText(collaboratorId)}, 'Colaboradora sintética P00', ${sqlText(collaboratorEmail)}, 0, NULL, ${sqlText(fixedCreatedAt)}, ${sqlText(fixedCreatedAt)})`);
    sql.push(`INSERT OR IGNORE INTO tenant_memberships (tenant_id, user_id, role)
      VALUES (${sqlText(office.id)}, ${sqlText(collaboratorId)}, 'member')`);

    // Reset only this fixture's deterministic synthetic rows between desktop/mobile projects.
    for (const table of ["appointments", "tasks", "court_case_assignments", "court_case_clients", "court_cases", "clients"]) {
      const idColumn = table === "appointments" ? "appointment_id" : table === "tasks" ? "task_id"
        : table === "court_case_assignments" || table === "court_case_clients" || table === "court_cases" ? "case_id" : "client_id";
      if (table === "court_case_assignments") {
        sql.push(`DELETE FROM court_case_assignments WHERE tenant_id = ${sqlText(office.id)} AND case_id LIKE 'p15-p00-case-%'`);
      } else {
        sql.push(`DELETE FROM ${table} WHERE tenant_id = ${sqlText(office.id)} AND ${idColumn} LIKE 'p15-p00-%'`);
      }
    }

    const clients = Array.from({ length: 120 }, (_, index) => {
      const number = String(index + 1).padStart(3, "0");
      const displayName = index < 2 ? duplicateClientTitle : index === 2 ? deepAccentClientTitle : `Pessoa fictícia P00 ${number}`;
      const createdAt = isoAtSecond("2025-02-01T00:00:00.000Z", index);
      return `(${sqlText(office.id)}, 'p15-p00-client-${number}', ${sqlText(displayName)}, NULL, NULL, 'active', ${sqlText(createdAt)}, ${sqlText(createdAt)}, ${sqlText(office.userId)}, ${sqlText(office.userId)})`;
    });
    sql.push(`INSERT INTO clients (tenant_id, client_id, display_name, email, phone, status, created_at, updated_at, created_by_user_id, updated_by_user_id)
      VALUES ${clients.join(",\n")}`);

    const courtCases = Array.from({ length: 137 }, (_, index) => {
      const number = index + 1;
      const suffix = String(number).padStart(3, "0");
      const createdAt = isoAtSecond("2026-01-01T00:00:00.000Z", 137 - number);
      return `(${sqlText(office.id)}, 'p15-p00-case-${suffix}', NULL, 'Tribunal fictício P00', 'Demonstração', NULL,
        ${sqlText(`E2E Plano 15 P00 processo ${number}`)}, 'active', ${sqlText(createdAt)}, ${sqlText(createdAt)}, NULL,
        ${sqlText(office.userId)}, ${sqlText(office.userId)})`;
    });
    sql.push(`INSERT INTO court_cases (tenant_id, case_id, matter_id, court_name, jurisdiction, case_number, label, status, created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id)
      VALUES ${courtCases.join(",\n")}`);

    const tasks = Array.from({ length: 125 }, (_, index) => {
      const number = index + 1;
      const suffix = String(number).padStart(3, "0");
      const createdAt = isoAtSecond("2025-03-01T00:00:00.000Z", number);
      const isTarget = number === 1;
      const scheduledOn = isTarget ? businessDate : "2099-12-31";
      const title = isTarget ? targetTaskTitle : `E2E Plano 15 P00 tarefa ${suffix}`;
      const status = number === 124 ? "done" : "todo";
      return `(${sqlText(office.id)}, 'p15-p00-task-${suffix}', NULL, ${sqlText(title)}, NULL, '${status}',
        ${sqlText(`${scheduledOn}T09:00:00.000Z`)}, ${sqlText(createdAt)}, ${sqlText(createdAt)}, NULL,
        ${sqlText(office.userId)}, ${sqlText(office.userId)}, ${sqlText(scheduledOn)}, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '09:00')`;
    });
    sql.push(`INSERT INTO tasks (tenant_id, task_id, matter_id, title, notes, status, scheduled_for, created_at, updated_at, deleted_at,
      created_by_user_id, updated_by_user_id, scheduled_on, deadline_case_id, deadline_publication_hash, deadline_base_on,
      deadline_confirmed_at, deadline_confirmed_by_user_id, case_id, client_id, origin_case_id, origin_hash, task_time)
      VALUES ${tasks.join(",\n")}`);

    const appointments = Array.from({ length: 125 }, (_, index) => {
      const number = index + 1;
      const suffix = String(number).padStart(3, "0");
      const createdAt = isoAtSecond("2025-04-01T00:00:00.000Z", number);
      const isTarget = number === 1;
      const startsAt = isTarget ? `${businessDate}T10:00:00-03:00` : `2099-12-31T10:00:00-03:00`;
      const endsAt = isTarget ? `${businessDate}T10:30:00-03:00` : `2099-12-31T10:30:00-03:00`;
      const title = isTarget ? targetAppointmentTitle : `E2E Plano 15 P00 compromisso ${suffix}`;
      const status = number === 124 ? "cancelled" : "scheduled";
      return `(${sqlText(office.id)}, 'p15-p00-appointment-${suffix}', NULL, NULL, ${sqlText(title)},
        ${sqlText(startsAt)}, ${sqlText(endsAt)}, 'America/Sao_Paulo', NULL, NULL, '${status}',
        ${sqlText(createdAt)}, ${sqlText(createdAt)}, NULL, ${sqlText(office.userId)}, ${sqlText(office.userId)}, NULL)`;
    });
    sql.push(`INSERT INTO appointments (tenant_id, appointment_id, matter_id, case_id, title, starts_at, ends_at, timezone, location, notes,
      status, created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id, client_id)
      VALUES ${appointments.join(",\n")}`);
  }

  // The target is the 137th oldest-to-newest entry in both offices' search result sets and a lead-owned case in office A.
  sql.push(`INSERT INTO court_case_assignments (tenant_id, case_id, user_id, role, assigned_by_user_id, created_at, updated_at)
    VALUES (${sqlText(ownerTenantId)}, ${sqlText(targetCaseId)}, ${sqlText(ownerUserId)}, 'lead', ${sqlText(ownerUserId)},
      '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`);
  sql.push(`INSERT INTO court_case_clients (tenant_id, case_id, client_id, created_at, created_by_user_id)
    VALUES (${sqlText(ownerTenantId)}, ${sqlText(targetCaseId)}, 'p15-p00-client-003', '2026-01-01T00:00:00.000Z', ${sqlText(ownerUserId)})`);
  executeP00D1(sql.join(";\n") + ";");

  for (const office of offices) {
    const counts = queryP00D1(`SELECT
      (SELECT COUNT(*) FROM court_cases WHERE tenant_id=${sqlText(office.id)} AND case_id LIKE 'p15-p00-case-%') AS court_cases,
      (SELECT COUNT(*) FROM clients WHERE tenant_id=${sqlText(office.id)} AND client_id LIKE 'p15-p00-client-%') AS clients,
      (SELECT COUNT(*) FROM tasks WHERE tenant_id=${sqlText(office.id)} AND task_id LIKE 'p15-p00-task-%') AS tasks,
      (SELECT COUNT(*) FROM appointments WHERE tenant_id=${sqlText(office.id)} AND appointment_id LIKE 'p15-p00-appointment-%') AS appointments`)[0];
    if (Number(counts?.court_cases) !== 137 || Number(counts?.clients) !== 120 || Number(counts?.tasks) !== 125 || Number(counts?.appointments) !== 125) {
      throw new Error(`Fixture incompleta no escritório sintético ${office.suffix}.`);
    }
  }

  return {
    businessDate,
    nextBusinessDate,
    todayStartsAt,
    todayEndsAt,
    targetCaseId,
    targetCaseTitle,
    targetTaskId,
    targetTaskTitle,
    targetAppointmentId,
    targetAppointmentTitle,
    duplicateClientTitle,
    deepAccentClientTitle,
    tenantCount: offices.length,
    perTenant: { courtCases: 137, clients: 120, tasks: 125, appointments: 125 },
  };
}
