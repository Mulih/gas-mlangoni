-- CreateEnum
CREATE TYPE "PayoutRecipient" AS ENUM ('VENDOR', 'RIDER');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "payout_phone" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "delivery_code" TEXT,
ADD COLUMN     "delivery_code_attempts" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payouts" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "recipient" "PayoutRecipient" NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "phone" TEXT,
    "amount" DECIMAL(10,2) NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "mpesa_receipt" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payouts_mpesa_receipt_key" ON "payouts"("mpesa_receipt");

-- CreateIndex
CREATE INDEX "payouts_status_idx" ON "payouts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_order_id_recipient_key" ON "payouts"("order_id", "recipient");

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

