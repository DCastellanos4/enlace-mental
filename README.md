# 🧠 Enlace Mental

![Node](https://img.shields.io/badge/Node.js-20-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-4.8-010101?logo=socketdotio&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)

A real-time multiplayer word-convergence game. Players enter a shared room and have 30 seconds to type a secret word—no hints, no chat. Words are revealed simultaneously: if everyone matches, you win; if not, you see what others wrote and try to converge in the next round.

- **Documentation (GitHub Pages):** [dcastellanos4.github.io/enlace-mental](https://dcastellanos4.github.io/enlace-mental/)
- **Live Demo:** [enlace-mental-nine.vercel.app](https://enlace-mental-nine.vercel.app)

> Built as a DAW (Web Application Development) Capstone Project.

---

## How It Works

1. Sign in, register, or jump straight in with **Guest** mode.
2. Create a room and share the 5-character code—or click **Add Demo Bot** to test solo.
3. The host clicks **START!**.
4. Everyone has **30 seconds** to submit a word.
5. **3-2-1 Reveal:**
   - **Exact match** (case- & accent-insensitive) → Confetti & Victory!
   - **Close match** (average Levenshtein distance ≤ 2) → *"SO CLOSE!"* alert.
   - **No match** → Previous words stay visible so players can converge next round.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Framer Motion, Socket.IO Client, Canvas Confetti, Web Audio API (procedural SFX).
- **Backend:** Node.js, Express 5, Socket.IO 4.8 (in-memory room state + timers), SQLite3, JWT + bcryptjs.
- **DevOps:** Docker & Docker Compose (Nginx multi-stage build for frontend).

---

## Run Locally

### With Docker

```bash
git clone https://github.com/DCastellanos4/enlace-mental.git
cd enlace-mental
docker compose up --build
```

- Frontend: `http://localhost:8080`
- Backend: `http://localhost:3001`

### Without Docker

```bash
# Terminal 1 — Backend
cd backend
cp .env.example .env
npm install
npm run dev
```

```bash
# Terminal 2 — Frontend
cd frontend
cp .env.example .env
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | HTTP & WebSocket server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `JWT_SECRET` | `dev_secret_local` | Secret key for signing JWTs |

### Frontend (`frontend/.env`)

| Variable | Default | Description |
|---|---|---|
| `VITE_BACKEND_URL` | `http://localhost:3001` | Backend API & Socket.IO URL |

---

## Project Structure

```text
enlace-mental/
├── backend/
│   ├── src/
│   │   ├── controllers/   # Auth controller (register, login, guest)
│   │   ├── db/            # SQLite initialization
│   │   ├── routes/        # /api/auth routes
│   │   ├── sockets/       # Real-time rooms, timers, Levenshtein & Demo Bot
│   │   └── server.js      # Express + Socket.IO entry point
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/    # Animated Logo
│   │   ├── utils/         # Web Audio API sound effects
│   │   └── App.jsx        # SPA views & Socket.IO client
│   ├── Dockerfile
│   ├── nginx.conf
│   └── .env.example
├── docs/                  # GitHub Pages documentation site
├── docker-compose.yml
└── README.md
```
