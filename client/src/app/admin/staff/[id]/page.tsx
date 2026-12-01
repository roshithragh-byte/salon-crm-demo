"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AdminStaffApi,
  AdminStaffRecord,
  BookingApi,
  Service,
  StaffScheduleItem,
} from "@/lib/api/services";
import {
  ArrowLeft,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Clock,
  Calendar as CalendarIcon,
} from "lucide-react";
import { format } from "date-fns";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const ROLE_OPTIONS = ["STYLIST", "STAFF", "ADMIN", "OWNER"];

export default function StaffDetailPage() {
  const params = useParams();
  const staffId = String(params?.id || "");

  const [staff, setStaff] = useState<AdminStaffRecord | null>(null);
  const [allServices, setAllServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Profile form
  const [profileForm, setProfileForm] = useState({
    firstName: "",
    lastName: "",
    phoneNumber: "",
    role: "STYLIST",
    isActive: true,
    password: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Services checklist
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [savingServices, setSavingServices] = useState(false);

  // Weekly schedule
  const [schedules, setSchedules] = useState<StaffScheduleItem[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Time-off form
  const [timeOffForm, setTimeOffForm] = useState({
    startsAt: "",
    endsAt: "",
    reason: "",
  });
  const [savingTimeOff, setSavingTimeOff] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    try {
      const [detailRes, svcRes] = await Promise.all([
        AdminStaffApi.getStaffDetail("hq", staffId),
        BookingApi.getAvailableServices("hq"),
      ]);
      const data = detailRes.data;
      setStaff(data);
      setAllServices(svcRes.data || []);

      setProfileForm({
        firstName: data.firstName || "",
        lastName: data.lastName || "",
        phoneNumber: data.phoneNumber || "",
        role: data.role || "STYLIST",
        isActive: data.isActive,
        password: "",
      });

      setSelectedServiceIds(data.serviceIds || data.services?.map((s) => s.id) || []);

      // Ensure all 7 days are represented
      const existingByDay = new Map((data.schedules || []).map((s) => [s.dayOfWeek, s]));
      setSchedules(
        [0, 1, 2, 3, 4, 5, 6].map((dow) => {
          const found = existingByDay.get(dow);
          return (
            found || {
              dayOfWeek: dow,
              startTime: "09:30",
              endTime: "20:30",
              isActive: false,
            }
          );
        })
      );
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to load staff member" });
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const showSuccess = (text: string) => {
    setNotice({ type: "success", text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      const res = await AdminStaffApi.updateStaff("hq", staffId, {
        firstName: profileForm.firstName.trim(),
        lastName: profileForm.lastName.trim(),
        phoneNumber: profileForm.phoneNumber.trim(),
        role: profileForm.role,
        isActive: profileForm.isActive,
        password: profileForm.password.trim() || undefined,
      });
      setStaff(res.data);
      setProfileForm((prev) => ({ ...prev, password: "" }));
      showSuccess("Staff profile updated successfully.");
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to update staff profile" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveServices = async () => {
    setSavingServices(true);
    setNotice(null);
    try {
      const res = await AdminStaffApi.updateStaffServices("hq", staffId, selectedServiceIds);
      setStaff(res.data);
      showSuccess("Assigned treatments saved.");
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to update services" });
    } finally {
      setSavingServices(false);
    }
  };

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    setNotice(null);
    try {
      const res = await AdminStaffApi.updateStaffSchedule("hq", staffId, schedules);
      setStaff(res.data);
      showSuccess("Weekly working schedule saved.");
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to update schedule" });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleAddTimeOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTimeOff(true);
    setNotice(null);
    try {
      await AdminStaffApi.addTimeOff("hq", staffId, {
        startsAt: new Date(timeOffForm.startsAt).toISOString(),
        endsAt: new Date(timeOffForm.endsAt).toISOString(),
        reason: timeOffForm.reason.trim() || undefined,
      });
      setTimeOffForm({ startsAt: "", endsAt: "", reason: "" });
      await loadDetail();
      showSuccess("Time-off block added.");
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to add time-off" });
    } finally {
      setSavingTimeOff(false);
    }
  };

  const handleDeleteTimeOff = async (timeOffId: string) => {
    try {
      await AdminStaffApi.deleteTimeOff("hq", staffId, timeOffId);
      await loadDetail();
      showSuccess("Time-off removed.");
    } catch (err: any) {
      setNotice({ type: "error", text: err?.message || "Failed to delete time-off" });
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-[#46443f]">
        <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#252628]" />
        <p className="font-serif-editorial text-xl">Loading staff profile...</p>
      </div>
    );
  }

  if (!staff) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-[#252628] p-8 text-center space-y-4">
        <p className="font-serif-editorial text-2xl text-[#252628]">Staff member not found</p>
        <Link
          href="/admin/staff"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#252628] text-white font-sans-label text-[10px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Master Staff</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="pb-6 border-b border-[#252628]/35">
        <Link
          href="/admin/staff"
          className="inline-flex items-center gap-1.5 font-sans-label text-[10px] text-[#46443f] hover:text-[#252628] mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Master Staff</span>
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif-editorial text-4xl text-[#252628]">{staff.name}</h1>
            <p className="font-sans text-xs text-[#46443f] mt-1">
              {staff.email} {staff.phoneNumber ? `• ${staff.phoneNumber}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-sans-label text-[10px] px-3 py-1 border border-[#252628]/35 bg-white text-[#252628]">
              {staff.role}
            </span>
            <span
              className={`font-sans-label text-[10px] px-3 py-1 border ${
                staff.isActive
                  ? "bg-[#2e4736] text-white border-[#2e4736]"
                  : "bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40"
              }`}
            >
              {staff.isActive ? "ACTIVE" : "INACTIVE"}
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 border flex items-center gap-2.5 text-xs font-sans ${
            notice.type === "success"
              ? "bg-[#e5efe8] border-[#1f5132]/40 text-[#1f5132]"
              : "bg-[#f4e6e6] border-[#7a2929]/40 text-[#7a2929]"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Profile & Assigned Services */}
        <div className="lg:col-span-5 space-y-6">
          {/* Profile Card */}
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-[#252628]/30 p-6 space-y-4"
          >
            <div className="border-b border-[#252628]/20 pb-3">
              <p className="font-sans-label text-[9px] text-[#46443f]">Identity &amp; Access</p>
              <h2 className="font-serif-editorial text-2xl text-[#252628]">Staff Profile</h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-sans-label text-[9px] mb-1">First Name</label>
                <input
                  required
                  type="text"
                  value={profileForm.firstName}
                  onChange={(e) => setProfileForm({ ...profileForm, firstName: e.target.value })}
                  className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                />
              </div>
              <div>
                <label className="block font-sans-label text-[9px] mb-1">Last Name</label>
                <input
                  type="text"
                  value={profileForm.lastName}
                  onChange={(e) => setProfileForm({ ...profileForm, lastName: e.target.value })}
                  className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                />
              </div>
            </div>

            <div>
              <label className="block font-sans-label text-[9px] mb-1">Phone Number</label>
              <input
                type="tel"
                value={profileForm.phoneNumber}
                onChange={(e) => setProfileForm({ ...profileForm, phoneNumber: e.target.value })}
                placeholder="+91 98765 43210"
                className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-sans-label text-[9px] mb-1">Role</label>
                <select
                  value={profileForm.role}
                  onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value })}
                  className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3 py-2 font-sans-label text-[10px] focus:outline-none focus:border-[#252628]"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-sans cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profileForm.isActive}
                    onChange={(e) => setProfileForm({ ...profileForm, isActive: e.target.checked })}
                    className="accent-[#252628] w-4 h-4"
                  />
                  <span>Active &amp; Bookable</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block font-sans-label text-[9px] mb-1">
                Reset Password (Optional)
              </label>
              <input
                type="password"
                value={profileForm.password}
                onChange={(e) => setProfileForm({ ...profileForm, password: e.target.value })}
                placeholder="Leave blank to keep current password"
                className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Profile</span>
            </button>
          </form>

          {/* Assigned Treatments Card */}
          <div className="bg-white border border-[#252628]/30 p-6 space-y-4">
            <div className="border-b border-[#252628]/20 pb-3 flex items-center justify-between">
              <div>
                <p className="font-sans-label text-[9px] text-[#46443f]">Service Eligibility</p>
                <h2 className="font-serif-editorial text-2xl text-[#252628]">Assigned Rituals</h2>
              </div>
              <span className="font-sans-label text-[10px] text-[#46443f]">
                {selectedServiceIds.length} / {allServices.length}
              </span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {allServices.map((svc) => {
                const checked = selectedServiceIds.includes(svc.id);
                return (
                  <label
                    key={svc.id}
                    className={`flex items-center justify-between p-2.5 border cursor-pointer transition-colors ${
                      checked
                        ? "bg-[#f7f5f0] border-[#252628]"
                        : "bg-white border-[#252628]/20 hover:border-[#252628]/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedServiceIds((prev) =>
                            prev.includes(svc.id)
                              ? prev.filter((id) => id !== svc.id)
                              : [...prev, svc.id]
                          )
                        }
                        className="accent-[#252628]"
                      />
                      <span className="font-sans text-xs text-[#252628]">{svc.name}</span>
                    </div>
                    <span className="font-sans text-[11px] text-[#46443f]">
                      {svc.durationMinutes}m
                    </span>
                  </label>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleSaveServices}
              disabled={savingServices}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {savingServices ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Assigned Rituals</span>
            </button>
          </div>
        </div>

        {/* Right Column: Weekly Schedule, Time-Offs & Appointments */}
        <div className="lg:col-span-7 space-y-6">
          {/* Weekly Working Hours */}
          <div className="bg-white border border-[#252628]/30 p-6 space-y-4">
            <div className="border-b border-[#252628]/20 pb-3 flex items-center justify-between">
              <div>
                <p className="font-sans-label text-[9px] text-[#46443f]">Availability Hours</p>
                <h2 className="font-serif-editorial text-2xl text-[#252628]">Weekly Schedule</h2>
              </div>
              <button
                type="button"
                onClick={handleSaveSchedule}
                disabled={savingSchedule}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#252628] text-white font-sans-label text-[9px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingSchedule ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Save className="w-3 h-3" />
                )}
                <span>Save Schedule</span>
              </button>
            </div>

            <div className="divide-y divide-[#252628]/15">
              {schedules.map((sc, idx) => (
                <div
                  key={sc.dayOfWeek}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <label className="inline-flex items-center gap-2.5 w-32 font-sans text-xs font-medium text-[#252628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sc.isActive}
                      onChange={(e) => {
                        const copy = [...schedules];
                        copy[idx] = { ...copy[idx], isActive: e.target.checked };
                        setSchedules(copy);
                      }}
                      className="accent-[#252628] w-4 h-4"
                    />
                    <span>{DAY_NAMES[sc.dayOfWeek]}</span>
                  </label>

                  {sc.isActive ? (
                    <div className="flex items-center gap-2 font-sans text-xs">
                      <input
                        type="time"
                        value={sc.startTime}
                        onChange={(e) => {
                          const copy = [...schedules];
                          copy[idx] = { ...copy[idx], startTime: e.target.value };
                          setSchedules(copy);
                        }}
                        className="bg-[#f7f5f0] border border-[#252628]/35 px-2.5 py-1 text-xs"
                      />
                      <span className="text-[#46443f]">to</span>
                      <input
                        type="time"
                        value={sc.endTime}
                        onChange={(e) => {
                          const copy = [...schedules];
                          copy[idx] = { ...copy[idx], endTime: e.target.value };
                          setSchedules(copy);
                        }}
                        className="bg-[#f7f5f0] border border-[#252628]/35 px-2.5 py-1 text-xs"
                      />
                    </div>
                  ) : (
                    <span className="font-sans-label text-[9px] text-[#46443f]/70">Day Off</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Time-Off / Leave Blocks */}
          <div className="bg-white border border-[#252628]/30 p-6 space-y-4">
            <div className="border-b border-[#252628]/20 pb-3">
              <p className="font-sans-label text-[9px] text-[#46443f]">Unavailability Blocks</p>
              <h2 className="font-serif-editorial text-2xl text-[#252628]">Time Off &amp; Leave</h2>
            </div>

            <form
              onSubmit={handleAddTimeOff}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-[#f7f5f0] p-3.5 border border-[#252628]/20"
            >
              <div className="sm:col-span-4">
                <label className="block font-sans-label text-[9px] mb-1">From *</label>
                <input
                  required
                  type="datetime-local"
                  value={timeOffForm.startsAt}
                  onChange={(e) => setTimeOffForm({ ...timeOffForm, startsAt: e.target.value })}
                  className="w-full bg-white border border-[#252628]/35 px-2 py-1.5 font-sans text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block font-sans-label text-[9px] mb-1">To *</label>
                <input
                  required
                  type="datetime-local"
                  value={timeOffForm.endsAt}
                  onChange={(e) => setTimeOffForm({ ...timeOffForm, endsAt: e.target.value })}
                  className="w-full bg-white border border-[#252628]/35 px-2 py-1.5 font-sans text-xs"
                />
              </div>
              <div className="sm:col-span-4 flex gap-2">
                <div className="flex-1">
                  <label className="block font-sans-label text-[9px] mb-1">Reason</label>
                  <input
                    type="text"
                    value={timeOffForm.reason}
                    onChange={(e) => setTimeOffForm({ ...timeOffForm, reason: e.target.value })}
                    placeholder="Leave / Training"
                    className="w-full bg-white border border-[#252628]/35 px-2 py-1.5 font-sans text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingTimeOff}
                  title="Add Time Off"
                  className="px-3 py-1.5 bg-[#252628] text-white self-end hover:opacity-90 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>

            {staff.timeOffs && staff.timeOffs.length > 0 ? (
              <div className="space-y-2">
                {staff.timeOffs.map((toff) => (
                  <div
                    key={toff.id}
                    className="flex items-center justify-between px-3.5 py-2.5 border border-[#252628]/20 text-xs font-sans"
                  >
                    <div>
                      <div className="font-medium text-[#252628]">
                        {format(new Date(toff.startsAt), "MMM d, h:mm a")} →{" "}
                        {format(new Date(toff.endsAt), "MMM d, h:mm a")}
                      </div>
                      {toff.reason && <div className="text-[#46443f] text-[11px]">{toff.reason}</div>}
                    </div>
                    <button
                      onClick={() => handleDeleteTimeOff(toff.id)}
                      className="p-1.5 text-[#7a2929] hover:bg-[#f4e6e6] cursor-pointer"
                      title="Remove time off"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs font-sans text-[#46443f]">No leave or time-off scheduled.</p>
            )}
          </div>

          {/* Assigned Appointments */}
          <div className="bg-white border border-[#252628]/30 p-6 space-y-4">
            <div className="border-b border-[#252628]/20 pb-3 flex items-center justify-between">
              <div>
                <p className="font-sans-label text-[9px] text-[#46443f]">Recent &amp; Upcoming</p>
                <h2 className="font-serif-editorial text-2xl text-[#252628]">
                  Assigned Appointments
                </h2>
              </div>
              <Link
                href="/admin/bookings"
                className="font-sans-label text-[9px] text-[#252628] hover:underline"
              >
                Open Ledger →
              </Link>
            </div>

            {staff.appointments && staff.appointments.length > 0 ? (
              <div className="divide-y divide-[#252628]/15">
                {staff.appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs font-sans"
                  >
                    <div>
                      <div className="font-serif-editorial text-lg text-[#252628]">
                        {appt.customerName}
                      </div>
                      <div className="flex items-center gap-2 text-[#46443f] text-[11px]">
                        <Clock className="w-3 h-3" />
                        <span>{format(new Date(appt.startsAt), "MMM d, yyyy • h:mm a")}</span>
                        <span>• {appt.service?.name || "Treatment"}</span>
                      </div>
                    </div>
                    <span className="font-sans-label text-[9px] px-2 py-0.5 border border-[#252628]/30 bg-[#f7f5f0]">
                      {appt.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center text-xs font-sans text-[#46443f]">
                <CalendarIcon className="w-6 h-6 mx-auto mb-1.5 text-[#252628]/30" />
                No appointments assigned to {staff.firstName} yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
