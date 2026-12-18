# 智能家居项目操作

EMQX 入口：https://resohub.top/emqx/ 。管理 MQTT 认证、主题权限和消息规则。
ThingsBoard 入口：https://iot.resohub.top/login 。创建仪表板、添加设备、控制执行器和分享项目。
两者账号独立；平台账号为 `rxw@resohub.top`，密码不写入本文。

## 查看和控制已有演示

1. 登录 ThingsBoard，进入左侧“仪表板”，打开“智能家居 · 模拟演示”。
2. 点击“灯控操作”中的开关。组件发送 RPC `setState`，参数为布尔值；原生开关使用单向请求。
3. “上报状态”卡片显示设备回传的 `relay`，不是按钮的本地状态。离线、超时或失败不表示执行成功。
4. 原生公开分享页只读。私有设备需要登录有权限的账号，或使用单独授权的专属控制链接。
5. 演示灯控由 `resohub-home-relay.service` 持续运行，明确为模拟设备，不控制实体灯具。

## 手动创建项目和设备

1. 用项目所属租户账号登录，进入“实体 → 设备 → 添加设备”。例如添加“客厅温湿度传感器”和“客厅灯控”。
2. 在设备详情的“凭据／检查连接”中取得该设备的访问令牌。每台设备使用独立令牌。
3. 新设备直接连接 `iot.resohub.top:8883`，启用 TLS 并校验证书；用户名为设备令牌，密码留空。
4. 向 `v1/devices/me/telemetry` 上报 JSON，例如 `{"temperature":26.8,"humidity":55.4}` 或 `{"relay":false}`。
5. 在设备“最新遥测”中确认数据已到达，再进入“仪表板 → 添加仪表板”，输入项目名。
6. 编辑仪表板，添加实体别名，过滤器选择该项目的设备。添加数值卡、历史曲线和设备表，数据源选择对应别名；键名与设备上报一致。
7. 每个仪表板是一个项目的展示入口，不是独立权限边界。需要隔离不同用户时，应使用独立租户，或将设备和仪表板分配给不同客户；不要给普通项目用户租户管理员账号。

## 添加可执行的灯控开关

1. 实体设备或网关必须实现 RPC；只上报 `relay` 不足以实现控制。
2. 设备订阅 `v1/devices/me/rpc/request/+`，收到 `{"method":"setState","params":true}` 后执行真实动作。
3. 设备向 `v1/devices/me/rpc/response/<requestId>` 回复执行后的布尔状态，并向遥测主题上报实际 `{"relay":true}`。
4. 编辑仪表板，添加“控制组件 → Single Switch”，目标设备选择灯控。
5. 初始状态选择“获取时间序列”，键 `relay`；开启和关闭操作均选择“执行 RPC”，方法 `setState`，参数分别为布尔 `true` 和 `false`，超时 5 秒。原生开关发送单向 RPC，HTTP 200 不等于硬件执行成功，应以独立状态卡的设备回报为准。
6. 另外添加读取 `relay` 的状态卡，作为设备执行结果的确认。RPC 响应及状态回报只代表设备实现的确认逻辑；实体设备应在硬件动作完成后回复。
7. 已有 EMQX 设备的 HTTP 遥测转发不包含 RPC 下行。如果保持 EMQX 接入，需另行实现相应下行协议；这里的模拟执行器直接使用 ThingsBoard 原生 MQTT RPC。

## 链接访问与用户权限

- 私有访问：用户登录后，从“仪表板”打开所属项目，复制浏览器当前地址。接收方仍须登录有权限的账号；知道 UUID 不等于获得权限。
- 指定客户访问：创建客户及客户用户，将该客户的设备和仪表板分配给它，再用该用户登录验证。不要将其他客户的设备加入它的实体别名。
- 公开只读：在设备列表将要公开的设备设为公开／分配给公开客户；在仪表板列表的操作菜单设为公开，复制平台生成的公开链接。用无痕窗口验证无需登录能看到指定展示。
- 公开链接不提供用户身份验证，任何持有链接的人都能查看。发布设备后，它的遥测和属性也会公开；不要发布含敏感数据的设备。同一租户的公开项目共享公开客户，不构成彼此的隔离边界。
- 本站代理阻止公共用户读取设备凭据、修改配置及下发 RPC。私有设备控制需要登录有权限的账号，或使用专属控制链接。

## 模拟器部署和维护

服务器目录 `/opt/resohub-thingsboard`。创建独立 Python 虚拟环境 `relay-venv`，安装 `requirements-relay.txt`，将 `home-relay.service` 安装为 `/etc/systemd/system/resohub-home-relay.service` 后启用。
模拟器从仅 root 可读的 `credentials.json` 读取 `devices.demo_home_light_relay.access_token`，状态保存于 `home-relay-state.json`；不在代码中保存令牌。

查看：`systemctl status resohub-home-relay`；日志：`journalctl -u resohub-home-relay -n 30`。
重启：`systemctl restart resohub-home-relay`；停止模拟：`systemctl stop resohub-home-relay`。

## 独立客户验收项目

“智能家居验收客户”使用客户用户账号 `home.customer@resohub.top`，设备和仪表板均分配给该客户，不分配给 Public。密码仅保存在服务器凭据文件并单独交付。
客户通过“仪表板”打开“验收客户 · 智能家居（模拟）”，传感器数据为模拟 MQTT 上报，灯控由 `resohub-customer-home-relay.service` 持续响应。传感器测试完成后断开，保留最后上报值。
安装 `customer-home-relay.service` 时使用独立服务名和状态文件。模拟器支持环境变量 `HOME_RELAY_DEVICE_KEY` 选择凭据文件中的设备键，`HOME_RELAY_STATE_FILE` 选择独立状态文件；默认配置仍用于原家居演示。
客户专属链接需要客户登录，不能用公开链接绕过登录。可从管理员的“客户 → 管理用户”重新设置密码或管理客户账号。

## 专属免登录控制链接

网站 `/iot-control#访问凭证` 是受限的客户控制页。访问凭证使用高强度随机值，放在 URL 片段中；页面只通过 Authorization 请求头发送给控制 API，不把平台账号密码或 ThingsBoard JWT 发送给浏览器。
服务器 `control-shares.json` 中每条授权仅列出该项目允许查看的设备、遥测键和可控制的灯控。只支持固定的 `setState` 布尔指令，设备双向 RPC 确认后才提示操作成功。其他设备、账号设置及任意平台 API 不对链接访客开放。
授权文件只允许 root 读取，保存 SHA-256 凭证摘要和独立客户服务账号。`iot-control-shares.conf` 为网站服务设置 `IOT_CONTROL_SHARES_FILE`。每个请求重新核对授权是否启用，将对应条目的 `enabled` 改为 `false` 即立即撤销，包含已打开页面的后续操作。
当前有效链接单独保存在服务器 `/opt/resohub-thingsboard/customer-control-link.txt`，不提交代码。转发链接意味着转交该项目的查看和灯控权限。设备未连接、RPC 超时或未返回正确确认时，页面会显示失败，不修改设备遥测来模拟成功。
前端会话只在当前标签页保存访问凭证，支持刷新。回归检查为 `tests.test_iot_control_api`；实际交付还需要无痕窗口验证页面数据、灯控动作及撤销后拒绝访问。
灯控使用单个“开／关”按钮，显示设备最新上报状态；点击切换到相反状态。请求未完成或没有有效上报时禁用，避免重复操作或误判未知状态。

