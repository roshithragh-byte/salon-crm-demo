import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleCalendarService } from '../calendar/google-calendar.service';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  async getDashboardMetrics(salonId: string) {
    const salon = await this.prisma.client.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    // 1. Total Revenue (from CONFIRMED and COMPLETED bookings)
    const revenueResult = await this.prisma.client.appointment.aggregate({
      where: { salonId: salon.id, status: { in: ['CONFIRMED', 'COMPLETED'] } },
      _sum: { finalRevenue: true },
    });
    const totalRevenue = revenueResult._sum.finalRevenue || 0;

    // 2. Total Bookings (non-cancelled & total)
    const [totalBookings, activeBookingsCount, totalCustomers] = await Promise.all([
      this.prisma.client.appointment.count({ where: { salonId: salon.id } }),
      this.prisma.client.appointment.count({
        where: { salonId: salon.id, status: { not: 'CANCELLED' } },
      }),
      this.prisma.client.customer.count({ where: { salonId: salon.id } }),
    ]);

    // 3. Bookings breakdown by source (WEB / WHATSAPP / ADMIN)
    const sourceGroups = await this.prisma.client.appointment.groupBy({
      by: ['source'],
      where: { salonId: salon.id, status: { not: 'CANCELLED' } },
      _count: { id: true },
    });
    const bookingsBySource: Record<string, number> = { WEB: 0, WHATSAPP: 0, ADMIN: 0 };
    for (const g of sourceGroups) {
      bookingsBySource[g.source || 'WEB'] = g._count.id;
    }

    // 4. Upcoming Appointments (from start of today IST onwards, with joined service & staff)
    const IST_OFFSET_MS = 330 * 60_000;
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    const startOfTodayIst = new Date(
      Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 0, 0, 0) -
        IST_OFFSET_MS,
    );

    const upcomingAppointments = await this.prisma.client.appointment.findMany({
      where: {
        salonId: salon.id,
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { gte: startOfTodayIst },
      },
      include: {
        service: { select: { id: true, name: true, durationMinutes: true, basePrice: true, offerPrice: true } },
        staff: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { startsAt: 'asc' },
      take: 15,
    });

    // 5. Top Services
    const serviceCounts = await this.prisma.client.appointment.groupBy({
      by: ['serviceId'],
      where: { salonId: salon.id, status: { not: 'CANCELLED' } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 3,
    });

    const serviceIds = serviceCounts.map((sc) => sc.serviceId);
    const servicesById = new Map(
      serviceIds.length > 0
        ? (
            await this.prisma.client.service.findMany({
              where: { id: { in: serviceIds } },
              select: { id: true, name: true },
            })
          ).map((s) => [s.id, s.name])
        : [],
    );

    const topServices = serviceCounts.map((sc) => ({
      name: servicesById.get(sc.serviceId) || 'Unknown Service',
      count: sc._count.id,
    }));

    return {
      data: {
        totalRevenue,
        totalBookings,
        activeBookingsCount,
        totalCustomers,
        bookingsBySource,
        upcomingAppointments,
        topServices,
        calendarStatus: this.googleCalendar?.getStatus() ?? {
          configured: false,
          authorized: false,
          healthy: false,
          mode: null,
          calendarId: 'primary',
          lastError: null,
        },
      },
    };
  }
}
