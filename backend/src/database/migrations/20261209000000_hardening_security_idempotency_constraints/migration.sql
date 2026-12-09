-- Forward-only Security, Idempotency & Integrity Hardening Migration
-- Prompt 02: F-03, F-06, F-07, F-22, F-25, F-31

-- DropForeignKey
ALTER TABLE "MediaAsset" DROP CONSTRAINT "MediaAsset_ticketId_fkey";

-- DropIndex
DROP INDEX "MediaAsset_publicId_idx";

-- DropIndex
DROP INDEX "Payment_transactionCode_idx";

-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN "repliedById" INTEGER;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "targetRoomId" INTEGER;

-- Backfill Notification.targetRoomId from matching Room.roomNumber without deleting rows
UPDATE "Notification" AS n
SET "targetRoomId" = r."id"
FROM "Room" AS r
WHERE n."targetRoom" IS NOT NULL
  AND n."targetRoomId" IS NULL
  AND n."targetRoom" = r."roomNumber";

-- AlterTable
ALTER TABLE "User" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER,
    "responseBody" JSONB,
    "state" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_userId_endpoint_idempotencyKey_key" ON "IdempotencyRecord"("userId", "endpoint", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Feedback_roomId_idx" ON "Feedback"("roomId");

-- CreateIndex
CREATE INDEX "Notification_targetRoom_createdAt_idx" ON "Notification"("targetRoom", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_targetRoomId_createdAt_idx" ON "Notification"("targetRoomId", "createdAt");

-- Normalize existing non-null transactionCode before creating global unique index.
-- Note: Empty strings become NULL; genuine duplicate codes are intentionally NOT deleted and will fail loudly.
UPDATE "Payment"
SET "transactionCode" = CASE
  WHEN BTRIM("transactionCode") = '' THEN NULL
  ELSE UPPER(BTRIM("transactionCode"))
END
WHERE "transactionCode" IS NOT NULL;

DO $$
DECLARE
  dup_count INT;
BEGIN
  SELECT COUNT(*) INTO dup_count
  FROM (
    SELECT "transactionCode"
    FROM "Payment"
    WHERE "transactionCode" IS NOT NULL
    GROUP BY "transactionCode"
    HAVING COUNT(*) > 1
  ) AS d;
  IF dup_count > 0 THEN
    RAISE EXCEPTION 'MIGRATION BLOCKED: Found % duplicate non-null Payment.transactionCode group(s). Manual reconciliation required before enforcing global uniqueness.', dup_count;
  END IF;
END $$;

-- CreateIndex
CREATE UNIQUE INDEX "Payment_transactionCode_key" ON "Payment"("transactionCode");

-- CreateIndex
CREATE INDEX "User_phone_idx" ON "User"("phone");

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_repliedById_fkey" FOREIGN KEY ("repliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_targetRoomId_fkey" FOREIGN KEY ("targetRoomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain Integrity CHECK Constraints
ALTER TABLE "Room" ADD CONSTRAINT "Room_area_positive_check" CHECK ("area" > 0);

ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_rating_range_check" CHECK ("rating" IS NULL OR ("rating" >= 1 AND "rating" <= 5));

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_fees_non_negative_check" CHECK ("managementFee" >= 0 AND "parkingFee" >= 0 AND "waterFee" >= 0 AND "otherFee" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_total_matches_fees_check" CHECK ("totalAmount" = "managementFee" + "parkingFee" + "waterFee" + "otherFee");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paid_bounds_check" CHECK ("paidAmount" >= 0 AND "paidAmount" <= "totalAmount");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_month_format_check" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive_check" CHECK ("amount" > 0);

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_bytes_positive_check" CHECK ("bytes" > 0);
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_resourceType_check" CHECK ("resourceType" IN ('image', 'video'));
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_deliveryType_check" CHECK ("deliveryType" IN ('upload', 'authenticated', 'private'));
