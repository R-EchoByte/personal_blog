# Personal Blog | 个人网站平台

一个以首页首屏体验为核心的个人网站平台。

当前形态：

- 前端：`React + Vite + TypeScript`
- 后端：`FastAPI`
- 部署：前后端一体化打包，后端托管前端静态资源
- 打包入口：根目录 `Makefile`

## 平台特点

- 首页采用沉浸式首屏展示
- 支持随机背景切换
- 支持随机语录拉取与刷新
- 支持前后端一体化打包部署
- 支持 `systemd` 托管与 `nginx` 反向代理
- 支持健康巡检与失败后自动重启
- 首页第 5 个“物联网”导航及数字键 `5` 直接打开本站 EMQX 管理后台 `/iot/`

## 技术栈

- Frontend: `React 19`、`React Router 7`、`Vite 7`、`TypeScript`
- Backend: `FastAPI`、`Uvicorn`、`Pydantic Settings`、`HTTPX`
- Tooling: `uv`、`ruff`、`ty`、`PyInstaller`、`Makefile`

## 快速导航

- 代码结构说明：
  - `docs/前后端目录结构技术文档.md`
- 部署与运维说明：
  - `docs/一键部署平台文档.md`

## 本地开发

前端：

```bash
cd frontend
npm install
npm run dev
```

后端：

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 7869
```

## Ubuntu 标准部署

源码上传到 Ubuntu 后，在项目根目录执行：

```bash
make preflight
make package
make smoke
```

打包产物：

```text
backend/dist/personal_blog
```

### 一键部署（推荐）

本地执行，自动完成：源码同步 -> 服务器构建/冒烟 -> systemd 服务重启 -> 健康检查：

```bash
SSHPASS=<服务器密码> ./scripts/deploy.sh   # 密码认证（需 sshpass）
./scripts/deploy.sh                        # 已配置 SSH 密钥
```

服务器 `.env` 仅在首次部署时自动生成（`APP_ENV=prod`、随机 `ADMIN_TOKEN_SECRET`），后续部署不会覆盖；每次部署会在服务器写入 `.deploy-commit` 记录版本基线。

手动分步部署见：

- `docs/一键部署平台文档.md`

## GitHub 笔记同步

Blog 登录后点击目录中的“同步文档”，拉取 `R-EchoByte/note` 默认分支的
全部 `.md`、`.markdown` 文档，保留仓库目录结构并渲染 Markdown。
同步仅限管理员；读取文档和附件也需要 Blog 登录。
失败时保留上一次成功结果，仓库中删除的文档会在下次成功同步后移除。

私有仓库需在服务器 `backend/.env` 设置 `GITHUB_TOKEN`：使用仅授权该仓库、
Contents 只读权限的 fine-grained token，配置后重启服务。不要把令牌写进前端。
服务器可用 `GITHUB_PROXY` 指定 GitHub 下载代理（仅影响笔记同步）。
`NOTES_DATA_DIR` 可指定笔记快照目录；打包部署默认保存在可执行文件旁的
`data/notes`，不会随 PyInstaller 临时目录清理而丢失。
仓库压缩包流式下载至磁盘临时文件，最大 512 MB；解压后总大小最大 2 GB。
校验成功后原子替换快照，下载失败不会覆盖已有文档。
笔记工作区采用 Obsidian 风格：文件树、当前文档页签、路径栏和阅读状态栏；
浅色/深色配色跟随系统，支持拖拽目录宽度与调节阅读字号。


## 软件商店

`/software` 提供精选推荐、最新上架、分类搜索与平台筛选；每个软件有独立
详情页 `/software/:softwareId`，区分官方渠道与本站文件，不展示虚构评分或下载量。
本站资源按软件标识聚合，一个软件可发布多个版本及不同系统、架构的文件。
详情页展示已填写的介绍、截图、授权、版本记录与文件校验值，并优先选择
当前系统；架构仍由用户确认。脚本支持复制下载命令与运行说明。
`/software/admin` 可新建软件、向已有软件追加安装包，以及编辑软件与版本资料；
软件图标和截图填写 http(s) 地址。新上传文件流式计算 SHA-256，已有文件与
下载直链保持不变；未记录校验值或版本的旧文件不会伪造相应信息。
软件资料对同组安装包同步，版本、平台和架构仅修改选中的文件。
打包运行时，上传文件与账号、资源元数据存放在可执行文件同级的 `data/`；
前端静态资源仍从打包解压目录读取，替换程序或重启不会清理上传数据。
商店首屏适配桌面、平板与手机；搜索框使用统一的整框焦点提示。
前端可在 `frontend/` 执行 `npx tsc --noEmit` 和 `npm run build` 验证；
账号改名、登录与删除的回归测试为 `tests.test_admin_auth_service`。
精选目录包含智能编程、通用智能体、智能工作流、本地智能体和智能体框架；
智能体条目集中维护于 `frontend/src/pages/software/agentCatalog.ts`，提供官方
使用或安装入口，说明账号与运行环境要求。已停更的历史项目会明确标注，
不进入精选推荐；不将在线服务或开发框架伪装为本站托管的安装包。
软件列表使用左图右文的紧凑目录与细分隔线，名称、简介、平台纵向对齐；品牌图标随站点自托管，来源及许可
见 `frontend/public/software-icons/LICENSE`。内置目录全部配备品牌图标；未填写图标的上传资源使用统一应用图形。
OMP（Oh My Pi）收录于智能编程分类，支持 `omp`、`oh-my-pi` 搜索并提供官方安装入口。
首页“物联网”、软件商店物联网条目及旧 `/iot` 地址均进入 `https://iot.resohub.top/login`，使用 ThingsBoard 创建项目仪表板、管理设备及控制执行器。EMQX 运维后台保留在 `/emqx/`，负责 MQTT 连接、认证和消息规则。两个平台使用独立账号；ThingsBoard 设备与仪表板按租户及客户权限分配。
原生项目仪表盘支持无需登录的公开分享链接。公开仪表盘中的设备须分配给公开客户；发布前确认该设备的遥测和属性适合公开。代理层限制公共用户只能读取，禁止获取设备凭据、修改数据或下发 RPC；已登录用户仍按原生权限管理自己的设备和仪表盘。私有设备的免登录控制使用独立的专属控制链接，不修改设备归属。
部署文件位于 `deploy/thingsboard/`，服务器运行目录为 `/opt/resohub-thingsboard`。PostgreSQL、平台数据与日志使用持久化卷，服务设置自动重启；维护命令为 `docker compose --project-directory /opt/resohub-thingsboard restart`。当前采用内存消息队列，重启期间未处理的队列消息不保证保留，已写入 PostgreSQL 的数据保留。
管理凭据和迁移后的设备标识仅保存在服务器 `/opt/resohub-thingsboard/credentials.json`（权限 600）；不写入网页或代码。`migrate_legacy.py` 迁移原项目、设备与历史数据，`configure_emqx.py` 创建或更新原生 HTTP 连接器和逐设备遥测规则。
原 EMQX 运维后台位于 `/emqx/`，运行目录为 `/opt/resohub-iot`；已有设备继续使用原凭据、`wss://resohub.top/mqtt` 或 `resohub.top:8883` 及 `iot/<设备用户名>/telemetry`。消息通过 EMQX 原生规则转发到 ThingsBoard，嵌套的 `sensors`、`actuators` 字段同时展开为仪表盘遥测键。新设备使用 `iot.resohub.top:8883`、设备访问令牌作为用户名、主题 `v1/devices/me/telemetry`；设备密码留空。
新设备控制使用 ThingsBoard 原生 RPC，需要设备实现对应 RPC 方法。旧工作台的命令与 ack 协议已退役；旧设备若需原生 RPC 控制，须按 ThingsBoard 协议接入。原 SQLite 数据保留为迁移来源，网站不再启动旧 MQTT 桥接或提供旧项目 API。
`deploy/thingsboard/nginx.conf` 安装到 OpenResty 的 `conf.d/thingsboard.conf`，`public-access.lua` 安装到站点 `proxy/thingsboard-public-access.lua`，保留现有 1Panel WAF。`deploy/emqx/nginx-iot.conf` 保留旧地址跳转与 EMQX 接入；`nginx-mqtt.stream` 按 TLS SNI 分流两个域名。平台 HTTP 8086、MQTT 1884 及 EMQX 内部端口仅监听回环地址。
`renew-certificate.sh` 负责平台子域名证书续期并重载 OpenResty；证书和密钥不入库。

