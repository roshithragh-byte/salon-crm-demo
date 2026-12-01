import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as argon2 from 'argon2';
import { Role } from '@prisma/client';

const ALLOWED_STAFF_ROLES: Role[] = [Role.OWNER, Role.ADMIN, Role.STYLIST, Role.STAFF];

function parseHhMmToDbTime(hhmm: string): Date {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) throw new BadRequestException(`Invalid time format "${hhmm}" (expected HH:MM)`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) {
    throw new BadRequestException(`Invalid time "${hhmm}"`);
  }
  return new Date(Date.UTC(1970, 0, 1, h, min, 0, 0));
}

function formatDbTime(d: Date): string {
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveSalon(salonId: string) {
    const salon = await this.prisma.salon.findFirst({
      where: { OR: [{ id: salonId }, { slug: salonId }] },
    });
    if (!salon) throw new NotFoundException('Salon not found');
    return salon;
  }

  async listAdminStaff(salonId: string) {
    const salon = await this.resolveSalon(salonId);

    const members = await this.prisma.salonMember.findMany({
      where: { salonId: salon.id },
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
            createdAt: true,
          },
        },
        staffServices: {
          include: {
            service: { select: { id: true, name: true } },
          },
        },
        staffSchedules: {
          orderBy: { dayOfWeek: 'asc' },
        },
        _count: {
          select: { appointments: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      data: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        isActive: m.isActive,
        name: `${m.user.firstName} ${m.user.lastName || ''}`.trim(),
        firstName: m.user.firstName,
        lastName: m.user.lastName,
        email: m.user.email,
        phoneNumber: m.user.phoneNumber,
        createdAt: m.createdAt,
        services: m.staffServices.map((ss) => ss.service),
        serviceCount: m.staffServices.length,
        appointmentCount: m._count.appointments,
        schedules: m.staffSchedules.map((sc) => ({
          id: sc.id,
          dayOfWeek: sc.dayOfWeek,
          startTime: formatDbTime(sc.startTime),
          endTime: formatDbTime(sc.endTime),
          isActive: sc.isActive,
        })),
      })),
    };
  }

  async getStaffDetail(salonId: string, staffId: string) {
    const salon = await this.resolveSalon(salonId);

    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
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
            createdAt: true,
          },
        },
        staffServices: {
          include: {
            service: {
              select: { id: true, name: true, durationMinutes: true, basePrice: true, offerPrice: true },
            },
          },
        },
        staffSchedules: {
          orderBy: { dayOfWeek: 'asc' },
        },
        staffTimeOffs: {
          orderBy: { startsAt: 'desc' },
          take: 20,
        },
        appointments: {
          include: {
            service: { select: { id: true, name: true } },
          },
          orderBy: { startsAt: 'desc' },
          take: 20,
        },
      },
    });

    if (!member) throw new NotFoundException('Staff member not found');

    return {
      data: {
        id: member.id,
        userId: member.userId,
        role: member.role,
        isActive: member.isActive,
        name: `${member.user.firstName} ${member.user.lastName || ''}`.trim(),
        firstName: member.user.firstName,
        lastName: member.user.lastName,
        email: member.user.email,
        phoneNumber: member.user.phoneNumber,
        createdAt: member.createdAt,
        serviceIds: member.staffServices.map((ss) => ss.serviceId),
        services: member.staffServices.map((ss) => ss.service),
        schedules: member.staffSchedules.map((sc) => ({
          id: sc.id,
          dayOfWeek: sc.dayOfWeek,
          startTime: formatDbTime(sc.startTime),
          endTime: formatDbTime(sc.endTime),
          isActive: sc.isActive,
        })),
        timeOffs: member.staffTimeOffs,
        appointments: member.appointments,
      },
    };
  }

  async createStaff(salonId: string, data: any) {
    const salon = await this.resolveSalon(salonId);
    const actualSalonId = salon.id;

    // Support both { firstName, lastName } and legacy { name }
    let firstName = (data.firstName || '').trim();
    let lastName = (data.lastName || '').trim();
    if (!firstName && data.name) {
      const parts = String(data.name).trim().split(/\s+/);
      firstName = parts[0] || '';
      lastName = parts.slice(1).join(' ');
    }

    const email = (data.email || '').trim().toLowerCase();
    const phoneNumber = (data.phoneNumber || '').trim() || null;
    const password = data.password;
    const roleStr = String(data.role || 'STYLIST').toUpperCase() as Role;

    if (!firstName) throw new BadRequestException('firstName (or name) is required');
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      throw new BadRequestException('A valid email is required');
    }
    if (!ALLOWED_STAFF_ROLES.includes(roleStr)) {
      throw new BadRequestException(`role must be one of: ${ALLOWED_STAFF_ROLES.join(', ')}`);
    }

    let user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      if (!password || String(password).length < 6) {
        throw new BadRequestException('password must be at least 6 characters for a new staff account');
      }
      const passwordHash = await argon2.hash(String(password));
      user = await this.prisma.user.create({
        data: {
          email,
          firstName,
          lastName: lastName || '',
          phoneNumber,
          passwordHash,
          isActive: true,
        },
      });
    }

    const existingMember = await this.prisma.salonMember.findUnique({
      where: { salonId_userId: { salonId: actualSalonId, userId: user.id } },
    });

    if (existingMember) {
      throw new ConflictException('User is already a staff member of this salon');
    }

    const member = await this.prisma.$transaction(async (tx) => {
      const created = await tx.salonMember.create({
        data: {
          salonId: actualSalonId,
          userId: user!.id,
          role: roleStr,
          isActive: true,
        },
      });

      // Auto-assign selected services (or all active salon services if none specified) so staff is immediately bookable
      let serviceIds: string[] = Array.isArray(data.serviceIds) ? data.serviceIds : [];
      if (serviceIds.length === 0) {
        const allServices = await tx.service.findMany({
          where: { salonId: actualSalonId, isActive: true },
          select: { id: true },
        });
        serviceIds = allServices.map((s) => s.id);
      }
      if (serviceIds.length > 0) {
        await tx.staffService.createMany({
          data: serviceIds.map((serviceId) => ({
            staffMemberId: created.id,
            serviceId,
          })),
          skipDuplicates: true,
        });
      }

      // Auto-seed default weekly working schedule (mirroring salon business hours or 09:30-20:30)
      const bizHours = await tx.salonBusinessHour.findMany({
        where: { salonId: actualSalonId },
        orderBy: { dayOfWeek: 'asc' },
      });

      const defaultSchedules =
        bizHours.length > 0
          ? bizHours.map((bh) => ({
              salonMemberId: created.id,
              dayOfWeek: bh.dayOfWeek,
              startTime: bh.openTime,
              endTime: bh.closeTime,
              isActive: !bh.isClosed,
            }))
          : [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
              salonMemberId: created.id,
              dayOfWeek,
              startTime: parseHhMmToDbTime('09:30'),
              endTime: parseHhMmToDbTime('20:30'),
              isActive: true,
            }));

      await tx.staffSchedule.createMany({ data: defaultSchedules });

      return created;
    });

    return this.getStaffDetail(salonId, member.id);
  }

  async updateStaff(salonId: string, staffId: string, data: any) {
    const salon = await this.resolveSalon(salonId);

    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
      include: { user: true },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const userUpdate: any = {};
    if (data.firstName !== undefined) {
      const fn = String(data.firstName).trim();
      if (!fn) throw new BadRequestException('firstName cannot be empty');
      userUpdate.firstName = fn;
    }
    if (data.lastName !== undefined) {
      userUpdate.lastName = String(data.lastName).trim();
    }
    if (data.phoneNumber !== undefined) {
      userUpdate.phoneNumber = String(data.phoneNumber).trim() || null;
    }
    if (data.password && String(data.password).trim().length > 0) {
      if (String(data.password).length < 6) {
        throw new BadRequestException('password must be at least 6 characters');
      }
      userUpdate.passwordHash = await argon2.hash(String(data.password));
    }

    const memberUpdate: any = {};
    if (data.role !== undefined) {
      const roleStr = String(data.role).toUpperCase() as Role;
      if (!ALLOWED_STAFF_ROLES.includes(roleStr)) {
        throw new BadRequestException(`role must be one of: ${ALLOWED_STAFF_ROLES.join(', ')}`);
      }
      memberUpdate.role = roleStr;
    }
    if (data.isActive !== undefined) {
      memberUpdate.isActive = Boolean(data.isActive);
    }

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({ where: { id: member.userId }, data: userUpdate });
      }
      if (Object.keys(memberUpdate).length > 0) {
        await tx.salonMember.update({ where: { id: member.id }, data: memberUpdate });
      }
    });

    return this.getStaffDetail(salonId, staffId);
  }

  async updateStaffServices(salonId: string, staffId: string, serviceIds: string[]) {
    const salon = await this.resolveSalon(salonId);
    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const validServices = await this.prisma.service.findMany({
      where: { salonId: salon.id, id: { in: serviceIds } },
      select: { id: true },
    });
    const validIds = validServices.map((s) => s.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.staffService.deleteMany({ where: { staffMemberId: member.id } });
      if (validIds.length > 0) {
        await tx.staffService.createMany({
          data: validIds.map((serviceId) => ({
            staffMemberId: member.id,
            serviceId,
          })),
        });
      }
    });

    return this.getStaffDetail(salonId, staffId);
  }

  async updateStaffSchedule(
    salonId: string,
    staffId: string,
    schedules: Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>,
  ) {
    const salon = await this.resolveSalon(salonId);
    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const normalized = schedules.map((s) => {
      const dow = Number(s.dayOfWeek);
      if (!Number.isInteger(dow) || dow < 0 || dow > 6) {
        throw new BadRequestException(`Invalid dayOfWeek: ${s.dayOfWeek}`);
      }
      const startTime = parseHhMmToDbTime(s.startTime);
      const endTime = parseHhMmToDbTime(s.endTime);
      if (s.isActive && startTime >= endTime) {
        throw new BadRequestException(`startTime must be before endTime for day ${dow}`);
      }
      return {
        salonMemberId: member.id,
        dayOfWeek: dow,
        startTime,
        endTime,
        isActive: Boolean(s.isActive),
      };
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.staffSchedule.deleteMany({ where: { salonMemberId: member.id } });
      if (normalized.length > 0) {
        await tx.staffSchedule.createMany({ data: normalized });
      }
    });

    return this.getStaffDetail(salonId, staffId);
  }

  async addTimeOff(
    salonId: string,
    staffId: string,
    body: { startsAt: string; endsAt: string; reason?: string },
  ) {
    const salon = await this.resolveSalon(salonId);
    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const start = new Date(body.startsAt);
    const end = new Date(body.endsAt);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      throw new BadRequestException('Valid startsAt and endsAt (with startsAt < endsAt) are required');
    }

    const created = await this.prisma.staffTimeOff.create({
      data: {
        salonMemberId: member.id,
        startsAt: start,
        endsAt: end,
        reason: body.reason?.trim() || null,
      },
    });
    return { data: created };
  }

  async deleteTimeOff(salonId: string, staffId: string, timeOffId: string) {
    const salon = await this.resolveSalon(salonId);
    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const existing = await this.prisma.staffTimeOff.findFirst({
      where: { id: timeOffId, salonMemberId: member.id },
    });
    if (!existing) throw new NotFoundException('Time-off entry not found');

    await this.prisma.staffTimeOff.delete({ where: { id: timeOffId } });
    return { success: true };
  }

  async setStaffStatus(salonId: string, staffId: string, isActive: boolean) {
    const salon = await this.resolveSalon(salonId);

    const member = await this.prisma.salonMember.findFirst({
      where: { id: staffId, salonId: salon.id },
    });
    if (!member) throw new NotFoundException('Staff member not found');

    const updated = await this.prisma.salonMember.update({
      where: { id: staffId },
      data: { isActive },
    });

    return { data: updated };
  }
}
