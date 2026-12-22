# PIN Vault

A private, searchable checklist of every 4-digit PIN (`0000`–`9999`). Mark which
PINs you've tried, add notes, filter and search, and import/export the data as
Excel. Built with **Next.js (App Router)**, **Prisma + PostgreSQL**, and a simple
single-user login — ready to deploy on **Vercel**.

## Features

- 🔐 **Auth** — single-user login (username + password from environment variables).
- 🗄️ **Database** — your checked PINs and notes persist in PostgreSQL, so state
  follows you across devices (not just one browser).
- 🔎 **Search** — instant search by PIN digits.
- 🧮 **Filters** — status (all / checked / unchecked) and type (common/weak,
  keypad-easy, repeated, sequential).
- ✅ **Check / uncheck** any PIN and add a note.
- ➕ **Add a tried PIN** quickly from the toolbar.
- 📥 **Import Excel** — load your existing `PIN_Checklist.xlsx` (same layout as the
  original: `#`, `PIN`, `Checked`, `Notes`).
- 📤 **Export Excel** — download the current state in the same format.

## Local development

```bash
npm install
cp .env.example .env          # then edit the values
npm run db:push               # create the table in your database
npm run seed                  # (optional) load the 7 originally-checked PINs
npm run dev                   # http://localhost:3000
```

### Environment variables

| Variable        | What it is                                                        |
| --------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`  | PostgreSQL connection string (Vercel Postgres / Neon / Supabase). |
| `AUTH_USERNAME` | The username you log in with.                                     |
| `AUTH_PASSWORD` | The password you log in with.                                     |
| `AUTH_SECRET`   | Random 32-byte hex string used to sign your session cookie.       |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Deploy to Vercel

1. **Create a database.** In the Vercel dashboard → **Storage → Create → Postgres**
   (or use [Neon](https://neon.tech) / [Supabase](https://supabase.com)). Copy the
   connection string.
2. **Import this repo** into Vercel (New Project → pick the GitHub repo).
3. **Add the environment variables** above in **Project → Settings → Environment
   Variables** (`DATABASE_URL`, `AUTH_USERNAME`, `AUTH_PASSWORD`, `AUTH_SECRET`).
   If you used Vercel Postgres, `DATABASE_URL` is added for you.
4. **Deploy.** The build runs `prisma generate` automatically.
5. **Create the table.** Once deployed, run against your production database:
   ```bash
   # locally, with the production DATABASE_URL in your shell:
   npx prisma db push
   npm run seed   # optional: load the original 7 checked PINs
   ```
   (Or use the **Import Excel** button in the app to load your `PIN_Checklist.xlsx`.)

Then open your Vercel URL, sign in, and you're set.

## Notes on the data model

Only PINs you have interacted with (checked and/or annotated) are stored as rows.
The full `0000`–`9999` space is generated in the app and merged with those rows, so
the database stays tiny while every PIN is still searchable.

## Security note

This is a personal single-user tool. The login gates access with one username and
password stored in environment variables and a signed session cookie. It is **not**
a multi-user auth system — keep your credentials and `AUTH_SECRET` private, and only
deploy it for your own use.
