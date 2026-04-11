import prisma from "../prisma";
import { decrypt } from "../utils/encryption";
import { fetchEmailsBySubject, type ImapCredentials } from "./imap-client";
import { processEmailLog } from "./email-extraction";
import { NotFoundError, ForbiddenError } from "../utils/errors";

interface SyncResult {
  connectionId: string;
  email: string;
  rulesProcessed: number;
  emailsFound: number;
  emailsStored: number;
  emailsExtracted: number;
  extractionErrors: number;
  errors: string[];
}

export async function syncConnection(userId: string, connectionId: string): Promise<SyncResult> {
  const connection = await prisma.emailConnection.findUnique({
    where: { id: connectionId },
    include: { scanRules: { where: { active: true } } },
  });

  if (!connection) throw new NotFoundError("Email connection not found");
  if (connection.userId !== userId) throw new ForbiddenError();
  if (!connection.active) {
    return {
      connectionId,
      email: connection.email,
      rulesProcessed: 0,
      emailsFound: 0,
      emailsStored: 0,
      emailsExtracted: 0,
      extractionErrors: 0,
      errors: ["Connection is disabled"],
    };
  }

  const credentials = JSON.parse(decrypt(connection.encryptedCreds)) as ImapCredentials;
  const since = connection.lastSyncAt ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // default: 30 days back

  const result: SyncResult = {
    connectionId,
    email: connection.email,
    rulesProcessed: 0,
    emailsFound: 0,
    emailsStored: 0,
    emailsExtracted: 0,
    extractionErrors: 0,
    errors: [],
  };

  for (const rule of connection.scanRules) {
    result.rulesProcessed++;

    try {
      const emails = await fetchEmailsBySubject(
        connection.email,
        credentials,
        rule.subjectFilter,
        since
      );

      result.emailsFound += emails.length;

      for (const email of emails) {
        // Dedup by matching from + subject + emailDate within this rule
        const existing = await prisma.emailLog.findFirst({
          where: {
            userId,
            scanRuleId: rule.id,
            fromAddress: email.from,
            subject: email.subject,
            emailDate: email.date,
          },
        });

        if (existing) continue;

        const emailLog = await prisma.emailLog.create({
          data: {
            userId,
            scanRuleId: rule.id,
            fromAddress: email.from,
            subject: email.subject,
            emailDate: email.date,
          },
        });

        result.emailsStored++;

        // Run AI extraction inline while we have the email body in memory
        if (email.bodyText) {
          try {
            const extraction = await processEmailLog(emailLog.id, email.bodyText);
            if (extraction.success) {
              result.emailsExtracted++;
            } else {
              result.extractionErrors++;
            }
          } catch {
            result.extractionErrors++;
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      result.errors.push(`Rule "${rule.subjectFilter}": ${message}`);
    }
  }

  // Update lastSyncAt
  await prisma.emailConnection.update({
    where: { id: connectionId },
    data: { lastSyncAt: new Date() },
  });

  return result;
}

export async function syncAllForUser(userId: string): Promise<SyncResult[]> {
  const connections = await prisma.emailConnection.findMany({
    where: { userId, active: true },
  });

  const results: SyncResult[] = [];

  for (const conn of connections) {
    const result = await syncConnection(userId, conn.id);
    results.push(result);
  }

  return results;
}

export async function syncAllConnections(): Promise<SyncResult[]> {
  const connections = await prisma.emailConnection.findMany({
    where: { active: true },
    select: { id: true, userId: true },
  });

  const results: SyncResult[] = [];

  for (const conn of connections) {
    try {
      const result = await syncConnection(conn.userId, conn.id);
      results.push(result);
    } catch {
      // Individual connection failures should not stop the batch
    }
  }

  return results;
}

export async function getUnprocessedLogs(userId: string) {
  const logs = await prisma.emailLog.findMany({
    where: {
      userId,
      processedAt: null,
      errorMessage: null,
    },
    include: {
      scanRule: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return logs.map((log) => ({
    id: log.id,
    userId: log.userId,
    scanRuleId: log.scanRuleId,
    fromAddress: log.fromAddress,
    subject: log.subject,
    emailDate: log.emailDate?.toISOString() ?? null,
    processedAt: log.processedAt?.toISOString() ?? null,
    errorMessage: log.errorMessage,
    createdAt: log.createdAt.toISOString(),
    scanRule: log.scanRule ? {
      id: log.scanRule.id,
      subjectFilter: log.scanRule.subjectFilter,
    } : null,
  }));
}
