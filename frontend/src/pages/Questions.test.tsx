import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../services/apiClient";
import { listFaqs } from "../services/faqService";
import { makeFaq } from "../test/fixtures";
import Questions from "./Questions";

vi.mock("../services/faqService", () => ({ listFaqs: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = () => render(<MemoryRouter><Questions /></MemoryRouter>);

describe("Questions (FAQ page)", () => {
  it("shows the FAQs in the order the API returns them, and opens an answer on click", async () => {
    vi.mocked(listFaqs).mockResolvedValue([
      makeFaq({ id: 2, question: "Second?", answer: "Second answer." }),
      makeFaq({ id: 1, question: "First?", answer: "First answer." }),
    ]);
    renderPage();
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    const items = await screen.findAllByText(/^(First|Second)\?$/);
    expect(items.map((item) => item.textContent)).toEqual(["Second?", "First?"]);
    expect(screen.queryByText("Second answer.")).toBeNull();
    fireEvent.click(screen.getByText("Second?"));
    expect(screen.getByText("Second answer.")).toBeTruthy();
  });

  it("explains a failure and retries", async () => {
    vi.mocked(listFaqs).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0, "network")).mockResolvedValueOnce([makeFaq()]);
    renderPage();
    expect(await screen.findByText("Cannot reach the server.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("How can I book a car?")).toBeTruthy();
  });

  it("says so when no FAQs are published", async () => {
    vi.mocked(listFaqs).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No questions have been published yet.")).toBeTruthy();
  });
});
