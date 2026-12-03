# Environment files guide

The ZIP includes visible `env.example` files as well as conventional `.env.example` copies. Use the visible names on Windows if your unzip tool omits dot-prefixed files.

## Local development

1. Open PowerShell in `cashflow\backend`.
2. Run `npm install`, then `npm run setup`, then `npm run dev`. The `predev` hook also runs setup automatically.
3. Setup creates `backend/.env` if it is missing, fills any missing or blank settings, and generates a new 96-character `APP_SECRET` if the current one is missing, too short, or still a placeholder. Existing non-empty database and origin settings are preserved.
4. Keep MongoDB running at `mongodb://127.0.0.1:27017` or change `MONGODB_URI` in `backend/.env` to your own database.
5. In a second terminal, open `cashflow\frontend`, run `npm install`, then `npm run dev`.
6. Open `http://localhost:5173`.

`frontend/env.example` documents the optional local `API_TARGET`. The default is already `http://127.0.0.1:4000`, so a frontend `.env` is not required for the default local setup.

## Vercel deployment

Use `backend/env.vercel.example` for the Backend Vercel project's environment-variable names, and `frontend/env.vercel.example` for the Frontend Vercel project's names. The `.env.vercel.example` copies contain the same templates. These are templates, not ready-to-deploy secrets. Replace every placeholder with your own values in Vercel.

- Generate two different secrets in the backend terminal by running `npm run secret` twice. Use the first output as `APP_SECRET` and the second as `PROXY_SECRET`.
- Put the exact same `PROXY_SECRET` value in both Vercel projects.
- Set Backend `APP_ORIGIN` to the exact HTTPS Production domain of the frontend, without a trailing slash.
- Set Frontend `BACKEND_URL` to the exact HTTPS Production domain of the backend, without a trailing slash or `/api`.
- Replace the MongoDB URI with your own MongoDB Atlas connection string. URL-encode special characters in the database password.
- Redeploy both Vercel projects after changing environment variables.

Do not upload real `.env` files, database passwords, or secrets to GitHub. The example files contain templates only.
