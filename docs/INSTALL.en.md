# be3li — Installation Guide

be3li is a buy-and-sell marketplace: a mobile app for buyers and sellers, a website, an admin panel, and a
delivery app for couriers. This guide takes you from the downloaded package to a running platform.

## What is in the package

| Path | What it is | Built with |
|---|---|---|
| `apps/api` | The server every interface talks to | NestJS, Prisma, PostgreSQL 16 |
| `apps/web` | The public website (server-rendered, SEO-ready) | Next.js |
| `apps/admin` | The admin panel (also used by delivery-company dispatchers) | Next.js |
| `apps/mobile` | The be3li app: buyer and seller | Expo / React Native |
| `apps/courier` | The delivery app for couriers | Expo / React Native |
| `packages/*` | Shared code: design tokens and logo, types, API client, translations | TypeScript |
| `deploy/` | One-command installation on a server | Docker Compose, Caddy |
| `deploy/demo/` | An optional public demo with sample data and demo accounts | Docker Compose |
| `docs/partner-api.md` | The API delivery companies integrate with | — |

Features: listings with photos and reels, search and filters, cart and orders with a deposit, wallet, live
auctions, real-estate listings on monthly subscriptions, chat, ratings, reports, a seller dashboard, banners,
delivery by your own couriers or by delivery companies, and an interface in Arabic (RTL) and English.

## Part 1 — Install on a server

Everything runs on one server with Docker: the database, the API, the website and the admin panel, behind
Caddy, which obtains HTTPS certificates by itself.

### Requirements

- A VPS running **Ubuntu 22.04 or 24.04** with at least **4 GB RAM** (the build needs it; 8 GB is more comfortable).
- A domain name whose DNS records you can edit.
- Ports 80 and 443 open (and 22 for SSH).

### Steps

**1. DNS.** Add four A records pointing to the server's IP address:

```
@        A   <server IP>
www      A   <server IP>
admin    A   <server IP>
api      A   <server IP>
```

The website is served on `yourdomain.com`, the admin panel on `admin.yourdomain.com` and the API on
`api.yourdomain.com`.

**2. Upload the package.** Copy the zip to the server and unpack it, for example to `/root/be3li`:

```bash
apt-get update && apt-get install -y unzip
```

```bash
unzip be3li-*.zip -d /root && mv /root/be3li-* /root/be3li
```

**3. Run the installer** as root:

```bash
bash /root/be3li/deploy/install.sh
```

The installer's prompts are in Arabic. It asks two questions:

1. **The domain** — type your domain, e.g. `yourdomain.com`.
2. **The first admin's phone number** in international format, e.g. `+962790000000`.

It installs Docker if needed, generates the secret keys into `deploy/.env`, then builds and starts
everything. The first run takes several minutes.

**4. First sign-in.** Open `https://admin.yourdomain.com` and sign in with the admin number. Sign-in is by a
6-digit code sent by SMS; until an SMS provider is connected, read the code from the server log:

```bash
bash /root/be3li/deploy/otp.sh
```

**5. Activate your copy.** The panel first shows **Activate this copy**. Enter the activation code you
received with your purchase and your main domain (e.g. `yourdomain.com`). A code activates once and ties the
platform to that domain: the site, the panel and the API must be on it or under it. Until then the API answers
nothing but sign-in. The server needs outbound HTTPS access for this step and for a daily licence check.
Development on `localhost` needs no code. To move to another domain, ask the seller to release your code.

If you rent the platform, each code pays for one month. The panel reminds you in the last days of the month;
after the month ends you have 3 days of grace with a warning at the top of the panel, then the platform stops
(your data is kept) until you activate the next month's code. To ask for a feature or a change, use
**Customisation request** in the panel: describe what you want and leave a WhatsApp number.

**6. Connect your services.** In the admin panel open **Integrations** (الربط والخدمات) and connect:

- **SMS provider** — any provider with an HTTP send URL. Until this is connected, only the admin numbers can sign in.
- **Firebase** — the service-account file, for push notifications.
- **Wasabi (or any S3-compatible bucket)** — for photos and videos. Without it, files are kept on the server's disk.

Each service has a button to test the connection. Secrets are stored encrypted and are never shown again.

**7. Platform settings.** In **Settings** choose your country (it sets the currency and the regions), then set the deposit percentage, commission, delivery fees,
auction fees and the bank-transfer (CliQ) account that wallet top-ups are paid to. Users pay by topping up
their wallet with a transfer that the admin confirms; no card gateway is bundled.

### Day-to-day commands

