import { Injectable, Logger } from '@nestjs/common';
import { google, calendar_v3 } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';

export interface CalendarEventInput {
  bookingId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  serviceName: string;
  staffName?: string | null;
  startsAt: Date;
  endsAt: Date;
  source: string;
  status: string;
  price?: number | null;
  notes?: string | null;
  location?: string | null;
  timezone?: string | null;
}

export interface CalendarBusyWindow {
  start: string;
  end: string;
}

export interface CalendarStatus {
  configured: boolean;
  authorized: boolean;
  healthy: boolean;
  mode: 'service_account' | 'oauth2' | null;
  calendarId: string;
  lastError: string | null;
}

const SCOPES = ['https://www.googleapis.com/auth/calendar'];
const BUSY_CACHE_TTL_MS = 30_000;

function parseJsonOrBase64(raw: string | undefined, label: string, logger: Logger): any {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch (err: any) {
      logger.error(`Failed to parse ${label}: ${err?.message || err}`);
      return null;
    }
  }
}

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private serviceAccountAuth: any = null;
  private oAuth2Client: any = null;
  private authMode: 'service_account' | 'oauth2' | null = null;
  private hasToken = false;
  private lastError: string | null = null;
  private busyCache = new Map<string, { at: number; windows: CalendarBusyWindow[] }>();

  constructor() {
    this.initClient();
  }

  getCalendarId(): string {
    return (process.env.GOOGLE_CALENDAR_ID || 'primary').trim() || 'primary';
  }

  private initClient(): void {
    this.serviceAccountAuth = null;
    this.oAuth2Client = null;
    this.authMode = null;
    this.hasToken = false;
    this.lastError = null;

    // 1. Prefer Google Service Account (non-expiring server-to-server auth)
    let serviceAccount = parseJsonOrBase64(
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
      'GOOGLE_SERVICE_ACCOUNT_JSON',
      this.logger,
    );

    if (!serviceAccount) {
      const saPath = path.join(process.cwd(), 'service-account.json');
      if (fs.existsSync(saPath)) {
        try {
          serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
        } catch (err: any) {
          this.logger.error(`Failed to read service-account.json: ${err?.message}`);
        }
      }
    }

    if (serviceAccount?.client_email && serviceAccount?.private_key) {
      const privateKey = String(serviceAccount.private_key).replace(/\\n/g, '\n');
      this.serviceAccountAuth = new google.auth.JWT({
        email: serviceAccount.client_email,
        key: privateKey,
        scopes: SCOPES,
      });
      this.authMode = 'service_account';
      this.logger.log(
        `Google Calendar Service Account loaded (${serviceAccount.client_email}) for calendar: ${this.getCalendarId()}`,
      );
      return;
    }

    // 2. Fallback to OAuth2 credentials + refresh token
    let credentials = parseJsonOrBase64(
      process.env.GOOGLE_OAUTH_CREDENTIALS,
      'GOOGLE_OAUTH_CREDENTIALS',
      this.logger,
    );
    if (!credentials) {
      const credPath = path.join(process.cwd(), 'oauth-credentials.json');
      if (fs.existsSync(credPath)) {
        try {
          credentials = JSON.parse(fs.readFileSync(credPath, 'utf8'));
        } catch (err: any) {
          this.logger.error(`Failed to read oauth-credentials.json: ${err?.message}`);
        }
      }
    }

    if (!credentials) {
      this.logger.warn(
        'Google Calendar credentials not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON (recommended) + GOOGLE_CALENDAR_ID on Railway.',
      );
      return;
    }

    const cfg = credentials.web || credentials.installed;
    if (!cfg?.client_id || !cfg?.client_secret) {
      this.logger.error('Invalid Google OAuth credentials structure.');
      return;
    }

    this.oAuth2Client = new google.auth.OAuth2(
      cfg.client_id,
      cfg.client_secret,
      cfg.redirect_uris?.[0],
    );

    let token = parseJsonOrBase64(process.env.GOOGLE_TOKEN, 'GOOGLE_TOKEN', this.logger);
    if (!token) {
      const tokenPath = path.join(process.cwd(), 'token.json');
      if (fs.existsSync(tokenPath)) {
        try {
          token = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
        } catch (err: any) {
          this.logger.error(`Failed to read token.json: ${err?.message}`);
        }
      }
    }

    if (token) {
      this.oAuth2Client.setCredentials(token);
      this.hasToken = true;
      this.authMode = 'oauth2';
      this.logger.log(`Google Calendar OAuth2 token loaded for calendar: ${this.getCalendarId()}`);
    } else {
      this.logger.warn('Google OAuth credentials present, but GOOGLE_TOKEN is missing.');
    }
  }

  isAuthorized(): boolean {
    if (this.serviceAccountAuth) return true;
    return Boolean(this.oAuth2Client && this.hasToken);
  }

  getStatus(): CalendarStatus {
    const authorized = this.isAuthorized();
    return {
      configured: Boolean(this.serviceAccountAuth || this.oAuth2Client),
      authorized,
      healthy: authorized && !this.lastError,
      mode: this.authMode,
      calendarId: this.getCalendarId(),
      lastError: this.lastError,
    };
  }

  private getCalendarClient(): calendar_v3.Calendar {
    if (!this.isAuthorized()) {
      throw new Error('Google Calendar is not authorized');
    }
    return google.calendar({
      version: 'v3',
      auth: this.serviceAccountAuth || this.oAuth2Client,
      timeout: 5000,
    });
  }

  private buildEventPayload(input: CalendarEventInput): calendar_v3.Schema$Event {
    const timeZone = input.timezone || 'Asia/Kolkata';
    const sourceTag = `[${(input.source || 'WEB').toUpperCase()}]`;
    const descriptionLines = [
      `Source: ${input.source || 'WEB'}`,
      `Status: ${input.status || 'CONFIRMED'}`,
      `Service: ${input.serviceName}`,
      `Price: ${input.price != null ? `₹${input.price}` : 'N/A'}`,
      `Assigned Staff: ${input.staffName || 'Any Available'}`,
      `Customer Name: ${input.customerName}`,
      `Customer Phone: ${input.customerPhone}`,
      input.customerEmail ? `Customer Email: ${input.customerEmail}` : null,
      input.notes ? `Notes: ${input.notes}` : null,
      `CRM Booking ID: ${input.bookingId}`,
    ].filter(Boolean);

    return {
      summary: `✂️ ${input.serviceName} - ${input.customerName} ${sourceTag}`,
      location: input.location || "Natural's Unisex Salon, Kottakkal",
      description: descriptionLines.join('\n'),
      start: {
        dateTime: input.startsAt.toISOString(),
        timeZone,
      },
      end: {
        dateTime: input.endsAt.toISOString(),
        timeZone,
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 60 },
          { method: 'popup', minutes: 15 },
        ],
      },
      extendedProperties: {
        private: {
          crmBookingId: input.bookingId,
          source: input.source || 'WEB',
        },
      },
    };
  }

  async getBusyWindows(dateYmd: string, timezone = 'Asia/Kolkata'): Promise<CalendarBusyWindow[]> {
    if (!this.isAuthorized()) return [];
    const cacheKey = `${dateYmd}:${timezone}`;
    const cached = this.busyCache.get(cacheKey);
    if (cached && Date.now() - cached.at < BUSY_CACHE_TTL_MS) {
      return cached.windows;
    }

    try {
      const calendar = this.getCalendarClient();
      const calendarId = this.getCalendarId();
      const offset = timezone === 'Asia/Kolkata' || timezone === 'Asia/Calcutta' ? '+05:30' : 'Z';
      const timeMin = new Date(`${dateYmd}T00:00:00${offset}`).toISOString();
      const timeMax = new Date(`${dateYmd}T23:59:59${offset}`).toISOString();

      const res = await calendar.freebusy.query({
        requestBody: {
          timeMin,
          timeMax,
          timeZone: timezone,
          items: [{ id: calendarId }],
        },
      });

      this.lastError = null;
      const calendars = res.data?.calendars || {};
      const busy = calendars[calendarId]?.busy || calendars.primary?.busy || [];
      const windows: CalendarBusyWindow[] = busy
        .filter((b): b is { start: string; end: string } => Boolean(b.start && b.end))
        .map((b) => ({ start: b.start, end: b.end }));

      this.busyCache.set(cacheKey, { at: Date.now(), windows });
      return windows;
    } catch (err: any) {
      this.lastError = err?.message || 'FreeBusy query failed';
      this.logger.warn(`Google Calendar FreeBusy lookup failed (fail-open): ${this.lastError}`);
      return [];
    }
  }

  invalidateBusyCache(): void {
    this.busyCache.clear();
  }

  async createEvent(
    input: CalendarEventInput,
  ): Promise<{ eventId: string; htmlLink: string | null } | null> {
    if (!this.isAuthorized()) {
      this.logger.debug(`Skipping Calendar event create for ${input.bookingId}: not authorized.`);
      return null;
    }

    try {
      const calendar = this.getCalendarClient();
      const res = await calendar.events.insert({
        calendarId: this.getCalendarId(),
        requestBody: this.buildEventPayload(input),
      });
      this.lastError = null;
      this.invalidateBusyCache();
      const eventId = res.data?.id;
      if (!eventId) return null;
      this.logger.log(`Created Google Calendar event ${eventId} for booking ${input.bookingId}`);
      return {
        eventId,
        htmlLink: res.data?.htmlLink || null,
      };
    } catch (err: any) {
      this.lastError = err?.message || 'Event creation failed';
      this.logger.error(
        `Failed to create Google Calendar event for booking ${input.bookingId}: ${this.lastError}`,
      );
      return null;
    }
  }

  async updateEvent(
    eventId: string,
    input: CalendarEventInput,
  ): Promise<{ eventId: string; htmlLink: string | null } | null> {
    if (!this.isAuthorized()) return null;

    try {
      const calendar = this.getCalendarClient();
      const res = await calendar.events.patch({
        calendarId: this.getCalendarId(),
        eventId,
        requestBody: this.buildEventPayload(input),
      });
      this.lastError = null;
      this.invalidateBusyCache();
      this.logger.log(`Updated Google Calendar event ${eventId} for booking ${input.bookingId}`);
      return {
        eventId: res.data?.id || eventId,
        htmlLink: res.data?.htmlLink || null,
      };
    } catch (err: any) {
      const status = err?.code || err?.response?.status;
      if (status === 404 || status === 410) {
        this.logger.warn(`Calendar event ${eventId} missing (${status}); recreating.`);
        return this.createEvent(input);
      }
      this.lastError = err?.message || 'Event update failed';
      this.logger.error(
        `Failed to update Google Calendar event ${eventId} for booking ${input.bookingId}: ${this.lastError}`,
      );
      return null;
    }
  }

  async deleteEvent(eventId: string): Promise<boolean> {
    if (!this.isAuthorized() || !eventId) return false;

    try {
      const calendar = this.getCalendarClient();
      await calendar.events.delete({
        calendarId: this.getCalendarId(),
        eventId,
      });
      this.lastError = null;
      this.invalidateBusyCache();
      this.logger.log(`Deleted Google Calendar event ${eventId}`);
      return true;
    } catch (err: any) {
      const status = err?.code || err?.response?.status;
      if (status === 404 || status === 410) {
        this.invalidateBusyCache();
        return true;
      }
      this.lastError = err?.message || 'Event deletion failed';
      this.logger.error(`Failed to delete Google Calendar event ${eventId}: ${this.lastError}`);
      return false;
    }
  }
}
