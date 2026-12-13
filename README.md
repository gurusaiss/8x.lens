# 8x.lens

Full-stack verified proof-of-work & repository ownership intelligence for AI-era hiring. Built as an extension for [8x.careers](https://www.8x.careers).

## Stack
- **Frontend:** React 18 + Vite + Tailwind CSS
- **Backend API:** Node.js + Express (`server/index.js`) with rate limiting, workspace usage tracking, persistent shortlist, and Stripe/checkout endpoint
- **Data & AI:** Live GitHub REST API + Groq LLaMA 3.3 / Gemini 2.0 Flash (with deterministic heuristic fallback)

## Run Locally
```bash
npm install

# Terminal 1 — Backend API (port 3001)
npm run server

# Terminal 2 — Frontend (port 5173)
npm run dev
```

## Test & Build
```bash
npm test
npm run build
```