## 影视浏览与播放

`/movies` 提供推荐展示、最近更新、分类导航和片名搜索，可按来源、分类、
更新时间与年份筛选；目录与选集均使用片源返回的实际数据。
父分类会包含其全部子分类；搜索仅展示片名包含搜索词的记录。目录响应短暂
缓存 30 秒，翻页按来源和影片标识去重，避免上游实时更新造成重复卡片。
默认目录并行请求分类与影片数据，上游等待最多 3 秒；慢源不会阻塞已成功
返回的来源；列表不展示片源故障横幅，重试入口位于列表底部。

播放器默认由服务器解析播放列表、浏览器直连视频分片，减少服务器带宽对
播放的限制；加载失败时自动切换兼容中转，也可在播放器下方手动切换。
支持选集、上一集／下一集、自动连播、本地进度记忆、倍速与画中画。
片库接入暴风、360、红牛、豪华、爱奇艺资源与麒麟六个第三方来源。
播放页可通过“查找同名片源”切换其他来源，不打断查询期间的播放；同名匹配
忽略空白及标点差异。切源优先匹配同名集数，播放进度按片源分别保存，版本
与时长可能不同。仅接入 HLS 播放线路，跳过外部播放网页。
进入播放页后自动在观看端短测同名片源的真实视频分片，按视频时长与估算
下载耗时的比值选源；测速期间暂停播放，最多 45 秒，可跳过或手动重测。
只有集数匹配且时长差异不超过 2%（至少容忍 30 秒）的版本才会自动切换，
切源保留原时间点并提示版本偏差。手动选择片源不会再次触发自动选源。
播放页的片源按钮与测速详情默认收起，可展开“片源设置”手动调整。
短测不足以保证全片流畅，供给低于 1 倍时会明确提示可能继续卡顿。
HLS 可提前缓冲 60～120 秒（受码率与下载速度影响），分片允许最多 30 秒传输，
续播直接从保存位置请求分片，避免先下载片头再跳转。
外部片源的可用性与速度受其服务及观看者网络影响，中转仍受服务器带宽限制。

## 当前状态

- 已完成：首页首屏、随机语录接口、前后端一体化打包部署
- 已接入：`systemd` 服务托管、`nginx` 反向代理模板
- 当前默认端口：`7869`
