# Contact and FAQ API (Phase 8)

All paths under `/api/`.

## Contact form (public)
`POST contact/`  body: `name` (2-150), `phone` (10-15 digits; spaces/dashes accepted, stored normalised), `message` (10-3000), optional `email`.
Success: **201** `{"detail": "Thank you! ..."}`. Nothing about the stored record is returned. Errors: `{"field": ["..."]}` (400).

Spam protection (all invisible to real visitors):
- **Honeypot:** add a hidden field named `website` to the form (CSS-hidden, `tabindex="-1"`, `autocomplete="off"`). If it is filled, the request looks successful but nothing is stored. Never show or label it.
- **Duplicates:** the same phone + message within 10 minutes is accepted but stored once (double-clicks, retries).
- **Rate limit:** 10 submissions per hour per IP (429 afterwards).
Visitors cannot set `status`, `admin_note` or any other server field.
There is no e-mail notification: new inquiries appear in the admin inbox and in the dashboard's `inquiries.new` counter.

## Inquiry inbox (admin only)
| Method & path | Notes |
|---|---|
| GET `admin/inquiries/` | Paginated, newest first. `status` (repeatable: `new`, `in_progress`, `resolved`, `archived`), `created_from`, `created_to`, `search` (name, phone, email, message), `ordering` (`created_at`, `status`). |
| GET `admin/inquiries/<id>/` | One inquiry. |
| PATCH `admin/inquiries/<id>/` | Only `status` and `admin_note` (private, max 2000). The visitor's name, phone, email and message are read-only. |
| DELETE `admin/inquiries/<id>/` | Permanent delete (spam clean-up). Prefer status `archived` for real messages. |

## FAQs
**Public:** `GET faqs/` -> `[{id, question, answer}]`, active FAQs only, in display order, not paginated.
Text is plain text: render it as text (React does this by default); never inject it as HTML.

**Admin:**
| Method & path | Notes |
|---|---|
| GET `admin/faqs/` | All FAQs including hidden ones, in display order. `is_active` filter, `search`. Not paginated. |
| POST `admin/faqs/` | `question` (5-300), `answer` (max 5000), optional `is_active`. Appended to the end. |
| PATCH/PUT `admin/faqs/<id>/` | Edit text or hide/show with `is_active`. `sort_order` is read-only here. |
| DELETE `admin/faqs/<id>/` | Delete. |
| POST `admin/faqs/reorder/` | `{"ids": [3, 1, 2]}`: **every** FAQ id (visible and hidden) exactly once, in the new order; otherwise 400 and nothing changes. Returns the full list. |

Response fields: `id, question, answer, sort_order, is_active, created_at, updated_at`.
