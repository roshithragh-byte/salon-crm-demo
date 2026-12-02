import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AppController } from '../app.controller';
import { AppService } from '../app.service';
import { buildAllowedOrigins } from '../main';
import { AppThrottlerGuard } from './app-throttler.guard';
import { OutboxWorker } from '../notifications/outbox.worker';

describe('Pre-Production Hardening Matrix (ET1, ET3, R1)', () => {
  describe('CORS allowlist (buildAllowedOrigins)', () => {
    it('always includes beauty-salon-kottakkal.vercel.app and parses comma-separated ALLOWED_ORIGIN', () => {
      const origins = buildAllowedOrigins('https://custom1.example.com, https://custom2.example.com ');
      expect(origins).toContain('https://beauty-salon-kottakkal.vercel.app');
      expect(origins).toContain('https://salon-crm-demo-theta.vercel.app');
      expect(origins).toContain('https://custom1.example.com');
      expect(origins).toContain('https://custom2.example.com');
    });
  });

  describe('AppController perimeter guards (reset-database & /health)', () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origAllowReset = process.env.ALLOW_DB_RESET;
    let prisma: any;
    let controller: AppController;

    beforeEach(() => {
      prisma = {
        $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
        $transaction: jest.fn((cb: any) =>
          cb({
            payment: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            loyaltyTransaction: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            appointment: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            customer: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            review: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            outboxEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            subscription: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
            auditLog: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
          }),
        ),
      };
      controller = new AppController(new AppService(), prisma);
    });

    afterEach(() => {
      process.env.NODE_ENV = origNodeEnv;
      if (origAllowReset === undefined) delete process.env.ALLOW_DB_RESET;
      else process.env.ALLOW_DB_RESET = origAllowReset;
    });

    it('blocks POST /admin/reset-database with 403 Forbidden in production even if ALLOW_DB_RESET=true', async () => {
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DB_RESET = 'true';
      await expect(controller.resetDatabaseData()).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('blocks POST /admin/reset-database with 403 Forbidden in non-production unless ALLOW_DB_RESET=true', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.ALLOW_DB_RESET;
      await expect(controller.resetDatabaseData()).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('allows POST /admin/reset-database only in non-production when ALLOW_DB_RESET=true', async () => {
      process.env.NODE_ENV = 'development';
      process.env.ALLOW_DB_RESET = 'true';
      const res = await controller.resetDatabaseData();
      expect(res.success).toBe(true);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('GET /health returns ok + database connected when SELECT 1 succeeds', async () => {
      const res = await controller.getHealth();
      expect(res).toEqual({ status: 'ok', database: 'connected' });
    });

    it('GET /health throws 503 ServiceUnavailableException when DB query fails', async () => {
      prisma.$queryRaw.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      await expect(controller.getHealth()).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('AppThrottlerGuard (Railway proxy IP + INTEGRATION_API_KEY reuse)', () => {
    const origKey = process.env.INTEGRATION_API_KEY;
    let guard: any;

    beforeEach(() => {
      process.env.INTEGRATION_API_KEY = 'valid-wa-key-123';
      guard = new AppThrottlerGuard(
        { throttlers: [{ ttl: 60000, limit: 60 }] } as any,
        {} as any,
        { getAllAndOverride: jest.fn().mockReturnValue(false) } as any,
      );
    });

    afterEach(() => {
      if (origKey === undefined) delete process.env.INTEGRATION_API_KEY;
      else process.env.INTEGRATION_API_KEY = origKey;
    });

    const mockContext = (headers: Record<string, string>) =>
      ({
        getHandler: jest.fn(),
        getClass: jest.fn(),
        switchToHttp: () => ({ getRequest: () => ({ headers }) }),
      }) as any;

    it('skips throttling for verified INTEGRATION_API_KEY header', async () => {
      await expect(guard.shouldSkip(mockContext({ 'x-integration-key': 'valid-wa-key-123' }))).resolves.toBe(true);
    });

    it('does NOT skip throttling for forged or missing x-integration-key', async () => {
      await expect(guard.shouldSkip(mockContext({ 'x-integration-key': 'wrong-key' }))).resolves.toBe(false);
      await expect(guard.shouldSkip(mockContext({}))).resolves.toBe(false);
    });

    it('tracks client IP from req.ip or leftmost x-forwarded-for', async () => {
      await expect(guard.getTracker({ ip: '203.0.113.5', headers: {} })).resolves.toBe('203.0.113.5');
      await expect(
        guard.getTracker({ headers: { 'x-forwarded-for': '198.51.100.7, 100.64.0.1' } }),
      ).resolves.toBe('198.51.100.7');
    });
  });

  describe('OutboxWorker gating, PII redaction & retry counter (ET3)', () => {
    const origFlag = process.env.OUTBOX_DISPATCH_ENABLED;
    let prisma: any;
    let worker: OutboxWorker;

    beforeEach(() => {
      prisma = {
        client: {
          outboxEvent: {
            findMany: jest.fn(),
            update: jest.fn(),
          },
        },
      };
      worker = new OutboxWorker(prisma);
    });

    afterEach(() => {
      if (origFlag === undefined) delete process.env.OUTBOX_DISPATCH_ENABLED;
      else process.env.OUTBOX_DISPATCH_ENABLED = origFlag;
    });

    it('does not poll or mark events COMPLETED when OUTBOX_DISPATCH_ENABLED is unset', async () => {
      delete process.env.OUTBOX_DISPATCH_ENABLED;
      await worker.processOutbox();
      expect(prisma.client.outboxEvent.findMany).not.toHaveBeenCalled();
    });

    it('redacts PII payload from logs and marks FAILED on 3rd failure (attempts=2 -> nextAttempts=3)', async () => {
      process.env.OUTBOX_DISPATCH_ENABLED = 'true';
      const logSpy = jest.spyOn((worker as any).logger, 'log').mockImplementation(() => {});
      const errSpy = jest.spyOn((worker as any).logger, 'error').mockImplementation(() => {});

      prisma.client.outboxEvent.findMany.mockResolvedValueOnce([
        {
          id: 'evt-1',
          type: 'BOOKING_CREATED',
          attempts: 2,
          payload: { customerName: 'Secret Guest', customerPhone: '+919999988888' },
        },
      ]);
      prisma.client.outboxEvent.update
        .mockRejectedValueOnce(new Error('Provider timeout'))
        .mockResolvedValueOnce({ id: 'evt-1', status: 'FAILED' });

      await worker.processOutbox();

      const allLoggedText = [...logSpy.mock.calls, ...errSpy.mock.calls].flat().join(' ');
      expect(allLoggedText).not.toContain('Secret Guest');
      expect(allLoggedText).not.toContain('+919999988888');
      expect(prisma.client.outboxEvent.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'evt-1' },
          data: expect.objectContaining({ status: 'FAILED' }),
        }),
      );
    });
  });
});
