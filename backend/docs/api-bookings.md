# Booking API (Phase 5)

All paths under `/api/`. Booking URLs use the booking **reference** (e.g. `KE-7H2QXM4P`), never a numeric id.
Dates are inclusive (`2027-03-05` to `2027-03-07` = 3 rental days). Money fields are JSON numbers; `null` = price on request.

## Customer (Bearer token, role customer; admins get 403)
| Method & path | Notes |
|---|---|
| POST `bookings/` | Body: `vehicle` (**slug**), `start_date`, `end_date`, `pickup_location`; optional `dropoff_location` (defaults to pick-up), `pickup_time`, `dropoff_time` (`HH:MM`), `notes`, `client_token` (UUID). 201 with the booking. |
| GET `bookings/` | Own bookings only. Filters: `status` (repeatable), `ordering` (`created_at`, `start_date`). Paginated. |
| GET `bookings/<reference>/` | Own booking, else 404. |
| POST `bookings/<reference>/cancel/` | Optional `{"reason": "..."}`. Allowed for pending/confirmed bookings until 24 h before pick-up (start date + pick-up time, midnight if none). |

**Booking:** `reference, status, vehicle{id,slug,name,category,primary_image}, start_date, end_date, rental_days, daily_rate, total_amount, pickup_location, dropoff_location, pickup_time, dropoff_time, notes, payment_status, can_cancel, cancellation_deadline, cancelled_at, cancellation_reason, created_at`.
`payment_status` is the newest payment's status (`unpaid`, `pending_verification`, `paid`, `rejected`, `refunded`), or `unpaid` when none exists yet.
Price (`daily_rate`, `total_amount`) is snapshotted when the booking is created; later price changes do not affect it.

**Create rules (all enforced on the server):** start not in the past; end not before start; max 90 days; vehicle must exist, not be archived and be available; no overlap with a **confirmed** booking (409); no overlapping pending/confirmed booking of your own on the same vehicle (409).
**Double-submit protection:** send a fresh `client_token` (UUID) per booking attempt and reuse it on retries. A repeat returns the original booking with **200** instead of 201.
Errors: field errors `{"start_date": ["..."]}`; rule violations `{"detail": "..."}` (400); conflicts `{"detail": "..."}` (409). Creation is limited to 20 per hour.

## Administrator (Bearer token, role admin)
| Method & path | Notes |
|---|---|
| GET `admin/bookings/` | Filters: `status` (repeatable), `vehicle` (id), `customer` (id), `start_from`, `start_to`, `created_from`, `created_to`; `search` (reference, customer email/name/phone, vehicle name); `ordering` (`created_at`, `start_date`, `total_amount`, `status`). Paginated. |
| GET `admin/bookings/<reference>/` | Adds `customer{id,full_name,email,phone}`, `payments[]`, `admin_note`, `reviewed_by`, `updated_at`; vehicle includes `registration_number`. |
| PATCH `admin/bookings/<reference>/` | Only `admin_note` is writable. |
| POST `admin/bookings/<reference>/status/` | `{"status": "confirmed" \| "rejected" \| "cancelled" \| "completed", "note": "..."}`. `note` is **required** for rejected/cancelled. |

**Workflow:** `pending` -> confirmed / rejected / cancelled; `confirmed` -> completed / cancelled; rejected, cancelled and completed are final.
Confirming re-checks everything under a lock: start date not passed, vehicle available, no other confirmed booking overlapping (409 names the conflicting reference). Completing requires the start date to have arrived. Admins may cancel at any time. A database constraint is the final guard against overlapping confirmed bookings.

Configurable (env): `BOOKING_CANCELLATION_HOURS` (default 24), `BOOKING_MAX_RENTAL_DAYS` (default 90).
