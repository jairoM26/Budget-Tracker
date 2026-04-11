import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock Anthropic SDK
const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

// Mock Prisma
vi.mock("../../src/prisma", () => ({
  default: {
    pendingTransaction: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    category: { findMany: vi.fn(), findUnique: vi.fn() },
  },
}));

import prisma from "../../src/prisma";
import { suggestCategory } from "../../src/services/category-suggestion";

const mockPendingFindMany = vi.mocked(prisma.pendingTransaction.findMany);
const mockTxFindMany = vi.mocked(prisma.transaction.findMany);
const mockCategoryFindMany = vi.mocked(prisma.category.findMany);
const mockCategoryFindUnique = vi.mocked(prisma.category.findUnique);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ANTHROPIC_API_KEY = "test-key";
});

describe("suggestCategory", () => {
  describe("history-based matching", () => {
    it("returns the most frequent category from past transactions", async () => {
      mockPendingFindMany.mockResolvedValueOnce([
        { categoryId: "cat-food" },
        { categoryId: "cat-food" },
        { categoryId: "cat-transport" },
      ] as never);
      mockTxFindMany.mockResolvedValueOnce([
        { categoryId: "cat-food" },
      ] as never);
      mockCategoryFindUnique.mockResolvedValueOnce({
        id: "cat-food",
        name: "Food",
      } as never);

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBe("cat-food");
      expect(result.categoryName).toBe("Food");
      expect(result.source).toBe("history");
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
      // AI should not be called
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("returns null and falls back to AI when no history match", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      // AI fallback
      mockCategoryFindMany.mockResolvedValueOnce([
        { id: "cat-food", name: "Food", type: "EXPENSE" },
      ] as never);
      mockCreate.mockResolvedValueOnce({
        content: [
          {
            type: "tool_use",
            name: "suggest_category",
            input: { categoryId: "cat-food", categoryName: "Food", confidence: 0.8 },
          },
        ],
      });

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBe("cat-food");
      expect(result.source).toBe("ai");
      expect(mockCreate).toHaveBeenCalledOnce();
    });

    it("skips history match for empty merchant", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      mockCategoryFindMany.mockResolvedValueOnce([
        { id: "cat-1", name: "General", type: null },
      ] as never);
      mockCreate.mockResolvedValueOnce({
        content: [
          {
            type: "tool_use",
            name: "suggest_category",
            input: { categoryId: "cat-1", categoryName: "General", confidence: 0.5 },
          },
        ],
      });

      const result = await suggestCategory("user-1", "", "Some purchase");

      expect(result.source).toBe("ai");
    });
  });

  describe("AI-based suggestion", () => {
    it("returns null when no API key is set", async () => {
      delete process.env.ANTHROPIC_API_KEY;
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBeNull();
      expect(result.confidence).toBe(0);
      expect(result.source).toBe("ai");
    });

    it("returns null when user has no categories", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      mockCategoryFindMany.mockResolvedValueOnce([]);

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBeNull();
      expect(result.confidence).toBe(0);
    });

    it("returns null when AI does not return tool_use", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      mockCategoryFindMany.mockResolvedValueOnce([
        { id: "cat-1", name: "Food", type: "EXPENSE" },
      ] as never);
      mockCreate.mockResolvedValueOnce({ content: [{ type: "text", text: "no tool" }] });

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBeNull();
    });

    it("returns null when AI suggests a category not belonging to user", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      mockCategoryFindMany.mockResolvedValueOnce([
        { id: "cat-1", name: "Food", type: "EXPENSE" },
      ] as never);
      mockCreate.mockResolvedValueOnce({
        content: [
          {
            type: "tool_use",
            name: "suggest_category",
            input: { categoryId: "unknown-cat", categoryName: "Hacked", confidence: 0.9 },
          },
        ],
      });

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.categoryId).toBeNull();
      expect(result.confidence).toBe(0);
    });

    it("clamps confidence between 0 and 1", async () => {
      mockPendingFindMany.mockResolvedValueOnce([]);
      mockTxFindMany.mockResolvedValueOnce([]);
      mockCategoryFindMany.mockResolvedValueOnce([
        { id: "cat-1", name: "Food", type: "EXPENSE" },
      ] as never);
      mockCreate.mockResolvedValueOnce({
        content: [
          {
            type: "tool_use",
            name: "suggest_category",
            input: { categoryId: "cat-1", categoryName: "Food", confidence: 1.5 },
          },
        ],
      });

      const result = await suggestCategory("user-1", "Starbucks", "Coffee");

      expect(result.confidence).toBe(1);
    });
  });
});
