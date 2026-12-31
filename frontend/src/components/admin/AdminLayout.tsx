
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  FiGrid,
  FiCalendar,
  FiTruck,
  FiUsers,
  FiCreditCard,
  FiMessageSquare,
  FiHelpCircle,
  FiSettings,
  FiMenu,
  FiX,
  FiBell,
  FiLogOut,
  FiExternalLink,
  FiChevronRight,
  FiCheck,
} from "react-icons/fi";
import { useAuth } from "../../context/useAuth";
import { api } from "../../services/api";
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
  "/admin": "Overview",
  "/admin/bookings": "Bookings",
  "/admin/vehicles": "Vehicles",
  "/admin/customers": "Customers",
  "/admin/payments": "Payments",
  "/admin/inquiries": "Inquiries",
  "/admin/faqs": "FAQs",
  "/admin/payment-methods": "Payment methods",
};

interface RecentBooking {
  reference: string;
  status: string;
  customer: string;
  vehicle: string;
  start_date: string;
  end_date: string;
  total_amount: number | string | null;
  created_at: string;
}

interface DashboardActivity {
  recent_bookings: RecentBooking[];
}

interface BookingNotification {
  reference: string;
  customer: string;
  vehicle: string;
  start_date: string;
  end_date: string;
  created_at: string;
  read: boolean;
}

const LAST_BOOKING_CHECK_KEY = "khaza_admin_last_booking_check";
const BOOKING_NOTIFICATIONS_KEY = "khaza_admin_booking_notifications";

function loadSavedNotifications(): BookingNotification[] {
  try {
    const saved = localStorage.getItem(BOOKING_NOTIFICATIONS_KEY);
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is BookingNotification =>
        item !== null &&
        typeof item === "object" &&
        typeof item.reference === "string" &&
        typeof item.customer === "string" &&
        typeof item.vehicle === "string" &&
        typeof item.created_at === "string" &&
        typeof item.read === "boolean"
    );
  } catch {
    return [];
  }
}

function latestBookingTimestamp(
  bookings: RecentBooking[]
): string | null {
  const timestamps = bookings
    .map((booking) => booking.created_at)
    .filter((value) => !Number.isNaN(Date.parse(value)));

  if (timestamps.length === 0) return null;

  return timestamps.reduce((latest, current) =>
    Date.parse(current) > Date.parse(latest) ? current : latest
  );
}

function formatNotificationDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Recently";
  }

  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [notifications, setNotifications] = useState<BookingNotification[]>(
    loadSavedNotifications
  );

  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const title = titles[location.pathname] || "Management";

  const unreadCount = notifications.filter(
    (item) => !item.read
  ).length;

  const signOut = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  // Check for new bookings every 15 seconds.
  useEffect(() => {
    let active = true;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    let lastCheckedAt = localStorage.getItem(
      LAST_BOOKING_CHECK_KEY
    );

    const checkForNewBookings = async () => {
      const requestStartedAt = new Date().toISOString();

      try {
        const data = await api.get<DashboardActivity>(
          "/admin/dashboard/activity/"
        );

        if (!active) return;

        const recentBookings = data.recent_bookings ?? [];
        const latestTimestamp = latestBookingTimestamp(recentBookings);

        // First-ever use: establish a baseline without notifying
        // about historical bookings.
        if (lastCheckedAt === null) {
          lastCheckedAt = latestTimestamp ?? requestStartedAt;

          localStorage.setItem(
            LAST_BOOKING_CHECK_KEY,
            lastCheckedAt
          );
        } else {
          const previousTimestamp = Date.parse(lastCheckedAt);

          const newBookings = recentBookings.filter((booking) => {
            const createdAt = Date.parse(booking.created_at);

            return (
              !Number.isNaN(createdAt) &&
              createdAt > previousTimestamp
            );
          });

          if (newBookings.length > 0) {
            const newNotifications: BookingNotification[] =
              newBookings.map((booking) => ({
                reference: booking.reference,
                customer: booking.customer,
                vehicle: booking.vehicle,
                start_date: booking.start_date,
                end_date: booking.end_date,
                created_at: booking.created_at,
                read: false,
              }));

            setNotifications((previous) => {
              const existingReferences = new Set(
                previous.map((item) => item.reference)
              );

              const uniqueNotifications = newNotifications.filter(
                (item) => !existingReferences.has(item.reference)
              );

              return [...uniqueNotifications, ...previous].slice(0, 30);
            });
          }

          // Advance the timestamp only to the latest booking
          // actually returned by the API.
          if (
            latestTimestamp &&
            Date.parse(latestTimestamp) > previousTimestamp
          ) {
            lastCheckedAt = latestTimestamp;

            localStorage.setItem(
              LAST_BOOKING_CHECK_KEY,
              latestTimestamp
            );
          }
        }
      } catch (error) {
        console.error(
          "Could not check booking notifications:",
          error
        );
      } finally {
        if (active) {
          timeoutId = setTimeout(checkForNewBookings, 15000);
        }
      }
    };

    void checkForNewBookings();

    return () => {
      active = false;

      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

  // Save notifications across page refreshes.
  useEffect(() => {
    localStorage.setItem(
      BOOKING_NOTIFICATIONS_KEY,
      JSON.stringify(notifications)
    );
  }, [notifications]);

  // Mark a notification as read only when clicked.
  const markNotificationAsRead = (reference: string) => {
    setNotifications((previous) =>
      previous.map((item) =>
        item.reference === reference
          ? { ...item, read: true }
          : item
      )
    );

    setNotificationsOpen(false);
    navigate("/admin/bookings");
  };

  const sidebar = (
    <aside className="flex h-full flex-col bg-[#35101f] text-white">
      <div className="flex h-[82px] items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
          <img
            src={logo}
            alt="Khaza Enterprise"
            className="h-full w-full object-contain"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-extrabold tracking-[.13em]">
            KHAZA ENTERPRISE
          </p>
          <p className="mt-0.5 text-[10px] font-medium tracking-[.16em] text-[#d8b8c3]">
            ADMIN PORTAL
          </p>
        </div>

        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-2 text-white/70 hover:bg-white/10 lg:hidden"
          aria-label="Close menu"
        >
          <FiX size={19} />
        </button>
      </div>

      <nav className="admin-sidebar-scroll flex-1 overflow-y-auto px-3 py-5">
        {(["WORKSPACE", "MANAGEMENT", "CONTENT", "SETTINGS"] as const).map(
          (group) => (
            <div key={group} className="mb-5">
              <p className="mb-2 px-3 text-[9px] font-bold tracking-[.2em] text-[#b98b9b]">
                {group}
              </p>

              <div className="space-y-1">
                {navigation
                  .filter((item) => item.group === group)
                  .map((item) => {
                    const Icon = item.icon;

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all ${
                            isActive
                              ? "bg-[#8b2949] text-white shadow-lg shadow-black/10"
                              : "text-[#e3cfd6] hover:bg-white/8 hover:text-white"
                          }`
                        }
                      >
                        <Icon size={17} className="shrink-0 opacity-90" />
                        <span className="flex-1">{item.label}</span>
                        <FiChevronRight
                          size={14}
                          className="opacity-0 transition group-[.active]:opacity-70"
                        />
                      </NavLink>
                    );
                  })}
              </div>
            </div>
          )
        )}
      </nav>

      <div className="border-t border-white/10 p-3">
        <a
          href="https://www.khazaenterprise.com"
          target="_blank"
          rel="noreferrer"
          className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs text-[#e3cfd6] hover:bg-white/8 hover:text-white"
        >
          <FiExternalLink size={16} />
          View website
        </a>

        <button
          onClick={() => void signOut()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#f1dce3] hover:bg-white/10"
        >
          <FiLogOut size={16} />
          Sign out
        </button>
      </div>
    </aside>
  );

  return (
    <div className="admin-shell min-h-screen bg-[#f7f6f7] text-[#2c2025]">
      <div className="fixed inset-y-0 left-0 z-40 hidden w-[258px] lg:block">
        {sidebar}
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />

          <div className="relative h-full w-[280px] max-w-[85vw] shadow-2xl">
            {sidebar}
          </div>
        </div>
      )}

      <div className="min-h-screen lg:pl-[258px]">
        <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[#eee7ea] bg-white/95 px-4 backdrop-blur sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#eee4e8] p-2.5 text-[#4a0d20] hover:bg-[#fbf4f6] lg:hidden"
              aria-label="Open navigation"
            >
              <FiMenu size={19} />
            </button>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.19em] text-[#a17c89]">
                Khaza Enterprise / Admin
              </p>
              <h1 className="mt-0.5 text-lg font-bold tracking-tight text-[#35101f]">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <a
              href="https://www.khazaenterprise.com"
              target="_blank"
              rel="noreferrer"
              className="hidden text-xs font-semibold text-[#765b65] hover:text-[#8b1a3a] sm:block"
            >
              Visit website
            </a>

            <span className="hidden h-7 w-px bg-[#eee7ea] sm:block" />

            {/* Notification bell */}
            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
                aria-expanded={notificationsOpen}
                title="Notifications"
                onClick={() =>
                  setNotificationsOpen((open) => !open)
                }
                className={`relative rounded-xl p-2 transition ${
                  notificationsOpen
                    ? "bg-[#fbf0f3] text-[#8b1a3a]"
                    : "text-[#765b65] hover:bg-[#fbf4f6]"
                }`}
              >
                <FiBell size={19} />

                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e31e24] px-1 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <>
                  <button
                    aria-label="Close notifications"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setNotificationsOpen(false)}
                  />

                  <div className="absolute right-0 top-[calc(100%+14px)] z-50 w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-[#eee4e8] bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-[#f0e8eb] px-4 py-3.5">
                      <div>
                        <h3 className="text-sm font-bold text-[#35101f]">
                          Notifications
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[#927e86]">
                          {unreadCount === 0
                            ? "You're all caught up"
                            : `${unreadCount} unread booking${unreadCount === 1 ? "" : "s"}`}
                        </p>
                      </div>

                      <FiBell className="text-[#8b1a3a]" size={18} />
                    </div>

                    <div className="max-h-[380px] overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-5 py-10 text-center">
                          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#f8eef2] text-[#8b1a3a]">
                            <FiCheck size={20} />
                          </div>

                          <p className="text-sm font-semibold text-[#49323b]">
                            No new bookings
                          </p>

                          <p className="mt-1 text-xs text-[#927e86]">
                            New booking notifications will appear here.
                          </p>
                        </div>
                      ) : (
                        notifications.map((item) => (
                          <button
                            key={item.reference}
                            type="button"
                            onClick={() =>
                              markNotificationAsRead(item.reference)
                            }
                            className={`flex w-full gap-3 border-b border-[#f4edf0] px-4 py-3.5 text-left transition hover:bg-[#fcf7f9] ${
                              item.read ? "bg-white" : "bg-[#fff8fa]"
                            }`}
                          >
                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f6e8ed] text-[#8b1a3a]">
                              <FiCalendar size={17} />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-xs font-bold text-[#35101f]">
                                  New booking received
                                </p>

                                {!item.read && (
                                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#e31e24]" />
                                )}
                              </div>

                              <p className="mt-1 text-xs text-[#604a53]">
                                <span className="font-semibold">
                                  {item.customer}
                                </span>
                                {" booked "}
                                {item.vehicle}.
                              </p>

                              <p className="mt-1 text-[11px] font-semibold text-[#8b1a3a]">
                                {item.reference}
                              </p>

                              <p className="mt-1 text-[10px] text-[#9a8990]">
                                {formatNotificationDate(item.created_at)}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>

                    <div className="border-t border-[#f0e8eb] px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          navigate("/admin/bookings");
                        }}
                        className="w-full text-center text-xs font-bold text-[#8b1a3a] hover:text-[#5d1028]"
                      >
                        View all bookings
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2.5 border-l border-[#eee7ea] pl-3 sm:pl-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f4e8ed] text-xs font-bold text-[#70223d]">
                {(user?.email || "A").slice(0, 1).toUpperCase()}
              </div>

              <div className="hidden max-w-[150px] sm:block">
                <p className="truncate text-xs font-bold text-[#38252d]">
                  Administrator
                </p>
                <p className="max-w-[150px] truncate text-[10px] text-[#927e86]">
                  {user?.email}
                </p>
              </div>
            </div>
          </div>
        </header>

        <div className="admin-content min-h-[calc(100vh-74px)] px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
          {children}
        </div>

        <footer className="border-t border-[#eee7ea] bg-white px-5 py-4 text-center text-[10px] text-[#9a8990] lg:text-left lg:pl-9">
          © {new Date().getFullYear()} Khaza Enterprise · Administration Portal
        </footer>
      </div>
    </div>
  );
}
