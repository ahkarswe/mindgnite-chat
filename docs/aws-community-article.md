# Building a bilingual WordPress knowledge chatbot on AWS with EC2, Docker, and SQLite

## Overview

This project adds an AI knowledge chatbot to a WordPress site without putting provider credentials in the browser or in WordPress. The browser loads a small WordPress plugin, the plugin calls an isolated HTTPS backend, and the backend retrieves public WordPress content before asking an AI provider to answer in Myanmar or English.

The first AWS deployment uses a single Ubuntu Amazon EC2 instance. This is a deliberate MVP choice: the application already has a local SQLite FTS5 index and a persistent Docker volume, so EC2 lets us move to AWS without introducing a database migration or a distributed cache on day one.

## Architecture

```text
Visitor browser
  -> WordPress chat widget
  -> HTTPS chat.mindgnite.com
  -> Nginx on EC2 (TLS and reverse proxy)
  -> Docker Compose
  -> Node.js/TypeScript API
       |-- SQLite FTS5 on an encrypted EBS volume
       |-- public WordPress REST API (read-only)
       `-- OpenAI-compatible AI provider
```

The EC2 security group allows only SSH, HTTP, and HTTPS. The container binds to `127.0.0.1:3000`; the application port is not internet-facing. The `/internal/*` routes are used for synchronization and are blocked by the reverse proxy, while the backend still requires a bearer token.

## Why EC2 for the first release?

Managed container services are attractive, but the current MVP stores its retrieval index in SQLite. A stateless ECS or App Runner deployment would need an external database or EFS before horizontal scaling. EC2 is a transparent stepping stone: it preserves the code and operating model, while leaving a clean path to ECS/Fargate plus RDS or a vector store later.

This is not a claim that EC2 is the final architecture. It is a bounded, understandable production pilot with a clear migration seam: `RetrievalProvider` can later be backed by PostgreSQL/pgvector, OpenSearch, or another managed retrieval service.

## Deployment walkthrough

The repository includes `deployment/aws/cloudformation.yaml`. It provisions an Ubuntu EC2 instance, an encrypted gp3 root volume, an instance role for Systems Manager, and a security group. User data installs Docker, Nginx, Certbot, and the application repository.

After the stack reports its public IP:

1. Create a DNS `A` record for `chat.mindgnite.com`.
2. Connect with SSH or Systems Manager.
3. Configure `/opt/mindgnite-chat/.env` with the real AI provider settings and a high-entropy `SYNC_TOKEN`.
4. Run `docker compose -f docker-compose.prod.yml up -d --build`.
5. Issue the HTTPS certificate with Certbot.
6. Run the initial sync through `127.0.0.1` and verify `/health`.
7. Install the WordPress plugin and point it at `https://chat.mindgnite.com/chat`.

The template intentionally does not accept an API key as a CloudFormation parameter. Secrets in stack parameters or user data can appear in operational history. For a hardened follow-up, store secrets in AWS Secrets Manager or SSM Parameter Store and grant the instance role only the read permissions it needs.

## Application details

The backend uses Express, Helmet, CORS allowlisting, request IDs, a per-IP rate limit, and a non-root container user. WordPress content is fetched through public read-only REST endpoints. The synchronizer indexes published posts and pages in SQLite FTS5 and preserves source URLs so responses can link back to the original article.

The AI provider is abstracted behind a small interface. Local tests can use the mock provider; production can use an OpenAI-compatible endpoint. This keeps the deployment independent of a single model vendor while making the security boundary explicit: the provider key exists only on the backend.

## Testing and operating the service

Before launch, run:

```bash
cd backend
npm ci
npm run typecheck
npm test
```

After launch, check the container health and the index count. Back up the Docker volume before upgrades, keep the previous image or commit available for rollback, and test restoring the SQLite database. Rate limits and conversation history are in memory in this MVP, so a future multi-replica design must move those concerns to shared infrastructure.

## Lessons learned

The most important design decision was to keep WordPress and the AI backend separate. It reduces the blast radius of a leaked browser request, lets the WordPress site remain focused on content delivery, and gives the chatbot a place to enforce CORS, rate limits, logging, and provider policy.

The second lesson is to match the AWS service to the application's persistence model. EC2 is not the most fashionable answer, but it is the honest answer for a small SQLite-backed pilot. Once traffic, availability, or content volume requires multiple replicas, the next step is not simply “add more containers”; it is to externalize the index, conversation state, and operational secrets first.

## Next steps

- Move secrets to Secrets Manager or Parameter Store.
- Add automated EBS or volume-level backups and a tested restore runbook.
- Add CloudWatch agent/log shipping and alarms for health, disk, memory, and 5xx responses.
- Replace in-memory rate limiting and conversations before adding replicas.
- Evaluate ECS/Fargate with a managed retrieval store for higher availability.

The complete deployment notes are in `deployment/aws/README.md`, and the WordPress integration remains unchanged.
