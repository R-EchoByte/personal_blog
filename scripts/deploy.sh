#!/usr/bin/env bash
# 一键部署 personal_blog 到远程服务器（本地执行）
#
# 流程: 本地打包源码 -> 传输 -> 服务器后台构建/冒烟/重启 -> 轮询日志 -> 健康检查
# 约定: 服务器上完成前端构建与 PyInstaller 打包（Linux 工具链），
#       源码目录为唯一事实来源，服务器不再手工改码。
#
# 用法:
#   SSHPASS=<密码> ./scripts/deploy.sh            # 密码认证（需 sshpass）
#   ./scripts/deploy.sh                           # 已配置 SSH 密钥时直接用
#
# 可选环境变量:
#   DEPLOY_HOST   目标主机（默认 124.220.90.41）
#   DEPLOY_USER   登录用户（默认 root）
#   DEPLOY_DIR    远程项目目录（默认 /var/www/personal_blog）
#   APP_PORT      服务端口（默认 7869）
set -euo pipefail

REMOTE_HOST="${DEPLOY_HOST:-124.220.90.41}"
REMOTE_USER="${DEPLOY_USER:-root}"
REMOTE_DIR="${DEPLOY_DIR:-/var/www/personal_blog}"
APP_PORT="${APP_PORT:-7869}"
SMOKE_PORT="${SMOKE_PORT:-7870}"
SSH_OPTS=(-o StrictHostKeyChecking=no -o ConnectTimeout=15)

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

remote() {
  if [ -n "${SSHPASS:-}" ] && command -v sshpass >/dev/null 2>&1; then
    sshpass -e ssh "${SSH_OPTS[@]}" "$REMOTE_USER@$REMOTE_HOST" "$@"
  else
    ssh "${SSH_OPTS[@]}" "$REMOTE_USER@$REMOTE_HOST" "$@"
  fi
}

remote_put() {
  if [ -n "${SSHPASS:-}" ] && command -v sshpass >/dev/null 2>&1; then
    sshpass -e scp "${SSH_OPTS[@]}" "$1" "$REMOTE_USER@$REMOTE_HOST:$2"
  else
    scp "${SSH_OPTS[@]}" "$1" "$REMOTE_USER@$REMOTE_HOST:$2"
  fi
}

log() { printf '\033[1;36m[deploy]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[deploy]\033[0m %s\n' "$*" >&2; exit 1; }

tar --exclude='__pycache__' --exclude='.ruff_cache' -czf "$TARBALL" \
  backend/app \
  backend/tests \
  backend/pyproject.toml \
  backend/uv.lock \
  backend/requirements.txt \
  backend/run.py \
  backend/personal_blog.spec \
  backend/.env.example \
  frontend/src \
  frontend/public \
  frontend/scripts \
  frontend/index.html \
  frontend/package.json \
  frontend/package-lock.json \
  frontend/tsconfig.json \
  frontend/vite.config.ts \
  frontend/.env.example \
  deploy \
  Makefile
log "源码打包完成: $(du -h "$TARBALL" | cut -f1)"

# ---------- 3. 传输并解包（保留服务器 .env 与运行数据）----------
remote_put "$TARBALL" "/tmp/personal_blog_deploy.tgz"
remote "tar -xzf /tmp/personal_blog_deploy.tgz -C $REMOTE_DIR"
remote "rm -f /tmp/personal_blog_deploy.tgz"
remote "echo ${GIT_COMMIT}${GIT_DIRTY} > $REMOTE_DIR/.deploy-commit"
remote "rm -rf $REMOTE_DIR/frontend/dev-*.log $REMOTE_DIR/frontend/.ruff_cache $REMOTE_DIR/frontend/src/pages/BlogPage.css $REMOTE_DIR/frontend/src/pages/software/SoftwareAdminSectionNav.tsx $REMOTE_DIR/frontend/src/pages/FeaturePendingPage.tsx $REMOTE_DIR/frontend/public/头像.png $REMOTE_DIR/frontend/src/assets/avatar.png"
remote "rm -f $REMOTE_DIR/frontend/src/App.js $REMOTE_DIR/frontend/src/router/index.js $REMOTE_DIR/frontend/src/router/lazyRoutes.js $REMOTE_DIR/frontend/src/pages/MoviesPage.js $REMOTE_DIR/frontend/src/pages/MoviePlayerPage.js $REMOTE_DIR/frontend/src/pages/AiToolsPage.js $REMOTE_DIR/frontend/src/services/api.js"
log "源码同步完成（孤儿文件已清理）"

# ---------- 4. 生成服务器 .env（仅首次；生产环境加固）----------
remote "cd $REMOTE_DIR/backend && if [ ! -f .env ]; then sed -e 's/^APP_ENV=dev/APP_ENV=prod/' -e 's/^ADMIN_TOKEN_SECRET=.*/ADMIN_TOKEN_SECRET='\"\$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')\"'/' .env.example > .env && echo 'generated backend/.env (APP_ENV=prod, random secret)'; fi"

# ---------- 5. 服务器后台构建 + 冒烟 + 重启（日志落盘，轮询取结果）----------
remote "cd $REMOTE_DIR/frontend && npm install --no-audit --no-fund 2>&1 | tail -1"
remote "cd $REMOTE_DIR && rm -f /tmp/pb_deploy.log /tmp/pb_deploy.done && nohup bash -lc '{ make package smoke SMOKE_PORT=$SMOKE_PORT install-systemd install-watchdog restart-service >>/tmp/pb_deploy.log 2>&1; echo \$? >/tmp/pb_deploy.done; }' </dev/null >/dev/null 2>&1 &"
log "服务器构建已启动（后台），轮询进度中..."

POLL_START=$(date +%s)
while :; do
  STATUS="$(remote 'cat /tmp/pb_deploy.done 2>/dev/null || true')"
  if [ -n "$STATUS" ]; then
    if [ "$STATUS" != "0" ]; then
      remote "tail -40 /tmp/pb_deploy.log" || true
      die "服务器构建/冒烟/重启失败 (exit=$STATUS)"
    fi
    break
  fi
  if [ $(( $(date +%s) - POLL_START )) -gt 1200 ]; then
    remote "tail -20 /tmp/pb_deploy.log" || true
    die "服务器构建超时（20 分钟）"
  fi
  sleep 10
done
log "服务器构建、冒烟、服务重启完成"

# ---------- 6. 健康检查 ----------
for _ in 1 2 3 4 5 6; do
  HEALTH="$(remote "curl -fsS http://127.0.0.1:$APP_PORT/api/v1/health" 2>/dev/null || true)"
  if [ -n "$HEALTH" ]; then
    log "健康检查通过: $HEALTH"
    log "部署完成: ${GIT_COMMIT}${GIT_DIRTY}"
    exit 0
  fi
  sleep 2
done
die "健康检查超时: http://127.0.0.1:$APP_PORT/api/v1/health 无响应"
