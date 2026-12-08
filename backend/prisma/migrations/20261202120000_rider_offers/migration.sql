-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "RiderStatus" ADD VALUE 'OFFERED';

-- CreateTable
CREATE TABLE "rider_offers" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "rider_id" TEXT NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),

    CONSTRAINT "rider_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rider_offers_status_expires_at_idx" ON "rider_offers"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "rider_offers_order_id_rider_id_key" ON "rider_offers"("order_id", "rider_id");

-- AddForeignKey
ALTER TABLE "rider_offers" ADD CONSTRAINT "rider_offers_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_offers" ADD CONSTRAINT "rider_offers_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "riders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
