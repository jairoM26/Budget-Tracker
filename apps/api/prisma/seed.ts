import { PrismaClient, TransactionType, PendingTransactionStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { encrypt } from "../src/utils/encryption";

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;

async function main() {
  const email = "demo@budgetapp.com";

  // Remove existing demo user if present
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.delete({ where: { id: existing.id } });
  }

  const passwordHash = await bcrypt.hash("demo1234", BCRYPT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: "Demo User",
      currency: "CRC",
    },
  });

  // Categories
  const categories = await Promise.all([
    prisma.category.create({ data: { userId: user.id, name: "Salary", color: "#22c55e", icon: "briefcase", type: TransactionType.INCOME } }),
    prisma.category.create({ data: { userId: user.id, name: "Freelance", color: "#10b981", icon: "laptop", type: TransactionType.INCOME } }),
    prisma.category.create({ data: { userId: user.id, name: "Food & Dining", color: "#f97316", icon: "utensils", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Transportation", color: "#3b82f6", icon: "car", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Housing", color: "#8b5cf6", icon: "home", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Entertainment", color: "#ec4899", icon: "film", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Healthcare", color: "#ef4444", icon: "heart", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Utilities", color: "#eab308", icon: "zap", type: TransactionType.EXPENSE } }),
    prisma.category.create({ data: { userId: user.id, name: "Savings", color: "#06b6d4", icon: "piggy-bank", type: TransactionType.INCOME } }),
    prisma.category.create({ data: { userId: user.id, name: "Other", color: "#6b7280", icon: "tag", type: null } }),
  ]);

  const [salary, freelance, food, transport, housing, entertainment, healthcare, utilities, savings] = categories;

  // Helper to create a date
  function d(year: number, month: number, day: number): Date {
    return new Date(year, month - 1, day, 12, 0, 0);
  }

  const now = new Date();
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;
  const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
  const lastMonthYear = thisMonth === 1 ? thisYear - 1 : thisYear;

  // Transactions for THIS month
  const thisMonthTxs = [
    { categoryId: salary.id, amount: 850000, type: TransactionType.INCOME, description: "Monthly salary", date: d(thisYear, thisMonth, 1) },
    { categoryId: freelance.id, amount: 150000, type: TransactionType.INCOME, description: "Web project payment", date: d(thisYear, thisMonth, 5) },
    { categoryId: food.id, amount: 25000, type: TransactionType.EXPENSE, description: "Weekly groceries", date: d(thisYear, thisMonth, 2) },
    { categoryId: food.id, amount: 8500, type: TransactionType.EXPENSE, description: "Lunch with team", date: d(thisYear, thisMonth, 4) },
    { categoryId: food.id, amount: 15000, type: TransactionType.EXPENSE, description: "Restaurant dinner", date: d(thisYear, thisMonth, 8) },
    { categoryId: food.id, amount: 22000, type: TransactionType.EXPENSE, description: "Weekly groceries", date: d(thisYear, thisMonth, 9) },
    { categoryId: transport.id, amount: 35000, type: TransactionType.EXPENSE, description: "Monthly bus pass", date: d(thisYear, thisMonth, 1) },
    { categoryId: transport.id, amount: 12000, type: TransactionType.EXPENSE, description: "Uber rides", date: d(thisYear, thisMonth, 7) },
    { categoryId: housing.id, amount: 280000, type: TransactionType.EXPENSE, description: "Rent payment", date: d(thisYear, thisMonth, 1) },
    { categoryId: housing.id, amount: 15000, type: TransactionType.EXPENSE, description: "Internet service", date: d(thisYear, thisMonth, 3) },
    { categoryId: entertainment.id, amount: 8000, type: TransactionType.EXPENSE, description: "Netflix subscription", date: d(thisYear, thisMonth, 1) },
    { categoryId: entertainment.id, amount: 12000, type: TransactionType.EXPENSE, description: "Movie night", date: d(thisYear, thisMonth, 6) },
    { categoryId: healthcare.id, amount: 45000, type: TransactionType.EXPENSE, description: "Doctor visit", date: d(thisYear, thisMonth, 4) },
    { categoryId: utilities.id, amount: 18000, type: TransactionType.EXPENSE, description: "Electricity bill", date: d(thisYear, thisMonth, 5) },
    { categoryId: utilities.id, amount: 12000, type: TransactionType.EXPENSE, description: "Water bill", date: d(thisYear, thisMonth, 5) },
    { categoryId: savings.id, amount: 100000, type: TransactionType.INCOME, description: "Monthly savings transfer", notes: "Emergency fund", date: d(thisYear, thisMonth, 2) },
  ];

  // Transactions for LAST month
  const lastMonthTxs = [
    { categoryId: salary.id, amount: 850000, type: TransactionType.INCOME, description: "Monthly salary", date: d(lastMonthYear, lastMonth, 1) },
    { categoryId: freelance.id, amount: 200000, type: TransactionType.INCOME, description: "Logo design project", date: d(lastMonthYear, lastMonth, 12) },
    { categoryId: food.id, amount: 28000, type: TransactionType.EXPENSE, description: "Weekly groceries", date: d(lastMonthYear, lastMonth, 3) },
    { categoryId: food.id, amount: 24000, type: TransactionType.EXPENSE, description: "Weekly groceries", date: d(lastMonthYear, lastMonth, 10) },
    { categoryId: food.id, amount: 22000, type: TransactionType.EXPENSE, description: "Weekly groceries", date: d(lastMonthYear, lastMonth, 17) },
    { categoryId: food.id, amount: 18000, type: TransactionType.EXPENSE, description: "Family dinner out", date: d(lastMonthYear, lastMonth, 15) },
    { categoryId: transport.id, amount: 35000, type: TransactionType.EXPENSE, description: "Monthly bus pass", date: d(lastMonthYear, lastMonth, 1) },
    { categoryId: transport.id, amount: 8000, type: TransactionType.EXPENSE, description: "Taxi ride", date: d(lastMonthYear, lastMonth, 20) },
    { categoryId: housing.id, amount: 280000, type: TransactionType.EXPENSE, description: "Rent payment", date: d(lastMonthYear, lastMonth, 1) },
    { categoryId: housing.id, amount: 15000, type: TransactionType.EXPENSE, description: "Internet service", date: d(lastMonthYear, lastMonth, 3) },
    { categoryId: entertainment.id, amount: 8000, type: TransactionType.EXPENSE, description: "Netflix subscription", date: d(lastMonthYear, lastMonth, 1) },
    { categoryId: entertainment.id, amount: 25000, type: TransactionType.EXPENSE, description: "Concert tickets", date: d(lastMonthYear, lastMonth, 18) },
    { categoryId: healthcare.id, amount: 15000, type: TransactionType.EXPENSE, description: "Pharmacy", date: d(lastMonthYear, lastMonth, 8) },
    { categoryId: utilities.id, amount: 20000, type: TransactionType.EXPENSE, description: "Electricity bill", date: d(lastMonthYear, lastMonth, 5) },
    { categoryId: utilities.id, amount: 11000, type: TransactionType.EXPENSE, description: "Water bill", date: d(lastMonthYear, lastMonth, 5) },
    { categoryId: savings.id, amount: 100000, type: TransactionType.INCOME, description: "Monthly savings transfer", date: d(lastMonthYear, lastMonth, 2) },
  ];

  const allTxs = [...thisMonthTxs, ...lastMonthTxs].map((tx) => ({
    userId: user.id,
    categoryId: tx.categoryId,
    amount: tx.amount.toFixed(2),
    type: tx.type,
    description: tx.description,
    notes: "notes" in tx ? (tx as { notes?: string }).notes ?? null : null,
    date: tx.date,
  }));

  await prisma.transaction.createMany({ data: allTxs });

  // Budgets for this month
  const thisMonthBudget = await prisma.budget.create({
    data: {
      userId: user.id,
      year: thisYear,
      month: thisMonth,
      totalLimit: "600000.00",
      budgetCategories: {
        create: [
          { categoryId: food.id, limitAmount: "100000.00" },
          { categoryId: transport.id, limitAmount: "50000.00" },
          { categoryId: housing.id, limitAmount: "300000.00" },
          { categoryId: entertainment.id, limitAmount: "30000.00" },
          { categoryId: healthcare.id, limitAmount: "50000.00" },
          { categoryId: utilities.id, limitAmount: "40000.00" },
        ],
      },
    },
  });

  // Budget for last month
  const lastMonthBudget = await prisma.budget.create({
    data: {
      userId: user.id,
      year: lastMonthYear,
      month: lastMonth,
      totalLimit: "600000.00",
      budgetCategories: {
        create: [
          { categoryId: food.id, limitAmount: "100000.00" },
          { categoryId: transport.id, limitAmount: "50000.00" },
          { categoryId: housing.id, limitAmount: "300000.00" },
          { categoryId: entertainment.id, limitAmount: "30000.00" },
          { categoryId: healthcare.id, limitAmount: "50000.00" },
          { categoryId: utilities.id, limitAmount: "40000.00" },
        ],
      },
    },
  });

  // --- Email connections, scan rules, email logs, pending transactions ---

  const imapCreds = encrypt(JSON.stringify({
    provider: "IMAP",
    host: "imap.gmail.com",
    port: 993,
    tls: true,
    password: "fake-app-password-for-demo",
  }));

  const emailConnection = await prisma.emailConnection.create({
    data: {
      userId: user.id,
      provider: "IMAP",
      email: "demo@budgetapp.com",
      encryptedCreds: imapCreds,
      active: true,
      lastSyncAt: d(thisYear, thisMonth, 15),
    },
  });

  const scanRules = await Promise.all([
    prisma.scanRule.create({
      data: {
        emailConnectionId: emailConnection.id,
        subjectFilter: "Payment receipt",
        active: true,
      },
    }),
    prisma.scanRule.create({
      data: {
        emailConnectionId: emailConnection.id,
        subjectFilter: "Bank alert",
        active: true,
      },
    }),
    prisma.scanRule.create({
      data: {
        emailConnectionId: emailConnection.id,
        subjectFilter: "Invoice",
        active: false,
      },
    }),
  ]);

  const [ruleReceipt, ruleAlert] = scanRules;

  // Email logs (some processed, one unprocessed)
  const emailLogs = await Promise.all([
    prisma.emailLog.create({
      data: {
        userId: user.id,
        scanRuleId: ruleReceipt.id,
        fromAddress: "noreply@supermarket.com",
        subject: "Payment receipt - Order #4821",
        emailDate: d(thisYear, thisMonth, 14),
        processedAt: d(thisYear, thisMonth, 15),
      },
    }),
    prisma.emailLog.create({
      data: {
        userId: user.id,
        scanRuleId: ruleReceipt.id,
        fromAddress: "receipts@uber.com",
        subject: "Payment receipt for your trip",
        emailDate: d(thisYear, thisMonth, 13),
        processedAt: d(thisYear, thisMonth, 15),
      },
    }),
    prisma.emailLog.create({
      data: {
        userId: user.id,
        scanRuleId: ruleAlert.id,
        fromAddress: "alerts@mybank.com",
        subject: "Bank alert: Direct debit processed",
        emailDate: d(thisYear, thisMonth, 12),
        processedAt: d(thisYear, thisMonth, 15),
      },
    }),
    prisma.emailLog.create({
      data: {
        userId: user.id,
        scanRuleId: ruleReceipt.id,
        fromAddress: "billing@netflix.com",
        subject: "Payment receipt - Netflix subscription",
        emailDate: d(thisYear, thisMonth, 10),
        processedAt: d(thisYear, thisMonth, 15),
      },
    }),
    prisma.emailLog.create({
      data: {
        userId: user.id,
        scanRuleId: ruleAlert.id,
        fromAddress: "alerts@mybank.com",
        subject: "Bank alert: Card purchase",
        emailDate: d(thisYear, thisMonth, 11),
        processedAt: d(thisYear, thisMonth, 15),
      },
    }),
  ]);

  // Pending transactions — mix of PENDING, APPROVED, REJECTED
  await Promise.all([
    prisma.pendingTransaction.create({
      data: {
        userId: user.id,
        emailLogId: emailLogs[0].id,
        amount: "32500.00",
        type: TransactionType.EXPENSE,
        description: "Supermarket groceries",
        merchant: "MegaSuper",
        date: d(thisYear, thisMonth, 14),
        categoryId: food.id,
        status: PendingTransactionStatus.PENDING,
        confidence: "0.92",
      },
    }),
    prisma.pendingTransaction.create({
      data: {
        userId: user.id,
        emailLogId: emailLogs[1].id,
        amount: "4750.00",
        type: TransactionType.EXPENSE,
        description: "Uber trip to downtown",
        merchant: "Uber",
        date: d(thisYear, thisMonth, 13),
        categoryId: transport.id,
        status: PendingTransactionStatus.PENDING,
        confidence: "0.88",
      },
    }),
    prisma.pendingTransaction.create({
      data: {
        userId: user.id,
        emailLogId: emailLogs[2].id,
        amount: "280000.00",
        type: TransactionType.EXPENSE,
        description: "Monthly rent direct debit",
        merchant: "Landlord",
        date: d(thisYear, thisMonth, 12),
        categoryId: housing.id,
        status: PendingTransactionStatus.PENDING,
        confidence: "0.95",
      },
    }),
    prisma.pendingTransaction.create({
      data: {
        userId: user.id,
        emailLogId: emailLogs[3].id,
        amount: "8000.00",
        type: TransactionType.EXPENSE,
        description: "Netflix monthly subscription",
        merchant: "Netflix",
        date: d(thisYear, thisMonth, 10),
        categoryId: entertainment.id,
        status: PendingTransactionStatus.APPROVED,
        confidence: "0.98",
        reviewedAt: d(thisYear, thisMonth, 15),
      },
    }),
    prisma.pendingTransaction.create({
      data: {
        userId: user.id,
        emailLogId: emailLogs[4].id,
        amount: "5000.00",
        type: TransactionType.EXPENSE,
        description: "Unknown card purchase",
        merchant: null,
        date: d(thisYear, thisMonth, 11),
        categoryId: null,
        status: PendingTransactionStatus.REJECTED,
        confidence: "0.35",
        reviewedAt: d(thisYear, thisMonth, 15),
      },
    }),
  ]);

  console.log("Seed completed successfully!");
  console.log(`  Demo user: ${email} / demo1234`);
  console.log(`  Categories: ${categories.length}`);
  console.log(`  Transactions: ${allTxs.length}`);
  console.log(`  Budgets: 2 (this month + last month)`);
  console.log(`  Budget ID (this month): ${thisMonthBudget.id}`);
  console.log(`  Budget ID (last month): ${lastMonthBudget.id}`);
  console.log(`  Email connections: 1`);
  console.log(`  Scan rules: ${scanRules.length}`);
  console.log(`  Email logs: ${emailLogs.length}`);
  console.log(`  Pending transactions: 5 (3 pending, 1 approved, 1 rejected)`);
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
