# Takar Budaya

Tata Kalkulasi Partisipasi Budaya — instrumen penghitungan penonton (Metode Jacobs, P = A × D) dan pelaku seni / pendukung.

Built with Vue 3 + Vite.

```bash
nvm use        # Node 20.19+ (see .nvmrc)
npm install
npm run dev    # local dev server
npm run build  # production build -> dist/
```

## Supabase (riwayat / Simpan)

1. Create a Supabase project, open **SQL Editor**, and run every file in `supabase/migrations/`
   in filename order (each file runs once; later files change the table created by earlier ones).
2. Copy `.env.example` to `.env.local` and fill in the project URL and **publishable** (anon) key
   (Dashboard → Project Settings → API Keys). Never use the secret / service_role key.
3. Create the login accounts (there is no sign-up page): Dashboard → **Authentication → Users → Add user →
   Create new user**, enter email + password and tick **Auto Confirm User**. Share the credentials with each user.
4. Dashboard → **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up", and keep
   "Allow anonymous sign-ins" off. Otherwise anyone could create their own account through the API using the public key.
5. For deployment, add the same two values as repository secrets
   (Settings → Secrets and variables → Actions): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.

Login is required (`/login`, email + password via Supabase Auth). Every other page redirects to `/login` until
the user signs in, and the database itself only grants access to the `authenticated` role
(`20261114000000_require_login.sql`), so the public key alone cannot read or change data. To remove someone's
access, delete or ban the user under Authentication → Users.
Per-account settings live in `public.profil_pengguna` (one row per user, created automatically by a trigger on
`auth.users`; never add columns to `auth.users` itself). To make an account receive push notifications for new
reports, tick `terima_notifikasi` for its row in Table Editor; users can read their own row but cannot change it. Any signed-in user can read, add, edit and delete records. Edit changes data columns only
(`updated_at` is set by a trigger) and opens the calculator at `/?edit=<id>`. Delete is a **soft delete** through the
`hapus_laporan(p_id)` function (or `hapus_laporan_banyak(p_ids)` for bulk delete of selected rows, max 1000): the row gets `deleted_at` and disappears from the app, but stays in the table.
Restore one in the SQL Editor with `update public.laporan_takar set deleted_at = null where id = <id>;`
Required fields, the Bidang/UPTD values and length limits are enforced by the database.
The Bidang/UPTD list lives in both `src/data/options.js` and the SQL `CHECK` constraint; change both together.

Deployment: pushing to `main` runs `.github/workflows/deploy.yml`, which builds and publishes `dist/` to GitHub Pages
(repo Settings → Pages → Source must be **GitHub Actions**). The build also writes `dist/404.html`
(a copy of `index.html`) so direct links like `/panduan` load the app on GitHub Pages.

## PWA (installable app)

The app is a Progressive Web App (`vite-plugin-pwa`, `injectManifest` strategy): users can install it from the browser
(Android/desktop Chrome & Edge: install icon or menu → *Install app*; iPhone/iPad: Safari → Share → *Add to Home Screen*).

- `src/sw.js` — the service worker, written by hand so push-notification handlers can be added to it. It precaches the
  app shell (HTML/JS/CSS/icons), serves every page URL from the cached `index.html`, and caches Google Fonts and the
  lazy ExcelJS chunk on first use. Supabase requests are never cached (data always comes from the server).
- Updates: after a deploy, open apps show *"Versi baru Takar Budaya tersedia"* (`src/components/PwaUpdatePrompt.vue`,
  also checks hourly). The new version only takes over when the user taps *Muat ulang*, so unsaved calculator input
  is not lost to an automatic reload.
- Manifest (name, colors, icons) is in `vite.config.js`. Icons in `public/` are generated from `public/favicon.svg`;
  after changing the SVG run `npm run generate-pwa-assets` and commit the PNGs (also regenerates
  `badge-96x96.png`, the monochrome status-bar icon for notifications, via `scripts/generate-badge.mjs`).
- The service worker only runs in the production build: test with `npm run build && npm run preview`
  (DevTools → Application → Manifest / Service workers). It needs HTTPS (or localhost) and must be served from the site root.

## Push notifications (laporan baru)

Accounts flagged with `profil_pengguna.terima_notifikasi` get a push notification on every device where they pressed
the bell button (🔔, top right; only visible to flagged accounts) each time **another** user saves a new report.
Tapping it opens Riwayat filtered to that report. Edits and deletes do not notify.

