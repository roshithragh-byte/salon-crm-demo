import { Injectable, BadRequestException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateBookingDto {
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  serviceId: string;
  stylistId?: string;
  startsAt: string;
  notes?: string;
  status?: string;
}

export interface FindBookingsFilter {
  date?: string;
  status?: string;
  source?: string;
  staffId?: string;
  search?: string;
}

const SAFE_STAFF_INCLUDE = {
  include: {
    user: {
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        avatarUrl: true,
        isActive: true,
      },
    },
  },
};

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(salonId: string, data: CreateBookingDto) {
    if (!salonId) throw new BadRequestException('salonId is required');
    if (!data.customerName) throw new BadRequestException('customerName is required');
    if (!data.customerPhone) throw new BadRequestException('customerPhone is required');
    if (!data.serviceId) throw new BadRequestException('serviceId is required');
    if (!data.startsAt || isNaN(new Date(data.startsAt).getTime())) {
      throw new BadRequestException('Valid startsAt date is required');
    }

    const service = await this.prisma.service.findUnique({
      where: { id: data.serviceId },
    });

    if (!service) {
      throw new NotFoundException('Service not found');
    }

    const start = new Date(data.startsAt);
    const end = new Date(start.getTime() + service.durationMinutes * 60000);

    try {
      return await this.prisma.appointment.create({
        data: {
          salonId,
          customerId: data.customerId,
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          customerEmail: data.customerEmail,
          serviceId: data.serviceId,
          staffId: data.stylistId,
          startsAt: start,
          endsAt: end,
          notes: data.notes,
          status: data.status,
        },
      });
    } catch (error: any) {
      throw new InternalServerErrorException('Failed to create booking: ' + error.message);
    }
  }

  async findAll(salonId: string, filters: FindBookingsFilter = {}) {
    const salon = await this.prisma.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });

    if (!salon) {
      throw new NotFoundException('Salon not found');
    }

    const whereClause: any = { salonId: salon.id };

    if (filters.date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
        throw new BadRequestException('Invalid date format (expected YYYY-MM-DD)');
      }
      const IST_OFFSET_MS = 330 * 60_000;
      const startDate = new Date(new Date(`${filters.date}T00:00:00Z`).getTime() - IST_OFFSET_MS);
      const endDate = new Date(startDate.getTime() + 24 * 3600_000);
      whereClause.startsAt = { gte: startDate, lt: endDate };
    }

    if (filters.status && filters.status !== 'ALL') {
      whereClause.status = filters.status.toUpperCase();
    }

    if (filters.source && filters.source !== 'ALL') {
      whereClause.source = filters.source.toUpperCase();
    }

    if (filters.staffId && filters.staffId !== 'ALL') {
      whereClause.staffId = filters.staffId;
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim();
      whereClause.OR = [
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
      ];
    }

    try {
      const appointments = await this.prisma.appointment.findMany({
        where: whereClause,
        include: {
          customer: true,
          service: true,
          payments: true,
          staff: SAFE_STAFF_INCLUDE,
          salon: true,
        },
        orderBy: {
          startsAt: 'desc',
        },
      });
      return { data: appointments };
    } catch (error: any) {
      throw new InternalServerErrorException('Failed to fetch bookings: ' + error.message);
    }
  }

  async findOne(salonId: string, bookingId: string) {
    const salon = await this.prisma.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');

    const appointment = await this.prisma.appointment.findFirst({
      where: { id: bookingId, salonId: salon.id },
      include: {
        customer: true,
        service: true,
        payments: true,
        staff: SAFE_STAFF_INCLUDE,
        salon: true,
      },
    });

    if (!appointment) throw new NotFoundException('Booking not found');
    return { data: appointment };
  }
}
