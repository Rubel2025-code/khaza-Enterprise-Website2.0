import { useState } from "react";
import { sendInquiry } from "../services/contactService";
import { errorMessages } from "../utils/formErrors";

const EMPTY = { name: "", phone: "", email: "", message: "", website: "" };

const FIELD_LABELS: Record<string, string> = { name: "Name", phone: "Phone", email: "Email", message: "Message" };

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
      setErrors(["Please fill in your name, phone number and message."]);
      return;
    }
    if (message.length < 10) {
      setErrors(["Please write a little more (at least 10 characters)."]);
      return;
    }

    setSending(true);
    setErrors([]);
    setSent(false);
    try {
      await sendInquiry({ name, phone, email: email || undefined, message, website: formData.website });
      setFormData(EMPTY);
      setSent(true);
    } catch (err) {
      setErrors(errorMessages(err, FIELD_LABELS));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="w-full lg:w-96 flex-shrink-0">
      <div className="bg-red-800 rounded-xl overflow-hidden">


        {/* Header */}
        <div className="bg-gray-800 text-white text-center font-bold py-4 px-6 text-sm leading-snug">
          DO YOU HAVE ANY QUESTIONS?
          <br />
          CONTACT US!
        </div>



        {/* Fields */}

        <form onSubmit={handleSubmit} noValidate className="relative p-4 flex flex-col gap-3">
          {sent && (
            <div role="status" className="bg-white text-green-700 rounded-lg px-4 py-3 text-sm font-semibold">
              Thank you! We have received your message and will contact you soon.
            </div>
          )}
          {errors.length > 0 && (
            <div role="alert" className="bg-white text-red-700 rounded-lg px-4 py-3 text-sm">
              {errors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
          <input
            type="text"
            name="name"
            placeholder="NAME"
            value={formData.name}
            onChange={handleChange}
            className="w-full bg-white rounded-lg px-4 py-3 text-sm text-gray-600 placeholder-gray-400 outline-none"
          />
          <input
            type="tel"
            name="phone"
            placeholder="PHONE NUMBER"
            value={formData.phone}
            onChange={handleChange}
            className="w-full bg-white rounded-lg px-4 py-3 text-sm text-gray-600 placeholder-gray-400 outline-none"
          />
          <input
            type="email"
            name="email"
            placeholder="EMAIL"
            value={formData.email}
            onChange={handleChange}
            className="w-full bg-white rounded-lg px-4 py-3 text-sm text-gray-600 placeholder-gray-400 outline-none"
          />
          <textarea
            name="message"
            placeholder="MESSAGE"
            value={formData.message}
            onChange={handleChange}
            rows={5}
            className="w-full bg-white rounded-lg px-4 py-3 text-sm text-gray-600 placeholder-gray-400 outline-none resize-none"
          />
          {/* Spam trap: invisible to people (off-screen, skipped by Tab); automated form-fillers tend to fill it in. */}
          <input
            type="text"
            name="website"
            value={formData.website}
            onChange={handleChange}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
          />
          <button
            type="submit"
            disabled={sending}
            className="w-full bg-red-900 hover:bg-red-700 transition-colors text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 mt-1 border border-white disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {sending ? "SENDING…" : "SUBMIT"}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
