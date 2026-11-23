/*
  Warnings:

  - A unique constraint covering the columns `[google_id]` on the table `riders` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[email]` on the table `riders` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[google_id]` on the table `vendors` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[email]` on the table `vendors` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "RiderApproval" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED');

-- AlterTable
ALTER TABLE "riders" ADD COLUMN     "approval_status" "RiderApproval" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "email" TEXT,
ADD COLUMN     "google_id" TEXT,
ADD COLUMN     "push-token" TEXT;

-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "email" TEXT,
ADD COLUMN     "google_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "riders_google_id_key" ON "riders"("google_id");

-- CreateIndex
CREATE UNIQUE INDEX "riders_email_key" ON "riders"("email");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_google_id_key" ON "vendors"("google_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_email_key" ON "vendors"("email");
