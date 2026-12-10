-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_VENDOR';
ALTER TYPE "OrderStatus" ADD VALUE 'NO_VENDOR';

-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'VENDOR_PHONE';

-- AlterEnum
ALTER TYPE "UserType" ADD VALUE 'VENDOR';

-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "push_token" TEXT;

-- CreateTable
CREATE TABLE "vendor_offers" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),

    CONSTRAINT "vendor_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_offers_status_expires_at_idx" ON "vendor_offers"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_offers_order_id_vendor_id_key" ON "vendor_offers"("order_id", "vendor_id");

-- AddForeignKey
ALTER TABLE "vendor_offers" ADD CONSTRAINT "vendor_offers_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_offers" ADD CONSTRAINT "vendor_offers_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

