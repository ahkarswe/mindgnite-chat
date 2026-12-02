# Public VM Deployment Guide

This guide describes how to deploy the Mindgnite AI Chatbot backend as an isolated Docker container on a Linux public VM behind an HTTPS reverse proxy.

## 1. Prerequisites on the VM

- Ubuntu/Debian Linux VM with ports `80` and `443` open (do **not** open port `3000` in the VM firewall).
- DNS `A` record pointing `chat.mindgnite.com` to the VM's public IPv4 address.
- Docker Engine and Docker Compose plugin installed:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker $USER
  ```

## 2. Clone and Configure

```bash
git clone <your-private-or-approved-repo-url> mindgnite-chat
cd mindgnite-chat
cp .env.example .env
```

Edit `.env` on the VM with real production values (never commit `.env` to Git):

- `AI_PROVIDER=openai`
- `AI_API_KEY=<your-real-key>`
- `AI_MODEL=gpt-4o-mini`
- `WORDPRESS_BASE_URL=https://mindgnite.com`
- `WORDPRESS_API_BASE=https://mindgnite.com/wp-json/wp/v2`
- `ALLOWED_ORIGINS=https://mindgnite.com`
- `SYNC_TOKEN=<generate-with-openssl-rand-hex-32>`
- `RATE_LIMIT_PER_MINUTE=20`

## 3. Start the Production Container

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Verify health locally on the VM:

```bash
curl -s http://127.0.0.1:3000/health
```

The container binds only to `127.0.0.1:3000` and runs as the non-root `node` user.

## 4. Configure HTTPS Reverse Proxy (Nginx + Certbot)

1. Copy `deployment/reverse-proxy.example.conf` to `/etc/nginx/sites-available/chat.mindgnite.com`.
2. Enable the site and obtain a TLS certificate:
   ```bash
   sudo ln -s /etc/nginx/sites-available/chat.mindgnite.com /etc/nginx/sites-enabled/
   sudo certbot --nginx -d chat.mindgnite.com
   sudo nginx -t && sudo systemctl reload nginx
   ```

## 5. Initial Article Sync

Run from the VM (replace `<SYNC_TOKEN>`):

```bash
curl -X POST http://127.0.0.1:3000/internal/sync \
  -H "Authorization: Bearer <SYNC_TOKEN>"
```

Check status:

```bash
curl -s http://127.0.0.1:3000/internal/status \
  -H "Authorization: Bearer <SYNC_TOKEN>"
```

You can also add a daily cron job on the VM to refresh articles automatically.

## 6. Backups & Logs

- **View logs**: `docker compose -f docker-compose.prod.yml logs -f --tail=100`
- **Backup SQLite volume**:
  ```bash
  docker run --rm -v mindgnite-chat_mindgnite_prod_data:/data -v $(pwd):/backup alpine \
    tar czf /backup/mindgnite-db-$(date +%F).tar.gz -C /data .
  ```

## 7. Rollback Procedure

1. Check out the previous known-good Git commit or tag:
   ```bash
   git checkout <previous-tag-or-commit>
   docker compose -f docker-compose.prod.yml up -d --build
   ```
2. If needed, restore the SQLite backup archive into `mindgnite_prod_data`.

## 8. Updating the WordPress Plugin

1. Zip `wordpress-plugin/` into `mindgnite-chat.zip`.
2. Upload via WordPress Admin -> Plugins -> Add New -> Upload Plugin (or replace files in `wp-content/plugins/mindgnite-chat/`).
3. Verify `Settings -> Mindgnite AI Chat` still points to `https://chat.mindgnite.com/chat`.
