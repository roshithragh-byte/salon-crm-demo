"use client";

import { useEffect, useState, useCallback } from "react";
import { ServicesApi, Service, ServiceCategoryItem } from "@/lib/api/services";
import { Scissors, Clock, Plus, Edit3, X, Loader2, AlertCircle } from "lucide-react";

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<ServiceCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [formState, setFormState] = useState({
    name: "",
    description: "",
    durationMinutes: "45",
    basePrice: "1000",
    offerPrice: "",
    categoryId: "",
    isActive: true,
  });

  const loadServices = useCallback(() => {
    setLoading(true);
    ServicesApi.getAdminServices("hq")
      .then((res) => {
        setServices(res.data || []);
        setCategories(res.categories || []);
      })
      .catch((err: unknown) => console.error("Failed to load services", err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const openCreate = () => {
    setEditingService(null);
    setError("");
    setFormState({
      name: "",
      description: "",
      durationMinutes: "45",
      basePrice: "1000",
      offerPrice: "",
      categoryId: categories[0]?.id || "",
      isActive: true,
    });
    setModalMode("create");
  };

  const openEdit = (svc: Service) => {
    setEditingService(svc);
    setError("");
    setFormState({
      name: svc.name || "",
      description: svc.description || "",
      durationMinutes: String(svc.durationMinutes || 45),
      basePrice: String(svc.basePrice ?? 0),
      offerPrice: svc.offerPrice != null ? String(svc.offerPrice) : "",
      categoryId: svc.categoryId || svc.category?.id || categories[0]?.id || "",
      isActive: svc.isActive !== false,
    });
    setModalMode("edit");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        name: formState.name.trim(),
        description: formState.description.trim() || undefined,
        durationMinutes: Number(formState.durationMinutes),
        basePrice: Number(formState.basePrice),
        offerPrice: formState.offerPrice.trim() ? Number(formState.offerPrice) : null,
        categoryId: formState.categoryId || undefined,
        isActive: formState.isActive,
      };
      if (modalMode === "create") {
        await ServicesApi.createService("hq", payload);
      } else if (modalMode === "edit" && editingService) {
        await ServicesApi.updateService("hq", editingService.id, payload);
      }
      setModalMode(null);
      loadServices();
    } catch (err: any) {
      setError(err?.message || "Failed to save treatment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#252628]/35">
        <div>
          <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
            Salon Service Menu
          </p>
          <h1 className="font-serif-editorial text-4xl text-[#252628]">Treatments Menu</h1>
          <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
            Add treatments, adjust durations, and manage live pricing across Web and Admin.
          </p>
        </div>

        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-[#252628] text-white px-5 py-2.5 font-sans-label text-[10px] hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Treatment</span>
        </button>
      </div>

      <div className="bg-white border border-[#252628]/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left font-sans">
            <thead className="font-sans-label text-[10px] text-[#252628] bg-[#ece9e0] border-b border-[#252628]/30">
              <tr>
                <th className="px-6 py-4 font-semibold">Treatment Name</th>
                <th className="px-6 py-4 font-semibold">Category</th>
                <th className="px-6 py-4 font-semibold text-center">Duration</th>
                <th className="px-6 py-4 font-semibold text-right">Price</th>
                <th className="px-6 py-4 font-semibold text-center">Status</th>
                <th className="px-6 py-4 font-semibold text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252628]/15">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center text-[#46443f]">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#252628]" />
                    <span className="font-serif-editorial text-lg">Loading treatments...</span>
                  </td>
                </tr>
              ) : services.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center text-[#46443f]">
                    <Scissors className="mx-auto h-10 w-10 text-[#252628]/30 mb-3" />
                    <p className="font-serif-editorial text-xl text-[#252628]">No treatments found</p>
                  </td>
                </tr>
              ) : (
                services.map((s) => (
                  <tr key={s.id} className="hover:bg-[#f7f5f0] transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-serif-editorial text-lg text-[#252628]">{s.name}</div>
                      {s.description && (
                        <div className="text-[11px] text-[#46443f] line-clamp-1 mt-0.5">
                          {s.description}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#46443f]">
                      {s.category?.name || "General"}
                    </td>
                    <td className="px-6 py-4 text-center text-[#46443f]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {s.durationMinutes} mins
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {s.offerPrice ? (
                        <div className="flex flex-col items-end">
                          <span className="font-semibold text-[#252628]">₹{s.offerPrice}</span>
                          <span className="line-through text-[11px] text-[#46443f]">₹{s.basePrice}</span>
                        </div>
                      ) : (
                        <span className="font-semibold text-[#252628]">₹{s.basePrice}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span
                        className={`font-sans-label text-[9px] px-2.5 py-1 border ${
                          s.isActive !== false
                            ? "bg-[#2e4736] text-white border-[#2e4736]"
                            : "bg-[#f4e6e6] text-[#7a2929] border-[#7a2929]/40"
                        }`}
                      >
                        {s.isActive !== false ? "ACTIVE" : "HIDDEN"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => openEdit(s)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#252628]/40 text-[#252628] font-sans-label text-[9px] hover:bg-[#252628] hover:text-white transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Service Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
        >
          <div className="bg-[#c4beae] text-[#252628] max-w-lg w-full border border-[#252628] p-6 sm:p-8 relative shadow-2xl">
            <button
              onClick={() => setModalMode(null)}
              type="button"
              aria-label="Close modal"
              className="absolute top-5 right-5 text-[#252628] hover:opacity-65 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="font-serif-editorial text-3xl text-[#252628] pb-3">
              {modalMode === "create" ? "Add Treatment" : "Edit Treatment"}
            </h2>
            <div className="hairline-dark mb-5" />

            {error && (
              <div className="mb-4 p-3 bg-[#f4e6e6] border border-[#7a2929]/50 text-[#7a2929] text-xs font-sans flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                  Treatment Name *
                </label>
                <input
                  required
                  type="text"
                  value={formState.name}
                  onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                  className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-serif-editorial text-lg focus:outline-none focus:border-[#252628]"
                />
              </div>

              {categories.length > 0 && (
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Category
                  </label>
                  <select
                    value={formState.categoryId}
                    onChange={(e) => setFormState({ ...formState, categoryId: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2.5 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Duration (min) *
                  </label>
                  <input
                    required
                    type="number"
                    min={5}
                    max={480}
                    value={formState.durationMinutes}
                    onChange={(e) => setFormState({ ...formState, durationMinutes: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Base Price (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={formState.basePrice}
                    onChange={(e) => setFormState({ ...formState, basePrice: e.target.value })}
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
                <div>
                  <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                    Offer Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.offerPrice}
                    onChange={(e) => setFormState({ ...formState, offerPrice: e.target.value })}
                    placeholder="Optional"
                    className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-sans-label text-[10px] font-semibold mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formState.description}
                  onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                  className="w-full bg-white border border-[#252628]/50 px-3 py-2 font-sans text-xs focus:outline-none focus:border-[#252628]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-sans cursor-pointer">
                <input
                  type="checkbox"
                  checked={formState.isActive}
                  onChange={(e) => setFormState({ ...formState, isActive: e.target.checked })}
                  className="accent-[#252628] w-4 h-4"
                />
                <span>Visible &amp; Bookable by Clients</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#252628]/25">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-5 py-2.5 bg-white border border-[#252628]/50 font-sans-label text-[10px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Treatment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
