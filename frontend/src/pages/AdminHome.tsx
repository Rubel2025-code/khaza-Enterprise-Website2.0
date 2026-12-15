import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { FiTruck, FiUsers, FiCalendar, FiDollarSign, FiClock, FiRefreshCw, FiArrowUpRight, FiCreditCard, FiMessageSquare, FiChevronRight } from "react-icons/fi";
import { useAuth } from "../context/useAuth";
import { api } from "../services/api";
import { ApiError } from "../services/apiClient";
import type { DashboardOverview } from "../types/api.types";

type Charts = { bookings_by_month: { month: string; total: number; confirmed: number; cancelled: number }[]; revenue_by_month: { month: string; revenue: number; payments: number }[]; top_vehicles: { vehicle_id: number; name: string; bookings: number; revenue: number }[]; revenue_by_method: { code: string; name: string; revenue: number; payments: number }[] };
type Activity = { recent_bookings: { reference: string; status: string; customer: string; vehicle: string; start_date: string; end_date: string; total_amount: number | null }[]; pending_payments: { id: number; booking_reference: string; customer: string; method: string; amount: number; transaction_id: string; submitted_at: string | null }[]; upcoming_pickups: { reference: string; customer: string; customer_phone: string; vehicle: string; start_date: string; pickup_time: string | null; pickup_location: string }[]; new_inquiries: { id: number; name: string; phone: string; preview: string }[] };
const money = (n: number | null | undefined) => n == null ? "On request" : `৳${Number(n).toLocaleString("en-BD")}`;

function Metric({ label, value, note, icon: Icon, tone, to }: { label: string; value: string | number; note: string; icon: typeof FiTruck; tone: string; to?: string }) {
  const content = <div className="group h-full rounded-2xl border border-[#eee6e9] bg-white p-5 shadow-[0_3px_14px_rgba(53,16,31,.035)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_25px_rgba(53,16,31,.08)]">
    <div className="flex items-start justify-between gap-3"><p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#8d7c83]">{label}</p><span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon size={18}/></span></div>
    <p className="mt-4 text-[28px] font-extrabold tracking-tight text-[#35101f]">{typeof value === "number" ? value.toLocaleString("en-BD") : value}</p>
    <div className="mt-2 flex items-center justify-between gap-2"><p className="text-[11px] text-[#9b8d93]">{note}</p>{to && <FiArrowUpRight className="text-[#9a536c] transition group-hover:translate-x-0.5" size={15}/>}</div>
  </div>;
  return to ? <Link to={to} className="block">{content}</Link> : content;
}

function MiniBars({ title, rows, valueKey, labelKey, format = (v: number) => v.toLocaleString("en-BD") }: { title: string; rows: Record<string, string | number>[]; valueKey: string; labelKey: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map(r => Number(r[valueKey] || 0)));
  return <section className="rounded-2xl border border-[#eee6e9] bg-white p-5 shadow-[0_3px_14px_rgba(53,16,31,.035)] sm:p-6">
    <div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#a17c89]">Performance</p><h2 className="mt-1 text-base font-bold text-[#35101f]">{title}</h2></div><span className="rounded-lg bg-[#faf2f5] px-2.5 py-1.5 text-[10px] font-bold text-[#8b2949]">Last 6 months</span></div>
    {rows.length ? <div className="space-y-4">{rows.map((r, i) => <div key={`${r[labelKey]}-${i}`}><div className="mb-1.5 flex justify-between gap-3 text-xs"><span className="truncate font-medium text-[#75656c]">{r[labelKey]}</span><strong className="shrink-0 text-[#4a0d20]">{format(Number(r[valueKey] || 0))}</strong></div><div className="h-2 overflow-hidden rounded-full bg-[#f4edf0]"><div className="h-full rounded-full bg-gradient-to-r from-[#4a0d20] to-[#b54b6c] transition-all" style={{ width: `${Math.max(1, Number(r[valueKey] || 0) / max * 100)}%` }}/></div></div>)}</div> : <p className="py-8 text-center text-sm text-[#a09399]">No data available yet.</p>}
  </section>;
}

