import { Prisma } from "@prisma/client";
import prisma from "../prisma";
import { ForbiddenError, NotFoundError, AppError } from "../utils/errors";
import type {
  ListPendingTransactionsInput,
  UpdatePendingTransactionInput,
} from "../validators/pending-transactions";

function serialize(pt: {
  id: string;
  userId: string;
  emailLogId: string | null;
  amount: Prisma.Decimal | null;
  type: string | null;
  description: string | null;
  merchant: string | null;
  date: Date | null;
  categoryId: string | null;
  status: string;
  confidence: Prisma.Decimal;
  aiRawResponse: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  category?: { id: string; name: string; color: string; icon: string } | null;
}) {
  return {
    id: pt.id,
    userId: pt.userId,
    emailLogId: pt.emailLogId,
    amount: pt.amount?.toFixed(2) ?? null,
    type: pt.type,
    description: pt.description,
    merchant: pt.merchant,
    date: pt.date?.toISOString() ?? null,
    categoryId: pt.categoryId,
    status: pt.status,
    confidence: pt.confidence.toFixed(2),
    aiRawResponse: pt.aiRawResponse,
    reviewedAt: pt.reviewedAt?.toISOString() ?? null,
    createdAt: pt.createdAt.toISOString(),
    ...(pt.category && { category: pt.category }),
  };
}

export async function list(userId: string, input: ListPendingTransactionsInput) {
  const { page, limit, status } = input;

  const where: Prisma.PendingTransactionWhereInput = { userId };
  if (status) where.status = status;

  const [items, total] = await Promise.all([
    prisma.pendingTransaction.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
    }),
    prisma.pendingTransaction.count({ where }),
  ]);

  return {
    data: items.map(serialize),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getById(userId: string, id: string) {
  const pt = await prisma.pendingTransaction.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true, color: true, icon: true } },
    },
  });

  if (!pt) throw new NotFoundError("Pending transaction not found");
  if (pt.userId !== userId) throw new ForbiddenError();

  return serialize(pt);
}

export async function update(userId: string, id: string, input: UpdatePendingTransactionInput) {
  const existing = await prisma.pendingTransaction.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError("Pending transaction not found");
  if (existing.userId !== userId) throw new ForbiddenError();
  if (existing.status !== "PENDING") {
    throw new AppError(400, "BAD_REQUEST", "Cannot edit a transaction that has already been reviewed");
  }

  // Verify category ownership if provided
  if (input.categoryId) {
    const cat = await prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!cat) throw new NotFoundError("Category not found");
    if (cat.userId !== userId) throw new ForbiddenError("Category does not belong to you");
  }

  const data: Prisma.PendingTransactionUpdateInput = {};
  if (input.amount !== undefined) data.amount = input.amount;
  if (input.type !== undefined) data.type = input.type;
  if (input.description !== undefined) data.description = input.description;
  if (input.merchant !== undefined) data.merchant = input.merchant;
  if (input.date !== undefined) data.date = new Date(input.date);
  if (input.categoryId !== undefined) data.category = { connect: { id: input.categoryId } };

  const updated = await prisma.pendingTransaction.update({
    where: { id },
    data,
    include: {
      category: { select: { id: true, name: true, color: true, icon: true } },
    },
  });

  return serialize(updated);
}

export async function approve(userId: string, id: string) {
  const pt = await prisma.pendingTransaction.findUnique({ where: { id } });
  if (!pt) throw new NotFoundError("Pending transaction not found");
  if (pt.userId !== userId) throw new ForbiddenError();
  if (pt.status !== "PENDING") {
    throw new AppError(400, "BAD_REQUEST", "Transaction has already been reviewed");
  }

  // Validate required fields for creating a real transaction
  const missing: string[] = [];
  if (!pt.amount) missing.push("amount");
  if (!pt.type) missing.push("type");
  if (!pt.description) missing.push("description");
  if (!pt.date) missing.push("date");
  if (!pt.categoryId) missing.push("categoryId");

  if (missing.length > 0) {
    const fields: Record<string, string> = {};
    for (const field of missing) {
      fields[field] = `${field} is required before approving`;
    }
    throw new AppError(400, "VALIDATION_ERROR", "Missing required fields for approval", fields);
  }

  // Verify category still belongs to user
  const cat = await prisma.category.findUnique({ where: { id: pt.categoryId! } });
  if (!cat || cat.userId !== userId) {
    throw new AppError(400, "VALIDATION_ERROR", "Category not found or does not belong to you");
  }

  // Create real transaction and update pending status in a transaction
  const [transaction, updated] = await prisma.$transaction([
    prisma.transaction.create({
      data: {
        userId,
        categoryId: pt.categoryId!,
        amount: pt.amount!,
        type: pt.type!,
        description: pt.description!,
        date: pt.date!,
      },
    }),
    prisma.pendingTransaction.update({
      where: { id },
      data: { status: "APPROVED", reviewedAt: new Date() },
      include: {
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
    }),
  ]);

  return {
    pendingTransaction: serialize(updated),
    transactionId: transaction.id,
  };
}

export async function reject(userId: string, id: string) {
  const pt = await prisma.pendingTransaction.findUnique({ where: { id } });
  if (!pt) throw new NotFoundError("Pending transaction not found");
  if (pt.userId !== userId) throw new ForbiddenError();
  if (pt.status !== "PENDING") {
    throw new AppError(400, "BAD_REQUEST", "Transaction has already been reviewed");
  }

  const updated = await prisma.pendingTransaction.update({
    where: { id },
    data: { status: "REJECTED", reviewedAt: new Date() },
    include: {
      category: { select: { id: true, name: true, color: true, icon: true } },
    },
  });

  return serialize(updated);
}

export async function batchApprove(userId: string, ids: string[]) {
  const results: { id: string; success: boolean; transactionId?: string; error?: string }[] = [];

  for (const id of ids) {
    try {
      const result = await approve(userId, id);
      results.push({ id, success: true, transactionId: result.transactionId });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      results.push({ id, success: false, error: message });
    }
  }

  return results;
}

export async function batchReject(userId: string, ids: string[]) {
  const results: { id: string; success: boolean; error?: string }[] = [];

  for (const id of ids) {
    try {
      await reject(userId, id);
      results.push({ id, success: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      results.push({ id, success: false, error: message });
    }
  }

  return results;
}
