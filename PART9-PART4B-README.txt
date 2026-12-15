KHAZA ENTERPRISE — PHASE 9 PART 4B
Admin management frontend overlay

CONTENTS
- Vehicle management
- Customer management
- Contact inquiry management
- FAQ management
- Payment method settings
- Admin routes and dashboard shortcuts

INSTALL
1. Back up your project folder or commit your current work.
2. Extract this ZIP directly into:
   E:\project\khaza-Enterprise-Website-main
3. Allow the two existing files (App.tsx and AdminHome.tsx) to be overwritten.
4. No backend model or migration changes are included in this overlay.

RUN LOCALLY
Terminal 1:
  cd E:\project\khaza-Enterprise-Website-main\backend
  .\.venv\Scripts\Activate.ps1
  python manage.py runserver

Terminal 2:
  cd E:\project\khaza-Enterprise-Website-main\frontend
  npm run build
  npm run dev

Open http://localhost:5173 and sign in with an admin account.
Admin routes:
  /admin/vehicles
  /admin/customers
  /admin/inquiries
  /admin/faqs
  /admin/payment-methods

IMPORTANT
- This overlay was prepared against the uploaded project archive.
- Run npm run build locally before using it in production. The package has not been
  verified by a successful TypeScript production build in this environment.
- Vehicle image upload uses the backend image endpoint. If your backend serializer
  expects a different multipart field name, the upload may need a small adjustment.
- Manual payment methods should contain only public receiving details/instructions.
  Never enter PINs, passwords, OTPs, or private banking credentials.
