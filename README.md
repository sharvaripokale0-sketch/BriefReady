This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Supabase authentication and project storage

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql)
   in the Supabase SQL Editor. This creates the projects table, timestamp trigger,
   index, and owner-only Row Level Security policies. After the query succeeds,
   refresh the BriefReady dashboard; the SQL also requests a PostgREST schema reload.
2. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` to the
   project URL and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the publishable key.
   Alternatively, use `NEXT_PUBLIC_SUPABASE_ANON_KEY` with a legacy anon JWT.
   Never use a service-role or secret key in this app or any `NEXT_PUBLIC_` variable.
3. In Supabase Authentication settings, set the Site URL to the app origin and add
   `<app-origin>/auth/callback` to the allowed redirect URLs. Enable email/password
   sign-in and configure email confirmation as desired.
4. Restart `npm run dev` after changing environment variables.

Registration, sign-in, email confirmation, and logout use Supabase Auth. The
authenticated dashboard stores projects in Supabase; row-level security limits every
project operation to its owner. Existing browser-local projects are copied into the
signed-in account on first load. Their IDs are preserved, so interrupted migration
retries do not create duplicates; the local copy is retained as a backup.

Project History remains searchable, filterable, and editable. The old localStorage
utilities remain for migration and compatibility. Do not include credentials or
secrets in client requests or answers.

If a deployment uses a non-root base path or a custom email confirmation flow,
update the callback URL accordingly.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Execute the database migration

1. Open the Supabase project referenced by `NEXT_PUBLIC_SUPABASE_URL`.
2. In the left sidebar, open **SQL Editor** and choose **New SQL snippet**.
3. Paste the complete contents of [`supabase/schema.sql`](./supabase/schema.sql).
4. Click **Run**. The script creates or upgrades `public.projects` and `public.project_shares`, applies indexes and RLS policies, installs the token-validated sharing functions, and reloads PostgREST.
5. Restart `npm run dev` after confirming that `.env.local` contains valid public Supabase configuration.
6. Sign in to BriefReady and open the dashboard. Existing local projects are upserted by their original IDs; they remain in localStorage until cloud migration succeeds.

### Verify CRUD and account isolation

1. Create a project while signed in as User A, then confirm it appears in Project History.
2. Rename, edit, save, and delete it. Each operation should succeed and update the database immediately.
3. Sign in as User B and confirm User A's project is not returned or selectable.
4. In Supabase **Table Editor**, query `projects` while signed in as each test user. RLS should enforce `auth.uid() = user_id` on every operation.

## Client collaboration and sharing

The same idempotent [`supabase/schema.sql`](./supabase/schema.sql) migration creates
`public.project_shares`, owner-only RLS policies, and two narrow security-definer
functions for token-authorized brief reads and feedback submissions. Re-run the full
schema after pulling changes; it does not delete or rewrite existing projects.

Sharing is available for a saved project after its final brief is saved. The owner
gets one raw 256-bit bearer link at creation time; only its SHA-256 digest is stored
in Supabase. Creating another link rotates the previous one. Revoking marks the share
inactive and invalidates its token. Anyone with an active link can review the brief
and submit feedback, request revisions, or approve it. Do not post a share link where
unintended reviewers can access it.

Anonymous clients cannot select or update `projects` or `project_shares` directly.
They can call only the database functions that validate an active token hash; those
functions return the saved brief without owner identity or private project columns.
Feedback is validated and written through the function, never as a direct client
table update. Authenticated owners manage share records through RLS-protected routes.

### Verify client review links

1. Apply `supabase/schema.sql` in the Supabase SQL Editor and restart the app.
2. Sign in as the project owner. In Project History, open Bakery Website, College
   Website, or Travel Website and confirm a saved final brief exists.
3. Select **Share Project**, then **Copy Link**. Open the link in a private browser
   window or a separate browser where the owner is signed out.
4. Confirm the page shows only the saved project brief. Submit ordinary feedback,
   request revisions with a comment, then test approval using a separate share link
   if you need to preserve the requested-change state.
5. Return to the owner dashboard or Project History. Collaboration status and the
   latest client comment should appear without exposing the token hash or owner data.
6. Rotate the link and verify the old link returns an invalid/expired message. Open
   the new link, then revoke it and verify it becomes invalid as well.
7. Confirm anonymous direct selects against `project_shares` and `projects` are
   denied; the review page should work only through the valid token endpoints.
8. Run `npm test` to verify token validation and feedback-action constraints.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
