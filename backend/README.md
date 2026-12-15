# Khaza Enterprise — Backend (Django + DRF + PostgreSQL)

Phases 2-5: foundation, models, authentication (`docs/api-auth.md`), vehicles (`docs/api-vehicles.md`) bookings (`docs/api-bookings.md`) payments (`docs/api-payments.md`) the admin dashboard (`docs/api-dashboard.md`), and contact and FAQs (`docs/api-contact-faq.md`).

## Local setup (run inside `backend/`)

Prerequisites: Python 3.12 or 3.13, and a PostgreSQL database: either local PostgreSQL 14+ or Neon (see below).

```bash
# 1. Database (once). Local: createdb khaza_dev
#    Neon: nothing to create; copy the DIRECT connection string from the Neon console.

# 2. Virtualenv + dependencies
python -m venv .venv
source .venv/bin/activate     # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 3. Environment
cp .env.example .env          # Windows: copy .env.example .env
#    then edit .env: set DJANGO_SECRET_KEY and the DATABASE_URL user/password

# 4. Migrations. Commit the generated files. After pulling a phase that changes models (Phase 6 adds
#    three payment fields) generate the new migration first:
python manage.py makemigrations
python manage.py migrate

# 5. Run the checks and the tests
python manage.py check
python manage.py test --noinput   # uses config.settings.test (fast password hashing)

# 6. Import the 20 existing vehicles and their photos (safe to re-run)
python manage.py seed_vehicles --images-dir ..\frontend\src\assets

# 7. Create the standard payment methods (cash active; bKash/Nagad/bank inactive until you add your numbers)
python manage.py seed_payment_methods

# 8. Import the 12 existing FAQs (safe to re-run)
python manage.py seed_faqs

# 9. Create the first administrator (command line only; there is no public admin signup)
python manage.py createsuperuser

# 10. Start the server
python manage.py runserver
#    http://127.0.0.1:8000/api/health/   -> {"status": "ok", "database": "ok"}
#    http://127.0.0.1:8000/admin/        -> Django admin
```

Notes
- Media storage: without `MEDIA_BUCKET_NAME` photos are saved under `backend/media/` (development only; Render wipes
  local disk on deploy). Set the MEDIA_* variables from `.env.example` to use S3-compatible storage.
- Neon: `python manage.py test` creates and drops a `test_<name>` database inside your Neon project, so the
  role needs CREATEDB (the default owner role has it). Tests run over the network and are slower than local.
  Prefer a separate Neon *branch* for development/tests so they never touch production data.
- Never paste or commit the connection string; it contains your database password.
- If the test run ends with `database "test_khaza_db" is being accessed by other users`, another program
  (pgAdmin, DBeaver, a VS Code SQL extension, psql) has that test database open. Close it; the next run
  with `--noinput` recreates the test database anyway. The test results above that error are still valid.
- The DB role needs permission to run `CREATE EXTENSION btree_gist` (the superuser `postgres` has it;
  Render's managed Postgres owner does too). It is created automatically before migrations run.
- Commit the generated `*/migrations/0001_initial.py` files.
