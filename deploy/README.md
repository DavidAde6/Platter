# Current Docker deployment

The GitHub Actions workflow deploys to the OVHcloud VPS at `/opt/platter` and
invokes `deploy/docker-compose.prod.yml` with `--env-file /opt/platter/.env`.
Keep that host-only environment file outside source control, mode `0600`, and
owned by the deployment user. It holds the application credentials, including
the pooled `DATABASE_URL` and direct `DATABASE_URL_UNPOOLED`. Note that the
current `migrate.py` reads `DATABASE_URL` only, so the migration command must
explicitly override that variable with the direct URL; adding
`DATABASE_URL_UNPOOLED` alone does not change its connection.

Build the frontend image in CI with an empty `VITE_API_URL` build argument. An
empty value makes the browser use relative `/api/...` URLs, so Nginx can proxy
them at the single public origin.

```sh
docker build --build-arg VITE_API_URL= --build-arg VITE_PUBLIC_ACCESS_GATE=false -t ghcr.io/ORG/platter-frontend:SHA frontend
```

Set `BACKEND_IMAGE` and `FRONTEND_IMAGE` to the matching immutable commit-SHA
tags and pin `CLOUDFLARED_VERSION` to a tested release. Before starting the
stack, configure the Tunnel's public hostname in Cloudflare to point to:

```text
http://frontend:80
```

On the OVHcloud VPS, render and start the stack with the current deployment
contract:

```sh
docker compose --project-name platter --env-file /opt/platter/.env -f /opt/platter/deploy/docker-compose.prod.yml config --quiet
docker compose --project-name platter --env-file /opt/platter/.env -f /opt/platter/deploy/docker-compose.prod.yml up -d
```

The production Compose file runs the backend, frontend, and Cloudflare Tunnel
together; the Tunnel's public hostname should point to `http://frontend:80`.

## CI/CD

On pushes to `main`, GitHub Actions builds both images, pushes immutable
commit-SHA tags to GHCR, then connects to the VM over SSH and runs the Compose
deployment. Configure these repository secrets:

- `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, and `DEPLOY_KNOWN_HOSTS` for
  the deployment user's SSH connection.
- `DEPLOY_SSH_KEY_PASSPHRASE` is optional. Set it when `DEPLOY_SSH_KEY` is
  encrypted; the workflow loads the key into `ssh-agent` without removing its
  passphrase.

`DEPLOY_SSH_KEY` must contain the complete private key, including its
`-----BEGIN ... PRIVATE KEY-----` and `-----END ... PRIVATE KEY-----` lines.
Use a multiline GitHub secret; the workflow also converts literal `\n`
sequences to line breaks and loads the key into `ssh-agent` before deploying.
The matching public key must be present in the deployment user's
`~/.ssh/authorized_keys` on the VPS.

Before enabling the workflow, authenticate Docker on the VM to GHCR with an
account or token that has `read:packages` access to the private images. This
keeps registry credentials host-local rather than sending them through the
deployment job.

Set the workflow's `DEPLOY_PATH` environment variable to the directory on the
OVHcloud VPS containing this repository (default: `/opt/platter`).
The deployment supplies the new image tags only for that Compose invocation;
the host-only production environment file remains unchanged. The retired root
`docker-compose.yml` is intentionally not a production option; CI removes the
file from the VPS before every deployment.
