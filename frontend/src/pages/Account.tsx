import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PageLoader from "../components/PageLoader";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../services/apiClient";
import * as authService from "../services/authService";
import type { Me, UpdateMePayload } from "../types/api.types";
import { errorMessages, firstFieldErrors } from "../utils/formErrors";

interface ProfileForm {
  full_name: string;
  phone: string;
  address: string;
  city: string;
  driving_license_number: string;
}

const EMPTY_FORM: ProfileForm = {
  full_name: "",
  phone: "",
  address: "",
  city: "",
  driving_license_number: "",
};

function toForm(me: Me): ProfileForm {
  return {
    full_name: me.full_name,
    phone: me.phone,
    address: me.profile?.address ?? "",
    city: me.profile?.city ?? "",
    driving_license_number: me.profile?.driving_license_number ?? "",
  };
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  disabled?: boolean;
  autoComplete?: string;
}

function Field({
  id,
  label,
  value,
  onChange,
  error,
  type = "text",
  disabled,
  autoComplete,
}: FieldProps) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="mb-2 block text-[11px] font-bold uppercase tracking-[0.13em] text-[#76666C]"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        disabled={disabled}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-xl border bg-white px-4 py-3.5 text-sm text-[#30232A] outline-none transition placeholder:text-[#B4A9AE]
          focus:border-[#8B1A3A] focus:ring-4 focus:ring-[#8B1A3A]/10
          disabled:cursor-not-allowed disabled:bg-[#F7F5F5] disabled:text-[#8B8185]
          ${error ? "border-red-300" : "border-[#E9E1E4]"}`}
      />
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

function Banner({ kind, lines }: { kind: "error" | "success"; lines: string[] }) {
  if (lines.length === 0) return null;
  const style =
    kind === "error"
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${style}`}
    >
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-6">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#9A5369]">
        {eyebrow}
      </p>
      <h2 className="text-xl font-bold text-[#30232A]">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-[#81767B]">{description}</p>
    </div>
  );
}

function LineIcon({ name, className = "h-5 w-5" }: { name: "user" | "calendar" | "lock" | "logout" | "arrow" | "shield"; className?: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...common}>
      {name === "user" && <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.2 3.1-5 7-5s6.2 1.8 7 5" /></>}
      {name === "calendar" && <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" /></>}
      {name === "lock" && <><rect x="4.5" y="10" width="15" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>}
      {name === "logout" && <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>}
      {name === "arrow" && <><path d="M5 12h14M13 6l6 6-6 6" /></>}
      {name === "shield" && <><path d="M12 3l8 3v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6l8-3z" /><path d="M9 12l2 2 4-4" /></>}
    </svg>
  );
}

const PROFILE_LABELS = {
  full_name: "Full name",
  phone: "Phone",
  "profile.address": "Address",
  "profile.city": "City",
  "profile.driving_license_number": "Driving licence",
};

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#8B1A3A] px-6 py-3.5 text-xs font-bold uppercase tracking-[0.12em] text-white shadow-lg shadow-[#8B1A3A]/15 transition hover:-translate-y-0.5 hover:bg-[#6B1229] hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0";

export default function Account() {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuth();
  const isCustomer = user?.role === "customer";

  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwDone, setPwDone] = useState(false);
  const [pwErrors, setPwErrors] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    authService.me().then(
      (me) => {
        if (cancelled) return;
        setUser(me);
        setForm(toForm(me));
        setLoadError("");
        setLoaded(true);
      },
      (err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof ApiError ? err.message : "Could not load your account.");
        setLoaded(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey, setUser]);

  const setField = (name: keyof ProfileForm) => (value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setSaved(false);
    setErrors([]);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[name === "full_name" || name === "phone" ? name : `profile.${name}`];
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setErrors([]);
    setFieldErrors({});
    try {
      const payload: UpdateMePayload = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
      };
      if (isCustomer) {
        payload.profile = {
          address: form.address,
          city: form.city,
          driving_license_number: form.driving_license_number,
        };
      }
      const me = await authService.updateMe(payload);
      setUser(me);
      setForm(toForm(me));
      setSaved(true);
    } catch (err) {
      setFieldErrors(firstFieldErrors(err));
      setErrors(errorMessages(err, PROFILE_LABELS));
    } finally {
      setSaving(false);
    }
  };

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwDone(false);
    if (!passwords.current || !passwords.next || !passwords.confirm) {
      setPwErrors(["Please fill in all password fields."]);
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPwErrors(["The new passwords do not match."]);
      return;
    }
    if (passwords.next.length < 8) {
      setPwErrors(["The new password must be at least 8 characters."]);
      return;
    }
    setPwSaving(true);
    setPwErrors([]);
    try {
      const updated = await authService.changePassword(passwords.current, passwords.next);
      setUser({ ...updated, profile: user?.profile });
      setPasswords({ current: "", next: "", confirm: "" });
      setPwDone(true);
    } catch (err) {
      setPwErrors(
        errorMessages(err, {
          old_password: "Current password",
          new_password: "New password",
        }),
      );
    } finally {
      setPwSaving(false);
    }
  };

  if (!loaded) return <PageLoader label="Loading your account…" />;

  if (loadError && !user) {
    return (
      <div className="min-h-[65vh] bg-[#FAF8F8] px-4 py-20">
        <div className="mx-auto max-w-lg rounded-3xl border border-[#EEE5E8] bg-white p-10 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F8EDF1] text-[#8B1A3A]">
            <LineIcon name="user" className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-[#30232A]">Unable to load your account</h1>
          <p role="alert" className="mt-2 text-sm text-[#81767B]">{loadError}</p>
          <button
            type="button"
            className="mt-6 rounded-xl bg-[#8B1A3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#6B1229]"
            onClick={() => {
              setLoaded(false);
              setReloadKey((k) => k + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const initials = (user?.full_name || user?.email || "K")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <div className="min-h-screen bg-[#FAF8F8] pb-16 font-['Barlow',sans-serif]">
      <div className="relative overflow-hidden bg-[#4A0D20]">
        <div className="absolute -right-20 -top-32 h-80 w-80 rounded-full border-[35px] border-white/[0.04]" />
        <div className="absolute -bottom-40 right-[22%] h-72 w-72 rounded-full bg-[#8B1A3A]/40 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="mb-8 flex items-center gap-2 text-xs font-semibold text-white/65">
            <Link to="/" className="transition hover:text-white">Home</Link>
            <span>/</span>
            <span className="text-white">My Account</span>
          </div>

          <div className="flex flex-col justify-between gap-7 sm:flex-row sm:items-end">
            <div className="flex items-center gap-4 sm:gap-5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-2xl font-bold text-white shadow-xl sm:h-20 sm:w-20 sm:text-3xl">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[#E8B9C8]">
                  {isCustomer ? "Customer account" : "Account overview"}
                </p>
                <h1 className="truncate text-2xl font-bold text-white sm:text-3xl">
                  {user?.full_name || "Welcome"}
                </h1>
                <p className="mt-1 max-w-full truncate text-sm text-white/65">{user?.email}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {isCustomer && (
                <Link
                  to="/account/bookings"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#4A0D20] transition hover:bg-[#F8EAF0]"
                >
                  <LineIcon name="calendar" className="h-4 w-4" />
                  My bookings
                </Link>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate("/");
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/5 px-5 py-3 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-white/15"
              >
                <LineIcon name="logout" className="h-4 w-4" />
                Log out
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto -mt-1 max-w-6xl px-4 pt-8 sm:px-6">
        <div className="mb-7 grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="rounded-2xl border border-[#EEE5E8] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F8EDF1] text-[#8B1A3A]">
                <LineIcon name="shield" className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-[#30232A]">Your account, your details</h2>
                <p className="mt-1 text-sm leading-6 text-[#81767B]">
                  Keep your contact information up to date so we can coordinate your rental smoothly.
                </p>
              </div>
            </div>
          </div>
          {isCustomer && (
            <Link
              to="/account/bookings"
              className="group flex items-center justify-between rounded-2xl border border-[#E8D6DD] bg-[#F8EDF1] p-5 transition hover:border-[#8B1A3A]/40 hover:bg-[#F5E5EB]"
            >
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9A5369]">Your rentals</p>
                <p className="mt-1 font-bold text-[#4A0D20]">View booking history</p>
                <p className="mt-1 text-xs text-[#817078]">Check status and payment details</p>
              </div>
              <LineIcon name="arrow" className="h-5 w-5 text-[#8B1A3A] transition group-hover:translate-x-1" />
            </Link>
          )}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
          <form
            onSubmit={handleSave}
            noValidate
            className="rounded-2xl border border-[#EEE5E8] bg-white p-5 shadow-sm sm:p-7"
          >
            <SectionHeading
              eyebrow="Personal information"
              title="Profile details"
              description="Update the information associated with your Khaza Enterprise account."
            />
            <div className="space-y-4">
              <Banner kind="error" lines={errors} />
              <Banner kind="success" lines={saved ? ["Your profile has been updated successfully."] : []} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  id="account-full-name"
                  label="Full name"
                  value={form.full_name}
                  onChange={setField("full_name")}
                  error={fieldErrors.full_name}
                  autoComplete="name"
                />
                <Field
                  id="account-phone"
                  label="Phone number"
                  type="tel"
                  value={form.phone}
                  onChange={setField("phone")}
                  error={fieldErrors.phone}
                  autoComplete="tel"
                />
              </div>
              <Field
                id="account-email"
                label="Email address"
                value={user?.email ?? ""}
                onChange={() => {}}
                disabled
                autoComplete="email"
              />
              {isCustomer && (
                <>
                  <Field
                    id="account-address"
                    label="Street address"
                    value={form.address}
                    onChange={setField("address")}
                    error={fieldErrors["profile.address"]}
                    autoComplete="street-address"
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      id="account-city"
                      label="City"
                      value={form.city}
                      onChange={setField("city")}
                      error={fieldErrors["profile.city"]}
                      autoComplete="address-level2"
                    />
                    <Field
                      id="account-license"
                      label="Driving licence number"
                      value={form.driving_license_number}
                      onChange={setField("driving_license_number")}
                      error={fieldErrors["profile.driving_license_number"]}
                    />
                  </div>
                </>
              )}
              <div className="flex flex-col-reverse gap-3 border-t border-[#F0EAEC] pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#958A8F]">Your email address cannot be changed here.</p>
                <button type="submit" disabled={saving} className={PRIMARY_BUTTON}>
                  {saving ? "Saving changes…" : "Save changes"}
                  {!saving && <LineIcon name="arrow" className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </form>

          <form
            onSubmit={handlePassword}
            noValidate
            className="rounded-2xl border border-[#EEE5E8] bg-white p-5 shadow-sm sm:p-7"
          >
            <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#F8EDF1] text-[#8B1A3A]">
              <LineIcon name="lock" className="h-5 w-5" />
            </div>
            <SectionHeading
              eyebrow="Security"
              title="Change password"
              description="Choose a strong password to help keep your account secure."
            />
            <div className="space-y-4">
              <Banner kind="error" lines={pwErrors} />
              <Banner kind="success" lines={pwDone ? ["Your password has been changed."] : []} />
              <Field
                id="account-current-password"
                label="Current password"
                type="password"
                value={passwords.current}
                onChange={(v) => setPasswords((p) => ({ ...p, current: v }))}
                autoComplete="current-password"
              />
              <Field
                id="account-new-password"
                label="New password"
                type="password"
                value={passwords.next}
                onChange={(v) => setPasswords((p) => ({ ...p, next: v }))}
                autoComplete="new-password"
              />
              <Field
                id="account-confirm-password"
                label="Confirm new password"
                type="password"
                value={passwords.confirm}
                onChange={(v) => setPasswords((p) => ({ ...p, confirm: v }))}
                autoComplete="new-password"
              />
              <div className="rounded-xl bg-[#FAF7F8] p-3.5 text-xs leading-5 text-[#81767B]">
                Use at least 8 characters. Updating your password signs you out on other devices.
              </div>
              <button type="submit" disabled={pwSaving} className={`${PRIMARY_BUTTON} w-full`}>
                {pwSaving ? "Updating password…" : "Update password"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
