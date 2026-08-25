import { prisma } from "@/lib/prisma";

export async function writeAudit(params: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}) {
  await prisma.auditLogEntry.create({
    data: {
      actorId: params.actorId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      beforeState: params.before !== undefined ? JSON.stringify(params.before) : null,
      afterState: params.after !== undefined ? JSON.stringify(params.after) : null,
    },
  });
}
