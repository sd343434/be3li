-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'dispatcher';

-- AlterTable
ALTER TABLE "courier_profiles" ADD COLUMN     "company_id" UUID;

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "company_id" UUID,
ADD COLUMN     "external_driver_name" TEXT,
ADD COLUMN     "external_driver_phone" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "dispatch_company_id" UUID;

-- CreateTable
CREATE TABLE "delivery_companies" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contact_phone" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'app',
    "governorates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "auto_assign" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "api_key_hash" TEXT,
    "webhook_url" TEXT,
    "webhook_secret" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_companies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_companies_api_key_hash_key" ON "delivery_companies"("api_key_hash");

-- CreateIndex
CREATE INDEX "deliveries_company_id_status_idx" ON "deliveries"("company_id", "status");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_dispatch_company_id_fkey" FOREIGN KEY ("dispatch_company_id") REFERENCES "delivery_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_profiles" ADD CONSTRAINT "courier_profiles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "delivery_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "delivery_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
