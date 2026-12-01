"use client";

import { useState, useEffect } from "react";
import { ProfileApi, UserProfileRecord } from "@/lib/api/services";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

interface UserProfile {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  password?: string;
  passwordHash?: string;
}

interface ProfileData {
  user: UserProfile;
  roles?: string[];
  salonMembers?: unknown[];
  customerProfiles?: Array<{
    visitCount?: number;
    loyaltyPoints?: number;
  }>;
}

export function ProfileForm() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    phoneNumber: "",
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const data = await ProfileApi.getProfile();
        const rawUser = data?.user as
          | (UserProfileRecord & { password?: string; passwordHash?: string })
          | undefined;
        if (rawUser?.password) delete rawUser.password;
        if (rawUser?.passwordHash) delete rawUser.passwordHash;
        setProfile(data as ProfileData);
        setFormData({
          firstName: data.user?.firstName || "",
          lastName: data.user?.lastName || "",
          phoneNumber: data.user?.phoneNumber || "",
        });
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to load profile");
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess(false);

    try {
      if (!formData.firstName) throw new Error("First name is required");

      const res = await ProfileApi.updateProfile(formData);
      if (res.success) {
        setSuccess(true);
        setProfile((prev) =>
          prev ? { ...prev, user: { ...prev.user, ...res.user } } : null
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 bg-white border border-[#252628]/30">
        <Loader2 className="w-7 h-7 animate-spin text-[#252628]" />
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="bg-[#f4e6e6] text-[#7a2929] p-4 border border-[#7a2929]/40 flex items-center gap-2 text-xs font-sans">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-white p-6 sm:p-8 border border-[#252628]/30 max-w-2xl">
      <h2 className="font-serif-editorial text-2xl text-[#252628] pb-3 border-b border-[#252628]/20 mb-6">
        Profile Details
      </h2>

      {error && (
        <div className="bg-[#f4e6e6] text-[#7a2929] p-3.5 border border-[#7a2929]/40 flex items-center gap-2 mb-6 text-xs font-sans">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {success && (
        <div className="bg-[#e5efe8] text-[#1f5132] p-3.5 border border-[#1f5132]/40 flex items-center gap-2 mb-6 text-xs font-sans">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <p>Profile updated successfully.</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="firstName"
              className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
            >
              First Name
            </label>
            <input
              id="firstName"
              name="firstName"
              value={formData.firstName}
              onChange={handleChange}
              disabled={saving}
              required
              className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3.5 py-2.5 font-serif-editorial text-lg text-[#252628] focus:outline-none focus:border-[#252628]"
            />
          </div>

          <div>
            <label
              htmlFor="lastName"
              className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
            >
              Last Name
            </label>
            <input
              id="lastName"
              name="lastName"
              value={formData.lastName}
              onChange={handleChange}
              disabled={saving}
              className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3.5 py-2.5 font-serif-editorial text-lg text-[#252628] focus:outline-none focus:border-[#252628]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="phoneNumber"
            className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
          >
            Phone Number
          </label>
          <input
            id="phoneNumber"
            name="phoneNumber"
            value={formData.phoneNumber}
            onChange={handleChange}
            disabled={saving}
            className="w-full bg-[#f7f5f0] border border-[#252628]/40 px-3.5 py-2.5 font-sans text-xs text-[#252628] focus:outline-none focus:border-[#252628]"
          />
        </div>

        <div>
          <label
            htmlFor="email"
            className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
          >
            Email Address
          </label>
          <input
            id="email"
            value={profile?.user?.email || ""}
            disabled
            className="w-full bg-[#ece9e0] border border-[#252628]/25 px-3.5 py-2.5 font-sans text-xs text-[#46443f] cursor-not-allowed"
          />
          <p className="text-[11px] font-sans text-[#46443f] mt-1">
            Email address is managed by your account administrator.
          </p>
        </div>

        <div className="pt-4 border-t border-[#252628]/20 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#252628] text-white font-sans-label text-[10px] hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Changes</span>
          </button>
        </div>
      </form>
    </div>
  );
}
