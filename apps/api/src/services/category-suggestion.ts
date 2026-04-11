import Anthropic from "@anthropic-ai/sdk";
import prisma from "../prisma";

const SUGGESTION_MODEL = "claude-sonnet-4-6";

interface CategorySuggestionResult {
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  source: "history" | "ai";
}

/**
 * Suggest a category for a pending transaction.
 * Phase 1: Match by merchant name against user's transaction history.
 * Phase 2: If no history match, ask Claude to pick from user's categories.
 */
export async function suggestCategory(
  userId: string,
  merchant: string,
  description: string
): Promise<CategorySuggestionResult> {
  // Phase 1: History-based matching
  const historyMatch = await matchFromHistory(userId, merchant);
  if (historyMatch) return historyMatch;

  // Phase 2: AI-based suggestion
  return suggestWithAI(userId, merchant, description);
}

async function matchFromHistory(
  userId: string,
  merchant: string
): Promise<CategorySuggestionResult | null> {
  if (!merchant.trim()) return null;

  // Find pending transactions with same merchant that were approved (have a categoryId)
  const pastPending = await prisma.pendingTransaction.findMany({
    where: {
      userId,
      merchant: { equals: merchant, mode: "insensitive" },
      status: "APPROVED",
      categoryId: { not: null },
    },
    select: { categoryId: true },
  });

  // Also check real transactions by description containing the merchant
  const pastTransactions = await prisma.transaction.findMany({
    where: {
      userId,
      description: { contains: merchant, mode: "insensitive" },
    },
    select: { categoryId: true },
    take: 50,
    orderBy: { date: "desc" },
  });

  // Combine and count category frequency
  const categoryCounts = new Map<string, number>();
  for (const tx of [...pastPending, ...pastTransactions]) {
    if (tx.categoryId) {
      categoryCounts.set(tx.categoryId, (categoryCounts.get(tx.categoryId) ?? 0) + 1);
    }
  }

  if (categoryCounts.size === 0) return null;

  // Pick the most frequent category
  let bestCategoryId = "";
  let bestCount = 0;
  for (const [catId, count] of categoryCounts) {
    if (count > bestCount) {
      bestCategoryId = catId;
      bestCount = count;
    }
  }

  const category = await prisma.category.findUnique({
    where: { id: bestCategoryId },
    select: { id: true, name: true },
  });

  if (!category) return null;

  const totalMatches = [...categoryCounts.values()].reduce((a, b) => a + b, 0);
  const confidence = Math.min(0.95, bestCount / totalMatches * 0.9 + 0.1);

  return {
    categoryId: category.id,
    categoryName: category.name,
    confidence: Math.round(confidence * 100) / 100,
    source: "history",
  };
}

const suggestCategoryTool: Anthropic.Tool = {
  name: "suggest_category",
  description:
    "Suggest the best matching category for a transaction based on the merchant name and description.",
  input_schema: {
    type: "object" as const,
    properties: {
      categoryId: {
        type: "string",
        description: "The ID of the best matching category from the provided list",
      },
      categoryName: {
        type: "string",
        description: "The name of the selected category",
      },
      confidence: {
        type: "number",
        description:
          "Confidence in the suggestion from 0.0 to 1.0. " +
          "Use 0.8+ when the match is obvious (e.g., 'Starbucks' → 'Food'). " +
          "Use 0.5-0.7 when reasonable but uncertain. " +
          "Use below 0.5 when it's a guess.",
      },
    },
    required: ["categoryId", "categoryName", "confidence"],
  },
};

async function suggestWithAI(
  userId: string,
  merchant: string,
  description: string
): Promise<CategorySuggestionResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { categoryId: null, categoryName: null, confidence: 0, source: "ai" };
  }

  const categories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, type: true },
  });

  if (categories.length === 0) {
    return { categoryId: null, categoryName: null, confidence: 0, source: "ai" };
  }

  const categoryList = categories
    .map((c) => `- ${c.id}: ${c.name} (${c.type ?? "ANY"})`)
    .join("\n");

  const client = new Anthropic({ apiKey });

  const response = await client.messages.create({
    model: SUGGESTION_MODEL,
    max_tokens: 256,
    system:
      "You are a category matching assistant. Given a merchant name, transaction description, " +
      "and a list of user categories, suggest the best matching category. " +
      "Always use the suggest_category tool to return your answer.",
    tools: [suggestCategoryTool],
    tool_choice: { type: "tool", name: "suggest_category" },
    messages: [
      {
        role: "user",
        content:
          `Merchant: ${merchant}\nDescription: ${description}\n\n` +
          `Available categories:\n${categoryList}`,
      },
    ],
  });

  const toolUseBlock = response.content.find(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
  );

  if (!toolUseBlock) {
    return { categoryId: null, categoryName: null, confidence: 0, source: "ai" };
  }

  const input = toolUseBlock.input as Record<string, unknown>;

  // Verify the suggested category belongs to this user
  const suggestedId = String(input.categoryId);
  const matchedCategory = categories.find((c) => c.id === suggestedId);

  if (!matchedCategory) {
    return { categoryId: null, categoryName: null, confidence: 0, source: "ai" };
  }

  return {
    categoryId: matchedCategory.id,
    categoryName: matchedCategory.name,
    confidence: Math.min(1, Math.max(0, Number(input.confidence))),
    source: "ai",
  };
}
