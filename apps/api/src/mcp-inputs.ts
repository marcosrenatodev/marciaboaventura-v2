import {
  AppointmentCreateSchema,
  AppointmentUpdateSchema,
  ClientCreateSchema,
  ClientUpdateSchema,
  CourtCaseCreateSchema,
  CourtCaseUpdateSchema,
  CourtPublicationDeadlineSaveSchema,
  FinancialEntryCreateSchema,
  FinancialEntryUpdateSchema,
  MatterCreateSchema,
  MatterUpdateSchema,
  OpaqueIdSchema,
  TaskCreateSchema,
  TaskUpdateSchema,
} from "../../../packages/contracts/src/index";
import { z } from "zod";

export const officeMcpMutationInputSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("client.create"), data: ClientCreateSchema }).strict(),
  z.object({ operation: z.literal("matter.create"), data: MatterCreateSchema }).strict(),
  z.object({ operation: z.literal("case.create"), data: CourtCaseCreateSchema }).strict(),
  z.object({ operation: z.literal("task.create"), data: TaskCreateSchema, addToGoogleCalendar: z.boolean().optional() }).strict(),
  z.object({ operation: z.literal("appointment.create"), data: AppointmentCreateSchema, addToGoogleCalendar: z.boolean().optional() }).strict(),
  z.object({ operation: z.literal("financial_entry.create"), data: FinancialEntryCreateSchema }).strict(),
  z.object({ operation: z.literal("client.update"), id: OpaqueIdSchema, data: ClientUpdateSchema }).strict(),
  z.object({ operation: z.literal("matter.update"), id: OpaqueIdSchema, data: MatterUpdateSchema }).strict(),
  z.object({ operation: z.literal("case.update"), id: OpaqueIdSchema, data: CourtCaseUpdateSchema }).strict(),
  z.object({ operation: z.literal("task.update"), id: OpaqueIdSchema, data: TaskUpdateSchema }).strict(),
  z.object({ operation: z.literal("appointment.update"), id: OpaqueIdSchema, data: AppointmentUpdateSchema }).strict(),
  z.object({ operation: z.literal("financial_entry.update"), id: OpaqueIdSchema, data: FinancialEntryUpdateSchema }).strict(),
  z.object({ operation: z.literal("client.archive"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("client.restore"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("matter.archive"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("matter.restore"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("case.archive"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("case.restore"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("task.change_status"), id: OpaqueIdSchema, status: z.enum(["todo", "in_progress", "done", "cancelled"]), expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("appointment.cancel"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("appointment.restore"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("financial_entry.cancel"), id: OpaqueIdSchema, expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
  z.object({ operation: z.literal("financial_entry.change_status"), id: OpaqueIdSchema, status: z.enum(["planned", "paid", "cancelled"]), expectedUpdatedAt: z.string().datetime({ offset: true }) }).strict(),
]);

export type OfficeMcpMutationInput = z.infer<typeof officeMcpMutationInputSchema>;

const bulkRemovalOperations = new Set([
  "client.archive", "matter.archive", "case.archive", "appointment.cancel", "financial_entry.cancel",
]);

export const officeMcpBulkRemovalSchema = z.object({
  items: z.array(officeMcpMutationInputSchema).min(2).max(10),
}).strict().refine(({ items }) => {
  const seen = new Set<string>();
  for (const item of items) {
    if (!("id" in item)) return false;
    const cancels = (item.operation === "task.change_status" || item.operation === "financial_entry.change_status")
      && item.status === "cancelled";
    if (!bulkRemovalOperations.has(item.operation) && !cancels) return false;
    const key = item.operation.split(".")[0] + ":" + item.id;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}, "Informe de dois a dez registros distintos para arquivar ou cancelar.");

export type OfficeMcpBulkRemoval = z.infer<typeof officeMcpBulkRemovalSchema>;

export const officeMcpDeadlineInputSchema = z.object({
  operation: z.literal("deadline.create"),
  caseId: OpaqueIdSchema,
  publicationHash: z.string().regex(/^[A-Za-z0-9_-]{12,128}$/),
  data: CourtPublicationDeadlineSaveSchema,
}).strict();

export type OfficeMcpDeadlineInput = z.infer<typeof officeMcpDeadlineInputSchema>;
