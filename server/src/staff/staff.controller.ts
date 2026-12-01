import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { StaffService } from './staff.service';
import { JwtAuthGuard } from '../auth/jwt.auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@Controller('salons/:salonId/staff')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'OWNER')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get('admin')
  async listAdminStaff(@Param('salonId') salonId: string) {
    return this.staffService.listAdminStaff(salonId);
  }

  @Get(':staffId')
  async getStaffDetail(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
  ) {
    return this.staffService.getStaffDetail(salonId, staffId);
  }

  @Post()
  async createStaff(
    @Param('salonId') salonId: string,
    @Body() body: any,
  ) {
    return this.staffService.createStaff(salonId, body);
  }

  @Patch(':staffId')
  async updateStaff(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
    @Body() body: any,
  ) {
    return this.staffService.updateStaff(salonId, staffId, body);
  }

  @Put(':staffId/services')
  async updateStaffServices(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
    @Body() body: { serviceIds: string[] },
  ) {
    return this.staffService.updateStaffServices(salonId, staffId, body.serviceIds || []);
  }

  @Put(':staffId/schedule')
  async updateStaffSchedule(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
    @Body()
    body: {
      schedules: Array<{
        dayOfWeek: number;
        startTime: string; // "HH:MM"
        endTime: string;   // "HH:MM"
        isActive: boolean;
      }>;
    },
  ) {
    return this.staffService.updateStaffSchedule(salonId, staffId, body.schedules || []);
  }

  @Post(':staffId/time-offs')
  async addTimeOff(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
    @Body() body: { startsAt: string; endsAt: string; reason?: string },
  ) {
    return this.staffService.addTimeOff(salonId, staffId, body);
  }

  @Delete(':staffId/time-offs/:timeOffId')
  async deleteTimeOff(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
    @Param('timeOffId') timeOffId: string,
  ) {
    return this.staffService.deleteTimeOff(salonId, staffId, timeOffId);
  }

  @Patch(':staffId/enable')
  async enableStaff(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
  ) {
    return this.staffService.setStaffStatus(salonId, staffId, true);
  }

  @Patch(':staffId/disable')
  async disableStaff(
    @Param('salonId') salonId: string,
    @Param('staffId') staffId: string,
  ) {
    return this.staffService.setStaffStatus(salonId, staffId, false);
  }
}
