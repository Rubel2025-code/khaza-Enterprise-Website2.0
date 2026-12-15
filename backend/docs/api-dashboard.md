# Dashboard API (Phase 7)

All numbers are computed from the database on every request (nothing cached, nothing hardcoded).
Admin only (Bearer token, role admin): anonymous gets 401, customers get 403. Money values are JSON numbers.

**Revenue** = the sum of payments with status `paid`. Refunded, rejected, pending-verification and unpaid payments never count.

## GET `admin/dashboard/`  (overview cards)
```
vehicles:  total, available, unavailable, archived        (total/available/unavailable exclude archived)
customers: total, active, new_this_month                  (administrators are not counted)
bookings:  total, pending, confirmed, cancelled, completed, rejected,
           upcoming (confirmed, start date today or later), active_now (confirmed, on the road today)
payments:  total, unpaid, pending_verification, paid, rejected, refunded,
           needs_refund (paid, but the booking was cancelled/rejected)
revenue:   total, this_month, refunded_total
inquiries: total, new
generated_at
```

## GET `admin/dashboard/charts/?months=6&top=5`  (`months` 1-24, `top` 1-20; otherwise 400)
- `bookings_by_month`: `[{month:"2026-12", total, confirmed (confirmed+completed), cancelled (cancelled+rejected)}]` by month the booking was created.
- `revenue_by_month`: `[{month, revenue, payments}]` by month the payment was verified.
Both series are ascending, zero-filled, and end with the current month (Asia/Dhaka).
- `top_vehicles`: `[{vehicle_id, slug, name, bookings (confirmed+completed), rental_days, revenue}]`.
- `revenue_by_method`: `[{code, name, revenue, payments}]`, highest first.

## GET `admin/dashboard/activity/`  (tables)
- `recent_bookings` (5, newest first): `reference, status, customer, vehicle, start_date, end_date, total_amount, created_at`.
- `pending_payments` (5, **oldest first**, only `pending_verification`): `id, booking_reference, customer, method, amount, transaction_id, submitted_at`.
- `upcoming_pickups` (up to 10): confirmed bookings starting within the next 7 days: `reference, customer, customer_phone, vehicle, start_date, pickup_time, pickup_location`.
- `new_inquiries` (5, newest first): `id, name, phone, preview (100 chars), created_at`.

## GET `policies/`  (public)
`{"booking": {"cancellation_hours": 24, "max_rental_days": 90}, "timezone": "Asia/Dhaka"}`. Configured on the server; lets the website show the real rules.

Deep links for the dashboard cards: pending verifications -> `admin/payments/?status=pending_verification`; refunds needed -> `admin/payments/?needs_refund=true`; pending bookings -> `admin/bookings/?status=pending`.
