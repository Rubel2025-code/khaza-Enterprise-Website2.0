KHAZA ENTERPRISE — ACCOUNT / PROFILE REDESIGN

Installation:
1. Back up your current frontend folder.
2. Extract this ZIP into:
   E:\project\khaza-Enterprise-Website-main\
3. Allow folders to merge and replace the existing Account.tsx.
4. Run from the frontend folder:
   npm run build
5. If the build passes:
   npm run dev

Changed file:
frontend/src/pages/Account.tsx

This is a frontend-only visual redesign. It preserves the existing account API calls,
profile update payload, customer-only address/licence fields, password validation,
error handling, success messages, and logout behavior. No backend changes or
new npm dependencies are required.
