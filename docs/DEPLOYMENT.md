# Launch guide: public launch on Vercel, no custom domain

> Nothing has been deployed. Every step below that creates an account, a project or a cost is for **you** to do, or to approve explicitly. The plan here costs **$0**, or **$5 once** if you also publish to the Chrome Web Store.

The target is a public launch at an address like `https://postshelf.vercel.app`:
- the web app on Vercel's free Hobby plan;
- the database and sign-in on Supabase's free plan;
- the extension on the Edge Add-ons store (free) and, optionally, the Chrome Web Store ($5 once).

Throughout this guide, **`<app>`** stands for your Vercel address (for example `postshelf.vercel.app`) and **`<ref>`** for your Supabase project's reference ID.

**Free-plan limits to know**
- **Vercel Hobby:** for non-commercial use only. Before you charge anyone, you'll need Vercel Pro.
- **Supabase Free:** 500 MB database and 50,000 monthly users.
  - A project with no activity for about a week is paused. You restart it from the dashboard, and the nightly backup (step 6) also keeps it in use.
  - There are no downloadable backups, which is why step 6 exists.

---

## 1. Supabase: the production database (you)

1. Create a project at supabase.com, in a region near your users (for example Mumbai). Save the database password in a password manager.
2. From the repository root, link it and apply the migrations:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   npx supabase migration list      # local and remote must match
   ```

## 2. Vercel: the web app (you)

1. Sign in to vercel.com with GitHub and **import** the `postshelf` repository.
   - **Root directory:** `web`. Framework: Next.js (detected).
   - The **project name** decides the address: `postshelf` gives `postshelf.vercel.app` if it's free.
2. Before the first deploy, add these **environment variables** (Production):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the **publishable** key (Supabase → Project Settings → API keys) |
   | `NEXT_PUBLIC_SITE_URL` | `https://<app>` |
   | `NEXT_PUBLIC_EXTENSION_IDS` | leave out for now; see step 5 |

   Never add the secret (service-role) key: the app doesn't use it.
3. Deploy, and note the final address.

Link previews make outbound HTTPS requests from Vercel's servers to the saved sites, GitHub's API and YouTube. Vercel allows this. GitHub allows 60 anonymous API requests an hour per server address; past that, previews use the repository page's own tags, without stars.

## 3. Sign-in settings in Supabase (you)

1. **Authentication → URL Configuration**
   - Site URL: `https://<app>`
   - Redirect URLs: `https://<app>/**`
2. **Authentication → Sign In / Providers → Email:** keep **Confirm email** on, and set the minimum password length to 8.
3. **Authentication → Emails → Templates:** change the links, so confirmation and reset links work even when they're opened on another device:
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
4. **Sending email without your own domain.** Supabase's built-in sender only sends a few emails an hour, so connect SMTP under **Authentication → Emails → SMTP Settings**. Without a domain of your own:
   - **Gmail (recommended for now):** turn on 2-step verification on a Google account you use for the app, create an **app password** (Google Account → Security → App passwords), and enter:
     - host `smtp.gmail.com`
     - port `465`
     - username: the Gmail address
     - password: the app password
     - sender: the same Gmail address

     That allows about 500 emails a day. Enter the app password yourself; never paste it into chat or into the repository.
   - **Brevo** (free, 300 emails a day) works by verifying a single sender address. Emails sent "from" a Gmail address through another service are more likely to land in spam.
   - **Resend** needs a domain you own before it can email anyone except you, so it isn't an option without a domain.
5. **Google sign-in**
   1. In Google Cloud Console, create a project. In **OAuth consent screen**, fill in:
      - app name **Postshelf** and your support email;
      - home page `https://<app>`;
      - privacy policy `https://<app>/privacy`;
      - authorised domain `<app>`. `vercel.app` is a public suffix, so your own subdomain counts as your domain.
   2. Create an **OAuth client ID** (type *Web application*) with the authorised redirect URI `https://<ref>.supabase.co/auth/v1/callback`.
   3. Paste the client ID and secret into **Supabase → Authentication → Sign In / Providers → Google**.
   4. **Publish** the consent screen ("In production"). The app asks only for name, email and profile picture, which Google treats as non-sensitive, so no security review is needed. If Google asks you to verify the domain, add the verification tag it gives you and tell Claude where it goes.
   5. Google's sign-in screen will say "continue to `<ref>.supabase.co`". Showing your own address there needs Supabase's paid custom-domain add-on.

## 4. Smoke test the live site (you and Claude)

- [ ] The landing page loads over HTTPS, and `curl -I https://<app>` shows the security headers.
- [ ] Sign up with email: the confirmation email arrives, and its link signs you in.
- [ ] Google sign-in works.
- [ ] Password reset: email → link → new password works.
- [ ] Save a link; the duplicate warning appears on a second save. Then try collection, tag, search, favorite, archive and delete.
- [ ] A second account can't open the first account's item (its URL gives 404).
- [ ] No Content-Security-Policy errors in the browser console on the landing, login and dashboard pages.
- [ ] Settings: the CSV and JSON exports download; deleting a throwaway account works.

## 5. The extension in the stores

