import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OutboxWorker {
  private readonly logger = new Logger(OutboxWorker.name);
  private isProcessing = false;

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_10_SECONDS)
  async processOutbox() {
    // Disabled by default until a real notification provider + durable DB row claiming (FOR UPDATE SKIP LOCKED)
    // is wired in Sprint 2. Prevents false COMPLETED status and avoids mock PII log dumps.
    if (process.env.OUTBOX_DISPATCH_ENABLED !== 'true') {
      return;
    }

    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const events = await this.prisma.client.outboxEvent.findMany({
        where: { status: 'PENDING' },
        take: 10,
        orderBy: { createdAt: 'asc' },
      });

      for (const event of events) {
        try {
          this.logger.log(`Processing outbox event ${event.type} [${event.id}]`);

          // Mark event processed without logging PII payload fields
          await this.prisma.client.outboxEvent.update({
            where: { id: event.id },
            data: {
              status: 'COMPLETED',
              processedAt: new Date(),
            },
          });

          this.logger.log(`Completed outbox event ${event.type} [${event.id}]`);
        } catch (err: any) {
          const nextAttempts = (event.attempts || 0) + 1;
          this.logger.error(
            `Failed outbox event ${event.type} [${event.id}] (attempt ${nextAttempts}): ${err?.message || 'unknown error'}`,
          );
          await this.prisma.client.outboxEvent.update({
            where: { id: event.id },
            data: {
              attempts: { increment: 1 },
              error: err?.message || 'Dispatch failed',
              status: nextAttempts >= 3 ? 'FAILED' : 'PENDING',
            },
          });
        }
      }
    } catch (e: any) {
      this.logger.error(`Outbox worker sweep failed: ${e?.message || 'unknown error'}`);
    } finally {
      this.isProcessing = false;
    }
  }
}
