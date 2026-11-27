-- CreateEnum
CREATE TYPE "Market" AS ENUM ('new', 'used');

-- CreateEnum
CREATE TYPE "ListingType" AS ENUM ('photo', 'reel', 'auction');

-- CreateEnum
CREATE TYPE "ItemCondition" AS ENUM ('excellent', 'very_good', 'good', 'needs_repair');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('active', 'hidden', 'deleted');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "business_name" TEXT;

-- CreateTable
CREATE TABLE "listings" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "market" "Market" NOT NULL,
    "listing_type" "ListingType" NOT NULL DEFAULT 'photo',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" DECIMAL(14,3) NOT NULL,
    "condition" "ItemCondition",
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "city" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "delivery_enabled" BOOLEAN NOT NULL DEFAULT true,
    "status" "ListingStatus" NOT NULL DEFAULT 'active',
    "hidden_reason" TEXT,
    "search_text" TEXT NOT NULL,
    "city_norm" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_media" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "upload_id" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'image',
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "listing_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favorites" (
    "user_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorites_pkey" PRIMARY KEY ("user_id","listing_id")
);

-- CreateIndex
CREATE INDEX "listings_status_market_created_at_idx" ON "listings"("status", "market", "created_at");

-- CreateIndex
CREATE INDEX "listings_category_id_idx" ON "listings"("category_id");

-- CreateIndex
CREATE INDEX "listings_seller_id_idx" ON "listings"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "listing_media_upload_id_key" ON "listing_media"("upload_id");

-- CreateIndex
CREATE INDEX "listing_media_listing_id_order_idx" ON "listing_media"("listing_id", "order");

-- AddForeignKey
ALTER TABLE "listings" ADD CONSTRAINT "listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listings" ADD CONSTRAINT "listings_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "uploads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- البائعون الموثّقون من قبل: اسم المتجر من آخر طلب مقبول.
UPDATE "users" u SET "business_name" = a."business_name"
FROM (
  SELECT DISTINCT ON ("user_id") "user_id", "business_name"
  FROM "seller_applications" WHERE "status" = 'approved'
  ORDER BY "user_id", "created_at" DESC
) a
WHERE a."user_id" = u."id";
