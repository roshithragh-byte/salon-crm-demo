import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { assertIntegrationKey } from './integration-key';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TypeSafeService } from '../typesafe/typesafe.service';
import { matchBestStaff } from '../typesafe/staff-matcher';
import { detectSemanticConflict } from '../typesafe/conflict-detector';
import { GoogleCalendarService } from '../calendar/google-calendar.service';

const VALID_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
const PAST_GRACE_MS = 5 * 60_000; // 5-minute grace window for clock drift

export function normalizePhoneNumber(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

const SAFE_STAFF_INCLUDE = {
  include: {
    user: {
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phoneNumber: true,
      },
    },
  },
};

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly typeSafe: TypeSafeService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private formatStaffName(staff: any): string {
    if (!staff?.user) return 'Any Available';
    return [staff.user.firstName, staff.user.lastName].filter(Boolean).join(' ').trim() || 'Stylist';
  }

  private formatSalonLocation(salon: any): string {
    const parts = [salon?.name, salon?.addressLine1, salon?.city].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : "Natural's Unisex Salon, Kottakkal";
  }

  private async acquireTransactionLock(tx: any, lockKey: string): Promise<void> {
    if (typeof tx?.$queryRaw === 'function') {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    }
  }

  private async checkBusinessHoursAndTimeOff(
    salon: any,
    staffId: string | null,
    start: Date,
    end: Date,
  ): Promise<void> {
    // 1. Validate against salon business hours if configured in DB
    const businessHourModel = this.prisma.client.salonBusinessHour;
    if (businessHourModel?.findUnique) {
      const tz = salon.timezone || 'Asia/Kolkata';
      const offsetMin = tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' ? 330 : 0;
      const localStart = new Date(start.getTime() + offsetMin * 60_000);
      const localEnd = new Date(end.getTime() + offsetMin * 60_000);
      const dayOfWeek = localStart.getUTCDay();

      const bizHour = await businessHourModel.findUnique({
        where: { salonId_dayOfWeek: { salonId: salon.id, dayOfWeek } },
      });

      if (bizHour) {
        if (bizHour.isClosed) {
          throw new BadRequestException({
            code: 'SALON_CLOSED',
            message: 'The salon is closed on the selected day.',
          });
        }
        const openMin = bizHour.openTime.getUTCHours() * 60 + bizHour.openTime.getUTCMinutes();
        const closeMin = bizHour.closeTime.getUTCHours() * 60 + bizHour.closeTime.getUTCMinutes();
        const startMin = localStart.getUTCHours() * 60 + localStart.getUTCMinutes();
        const endMin = localEnd.getUTCHours() * 60 + localEnd.getUTCMinutes();
        const crossesMidnight =
          localEnd.getUTCDate() !== localStart.getUTCDate() ||
          localEnd.getUTCMonth() !== localStart.getUTCMonth();

        if (startMin < openMin || crossesMidnight || endMin > closeMin) {
          throw new BadRequestException({
            code: 'OUTSIDE_BUSINESS_HOURS',
            message: 'Selected appointment time falls outside salon business hours.',
          });
        }
      }
    }

    // 2. Validate staff time-offs if configured in DB
    if (staffId && this.prisma.client.staffTimeOff?.findFirst) {
      const timeOff = await this.prisma.client.staffTimeOff.findFirst({
        where: {
          salonMemberId: staffId,
          startsAt: { lt: end },
          endsAt: { gt: start },
        },
      });
      if (timeOff) {
        throw new ConflictException({
          code: 'STAFF_ON_LEAVE',
          message: 'The selected stylist is unavailable (on leave) during this time slot.',
        });
      }
    }
  }

  private async resolveAvailableStaffId(
    tx: any,
    salonId: string,
    service: any,
    requestedStylistId: string | null | undefined,
    start: Date,
    end: Date,
    excludeBookingId?: string,
  ): Promise<string> {
    if (requestedStylistId) {
      const overlapping = await tx.appointment.findFirst({
        where: {
          salonId,
          staffId: requestedStylistId,
          status: { not: 'CANCELLED' },
          startsAt: { lt: end },
          endsAt: { gt: start },
          ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        },
      });

      if (overlapping) {
        throw new ConflictException({
          code: 'SLOT_UNAVAILABLE',
          message: 'The selected appointment time is no longer available for this stylist.',
          details: null,
        });
      }
      return requestedStylistId;
    }

    // Auto-assign: fetch eligible staff for this service
    const staffServices = await this.prisma.client.staffService.findMany({
      where: { serviceId: service.id },
      include: {
        staffMember: {
          include: {
            user: true,
            appointments: { where: { serviceId: service.id } },
          },
        },
      },
    });

    const activeStaffServices = (staffServices || []).filter(
      (s: any) => s.staffMember?.isActive !== false,
    );

    if (activeStaffServices.length === 0) {
      throw new ConflictException('No active staff available for this service');
    }

    // Rank candidates using TypeSafe staff matcher when multiple exist
    let orderedIds: string[];
    if (activeStaffServices.length === 1) {
      orderedIds = [activeStaffServices[0].staffMemberId];
    } else {
      const candidates = activeStaffServices.map((s: any) => ({
        staffMemberId: s.staffMemberId,
        displayName:
          [s.staffMember?.user?.firstName, s.staffMember?.user?.lastName]
            .filter(Boolean)
            .join(' ') || 'Staff Stylist',
        appointmentsForService: s.staffMember?.appointments?.length || 0,
        totalServices: 1,
        isActive: s.staffMember?.isActive ?? true,
      }));
      const ranked = await matchBestStaff(
        this.typeSafe,
        candidates,
        service.name,
        service.description || undefined,
      );
      const rankedIds = ranked.map((r) => r.staffMemberId);
      const remaining = activeStaffServices
        .map((s: any) => s.staffMemberId)
        .filter((id: string) => !rankedIds.includes(id));
      orderedIds = [...rankedIds, ...remaining];
    }

    // Pick the first ranked stylist who is actually free (no overlapping appointment or time-off)
    for (const candidateId of orderedIds) {
      const overlapping = await tx.appointment.findFirst({
        where: {
          salonId,
          staffId: candidateId,
          status: { not: 'CANCELLED' },
          startsAt: { lt: end },
          endsAt: { gt: start },
          ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        },
      });
      if (overlapping) continue;

      if (tx.staffTimeOff?.findFirst) {
        const timeOff = await tx.staffTimeOff.findFirst({
          where: {
            salonMemberId: candidateId,
            startsAt: { lt: end },
            endsAt: { gt: start },
          },
        });
        if (timeOff) continue;
      }

      return candidateId;
    }

    throw new ConflictException({
      code: 'SLOT_UNAVAILABLE',
      message: 'All stylists for this service are booked during the selected time slot.',
      details: null,
    });
  }

  private async syncCalendarAfterCreate(
    appointment: any,
    salon: any,
    service: any,
    existingEventId?: string | null,
    existingEventLink?: string | null,
  ): Promise<any> {
    // If WhatsApp already created the Google Calendar event and forwarded its ID, don't duplicate!
    if (existingEventId) {
      return appointment;
    }
    if (!this.googleCalendar?.isAuthorized()) {
      return appointment;
    }

    let staffName = 'Any Available';
    if (appointment.staffId && this.prisma.client.salonMember?.findUnique) {
      const staff = await this.prisma.client.salonMember.findUnique({
        where: { id: appointment.staffId },
        ...SAFE_STAFF_INCLUDE,
      });
      staffName = this.formatStaffName(staff);
    }

    const calResult = await this.googleCalendar.createEvent({
      bookingId: appointment.id,
      customerName: appointment.customerName,
      customerPhone: appointment.customerPhone,
      customerEmail: appointment.customerEmail,
      serviceName: service.name,
      staffName,
      startsAt: new Date(appointment.startsAt),
      endsAt: new Date(appointment.endsAt),
      source: appointment.source || 'WEB',
      status: appointment.status,
      price: appointment.finalRevenue ?? service.basePrice,
      notes: appointment.notes,
      location: this.formatSalonLocation(salon),
      timezone: salon.timezone || 'Asia/Kolkata',
    });

    if (calResult?.eventId && this.prisma.client.appointment?.update) {
      try {
        return await this.prisma.client.appointment.update({
          where: { id: appointment.id },
          data: {
            googleCalendarEventId: calResult.eventId,
            googleCalendarEventLink: calResult.htmlLink || existingEventLink || null,
          },
        });
      } catch (err: any) {
        this.logger.error(
          JSON.stringify({
            event: 'ORPHAN_CALENDAR_EVENT_LINK_SAVE_FAILED',
            bookingId: appointment.id,
            orphanedCalendarEventId: calResult.eventId,
            error: err?.message || String(err),
          }),
        );
      }
    }

    return appointment;
  }

  async createAdminBooking(salonId: string, body: any, idempotencyKey?: string) {
    return this.createBookingInternal(salonId, { ...body, source: 'ADMIN' }, idempotencyKey, undefined, true);
  }

  async createBooking(salonId: string, body: any, idempotencyKey?: string, integrationKey?: string) {
    // Public endpoint allows WEB (default) or key-guarded WHATSAPP. ADMIN must go through /bookings/admin.
    const rawSource = body?.source;
    if (rawSource !== undefined && rawSource !== null && rawSource !== 'WEB' && rawSource !== 'WHATSAPP') {
      throw new BadRequestException("source must be 'WEB' or 'WHATSAPP'");
    }
    return this.createBookingInternal(salonId, body, idempotencyKey, integrationKey, false);
  }

  private async createBookingInternal(
    salonId: string,
    body: any,
    idempotencyKey?: string,
    integrationKey?: string,
    isAdminCall = false,
  ) {
    const rawSource = body?.source;
    const source: 'WEB' | 'WHATSAPP' | 'ADMIN' = isAdminCall
      ? 'ADMIN'
      : rawSource === 'WHATSAPP'
        ? 'WHATSAPP'
        : 'WEB';
    const isWhatsapp = source === 'WHATSAPP';

    let overrideDuration: number | undefined;
    if (isWhatsapp) {
      assertIntegrationKey(integrationKey);
      const d = body.durationMinutes;
      if (d !== undefined && d !== null) {
        if (!Number.isInteger(d) || d < 5 || d > 480) {
          throw new BadRequestException('durationMinutes must be an integer between 5 and 480');
        }
        overrideDuration = d;
      }
    } else if (isAdminCall && body.durationMinutes !== undefined && body.durationMinutes !== null) {
      const d = Number(body.durationMinutes);
      if (!Number.isInteger(d) || d < 5 || d > 480) {
        throw new BadRequestException('durationMinutes must be an integer between 5 and 480');
      }
      overrideDuration = d;
    }

    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const { serviceId, stylistId, startsAt, customerName, customerPhone, customerEmail, notes } = body;
    if (!serviceId) throw new BadRequestException('serviceId is required');
    if (!startsAt || isNaN(new Date(startsAt).getTime())) {
      throw new BadRequestException('Valid startsAt date is required');
    }
    if (!customerName || !String(customerName).trim()) {
      throw new BadRequestException('customerName is required');
    }
    if (!customerPhone || !String(customerPhone).trim()) {
      throw new BadRequestException('customerPhone is required');
    }

    const normalizedName = String(customerName).trim();
    const normalizedPhone = normalizePhoneNumber(customerPhone);
    if (normalizedPhone.replace(/\D/g, '').length < 7) {
      throw new BadRequestException('Please provide a valid customerPhone number');
    }

    const start = new Date(startsAt);

    // Reject past bookings for public web customers (admins can pass allowPast=true for backfilling walk-ins)
    if (!isWhatsapp && !(isAdminCall && body.allowPast === true)) {
      if (start.getTime() < Date.now() - PAST_GRACE_MS) {
        throw new BadRequestException({
          code: 'PAST_TIME_SLOT',
          message: 'Cannot book an appointment in the past. Please choose an upcoming time slot.',
        });
      }
    }

    const service = await this.prisma.client.service.findUnique({
      where: { id: serviceId },
    });
    if (!service || service.salonId !== salon.id) {
      throw new NotFoundException('Service not found');
    }

    const end = new Date(start.getTime() + (overrideDuration ?? service.durationMinutes) * 60_000);

    // Validate business hours & time-offs (admins can override business hours with skipHoursCheck=true)
    if (!isWhatsapp && !(isAdminCall && body.skipHoursCheck === true)) {
      await this.checkBusinessHoursAndTimeOff(salon, stylistId || null, start, end);
    }

    // Validate semantic conflicts in booking notes if provided (web bookings)
    if (!isAdminCall && !isWhatsapp && notes && notes.trim().length >= 5) {
      const conflict = await detectSemanticConflict(this.typeSafe, notes, start, service.name);
      if (conflict.isConflict) {
        throw new BadRequestException({
          code: 'SEMANTIC_CONFLICT',
          message: 'The booking notes conflict with the selected appointment schedule. Please verify your requested time.',
        });
      }
    }

    // --- IDEMPOTENCY PROTECTION ---
    if (idempotencyKey) {
      const existing = await this.prisma.client.appointment.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        const isSameSalon = existing.salonId === salon.id;
        const isSameService = existing.serviceId === serviceId;
        const isSameCustomer =
          normalizePhoneNumber(existing.customerPhone) === normalizedPhone ||
          existing.customerPhone === customerPhone;
        const isSameTime = new Date(existing.startsAt).getTime() === start.getTime();

        if (!isSameSalon || !isSameService || !isSameCustomer || !isSameTime) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_CONFLICT',
            message: 'Idempotency key has already been used with different booking parameters',
          });
        }
        return { data: existing };
      }
    }

    // Validate explicit status if passed by admin.
    // Pay-at-Salon (default when ENABLE_MOCK_PAYMENTS !== 'true') initializes WEB bookings as CONFIRMED
    // so DB status, Google Calendar, Admin revenue, and customer confirmation UI remain consistent.
    let initialStatus: string =
      isWhatsapp || isAdminCall || process.env.ENABLE_MOCK_PAYMENTS !== 'true'
        ? 'CONFIRMED'
        : 'PENDING';
    if (isAdminCall && body.status) {
      const upper = String(body.status).toUpperCase();
      if (!VALID_STATUSES.includes(upper as any)) {
        throw new BadRequestException(`status must be one of: ${VALID_STATUSES.join(', ')}`);
      }
      initialStatus = upper;
    }

    const incomingCalEventId =
      typeof body.googleCalendarEventId === 'string' && body.googleCalendarEventId.trim()
        ? body.googleCalendarEventId.trim()
        : null;
    const incomingCalEventLink =
      typeof body.googleCalendarEventLink === 'string' && body.googleCalendarEventLink.trim()
        ? body.googleCalendarEventLink.trim()
        : null;

    const createdAppointment = await this.prisma.client.$transaction(async (tx) => {
      // Serialize concurrent booking writes for this salon to prevent double-booking races under ReadCommitted
      await this.acquireTransactionLock(tx, `booking:${salon.id}`);

      // 0. Find or create Customer CRM profile (checking normalized phone)
      let customer = await tx.customer.findUnique({
        where: { salonId_phoneNumber: { salonId: salon.id, phoneNumber: normalizedPhone } },
      });
      if (!customer) {
        customer = await tx.customer.create({
          data: {
            salonId: salon.id,
            firstName: normalizedName.split(' ')[0] || normalizedName,
            lastName: normalizedName.split(' ').slice(1).join(' ') || undefined,
            phoneNumber: normalizedPhone,
            email: customerEmail || undefined,
          },
        });
      }

      // 1. Customer duplicate-booking guard (same customer phone overlapping time window)
      const duplicateForCustomer = await tx.appointment.findFirst({
        where: {
          salonId: salon.id,
          customerPhone: { in: Array.from(new Set([normalizedPhone, String(customerPhone).trim()])) },
          status: { not: 'CANCELLED' },
          startsAt: { lt: end },
          endsAt: { gt: start },
        },
      });
      if (duplicateForCustomer) {
        throw new ConflictException({
          code: 'DUPLICATE_BOOKING',
          message: 'This guest already has an active appointment during the selected time window.',
          existingBookingId: duplicateForCustomer.id,
        });
      }

      // 2. Resolve available stylist & prevent double-booking
      const finalStaffId = await this.resolveAvailableStaffId(
        tx,
        salon.id,
        service,
        stylistId,
        start,
        end,
      );

      // 3. Create the appointment
      const appointment = await tx.appointment.create({
        data: {
          salonId: salon.id,
          customerId: customer.id,
          customerName: normalizedName,
          customerPhone: normalizedPhone,
          customerEmail: customerEmail || null,
          serviceId,
          staffId: finalStaffId,
          startsAt: start,
          endsAt: end,
          notes: notes || null,
          source,
          googleCalendarEventId: incomingCalEventId,
          googleCalendarEventLink: incomingCalEventLink,
          status: initialStatus,
          idempotencyKey: idempotencyKey || undefined,
          consent: true,
          totalValue: service.basePrice,
          finalRevenue: service.offerPrice ?? service.basePrice,
        },
      });

      await this.notifications.scheduleEvent(tx, salon.id, 'BOOKING_CREATED', {
        appointmentId: appointment.id,
        customerName: appointment.customerName,
        startsAt: appointment.startsAt,
        source,
      });

      return appointment;
    }, { maxWait: 5000, timeout: 10000 });

    // 4. Sync to Google Calendar (for WEB & ADMIN, or WHATSAPP if eventId wasn't already supplied)
    const finalAppointment = await this.syncCalendarAfterCreate(
      createdAppointment,
      salon,
      service,
      incomingCalEventId,
      incomingCalEventLink,
    );

    return { data: finalAppointment };
  }

  /**
   * Admin / Staff update for ANY appointment (Web, WhatsApp, or Admin).
   * Re-validates overlaps & duplicates, updates PostgreSQL, and syncs Google Calendar.
   */
  async updateBooking(salonId: string, bookingId: string, body: any) {
    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const existing = await this.prisma.client.appointment.findFirst({
      where: { id: bookingId, salonId: salon.id },
      include: { service: true, staff: SAFE_STAFF_INCLUDE },
    });
    if (!existing) throw new NotFoundException('Booking not found');

    const nextServiceId = body.serviceId ?? existing.serviceId;
    const service =
      nextServiceId === existing.serviceId && existing.service
        ? existing.service
        : await this.prisma.client.service.findUnique({ where: { id: nextServiceId } });
    if (!service || service.salonId !== salon.id) {
      throw new NotFoundException('Service not found');
    }

    const nextStart = body.startsAt ? new Date(body.startsAt) : new Date(existing.startsAt);
    if (isNaN(nextStart.getTime())) {
      throw new BadRequestException('Valid startsAt date is required');
    }

    let durationMin = service.durationMinutes;
    if (body.durationMinutes !== undefined && body.durationMinutes !== null) {
      const d = Number(body.durationMinutes);
      if (!Number.isInteger(d) || d < 5 || d > 480) {
        throw new BadRequestException('durationMinutes must be an integer between 5 and 480');
      }
      durationMin = d;
    } else if (!body.serviceId && existing.startsAt && existing.endsAt) {
      const existingDur = Math.round(
        (new Date(existing.endsAt).getTime() - new Date(existing.startsAt).getTime()) / 60_000,
      );
      if (existingDur >= 5 && existingDur <= 480) {
        durationMin = existingDur;
      }
    }
    const nextEnd = new Date(nextStart.getTime() + durationMin * 60_000);

    let nextStatus = existing.status;
    if (body.status !== undefined && body.status !== null) {
      const upper = String(body.status).toUpperCase();
      if (!VALID_STATUSES.includes(upper as any)) {
        throw new BadRequestException(`status must be one of: ${VALID_STATUSES.join(', ')}`);
      }
      nextStatus = upper;
    }

    const nextCustomerName =
      body.customerName !== undefined ? String(body.customerName).trim() : existing.customerName;
    if (!nextCustomerName) throw new BadRequestException('customerName cannot be empty');

    const nextCustomerPhone =
      body.customerPhone !== undefined
        ? normalizePhoneNumber(body.customerPhone)
        : existing.customerPhone;
    if (!nextCustomerPhone || nextCustomerPhone.replace(/\D/g, '').length < 7) {
      throw new BadRequestException('Please provide a valid customerPhone number');
    }

    const nextCustomerEmail =
      body.customerEmail !== undefined ? body.customerEmail || null : existing.customerEmail;
    const nextNotes = body.notes !== undefined ? body.notes : existing.notes;
    const requestedStylistId =
      body.stylistId !== undefined
        ? body.stylistId === 'any' || body.stylistId === ''
          ? null
          : body.stylistId
        : body.staffId !== undefined
          ? body.staffId === 'any' || body.staffId === ''
            ? null
            : body.staffId
          : existing.staffId;

    const isBecomingCancelled = nextStatus === 'CANCELLED';

    // Validate time-off & business hours when rescheduling an active booking
    const timeChanged =
      nextStart.getTime() !== new Date(existing.startsAt).getTime() ||
      nextEnd.getTime() !== new Date(existing.endsAt).getTime();
    if (!isBecomingCancelled && timeChanged && body.skipHoursCheck !== true) {
      await this.checkBusinessHoursAndTimeOff(salon, requestedStylistId, nextStart, nextEnd);
    }

    const updated = await this.prisma.client.$transaction(async (tx) => {
      await this.acquireTransactionLock(tx, `booking:${salon.id}`);
      let finalStaffId = requestedStylistId;

      if (!isBecomingCancelled) {
        // Customer duplicate guard excluding this booking
        const duplicateForCustomer = await tx.appointment.findFirst({
          where: {
            salonId: salon.id,
            id: { not: bookingId },
            customerPhone: nextCustomerPhone,
            status: { not: 'CANCELLED' },
            startsAt: { lt: nextEnd },
            endsAt: { gt: nextStart },
          },
        });
        if (duplicateForCustomer) {
          throw new ConflictException({
            code: 'DUPLICATE_BOOKING',
            message: 'This guest already has another active appointment during the selected time window.',
            existingBookingId: duplicateForCustomer.id,
          });
        }

        finalStaffId = await this.resolveAvailableStaffId(
          tx,
          salon.id,
          service,
          requestedStylistId,
          nextStart,
          nextEnd,
          bookingId,
        );
      }

      const nextRevenue =
        nextServiceId !== existing.serviceId
          ? (service.offerPrice ?? service.basePrice)
          : existing.finalRevenue;

      const saved = await tx.appointment.update({
        where: { id: bookingId },
        data: {
          customerName: nextCustomerName,
          customerPhone: nextCustomerPhone,
          customerEmail: nextCustomerEmail,
          serviceId: nextServiceId,
          staffId: finalStaffId,
          startsAt: nextStart,
          endsAt: nextEnd,
          notes: nextNotes,
          status: nextStatus,
          totalValue: nextServiceId !== existing.serviceId ? service.basePrice : existing.totalValue,
          finalRevenue: nextRevenue,
        },
        include: {
          customer: true,
          service: true,
          payments: true,
          staff: SAFE_STAFF_INCLUDE,
        },
      });

      await this.notifications.scheduleEvent(tx, salon.id, 'BOOKING_UPDATED', {
        appointmentId: bookingId,
        status: nextStatus,
        startsAt: nextStart,
      });

      return saved;
    }, { maxWait: 5000, timeout: 10000 });

    // Sync changes with Google Calendar
    if (this.googleCalendar?.isAuthorized()) {
      if (isBecomingCancelled) {
        if (existing.googleCalendarEventId) {
          await this.googleCalendar.deleteEvent(existing.googleCalendarEventId);
        }
      } else {
        const calInput = {
          bookingId: updated.id,
          customerName: updated.customerName,
          customerPhone: updated.customerPhone,
          customerEmail: updated.customerEmail,
          serviceName: updated.service?.name || service.name,
          staffName: this.formatStaffName(updated.staff),
          startsAt: new Date(updated.startsAt),
          endsAt: new Date(updated.endsAt),
          source: updated.source || 'WEB',
          status: updated.status,
          price: updated.finalRevenue ?? service.basePrice,
          notes: updated.notes,
          location: this.formatSalonLocation(salon),
          timezone: salon.timezone || 'Asia/Kolkata',
        };

        const calRes = existing.googleCalendarEventId
          ? await this.googleCalendar.updateEvent(existing.googleCalendarEventId, calInput)
          : await this.googleCalendar.createEvent(calInput);

        if (calRes?.eventId && calRes.eventId !== updated.googleCalendarEventId) {
          await this.prisma.client.appointment.update({
            where: { id: bookingId },
            data: {
              googleCalendarEventId: calRes.eventId,
              googleCalendarEventLink: calRes.htmlLink || updated.googleCalendarEventLink,
            },
          });
          (updated as any).googleCalendarEventId = calRes.eventId;
          (updated as any).googleCalendarEventLink = calRes.htmlLink || updated.googleCalendarEventLink;
        }
      }
    }

    return { data: updated };
  }

  /** Busy intervals (non-CANCELLED) overlapping the given IST calendar day. */
  async getBusy(salonId: string, date: string, integrationKey?: string) {
    assertIntegrationKey(integrationKey);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(`${date}T00:00:00Z`).getTime())) {
      throw new BadRequestException('date must be YYYY-MM-DD');
    }
    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const IST_OFFSET_MS = 330 * 60000;
    const dayStart = new Date(new Date(`${date}T00:00:00Z`).getTime() - IST_OFFSET_MS);
    const dayEnd = new Date(dayStart.getTime() + 24 * 3600000);

    const rows = await this.prisma.client.appointment.findMany({
      where: {
        salonId: salon.id,
        status: { not: 'CANCELLED' },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { startsAt: true, endsAt: true, staffId: true },
      orderBy: { startsAt: 'asc' },
    });
    return {
      data: rows.map((r: any) => ({
        startsAt: new Date(r.startsAt).toISOString(),
        endsAt: new Date(r.endsAt).toISOString(),
        staffId: r.staffId,
      })),
    };
  }

  async cancelBooking(salonId: string, bookingId: string) {
    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const appointment = await this.prisma.client.appointment.findFirst({
      where: { id: bookingId, salonId: salon.id },
    });

    if (!appointment) throw new NotFoundException('Booking not found');

    const updated = await this.prisma.client.$transaction(async (tx) => {
      const cancelled = await tx.appointment.update({
        where: { id: bookingId },
        data: { status: 'CANCELLED' },
      });

      await this.notifications.scheduleEvent(tx, salon.id, 'BOOKING_CANCELLED', {
        appointmentId: bookingId,
      });

      return cancelled;
    }, { maxWait: 5000, timeout: 10000 });

    if (appointment.googleCalendarEventId && this.googleCalendar?.isAuthorized()) {
      await this.googleCalendar.deleteEvent(appointment.googleCalendarEventId);
    }

    return { data: updated };
  }

  async completeBooking(salonId: string, bookingId: string) {
    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const appointment = await this.prisma.client.appointment.findFirst({
      where: { id: bookingId, salonId: salon.id },
      include: { customer: true, service: true, staff: SAFE_STAFF_INCLUDE },
    });

    if (!appointment) throw new NotFoundException('Booking not found');
    if (appointment.status === 'COMPLETED') return { data: appointment };

    const result = await this.prisma.client.$transaction(async (tx) => {
      await this.acquireTransactionLock(tx, `loyalty:${bookingId}`);

      const updated = await tx.appointment.update({
        where: { id: bookingId },
        data: { status: 'COMPLETED' },
      });

      if (appointment.customerId) {
        const alreadyAwarded =
          typeof tx.loyaltyTransaction?.findFirst === 'function'
            ? await tx.loyaltyTransaction.findFirst({
                where: { bookingId: appointment.id, type: 'EARN' },
              })
            : null;

        if (!alreadyAwarded) {
          const earnedPoints = Math.floor((appointment.finalRevenue || 0) * 0.10);

          await tx.customer.update({
            where: { id: appointment.customerId },
            data: {
              visitCount: { increment: 1 },
              loyaltyPoints: { increment: earnedPoints },
            },
          });

          if (earnedPoints > 0) {
            await tx.loyaltyTransaction.create({
              data: {
                salonId: salon.id,
                customerId: appointment.customerId,
                bookingId: appointment.id,
                type: 'EARN',
                points: earnedPoints,
                description: `Earned points from booking ${appointment.id}`,
              },
            });
          }
        }
      }

      return updated;
    }, { maxWait: 5000, timeout: 10000 });

    if (appointment.googleCalendarEventId && this.googleCalendar?.isAuthorized()) {
      await this.googleCalendar.updateEvent(appointment.googleCalendarEventId, {
        bookingId: appointment.id,
        customerName: appointment.customerName,
        customerPhone: appointment.customerPhone,
        customerEmail: appointment.customerEmail,
        serviceName: appointment.service?.name || 'Treatment',
        staffName: this.formatStaffName(appointment.staff),
        startsAt: new Date(appointment.startsAt),
        endsAt: new Date(appointment.endsAt),
        source: appointment.source || 'WEB',
        status: 'COMPLETED',
        price: appointment.finalRevenue ?? appointment.totalValue,
        notes: appointment.notes,
        location: this.formatSalonLocation(salon),
        timezone: salon.timezone || 'Asia/Kolkata',
      });
    }

    return { data: result };
  }
}
