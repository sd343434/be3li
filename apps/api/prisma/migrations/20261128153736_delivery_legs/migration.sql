-- AlterEnum
ALTER TYPE "DeliveryStatus" ADD VALUE 'at_warehouse';

-- AlterTable
ALTER TABLE "courier_profiles" ADD COLUMN     "driver_kind" TEXT NOT NULL DEFAULT 'both';

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "pickup_courier_id" UUID,
ADD COLUMN     "stage" TEXT,
ADD COLUMN     "warehouse_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "delivery_companies" ADD COLUMN     "warehouse_address" TEXT;
