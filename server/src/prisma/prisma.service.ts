import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

import { Pool } from 'pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  public client = this;

  constructor() {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      max: 10,
    });
    pool.on('error', (err) => {
      console.warn('PrismaPg pool idle client warning (handled):', err.message);
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
    await this.ensureAppointmentColumns();
  }

  /**
   * Safe idempotent DDL ensure so Railway deployments pick up new Appointment
   * tracking columns even when migrations aren't executed as a separate release command.
   */
  private async ensureAppointmentColumns() {
    try {
      await this.$executeRawUnsafe(`
        ALTER TABLE "Appointment"
          ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'WEB',
          ADD COLUMN IF NOT EXISTS "googleCalendarEventId" TEXT,
          ADD COLUMN IF NOT EXISTS "googleCalendarEventLink" TEXT;
      `);
      await this.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "Appointment_salonId_startsAt_status_idx"
          ON "Appointment"("salonId", "startsAt", "status");
      `);
      await this.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "Appointment_salonId_customerPhone_startsAt_idx"
          ON "Appointment"("salonId", "customerPhone", "startsAt");
      `);
      await this.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyTransaction_bookingId_earn_key"
          ON "LoyaltyTransaction"("bookingId")
          WHERE "type" = 'EARN' AND "bookingId" IS NOT NULL;
      `);
    } catch (err: any) {
      console.warn('Startup Appointment DDL check skipped/handled:', err?.message || err);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}