import { ApiClient } from './client';

export interface CalendarStatus {
  configured: boolean;
  authorized: boolean;
  healthy: boolean;
  mode: 'service_account' | 'oauth2' | null;
  calendarId: string;
  lastError: string | null;
}

export interface DashboardData {
  totalRevenue: number;
  totalBookings: number;
  activeBookingsCount?: number;
  totalCustomers?: number;
  bookingsBySource?: Record<string, number>;
  calendarStatus?: CalendarStatus;
  upcomingAppointments: Array<{
    id: string;
    customerName: string;
    customerPhone?: string;
    startsAt: string;
    endsAt?: string;
    status: string;
    source?: string;
    serviceId?: string;
    serviceName?: string;
    service?: { id: string; name: string; durationMinutes?: number; basePrice?: number; offerPrice?: number | null };
    staff?: { id: string; user?: { firstName?: string; lastName?: string } };
    notes?: string | null;
    googleCalendarEventId?: string | null;
    googleCalendarEventLink?: string | null;
  }>;
  topServices: Array<{
    name: string;
    count: number;
  }>;
}

export interface BookingData {
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  serviceId: string;
  stylistId: string | null;
  startsAt: string;
  notes: string | null;
  status?: string;
  allowPast?: boolean;
  skipHoursCheck?: boolean;
}

export interface UpdateBookingData {
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string | null;
  serviceId?: string;
  stylistId?: string | null;
  startsAt?: string;
  durationMinutes?: number;
  notes?: string | null;
  status?: string;
  skipHoursCheck?: boolean;
}

export interface BookingRecord {
  id: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string | null;
  serviceId: string;
  serviceName?: string;
  service?: { id?: string; name: string; durationMinutes?: number; basePrice?: number; offerPrice?: number | null };
  staffId?: string | null;
  staff?: { id?: string; user?: { firstName?: string; lastName?: string; email?: string } };
  startsAt: string;
  endsAt?: string;
  status: string;
  source?: string;
  notes?: string | null;
  totalValue?: number | null;
  finalRevenue?: number | null;
  googleCalendarEventId?: string | null;
  googleCalendarEventLink?: string | null;
  payments?: Array<{ id: string; status: string; amount: number }>;
  createdAt?: string;
}

export interface Service {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number | null;
  basePrice?: number;
  offerPrice?: number | null;
  isActive?: boolean;
  categoryId?: string;
  category?: { id: string; name: string };
}

export interface ServiceCategoryItem {
  id: string;
  name: string;
  slug: string;
}

export interface Staff {
  id: string;
  name: string;
}

export interface StaffScheduleItem {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface StaffTimeOffItem {
  id: string;
  salonMemberId: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
}

export interface AdminStaffRecord {
  id: string;
  userId: string;
  role: string;
  isActive: boolean;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string | null;
  createdAt: string;
  services: Array<{ id: string; name: string; durationMinutes?: number; basePrice?: number; offerPrice?: number | null }>;
  serviceIds?: string[];
  serviceCount?: number;
  appointmentCount?: number;
  schedules: StaffScheduleItem[];
  timeOffs?: StaffTimeOffItem[];
  appointments?: BookingRecord[];
}

export interface AvailabilityResponse {
  data: {
    slots: Array<{
      starts_at: string;
      ends_at?: string;
      stylist_id?: string;
    }>;
  };
}

export interface PaymentResponse {
  data: {
    providerOrderId: string;
  };
}

export interface AuthResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    salonId: string;
  };
}

export interface CustomerRecord {
  id: string;
  firstName: string;
  lastName?: string | null;
  phoneNumber?: string;
  email?: string | null;
  visitCount?: number;
  loyaltyPoints?: number;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  authorName: string;
  rating: number;
  content: string;
  source?: string;
  aiTopic?: string | null;
  aiSentiment?: number | null;
  aiConfidence?: number | null;
  createdAt?: string;
}

export interface ReviewSummary {
  avgSentiment?: number;
  totalAnalysed?: number;
  topicBreakdown?: Record<string, number>;
}

export interface UserProfileRecord {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
}

