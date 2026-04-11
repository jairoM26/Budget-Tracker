import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock Anthropic SDK before importing extraction service
const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

import {
  extractTransactionFromEmail,
  processEmailLog,
  processUnprocessedEmails,
} from "../../src/services/email-extraction";
import prisma from "../../src/prisma";

// Set API key for tests
process.env.ANTHROPIC_API_KEY = "test-key-for-unit-tests";

function toolUseResponse(input: Record<string, unknown>) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-6",
    stop_reason: "tool_use",
    content: [
      {
        type: "tool_use",
        id: "toolu_test",
        name: "extract_transaction",
        input,
      },
    ],
    usage: { input_tokens: 100, output_tokens: 50 },
  };
}

async function createUserAndEmailLog(overrides?: Record<string, unknown>) {
  const user = await prisma.user.create({
    data: {
      email: `extract-test-${Date.now()}@example.com`,
      passwordHash: "hashed",
      name: "Extraction Test",
    },
  });

  const emailLog = await prisma.emailLog.create({
    data: {
      userId: user.id,
      fromAddress: "bank@notifications.com",
      subject: "Transaction notification",
      emailDate: new Date("2026-03-25T10:00:00Z"),
      ...overrides,
    },
  });

  return { user, emailLog };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("extractTransactionFromEmail", () => {
  it("extracts transaction data from email body via Claude tool use", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 45.0,
        merchant: "Starbucks",
        description: "Coffee purchase at Starbucks",
        date: "2026-03-25",
        type: "EXPENSE",
        confidence: 0.95,
      })
    );

    const result = await extractTransactionFromEmail(
      "Comercio: Starbucks\nMonto: $45.00",
      "Notificación de transacción",
      "bank@notifications.com",
      new Date("2026-03-25T10:00:00Z")
    );

    expect(result.amount).toBe(45.0);
    expect(result.merchant).toBe("Starbucks");
    expect(result.description).toBe("Coffee purchase at Starbucks");
    expect(result.date).toBe("2026-03-25");
    expect(result.type).toBe("EXPENSE");
    expect(result.confidence).toBe(0.95);

    // Verify Claude was called with the right tool
    expect(mockCreate).toHaveBeenCalledOnce();
    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.tools[0].name).toBe("extract_transaction");
    expect(callArgs.tool_choice).toEqual({ type: "tool", name: "extract_transaction" });
  });

  it("handles income transactions", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 5000.0,
        merchant: "ACME Corp",
        description: "Salary deposit",
        date: "2026-03-01",
        type: "INCOME",
        confidence: 0.92,
      })
    );

    const result = await extractTransactionFromEmail(
      "Depósito de nómina: $5,000.00",
      "Depósito recibido",
      "bank@notifications.com",
      new Date("2026-03-01T08:00:00Z")
    );

    expect(result.type).toBe("INCOME");
    expect(result.amount).toBe(5000.0);
  });

  it("clamps confidence to 0-1 range", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 100,
        merchant: "Store",
        description: "Purchase",
        date: "2026-03-25",
        type: "EXPENSE",
        confidence: 1.5, // above 1.0
      })
    );

    const result = await extractTransactionFromEmail(
      "Purchase $100",
      "Notification",
      "bank@test.com",
      null
    );

    expect(result.confidence).toBe(1.0);
  });

  it("clamps negative confidence to 0", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 100,
        merchant: "Unknown",
        description: "Unknown transaction",
        date: "2026-03-25",
        type: "EXPENSE",
        confidence: -0.5,
      })
    );

    const result = await extractTransactionFromEmail(
      "Unrecognizable content",
      null,
      "unknown@test.com",
      null
    );

    expect(result.confidence).toBe(0);
  });

  it("throws when Claude does not return a tool_use block", async () => {
    mockCreate.mockResolvedValueOnce({
      id: "msg_test",
      type: "message",
      role: "assistant",
      content: [{ type: "text", text: "I cannot extract transaction data" }],
      usage: { input_tokens: 100, output_tokens: 50 },
    });

    await expect(
      extractTransactionFromEmail("Random email text", null, "test@test.com", null)
    ).rejects.toThrow("AI did not return a tool_use response");
  });

  it("throws when API key is missing", async () => {
    const original = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;

    await expect(
      extractTransactionFromEmail("test", null, "test@test.com", null)
    ).rejects.toThrow("ANTHROPIC_API_KEY");

    process.env.ANTHROPIC_API_KEY = original;
  });

  it("includes email metadata in the prompt", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 50,
        merchant: "Store",
        description: "Purchase",
        date: "2026-03-25",
        type: "EXPENSE",
        confidence: 0.8,
      })
    );

    await extractTransactionFromEmail(
      "Purchase of $50",
      "Transaction Alert",
      "alerts@bank.com",
      new Date("2026-03-25T12:00:00Z")
    );

    const callArgs = mockCreate.mock.calls[0][0];
    const userContent = callArgs.messages[0].content;
    expect(userContent).toContain("From: alerts@bank.com");
    expect(userContent).toContain("Subject: Transaction Alert");
    expect(userContent).toContain("Purchase of $50");
  });
});

