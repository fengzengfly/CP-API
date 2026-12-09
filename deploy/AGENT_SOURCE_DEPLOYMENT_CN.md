# Agent 本机构建与 SCP 镜像部署指南

本项目从 `fengzengfly/CP-API` 的确定提交在本机编译、验证和导出镜像，通过 SCP 上传至 `38.189.56.10`（HexHub 名称 `38.189.56.10-capibala`），在 `/sub2api` 导入镜像并更新应用。Docker Hub 不再作为本项目的发布步骤，也不要求创建镜像仓库。

## 发布约束

- 只有用户明确要求部署时才变更线上。先将发布源码推送到私有 `origin`（`fengzengfly/CP-API`）。从干净的本地检出构建。
- 构建仅使用本机 Docker 或 Podman。本机 Podman 的 WSL 虚拟机属于本机构建环境。所有部署服务器只接收并导入镜像，禁止在部署服务器编译、构建或选作远程 builder。
- 构建上下文排除环境文件、插件私钥、配置与业务数据。保留应用的上游合并与前端定制。
- SSH 默认使用 HexHub MCP：`list_assets` 获取当前引用，普通命令用 `shell`，文件操作用专用工具，传输用 `scp_transfer`。工具无法处理本机路径时可使用已有本地 SCP 配置，并说明原因。
- 只修改线上 Compose 中 `services.sub2api.image`。保留环境、端口、数据挂载和所有其他服务配置。
- 不执行 Compose down，不重建 PostgreSQL/Redis，不清理镜像，不自动恢复数据库。保留可回滚的旧镜像。

## 1. 核对源码、线上基线与迁移

核对本地 `git status --short --branch`、远程地址和发布提交。核对线上应用、PostgreSQL、Redis 均健康、目标架构和 `/sub2api` 实际挂载、容量、权限。通过运行容器对应镜像的 revision 标签或已验证发布记录确认线上源码，不能用服务器源码目录的 HEAD 代替。

在本机比较实际运行提交与候选提交：

```powershell
git merge-base --is-ancestor $runningCommit $releaseCommit
git diff --name-status $runningCommit $releaseCommit -- 'backend/migrations/*.sql' 'backend/ent/schema/**'
```

逐一审核所有 SQL 变更及已有文件 checksum 兼容性。迁移由应用正常启动时自动执行并登记 `schema_migrations`，禁止手工执行迁移 SQL。

## 2. 本机构建、验证与导出

使用干净的本地检出，镜像标签包含版本和提交，示例：

```powershell
$version = (Get-Content backend/cmd/server/VERSION -Raw).Trim()
$commit = git rev-parse HEAD
$tag = "$version-$($commit.Substring(0,12))"
$image = "localhost/sub2api:$tag"
podman build --platform linux/amd64 --build-arg "VERSION=$version" --build-arg "COMMIT=$commit" --label "org.opencontainers.image.revision=$commit" --label "org.opencontainers.image.version=$version" --label 'org.opencontainers.image.source=https://github.com/fengzengfly/CP-API' -t $image .
```

确认平台与 revision，在本地隔离的 PostgreSQL/Redis 环境中验证正常启动、自动迁移和 `/health`，检查前端资源可访问。不得使用生产数据库进行本地测试。验证后导出 Docker 兼容归档：

```powershell
podman save --format docker-archive -o "sub2api-$tag.tar" $image
Get-FileHash "sub2api-$tag.tar" -Algorithm SHA256
podman image inspect $image --format '{{.Id}}'
```

可压缩为 `.tar.gz` 节省传输量。记录最终传输文件的 SHA-256、源码提交、版本、标签、镜像 ID；镜像 ID 与归档校验值用途不同，不冒充镜像仓库 digest。

## 3. 上传、校验与导入

经 SCP 将归档上传到 `/sub2api/releases/` 中本次版本独立目录。服务器核对 `sha256sum`，匹配后使用 `docker load -i <归档绝对路径>`。核对导入镜像的平台、revision、版本和镜像 ID，必须与本机记录一致。任何校验失败均停止，不修改 Compose。

无需拉取镜像仓库。Compose 可使用本次唯一版本标签，切换前再次验证该标签的镜像 ID；禁止使用浮动 `latest` 标签。

## 4. 新建数据库备份并准备回滚

每次部署均须在切换镜像之前新建并验证 PostgreSQL 备份，即使没有迁移。使用 `set -euo pipefail`、`umask 077` 和唯一文件名：

```bash
mkdir -p /sub2api/backups
docker exec sub2api-postgres sh -lc 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$backup"
gzip -t "$backup"
```

还应检查解压后的 SQL 完成标记，确认文件非空。仅本次备份验证成功后，按修改时间保留最近两份部署数据库备份（`sub2api-*.sql.gz`），其他文件保留。

现有 `/sub2api/source/deploy/rollback.sh` 可提供回滚脚本。如果缺失，仅上传本次已审阅的脚本到该路径，不需要在服务器拉取或编译应用源码。记录切换前的健康运行版本：

```bash
SUB2API_DB_BACKUP="$backup" bash /sub2api/source/deploy/rollback.sh --record
bash /sub2api/source/deploy/rollback.sh --check
```

保留脚本固定的旧镜像及 Compose 快照。上线后不要再执行 `--record` 覆盖回滚点。

## 5. 切换并验收

先读取线上 `/sub2api/docker-compose.yml`，仅精确替换应用的 image 行为本次唯一标签，确认配置其他内容没有变化，然后：

```bash
cd /sub2api
docker compose config -q
docker compose up -d --no-deps --no-build --pull never sub2api
```

等待应用 healthy；从服务器本机请求映射端口 `/health`，预期 HTTP 200。核对实际运行镜像 ID、revision、版本，验证前端主页及资源，核对新增迁移登记，无迁移失败或 checksum 错误。确认 PostgreSQL、Redis 未被重建且仍健康。

保存发布记录至本次 `/sub2api/releases/` 目录，包含源码、镜像、归档校验、旧版本、备份路径与验收结果。

若启动或迁移失败，停止推进，查看脱敏日志；先执行回滚就绪检查，再决定应用回滚：

```bash
bash /sub2api/source/deploy/rollback.sh --check
bash /sub2api/source/deploy/rollback.sh
```

数据库迁移前向执行，回退应用不会回退 schema。禁止自动恢复数据库备份或丢弃新增生产数据。
