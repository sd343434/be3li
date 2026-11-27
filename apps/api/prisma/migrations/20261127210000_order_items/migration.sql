-- طلب واحد لكل بائع: المنتجات بتنتقل لجدول order_items، وكل طلب صار إله مهلة لدفع العربون.

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(14,3) NOT NULL,
    "line_total" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- الطلبات الموجودة: كل طلب كان منتج واحد، فبيصير إله بند واحد.
INSERT INTO "order_items" ("id", "order_id", "listing_id", "title", "quantity", "unit_price", "line_total")
SELECT gen_random_uuid(), "id", "listing_id", "listing_title", "quantity", "unit_price", "items_total" FROM "orders";

-- DropForeignKey
ALTER TABLE "orders" DROP CONSTRAINT "orders_listing_id_fkey";

-- DropIndex
DROP INDEX "orders_status_idx";

-- AlterTable: المهلة للطلبات القديمة = 30 دقيقة من إنشائها.
ALTER TABLE "orders" ADD COLUMN "deposit_due_at" TIMESTAMP(3);
UPDATE "orders" SET "deposit_due_at" = "created_at" + interval '30 minutes';
ALTER TABLE "orders" ALTER COLUMN "deposit_due_at" SET NOT NULL;
ALTER TABLE "orders" DROP COLUMN "listing_id",
DROP COLUMN "listing_title",
DROP COLUMN "quantity",
DROP COLUMN "unit_price";

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "orders_status_deposit_due_at_idx" ON "orders"("status", "deposit_due_at");

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
