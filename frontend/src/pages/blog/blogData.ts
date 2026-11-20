export type BlogCollection = {
  id: string;
  name: string;
  summary: string;
  count: number;
  accent: string;
};

export type BlogNote = {
  id: string;
  collectionId: string;
  folder: string;
  title: string;
  summary: string;
  fileType: "md" | "pdf" | "image";
  fileName: string;
  fileSize: string;
  status: "草稿" | "整理中" | "已发布";
  updatedAt: string;
  readTime: string;
  tags: string[];
  outline: string[];
  tasks: Array<{ label: string; done: boolean }>;
  references: string[];
  content: string[];
  favorite?: boolean;
};

export const BLOG_COLLECTIONS: BlogCollection[] = [
  {
    id: "blog",
    name: "Blog",
    summary: "文章与笔记",
    count: 8,
    accent: "linear-gradient(135deg, #7c87ff 0%, #a27bff 100%)",
  },
  {
    id: "dev-notes",
    name: "开发笔记",
    summary: "代码、排障与架构沉淀",
    count: 14,
    accent: "linear-gradient(135deg, #33b0ff 0%, #4fe0c1 100%)",
  },
  {
    id: "deploy",
    name: "部署手册",
    summary: "运维、脚本与上线流程",
    count: 5,
    accent: "linear-gradient(135deg, #4cda8e 0%, #87ef70 100%)",
  },
  {
    id: "ideas",
    name: "灵感草稿",
    summary: "想法、专题和待写清单",
    count: 11,
    accent: "linear-gradient(135deg, #ff8e5a 0%, #ffc26f 100%)",
  },
];

