"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AdminStaffApi,
  AdminStaffRecord,
  BookingApi,
  Service,
} from "@/lib/api/services";
import {
  UserCheck,
  Plus,
  Loader2,
  X,
  ArrowRight,
  AlertCircle,
  Power,
} from "lucide-react";

const ROLE_OPTIONS = ["STYLIST", "STAFF", "ADMIN", "OWNER"];

export default function StaffPage() {
  const [staff, setStaff] = useState<AdminStaffRecord[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [showModal, setShowModal] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phoneNumber: "",
    password: "",
    role: "STYLIST",
    serviceIds: [] as string[],
  });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const fetchStaff = useCallback(() => {
    setLoading(true);
    AdminStaffApi.listStaff("hq")
      .then((res) => setStaff(res.data || []))
      .catch((err: unknown) => console.error("Failed to load staff", err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchStaff();
    BookingApi.getAvailableServices("hq")
      .then((res) => setServices(res.data || []))
      .catch(() => {});
  }, [fetchStaff]);

  const handleToggleService = (svcId: string) => {
    setFormData((prev) => ({
      ...prev,
      serviceIds: prev.serviceIds.includes(svcId)
        ? prev.serviceIds.filter((id) => id !== svcId)
        : [...prev.serviceIds, svcId],
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      await AdminStaffApi.createStaff("hq", {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
        phoneNumber: formData.phoneNumber.trim() || undefined,
        password: formData.password,
        role: formData.role,
        serviceIds: formData.serviceIds.length > 0 ? formData.serviceIds : undefined,
      });
      setFormData({
        firstName: "",
        lastName: "",
        email: "",
        phoneNumber: "",
        password: "",
        role: "STYLIST",
        serviceIds: [],
      });
      setShowModal(false);
      fetchStaff();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create staff account");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (member: AdminStaffRecord) => {
    setBusyId(member.id);
    try {
      if (member.isActive) {
        await AdminStaffApi.disableStaff("hq", member.id);
      } else {
        await AdminStaffApi.enableStaff("hq", member.id);
      }
      fetchStaff();
    } catch (err) {
      console.error("Failed toggling staff status", err);
    } finally {
      setBusyId(null);
    }
  };

  const filtered = staff.filter((s) => {
    if (statusFilter === "ACTIVE") return s.isActive;
    if (statusFilter === "INACTIVE") return !s.isActive;
    return true;
  });

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#252628]/35">
        <div>
          <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
            Team &amp; Stylist Roster
          </p>
          <h1 className="font-serif-editorial text-4xl text-[#252628]">Master Staff</h1>
          <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
            Add stylists, assign treatments, manage weekly working hours, and track schedules.
          </p>
        </div>

        <button
          onClick={() => {
            setError("");
            setShowModal(true);
          }}
          className="inline-flex items-center gap-2 bg-[#252628] text-white px-5 py-2.5 font-sans-label text-[10px] hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Staff Member</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          {(["ALL", "ACTIVE", "INACTIVE"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`filter-btn ${statusFilter === tab ? "active" : ""}`}
            >
              {tab} ({tab === "ALL" ? staff.length : staff.filter((s) => (tab === "ACTIVE" ? s.isActive : !s.isActive)).length})
            </button>
          ))}
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="bg-white border border-[#252628]/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left font-sans">
            <thead className="font-sans-label text-[10px] text-[#252628] bg-[#ece9e0] border-b border-[#252628]/30">
              <tr>
                <th className="px-6 py-4 font-semibold">Team Member</th>
                <th className="px-6 py-4 font-semibold">Role</th>
                <th className="px-6 py-4 font-semibold">Contact</th>
                <th className="px-6 py-4 font-semibold">Treatments</th>
                <th className="px-6 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 font-semibold text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252628]/15">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center text-[#46443f]">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#252628]" />
                    <span className="font-serif-editorial text-lg">Loading staff roster...</span>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center text-[#46443f]">
                    <UserCheck className="mx-auto h-10 w-10 text-[#252628]/30 mb-3" />
                    <p className="font-serif-editorial text-xl text-[#252628]">
                      No staff members found
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((member) => (
                  <tr key={member.id} className="hover:bg-[#f7f5f0] transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-[#252628] text-[#c4beae] flex items-center justify-center font-serif-editorial text-lg shrink-0">
                          {member.firstName?.charAt(0) || member.name.charAt(0)}
                        </div>
                        <div>
                          <div className="font-serif-editorial text-lg text-[#252628] leading-tight">
                            {member.name}
                          </div>
                          <div className="text-[11px] text-[#46443f]">
                            {member.appointmentCount ?? 0} bookings logged
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="font-sans-label text-[9px] px-2.5 py-1 border border-[#252628]/35 bg-[#ece9e0] text-[#252628]">
                        {member.role}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-[#46443f]">
                      <div>{member.email}</div>
                      {member.phoneNumber && (
                        <div className="text-[11px] mt-0.5">{member.phoneNumber}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#252628]">
                      <span className="font-medium">{member.serviceCount ?? member.services?.length ?? 0} rituals</span>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`font-sans-label text-[9px] px-2.5 py-1 border ${
                          member.isActive
                            ? "bg-[#2e4736] text-white border-[#2e4736]"
                            : "bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40"
                        }`}
                      >
                        {member.isActive ? "ACTIVE" : "INACTIVE"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => handleToggleStatus(member)}
                          disabled={busyId === member.id}
                          title={member.isActive ? "Deactivate Staff" : "Activate Staff"}
                          className="p-2 bg-white border border-[#252628]/35 text-[#252628] hover:bg-[#252628] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <Link
                          href={`/admin/staff/${member.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#252628] text-white font-sans-label text-[9px] hover:opacity-90 transition-opacity"
                        >
                          <span>Manage Details</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Staff Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="bg-[#c4beae] text-[#252628] max-w-lg w-full border border-[#252628] p-6 sm:p-8 relative shadow-2xl max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setShowModal(false)}
              type="button"
              aria-label="Close modal"
              className="absolute top-5 right-5 text-[#252628] hover:opacity-65 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
              New Team Profile
            </p>
            <h2 className="font-serif-editorial text-3xl text-[#252628] pb-3">
              Add Staff Member
            </h2>
            <div className="hairline-dark mb-5" />

            {error && (
              <div className="mb-4 p-3 bg-[#f4e6e6] border border-[#7a2929]/50 text-[#7a2929] text-xs font-sans flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    First Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    placeholder="e.g. Elena"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-serif-editorial text-lg focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Last Name
                  </label>
                  <input
                    type="text"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    placeholder="e.g. Nair"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-serif-editorial text-lg focus:outline-none focus:border-[#252628]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Email *
                  </label>
                  <input
                    required
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="stylist@naturalskottakkal.com"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={formData.phoneNumber}
                    onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Role *
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2.5 font-sans-label text-[10px] focus:outline-none focus:border-[#252628]"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Initial Password *
                  </label>
                  <input
                    required
                    minLength={6}
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Min. 6 characters"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
              </div>

              {services.length > 0 && (
                <div className="bg-white/80 border border-[#252628]/30 p-3.5">
                  <div className="font-sans-label text-[9px] text-[#252628] mb-2">
                    Assigned Treatments (leave blank to assign all active treatments)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                    {services.map((svc) => (
                      <label
                        key={svc.id}
                        className="inline-flex items-center gap-2 text-xs font-sans text-[#252628] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={formData.serviceIds.includes(svc.id)}
                          onChange={() => handleToggleService(svc.id)}
                          className="accent-[#252628]"
                        />
                        <span className="truncate">{svc.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#252628]/25">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 bg-white border border-[#252628]/50 text-[#252628] font-sans-label text-[10px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Staff Member</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
