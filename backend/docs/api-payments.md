# Payment API (Phase 6)

All paths under `/api/`. Money fields are JSON numbers. **Nothing is ever verified automatically**: only an administrator can mark a payment Paid.
No gateway is involved and no passwords, PINs or banking credentials are stored; methods hold only the business's *public* receiving details.

**Payment statuses:** `unpaid` (cash chosen, not yet received) -> `paid`; `pending_verification` (transaction ID submitted) -> `paid` or `rejected`; `paid` -> `refunded`. `rejected` and `refunded` are final (the customer may submit a new payment after a rejection).

## Public
| Method & path | Notes |
|---|---|
| GET `payment-methods/` | Active methods only: `code, display_name, kind (cash\|manual), instructions, account_name, account_number, sort_order`. Show `instructions` and `account_number` to the customer before they pay. |

## Customer (Bearer token, role customer; own bookings only, else 404)
| Method & path | Notes |
|---|---|
| GET `bookings/<reference>/payments/` | Payment history (newest first) incl. `rejection_reason`. No internal notes or admin identities. |
| POST `bookings/<reference>/payments/` | **Cash:** `{"method":"cash"}` -> 201 `unpaid`. **Manual:** `{"method":"bkash","transaction_id":"8N7A6D5EE7","sender_number":"+8801712345678"}` -> 201 `pending_verification`. |

- `transaction_id` is required for manual methods (4-40 letters/digits, `- _ /` allowed; normalised to upper case). `sender_number` is optional (digits, spaces/dashes ignored).
- Amount = the booking total. If the booking is "price on request" (`total_amount` null), manual payments must send `amount`; cash records 0 until an administrator sets the amount at receipt.
- Allowed only while the booking is `pending` or `confirmed`.
- Choosing cash again returns the same payment (200). Cash -> manual switches the same unpaid payment. A payment already `pending_verification` or `paid` cannot be changed (400).
- The same transaction ID cannot be submitted twice for the same method (409), unless the earlier one was rejected.
- Limited to 30 submissions per hour.
- Payment object: `id, method{code,display_name,kind}, amount, status, transaction_id, sender_number, submitted_at, rejection_reason, verified_at, refunded_at, created_at`. `GET bookings/<reference>/` also carries `payment_status` (newest payment's status, or `unpaid`).

## Administrator (Bearer token, role admin)
**Payment methods** — `admin/payment-methods/` (list incl. inactive, POST create), `admin/payment-methods/<id>/` (GET/PATCH/PUT/DELETE).
A *manual* method cannot be active without `instructions` and `account_number`. `code` cannot change. DELETE is refused (400) once a method has payments: deactivate instead.

**Payments**
| Method & path | Notes |
|---|---|
| GET `admin/payments/` | Filters: `status` (repeatable), `method` (code), `booking` (reference), `created_from`, `created_to`, `needs_refund=true` (paid, but the booking is cancelled/rejected). `search`: transaction ID, sender number, booking reference, customer email/name/phone. `ordering`: `created_at`, `amount`, `status`, `submitted_at`. Paginated. |
| GET `admin/payments/<id>/` | Adds `booking{reference,status,dates,total_amount,vehicle_name,customer{...}}`, `admin_note` (audit log), `verified_by`, `refunded_by`, `needs_refund`. |
| POST `admin/payments/<id>/verify/` | `{"note":"...", "amount": 9000}` (both optional). From `unpaid` (confirm cash receipt) or `pending_verification`. The amount must end up > 0. Blocked if the booking is cancelled/rejected. |
| POST `admin/payments/<id>/reject/` | `{"reason":"..."}` required; shown to the customer. Only from `pending_verification`. |
| POST `admin/payments/<id>/refund/` | `{"reason":"..."}` required (e.g. how it was returned). Only from `paid`. Records the refund; the money itself is returned outside the system. |
| POST `admin/payments/` | Record a payment taken outside the site: `{"booking":"KE-...","method":"cash","amount":9000,"status":"paid"\|"unpaid","transaction_id":"","sender_number":"","note":""}`. One active payment per booking (409). |

Every administrator action appends a timestamped line to `admin_note` (who, what, why). Cancelling a booking never changes its payments automatically: use `needs_refund=true` to find paid ones and refund them.