export const BLOG_NOTES: BlogNote[] = [
  {
    id: "note-blog-obsidian",
    collectionId: "blog",
    folder: "产品设计/Blog 工作台",
    title: "Obsidian 风格文章工作台规划",
    summary: "把文章输出、草稿整理和知识库沉淀统一到一个工作区里。",
    fileType: "md",
    fileName: "obsidian-workspace-plan.md",
    fileSize: "28 KB",
    status: "整理中",
    updatedAt: "今天 09:40",
    readTime: "8 min",
    tags: ["Blog", "Obsidian", "交互设计"],
    outline: ["为什么要拆输入与输出", "栏目结构", "发布前检查"],
    tasks: [
      { label: "整理导航与目录层级", done: true },
      { label: "确定文章卡片与详情区交互", done: true },
      { label: "补充真实接口字段设计", done: false },
    ],
    references: ["个人知识库规划", "文章模板", "发布清单"],
    content: [
      "这个工作台的目标不是做一个在线 Markdown 编辑器，而是做一个面向长期写作和沉淀的文章中枢。",
      "左侧负责工作区切换，中间负责浏览和筛选，右侧只做当前内容聚焦，这样交互不会互相抢戏。",
      "后面接真实数据时，可以先从文章列表、标签和状态流转三条主线下手，别一上来就把协作、评论、历史版本全扔进来。",
    ],
    favorite: true,
  },
  {
    id: "note-blog-ai-tools",
    collectionId: "blog",
    folder: "专题策划/AI 工具",
    title: "AI 开发工具使用准则",
    summary: "记录 Claude Code、Codex 和 OpenCode 的常用工作流。",
    fileType: "md",
    fileName: "ai-tools-playbook.md",
    fileSize: "18 KB",
    status: "草稿",
    updatedAt: "昨天 22:15",
    readTime: "6 min",
    tags: ["AI工具", "工作流", "写作"],
    outline: ["定位差异", "使用边界", "输出模板"],
    tasks: [
      { label: "补充案例截图", done: false },
      { label: "统一术语", done: false },
      { label: "整理部署命令", done: true },
    ],
    references: ["Claude Code 配置", "Codex 使用记录"],
    content: [
      "这篇内容重点不是安装，而是不同工具在真实开发中的分工方式。",
      "需要强调什么时候该交给模型探索，什么时候必须自己先把边界条件想清楚。",
    ],
  },
  {
    id: "note-dev-auth",
    collectionId: "dev-notes",
    folder: "后端/FastAPI/Auth",
    title: "后台账号体系拆分记录",
    summary: "把认证服务按模型、存储、安全、编排四层拆开后的结构说明。",
    fileType: "md",
    fileName: "admin-auth-refactor.md",
    fileSize: "16 KB",
    status: "已发布",
    updatedAt: "今天 11:20",
    readTime: "5 min",
    tags: ["FastAPI", "重构", "Auth"],
    outline: ["原问题", "拆分方式", "测试补齐"],
    tasks: [
      { label: "列出旧文件职责问题", done: true },
      { label: "解释新模块边界", done: true },
      { label: "补异常路径测试", done: false },
    ],
    references: ["admin_auth_service.py", "测试计划"],
    content: [
      "之前的认证服务同时承担 token、密码哈希、账户仓库和业务编排，维护起来很拧巴。",
      "拆分后最明显的收益，是每次改动终于能落在明确文件里，而不是继续往一个全能服务里塞分支。",
    ],
    favorite: true,
  },
  {
    id: "note-dev-ui",
    collectionId: "dev-notes",
    folder: "前端/React/UI",
    title: "软件资源页筛选逻辑整理",
    summary: "记录资源页筛选、统计和详情预览拆分过程。",
    fileType: "image",
    fileName: "software-page-wireframe.png",
    fileSize: "1.8 MB",
    status: "整理中",
    updatedAt: "今天 08:10",
    readTime: "4 min",
    tags: ["React", "UI", "筛选"],
    outline: ["筛选输入", "组合数据", "组件拆分"],
    tasks: [
      { label: "抽离 hook", done: true },
      { label: "拆卡片与详情面板", done: true },
      { label: "补交互测试", done: false },
    ],
    references: ["SoftwarePage.tsx", "useSoftwareCatalog.ts"],
    content: [
      "资源页这种界面最怕展示逻辑、筛选逻辑、数据组装全写在一个组件里，后面加一点需求就涨一身刺。",
      "这次拆完之后，页面壳只负责拼装，筛选逻辑在 hook 里，视图组件只关心展示。",
    ],
  },
  {
    id: "note-deploy-make",
    collectionId: "deploy",
    folder: "上线流程/Ubuntu",
    title: "Ubuntu 一键打包发布流程",
    summary: "从前端构建到 PyInstaller 再到 systemd 的标准化步骤。",
    fileType: "pdf",
    fileName: "ubuntu-package-flow.pdf",
    fileSize: "2.4 MB",
    status: "已发布",
    updatedAt: "前天 19:00",
    readTime: "9 min",
    tags: ["部署", "Makefile", "PyInstaller"],
    outline: ["环境检查", "前后端构建", "服务安装"],
    tasks: [
      { label: "补充回滚说明", done: false },
      { label: "整理常见报错", done: true },
      { label: "统一文档命令", done: true },
    ],
    references: ["Makefile", "一键部署平台文档"],
    content: [
      "部署文档最怕写成口语聊天记录，真正上线时根本没人有耐心猜步骤。",
      "现在这份流程应该始终围绕 preflight、build、test、package、deploy 五段走，别发散。",
    ],
  },
  {
    id: "note-deploy-media",
    collectionId: "deploy",
    folder: "媒体方案/对象存储",
    title: "对象存储接入影视资源的最小方案",
    summary: "预算有限时，用 COS 承接视频和下载链路的落地思路。",
    fileType: "md",
    fileName: "cos-media-minimum-plan.md",
    fileSize: "22 KB",
    status: "草稿",
    updatedAt: "前天 15:10",
    readTime: "7 min",
    tags: ["COS", "CDN", "媒体"],
    outline: ["源站限制", "对象存储接入", "后续加速路线"],
    tasks: [
      { label: "补费用估算", done: true },
      { label: "补跨域配置截图", done: false },
      { label: "补 HLS 方案", done: false },
    ],
    references: ["腾讯云 COS", "影视网规划"],
    content: [
      "如果服务器只有 3M 带宽，就别妄想自己扛在线播放，老老实实把大文件甩给对象存储。",
      "页面和鉴权留在源站，媒体文件走存储，这是成本和体验最平衡的起步姿势。",
    ],
  },
  {
    id: "note-idea-writing",
    collectionId: "ideas",
    folder: "写作规划/栏目设计",
    title: "知识库文章栏目草案",
    summary: "规划写作栏目：开发记录、部署手册、工具评测、个人复盘。",
    fileType: "md",
    fileName: "knowledge-column-draft.md",
    fileSize: "9 KB",
    status: "草稿",
    updatedAt: "今天 07:20",
    readTime: "3 min",
    tags: ["栏目", "选题", "规划"],
    outline: ["栏目名", "受众", "更新频率"],
    tasks: [
      { label: "确定栏目边界", done: false },
      { label: "补示例文章", done: false },
      { label: "整理封面风格", done: false },
    ],
    references: ["年度目标", "Blog 首页"],
    content: [
      "别把所有内容都堆成一个博客标签页，那样久了只会像回收站。",
      "栏目设计先服务于你自己输出，不要先替读者脑补一堆并不存在的需求。",
    ],
  },
];
