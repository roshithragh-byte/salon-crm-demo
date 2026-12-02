import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();
import * as crypto from 'crypto';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { logger } from './logger/winston.logger';

export function buildAllowedOrigins(envAllowedOrigin = process.env.ALLOWED_ORIGIN): string[] {
  const defaults = [
    'http://localhost:3000',
    'https://salon-crm-demo-theta.vercel.app',
    'https://beauty-salon-kottakkal.vercel.app',
  ];
  const extras = (envAllowedOrigin || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...defaults, ...extras]));
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  // Trust first reverse-proxy hop (Railway edge) so req.ip reflects real client IP for throttling
  app.set('trust proxy', 1);
  app.use(helmet());

  app.use((req, res, next) => {
    const startMs = Date.now();
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim()
        ? incomingId.trim()
        : crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
      logger.info(
        JSON.stringify({
          requestId,
          method: req.method,
          path: cleanPath,
          statusCode: res.statusCode,
          durationMs: Date.now() - startMs,
        }),
      );
    });

    next();
  });

  app.use((err, req, res, next) => {
    const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
    logger.error(
      JSON.stringify({
        requestId: res.locals?.requestId,
        path: cleanPath,
        message: err?.message || 'Unhandled error',
      }),
    );
    next(err);
  });

  // Configure CORS
  const allowedOrigins = buildAllowedOrigins();

  app.enableCors({
    origin: allowedOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');
  const port =
    process.env.API_PORT ||
    (process.env.NODE_ENV === 'production'
      ? process.env.PORT
      : process.env.PORT !== '3000'
        ? process.env.PORT
        : null) ||
    3001;
  await app.listen(port, '0.0.0.0');
  logger.info(`API server running on port ${port}`);
}
if (require.main === module) {
  bootstrap();
}
