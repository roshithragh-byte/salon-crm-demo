import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { assertIntegrationKey } from '../bookings/integration-key';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    if (await super.shouldSkip(context)) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const integrationKey = req?.headers?.['x-integration-key'];
    if (!integrationKey) {
      return false;
    }

    try {
      assertIntegrationKey(integrationKey);
      return true;
    } catch {
      // Forged or invalid integration keys fall through to normal rate limiting
      return false;
    }
  }

  protected getTracker(req: Record<string, any>): Promise<string> {
    if (req?.ip) {
      return Promise.resolve(String(req.ip));
    }

    const xff = req?.headers?.['x-forwarded-for'];
    if (xff) {
      const first = (Array.isArray(xff) ? xff[0] : String(xff)).split(',')[0]?.trim();
      if (first) {
        return Promise.resolve(first);
      }
    }

    return Promise.resolve(String(req?.socket?.remoteAddress || '127.0.0.1'));
  }
}
