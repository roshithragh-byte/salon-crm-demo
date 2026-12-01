"use client";

import { useEffect, useState } from "react";
import { AdminCustomerApi, CustomerRecord } from "@/lib/api/services";
import { Users, Search, Loader2 } from "lucide-react";

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    AdminCustomerApi.getCustomers("hq")
      .then((res) => setCustomers(res.data || []))
      .catch((err: unknown) => console.error("Failed to load customers", err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = customers.filter(
    (c) =>
      `${c.firstName || ""} ${c.lastName || ""}`
        .toLowerCase()
        .includes(search.toLowerCase()) ||
      c.phoneNumber?.includes(search) ||
      c.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="pb-6 border-b border-[#252628]/35">
        <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
          Guest CRM &amp; Loyalty Ledger
        </p>
        <h1 className="font-serif-editorial text-4xl text-[#252628]">Client Directory</h1>
        <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
          Unified client records created from Website, WhatsApp, and Admin Desk reservations.
        </p>
      </div>

      <div className="bg-white border border-[#252628]/30 overflow-hidden">
        <div className="p-4 border-b border-[#252628]/25 bg-[#f7f5f0] flex flex-col sm:flex-row gap-4 justify-between items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#46443f]" />
            <input
              type="text"
              placeholder="Search name, phone, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 pr-4 py-2 w-full border border-[#252628]/35 bg-white font-sans text-xs text-[#252628] focus:outline-none focus:border-[#252628]"
            />
          </div>
          <div className="font-sans-label text-[10px] text-[#252628] bg-white px-3.5 py-2 border border-[#252628]/30">
            {filtered.length} Total Clients
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left font-sans">
            <thead className="font-sans-label text-[10px] text-[#252628] bg-[#ece9e0] border-b border-[#252628]/30">
              <tr>
                <th className="px-6 py-4 font-semibold">Client</th>
                <th className="px-6 py-4 font-semibold">Contact Details</th>
                <th className="px-6 py-4 font-semibold text-right">Visits</th>
                <th className="px-6 py-4 font-semibold text-right">Loyalty Points</th>
                <th className="px-6 py-4 font-semibold text-right">First Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252628]/15">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-14 text-center text-[#46443f]">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#252628]" />
                    <span className="font-serif-editorial text-lg">Loading client directory...</span>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-14 text-center text-[#46443f]">
                    <Users className="mx-auto h-10 w-10 text-[#252628]/30 mb-3" />
                    <p className="font-serif-editorial text-xl text-[#252628]">No clients found</p>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#f7f5f0] transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-[#252628] text-[#c4beae] flex items-center justify-center font-serif-editorial text-base shrink-0">
                          {c.firstName?.charAt(0)}
                          {c.lastName?.charAt(0)}
                        </div>
                        <div className="font-serif-editorial text-lg text-[#252628]">
                          {c.firstName} {c.lastName}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-[#46443f]">
                      <div className="text-[#252628] font-medium">{c.phoneNumber}</div>
                      {c.email && <div className="text-[11px] mt-0.5">{c.email}</div>}
                    </td>
                    <td className="px-6 py-4 text-right font-semibold text-[#252628]">
                      {c.visitCount || 0}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="font-sans-label text-[9px] px-2.5 py-1 bg-[#ece9e0] text-[#252628] border border-[#252628]/30">
                        {c.loyaltyPoints || 0} pts
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right text-[#46443f]">
                      {new Date(c.createdAt).toLocaleDateString("en-IN")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
