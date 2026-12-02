# Engineering Blocker Register — Naturals Unisex Salon Kottakkal

*Updated: 2026-12-02 (Post `/plan-ceo-review` + `/plan-eng-review` Pre-Production Hardening)*

| ID | Blocker | Status | Resolution / Reference |
|---|---|---|---|
| B-001 | Unprotected `POST /api/v1/admin/reset-database` in production | **RESOLVED** | Gated in `server/src/app.controller.ts` — returns `403 Forbidden` when `NODE_ENV === 'production'` or `ALLOW_DB_RESET !== 'true'`. |
| B-002 | Railway CORS missing `https://beauty-salon-kottakkal.vercel.app` | **RESOLVED** | Added to `buildAllowedOrigins()` in `server/src/main.ts` with comma-separated `ALLOWED_ORIGIN` support. |
| B-003 | Missing HTTP security headers, proxy-aware throttling & DB health check | **RESOLVED** | Added `helmet()`, `app.set('trust proxy', 1)`, global `AppThrottlerGuard` (reusing `assertIntegrationKey` on `INTEGRATION_API_KEY`), `@SkipThrottle()` + `SELECT 1` DB check on `GET /api/v1/health`. |
| B-004 | Concurrent Web/WhatsApp booking race & loyalty double-award | **RESOLVED** | Added Prisma 7 `tx.$queryRaw` 64-bit `pg_advisory_xact_lock(hashtextextended(...))` with `{ maxWait: 5000, timeout: 10000 }`, atomic `cancelBooking`, and additive partial unique index `LoyaltyTransaction_bookingId_earn_key`. |
| B-005 | Mock Razorpay orders on Pay-at-Salon flow & `BookingForm.tsx` / `page.tsx` bugs | **RESOLVED** | Removed `initializePayment` from both `BookingForm.tsx` and `page.tsx`; gated `PaymentsService.createPaymentOrder` behind `ENABLE_MOCK_PAYMENTS=true` (`501` otherwise); Pay-at-Salon `WEB` bookings initialize as `CONFIRMED`; fixed IST slot bucketing and confirmation phone/email persistence before `reset()`. |
| B-006 | `OutboxWorker` mock PII logging & false `COMPLETED` marks | **RESOLVED** | Disabled `OutboxWorker` dispatch unless `OUTBOX_DISPATCH_ENABLED=true`, stripped PII payloads from logs, fixed retry counter (`event.attempts + 1 >= 3`). Multi-instance `FOR UPDATE SKIP LOCKED` required before enabling real Sprint 2 provider. |
| B-007 | Committed seed credentials (`admin12345678`) & unsafe E2E DB wipe | **RESOLVED** | Blocked `server/prisma/seed.ts` in production, removed hardcoded/logged passwords across admin/staff/customer, guarded `concurrency.e2e-spec.ts` behind `NODE_ENV=test && ALLOW_DESTRUCTIVE_E2E=true`, fixed `scripts/release-gate.mjs` dynamic Jest check. |
| B-008 | Real Razorpay online checkout & automated WhatsApp/SMS notifications | **DEFERRED (Sprint 2)** | Explicitly outside pre-production `HOLD SCOPE`. Launch operates cleanly in Pay-at-Salon mode with live Google Calendar + Cloud Run WhatsApp bot sync. |
