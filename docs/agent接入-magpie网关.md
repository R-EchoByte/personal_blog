# Agent 接入 magpie 网关 — 快速接入文档

> 网关地址:**`https://magpie.resohub.top/gw`** · OpenAI / Anthropic / Responses 三种 API 兼容 · 按人发 key 控权限

## 一、管理员准备（一次性）

```bash
# 服务器上执行(docker exec magpie):
docker exec magpie /magpie gateway-key add 张三            # 永久 key
docker exec magpie /magpie gateway-key issue --ttl 720h --name 李四   # 30天临时 key
# 限制（可选）:
docker exec magpie /magpie gateway-key models  <id> devin/*          # 只许 devin 模型
docker exec magpie /magpie gateway-key limit   <id> day --tokens 1000000
docker exec magpie /magpie gateway-key concurrency <id> 3
docker exec magpie /magpie gateway-key remove  <id>                  # 回收
```

拿到 `sk-magpie-key-...` 发给对应的人。

## 二、连接参数（所有工具通用）

| 字段 | 值 |
|---|---|
| **Base URL** | `https://magpie.resohub.top/gw` |
| **API Key** | `sk-magpie-key-...` |
| **认证头** | `Authorization: Bearer <key>` （Anthropic 工具自动转 `x-api-key`） |

可用模型（`/v1/models` 可查实时列表）：

```
devin/swe-2 · devin/deepseek-v4-flash · devin/claude-fable-5-1 · devin/claude-fable-5-2 · devin/gpt-6-astra
workbuddy/glm-5.3 · workbuddy/glm-5.3-flash · workbuddy/deepseek-v4-pro · workbuddy/deepseek-v4.1-flash
workbuddy/kimi-k3-1 · workbuddy/kimi-k3.1-pro · workbuddy/mimo-v2.6-pro
```

## 三、各工具接入

### Claude Code

magpie 支持 Anthropic `/v1/messages` 原生格式:

```bash
export ANTHROPIC_BASE_URL="https://magpie.resohub.top/gw"
export ANTHROPIC_AUTH_TOKEN="sk-magpie-key-..."
export ANTHROPIC_MODEL="devin/claude-fable-5-1"   # 或任意 magpie 模型 id
claude
```

Windows PowerShell:

```powershell
$env:ANTHROPIC_BASE_URL="https://magpie.resohub.top/gw"
$env:ANTHROPIC_AUTH_TOKEN="sk-magpie-key-..."
$env:ANTHROPIC_MODEL="devin/claude-fable-5-1"
```

> 若 `ANTHROPIC_AUTH_TOKEN` 不生效，改用 `ANTHROPIC_API_KEY`。

### OpenAI Codex CLI

`~/.codex/config.toml`:

```toml
model_provider = "magpie"
model = "devin/swe-2"

[model_providers.magpie]
name = "Magpie"
base_url = "https://magpie.resohub.top/gw/v1"
env_key = "MAGPIE_API_KEY"
wire_api = "responses"      # magpie 支持 /v1/responses; 不行则改 "chat"
```

```bash
export MAGPIE_API_KEY="sk-magpie-key-..."
codex
```

### Gemini CLI

Gemini 官方只走 Google 协议,**用它的 OpenAI 兼容模式**或经 LiteLLM 中转。最简单 — 直接当 OpenAI 兼容端点（新版 Gemini CLI 支持自定义）:

```bash
export OPENAI_BASE_URL="https://magpie.resohub.top/gw/v1"
export OPENAI_API_KEY="sk-magpie-key-..."
gemini --model devin/swe-2
```

> 不支持时用 [LiteLLM proxy](https://docs.litellm.ai/docs/proxy/quick_start): `litellm --model openai/devin/swe-2 --api_base https://magpie.resohub.top/gw/v1 --api_key <key>`,Gemini CLI 再指 LiteLLM。

### OpenCode (`opencode`)

`~/.config/opencode/opencode.json` 或项目 `.opencode/opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "magpie": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Magpie",
      "options": {
        "baseURL": "https://magpie.resohub.top/gw/v1",
        "apiKey": "{env:MAGPIE_API_KEY}"
      },
      "models": {
        "devin/swe-2": { "name": "SWE-2" },
        "devin/deepseek-v4-flash": { "name": "DeepSeek V4 Flash" }
      }
    }
  },
  "model": "magpie/devin/swe-2"
}
```

### omp (本工具)

编辑 `~/.omp/agent/models.yml`,在 `providers:` 下追加:

```yaml
providers:
  resohub-magpie:
    api: openai-responses
    auth: apiKey
    apiKey: sk-magpie-key-...
    baseUrl: https://magpie.resohub.top/gw/v1
    models:
      - api: openai-responses
        id: devin/swe-2
        contextWindow: 262000
        maxTokens: 128000
        reasoning: true
        input: [text, image]
      - api: openai-responses
        id: devin/deepseek-v4-flash
        contextWindow: 1048576
        maxTokens: 384000
        reasoning: true
      - api: openai-responses
        id: workbuddy/glm-5.3
        contextWindow: 1000000
        maxTokens: 64000
        reasoning: true
```

使用:

```bash
omp --model resohub-magpie/devin/swe-2          # 单次
omp models resohub-magpie                      # 验证识别
# 固定角色 - config.yml: modelRoles.task: resohub-magpie/devin/deepseek-v4-flash
```

### pi / 任意 OpenAI 兼容工具

```bash
export OPENAI_BASE_URL="https://magpie.resohub.top/gw/v1"
export OPENAI_API_KEY="sk-magpie-key-..."
# 模型名直接填: devin/swe-2, workbuddy/glm-5.3 ...
```

## 四、验证

```bash
# 模型列表
curl https://magpie.resohub.top/gw/v1/models \
  -H "Authorization: Bearer <key>"

# 对话
curl https://magpie.resohub.top/gw/v1/chat/completions \
  -H "Authorization: Bearer <key>" -H "Content-Type: application/json" \
  -d '{"model":"devin/swe-2","messages":[{"role":"user","content":"hi"}]}'
```

## 五、常见问题

| 现象 | 原因 / 解法 |
|---|---|
| 401 `no API key was sent` | 没带 `Authorization: Bearer <key>` 或 key 错 |
| 连接超时 / 拒绝 | 用 `https://magpie.resohub.top/gw`,**不是** `:3425`(仅内网) |
| 模型 `xxx` 404 | key 被限了 `gateway-key models`;或 id 写错(看 `/v1/models`) |
| 响应慢 | 走代理出口,首 token 略慢正常;限了 `concurrency` 会排队 |
| 想看用量 | `docker exec magpie /magpie usage --account <key名>` |

---

**一句话:** Base URL `https://magpie.resohub.top/gw` + `Authorization: Bearer sk-magpie-key-...`,OpenAI/Anthropic 协议都通,模型 id 用 `devin/xxx` 或 `workbuddy/xxx`。