export const ServicesApi = {
  getHomeData: () => ApiClient.get<unknown>('/home', false, { cache: 'no-store' }),
  getServiceDetails: (id: string) => ApiClient.get<unknown>(`/services/${id}`, false, { cache: 'no-store' }),
  getAdminServices: (salonId = 'hq') =>
    ApiClient.get<{ data: Service[]; categories: ServiceCategoryItem[] }>(`/salons/${salonId}/services/admin`, true, { cache: 'no-store' }),
  createService: (
    salonId: string,
    data: { name: string; description?: string; durationMinutes: number; basePrice: number; offerPrice?: number | null; categoryId?: string; isActive?: boolean },
  ) => ApiClient.post<{ data: Service }>(`/salons/${salonId}/services`, data, true),
  updateService: (
    salonId: string,
    serviceId: string,
    data: { name?: string; description?: string; durationMinutes?: number; basePrice?: number; offerPrice?: number | null; categoryId?: string; isActive?: boolean },
  ) => ApiClient.patch<{ data: Service }>(`/salons/${salonId}/services/${serviceId}`, data, true),
};

export const BookingApi = {
  getAvailableServices: (salonId = 'hq') => ApiClient.get<{ data: Service[] }>(`/salons/${salonId}/services`, false, { cache: 'no-store' }),
  getAvailableStaff: (salonId = 'hq') => ApiClient.get<{ data: Staff[] }>(`/salons/${salonId}/staff`, false, { cache: 'no-store' }),
  createBooking: (salonId: string, data: BookingData, idempotencyKey?: string) =>
    ApiClient.post<{ data: BookingData & { id: string } }>(
      `/salons/${salonId}/bookings`,
      data,
      false,
      idempotencyKey ? { headers: { 'idempotency-key': idempotencyKey } } : undefined
    ),
  createAdminBooking: (salonId: string, data: BookingData, idempotencyKey?: string) =>
    ApiClient.post<{ data: BookingRecord }>(
      `/salons/${salonId}/bookings/admin`,
      data,
      true,
      idempotencyKey ? { headers: { 'idempotency-key': idempotencyKey } } : undefined
    ),
  updateBooking: (salonId: string, bookingId: string, data: UpdateBookingData) =>
    ApiClient.patch<{ data: BookingRecord }>(`/salons/${salonId}/bookings/${bookingId}`, data, true),
  cancelBooking: (salonId: string, bookingId: string) =>
    ApiClient.patch<{ data: BookingRecord }>(`/salons/${salonId}/bookings/${bookingId}/cancel`, {}, true),
  completeBooking: (salonId: string, bookingId: string) =>
    ApiClient.post<{ data: BookingRecord }>(`/salons/${salonId}/bookings/${bookingId}/complete`, {}, true),
  getAvailability: (salonId: string, date: string, serviceId: string, stylistId?: string, options?: { signal?: AbortSignal }) => {
    const params = new URLSearchParams({ date, service_id: serviceId });
    if (stylistId) params.append('stylist_id', stylistId);
    return ApiClient.get<AvailabilityResponse>(`/salons/${salonId}/availability?${params.toString()}`, false, options);
  },
  initializePayment: (salonId: string, bookingId: string, idempotencyKey?: string) =>
    ApiClient.post<PaymentResponse>(
      `/salons/${salonId}/bookings/${bookingId}/payment`,
      {},
      false,
      idempotencyKey ? { headers: { 'idempotency-key': idempotencyKey } } : undefined
    ),
  getBookings: (
    salonId: string,
    filters?: string | { date?: string; status?: string; source?: string; staffId?: string; search?: string }
  ) => {
    const params = new URLSearchParams();
    if (typeof filters === 'string' && filters) {
      params.append('date', filters);
    } else if (filters && typeof filters === 'object') {
      if (filters.date) params.append('date', filters.date);
      if (filters.status && filters.status !== 'ALL') params.append('status', filters.status);
      if (filters.source && filters.source !== 'ALL') params.append('source', filters.source);
      if (filters.staffId && filters.staffId !== 'ALL') params.append('staffId', filters.staffId);
      if (filters.search) params.append('search', filters.search);
    }
    const qs = params.toString();
    return ApiClient.get<{ data: BookingRecord[] }>(`/salons/${salonId}/bookings${qs ? '?' + qs : ''}`, true, { cache: 'no-store' });
  },
  createStaff: (salonId: string, data: { name?: string; firstName?: string; lastName?: string; email: string; phoneNumber?: string; password?: string; role?: string; serviceIds?: string[] }) =>
    ApiClient.post<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff`, data, true),
};

export const AdminStaffApi = {
  listStaff: (salonId = 'hq') =>
    ApiClient.get<{ data: AdminStaffRecord[] }>(`/salons/${salonId}/staff/admin`, true, { cache: 'no-store' }),
  getStaffDetail: (salonId: string, staffId: string) =>
    ApiClient.get<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}`, true, { cache: 'no-store' }),
  createStaff: (
    salonId: string,
    data: { firstName: string; lastName?: string; email: string; phoneNumber?: string; password: string; role?: string; serviceIds?: string[] },
  ) => ApiClient.post<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff`, data, true),
  updateStaff: (
    salonId: string,
    staffId: string,
    data: { firstName?: string; lastName?: string; phoneNumber?: string; role?: string; isActive?: boolean; password?: string },
  ) => ApiClient.patch<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}`, data, true),
  updateStaffServices: (salonId: string, staffId: string, serviceIds: string[]) =>
    ApiClient.put<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}/services`, { serviceIds }, true),
  updateStaffSchedule: (salonId: string, staffId: string, schedules: StaffScheduleItem[]) =>
    ApiClient.put<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}/schedule`, { schedules }, true),
  addTimeOff: (salonId: string, staffId: string, data: { startsAt: string; endsAt: string; reason?: string }) =>
    ApiClient.post<{ data: StaffTimeOffItem }>(`/salons/${salonId}/staff/${staffId}/time-offs`, data, true),
  deleteTimeOff: (salonId: string, staffId: string, timeOffId: string) =>
    ApiClient.delete<{ success: boolean }>(`/salons/${salonId}/staff/${staffId}/time-offs/${timeOffId}`, true),
  enableStaff: (salonId: string, staffId: string) =>
    ApiClient.patch<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}/enable`, {}, true),
  disableStaff: (salonId: string, staffId: string) =>
    ApiClient.patch<{ data: AdminStaffRecord }>(`/salons/${salonId}/staff/${staffId}/disable`, {}, true),
};

export const DashboardApi = {
  getDashboardData: () => ApiClient.get<{ data: DashboardData }>('/salons/hq/analytics/dashboard', true, { cache: 'no-store' }).then(res => res.data),
  getCalendarStatus: () => ApiClient.get<{ data: CalendarStatus }>('/admin/calendar/status', true, { cache: 'no-store' }),
};

export const AuthApi = {
  verifyCredentials: (credentials: { email: string; password: string }) => ApiClient.post<AuthResponse>('/auth/verify', credentials),
};

export const ProfileApi = {
  getProfile: () => ApiClient.get<{ user: UserProfileRecord; roles: string[]; salonMembers: unknown[]; customerProfiles: Array<{ visitCount?: number; loyaltyPoints?: number }> }>('/me/profile', true, { cache: 'no-store' }),
  updateProfile: (data: { firstName?: string; lastName?: string; phoneNumber?: string }) => ApiClient.patch<{ success: boolean; user: UserProfileRecord }>('/me/profile', data, true),
};

export const CustomerApi = {
  getAppointments: () => ApiClient.get<{ upcoming: BookingRecord[]; history: BookingRecord[] }>('/me/appointments', true, { cache: 'no-store' }),
};

export const AdminCustomerApi = {
  getCustomers: (salonId = 'hq') => ApiClient.get<{ data: CustomerRecord[] }>(`/salons/${salonId}/customers`, true, { cache: 'no-store' }),
};

export const ReviewApi = {
  getReviews: (salonId = 'hq') =>
    ApiClient.get<{ data: ReviewRecord[] }>(`/salons/${salonId}/reviews`, true, { cache: 'no-store' }),
  getSentimentSummary: (salonId = 'hq') =>
    ApiClient.get<{ data: ReviewSummary }>(`/salons/${salonId}/reviews/summary`, true, { cache: 'no-store' }),
  createReview: (salonId: string, data: { authorName: string; rating: number; content: string; source?: string }) =>
    ApiClient.post<{ data: ReviewRecord }>(`/salons/${salonId}/reviews`, data),
};
