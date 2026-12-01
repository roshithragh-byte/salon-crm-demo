import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { JwtAuthGuard } from '../auth/jwt.auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@Controller('salons/:salonId/bookings')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Get()
  async findAll(
    @Param('salonId') salonId: string,
    @Query('date') date?: string,
    @Query('status') status?: string,
    @Query('source') source?: string,
    @Query('staffId') staffId?: string,
    @Query('search') search?: string,
  ) {
    return this.appointmentsService.findAll(salonId, {
      date,
      status,
      source,
      staffId,
      search,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'OWNER', 'STAFF', 'STYLIST')
  @Get(':bookingId')
  async findOne(
    @Param('salonId') salonId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.appointmentsService.findOne(salonId, bookingId);
  }
}
