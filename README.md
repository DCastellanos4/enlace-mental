# 🧠 Enlace Mental

![Node](https://img.shields.io/badge/Node.js-20-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-4.8-010101?logo=socketdotio&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)

Real-time multiplayer word-convergence game built with React 19, Express, Socket.IO, and SQLite. Players join a room and have 30 seconds to submit a word without hints; words reveal simultaneously, and players try to converge across rounds.

- **Live Demo:** [enlace-mental-nine.vercel.app](https://enlace-mental-nine.vercel.app) *(tip: use **Guest** + **Add Demo Bot** to play solo)*
- **Technical Docs:** [dcastellanos4.github.io/enlace-mental](https://dcastellanos4.github.io/enlace-mental/)

---

## Engineering Highlights

- **Hybrid REST + WebSocket architecture:** Stateless JWT + `bcryptjs` auth over Express; persistent Socket.IO rooms for sub-second game ticks and state sync.
- **Server-authoritative & anti-cheat:** Round timers run on the server; `currentWord` is stripped from room broadcasts until the `reveal` phase so players cannot inspect opponent answers in DevTools.
- **Close-match detection:** Normalizes diacritics/case (NFD) and computes pairwise Levenshtein distance to flag near-misses (`avgDist <= 2`).
- **Zero-asset audio:** Sound effects synthesized client-side via the Web Audio API.
- **Containerized:** Multi-stage Nginx frontend + Node backend via Docker Compose.

---

## Quick Start

### Docker

```bash
git clone https://github.com/DCastellanos4/enlace-mental.git
cd enlace-mental
docker compose up --build
```

Frontend at `http://localhost:8080`, backend at `http://localhost:3001`.

### Manual

```bash
# Terminal 1 — Backend
cd backend && cp .env.example .env && npm install && npm run dev

# Terminal 2 — Frontend
cd frontend && cp .env.example .env && npm install && npm run dev
```

Frontend at `http://localhost:5173`, backend at `http://localhost:3001`.

---

## Environment Variables

| Service | Variable | Default | Purpose |
|---|---|---|---|
| Backend | `PORT` | `3001` | HTTP & Socket.IO port |
| Backend | `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| Backend | `JWT_SECRET` | `dev_secret_local` | JWT signing key |
| Frontend | `VITE_BACKEND_URL` | `http://localhost:3001` | Backend API & Socket.IO URL |
