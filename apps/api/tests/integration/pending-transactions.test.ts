import { describe, it, expect, beforeEach } from "vitest";
import prisma from "../../src/prisma";
import { request, createTestUser, createTestCategory, authHeader } from "../helpers";

async function createPendingTransaction(
  userId: string,
  overrides: Record<string, unknown> = {}
) {
  return prisma.pendingTransaction.create({
    data: {
      userId,
      amount: "45.00",
      type: "EXPENSE",
      description: "Coffee at Starbucks",
      merchant: "Starbucks",
      date: new Date("2026-03-15"),
      confidence: "0.90",
      status: "PENDING",
      ...overrides,
    },
  });
}

describe("Pending Transactions API", () => {
  let userA: { user: { id: string }; token: string };
  let userB: { user: { id: string }; token: string };
  let categoryA: { id: string; name: string };

  beforeEach(async () => {
    userA = await createTestUser({ email: `a-${Date.now()}@test.com` });
    userB = await createTestUser({ email: `b-${Date.now()}@test.com` });
    categoryA = await createTestCategory(userA.token);
  });

  describe("GET /pending-transactions", () => {
    it("returns 200 with user's pending transactions", async () => {
      await createPendingTransaction(userA.user.id);
      await createPendingTransaction(userA.user.id, { description: "Lunch" });

      const res = await request
        .get("/pending-transactions")
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.total).toBe(2);
    });

    it("filters by status", async () => {
      await createPendingTransaction(userA.user.id);
      await createPendingTransaction(userA.user.id, { status: "APPROVED" });

      const res = await request
        .get("/pending-transactions?status=PENDING")
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].status).toBe("PENDING");
    });

    it("returns 401 without token", async () => {
      await request.get("/pending-transactions").expect(401);
    });

    it("does not return another user's pending transactions", async () => {
      await createPendingTransaction(userA.user.id);

      const res = await request
        .get("/pending-transactions")
        .set(authHeader(userB.token))
        .expect(200);

      expect(res.body.data).toHaveLength(0);
    });

    it("paginates results", async () => {
      for (let i = 0; i < 5; i++) {
        await createPendingTransaction(userA.user.id, { description: `Item ${i}` });
      }

      const res = await request
        .get("/pending-transactions?page=1&limit=2")
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.total).toBe(5);
      expect(res.body.meta.totalPages).toBe(3);
    });
  });

  describe("GET /pending-transactions/:id", () => {
    it("returns 200 with a single pending transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      const res = await request
        .get(`/pending-transactions/${pt.id}`)
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(pt.id);
      expect(res.body.data.amount).toBe("45.00");
      expect(res.body.data.merchant).toBe("Starbucks");
    });

    it("returns 404 for non-existent id", async () => {
      await request
        .get("/pending-transactions/00000000-0000-0000-0000-000000000000")
        .set(authHeader(userA.token))
        .expect(404);
    });

    it("returns 403 when accessing another user's pending transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      await request
        .get(`/pending-transactions/${pt.id}`)
        .set(authHeader(userB.token))
        .expect(403);
    });
  });

  describe("PATCH /pending-transactions/:id", () => {
    it("updates editable fields", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      const res = await request
        .patch(`/pending-transactions/${pt.id}`)
        .set(authHeader(userA.token))
        .send({
          amount: "55.00",
          description: "Updated coffee",
          categoryId: categoryA.id,
        })
        .expect(200);

      expect(res.body.data.amount).toBe("55.00");
      expect(res.body.data.description).toBe("Updated coffee");
      expect(res.body.data.categoryId).toBe(categoryA.id);
    });

    it("returns 400 when editing an already-reviewed transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id, { status: "APPROVED" });

      await request
        .patch(`/pending-transactions/${pt.id}`)
        .set(authHeader(userA.token))
        .send({ description: "Trying to edit" })
        .expect(400);
    });

    it("returns 403 when editing another user's pending transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      await request
        .patch(`/pending-transactions/${pt.id}`)
        .set(authHeader(userB.token))
        .send({ description: "Hacked" })
        .expect(403);
    });

    it("returns 404 for non-existent category", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      await request
        .patch(`/pending-transactions/${pt.id}`)
        .set(authHeader(userA.token))
        .send({ categoryId: "00000000-0000-0000-0000-000000000000" })
        .expect(404);
    });
  });

  describe("POST /pending-transactions/:id/approve", () => {
    it("creates a real transaction and marks as APPROVED", async () => {
      const pt = await createPendingTransaction(userA.user.id, {
        categoryId: categoryA.id,
      });

      const res = await request
        .post(`/pending-transactions/${pt.id}/approve`)
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.pendingTransaction.status).toBe("APPROVED");
      expect(res.body.data.pendingTransaction.reviewedAt).not.toBeNull();
      expect(res.body.data.transactionId).toBeDefined();

      // Verify real transaction was created
      const txRes = await request
        .get("/transactions?limit=100")
        .set(authHeader(userA.token))
        .expect(200);

      const created = txRes.body.data.find(
        (t: { description: string }) => t.description === "Coffee at Starbucks"
      );
      expect(created).toBeDefined();
      expect(created.amount).toBe("45.00");
    });

    it("returns 400 when missing required fields (no categoryId)", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      const res = await request
        .post(`/pending-transactions/${pt.id}/approve`)
        .set(authHeader(userA.token))
        .expect(400);

      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.fields).toHaveProperty("categoryId");
    });

    it("returns 400 when approving an already-approved transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id, {
        categoryId: categoryA.id,
        status: "APPROVED",
      });

      await request
        .post(`/pending-transactions/${pt.id}/approve`)
        .set(authHeader(userA.token))
        .expect(400);
    });

    it("returns 403 when approving another user's transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id, {
        categoryId: categoryA.id,
      });

      await request
        .post(`/pending-transactions/${pt.id}/approve`)
        .set(authHeader(userB.token))
        .expect(403);
    });
  });

  describe("POST /pending-transactions/:id/reject", () => {
    it("marks as REJECTED with reviewedAt", async () => {
      const pt = await createPendingTransaction(userA.user.id);

      const res = await request
        .post(`/pending-transactions/${pt.id}/reject`)
        .set(authHeader(userA.token))
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe("REJECTED");
      expect(res.body.data.reviewedAt).not.toBeNull();
    });

    it("returns 400 when rejecting an already-rejected transaction", async () => {
      const pt = await createPendingTransaction(userA.user.id, { status: "REJECTED" });

      await request
        .post(`/pending-transactions/${pt.id}/reject`)
        .set(authHeader(userA.token))
        .expect(400);
    });
  });

  describe("POST /pending-transactions/batch-approve", () => {
    it("approves multiple pending transactions", async () => {
      const pt1 = await createPendingTransaction(userA.user.id, { categoryId: categoryA.id });
      const pt2 = await createPendingTransaction(userA.user.id, {
        categoryId: categoryA.id,
        description: "Another purchase",
      });

      const res = await request
        .post("/pending-transactions/batch-approve")
        .set(authHeader(userA.token))
        .send({ ids: [pt1.id, pt2.id] })
        .expect(200);

      expect(res.body.data).toHaveLength(2);
      expect(res.body.data.every((r: { success: boolean }) => r.success)).toBe(true);
    });

    it("returns partial success when some fail", async () => {
      const pt1 = await createPendingTransaction(userA.user.id, { categoryId: categoryA.id });
      const pt2 = await createPendingTransaction(userA.user.id); // no categoryId

      const res = await request
        .post("/pending-transactions/batch-approve")
        .set(authHeader(userA.token))
        .send({ ids: [pt1.id, pt2.id] })
        .expect(200);

      const succeeded = res.body.data.filter((r: { success: boolean }) => r.success);
      const failed = res.body.data.filter((r: { success: boolean }) => !r.success);
      expect(succeeded).toHaveLength(1);
      expect(failed).toHaveLength(1);
    });

    it("returns 400 with empty ids array", async () => {
      await request
        .post("/pending-transactions/batch-approve")
        .set(authHeader(userA.token))
        .send({ ids: [] })
        .expect(400);
    });
  });

  describe("POST /pending-transactions/batch-reject", () => {
    it("rejects multiple pending transactions", async () => {
      const pt1 = await createPendingTransaction(userA.user.id);
      const pt2 = await createPendingTransaction(userA.user.id, { description: "Another" });

      const res = await request
        .post("/pending-transactions/batch-reject")
        .set(authHeader(userA.token))
        .send({ ids: [pt1.id, pt2.id] })
        .expect(200);

      expect(res.body.data).toHaveLength(2);
      expect(res.body.data.every((r: { success: boolean }) => r.success)).toBe(true);
    });
  });

  describe("POST /pending-transactions/suggest-category", () => {
    it("returns a suggestion for known merchant", async () => {
      // Create a real transaction with the same merchant description
      await request
        .post("/transactions")
        .set(authHeader(userA.token))
        .send({
          amount: "50.00",
          type: "EXPENSE",
          categoryId: categoryA.id,
          description: "Starbucks coffee",
          date: "2026-03-01",
        })
        .expect(201);

      const res = await request
        .post("/pending-transactions/suggest-category")
        .set(authHeader(userA.token))
        .send({ merchant: "Starbucks", description: "Coffee" })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty("categoryId");
      expect(res.body.data).toHaveProperty("confidence");
      expect(res.body.data).toHaveProperty("source");
    });

    it("returns 401 without token", async () => {
      await request
        .post("/pending-transactions/suggest-category")
        .send({ merchant: "Starbucks", description: "Coffee" })
        .expect(401);
    });
  });
});
