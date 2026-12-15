import { useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { FiGrid, FiCalendar, FiTruck, FiUsers, FiCreditCard, FiMessageSquare, FiHelpCircle, FiSettings, FiMenu, FiX, FiBell, FiLogOut, FiExternalLink, FiChevronRight } from "react-icons/fi";
import { useAuth } from "../../context/useAuth";
import logo from "../../assets/logo/khazaEnterpriseLogo.jpg";

const navigation = [
  { label: "Overview", to: "/admin", icon: FiGrid, end: true, group: "WORKSPACE" },
  { label: "Bookings", to: "/admin/bookings", icon: FiCalendar, group: "WORKSPACE" },
  { label: "Vehicles", to: "/admin/vehicles", icon: FiTruck, group: "MANAGEMENT" },
  { label: "Customers", to: "/admin/customers", icon: FiUsers, group: "MANAGEMENT" },
  { label: "Payments", to: "/admin/payments", icon: FiCreditCard, group: "MANAGEMENT" },
  { label: "Inquiries", to: "/admin/inquiries", icon: FiMessageSquare, group: "CONTENT" },
  { label: "FAQs", to: "/admin/faqs", icon: FiHelpCircle, group: "CONTENT" },
  { label: "Payment methods", to: "/admin/payment-methods", icon: FiSettings, group: "SETTINGS" },
];

const titles: Record<string, string> = {
  "/admin": "Overview", "/admin/bookings": "Bookings", "/admin/vehicles": "Vehicles",
  "/admin/customers": "Customers", "/admin/payments": "Payments", "/admin/inquiries": "Inquiries",
  "/admin/faqs": "FAQs", "/admin/payment-methods": "Payment methods",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const title = titles[location.pathname] || "Management";

  const signOut = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const sidebar = (
    <aside className="flex h-full flex-col bg-[#35101f] text-white">
      <div className="flex h-[82px] items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
          <img src={logo} alt="Khaza Enterprise" className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-extrabold tracking-[.13em]">KHAZA ENTERPRISE</p>
          <p className="mt-0.5 text-[10px] font-medium tracking-[.16em] text-[#d8b8c3]">ADMIN PORTAL</p>
        </div>
        <button onClick={() => setMobileOpen(false)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 lg:hidden" aria-label="Close menu"><FiX size={19}/></button>
      </div>
      <nav className="admin-sidebar-scroll flex-1 overflow-y-auto px-3 py-5">
        {(["WORKSPACE", "MANAGEMENT", "CONTENT", "SETTINGS"] as const).map(group => (
          <div key={group} className="mb-5">
            <p className="mb-2 px-3 text-[9px] font-bold tracking-[.2em] text-[#b98b9b]">{group}</p>
            <div className="space-y-1">
              {navigation.filter(item => item.group === group).map(item => {
                const Icon = item.icon;
                return <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setMobileOpen(false)} className={({ isActive }) => `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all ${isActive ? "bg-[#8b2949] text-white shadow-lg shadow-black/10" : "text-[#e3cfd6] hover:bg-white/8 hover:text-white"}`}>
                  <Icon size={17} className="shrink-0 opacity-90"/><span className="flex-1">{item.label}</span><FiChevronRight size={14} className="opacity-0 transition group-[.active]:opacity-70"/>
                </NavLink>;
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <a href="https://www.khazaenterprise.com" target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs text-[#e3cfd6] hover:bg-white/8 hover:text-white"><FiExternalLink size={16}/> View website</a>
        <button onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#f1dce3] hover:bg-white/10"><FiLogOut size={16}/> Sign out</button>
      </div>
    </aside>
  );

  return <div className="admin-shell min-h-screen bg-[#f7f6f7] text-[#2c2025]">
    <div className="fixed inset-y-0 left-0 z-40 hidden w-[258px] lg:block">{sidebar}</div>
    {mobileOpen && <div className="fixed inset-0 z-50 lg:hidden"><button aria-label="Close navigation" className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)}/><div className="relative h-full w-[280px] max-w-[85vw] shadow-2xl">{sidebar}</div></div>}
    <div className="min-h-screen lg:pl-[258px]">
      <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[#eee7ea] bg-white/95 px-4 backdrop-blur sm:px-7 lg:px-9">
        <div className="flex items-center gap-3">
          <button onClick={() => setMobileOpen(true)} className="rounded-xl border border-[#eee4e8] p-2.5 text-[#4a0d20] hover:bg-[#fbf4f6] lg:hidden" aria-label="Open navigation"><FiMenu size={19}/></button>
          <div><p className="text-[10px] font-bold uppercase tracking-[.19em] text-[#a17c89]">Khaza Enterprise / Admin</p><h1 className="mt-0.5 text-lg font-bold tracking-tight text-[#35101f]">{title}</h1></div>
        </div>
        <div className="flex items-center gap-3 sm:gap-4">
          <a href="https://www.khazaenterprise.com" target="_blank" rel="noreferrer" className="hidden text-xs font-semibold text-[#765b65] hover:text-[#8b1a3a] sm:block">Visit website</a>
          <span className="hidden h-7 w-px bg-[#eee7ea] sm:block"/>
          <button aria-label="Notifications" title="Notifications" className="relative rounded-xl p-2 text-[#765b65] hover:bg-[#fbf4f6]"><FiBell size={18}/><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#e31e24]"/></button>
          <div className="flex items-center gap-2.5 border-l border-[#eee7ea] pl-3 sm:pl-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f4e8ed] text-xs font-bold text-[#70223d]">{(user?.email || "A").slice(0,1).toUpperCase()}</div>
            <div className="hidden max-w-[150px] sm:block"><p className="truncate text-xs font-bold text-[#38252d]">Administrator</p><p className="max-w-[150px] truncate text-[10px] text-[#927e86]">{user?.email}</p></div>
          </div>
        </div>
      </header>
      <div className="admin-content min-h-[calc(100vh-74px)] px-4 py-6 sm:px-7 sm:py-8 lg:px-9">{children}</div>
      <footer className="border-t border-[#eee7ea] bg-white px-5 py-4 text-center text-[10px] text-[#9a8990] lg:text-left lg:pl-9">© {new Date().getFullYear()} Khaza Enterprise · Administration Portal</footer>
    </div>
  </div>;
}