describe("processEmailLog", () => {
  it("creates a PendingTransaction from an EmailLog", async () => {
    const { user, emailLog } = await createUserAndEmailLog();

    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        amount: 45.0,
        merchant: "Starbucks",
        description: "Coffee purchase at Starbucks",
        date: "2026-03-25",
        type: "EXPENSE",
        confidence: 0.95,
      })
    );

    const result = await processEmailLog(emailLog.id, "Comercio: Starbucks\nMonto: $45.00");

    expect(result.success).toBe(true);
    expect(result.pendingTransactionId).not.toBeNull();

    // Verify PendingTransaction was created
    const pending = await prisma.pendingTransaction.findUnique({
      where: { id: result.pendingTransactionId! },
    });
    expect(pending).not.toBeNull();
    expect(pending!.userId).toBe(user.id);
    expect(pending!.emailLogId).toBe(emailLog.id);
    expect(Number(pending!.amount)).toBe(45);
    expect(pending!.type).toBe("EXPENSE");
    expect(pending!.merchant).toBe("Starbucks");
    expect(pending!.description).toBe("Coffee purchase at Starbucks");
    expect(pending!.confidence.toString()).toBe("0.95");
    expect(pending!.status).toBe("PENDING");
    expect(pending!.aiRawResponse).not.toBeNull();

    // Verify EmailLog was marked as processed
    const updatedLog = await prisma.emailLog.findUnique({ where: { id: emailLog.id } });
    expect(updatedLog!.processedAt).not.toBeNull();
  });

  it("returns error for non-existent EmailLog", async () => {
    const result = await processEmailLog("00000000-0000-0000-0000-000000000000", "body");
    expect(result.success).toBe(false);
    expect(result.error).toContain("not found");
  });

  it("returns error for already-processed EmailLog", async () => {
    const { emailLog } = await createUserAndEmailLog();

    // Mark as already processed
    await prisma.emailLog.update({
      where: { id: emailLog.id },
      data: { processedAt: new Date() },
    });

    const result = await processEmailLog(emailLog.id, "body");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Already processed");
  });

  it("stores error on EmailLog when extraction fails", async () => {
    const { emailLog } = await createUserAndEmailLog();

    mockCreate.mockRejectedValueOnce(new Error("API rate limit exceeded"));

    const result = await processEmailLog(emailLog.id, "Some email body");

    expect(result.success).toBe(false);
    expect(result.error).toContain("API rate limit exceeded");

    // Verify error was stored on EmailLog
    const updatedLog = await prisma.emailLog.findUnique({ where: { id: emailLog.id } });
    expect(updatedLog!.errorMessage).toContain("API rate limit exceeded");
    expect(updatedLog!.processedAt).toBeNull(); // not marked as processed
  });
});

describe("processUnprocessedEmails", () => {
  it("processes multiple unprocessed emails", async () => {
    const { user } = await createUserAndEmailLog();

    // Create a second log
    const log2 = await prisma.emailLog.create({
      data: {
        userId: user.id,
        fromAddress: "bank@test.com",
        subject: "Another transaction",
        emailDate: new Date("2026-03-26T10:00:00Z"),
      },
    });

    const logs = await prisma.emailLog.findMany({ where: { userId: user.id } });

    mockCreate
      .mockResolvedValueOnce(
        toolUseResponse({
          amount: 45,
          merchant: "Store A",
          description: "Purchase A",
          date: "2026-03-25",
          type: "EXPENSE",
          confidence: 0.9,
        })
      )
      .mockResolvedValueOnce(
        toolUseResponse({
          amount: 100,
          merchant: "Store B",
          description: "Purchase B",
          date: "2026-03-26",
          type: "EXPENSE",
          confidence: 0.85,
        })
      );

    const emailBodies = new Map<string, string>();
    for (const log of logs) {
      emailBodies.set(log.id, `Body for ${log.id}`);
    }

    const result = await processUnprocessedEmails(user.id, emailBodies);

    expect(result.processed).toBe(2);
    expect(result.succeeded).toBe(2);
    expect(result.failed).toBe(0);
  });

  it("reports failure when email body is not available", async () => {
    const { user, emailLog } = await createUserAndEmailLog();

    const emptyBodies = new Map<string, string>();

    const result = await processUnprocessedEmails(user.id, emptyBodies);

    expect(result.processed).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.details[0].error).toContain("No email body available");
  });

  it("skips already-processed logs", async () => {
    const { user, emailLog } = await createUserAndEmailLog();

    // Mark log as processed
    await prisma.emailLog.update({
      where: { id: emailLog.id },
      data: { processedAt: new Date() },
    });

    const emailBodies = new Map<string, string>();
    emailBodies.set(emailLog.id, "body");

    const result = await processUnprocessedEmails(user.id, emailBodies);

    // Should not find any unprocessed logs
    expect(result.processed).toBe(0);
  });
});
