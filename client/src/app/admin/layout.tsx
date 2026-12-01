"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  Users,
  Scissors,
  UserCheck,
  Settings,
  LogOut,
  Menu,
  X,
  MessageSquareQuote,
  ExternalLink,
} from 'lucide-react';
import { useState } from 'react';
import { useSession, signOut } from 'next-auth/react';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { data: session } = useSession();
  const userRole = (session?.user?.role || '').toUpperCase();

  // Login screen renders full-bleed without the CRM sidebar chrome
  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const allNavigation = [
    { name: 'Overview', href: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Appointments', href: '/admin/bookings', icon: Calendar },
    { name: 'Clients Directory', href: '/admin/customers', icon: Users, adminOnly: true },
    { name: 'Treatments Menu', href: '/admin/services', icon: Scissors, adminOnly: true },
    { name: 'Master Staff', href: '/admin/staff', icon: UserCheck, adminOnly: true },
    { name: 'Guest Reviews', href: '/admin/reviews', icon: MessageSquareQuote, adminOnly: true },
    { name: 'Profile & Account', href: '/admin/profile', icon: Settings },
  ];

  const navigation = allNavigation.filter(
    (item) => !item.adminOnly || userRole === 'ADMIN' || userRole === 'OWNER'
  );

  return (
    <div className="flex h-screen bg-[#c4beae] text-[#252628] overflow-hidden selection:bg-[#252628] selection:text-white">
      {/* Mobile Sidebar Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-[#141517]/65 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Editorial Charcoal Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#252628] text-white border-r border-white/15 transform transition-transform duration-200 ease-in-out lg:relative lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-20 flex items-center justify-between border-b border-white/15 px-6">
          <Link href="/admin/dashboard" className="block">
            <div className="font-serif-editorial text-xl tracking-wide text-white leading-tight">
              Naturals Salon
            </div>
            <div className="font-sans-label text-[9px] text-[#c4beae] mt-0.5">
              Kottakkal • Admin CRM
            </div>
          </Link>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden text-white/70 hover:text-white p-1"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col h-[calc(100vh-5rem)] justify-between pb-6">
          <nav className="p-4 space-y-1 overflow-y-auto">
            <div className="font-sans-label text-[9px] text-[#c4beae]/60 mb-3 px-3 mt-2">
              Operations Console
            </div>
            {navigation.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 text-[11px] font-sans-label transition-colors border ${
                    isActive
                      ? 'bg-[#c4beae] text-[#252628] border-[#c4beae] font-semibold'
                      : 'text-white/75 border-transparent hover:border-white/20 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <item.icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#252628]' : 'text-[#c4beae]/75'}`}
                  />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>

          <div className="px-4 space-y-2 border-t border-white/15 pt-4">
            {session?.user && (
              <div className="px-3 py-2 border border-white/15 bg-white/5 mb-2">
                <div className="font-serif-editorial text-sm text-white truncate">
                  {session.user.name || session.user.email}
                </div>
                <div className="font-sans-label text-[9px] text-[#c4beae] mt-0.5">
                  {userRole || 'STAFF'}
                </div>
              </div>
            )}

            <Link
              href="/"
              target="_blank"
              className="w-full flex items-center justify-between px-3.5 py-2 text-[10px] font-sans-label text-[#c4beae] border border-white/15 hover:bg-white/10 hover:text-white transition-colors"
            >
              <span>Public Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            <button
              onClick={() => {
                sessionStorage.removeItem('accessToken');
                signOut({ callbackUrl: '/admin/login' });
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 text-[10px] font-sans-label text-[#f2b8b5] border border-transparent hover:border-[#f2b8b5]/40 hover:bg-[#f2b8b5]/10 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Header Bar */}
        <header className="h-16 flex items-center justify-between px-5 border-b border-[#252628]/25 bg-[#c4beae] lg:hidden shrink-0">
          <div>
            <div className="font-serif-editorial text-lg text-[#252628] leading-none">
              Naturals Salon CRM
            </div>
            <div className="font-sans-label text-[9px] text-[#46443f] mt-1">Kottakkal Studio</div>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 border border-[#252628]/40 text-[#252628] hover:bg-[#252628] hover:text-white transition-colors"
            aria-label="Toggle navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
        </header>

        {/* Page Shell */}
        <main className="flex-1 overflow-auto bg-[#c4beae]">
          <div className="p-5 sm:p-8 md:p-10 max-w-7xl mx-auto w-full">{children}</div>
        </main>
      </div>
    </div>
  );
}
