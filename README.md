# Mang-na (Manga Volume Tracker)

A full-stack manga collection and missing-volume tracker built with **Next.js (App Router)**, **TypeScript**, **Prisma (SQLite)**, **Tailwind CSS**, and the **AniList GraphQL API**.

Mang-na helps manga collectors keep track of the exact volumes they own, automatically spot missing volumes (gaps) in their shelf, handle omnibus/box-set ranges or special decimal volumes, and share their collection publicly with friends.

---

## Features

- **AniList Manga Search**: Search manga titles directly via the AniList GraphQL API with sort options (`POPULARITY_DESC`, `SCORE_DESC`, `SEARCH_MATCH`) and built-in NSFW filtering (`excludeNsfw`).
- **Missing Volume (Gap) Detection**: Automatically calculates which volumes are missing from your collection based on the series' total volume count and your owned volumes.
- **Flexible Volume Support**: Supports standard volumes (`1`, `2`), decimal/special volumes (`10.5`), and omnibus/box-set ranges (`1-3`), with natural numeric sorting and range formatting (e.g., `1–3, 5, 11`).
- **Batch Operations & Guardrails**: Add or remove up to 500 volumes in a single request, with confirmation prompts for unusually high volume numbers to prevent typos.
- **Lightweight Auth & One-Click Demo**: Sign in with a username (and optional password) using HMAC-SHA256 signed `httpOnly` session cookies and `scrypt` password hashing, or jump straight in with the seeded **Demo** account.
- **Public Shareable Shelf**: Share your collection and missing-volume list via `/u/[username]`.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling**: Tailwind CSS v4
- **Database & ORM**: SQLite + Prisma ORM (`@prisma/client`)
- **External API**: AniList GraphQL API (`https://graphql.anilist.co`)
- **Auth & Security**: Node.js `node:crypto` (`scryptSync`, `timingSafeEqual`, HMAC-SHA256 signed session cookies)

---

## Project Structure

```text
├── prisma/
│   ├── schema.prisma          # Database models: User, UserSeries, UserOwnedVolume
│   └── seed.ts                # Demo user & sample manga seeding script
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/          # login, logout, me endpoints
│   │   │   ├── manga/search/  # AniList GraphQL search proxy
│   │   │   ├── series/        # CRUD for user series & batch volume toggling
│   │   │   └── share/[username]/ # Public read-only shelf endpoint
│   │   ├── search/            # Manga search page
│   │   ├── series/[id]/       # Series detail & interactive volume grid page
│   │   ├── u/[username]/      # Public shared collection page
│   │   └── page.tsx           # My Shelf (home dashboard)
│   ├── components/            # AuthProvider, Navbar, CoverImage
│   └── lib/
│       ├── anilist.ts         # AniList GraphQL query & NSFW filtering
│       ├── auth.ts            # Password hashing & HMAC session cookie helpers
│       ├── prisma.ts          # Singleton Prisma client
│       ├── types.ts           # Shared TypeScript DTOs & API contracts
│       └── volumes.ts         # Volume normalization, sorting & gap calculation
```

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env` file in the project root:

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="your-secret-key-here"
```

### 3. Initialize and seed the database

```bash
npx prisma generate
npx prisma db push
npx prisma db seed
```

The seed script creates a `demo` user with sample series (*Chainsaw Man* and *Kanojo de Ippai*).

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production application |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint checks |
| `npx prisma db seed` | Seed the database with demo data |

---

## Core Technical Highlights

- **Natural Volume Sorting & Range Coverage (`src/lib/volumes.ts`)**:
  - `normalizeVolumeNumber` standardizes inputs (e.g., `"01"` → `"1"`, `"1 - 3"` → `"1-3"`).
  - `compareVolumeNumbers` sorts numbers, decimals, and ranges in natural order rather than alphabetical order.
  - `computeMissingVolumes` evaluates exact volumes and omnibus ranges (`1-3`) to accurately list missing volumes.
- **Data Integrity (`prisma/schema.prisma`)**:
  - Composite unique constraints (`@@unique([userId, anilistId])` and `@@unique([userSeriesId, volumeNumber])`) prevent duplicate series or volumes at the database level, with cascading deletes.
- **API Validation & Auth (`src/lib/auth.ts`, `src/app/api/`)**:
  - Every mutating endpoint verifies the signed session cookie (`getSessionUser()`) and scopes queries by `userId`.
  - Passwords use per-user random 16-byte salts with `scryptSync` and constant-time comparison (`timingSafeEqual`).
