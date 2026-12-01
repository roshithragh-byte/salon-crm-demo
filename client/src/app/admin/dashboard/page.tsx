"use client";

import { BookingApi, DashboardApi, DashboardData } from '@/lib/api/services';
import { useEffect, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Plus,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';

const STATUS_BADGE: Record<string, string> = {
  CONFIRMED: 'bg-[#252628] text-white border-[#252628]',
  COMPLETED: 'bg-[#2e4736] text-white border-[#2e4736]',
  PENDING: 'bg-[#efe7d2] text-[#6b4f15] border-[#6b4f15]/40',
  CANCELLED: 'bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40',
  NO_SHOW: 'bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40',
};

const SOURCE_BADGE: Record<string, string> = {
  WHATSAPP: 'bg-[#e5efe8] text-[#1f5132] border-[#1f5132]/30',
  WEB: 'bg-[#ece9e0] text-[#252628] border-[#252628]/30',
  ADMIN: 'bg-[#252628]/10 text-[#252628] border-[#252628]/40',
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await DashboardApi.getDashboardData();
      setData(res);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'Unauthorized') {
        router.push('/admin/login');
      } else {
        setError('Failed to load dashboard data');
        console.error(err);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleQuickAction = async (
    bookingId: string,
    action: 'confirm' | 'complete' | 'cancel'
  ) => {
    setBusyId(bookingId);
    try {
      if (action === 'confirm') {
        await BookingApi.updateBooking('hq', bookingId, { status: 'CONFIRMED' });
      } else if (action === 'complete') {
        await BookingApi.completeBooking('hq', bookingId);
      } else {
        await BookingApi.cancelBooking('hq', bookingId);
      }
      await fetchData();
    } catch (err) {
      console.error(`Quick action ${action} failed`, err);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-10 w-64 bg-[#252628]/10" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white/60 border border-[#252628]/20" />
          ))}
        </div>
        <div className="h-96 bg-white/60 border border-[#252628]/20" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <div className="text-center space-y-4 bg-white p-10 border border-[#252628] max-w-md">
          <p className="font-sans-label text-[10px] text-[#7a2929]">Connection Notice</p>
          <h3 className="font-serif-editorial text-2xl text-[#252628]">Unable to Load Overview</h3>
          <p className="font-serif-editorial text-base text-[#46443f]">{error}</p>
          <button
            onClick={fetchData}
            className="px-6 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const {
    totalRevenue,
    totalBookings,
    activeBookingsCount,
    totalCustomers,
    bookingsBySource,
    upcomingAppointments,
    calendarStatus,
  } = data;

  return (
    <div className="space-y-8 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#252628]/35">
        <div>
          <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
            Naturals Unisex Salon • Kottakkal Studio
          </p>
          <h1 className="font-serif-editorial text-4xl sm:text-5xl text-[#252628] tracking-tight">
            Salon Overview
          </h1>
          <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
            Unified Web, WhatsApp, and Walk-in operations with live Google Calendar sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={fetchData}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#252628]/50 text-[#252628] font-sans-label text-[10px] hover:bg-[#252628] hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <Link
            href="/admin/bookings?new=1"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Appointment</span>
          </Link>
        </div>
      </div>

      {/* Google Calendar Sync Status Strip */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border ${
          calendarStatus?.authorized && calendarStatus?.healthy
            ? 'bg-[#e5efe8] border-[#1f5132]/40 text-[#1f5132]'
            : 'bg-[#efe7d2] border-[#6b4f15]/40 text-[#6b4f15]'
        }`}
      >
        <div className="flex items-center gap-3">
          <CalendarIcon className="w-4 h-4 shrink-0" />
          <div className="text-xs font-sans">
            <span className="font-sans-label text-[10px] font-semibold mr-2">
              Google Calendar Sync:
            </span>
            {calendarStatus?.authorized ? (
              <span>
                Connected via <strong>{calendarStatus.mode}</strong> ({calendarStatus.calendarId}) — Web, Admin &amp; WhatsApp bookings sync automatically.
              </span>
            ) : (
              <span>
                Credentials not configured on Railway yet. Add{' '}
                <code className="px-1 bg-black/10">GOOGLE_SERVICE_ACCOUNT_JSON</code> &amp;{' '}
                <code className="px-1 bg-black/10">GOOGLE_CALENDAR_ID</code> on Railway to enable live two-way sync.
              </span>
            )}
          </div>
        </div>
        <Link
          href="/admin/bookings"
          className="font-sans-label text-[10px] underline shrink-0"
        >
          Manage Schedule →
        </Link>
      </div>

      {/* 4 Editorial KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-6 border border-[#252628]/30 space-y-2">
          <span className="font-sans-label text-[10px] text-[#46443f] block">
            Active Reservations
          </span>
          <div className="font-serif-editorial text-4xl text-[#252628]">
            {activeBookingsCount ?? totalBookings ?? 0}
          </div>
          <div className="font-sans text-[11px] text-[#46443f]">
            {totalBookings ?? 0} total recorded
          </div>
        </div>

        <div className="bg-white p-6 border border-[#252628]/30 space-y-2">
          <span className="font-sans-label text-[10px] text-[#46443f] block">
            Revenue Logged
          </span>
          <div className="font-serif-editorial text-4xl text-[#252628]">
            ₹{(totalRevenue ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="font-sans text-[11px] text-[#46443f]">
            Confirmed &amp; completed visits
          </div>
        </div>

        <div className="bg-white p-6 border border-[#252628]/30 space-y-2">
          <span className="font-sans-label text-[10px] text-[#46443f] block">
            Upcoming Queue
          </span>
          <div className="font-serif-editorial text-4xl text-[#252628]">
            {upcomingAppointments?.length ?? 0}
          </div>
          <div className="font-sans text-[11px] text-[#46443f]">
            {totalCustomers ?? 0} clients in directory
          </div>
        </div>

        <div className="bg-white p-6 border border-[#252628]/30 space-y-2">
          <span className="font-sans-label text-[10px] text-[#46443f] block">
            Channel Mix
          </span>
          <div className="flex items-baseline gap-3 pt-1 font-serif-editorial text-2xl text-[#252628]">
            <span title="WhatsApp">WA: {bookingsBySource?.WHATSAPP ?? 0}</span>
            <span className="text-[#46443f]/40">/</span>
            <span title="Website">Web: {bookingsBySource?.WEB ?? 0}</span>
            <span className="text-[#46443f]/40">/</span>
            <span title="Admin Desk">Desk: {bookingsBySource?.ADMIN ?? 0}</span>
          </div>
          <div className="font-sans text-[11px] text-[#46443f]">
            {data.topServices?.[0]?.name ? `Top: ${data.topServices[0].name}` : 'All active channels'}
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upcoming Queue (8 Cols) */}
        <div className="lg:col-span-8 bg-white border border-[#252628]/30 p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-[#252628]/25 pb-4">
            <div>
              <h2 className="font-serif-editorial text-2xl text-[#252628]">
                Active Appointments Queue
              </h2>
              <p className="font-sans text-xs text-[#46443f] mt-0.5">
                {format(new Date(), 'EEEE, dd MMM yyyy')}
              </p>
            </div>
            <Link
              href="/admin/bookings"
              className="inline-flex items-center gap-1 font-sans-label text-[10px] text-[#252628] hover:underline"
            >
              <span>Full Ledger</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-3">
            {upcomingAppointments && upcomingAppointments.length > 0 ? (
              upcomingAppointments.map((item) => {
                const timeFormatted = item.startsAt
                  ? format(new Date(item.startsAt), 'MMM d • h:mm a')
                  : 'Scheduled';
                let serviceTitle = item.service?.name || item.serviceName;
                if (!serviceTitle && item.notes && item.notes.includes(' - ')) {
                  const parts = item.notes.split(' - ');
                  if (parts[1]) serviceTitle = parts[1].split(' [')[0].trim();
                }
                if (!serviceTitle) serviceTitle = 'Treatment Ritual';

                const staffName = item.staff?.user?.firstName
                  ? `${item.staff.user.firstName} ${item.staff.user.lastName || ''}`.trim()
                  : 'Assigned Stylist';
                const sourceKey = (item.source || 'WEB').toUpperCase();
                const isBusy = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    className="bg-[#f7f5f0] px-5 py-4 border border-[#252628]/20 hover:border-[#252628] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-sans-label text-[10px] font-semibold bg-white border border-[#252628]/30 px-2 py-0.5 text-[#252628]">
                          {timeFormatted}
                        </span>
                        <span
                          className={`font-sans-label text-[9px] px-2 py-0.5 border ${
                            SOURCE_BADGE[sourceKey] || SOURCE_BADGE.WEB
                          }`}
                        >
                          {sourceKey}
                        </span>
                        <span
                          className={`font-sans-label text-[9px] px-2 py-0.5 border ${
                            STATUS_BADGE[item.status] || STATUS_BADGE.PENDING
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-serif-editorial text-xl text-[#252628]">
                          {item.customerName}
                        </span>
                        <span className="text-xs font-sans text-[#46443f]">
                          • {serviceTitle} • {staffName}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.googleCalendarEventLink && (
                        <a
                          href={item.googleCalendarEventLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open in Google Calendar"
                          className="p-2 bg-white border border-[#252628]/30 text-[#252628] hover:bg-[#252628] hover:text-white transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {item.status === 'PENDING' && (
                        <button
                          disabled={isBusy}
                          onClick={() => handleQuickAction(item.id, 'confirm')}
                          className="px-2.5 py-1.5 bg-[#252628] text-white font-sans-label text-[9px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          Confirm
                        </button>
                      )}
                      {item.status === 'CONFIRMED' && (
                        <button
                          disabled={isBusy}
                          onClick={() => handleQuickAction(item.id, 'complete')}
                          title="Mark Completed"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#2e4736] text-white font-sans-label text-[9px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Complete</span>
                        </button>
                      )}
                      <button
                        disabled={isBusy}
                        onClick={() => handleQuickAction(item.id, 'cancel')}
                        title="Cancel & Remove from Calendar"
                        className="p-1.5 bg-white border border-[#7a2929]/40 text-[#7a2929] hover:bg-[#7a2929] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-14 text-[#46443f] border border-dashed border-[#252628]/25 space-y-2">
                <CalendarIcon className="mx-auto h-8 w-8 text-[#252628]/35" />
                <p className="font-serif-editorial text-xl text-[#252628]">
                  No upcoming appointments in queue
                </p>
                <p className="font-sans text-xs">
                  New bookings from Website, WhatsApp, or the Admin Desk will appear here immediately.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Studio Dispatch & Quick Links (4 Cols) */}
        <div className="lg:col-span-4 bg-[#252628] text-white p-6 sm:p-8 border border-[#252628] flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div>
              <p className="font-sans-label text-[10px] text-[#c4beae] mb-1">
                Studio Dispatch
              </p>
              <h3 className="font-serif-editorial text-3xl text-white">
                Receptionist Actions
              </h3>
              <div className="hairline-light mt-4" />
            </div>

            <div className="space-y-2.5">
              {[
                { label: 'Create Walk-in / Phone Booking', href: '/admin/bookings?new=1' },
                { label: 'Edit or Reschedule Appointments', href: '/admin/bookings' },
                { label: 'Manage Staff & Weekly Schedules', href: '/admin/staff' },
                { label: 'Update Treatments & Pricing', href: '/admin/services' },
                { label: 'Browse Client Loyalty Directory', href: '/admin/customers' },
              ].map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="flex items-center justify-between px-4 py-3 border border-white/15 bg-white/5 hover:bg-[#c4beae] hover:text-[#252628] transition-colors font-sans text-xs"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </Link>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-white/15">
            <p className="font-sans-label text-[9px] text-[#c4beae] mb-2">Top Requested Rituals</p>
            {data.topServices && data.topServices.length > 0 ? (
              <ul className="space-y-1.5 text-xs font-sans text-white/80">
                {data.topServices.map((s) => (
                  <li key={s.name} className="flex justify-between">
                    <span className="truncate pr-2">{s.name}</span>
                    <span className="text-[#c4beae] font-semibold">{s.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-white/60 font-sans">No completed rituals logged yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
