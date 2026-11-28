-- CreateEnum
CREATE TYPE "AuctionStatus" AS ENUM ('scheduled', 'live', 'awaiting_payment', 'sold', 'unsold', 'cancelled');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "auction_id" UUID;

-- CreateTable
CREATE TABLE "auctions" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "start_price" DECIMAL(14,3) NOT NULL,
    "min_increment" DECIMAL(14,3) NOT NULL,
    "buy_now_price" DECIMAL(14,3),
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "status" "AuctionStatus" NOT NULL DEFAULT 'scheduled',
    "current_bid" DECIMAL(14,3),
    "bid_count" INTEGER NOT NULL DEFAULT 0,
    "offered_to_id" UUID,
    "offered_amount" DECIMAL(14,3),
    "offer_expires_at" TIMESTAMP(3),
    "passed_over" UUID[] DEFAULT ARRAY[]::UUID[],
    "winner_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auctions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bids" (
    "id" UUID NOT NULL,
    "auction_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "amount" DECIMAL(14,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bids_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auctions_listing_id_key" ON "auctions"("listing_id");

-- CreateIndex
CREATE INDEX "auctions_status_ends_at_idx" ON "auctions"("status", "ends_at");

-- CreateIndex
CREATE INDEX "bids_auction_id_amount_idx" ON "bids"("auction_id", "amount");

-- AddForeignKey
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
