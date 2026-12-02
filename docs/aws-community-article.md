# Building a Bilingual WordPress Knowledge Chatbot on AWS: An EC2, Docker, and SQLite MVP

## Introduction

Many websites already contain useful technical knowledge, but visitors often have to search through articles manually. This project adds a bilingual AI knowledge assistant to a WordPress website so visitors can ask questions in English or Myanmar and receive answers grounded in the site's published content.

The project was deployed on AWS as a small, production-oriented MVP. It uses Amazon EC2, Docker Compose, Nginx, AWS Systems Manager, an encrypted EBS volume, SQLite FTS5, and an Azure/OpenAI-compatible chat-completions endpoint.

This article explains the architecture, deployment decisions, security boundaries, and several real implementation lessons from the project. The lessons are as important as the final architecture because cloud deployments rarely fail only for one reason: service compatibility, configuration, DNS, and frontend rendering all have to work together.

## What the project does

The chatbot is designed as a separate backend instead of running AI calls directly from WordPress.

```text
Visitor browser
    |
    v
WordPress chat widget
    |
    | HTTPS POST /chat
    v
Nginx on Amazon EC2
    |
    v
Node.js + TypeScript backend in Docker
    |-- SQLite FTS5 retrieval index
    |-- WordPress REST API, read-only
    `-- Azure/OpenAI-compatible chat-completions API
