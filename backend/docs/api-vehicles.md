# Vehicle API (Phase 4)

All paths under `/api/`. Money is a JSON **number** (`daily_price`); `null` means "price on request" (show "Contact for price").

## Public (no login)
| Method & path | Notes |
|---|---|
| GET `vehicles/` | Paginated `{count,next,previous,results}`. `page_size` up to 100. Archived vehicles never appear; unavailable ones do (`is_available:false`). |
| GET `vehicles/<slug>/` | Adds `description`, `features`. |
| GET `vehicles/<slug>/availability/` | `{vehicle, is_available, booked_ranges:[{start_date,end_date}], requested}`. Optional `?start_date=&end_date=` fills `requested.available`. No customer data. |

**List query params:** `search` (name, brand, model, group, description) · `category` (repeatable) · `fuel_type` · `transmission` · `brand` · `seats_min` / `seats_max` · `price_min` / `price_max` · `is_featured` · `is_available` · `ordering` (`daily_price`, `year`, `seating_capacity`, `name`, `created_at`; prefix `-` for descending) · `start_date` + `end_date` (YYYY-MM-DD, both required, inclusive, not in the past) = only vehicles free for the whole range.

**Vehicle:** `id, slug, name, brand, model, group, year, category, transmission, fuel_type, seating_capacity, doors, daily_price, is_available, is_featured, images[]`, each image `{id, image(absolute URL), alt_text, is_primary, sort_order}`. `images[0]` is always the primary photo.

### Frontend field mapping (old `Car` type -> API)
`fuel`->`fuel_type` · `people`->`seating_capacity` · `pricePerDay`->`daily_price` (null when unset) · `highlight`->`is_featured` · `images: string[]`->`images[].image` · `id` (numeric, from the old file) -> use `slug` for URLs.

## Administrator (Bearer token, role admin; customers get 403)
| Method & path | Notes |
|---|---|
| GET/POST `admin/vehicles/` | List hides archived unless `?is_archived=true`. Same filters + `search` also matches `registration_number`. |
| GET/PATCH/PUT `admin/vehicles/<id>/` | `slug` and `is_archived` are read-only. |
| DELETE `admin/vehicles/<id>/` | **Archives** (204). Booking history is preserved. |
| POST `admin/vehicles/<id>/restore/` | Un-archives. |
| GET/POST `admin/vehicles/<id>/images/` | POST is `multipart/form-data`: `image` (JPG/PNG/WebP, max 5 MB), optional `alt_text`, `is_primary`, `sort_order`. Max 12 images; first upload is primary. |
| PATCH/DELETE `admin/vehicles/<id>/images/<image_id>/` | PATCH `alt_text`, `sort_order`, `is_primary` (true moves the primary flag). File cannot be replaced. Deleting the primary promotes the next image. |
| POST `admin/vehicles/<id>/images/reorder/` | `{"ids":[...]}` must contain every image id of the vehicle exactly once. |

Uploads are re-encoded server-side as JPEG (max 1600 px, metadata stripped); disguised non-images are rejected.
