# Khaza Enterprise – ImageKit vehicle photo migration

This overlay is built for the existing Django `VehicleImage.image` field. It does not add/drop database columns or recreate vehicle/image records. The migration command changes only the `image` storage key on existing `VehicleImage` rows after every upload has returned a public URL and passed an HTTP image check.

## Included source files

- `backend/config/settings/base.py` – selects ImageKit storage when both ImageKit environment variables are set.
- `backend/vehicles/storage.py` – ImageKit Django storage backend.
- `backend/vehicles/management/commands/migrate_vehicle_images_to_imagekit.py` – preflight, upload, verify, then one atomic update of existing image paths.
- `backend/requirements.txt` – adds the ImageKit Python SDK.
- `backend/media/vehicles/` – 51 source photos from the latest project archive.

## Safety requirements

1. Make a Neon database backup/branch before migration.
2. Confirm the local `backend/media/vehicles/` source files are present (this package contains 51 files).
3. Run the dry-run first. It does not upload or update the database.
4. Run the real migration only after dry-run passes. It uploads and verifies all pending files before changing any database rows.
5. Do not set ImageKit variables on Render until the migration succeeds, so the live API continues using its current storage configuration during the upload phase.

## ImageKit settings

Use the URL endpoint and private API key from the ImageKit dashboard. Never commit the private key or send it in chat.

- `IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/YOUR_IMAGEKIT_ID`
- `IMAGEKIT_PRIVATE_KEY=YOUR_PRIVATE_API_KEY`

## Local PowerShell procedure

From a PowerShell terminal:

```powershell
cd E:\project\khaza-Enterprise-Website-main\backend
```

Merge the package's `backend` folder into the existing project `backend` folder, preserving the rest of the project. Confirm the 51 image files exist:

```powershell
(Get-ChildItem .\media\vehicles -Recurse -File).Count
```

Install the new dependency:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Set these variables in the current PowerShell session only, using values from your own accounts (do not paste secrets into chat):

```powershell
$env:DJANGO_SETTINGS_MODULE = "config.settings.dev"
$env:DATABASE_URL = "YOUR_NEON_PRODUCTION_DATABASE_URL"
$env:IMAGEKIT_URL_ENDPOINT = "https://ik.imagekit.io/YOUR_IMAGEKIT_ID"
$env:IMAGEKIT_PRIVATE_KEY = "YOUR_IMAGEKIT_PRIVATE_KEY"
```

The `DATABASE_URL` must be the same production Neon database used by Render. Do not use a local development database for the migration.

First run the non-destructive preflight:

```powershell
python manage.py migrate_vehicle_images_to_imagekit --dry-run
```

Only if it reports that every pending source file exists, run:

```powershell
python manage.py migrate_vehicle_images_to_imagekit
```

The command uploads all pending images, checks each public URL, and only then updates the existing `VehicleImage.image` values in one transaction. If any upload/verification fails, it leaves all database image paths unchanged. Re-running is safe; it overwrites the same ImageKit folder/name for assets uploaded during a failed attempt.

## Render after successful migration

In Render → `khaza-enterprise-api` → Environment, add:

- `IMAGEKIT_URL_ENDPOINT` = your ImageKit URL endpoint
- `IMAGEKIT_PRIVATE_KEY` = your ImageKit private API key

Keep the secret only in Render's environment settings. Save changes and deploy/restart the backend service. Do not remove the old media folder or existing local backup until live verification is complete.

## Verification

- Open `https://api.khazaenterprise.com/api/vehicles/` and confirm image URLs use `https://ik.imagekit.io/...`.
- Open several image URLs directly and confirm they return the image, not 404.
- Check vehicle cards and the admin vehicle page on `https://www.khazaenterprise.com`.
- Upload one test photo from the admin interface and verify it appears after refresh.

No `makemigrations` or `migrate` command is needed for this change; it does not change the database schema.
