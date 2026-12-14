# SkateSpotter

Social app for logging skate spots, sharing photos, and finding the fastest way there.

## What it does

- **Add Location** uses GPS (or a map pin) to lock a spot, then reverse-geocodes the street or building name.
- **Add Photos** and a **Description** box live on the same screen. The first photo becomes the default cover until the original logger approves a change.
- **Find Location** searches every logged spot and plots the quickest GPS route (bike, walk, or drive).
- The spot name stays the street address or building name until someone else logs a common name.
- Opening a spot shows everything people have shared: description, photos, trick photos, likes, comments, and share links.
- Trick photos have Instagram-style **Like**, **Comment**, and **Share**. The most liked trick photo of the current week is pinned as **Trick Of The Week**.

## Auth

The app uses **Supabase Auth** when the public URL and anon key are set. Main routes require a logged-in user. Sign-up and login support email + password. Google sign-in is offered when Supabase is configured; enable the provider in the dashboard (below).

If those env vars are unset (this VM and local without keys), the app uses **local accounts** against the same `users` table: email + password, httpOnly session cookie. That is sample/fallback auth, not production identity.

Roles live on `users.role` (`user` default, or `admin`). They are not Cursor team roles.

## Environment variables

Do not commit values. `NEXT_PUBLIC_*` names cannot be bound as Cursor app secrets; set them on the published app’s host env. Bind `SUPABASE_SERVICE_ROLE_KEY` as an app secret.

| Name | Where | Required |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + server | For real Supabase Auth |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + server | For real Supabase Auth (public anon key, not the service role) |
| `NEXT_PUBLIC_SITE_URL` | Server | Optional. Public origin for Google OAuth `redirectTo` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | Optional. Service-role key from Supabase **Project Settings → API**. Bound as a Cursor app secret. Never expose it to the browser. |
| `ADMIN_EMAIL` | Server | Optional extra bootstrap admin emails, comma-separated |
| `DATABASE_URL` | Server | Set by the host when the app declares Postgres. Do not set this yourself. |

### Google provider

1. Supabase dashboard → **Authentication → Providers → Google** → Enable.
2. Create OAuth credentials in Google Cloud (Web application).
3. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Paste the Google Client ID and Secret into the Supabase Google provider form.
5. Set `NEXT_PUBLIC_SITE_URL` to the public app origin so `/api/auth/google` can send users back to `/auth/callback`.

Until the provider is enabled, **Continue with Google** hits Supabase and returns an error.

## Local

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://127.0.0.1:3000. You land on **Log in** / **Join**. Local data lives in PGlite (`.pglite/`). A published app uses its own Postgres database.

## Admin

Only `role === "admin"` can open `/admin`, list users, or change roles. Regular users cannot change their own role or anyone else’s; the API returns 403. The Admin link is hidden from regular accounts.

Initial admin: `kytemacbeath92@gmail.com` is promoted on signup or when that user row is created. Set `ADMIN_EMAIL` for extra bootstrap addresses. If no admin exists yet, the first registered user becomes admin. The last remaining admin cannot be demoted.
