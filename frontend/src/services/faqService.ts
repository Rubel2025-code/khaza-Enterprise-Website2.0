import type { Faq } from "../types/api.types";
import { api } from "./api";

/** Active FAQs in the order the administrator arranged them. */
export function listFaqs(signal?: AbortSignal): Promise<Faq[]> {
  return api.get<Faq[]>("/faqs/", undefined, { auth: false, signal });
}
