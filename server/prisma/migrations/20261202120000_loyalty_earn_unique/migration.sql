-- Additive race-proof uniqueness guard for earned loyalty points per booking
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyTransaction_bookingId_earn_key"
  ON "LoyaltyTransaction"("bookingId")
  WHERE "type" = 'EARN' AND "bookingId" IS NOT NULL;
