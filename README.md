# DINKA Milk & Dairy

## Run locally

The optional local web server uses Node.js built-in SQLite support, so use Node.js 22.13 or newer:

```powershell
npm.cmd start
```

It serves the website at `http://localhost:4173`; `GET /api/health` is a local server health check. The website itself uses Firebase Authentication and browser IndexedDB and does not call this API. `HOST`, `PORT`, and `DB_PATH` can be set to configure the local server.

## Deploy to Vercel

This project is a static HTML/CSS/JavaScript website. Vercel serves `index.html` and its assets directly; `server.js` is only for local development and must not be deployed as a Vercel function. There is no build step or API backend required. The Vercel config applies the existing security headers without routing requests to a function.

1. Import the existing GitHub repository in Vercel and select the repository root as the project root.
2. Select **Other** as the framework preset. Leave Build Command and Output Directory unset; do not set `server.js` as an entry point.
3. Deploy. Connect the GitHub production branch in Vercel so each push creates a deployment.
4. In Vercel **Project → Settings → Domains**, add `dinkamilk.com` (and `www.dinkamilk.com` if you want that hostname). At the domain's DNS provider, enter the exact records Vercel displays and wait for Vercel to verify them. The domain can use Vercel hosting without a separate Hostinger hosting plan.
5. In Firebase **Authentication → Settings → Authorized domains**, add `dinkamilk.com` and `www.dinkamilk.com` if used. Keep the existing Firebase project and configuration.

## Firebase Authentication

The existing login UI uses Firebase Authentication 13.4.0 for Google sign-in, email/password login/signup, password reset, and logout. It does not use phone OTP. The public Firebase Web config is in `firebase-config.js`; never put service-account JSON, private keys, or Admin SDK credentials in frontend files. Enable Google and Email/Password under Firebase Authentication → Sign-in method, and authorize the local and production hostnames under Authentication → Settings → Authorized domains.

## Where data is stored

- Firebase stores end-user authentication credentials; DINKA does not store end-user passwords in its database or browser storage.
- Dairy records stay in browser IndexedDB, in a separate database for each signed-in user on that browser. Existing local records are moved to the first user account on that browser at first login. Use the app's backup download to keep a copy.
- Browser data is not synchronized to other devices and can be lost if browser storage is cleared. The browser does not silently write to a user's local files; the user must download a backup.
- Local SQLite files are only used by the optional local server health check; they are not part of Vercel hosting or the website's business-data storage.
