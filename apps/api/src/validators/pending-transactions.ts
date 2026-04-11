import { z } from "zod";

export const listPendingTransactionsSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
});

export const updatePendingTransactionSchema = z.object({
  amount: z
    .string()
    .regex(/^\d{1,10}\.\d{2}$/, "Must be a valid amount with exactly 2 decimal places (e.g., '1250.00')")
    .optional(),
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
  description: z.string().min(1, "Description is required").max(500).optional(),
  merchant: z.string().max(200).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD").optional(),
  categoryId: z.string().uuid("Must be a valid UUID").optional(),
});

export const batchActionSchema = z.object({
  ids: z.array(z.string().uuid("Each ID must be a valid UUID")).min(1, "At least one ID is required").max(50, "Maximum 50 items per batch"),
});

export const suggestCategorySchema = z.object({
  merchant: z.string().max(200).default(""),
  description: z.string().max(500).default(""),
});

export type ListPendingTransactionsInput = z.infer<typeof listPendingTransactionsSchema>;
export type UpdatePendingTransactionInput = z.infer<typeof updatePendingTransactionSchema>;
export type BatchActionInput = z.infer<typeof batchActionSchema>;
export type SuggestCategoryInput = z.infer<typeof suggestCategorySchema>;
