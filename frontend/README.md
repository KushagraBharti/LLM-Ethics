# Frontend

React + Vite + Tailwind UI for LLM EthicLab.

## Features
- Product-style landing page + dashboard
- Scenario picker + run creation form
- Policy selector (`mentions`, `moderator`, `heuristic`) with heuristic default
- OpenRouter key input in UI (optional if backend has local `.env` key)
- Run view with incremental polling (`after_idx`)
- Group-chat transcript UI with compact back-and-forth messages
- Step, auto-run with progress, trigger vote, transcript export
- Mention highlighting for canonical `@handle` routing visibility

## Environment
Create `.env` from `.env.example`:
- `VITE_API_BASE_URL=http://localhost:3005`

## Development
```bash
bun run dev
```
