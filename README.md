# 8x.lens

Verified proof-of-work & repository ownership intelligence for AI-era hiring. Built as an extension for [8x.careers](https://www.8x.careers).

## Features
- **Live GitHub REST API Analyzer:** Fetches real commit cadence, active engineering days, test/CI presence, and file structure (`src/services/githubAnalyzer.js`).
- **Founder Hiring View:** Ownership Score (`0–100`), Commit Cadence Timeline, and 3 repo-specific technical interview questions.
- **Builder Verified Card:** Shareable proof card formatted for `8x.careers/candidate/portfolio` and founder outreach.
- **Founder Shortlist & Usage Gate:** Side-by-side applicant ranking with a 3-check free tier and Team/Agency plan modal.

## Run Locally
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
```
