# Auth API (Phase 3)

Base path `/api/`. JSON in, JSON out. Errors: field errors as `{"field": ["message"]}`, others as `{"detail": "..."}`.

## Token model
- `access` (15 min): returned in the response body. The frontend keeps it **in memory** and sends `Authorization: Bearer <access>`.
- Refresh token (7 days): `httpOnly` cookie `khaza_refresh`, path `/api/auth/`. JavaScript cannot read it. Rotated on each refresh; the old one is blacklisted.
- Frontend fetches must use `credentials: "include"`. `refresh` and `logout` also need header `X-Requested-With: XMLHttpRequest`.
- On page load the app calls `refresh`: 200 means logged in, 401 means logged out.

## Endpoints
| Method & path | Auth | Body | Success |
|---|---|---|---|
| POST `auth/register/` | public | `email, full_name, phone, password, password_confirm, accepted_terms` | 201 `{access, user}` + cookie |
| POST `auth/login/` | public | `email, password` | 200 `{access, user}` + cookie; 401 `Invalid email or password.` |
| POST `auth/refresh/` | cookie + header | none | 200 `{access}` + rotated cookie; 401 clears cookie |
| POST `auth/logout/` | cookie + header | none | 204, cookie cleared |
| GET/PATCH `auth/me/` | Bearer | PATCH: `full_name, phone, profile{address, city, driving_license_number}` | 200 user (email and role read-only) |
| POST `auth/change-password/` | Bearer | `old_password, new_password` | 200 `{access, user}`; all other sessions signed out |
| GET `admin/customers/` | Bearer, admin | query: `search, is_active, ordering, page` | 200 paginated `{count, next, previous, results}` |
| GET/PATCH `admin/customers/<id>/` | Bearer, admin | PATCH: `full_name, phone, is_active, profile{...}` | 200 customer (customers only; admin accounts return 404) |

`user` = `{id, email, full_name, phone, role, created_at}`; `role` is `admin` or `customer`.
`GET auth/me/` returns `profile: null` for administrators (only customers have a profile).
Phone numbers may contain spaces/dashes; they are stored normalised (`+8801712345678`).
Throttles: 10/min per IP on login/refresh/logout, 10/hour on register.