| To | Run |
|---|---|
| Back up now (database + uploaded files) | `bash /root/be3li/deploy/backup.sh` |
| See the services | `cd /root/be3li/deploy && docker compose ps` |
| Follow the API log | `cd /root/be3li/deploy && docker compose logs -f api` |
| Rebuild after changing the code | `cd /root/be3li/deploy && docker compose up -d --build` |

For a daily backup at 03:15, run `crontab -e` and add:

```
15 3 * * * bash /root/be3li/deploy/backup.sh
```

Backups are kept in `deploy/backups` (the last 14). Copy them off the server regularly.

`deploy/update.sh` updates an installation that was cloned with git (`git pull`, then rebuild). If you
installed from the zip, replace the files with the new version — keeping `deploy/.env` and `deploy/backups` —
and run the rebuild command above. Database tables are upgraded automatically on start.

### Important

- **`deploy/.env` holds the secret keys. Keep a copy somewhere safe.** If `JWT_SECRET` changes, every session
  ends and the saved integrations must be entered again. If `POSTGRES_PASSWORD` changes after the first start,
  the API can no longer reach the database.
- Restore a database backup into an empty database:

```bash
cd /root/be3li/deploy && gunzip -c backups/db-<date>.sql.gz | docker compose exec -T db psql -U be3li be3li
```

## Part 2 — Build the mobile apps

The two apps are Expo projects. Build them on your own machine or with Expo's build service (EAS), under
your own Apple and Google developer accounts.

1. Set your identity in `apps/mobile/app.json` and `apps/courier/app.json`: `name`, `slug`,
   `ios.bundleIdentifier` and `android.package` (shipped as `com.be3li.app` and `com.be3li.delivery`), and
   replace the icons in each app's `assets/` folder.
2. Point each app at your API when building:

```bash
EXPO_PUBLIC_API_URL=https://api.yourdomain.com
```

3. For push notifications add your Firebase app files to each project. Android works with
   `google-services.json`; iOS push additionally needs the Firebase iOS library added to the project.

## Part 3 — Run it locally (developers)

Requirements: Node 20+, pnpm 10, and PostgreSQL 16 (or Docker).

```bash
pnpm install
```

```bash
docker compose up -d
```

```bash
cp apps/api/.env.example apps/api/.env
```

Put your phone number in `ADMIN_PHONES` in `apps/api/.env` so that you become an admin, then:

```bash
pnpm db:migrate
```

```bash
pnpm db:seed
```

```bash
pnpm dev:api
```

The API runs on `http://localhost:4000`. In other terminals start what you need: `pnpm dev:web` (port 3000),
`pnpm dev:admin` (port 3001), `pnpm dev:mobile`, `pnpm dev:courier`. In development no SMS is sent: the code
is shown on the sign-in screen and in the API log.

Tests and type checking: `pnpm test` (the API tests need a database named `be3li_test`) and `pnpm typecheck`.

## Part 4 — Make it yours

| To change | Where |
|---|---|
| Colors, fonts, spacing | `packages/ui/src/tokens.ts` and `tokens.css` |
| Logo | `packages/ui/src/logo.ts` |
| Every text in the interface, Arabic and English | `packages/shared/src/i18n.ts` |
| Categories and their attributes | `apps/api/prisma/categories.seed.ts`, then the admin panel |
| Country, currency and regions | **Settings** in the admin panel (ready-made countries: `packages/shared/src/countries.ts`) |
| Site address used in links and the sitemap | `NEXT_PUBLIC_SITE_URL` (set from `DOMAIN` by the installer) |

The platform starts configured for Jordan. To run it in another country, open **Settings** in the admin
panel and choose the **Country**: 18 countries of the Arab world come ready with their currency and regions,
and any other country works by typing its ISO code, its currency and its own list of regions. The country also
decides how phone numbers written without a country code are read. All fees are settings on the same page.

## Part 5 — Optional public demo

`deploy/demo/` runs a separate copy with sample data, fixed demo accounts listed on the sign-in screens,
sensitive settings locked, and a nightly reset. Its compose file expects an existing reverse proxy on a Docker
network named `showcase_edge`; see `deploy/demo/README.md` (Arabic) and adapt it to your proxy.
The sample photos and videos are not included: before running the demo, put your own files in
`deploy/demo/seed/demo-images` and `deploy/demo/seed/demo-videos` under the file names that
`deploy/demo/seed/seed-demo.mjs` refers to.

## License

Use of this package is governed by [`LICENSE.md`](../LICENSE.md).
