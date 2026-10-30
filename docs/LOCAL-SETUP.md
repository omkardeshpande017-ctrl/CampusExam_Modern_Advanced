# Local Setup (macOS / VS Code)

## Three terminals
1. Terminal 1: `brew services start mongodb-community`
2. Terminal 2: `cd server && npm install && cp .env.example .env && npm run dev`
3. Terminal 3: `cd client && npm install && npm run dev`

If the terminal is already at the project root, do not repeat the project folder name in `cd` paths. Configure `PORT=5001` in `server/.env` if port 5000 is occupied; the frontend Vite proxy must target the same backend port.

## One-command workflow
From the project root: `npm run install:all`, configure `server/.env`, run `npm run seed` for development data only, then `npm run dev`.

Frontend: `http://localhost:5173`  
Backend health: `http://localhost:5001/api/health`  
Readiness: `http://localhost:5001/api/ready`

## Docker pilot
Set `JWT_SECRET` in a root `.env`, then run `docker compose up --build`. Open `http://localhost:8080`. Never use demo accounts or demo passwords in production.
