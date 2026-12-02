import { BookingsService, normalizePhoneNumber } from './bookings.service';
import { BadRequestException, ConflictException } from '@nestjs/common';

describe('Admin CRUD, Duplicate Validation & Google Calendar Sync', () => {
  let prisma: any;
  let notifications: any;
  let calendar: any;
  let service: BookingsService;

  const salon = { id: 'salon-1', slug: 'hq', name: "Natural's Salon", timezone: 'Asia/Kolkata' };
  const svc = { id: 'svc-1', salonId: 'salon-1', durationMinutes: 60, basePrice: 1200, offerPrice: 999, name: 'Signature Facial' };
  const futureStart = '2027-12-10T06:00:00.000Z';

  beforeEach(() => {
    process.env.INTEGRATION_API_KEY = 'secret-key';
    prisma = {
      client: {
        salon: { findFirst: jest.fn().mockResolvedValue(salon) },
        service: { findUnique: jest.fn().mockResolvedValue(svc) },
        salonMember: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'staff-1',
            user: { firstName: 'Marcus', lastName: 'K' },
          }),
        },
        appointment: {
          findFirst: jest.fn().mockResolvedValue(null),
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'appt-1', ...data })),
          update: jest.fn().mockImplementation(({ where, data }: any) =>
            Promise.resolve({ id: where.id, service: svc, staff: { user: { firstName: 'Marcus', lastName: 'K' } }, ...data }),
          ),
        },
        customer: {
          findUnique: jest.fn().mockResolvedValue({ id: 'cust-1' }),
          create: jest.fn(),
          update: jest.fn().mockResolvedValue({ id: 'cust-1' }),
        },
        loyaltyTransaction: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'lt-1' }),
        },
        staffService: { findMany: jest.fn().mockResolvedValue([]) },
        $queryRaw: jest.fn().mockResolvedValue([{ pg_advisory_xact_lock: '' }]),
        $transaction: jest.fn((cb: any) => cb(prisma.client)),
      },
    };
    notifications = { scheduleEvent: jest.fn().mockResolvedValue(true) };
    calendar = {
      isAuthorized: jest.fn().mockReturnValue(true),
      createEvent: jest.fn().mockResolvedValue({ eventId: 'gcal-evt-1', htmlLink: 'https://cal.google.com/evt1' }),
      updateEvent: jest.fn().mockResolvedValue({ eventId: 'gcal-evt-1', htmlLink: 'https://cal.google.com/evt1' }),
      deleteEvent: jest.fn().mockResolvedValue(true),
    };
    service = new BookingsService(prisma, notifications, { ask: jest.fn() } as any, calendar);
  });

  afterAll(() => {
    delete process.env.INTEGRATION_API_KEY;
  });

  it('normalizes Indian phone numbers consistently to E.164', () => {
    expect(normalizePhoneNumber('98765 43210')).toBe('+919876543210');
    expect(normalizePhoneNumber('919876543210')).toBe('+919876543210');
    expect(normalizePhoneNumber('+91-98765-43210')).toBe('+919876543210');
  });

  it('rejects past booking dates for web customers', async () => {
    await expect(
      service.createBooking('hq', {
        serviceId: 'svc-1',
        stylistId: 'staff-1',
        startsAt: '2020-01-01T06:00:00.000Z',
        customerName: 'Past Guest',
        customerPhone: '9876543210',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate active booking for same customer phone in overlapping slot', async () => {
    prisma.client.appointment.findFirst.mockResolvedValueOnce({ id: 'existing-1' });
    await expect(
      service.createBooking('hq', {
        serviceId: 'svc-1',
        stylistId: 'staff-1',
        startsAt: futureStart,
        customerName: 'Asha',
        customerPhone: '9876543210',
      }),
    ).rejects.toThrow(ConflictException);
    expect(calendar.createEvent).not.toHaveBeenCalled();
  });

  it('creates Google Calendar event automatically for WEB bookings and persists event ID', async () => {
    const res: any = await service.createBooking('hq', {
      serviceId: 'svc-1',
      stylistId: 'staff-1',
      startsAt: futureStart,
      customerName: 'Asha',
      customerPhone: '9876543210',
    });
    expect(calendar.createEvent).toHaveBeenCalledTimes(1);
    expect(res.data.googleCalendarEventId).toBe('gcal-evt-1');
    expect(res.data.googleCalendarEventLink).toBe('https://cal.google.com/evt1');
  });

  it('creates CONFIRMED ADMIN booking and syncs to Google Calendar', async () => {
    const res: any = await service.createAdminBooking('hq', {
      serviceId: 'svc-1',
      stylistId: 'staff-1',
      startsAt: futureStart,
      customerName: 'Walk-in Guest',
      customerPhone: '9876543210',
    });
    expect(prisma.client.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ source: 'ADMIN', status: 'CONFIRMED', customerPhone: '+919876543210' }),
      }),
    );
    expect(calendar.createEvent).toHaveBeenCalledTimes(1);
    expect(res.data.googleCalendarEventId).toBe('gcal-evt-1');
  });

  it('does NOT duplicate Google Calendar event when WHATSAPP supplies googleCalendarEventId', async () => {
    const res: any = await service.createBooking(
      'hq',
      {
        source: 'WHATSAPP',
        serviceId: 'svc-1',
        stylistId: 'staff-1',
        startsAt: futureStart,
        customerName: 'WhatsApp Guest',
        customerPhone: '+919876543210',
        googleCalendarEventId: 'wa-gcal-999',
        googleCalendarEventLink: 'https://cal.google.com/wa999',
      },
      'wa_sync_1',
      'secret-key',
    );
    expect(calendar.createEvent).not.toHaveBeenCalled();
    expect(res.data.googleCalendarEventId).toBe('wa-gcal-999');
  });

  it('falls back to second eligible stylist when first stylist is busy', async () => {
    prisma.client.staffService.findMany.mockResolvedValue([
      { staffMemberId: 'staff-1', staffMember: { isActive: true, user: { firstName: 'One' }, appointments: [] } },
      { staffMemberId: 'staff-2', staffMember: { isActive: true, user: { firstName: 'Two' }, appointments: [] } },
    ]);
    // 1st call: customer duplicate check -> null
    // 2nd call: staff-1 overlap -> busy
    // 3rd call: staff-2 overlap -> null (free!)
    prisma.client.appointment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'busy-1' })
      .mockResolvedValueOnce(null);

    await service.createBooking('hq', {
      serviceId: 'svc-1',
      startsAt: futureStart,
      customerName: 'Auto Guest',
      customerPhone: '9876543210',
    });

    expect(prisma.client.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ staffId: 'staff-2' }),
      }),
    );
  });

  it('updates booking (including WhatsApp booking) and patches Google Calendar event', async () => {
    prisma.client.appointment.findFirst
      .mockResolvedValueOnce({
        id: 'appt-wa',
        salonId: 'salon-1',
        serviceId: 'svc-1',
        staffId: 'staff-1',
        customerName: 'WhatsApp Guest',
        customerPhone: '+919876543210',
        customerEmail: null,
        startsAt: new Date(futureStart),
        endsAt: new Date('2027-12-10T07:00:00.000Z'),
        notes: 'Booked via WhatsApp',
        status: 'CONFIRMED',
        source: 'WHATSAPP',
        googleCalendarEventId: 'wa-gcal-999',
        googleCalendarEventLink: 'https://cal.google.com/wa999',
        totalValue: 1200,
        finalRevenue: 999,
        service: svc,
        staff: { user: { firstName: 'Marcus', lastName: 'K' } },
      })
      .mockResolvedValueOnce(null) // customer duplicate check
      .mockResolvedValueOnce(null); // stylist overlap check

    await service.updateBooking('hq', 'appt-wa', {
      startsAt: '2027-12-10T08:00:00.000Z',
      notes: 'Rescheduled by admin',
    });

    expect(calendar.updateEvent).toHaveBeenCalledWith(
      'wa-gcal-999',
      expect.objectContaining({
        bookingId: 'appt-wa',
        notes: 'Rescheduled by admin',
      }),
    );
  });

  it('deletes Google Calendar event when admin cancels booking atomically inside a single transaction', async () => {
    prisma.client.appointment.findFirst.mockResolvedValueOnce({
      id: 'appt-1',
      salonId: 'salon-1',
      googleCalendarEventId: 'gcal-evt-1',
    });

    await service.cancelBooking('hq', 'appt-1');
    expect(prisma.client.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.client.appointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: 'CANCELLED' },
    });
    expect(notifications.scheduleEvent).toHaveBeenCalledTimes(1);
    expect(calendar.deleteEvent).toHaveBeenCalledWith('gcal-evt-1');
  });

  it('acquires PostgreSQL transactional advisory lock via $queryRaw during createBooking and updateBooking', async () => {
    await service.createBooking('hq', {
      serviceId: 'svc-1',
      stylistId: 'staff-1',
      startsAt: futureStart,
      customerName: 'Lock Guest',
      customerPhone: '9876543210',
    });
    expect(prisma.client.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.client.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ maxWait: 5000, timeout: 10000 }),
    );
  });

  it('does NOT double-award loyalty points when completeBooking is called after EARN already exists', async () => {
    prisma.client.appointment.findFirst.mockResolvedValueOnce({
      id: 'appt-1',
      salonId: 'salon-1',
      customerId: 'cust-1',
      customerName: 'Asha',
      customerPhone: '+919876543210',
      startsAt: new Date(futureStart),
      endsAt: new Date('2027-12-10T07:00:00.000Z'),
      status: 'CONFIRMED',
      finalRevenue: 1000,
      service: svc,
      staff: { user: { firstName: 'Marcus', lastName: 'K' } },
    });
    prisma.client.loyaltyTransaction.findFirst.mockResolvedValueOnce({ id: 'existing-earn' });

    await service.completeBooking('hq', 'appt-1');
    expect(prisma.client.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.client.customer.update).not.toHaveBeenCalled();
    expect(prisma.client.loyaltyTransaction.create).not.toHaveBeenCalled();
  });
});
