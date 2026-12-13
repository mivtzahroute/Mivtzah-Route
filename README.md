# Mivtzah Routes

Multi-stop route planner, contact directory, volunteer check-in portal, and Google Pay subscription billing powered by React, Express, Firebase, and Google Maps.

## Requirements

- **Node.js >= 22.18** (runs `server.ts` natively with `node server.ts`)

## 1. Run Locally from GitHub

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd <YOUR_REPO_FOLDER>
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.

### Production Run Locally

```bash
npm run build
npm run start:prod
```

## 2. Run Directly in GitHub Codespaces (Full-Stack)

1. Push this repository to GitHub.
2. Click **Code -> Codespaces -> Create codespace on main**.
3. Wait for dependencies to install, then run:
   ```bash
   npm run dev
   ```
4. Port `3000` opens automatically in your browser.

## 3. Host Static Frontend on GitHub Pages

1. Push this repository to GitHub (`main` or `master`).
2. In GitHub: **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
3. (Optional) Add repository secrets/variables in **Settings -> Secrets and variables -> Actions**:
   - Secret `VITE_GOOGLE_MAPS_API_KEY` — Google Maps JavaScript & Places API key.
   - Variable `VITE_API_BASE_URL` — URL of your deployed `server.ts` backend (needed for Google Pay checkout & AI Help chat when hosting frontend on GitHub Pages).
4. In **Firebase Console -> Authentication -> Settings -> Authorized domains**, add `<your-username>.github.io` (and any custom domain) so Google Sign-In works.

## 4. Deploy Full-Stack (Frontend + Backend API) from GitHub

Use the included `Dockerfile` or Node build commands on **Render**, **Railway**, **Fly.io**, or **Google Cloud Run**:

- **Build command:** `npm install && npm run build`
- **Start command:** `npm run start:prod`
- **Environment variables:** see `.env.example`

## 5. Auto-Push Changes from Local / Codespaces to GitHub

Once your local folder or Codespace is connected to your GitHub remote (`git remote add origin <YOUR_GITHUB_REPO_URL>`):

- Push current changes once:
  ```bash
  npm run auto-push
  ```
- Automatically commit and push whenever files change:
  ```bash
  npm run auto-push:watch
  ```
Each push to `main` or `master` also automatically triggers `.github/workflows/deploy.yml` for GitHub Pages.

