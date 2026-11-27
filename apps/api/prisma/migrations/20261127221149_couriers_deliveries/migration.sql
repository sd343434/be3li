-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('unassigned', 'offered', 'accepted', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "delivery_speed" TEXT NOT NULL DEFAULT 'next_day';

-- CreateTable
CREATE TABLE "courier_profiles" (
    "user_id" UUID NOT NULL,
    "company_name" TEXT,
    "vehicle_type" TEXT NOT NULL,
    "vehicle_plate" TEXT NOT NULL,
    "id_document_id" UUID NOT NULL,
    "license_document_id" UUID NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT false,
    "last_lat" DOUBLE PRECISION,
    "last_lng" DOUBLE PRECISION,
    "last_location_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "courier_id" UUID,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'unassigned',
    "rejected_by" UUID[] DEFAULT ARRAY[]::UUID[],
    "fee" DECIMAL(14,3) NOT NULL,
    "courier_earning" DECIMAL(14,3) NOT NULL,
    "confirm_code" TEXT NOT NULL,
    "proof_upload_id" UUID,
    "cash_collected" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "settled_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_order_id_key" ON "deliveries"("order_id");

-- CreateIndex
CREATE INDEX "deliveries_courier_id_status_idx" ON "deliveries"("courier_id", "status");

-- CreateIndex
CREATE INDEX "deliveries_status_idx" ON "deliveries"("status");

-- AddForeignKey
ALTER TABLE "courier_profiles" ADD CONSTRAINT "courier_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_courier_id_fkey" FOREIGN KEY ("courier_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
