"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookingApi,
  BookingRecord,
  Service,
  Staff,
  AdminStaffApi,
} from "@/lib/api/services";
import {
  Calendar as CalendarIcon,
  Clock,
  Search,
  Plus,
  Edit3,
  CheckCircle2,
  XCircle,
  ExternalLink,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { format } from "date-fns";

const STATUS_OPTIONS = ["ALL", "PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"];
const SOURCE_OPTIONS = ["ALL", "WEB", "WHATSAPP", "ADMIN"];

const STATUS_BADGE: Record<string, string> = {
  CONFIRMED: "bg-[#252628] text-white border-[#252628]",
  COMPLETED: "bg-[#2e4736] text-white border-[#2e4736]",
  PENDING: "bg-[#efe7d2] text-[#6b4f15] border-[#6b4f15]/40",
  CANCELLED: "bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40",
  NO_SHOW: "bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40",
};

const SOURCE_BADGE: Record<string, string> = {
  WHATSAPP: "bg-[#e5efe8] text-[#1f5132] border-[#1f5132]/30",
  WEB: "bg-[#ece9e0] text-[#252628] border-[#252628]/30",
  ADMIN: "bg-[#252628]/10 text-[#252628] border-[#252628]/40",
};

function toIstDateAndTime(isoStr: string): { date: string; time: string } {
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) {
    const today = new Date().toISOString().split("T")[0];
    return { date: today, time: "10:00" };
  }
  const ist = new Date(dt.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

function istDateTimeToUtcIso(dateYmd: string, timeHhMm: string): string {
  return new Date(`${dateYmd}T${timeHhMm}:00+05:30`).toISOString();
}

function BookingsContent() {
  const searchParams = useSearchParams();
  const [appointments, setAppointments] = useState<BookingRecord[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");

  // Create / Edit Modal
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    serviceId: "",
    stylistId: "any",
    date: new Date().toISOString().split("T")[0],
    time: "11:00",
    status: "CONFIRMED",
    notes: "",
    skipHoursCheck: false,
  });

  const [liveSlots, setLiveSlots] = useState<Array<{ starts_at: string; label: string }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await BookingApi.getBookings("hq", {
        date: dateFilter || undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        source: sourceFilter !== "ALL" ? sourceFilter : undefined,
      });
      setAppointments(Array.isArray(res) ? res : res.data || []);
    } catch (err) {
      console.error("Failed to load appointments", err);
    } finally {
      setLoading(false);
    }
  }, [dateFilter, statusFilter, sourceFilter]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    Promise.all([
      BookingApi.getAvailableServices("hq"),
      AdminStaffApi.listStaff("hq").catch(() => BookingApi.getAvailableStaff("hq")),
    ])
      .then(([svcRes, staffRes]) => {
        const svcs = svcRes.data || [];
        setServices(svcs);
        const rawStaff = (staffRes as any)?.data || [];
        setStaffList(
          rawStaff
            .filter((s: any) => s.isActive !== false)
            .map((s: any) => ({ id: s.id, name: s.name }))
        );
        if (svcs.length > 0) {
          setFormState((prev) => (prev.serviceId ? prev : { ...prev, serviceId: svcs[0].id }));
        }
      })
      .catch((err) => console.error("Failed loading booking metadata:", err));
  }, []);

  // Open create modal automatically if ?new=1
  useEffect(() => {
    if (searchParams.get("new") === "1" && modalMode === null && services.length > 0) {
      openCreateModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, services.length]);

  // Load live available slots when modal date/service/stylist changes
  useEffect(() => {
    if (!modalMode || !formState.date || !formState.serviceId) return;
    setLoadingSlots(true);
    BookingApi.getAvailability(
      "hq",
      formState.date,
      formState.serviceId,
      formState.stylistId === "any" ? undefined : formState.stylistId
    )
      .then((res) => {
        const slots = (res?.data?.slots || []).map((s) => {
          const dt = new Date(s.starts_at);
          return {
            starts_at: s.starts_at,
            label: dt.toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            }),
          };
        });
        setLiveSlots(slots);
      })
      .catch(() => setLiveSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [modalMode, formState.date, formState.serviceId, formState.stylistId]);

  const openCreateModal = () => {
    setEditingBooking(null);
    setFormError(null);
    setFormState({
      customerName: "",
      customerPhone: "",
      customerEmail: "",
      serviceId: services[0]?.id || "",
      stylistId: "any",
      date: new Date().toISOString().split("T")[0],
      time: "11:00",
      status: "CONFIRMED",
      notes: "",
      skipHoursCheck: false,
    });
    setModalMode("create");
  };

  const openEditModal = (booking: BookingRecord) => {
    const { date, time } = toIstDateAndTime(booking.startsAt);
    setEditingBooking(booking);
    setFormError(null);
    setFormState({
      customerName: booking.customerName || "",
      customerPhone: booking.customerPhone || "",
      customerEmail: booking.customerEmail || "",
      serviceId: booking.serviceId || booking.service?.id || services[0]?.id || "",
      stylistId: booking.staffId || booking.staff?.id || "any",
      date,
      time,
      status: booking.status || "CONFIRMED",
      notes: booking.notes || "",
      skipHoursCheck: false,
    });
    setModalMode("edit");
  };

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const startsAt = istDateTimeToUtcIso(formState.date, formState.time);
      const stylistId = formState.stylistId === "any" ? null : formState.stylistId;

      if (modalMode === "create") {
        const idempotencyKey =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? `admin_${crypto.randomUUID()}`
            : `admin_${Date.now()}`;
        await BookingApi.createAdminBooking(
          "hq",
          {
            customerName: formState.customerName.trim(),
            customerPhone: formState.customerPhone.trim(),
            customerEmail: formState.customerEmail.trim() || null,
            serviceId: formState.serviceId,
            stylistId,
            startsAt,
            status: formState.status,
            notes: formState.notes.trim() || null,
            skipHoursCheck: formState.skipHoursCheck,
          },
          idempotencyKey
        );
      } else if (modalMode === "edit" && editingBooking) {
        await BookingApi.updateBooking("hq", editingBooking.id, {
          customerName: formState.customerName.trim(),
          customerPhone: formState.customerPhone.trim(),
          customerEmail: formState.customerEmail.trim() || null,
          serviceId: formState.serviceId,
          stylistId,
          startsAt,
          status: formState.status,
          notes: formState.notes.trim() || null,
          skipHoursCheck: formState.skipHoursCheck,
        });
      }

      setModalMode(null);
      setEditingBooking(null);
      await loadBookings();
    } catch (err: any) {
      setFormError(err?.message || "Failed to save appointment. Please check slot availability.");
    } finally {
      setSaving(false);
    }
  };

  const handleRowAction = async (
    id: string,
    action: "confirm" | "complete" | "cancel"
  ) => {
    if (action === "cancel" && !window.confirm("Cancel this appointment and remove it from Google Calendar?")) {
      return;
    }
    setActionBusyId(id);
    try {
      if (action === "confirm") {
        await BookingApi.updateBooking("hq", id, { status: "CONFIRMED" });
      } else if (action === "complete") {
        await BookingApi.completeBooking("hq", id);
      } else {
        await BookingApi.cancelBooking("hq", id);
      }
      await loadBookings();
    } catch (err: any) {
      alert(err?.message || `Failed to ${action} appointment`);
    } finally {
      setActionBusyId(null);
    }
  };

  const filtered = appointments.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.customerName?.toLowerCase().includes(q) ||
      a.customerPhone?.toLowerCase().includes(q) ||
      a.service?.name?.toLowerCase().includes(q) ||
      a.notes?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#252628]/35">
        <div>
          <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
            Reservations Ledger • Synced with Google Calendar
          </p>
          <h1 className="font-serif-editorial text-4xl text-[#252628]">Appointments</h1>
          <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
            Create walk-ins, reschedule WhatsApp or Web reservations, and manage statuses.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadBookings}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#252628]/50 text-[#252628] font-sans-label text-[10px] hover:bg-[#252628] hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Appointment</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-[#252628]/30 p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#46443f]" />
          <input
            type="text"
            placeholder="Search client, phone, ritual, or notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 pr-4 py-2 w-full border border-[#252628]/35 bg-[#f7f5f0] font-sans text-xs text-[#252628] placeholder:text-[#46443f]/70 focus:outline-none focus:border-[#252628]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="px-3 py-2 border border-[#252628]/35 bg-[#f7f5f0] font-sans text-xs text-[#252628] focus:outline-none focus:border-[#252628]"
          />
          {dateFilter && (
            <button
              onClick={() => setDateFilter("")}
              className="px-2.5 py-2 border border-[#252628]/35 font-sans-label text-[9px] text-[#46443f] hover:text-[#252628] cursor-pointer"
            >
              Clear Date
            </button>
          )}

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by source"
            className="px-3 py-2 border border-[#252628]/35 bg-[#f7f5f0] font-sans-label text-[10px] text-[#252628] focus:outline-none focus:border-[#252628]"
          >
            {SOURCE_OPTIONS.map((src) => (
              <option key={src} value={src}>
                Source: {src}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 border border-[#252628]/35 bg-[#f7f5f0] font-sans-label text-[10px] text-[#252628] focus:outline-none focus:border-[#252628]"
          >
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                Status: {st}
              </option>
            ))}
          </select>

          <span className="font-sans-label text-[10px] text-[#46443f] px-2">
            {filtered.length} Shown
          </span>
        </div>
      </div>

      {/* Bookings Ledger Table */}
      <div className="bg-white border border-[#252628]/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left font-sans">
            <thead className="font-sans-label text-[10px] text-[#252628] bg-[#ece9e0] border-b border-[#252628]/30">
              <tr>
                <th className="px-5 py-4 font-semibold">Guest</th>
                <th className="px-5 py-4 font-semibold">Treatment &amp; Notes</th>
                <th className="px-5 py-4 font-semibold">Stylist</th>
                <th className="px-5 py-4 font-semibold">Date &amp; Time</th>
                <th className="px-5 py-4 font-semibold">Channel</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252628]/15">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-14 text-center text-[#46443f]">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#252628]" />
                    <span className="font-serif-editorial text-lg">Loading salon reservations...</span>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center text-[#46443f]">
                    <CalendarIcon className="mx-auto h-9 w-9 text-[#252628]/30 mb-3" />
                    <p className="font-serif-editorial text-xl text-[#252628]">
                      No appointments match your filters
                    </p>
                    <p className="text-xs mt-1">
                      Create a walk-in booking or clear your active filters.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((a) => {
                  const sourceKey = (a.source || (a.notes?.includes("WhatsApp") ? "WHATSAPP" : "WEB")).toUpperCase();
                  const isBusy = actionBusyId === a.id;
                  const staffName = a.staff?.user?.firstName
                    ? `${a.staff.user.firstName} ${a.staff.user.lastName || ""}`.trim()
                    : "Unassigned";

                  return (
                    <tr key={a.id} className="hover:bg-[#f7f5f0] transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-serif-editorial text-lg text-[#252628] leading-snug">
                          {a.customerName}
                        </div>
                        {a.customerPhone && (
                          <div className="text-[11px] text-[#46443f]">{a.customerPhone}</div>
                        )}
                      </td>
                      <td className="px-5 py-4 max-w-xs">
                        <div className="font-semibold text-[#252628]">
                          {a.service?.name || a.serviceName || "Treatment Ritual"}
                        </div>
                        {a.notes && (
                          <div className="text-[11px] text-[#46443f] line-clamp-2 mt-0.5">
                            {a.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-[#46443f]">{staffName}</td>
                      <td className="px-5 py-4 text-[#252628] whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-medium">
                          <Clock className="w-3.5 h-3.5 text-[#46443f]" />
                          <span>{format(new Date(a.startsAt), "MMM d, yyyy • h:mm a")}</span>
                        </div>
                        {a.finalRevenue != null && (
                          <div className="text-[11px] text-[#46443f] mt-0.5">
                            ₹{a.finalRevenue.toLocaleString("en-IN")}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`font-sans-label text-[9px] px-2 py-0.5 border ${
                              SOURCE_BADGE[sourceKey] || SOURCE_BADGE.WEB
                            }`}
                          >
                            {sourceKey}
                          </span>
                          {a.googleCalendarEventLink ? (
                            <a
                              href={a.googleCalendarEventLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-[#1f5132] hover:underline"
                            >
                              <span>GCal Synced</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : a.googleCalendarEventId ? (
                            <span className="text-[10px] text-[#1f5132]">GCal Linked</span>
                          ) : (
                            <span className="text-[10px] text-[#46443f]/60">DB Only</span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span
                          className={`font-sans-label text-[9px] px-2.5 py-1 border ${
                            STATUS_BADGE[a.status] || STATUS_BADGE.PENDING
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openEditModal(a)}
                            disabled={isBusy}
                            title="Edit / Reschedule"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#252628]/40 text-[#252628] font-sans-label text-[9px] hover:bg-[#252628] hover:text-white transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          {a.status === "PENDING" && (
                            <button
                              onClick={() => handleRowAction(a.id, "confirm")}
                              disabled={isBusy}
                              className="px-2.5 py-1.5 bg-[#252628] text-white font-sans-label text-[9px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              Confirm
                            </button>
                          )}

                          {(a.status === "CONFIRMED" || a.status === "PENDING") && (
                            <button
                              onClick={() => handleRowAction(a.id, "complete")}
                              disabled={isBusy}
                              title="Mark Completed"
                              className="p-1.5 bg-[#2e4736] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {a.status !== "CANCELLED" && a.status !== "COMPLETED" && (
                            <button
                              onClick={() => handleRowAction(a.id, "cancel")}
                              disabled={isBusy}
                              title="Cancel Booking"
                              className="p-1.5 bg-white border border-[#7a2929]/40 text-[#7a2929] hover:bg-[#7a2929] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Appointment Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
        >
          <div className="bg-[#c4beae] text-[#252628] max-w-xl w-full border border-[#252628] p-6 sm:p-8 relative shadow-2xl max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setModalMode(null)}
              type="button"
              aria-label="Close modal"
              className="absolute top-5 right-5 text-[#252628] hover:opacity-65 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
              {modalMode === "create"
                ? "Admin Desk • Direct Walk-in / Phone Booking"
                : `Editing ${editingBooking?.source || "WEB"} Reservation • Syncs with Google Calendar`}
            </p>
            <h2 className="font-serif-editorial text-3xl text-[#252628] pb-3">
              {modalMode === "create" ? "Create Appointment" : "Edit & Reschedule Appointment"}
            </h2>
            <div className="hairline-dark mb-5" />

            {formError && (
              <div className="mb-4 p-3 bg-[#f4e6e6] border border-[#7a2929]/50 text-[#7a2929] text-xs font-sans flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveBooking} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Guest Full Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={formState.customerName}
                    onChange={(e) => setFormState({ ...formState, customerName: e.target.value })}
                    placeholder="Guest full name"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-serif-editorial text-lg focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Phone / WhatsApp *
                  </label>
                  <input
                    required
                    type="tel"
                    value={formState.customerPhone}
                    onChange={(e) => setFormState({ ...formState, customerPhone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-serif-editorial text-lg focus:outline-none focus:border-[#252628]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Treatment Ritual *
                  </label>
                  <select
                    required
                    value={formState.serviceId}
                    onChange={(e) => setFormState({ ...formState, serviceId: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2.5 font-serif-editorial text-base focus:outline-none focus:border-[#252628]"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.durationMinutes}m • ₹{s.offerPrice ?? s.basePrice})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Assigned Stylist
                  </label>
                  <select
                    value={formState.stylistId}
                    onChange={(e) => setFormState({ ...formState, stylistId: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2.5 font-serif-editorial text-base focus:outline-none focus:border-[#252628]"
                  >
                    <option value="any">Auto-assign Available Stylist</option>
                    {staffList.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={formState.date}
                    onChange={(e) => setFormState({ ...formState, date: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-sm focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Time (IST) *
                  </label>
                  <input
                    required
                    type="time"
                    value={formState.time}
                    onChange={(e) => setFormState({ ...formState, time: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-sm focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Status
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) => setFormState({ ...formState, status: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2.5 font-sans-label text-[10px] focus:outline-none focus:border-[#252628]"
                  >
                    {STATUS_OPTIONS.filter((s) => s !== "ALL").map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quick Open Slots Helper */}
              <div className="bg-white/75 border border-[#252628]/25 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-sans-label text-[9px] text-[#46443f]">
                    Open Slots for Selected Date {loadingSlots ? "(Checking...)" : `(${liveSlots.length})`}
                  </span>
                </div>
                {liveSlots.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {liveSlots.map((slot) => {
                      const { time } = toIstDateAndTime(slot.starts_at);
                      const isSelected = formState.time === time;
                      return (
                        <button
                          key={slot.starts_at}
                          type="button"
                          onClick={() => setFormState({ ...formState, time })}
                          className={`px-2 py-1 text-[10px] font-sans border transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#252628] text-white border-[#252628]"
                              : "bg-white text-[#252628] border-[#252628]/30 hover:border-[#252628]"
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] font-sans text-[#46443f]">
                    {loadingSlots
                      ? "Checking stylist & Google Calendar availability..."
                      : "No standard open slots returned; you may pick a custom time or override hours below."}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Guest Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={formState.customerEmail}
                    onChange={(e) => setFormState({ ...formState, customerEmail: e.target.value })}
                    placeholder="guest@example.com"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-sans text-[#252628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.skipHoursCheck}
                      onChange={(e) =>
                        setFormState({ ...formState, skipHoursCheck: e.target.checked })
                      }
                      className="accent-[#252628] w-4 h-4"
                    />
                    <span>Override salon hours (special appointment)</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  placeholder="Special requests, bridal prep notes, or reschedule reason..."
                  className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#252628]/25">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-5 py-2.5 bg-white border border-[#252628]/50 text-[#252628] font-sans-label text-[10px] hover:bg-[#ece9e0] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {modalMode === "create"
                      ? "Save & Sync to Calendar"
                      : "Update & Sync Calendar"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BookingsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center font-serif-editorial text-xl text-[#46443f]">
          Loading reservations ledger...
        </div>
      }
    >
      <BookingsContent />
    </Suspense>
  );
}
