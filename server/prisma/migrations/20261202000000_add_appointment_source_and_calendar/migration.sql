-- AlterTable: Add booking source and Google Calendar sync tracking to Appointment
ALTER TABLE "Appointment"
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'WEB',
  ADD COLUMN IF NOT EXISTS "googleCalendarEventId" TEXT,
  ADD COLUMN IF NOT EXISTS "googleCalendarEventLink" TEXT;

-- Backfill existing WhatsApp-synced bookings from notes/idempotencyKey
UPDATE "Appointment"
SET "source" = 'WHATSAPP'
WHERE "source" = 'WEB'
  AND (
    "idempotencyKey" LIKE 'wa_%'
    OR "notes" LIKE '%WhatsApp Aura Agent%'
  );

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_salonId_startsAt_status_idx"
  ON "Appointment"("salonId", "startsAt", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_salonId_customerPhone_startsAt_idx"
  ON "Appointment"("salonId", "customerPhone", "startsAt");
