"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Loader2, ArrowLeft } from "lucide-react";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (res?.error) {
        setError("Invalid email or password. Please check your credentials.");
      } else {
        router.push("/admin/dashboard");
        router.refresh();
      }
    } catch {
      setError("An unexpected error occurred while signing in.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#c4beae] text-[#252628] p-6 selection:bg-[#252628] selection:text-white">
      <div className="w-full max-w-md bg-white border border-[#252628] p-8 sm:p-10 shadow-lg">
        <div className="text-center mb-8">
          <p className="font-sans-label text-[10px] text-[#46443f] mb-2">
            Naturals Unisex Salon • Kottakkal
          </p>
          <h1 className="font-serif-editorial text-4xl text-[#252628]">Admin Console</h1>
          <div className="hairline-dark max-w-[140px] mx-auto my-4" />
          <p className="font-serif-editorial text-base text-[#46443f]">
            Authorized salon management &amp; staff only
          </p>
        </div>

        {error && (
          <div className="bg-[#f4e6e6] text-[#7a2929] p-3.5 border border-[#7a2929]/40 flex items-center gap-3 mb-6 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <p className="font-sans">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="admin-email"
              className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
            >
              Email Address
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="manager@naturalskottakkal.com"
              required
              disabled={isLoading}
              className="w-full bg-[#f7f5f0] border border-[#252628]/50 px-3.5 py-2.5 font-serif-editorial text-lg text-[#252628] focus:outline-none focus:border-[#252628] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block font-sans-label text-[10px] font-semibold text-[#252628] mb-1.5"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isLoading}
              className="w-full bg-[#f7f5f0] border border-[#252628]/50 px-3.5 py-2.5 font-serif-editorial text-lg text-[#252628] focus:outline-none focus:border-[#252628] disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 bg-[#252628] text-white font-sans-label text-[11px] font-semibold hover:opacity-90 transition disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              "Sign In to CRM"
            )}
          </button>
        </form>

        <div className="mt-8 pt-5 border-t border-[#252628]/20 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-sans-label text-[10px] text-[#46443f] hover:text-[#252628] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Salon Website</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