function Panel({ title, eyebrow, to, action, children }: { title: string; eyebrow?: string; to?: string; action?: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-[#eee6e9] bg-white p-5 shadow-[0_3px_14px_rgba(53,16,31,.035)] sm:p-6"><div className="mb-4 flex items-center justify-between gap-3"><div>{eyebrow && <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#a17c89]">{eyebrow}</p>}<h2 className="mt-1 text-base font-bold text-[#35101f]">{title}</h2></div>{to && <Link to={to} className="flex shrink-0 items-center gap-1 text-xs font-bold text-[#8b2949] hover:text-[#4a0d20]">{action || "View all"}<FiChevronRight size={14}/></Link>}</div>{children}</section>;
}

export default function AdminHome() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [charts, setCharts] = useState<Charts | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => { let active = true; setLoading(true); Promise.all([api.get<DashboardOverview>("/admin/dashboard/"), api.get<Charts>("/admin/dashboard/charts/", { months: 6, top: 5 }), api.get<Activity>("/admin/dashboard/activity/")]).then(([d,c,a]) => { if (!active) return; setData(d); setCharts(c); setActivity(a); setError(""); }).catch((e: unknown) => { if (active) setError(e instanceof ApiError ? e.message : "Could not load dashboard data."); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [reload]);
  const today = new Intl.DateTimeFormat("en-BD", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return <div className="mx-auto w-full max-w-[1500px] space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#a17c89]">Business snapshot · {today}</p><h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#35101f] sm:text-[30px]">Good day, {user?.email?.split("@")[0] || "Administrator"}</h2><p className="mt-1 text-sm text-[#887981]">Here’s what’s happening with your rental business today.</p></div><button onClick={() => setReload(x => x + 1)} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#eadde2] bg-white px-4 py-2.5 text-xs font-bold text-[#5a2639] shadow-sm transition hover:bg-[#fbf4f6] disabled:opacity-60"><FiRefreshCw className={loading ? "animate-spin" : ""} size={14}/> Refresh data</button></div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button className="font-bold underline" onClick={() => setReload(x => x + 1)}>Try again</button></div>}
    {loading && !data && <div className="rounded-2xl border border-[#eee6e9] bg-white p-12 text-center text-sm text-[#8d7c83]">Loading live business data…</div>}
    {data && <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        <Metric label="Total vehicles" value={data.vehicles.total} note={`${data.vehicles.available} available · ${data.vehicles.unavailable} unavailable`} icon={FiTruck} tone="bg-[#f7edf1] text-[#8b2949]" to="/admin/vehicles"/>
        <Metric label="Registered customers" value={data.customers.total} note={`${data.customers.new_this_month} joined this month`} icon={FiUsers} tone="bg-[#f0f1fa] text-[#555c9b]" to="/admin/customers"/>
        <Metric label="Total bookings" value={data.bookings.total} note={`${data.bookings.pending} pending · ${data.bookings.confirmed} confirmed`} icon={FiCalendar} tone="bg-[#edf5f2] text-[#367b61]" to="/admin/bookings"/>
        <Metric label="Revenue collected" value={money(data.revenue.total)} note={`${money(data.revenue.this_month)} collected this month`} icon={FiDollarSign} tone="bg-[#fbf3e8] text-[#a8752d]"/>
        <Metric label="Awaiting verification" value={data.payments.pending_verification} note="Transactions waiting for review" icon={FiClock} tone="bg-[#fff2e8] text-[#bd6b30]" to="/admin/payments?status=pending_verification"/>
        <Metric label="Refunds to process" value={data.payments.needs_refund} note="Cancelled or rejected booking payments" icon={FiCreditCard} tone="bg-[#fff0f0] text-[#b84b4b]" to="/admin/payments?needs_refund=true"/>
        <Metric label="Upcoming pickups" value={data.bookings.upcoming} note={`${data.bookings.active_now} rentals active now`} icon={FiCalendar} tone="bg-[#eef4fa] text-[#4d759e]" to="/admin/bookings"/>
        <Metric label="New inquiries" value={data.inquiries.new} note={`${data.inquiries.total} total inquiries received`} icon={FiMessageSquare} tone="bg-[#f4effa] text-[#8061a2]" to="/admin/inquiries"/>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">{charts && <><MiniBars title="Bookings by month" rows={charts.bookings_by_month} valueKey="total" labelKey="month"/><MiniBars title="Verified revenue by month" rows={charts.revenue_by_month} valueKey="revenue" labelKey="month" format={money}/><MiniBars title="Most booked vehicles" rows={charts.top_vehicles} valueKey="bookings" labelKey="name"/><MiniBars title="Revenue by payment method" rows={charts.revenue_by_method} valueKey="revenue" labelKey="name" format={money}/></>}</div>
      {activity && <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Recent bookings" eyebrow="Latest activity" to="/admin/bookings"><div className="divide-y divide-[#f1ebee]">{activity.recent_bookings.length ? activity.recent_bookings.map(b=><div key={b.reference} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0"><p className="text-xs font-bold text-[#4a0d20]">{b.reference}</p><p className="mt-0.5 truncate text-xs text-[#75656c]">{b.customer} · {b.vehicle}</p><p className="mt-1 text-[10px] text-[#a09399]">{b.start_date} – {b.end_date}</p></div><div className="text-right"><span className="inline-flex rounded-full bg-[#f7edf1] px-2.5 py-1 text-[10px] font-bold capitalize text-[#8b2949]">{b.status.replaceAll("_", " ")}</span><p className="mt-1.5 text-xs font-bold text-[#4a0d20]">{money(b.total_amount)}</p></div></div>) : <p className="py-5 text-sm text-[#a09399]">No bookings yet.</p>}</div></Panel>
        <Panel title="Payments awaiting verification" eyebrow="Action required" to="/admin/payments?status=pending_verification" action="Review payments"><div className="divide-y divide-[#f1ebee]">{activity.pending_payments.length ? activity.pending_payments.map(p=><div key={p.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0"><p className="text-xs font-bold text-[#4a0d20]">{p.booking_reference}</p><p className="mt-0.5 truncate text-xs text-[#75656c]">{p.customer} · {p.method}</p><p className="mt-1 text-[10px] text-[#a09399]">{p.transaction_id || "Cash payment"}</p></div><strong className="shrink-0 text-xs text-[#4a0d20]">{money(p.amount)}</strong></div>) : <p className="py-5 text-sm text-[#a09399]">No payments awaiting verification.</p>}</div></Panel>
        <Panel title="Upcoming pickups" eyebrow="Next 7 days" to="/admin/bookings"><div className="divide-y divide-[#f1ebee]">{activity.upcoming_pickups.length ? activity.upcoming_pickups.map(p=><div key={p.reference} className="py-3 first:pt-0 last:pb-0"><p className="text-xs font-bold text-[#4a0d20]">{p.reference} · {p.vehicle}</p><p className="mt-0.5 text-xs text-[#75656c]">{p.customer} · {p.customer_phone}</p><p className="mt-1 text-[10px] text-[#a09399]">{p.start_date} {p.pickup_time || ""} · {p.pickup_location}</p></div>) : <p className="py-5 text-sm text-[#a09399]">No upcoming pickups.</p>}</div></Panel>
        <Panel title="New customer inquiries" eyebrow="Inbox" to="/admin/inquiries"><div className="divide-y divide-[#f1ebee]">{activity.new_inquiries.length ? activity.new_inquiries.map(i=><div key={i.id} className="py-3 first:pt-0 last:pb-0"><p className="text-xs font-bold text-[#4a0d20]">{i.name} · {i.phone}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-[#75656c]">{i.preview}</p></div>) : <p className="py-5 text-sm text-[#a09399]">No new inquiries.</p>}</div></Panel>
      </div>}
      <section className="rounded-2xl bg-gradient-to-r from-[#35101f] via-[#4a0d20] to-[#742541] p-5 text-white shadow-[0_12px_30px_rgba(53,16,31,.14)] sm:p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#e4bdca]">Quick access</p><h2 className="mt-1 text-lg font-bold">Manage your business</h2><p className="mt-1 text-xs text-white/65">Jump directly to the tools you use most.</p></div><div className="flex flex-wrap gap-2"><Link to="/admin/vehicles" className="rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-[#4a0d20] transition hover:bg-[#f8eaf0]">Add vehicle</Link><Link to="/admin/bookings" className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/15">Manage bookings</Link><Link to="/admin/payment-methods" className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/15">Payment settings</Link></div></div></section>
    </>}
  </div>;
}
