# AWS EC2 deployment

This deployment keeps the current single-container design: one Ubuntu EC2 host, Docker Compose, a local SQLite volume, and Nginx terminating the public HTTP connection. It does not expose port `3000` to the internet.

## 1. Launch the host

The template creates a small public VPC, subnet, route table, Elastic IP, and Systems Manager-enabled EC2 instance. Then create the stack:

```bash
aws cloudformation deploy \
  --template-file deployment/aws/cloudformation.yaml \
  --stack-name mindgnite-chat \
  --parameter-overrides \
    RepositoryUrl=https://github.com/OWNER/REPOSITORY.git \
    RepositoryBranch=main \
    UbuntuAmiId=REGION_UBUNTU_24_04_AMI_ID \
  --capabilities CAPABILITY_NAMED_IAM
```

The template installs Docker, clones the application, and configures an HTTP reverse proxy. It intentionally does not receive an AI API key or start the application with placeholder secrets.

## 2. Configure DNS and HTTPS

Get the `PublicIp` stack output and create an `A` record for `chat.mindgnite.com` (or the chosen `DomainName`). After DNS resolves, start a Systems Manager session and issue the certificate:

```bash
aws ssm start-session --target INSTANCE_ID
sudo certbot --nginx -d chat.mindgnite.com
```

## 3. Configure the application

On the host, edit `/opt/mindgnite-chat/.env` with production values. Keep the file readable only by the administrator and never commit it:

```bash
cd /opt/mindgnite-chat
cp .env.example .env
nano .env
chmod 600 .env
```

Set `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `ALLOWED_ORIGINS`, and a long random `SYNC_TOKEN`. Then start the service:

```bash
docker compose -f docker-compose.prod.yml up -d --build
curl -s http://127.0.0.1:3000/health
```

Run the first content sync locally on the host so the internal endpoint is never publicly exposed:

```bash
curl -X POST http://127.0.0.1:3000/internal/sync \
  -H "Authorization: Bearer $(grep '^SYNC_TOKEN=' .env | cut -d= -f2-)"
```

## 4. Verify and operate

```bash
curl -s https://chat.mindgnite.com/health
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=100 chatbot-backend
```

The SQLite database lives in the named Docker volume. Back it up before upgrades and test restoration. This single-host design is suitable for an MVP; it is not a multi-AZ or multi-replica architecture.

## Important security notes

- Use Systems Manager Session Manager for administration; the security group does not expose SSH.
- Do not open port `3000` in the security group.
- Use AWS Secrets Manager or SSM Parameter Store for a later hardening pass; do not put API keys in CloudFormation parameters or user data.
- The template accepts a regional Ubuntu 24.04 AMI ID and allocates an Elastic IP, so the DNS record remains stable across instance stops and starts. Verify the AMI owner and region before launching in another region.
