/*
  Warnings:

  - You are about to drop the column `bodyText` on the `EmailLog` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "EmailLog" DROP COLUMN "bodyText",
ADD COLUMN     "emailDate" TIMESTAMP(3);
