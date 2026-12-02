import {
  Controller,
  Get,
  Param,
  Post,
  Patch,
  Body,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  HttpCode,
  UseGuards,
  Optional,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';
import { JwtAuthGuard } from './auth/jwt.auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';
import { GoogleCalendarService } from './calendar/google-calendar.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}


  private async resolveSalonId(salonId: string): Promise<string | null> {
    if (salonId === 'default-salon-id') {
      const salon = await this.prisma.salon.findFirst({ where: { slug: 'hq' } })
        ?? await this.prisma.salon.findFirst();
      return salon?.id ?? null;
    }
    const salon = await this.prisma.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    return salon?.id ?? null;
  }

  @SkipThrottle()
  @Get('health')
  async getHealth(): Promise<{ status: string; database: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ...this.appService.getHealth(), database: 'connected' };
    } catch {
      throw new ServiceUnavailableException('Database unreachable');
    }
  }

  @Get('salons/:salonId/services')
  async getServices(@Param('salonId') salonId: string) {
    const actualSalonId = await this.resolveSalonId(salonId);
    if (!actualSalonId) return { data: [] };
    const services = await this.prisma.service.findMany({
      where: { isActive: true, salonId: actualSalonId },
      orderBy: { displayOrder: "asc" },
      select: { id: true, name: true, durationMinutes: true, basePrice: true, offerPrice: true },
    });
    return { data: services };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER')
  @Get('salons/:salonId/services/admin')
  async getAdminServices(@Param('salonId') salonId: string) {
    const actualSalonId = await this.resolveSalonId(salonId);
    if (!actualSalonId) return { data: [] };
    const [services, categories] = await Promise.all([
      this.prisma.service.findMany({
        where: { salonId: actualSalonId },
        include: { category: { select: { id: true, name: true } } },
        orderBy: [{ isActive: 'desc' }, { displayOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.serviceCategory.findMany({
        where: { salonId: actualSalonId },
        orderBy: { displayOrder: 'asc' },
        select: { id: true, name: true, slug: true },
      }),
    ]);
    return { data: services, categories };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER')
  @Post('salons/:salonId/services')
  async createService(@Param('salonId') salonId: string, @Body() body: any) {
    const actualSalonId = await this.resolveSalonId(salonId);
    if (!actualSalonId) throw new NotFoundException('Salon not found');

    const name = String(body.name || '').trim();
    const durationMinutes = Number(body.durationMinutes);
    const basePrice = Number(body.basePrice);
    const offerPrice = body.offerPrice !== undefined && body.offerPrice !== null && body.offerPrice !== ''
      ? Number(body.offerPrice)
      : null;

    if (!name) throw new BadRequestException('name is required');
    if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
      throw new BadRequestException('durationMinutes must be an integer between 5 and 480');
    }
    if (isNaN(basePrice) || basePrice < 0) {
      throw new BadRequestException('basePrice must be a valid positive number');
    }

    let categoryId = body.categoryId;
    if (!categoryId) {
      let defaultCat = await this.prisma.serviceCategory.findFirst({ where: { salonId: actualSalonId } });
      if (!defaultCat) {
        defaultCat = await this.prisma.serviceCategory.create({
          data: { salonId: actualSalonId, name: 'Signature Rituals', slug: 'signature-rituals' },
        });
      }
      categoryId = defaultCat.id;
    }

    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'service';
    const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const svc = await tx.service.create({
        data: {
          salonId: actualSalonId,
          categoryId,
          name,
          slug,
          description: body.description?.trim() || null,
          durationMinutes,
          basePrice,
          offerPrice,
          isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        },
        include: { category: { select: { id: true, name: true } } },
      });

      // Automatically assign active staff so new treatments are immediately bookable
      const activeStaff = await tx.salonMember.findMany({
        where: { salonId: actualSalonId, isActive: true },
        select: { id: true },
      });
      if (activeStaff.length > 0) {
        await tx.staffService.createMany({
          data: activeStaff.map((st) => ({ staffMemberId: st.id, serviceId: svc.id })),
          skipDuplicates: true,
        });
      }
      return svc;
    });

    return { data: created };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER')
  @Patch('salons/:salonId/services/:serviceId')
  async updateService(
    @Param('salonId') salonId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: any,
  ) {
    const actualSalonId = await this.resolveSalonId(salonId);
    if (!actualSalonId) throw new NotFoundException('Salon not found');

    const existing = await this.prisma.service.findFirst({
      where: { id: serviceId, salonId: actualSalonId },
    });
    if (!existing) throw new NotFoundException('Service not found');

    const updateData: any = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw new BadRequestException('name cannot be empty');
      updateData.name = name;
    }
    if (body.description !== undefined) updateData.description = body.description?.trim() || null;
    if (body.durationMinutes !== undefined) {
      const d = Number(body.durationMinutes);
      if (!Number.isInteger(d) || d < 5 || d > 480) {
        throw new BadRequestException('durationMinutes must be an integer between 5 and 480');
      }
      updateData.durationMinutes = d;
    }
    if (body.basePrice !== undefined) {
      const p = Number(body.basePrice);
      if (isNaN(p) || p < 0) throw new BadRequestException('basePrice must be a valid positive number');
      updateData.basePrice = p;
    }
    if (body.offerPrice !== undefined) {
      updateData.offerPrice = body.offerPrice === null || body.offerPrice === '' ? null : Number(body.offerPrice);
    }
    if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
    if (body.categoryId !== undefined && body.categoryId) updateData.categoryId = body.categoryId;

    const updated = await this.prisma.service.update({
      where: { id: serviceId },
      data: updateData,
      include: { category: { select: { id: true, name: true } } },
    });

    return { data: updated };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Get('admin/calendar/status')
  getCalendarStatus() {
    return {
      data: this.googleCalendar?.getStatus() ?? {
        configured: false,
        authorized: false,
        healthy: false,
        mode: null,
        calendarId: 'primary',
        lastError: null,
      },
    };
  }

  @Get('salons/:salonId/staff')
  async getStaff(@Param('salonId') salonId: string) {
    const actualSalonId = await this.resolveSalonId(salonId);
    if (!actualSalonId) return { data: [] };
    const members = await this.prisma.salonMember.findMany({
      where: { isActive: true, salonId: actualSalonId },
      select: { id: true, user: { select: { firstName: true, lastName: true } } },
    });
    return { data: members.map(m => ({ id: m.id, name: `${m.user.firstName} ${m.user.lastName}`.trim() })) };
  }

  @Throttle({ default: { ttl: 60_000, limit: 15 } })
  @Post('subscribe')
  @HttpCode(200)
  async subscribe(@Body() body: { email: string }) {
    const email = (body.email || '').trim();
    const emailRe = /^\S+@\S+\.\S+$/;
    if (!email || !emailRe.test(email)) {
      throw new BadRequestException('Invalid email');
    }
    const existing = await this.prisma.subscription.findUnique({ where: { email } });
    if (existing) {
      return { success: true, alreadySubscribed: true };
    }
    await this.prisma.subscription.create({ data: { email } });
    return { success: true };
  }

  @Get('home')
  async getHomeData() {
    const [packages, standardServices, reviews] = await Promise.all([
      this.prisma.service.findMany({
        where: { isActive: true },
        orderBy: { displayOrder: "desc" },
        take: 3,
        select: { id: true, name: true, description: true, basePrice: true, durationMinutes: true },
      }),
      this.prisma.service.findMany({
        where: { isActive: true },
        orderBy: { displayOrder: "asc" },
        take: 6,
        select: { id: true, name: true, description: true, basePrice: true, durationMinutes: true },
      }),
      this.prisma.review.findMany({
        where: { verified: true },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, authorName: true, rating: true, content: true, source: true, verified: true, createdAt: true, updatedAt: true },
      }),
    ]);
    return { data: { packages, standardServices, reviews } };
  }

  @Get('salons/:salonId/services/:serviceId')
  async getServiceOld(@Param('salonId') salonId: string, @Param('serviceId') serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId, salonId: salonId }
    });
    if (!service) {
      throw new BadRequestException('Service not found for this salon');
    }
    return { data: service };
  }

  @Get('services/:serviceId')
  async getService(@Param('serviceId') serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      include: {
        category: true,
        addonsAsBase: {
          include: {
            addonService: true
          }
        }
      }
    });
    if (!service) {
      throw new BadRequestException('Service not found');
    }
    return { data: service };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER')
  @Post('admin/reset-database')
  @HttpCode(200)
  async resetDatabaseData() {
    if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DB_RESET !== 'true') {
      throw new ForbiddenException(
        'Database reset endpoint is disabled in production and requires ALLOW_DB_RESET=true in non-production environments.',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      // Delete transactional tables in foreign-key dependency order
      const deletedPayments = await tx.payment.deleteMany({});
      const deletedLoyalty = await tx.loyaltyTransaction.deleteMany({});
      const deletedAppointments = await tx.appointment.deleteMany({});
      const deletedCustomers = await tx.customer.deleteMany({});
      const deletedReviews = await tx.review.deleteMany({});
      const deletedOutbox = await tx.outboxEvent.deleteMany({});
      const deletedSubscriptions = await tx.subscription.deleteMany({});
      const deletedAudits = await tx.auditLog.deleteMany({});

      return {
        success: true,
        message: 'Transactional and customer database records cleared successfully.',
        cleared: {
          payments: deletedPayments.count,
          loyaltyTransactions: deletedLoyalty.count,
          appointments: deletedAppointments.count,
          customers: deletedCustomers.count,
          reviews: deletedReviews.count,
          outboxEvents: deletedOutbox.count,
          subscriptions: deletedSubscriptions.count,
          auditLogs: deletedAudits.count,
        }
      };
    });
  }
}