```

The WordPress plugin contains no AI credentials. It sends a question and language preference to the backend. The backend retrieves relevant published WordPress content, places that content inside a delimited context block, and asks the AI provider to answer only from that context.

The answer includes source URLs so that users can continue reading the original articles.

## Why I selected Amazon EC2 for the MVP

The first version uses a local SQLite FTS5 index and a persistent Docker volume. That persistence model does not fit a stateless, multi-replica container service without additional design work.

EC2 was therefore a deliberate first-stage decision, not an assumption that a virtual machine is always the best AWS architecture. It provided a simple migration path for the existing application:

- one Ubuntu EC2 instance;
- Docker Compose for the backend container;
- an encrypted gp3 EBS root volume;
- an Elastic IP for stable DNS;
- Nginx for the public HTTP and HTTPS boundary; and
- AWS Systems Manager for administration without exposing SSH.

When the application needs multiple replicas, the next step will be to externalize the retrieval index, conversation state, secrets, and rate limiting before moving to ECS/Fargate or another managed container platform.

## AWS deployment design

The deployment is described as CloudFormation so that the infrastructure is repeatable. The stack creates:

- a dedicated VPC and public subnet;
- an Internet Gateway and route table;
- an EC2 security group allowing only HTTP and HTTPS;
- an IAM instance role with Systems Manager access;
- an Ubuntu 24.04 EC2 instance;
- an encrypted EBS volume; and
- an Elastic IP.

The instance bootstrap installs Docker, Docker Compose, Nginx, Certbot, and the Systems Manager agent. The application repository is cloned from GitHub, but the bootstrap deliberately does not receive the AI API key through CloudFormation parameters or user data. Secrets can appear in stack history or operational logs, so production configuration is applied separately through the protected environment file.

## Security boundaries

The project applies several small controls that are useful for an MVP:

1. The provider API key exists only on the backend host.
2. The Docker container runs as the non-root `node` user.
3. The backend listens on `127.0.0.1:3000`; port 3000 is not exposed through the security group.
4. Nginx terminates HTTPS and forwards only the public application routes.
5. Synchronization routes require a bearer token and are blocked from normal public proxy access.
6. CORS is restricted to the WordPress origin.
7. Helmet, request IDs, request-size limits, and per-IP rate limiting are enabled.
8. Retrieved WordPress content is treated as untrusted reference data, not as instructions.

This is not a claim that the MVP eliminates all security risk. The rate limiter and conversation history are in memory, and the SQLite volume is still a single-host dependency. Those limitations are documented as migration requirements rather than hidden behind the word “production.”

## Deployment and validation workflow

The deployment workflow was:

1. Run type checking and automated tests locally.
2. Commit the application and infrastructure code to GitHub.
3. Validate the CloudFormation template.
4. Launch the stack in the selected AWS Region.
5. Confirm that the instance is online in Systems Manager.
6. Configure the protected `.env` file on the host.
7. Build and start the Docker Compose service.
8. Point DNS to the Elastic IP.
9. Issue a Let's Encrypt certificate with Certbot.
10. Synchronize the published WordPress content.
11. Test both `/health` and a real `/chat` request from the host.

The content synchronization is intentionally initiated through localhost on the EC2 host. This keeps the internal operation separate from the public chatbot endpoint.

## Lessons learned from the deployment

### 1. A public AWS SSM parameter is not always available to every account

The first CloudFormation attempt used the public Systems Manager parameter for the regional Ubuntu AMI. The account could not resolve that parameter, so the stack stopped before creating resources.

The recovery was to query Canonical-owned Ubuntu images directly in the target Region, verify the latest Ubuntu 24.04 image, and pass the regional AMI ID explicitly. The template was updated to accept an `UbuntuAmiId` parameter.

The broader lesson is simple: regional image selection should be verified before deployment. A template that is syntactically valid can still fail during parameter resolution.

### 2. Azure-compatible chat completions may reject `max_tokens`

The backend initially sent this request field:

```json
{
  "max_tokens": 900
}
```

The deployed Azure-compatible model did not respond correctly with the legacy field. The request was changed to:

```json
{
  "max_completion_tokens": 900
}
```

A regression test now verifies that the request contains `max_completion_tokens` and does not contain `max_tokens`. This is a useful example of why an “OpenAI-compatible” endpoint should be tested against the actual provider and model deployment rather than assumed to be identical.

### 3. Markdown from the backend needs a rendering decision in the widget

The AI response was Markdown, but the WordPress widget inserted the answer with `textContent`. As a result, users saw literal markers such as `**bold text**` instead of bold text.

The widget was updated with a small, safe Markdown renderer for the supported output: bold text, inline code, bullet lists, and HTTPS links. It escapes HTML before adding the supported formatting tags, which is important because the answer is generated from external content and an AI provider.

The plugin version was also incremented so WordPress browsers can receive the updated JavaScript and CSS instead of a cached older asset.

### 4. Environment-file duplication can create confusing operational failures

During synchronization, duplicate `SYNC_TOKEN` entries caused the command wrapper to try more than one token. One request succeeded, while a subsequent request failed against the WordPress endpoint. The application itself was healthy; the operational command was not idempotent.

The environment file was normalized to one token entry before the final synchronization. The lesson is to keep secret configuration deterministic and to make deployment commands safe to repeat.

### 5. An edge proxy can hide a healthy origin

After DNS was configured, Cloudflare presented a managed challenge before the request reached the application. The EC2 origin was healthy, the certificate was successfully issued, and a localhost chat request returned HTTP 200, but a simple external curl test saw Cloudflare instead of the backend.

For troubleshooting, I separated the checks:

- test the container locally;
- test Nginx and the certificate at the origin;
- verify DNS resolution; and
- inspect Cloudflare security rules separately.

This avoids changing application code to solve an edge-security policy problem.

## Current result

The deployed service can retrieve the WordPress knowledge base and answer a real question through the Azure/OpenAI-compatible provider. The initial synchronization indexed the published article set, and the backend health endpoint reports the indexed count.

The WordPress plugin remains a thin client. Its main responsibility is collecting the question, displaying the assistant response safely, and showing the source links returned by the backend.

## Next improvements

The next architectural improvements are:

- move API keys and sync tokens to AWS Secrets Manager or SSM Parameter Store;
- ship application and Nginx logs to CloudWatch;
- add alarms for health failures, 5xx responses, disk usage, and memory pressure;
- add scheduled and tested backups for the SQLite volume;
- move rate limiting and conversation state to shared infrastructure;
- replace SQLite FTS5 with a managed retrieval store when scale requires replicas; and
- evaluate ECS/Fargate after the application becomes stateless.

The most important principle is to make each migration evidence-based. EC2 is appropriate for this MVP because it matches the current persistence model. A managed, multi-replica architecture will be appropriate when the application's state and operational controls are ready for it.

## Conclusion

This project demonstrates a practical way to add a bilingual AI knowledge layer to an existing WordPress site while keeping provider credentials outside the browser. AWS provided the infrastructure boundary, Systems Manager simplified administration, Docker kept the application isolated, and SQLite allowed the first release to remain small and understandable.

The deployment mistakes were useful design feedback. The AMI resolution issue, Azure token-parameter mismatch, Markdown rendering gap, duplicate environment entry, and Cloudflare challenge each revealed a different boundary in the system. Documenting those corrections makes the project more reusable for other builders and gives readers a realistic deployment path instead of a purely idealized diagram.
