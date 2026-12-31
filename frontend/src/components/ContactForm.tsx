
import { useState } from "react";
import { sendInquiry } from "../services/contactService";
import { errorMessages } from "../utils/formErrors";

const EMPTY = {
  name: "",
  phone: "",
  email: "",
  message: "",
  website: "",
};

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  message: "Message",
};

const inputClass =
  "w-full rounded-xl border border-gray-300/80 bg-white/45 px-4 py-3 text-sm text-[#252525] placeholder:text-gray-400 outline-none transition-all duration-300 hover:border-gray-400 focus:border-[#96101A] focus:bg-white/75 focus:ring-2 focus:ring-[#96101A]/10";

export default function ContactForm() {
  const [formData, setFormData] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setErrors([]);
    setSent(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const name = formData.name.trim();
    const phone = formData.phone.trim();
    const email = formData.email.trim();
    const message = formData.message.trim();

    if (!name || !phone || !message) {
      setErrors([
        "Please fill in your name, phone number and message.",
      ]);
      return;
    }

    if (message.length < 10) {
      setErrors([
        "Please write a little more (at least 10 characters).",
      ]);
      return;
    }

    setSending(true);
    setErrors([]);
    setSent(false);

    try {
      await sendInquiry({
        name,
        phone,
        email: email || undefined,
        message,
        website: formData.website,
      });

      setFormData(EMPTY);
      setSent(true);
    } catch (err) {
      setErrors(errorMessages(err, FIELD_LABELS));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="w-full min-w-0">

      {/* Glass contact form card */}
      <div className="relative overflow-hidden rounded-2xl border border-white/80 bg-white/70 shadow-[0_12px_45px_rgba(0,0,0,0.09)] backdrop-blur-xl">

        {/* Burgundy top accent */}
        <div className="h-[4px] w-full bg-gradient-to-r from-[#96101A] via-[#FF2428] to-[#96101A]" />

        <div className="p-6 sm:p-8 lg:p-9">

          {/* Heading */}
          <div className="mb-7">

            <div className="mb-4 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#96101A]">
                Get in Touch
              </span>

              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#96101A]/20 bg-[#96101A]/5">
                <svg
                  className="h-4 w-4 text-[#96101A]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
                </svg>
              </div>
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-[#252525] sm:text-3xl">
              Let's Start a
              <span className="text-[#96101A]"> Conversation.</span>
            </h2>

            <p className="mt-3 text-sm leading-6 text-gray-500">
              Share your message and our team will get back to you.
              We're always happy to assist you.
            </p>
          </div>

          {/* Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-5"
          >
            {sent && (
              <div
                role="status"
                className="rounded-xl border border-green-300 bg-green-50/90 px-4 py-3 text-sm text-green-700"
              >
                Thank you! We have received your message and will contact you soon.
              </div>
            )}

            {errors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50/90 px-4 py-3 text-sm text-red-700"
              >
                {errors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            )}

            {/* Name and Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div>
                <label
                  htmlFor="contact-name"
                  className="mb-2 block text-xs font-medium text-[#45444A]"
                >
                  Full Name <span className="text-[#96101A]">*</span>
                </label>

                <input
                  id="contact-name"
                  type="text"
                  name="name"
                  placeholder="Your name"
                  value={formData.name}
                  onChange={handleChange}
                  autoComplete="name"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="contact-phone"
                  className="mb-2 block text-xs font-medium text-[#45444A]"
                >
                  Phone Number <span className="text-[#96101A]">*</span>
                </label>

                <input
                  id="contact-phone"
                  type="tel"
                  name="phone"
                  placeholder="Your phone number"
                  value={formData.phone}
                  onChange={handleChange}
                  autoComplete="tel"
                  required
                  className={inputClass}
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label
                htmlFor="contact-email"
                className="mb-2 block text-xs font-medium text-[#45444A]"
              >
                Email Address
                <span className="ml-1 text-gray-400">(Optional)</span>
              </label>

              <input
                id="contact-email"
                type="email"
                name="email"
                placeholder="Your email address"
                value={formData.email}
                onChange={handleChange}
                autoComplete="email"
                className={inputClass}
              />
            </div>

            {/* Message */}
            <div>
              <label
                htmlFor="contact-message"
                className="mb-2 block text-xs font-medium text-[#45444A]"
              >
                Message <span className="text-[#96101A]">*</span>
              </label>

              <textarea
                id="contact-message"
                name="message"
                placeholder="Share your message with us..."
                value={formData.message}
                onChange={handleChange}
                rows={5}
                required
                className={`${inputClass} min-h-[140px] resize-y`}
              />
            </div>

            {/* Spam protection */}
            <input
              type="text"
              name="website"
              value={formData.website}
              onChange={handleChange}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "-9999px",
                width: 1,
                height: 1,
                opacity: 0,
              }}
            />

            {/* Burgundy button */}
            <button
              type="submit"
              disabled={sending}
              className="group mt-1 flex w-full items-center justify-center gap-3 rounded-xl bg-[#96101A] px-6 py-4 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(150,16,26,0.2)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#B51B27] hover:shadow-[0_10px_25px_rgba(150,16,26,0.3)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? "Sending..." : "Send Message"}

              {!sending && (
                <svg
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              )}
            </button>

            <p className="text-center text-[11px] text-gray-400">
              Your information is safe with Khaza Enterprise.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
