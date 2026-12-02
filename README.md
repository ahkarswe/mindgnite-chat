# Mindgnite AI Knowledge Chatbot (MVP)

A production-ready bilingual (Myanmar & English) AI knowledge chatbot for [mindgnite.com](https://mindgnite.com). It runs as an **isolated Docker container** separate from WordPress, retrieving public WordPress articles via the read-only REST API, indexing them locally with SQLite FTS5, and answering user questions with source links.

## Architecture

```text
Browser (mindgnite.com)
  -> WordPress Chat Widget Plugin (no API keys)
  -> HTTPS (https://chat.mindgnite.com/chat)
  -> Nginx / Caddy Reverse Proxy on Public VM
  -> Node.js + TypeScript Backend Container (internal port 3000, non-root)
     ├─ WordPress REST API (read-only public GET)
     ├─ SQLite FTS5 Index (persistent Docker volume)
     └─ AI Provider Abstraction (OpenAI-compatible | Gemini stub | Mock)
```

## Local WSL Setup & Development

1. Copy environment template:
   ```bash
   cd mindgnite-chat
   cp .env.example .env
   ```
2. Run with Docker Compose (hot reload):
   ```bash
   docker compose -f docker-compose.dev.yml up --build
   ```
3. Or run directly in WSL with Node.js:
   ```bash
   cd backend
   npm install
   npm run dev
   ```

## Environment Variables

| Variable | Description | Default / Example |
| --- | --- | --- |
| `AI_PROVIDER` | `openai`, `gemini`, or `mock` | `mock` |
| `AI_API_KEY` | Provider API key (backend-only) | `your-ai-api-key-here` |
| `AI_MODEL` | Model name | `gpt-4o-mini` |
| `AI_BASE_URL` | OpenAI-compatible API base URL | `https://api.openai.com/v1` |
| `WORDPRESS_BASE_URL` | Public WordPress site URL | `https://mindgnite.com` |
| `WORDPRESS_API_BASE` | WordPress REST API v2 base | `https://mindgnite.com/wp-json/wp/v2` |
| `ALLOWED_ORIGINS` | Comma-separated CORS allowlist | `https://mindgnite.com` |
| `PORT` | Internal backend port | `3000` |
| `SYNC_TOKEN` | Bearer token for `/internal/*` | `replace-with-strong-random-token` |
| `RATE_LIMIT_PER_MINUTE` | Max requests per IP per minute | `20` |
| `LOG_LEVEL` | `debug`, `info`, `warn`, `error` | `info` |
| `SQLITE_DB_PATH` | SQLite FTS5 database path | `/app/data/mindgnite.db` |

## WordPress API Configuration & Article Sync

The backend uses only public, read-only WordPress REST endpoints (`/wp-json/wp/v2/posts`, `/pages`, `/categories`, `/search`) and ignores drafts, private posts, comments, author pages, feeds, and admin pages.

Trigger synchronization manually:

```bash
curl -X POST http://localhost:3000/internal/sync \
  -H "Authorization: Bearer <SYNC_TOKEN>"
```

Check sync status:

```bash
curl http://localhost:3000/internal/status \
  -H "Authorization: Bearer <SYNC_TOKEN>"
```

## Installing the WordPress Plugin

1. Package the plugin as a ZIP:
   ```bash
   zip -r mindgnite-chat.zip wordpress-plugin/
   ```
2. In WordPress Admin, go to **Plugins -> Add New -> Upload Plugin** and upload `mindgnite-chat.zip`.
3. Activate **Mindgnite AI Chat**.
4. Go to **Settings -> Mindgnite AI Chat** and set the backend URL (e.g., `https://chat.mindgnite.com/chat`).

## Running Tests

```bash
cd backend
npm install
npm run typecheck
npm test
```

## Public VM Deployment

See [deployment/vm-deployment.md](deployment/vm-deployment.md) and [deployment/reverse-proxy.example.conf](deployment/reverse-proxy.example.conf) for complete VM setup, DNS/HTTPS, backup, and rollback instructions.

## AWS EC2 Deployment

The AWS version keeps the same isolated Docker design on a single EC2 host. See [deployment/aws/README.md](deployment/aws/README.md) and the publishable project article at [docs/aws-community-article.md](docs/aws-community-article.md).

## Troubleshooting

- **CORS error in browser**: Ensure `ALLOWED_ORIGINS` in `.env` includes the exact origin (`https://mindgnite.com`).
- **Empty answers / no sources**: Run `POST /internal/sync` and verify `GET /health` shows `indexedArticles > 0`.
- **401 on `/internal/sync`**: Verify `Authorization: Bearer <SYNC_TOKEN>` matches `.env`.

## Security Limitations

- In-memory rate limiting and conversation history reset on container restart (acceptable for single-container MVP; move to Redis for multi-replica scaling).
- Prompt-injection resistance uses strict system prompting and context delimiting, which reduces risk but cannot guarantee 100% immunity against novel LLM jailbreaks.

## Future Migration Path to Vector Search

`RetrievalProvider` in `backend/src/services/retrieval.service.ts` is an interface. To upgrade from SQLite FTS5 keyword search to semantic vector search (e.g., `pgvector`, Qdrant, or `sqlite-vec`), implement `RetrievalProvider` with embeddings while keeping `chat.routes.ts` and `ai.service.ts` unchanged.
