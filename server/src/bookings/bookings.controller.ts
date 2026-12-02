import { Controller, Post, Body, Param, Patch, Headers, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { BookingsService } from './bookings.service';
import { JwtAuthGuard } from '../auth/jwt.auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@Controller('salons/:salonId/bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  // Public customer booking endpoint (WEB) + key-guarded WHATSAPP sync endpoint
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @Post()
  async createBooking(
    @Param('salonId') salonId: string,
    @Body() body: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-integration-key') integrationKey?: string,
  ) {
    return this.bookingsService.createBooking(salonId, body, idempotencyKey, integrationKey);
  }

  // Authenticated Admin / Staff booking creation (walk-in / phone bookings)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Post('admin')
  async createAdminBooking(
    @Param('salonId') salonId: string,
    @Body() body: any,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.bookingsService.createAdminBooking(salonId, body, idempotencyKey);
  }

  // Authenticated Admin / Staff edit, reschedule, reassign, or status update (Web, WhatsApp, or Admin bookings)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Patch(':bookingId')
  async updateBooking(
    @Param('salonId') salonId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: any,
  ) {
    return this.bookingsService.updateBooking(salonId, bookingId, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Patch(':bookingId/cancel')
  async cancelBooking(
    @Param('salonId') salonId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookingsService.cancelBooking(salonId, bookingId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Post(':bookingId/complete')
  async completeBooking(
    @Param('salonId') salonId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookingsService.completeBooking(salonId, bookingId);
  }
}
