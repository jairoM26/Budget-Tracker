import Anthropic from "@anthropic-ai/sdk";
import prisma from "../prisma";
import type { TransactionType } from "@prisma/client";

const EXTRACTION_MODEL = "claude-sonnet-4-6";

interface ExtractionResult {
  amount: number;
  merchant: string;
  description: string;
  date: string;
  type: "INCOME" | "EXPENSE";
  confidence: number;
}

interface ProcessedEmail {
  emailLogId: string;
  pendingTransactionId: string | null;
  success: boolean;
  error?: string;
}

interface ProcessEmailsResult {
  processed: number;
  succeeded: number;
  failed: number;
  details: ProcessedEmail[];
}

function buildAnthropicClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY environment variable is not set");
  }
  return new Anthropic({ apiKey });
}

const extractTransactionTool: Anthropic.Tool = {
  name: "extract_transaction",
  description:
    "Extract transaction data from a bank notification email. " +
    "Call this tool with the structured transaction information found in the email body.",
  input_schema: {
    type: "object" as const,
    properties: {
      amount: {
        type: "number",
        description: "The transaction amount as a positive number (e.g., 45.00)",
      },
      merchant: {
        type: "string",
        description: "The merchant or vendor name (e.g., 'Starbucks', 'Amazon')",
      },
      description: {
        type: "string",
        description:
          "A short human-readable description of the transaction (e.g., 'Coffee purchase at Starbucks')",
      },
      date: {
        type: "string",
        description:
          "The transaction date in ISO 8601 format (YYYY-MM-DD). Use the date from the email if available.",
      },
      type: {
        type: "string",
        enum: ["INCOME", "EXPENSE"],
        description:
          "Whether this is income or an expense. Most bank notifications are expenses.",
      },
      confidence: {
        type: "number",
        description:
          "Your confidence in the extraction accuracy, from 0.0 to 1.0. " +
          "Use 0.9+ when all fields are clearly stated. " +
          "Use 0.5-0.8 when some fields required interpretation. " +
          "Use below 0.5 when significant guessing was needed.",
      },
    },
    required: ["amount", "merchant", "description", "date", "type", "confidence"],
  },
};

const SYSTEM_PROMPT =
  "You are a financial data extraction assistant. Your job is to extract " +
  "structured transaction data from bank notification emails. " +
  "Always use the extract_transaction tool to return results. " +
  "Extract the amount, merchant name, a brief description, date, and whether " +
  "it is income or an expense. If the email is not a transaction notification " +
  "or you cannot extract meaningful data, still call the tool with your best " +
  "guess and set confidence below 0.3.";

export async function extractTransactionFromEmail(
  emailBody: string,
  subject: string | null,
  fromAddress: string,
  emailDate: Date | null
): Promise<ExtractionResult> {
  const client = buildAnthropicClient();

  const userContent =
    `From: ${fromAddress}\n` +
    `Subject: ${subject ?? "(no subject)"}\n` +
    (emailDate ? `Date: ${emailDate.toISOString()}\n` : "") +
    `\n---\n\n${emailBody}`;

  const response = await client.messages.create({
    model: EXTRACTION_MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    tools: [extractTransactionTool],
    tool_choice: { type: "tool", name: "extract_transaction" },
    messages: [{ role: "user", content: userContent }],
  });

  const toolUseBlock = response.content.find(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
  );

  if (!toolUseBlock) {
    throw new Error("AI did not return a tool_use response");
  }

  const input = toolUseBlock.input as Record<string, unknown>;

  return {
    amount: Number(input.amount),
    merchant: String(input.merchant),
    description: String(input.description),
    date: String(input.date),
    type: input.type === "INCOME" ? "INCOME" : "EXPENSE",
    confidence: Math.min(1, Math.max(0, Number(input.confidence))),
  };
}

export async function processEmailLog(
  emailLogId: string,
  emailBody: string
): Promise<ProcessedEmail> {
  const emailLog = await prisma.emailLog.findUnique({
    where: { id: emailLogId },
  });

  if (!emailLog) {
    return { emailLogId, pendingTransactionId: null, success: false, error: "EmailLog not found" };
  }

  if (emailLog.processedAt) {
    return { emailLogId, pendingTransactionId: null, success: false, error: "Already processed" };
  }

  try {
    const extraction = await extractTransactionFromEmail(
      emailBody,
      emailLog.subject,
      emailLog.fromAddress,
      emailLog.emailDate
    );

    const rawResponse = JSON.stringify(extraction);

    const parsedDate = parseExtractionDate(extraction.date, emailLog.emailDate);

    const pendingTx = await prisma.pendingTransaction.create({
      data: {
        userId: emailLog.userId,
        emailLogId: emailLog.id,
        amount: extraction.amount.toFixed(2),
        type: extraction.type as TransactionType,
        description: extraction.description,
        merchant: extraction.merchant,
        date: parsedDate,
        confidence: extraction.confidence.toFixed(2),
        aiRawResponse: rawResponse,
        status: "PENDING",
      },
    });

    await prisma.emailLog.update({
      where: { id: emailLogId },
      data: { processedAt: new Date() },
    });

    return {
      emailLogId,
      pendingTransactionId: pendingTx.id,
      success: true,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown extraction error";

    await prisma.emailLog.update({
      where: { id: emailLogId },
      data: { errorMessage },
    });

    return {
      emailLogId,
      pendingTransactionId: null,
      success: false,
      error: errorMessage,
    };
  }
}

export async function processUnprocessedEmails(
  userId: string,
  emailBodies: Map<string, string>
): Promise<ProcessEmailsResult> {
  const unprocessedLogs = await prisma.emailLog.findMany({
    where: {
      userId,
      processedAt: null,
      errorMessage: null,
    },
    orderBy: { createdAt: "asc" },
  });

  const result: ProcessEmailsResult = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    details: [],
  };

  for (const log of unprocessedLogs) {
    const body = emailBodies.get(log.id);
    if (!body) {
      result.details.push({
        emailLogId: log.id,
        pendingTransactionId: null,
        success: false,
        error: "No email body available for extraction",
      });
      result.failed++;
      result.processed++;
      continue;
    }

    const detail = await processEmailLog(log.id, body);
    result.details.push(detail);
    result.processed++;
    if (detail.success) {
      result.succeeded++;
    } else {
      result.failed++;
    }
  }

  return result;
}

function parseExtractionDate(dateStr: string, fallback: Date | null): Date {
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  return fallback ?? new Date();
}
