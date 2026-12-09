# Project Operations

## Production Deployment

- The production target is `38.189.56.10`, the HexHub SSH asset named
  `38.189.56.10-capibala`. Discover its current `asset_ref` using the configured
  local HexHub MCP service. The former `us-8c8g` server is no longer the
  production target; if other documentation still names it, use this target.
- Follow [the image deployment guide](deploy/AGENT_SOURCE_DEPLOYMENT_CN.md).
  The deployment root is `/sub2api`. The existing `/sub2api/source` checkout
  can provide `deploy/rollback.sh` without pulling application source for a release.
- Publish the requested frontend customizations together with the upstream merge
  to `origin` (`fengzengfly/CP-API`) for an authorized release. Build and test the
  application image on the local workstation using Docker or Podman with a local
  builder. Export a Docker-compatible image archive and upload it to the authorized server with SCP. Record its source commit, version, tag, image ID and archive SHA-256.
- All deployment servers, including `38.189.56.10` and `us-logos`, only load
  application images built locally. Never compile frontend or backend code, run
  `docker build` or `docker compose build`, or use a remote builder on a deployment
  server. Verify the uploaded archive checksum, use `docker load`, verify the image
  ID and revision, and start only `sub2api` with
  `docker compose up -d --no-deps --no-build --pull never sub2api`.
  Docker Hub publication is not part of this project's release workflow.
- Inspect the live Compose configuration before changing it. Preserve the live
  environment, ports and data volumes. Update only the application image.
- For every deployment, identify the source commit of the currently running image
  from verified release metadata and compare it locally with the candidate image's
  source commit. Review every change under `backend/migrations/*.sql` before proceeding.
- Before switching the application image, create and verify a fresh
  PostgreSQL backup, even when no migration files changed. After the new backup
  passes validation, retain only the two newest deployment database backups.
  Then record the running release using `deploy/rollback.sh --record`. Keep the
  pinned previous image.
- SQL migrations are embedded in the application and run during normal startup
  through the migration runner, which tracks filenames and checksums in
  `schema_migrations`. Do not execute migration SQL manually. If startup or
  migration fails, stop rollout, inspect redacted logs, and use the application
  rollback procedure only after checking readiness.
- Use `deploy/rollback.sh --check` to verify rollback readiness. Running
  `bash /sub2api/source/deploy/rollback.sh` rolls back only the application.
  Database migrations are forward-only; never automatically restore a database
  backup or discard new production data.
- Do not stop/recreate PostgreSQL or Redis, run Compose down, or prune images
  during an application release.
