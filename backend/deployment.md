# Backend Deployment Guide (Wait-free Hosting)

To make BlindGuard work without your PC running, you must host the backend on a server that stays on 24/7.

## Option A: Render (Easiest)
1. Push your `backend/` folder to a **GitHub Repository**.
2. Create a new "Web Service" on [Render.com](https://render.com).
3. Connect your GitHub Repo.
4. Set the **Build Command** to: `npm install`
5. Set the **Start Command** to: `node server.js`
6. Add your Environment Variables (from your `.env` file) in the Render dashboard.

## Option B: Railway (Fastest)
1. Install the Railway CLI: `npm i -g @railway/cli`
2. Run `railway login` in your `backend/` folder.
3. Run `railway up`.
4. Railway will give you a public URL (e.g., `blindguard-production.up.railway.app`).

## Once Deployed:
Copy your new URL and paste it into `frontend/src/config.js` in the `PRODUCTION_URL` field.
