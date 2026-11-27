-- AlterTable
ALTER TABLE "addresses" ADD COLUMN     "governorate" TEXT;

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "broadcast" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "seller_applications" ADD COLUMN     "governorate" TEXT;
