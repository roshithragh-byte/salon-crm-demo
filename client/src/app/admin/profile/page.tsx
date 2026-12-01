"use client";

import { ProfileForm } from "@/components/ProfileForm";

export default function AdminProfilePage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="pb-6 border-b border-[#252628]/35">
        <p className="font-sans-label text-[10px] text-[#46443f] mb-1">
          Account &amp; Preferences
        </p>
        <h1 className="font-serif-editorial text-4xl text-[#252628]">My Profile</h1>
        <p className="font-serif-editorial text-lg text-[#46443f] mt-1">
          Manage your signed-in administrator details and contact number.
        </p>
      </div>
      <ProfileForm />
    </div>
  );
}
