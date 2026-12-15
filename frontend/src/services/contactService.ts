import type { ContactPayload } from "../types/api.types";
import { api } from "./api";

export async function sendInquiry(payload: ContactPayload): Promise<void> {
  await api.post("/contact/", payload, { auth: false });
}
