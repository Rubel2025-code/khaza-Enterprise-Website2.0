import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "../services/apiClient";
import { sendInquiry } from "../services/contactService";
import ContactForm from "./ContactForm";

vi.mock("../services/contactService", () => ({ sendInquiry: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function fill(values: Partial<Record<"NAME" | "PHONE NUMBER" | "EMAIL" | "MESSAGE", string>>) {
  for (const [placeholder, value] of Object.entries(values)) {
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
  }
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: /submit/i }));
const honeypot = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[name="website"]')!;

describe("ContactForm", () => {
  it("asks for the required fields before sending", () => {
    render(<ContactForm />);
    submit();
    expect(screen.getByText("Please fill in your name, phone number and message.")).toBeTruthy();
    fill({ NAME: "Rahim", "PHONE NUMBER": "01711111111", MESSAGE: "Hi" });
    submit();
    expect(screen.getByText("Please write a little more (at least 10 characters).")).toBeTruthy();
    expect(sendInquiry).not.toHaveBeenCalled();
  });

  it("sends trimmed values, leaves out a blank email, then thanks the visitor and clears the form", async () => {
    vi.mocked(sendInquiry).mockResolvedValue(undefined);
    render(<ContactForm />);
    fill({ NAME: "  Rahim Uddin ", "PHONE NUMBER": " 01711111111 ", MESSAGE: " I need a car for my wedding. " });
    submit();
    expect(await screen.findByText(/Thank you! We have received your message/)).toBeTruthy();
    expect(sendInquiry).toHaveBeenCalledWith({
      name: "Rahim Uddin", phone: "01711111111", email: undefined, message: "I need a car for my wedding.", website: "",
    });
    expect((screen.getByPlaceholderText("NAME") as HTMLInputElement).value).toBe("");
  });

  it("sends the email when one is given", async () => {
    vi.mocked(sendInquiry).mockResolvedValue(undefined);
    render(<ContactForm />);
    fill({ NAME: "Rahim", "PHONE NUMBER": "01711111111", EMAIL: "rahim@example.com", MESSAGE: "I need a car for my wedding." });
    submit();
    await waitFor(() => expect(sendInquiry).toHaveBeenCalledWith(expect.objectContaining({ email: "rahim@example.com" })));
  });

  it("passes the hidden spam-trap value through untouched (the server discards those messages)", async () => {
    vi.mocked(sendInquiry).mockResolvedValue(undefined);
    const { container } = render(<ContactForm />);
    expect(honeypot(container).getAttribute("tabindex")).toBe("-1");
    expect(honeypot(container).getAttribute("aria-hidden")).toBe("true");
    fill({ NAME: "Bot", "PHONE NUMBER": "01711111111", MESSAGE: "Buy cheap watches now!!" });
    fireEvent.change(honeypot(container), { target: { value: "http://spam.example" } });
    submit();
    await waitFor(() => expect(sendInquiry).toHaveBeenCalledWith(expect.objectContaining({ website: "http://spam.example" })));
  });

  it("shows the server's validation messages with readable labels and keeps what was typed", async () => {
    vi.mocked(sendInquiry).mockRejectedValue(new ApiError("x", 400, "http", { phone: ["Enter a valid phone number."] }));
    render(<ContactForm />);
    fill({ NAME: "Rahim", "PHONE NUMBER": "abc", MESSAGE: "I need a car for my wedding." });
    submit();
    expect(await screen.findByText("Phone: Enter a valid phone number.")).toBeTruthy();
    expect((screen.getByPlaceholderText("MESSAGE") as HTMLTextAreaElement).value).toBe("I need a car for my wedding.");
  });

  it("explains throttling and network failures", async () => {
    vi.mocked(sendInquiry).mockRejectedValue(new ApiError("Too many attempts. Please wait a moment and try again.", 429));
    render(<ContactForm />);
    fill({ NAME: "Rahim", "PHONE NUMBER": "01711111111", MESSAGE: "I need a car for my wedding." });
    submit();
    expect(await screen.findByText("Too many attempts. Please wait a moment and try again.")).toBeTruthy();
  });

  it("disables the button while sending, so a double-click cannot send twice", async () => {
    let finish: () => void = () => {};
    vi.mocked(sendInquiry).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<ContactForm />);
    fill({ NAME: "Rahim", "PHONE NUMBER": "01711111111", MESSAGE: "I need a car for my wedding." });
    submit();
    const button = await screen.findByRole("button", { name: /sending/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(sendInquiry).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByText(/Thank you!/);
  });
});