**Build it** for your address (this doesn't change the `extension/` folder, so local development keeps working):

```powershell
node extension/build.mjs --origin https://<app>
```

This makes `extension/dist/postshelf-<version>.zip`, which talks only to `https://<app>`: localhost and the dev `key` are removed.

**Try it before publishing:**
- Build with `--keep-key` and load `extension/dist/postshelf-<version>/` unpacked.
- Its ID is then the dev ID, which the web app accepts while `NEXT_PUBLIC_EXTENSION_IDS` is unset.
- Connect, save, then disconnect.

**Publish** (texts, permission reasons and images are in [STORE_LISTING.md](STORE_LISTING.md)):

| Store | Cost | Where | Who it reaches |
|---|---|---|---|
| Microsoft Edge Add-ons | Free | partner.microsoft.com → Edge | Edge users |
| Chrome Web Store | $5 once (your approval) | chrome.google.com/webstore/devconsole | Chrome users, **and** Edge users (Edge can install from the Chrome store) |

Chrome can't install from the Edge store. If you want Chrome users, the Chrome Web Store is the way. Review takes from a few days to a few weeks, and approval isn't guaranteed.

**After approval**, each store shows the extension's ID. In Vercel, set `NEXT_PUBLIC_EXTENSION_IDS` to those IDs, comma-separated, and redeploy. From then on only the store versions can connect: the dev ID stops working on the live site, as it should.

## 6. Nightly encrypted backups (you: two secrets)

[`.github/workflows/backup.yml`](../.github/workflows/backup.yml) dumps the database every night at 02:00 India time. It encrypts the dump with AES-256 and keeps it as a workflow artifact for 30 days. The repository is public, so the encryption is what keeps the backups private.

1. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `SUPABASE_DB_URL`: Supabase → **Connect** → **Session pooler** connection string, with your database password in it. Use the session pooler: the direct address is IPv6-only, and GitHub's runners can't reach it.
   - `BACKUP_PASSPHRASE`: a long random passphrase. **Store it in your password manager**, because without it the backups can't be opened.
2. Open **Actions → Database backup → Run workflow** once, and check that it succeeds and leaves an artifact.

**Restoring** (download the artifact first):
```bash
gpg -d postshelf-db-<date>.tar.gz.gpg > backup.tar.gz   # asks for the passphrase
tar -xzf backup.tar.gz                                  # backup/roles.sql, schema.sql, data.sql, auth-data.sql
psql "<connection string of the target project>" -f backup/roles.sql -f backup/schema.sql \
     -c "SET session_replication_role = replica" -f backup/auth-data.sql -f backup/data.sql
```
Practise a restore into a spare free project once, so you know it works before you need it.

## 7. Watching it run

- **Errors:** Vercel → your project → **Logs** shows server errors (free). The app's own logs never include links, notes or tokens.
- **Uptime (optional):** a free UptimeRobot check on `https://<app>` emails you if the site goes down.
- **Database:** Supabase → **Reports** shows usage against the free limits.

---

## Launch checklist

- [x] CI green on `main` (typecheck, lint, unit, build, RLS integration, E2E)
- [x] Extension store build (`extension/build.mjs`), store texts and images ready
- [x] Nightly encrypted backup workflow ready
- [ ] Supabase project created; `db push` done; `migration list` matches
- [ ] Vercel project deployed with the environment variables
- [ ] Site URL and redirect URLs set; email templates updated
- [ ] SMTP connected (Gmail app password or Brevo)
- [ ] Google OAuth client created and consent screen published
- [ ] Smoke test passed on the live site
- [ ] Backup secrets added and one backup run succeeded
- [ ] Privacy policy finalised: it needs a contact email for privacy requests (it's marked as a draft until then)
- [ ] Extension submitted to Edge Add-ons (and the Chrome Web Store, if you approve the $5)
- [ ] `NEXT_PUBLIC_EXTENSION_IDS` set to the store IDs after approval
- [ ] The product name is final (D-010). Changing it after store approval means a new review.

## Security checklist

- [x] RLS enabled on every table; owner-only policies; `anon` grants revoked
- [x] Composite foreign keys prevent cross-user references
- [x] No service-role key in the app's runtime or the browser bundle
- [x] All writes validated on the server (zod) and by database constraints
- [x] Sessions verified with `getClaims()` (JWT signature check), never `getSession()` on the server
- [x] Open-redirect protection on every `next=` parameter
- [x] Auth errors don't reveal whether an email is registered
- [x] Per-user rate limits on writes and previews (Postgres-backed); Supabase Auth rate limits on sign-in
- [x] Security headers: HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy
- [x] Content-Security-Policy with per-request nonces and `'strict-dynamic'` (E2E-checked: zero violations)
- [x] Structured logs exclude URLs, notes and tokens
- [x] Extension tokens hashed, revocable and rate-limited; extension ID allowlist and origin binding
- [x] The store build of the extension talks only to the production address
- [x] Backups are encrypted before they leave the runner
- [ ] Supabase "Leaked password protection" is a Pro feature: decide when you upgrade
- [ ] Optional: Supabase MFA