Flow: `INSERT laporan_takar` → trigger `notifikasi_laporan_baru` (pg_net, async; never blocks or fails the save) →
Edge Function `supabase/functions/kirim-notifikasi` → Web Push to every subscription in `push_langganan` of flagged
accounts → `src/sw.js` shows the notification. Subscriptions are saved through `simpan_langganan_push()` /
`hapus_langganan_push()` only; expired ones (push service answers 404/410) are deleted automatically.

One-time setup:

1. Run `supabase/migrations/20261115000000_profil_pengguna.sql` and `20261115010000_push_notifikasi.sql` (SQL Editor).
2. Generate a VAPID key pair (any machine with Node): `npx web-push generate-vapid-keys`, and a webhook secret:
   `openssl rand -hex 32`.
3. App: put the **public** key in `.env.local` (and in the production build environment) as `VITE_VAPID_PUBLIC_KEY`,
   then rebuild. Without it the bell button stays hidden.
4. Edge Function secrets (Dashboard → Edge Functions → Secrets, or `supabase secrets set ...`):
   `WEBHOOK_SECRET` (from step 2), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` an admin address).
   The private key goes only here, never in the app or the repo.
5. Deploy the function with JWT verification **off** (it is called by the database with `x-webhook-secret`, not by users):
   `supabase link --project-ref <ref>` then `supabase functions deploy kirim-notifikasi --no-verify-jwt`
   (or create it in Dashboard → Edge Functions, paste `index.ts`, and turn off "Verify JWT").
6. Tell the database where the function is (SQL Editor, once):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/kirim-notifikasi', 'kirim_notifikasi_url');
   select vault.create_secret('<WEBHOOK_SECRET from step 2>', 'kirim_notifikasi_secret');
   ```
7. Flag the accounts (Table Editor → `profil_pengguna` → `terima_notifikasi`). Each person then opens the app on their
   phone / computer and presses 🔔. **iPhone/iPad:** first Safari → Share → *Add to Home Screen*, open the app from that
   icon, then press 🔔 (iOS 16.4+; Apple only allows push for installed web apps).

Troubleshooting: `select * from public.push_langganan;` (registered devices),
`select status_code, content, error_msg from net._http_response order by created desc limit 10;` (database → function
calls), and Dashboard → Edge Functions → kirim-notifikasi → Logs (push results: `terkirim` / `gagal` / `dihapus`).

## Structure

- `src/router/index.js` — routes (add new pages here) + page titles
- `src/views/` — one component per page: `KalkulatorView.vue` (`/`), `HistoryView.vue` (`/history`), `LoginView.vue` (`/login`)
- `src/services/supabase.js` — the shared Supabase client (lazy-loaded SDK, persisted login session)
- `src/services/laporan.js` — data access (save, paginated + filtered history)
- `src/composables/useAuth.js` — login state, sign in / sign out; the guard in `src/router/index.js` uses it
- `src/composables/usePushNotifikasi.js` — push subscription per device (bell button `NotifikasiToggle.vue`)
- `supabase/functions/kirim-notifikasi/` — Edge Function that sends the push notifications
- `src/composables/useTakarStore.js` — shared state + all calculations (computed)
- `src/components/` — one component per card, plus `PrintSheet.vue` (A4 report, visible only when printing) and
  `PwaUpdatePrompt.vue` (new-version notice), `NotifikasiToggle.vue` (🔔 push notifications)
- `src/utils/report.js` — report data shared by the WhatsApp text and the PDF sheet, built from the calculator
  (`store.report`) or from a saved row (`reportFromRow`), so both pages produce identical output
- `src/utils/whatsapp.js` — WhatsApp summary text
- `src/utils/excelExport.js` — Excel export (ExcelJS, lazy-loaded): one sheet per Bidang / UPTD in the layout of
  "FORM PERMOHONAN DATA UNTUK PEMENUHAN TARGET DAERAH" (internal → columns C–D, luar dinas → E–F, JUMLAH row)
  plus a `Rekapitulasi` sheet whose formulas sum each sheet's JUMLAH row. Riwayat exports the selected rows,
  or every row matching the current filters when nothing is selected.
- `src/data/options.js` — quick-area buttons and density options
- `src/assets/style.css` — styles (unchanged from the original)
