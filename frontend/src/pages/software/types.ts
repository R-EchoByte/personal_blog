export type ToolCategory = "全部" | "系统" | "开发" | "运维" | "网络" | "效率" | "影音"
  | "智能编程" | "通用智能体" | "智能工作流" | "本地智能体" | "智能体框架" | "物联网";
export type ToolPlatform = "Windows" | "Linux" | "macOS" | "Web";

export type ToolItem = {
  id: string;
  name: string;
  summary: string;
  category: ToolCategory;
  platforms: ToolPlatform[];
  tags: string[];
  note: string;
  detailUrl: string;
  downloadUrl: string;
  serviceUrl?: string;
};


export type PublishedResource = {
  id: string;
  name: string;
  summary: string;
  category: string;
  platforms: string[];
  tags: string[];
  note: string;
  file_name: string;
  content_type: string;
  file_size: number;
  kind: "script" | "tool";
  download_url: string;
  root_url: string | null;
  wget_command: string | null;
  owner_username: string;
  created_at: string;
  software_id: string;
  version: string;
  architecture: string;
  developer: string;
  homepage_url: string;
  license: string;
  description: string;
  icon_url: string;
  screenshots: string[];
  changelog: string;
  featured: boolean;
  sha256: string;
  updated_at: string | null;
};

export type AdminProfile = {
  username: string;
  role: "system" | "admin" | "user";
  authenticated: boolean;
  can_manage_accounts: boolean;
  can_view_all_resources: boolean;
};

export type AdminAccount = {
  username: string;
  role: "system" | "admin" | "user";
  is_current: boolean;
  resource_count: number;
};

export type AdminAccountUpdatePayload = {
  newUsername?: string;
  newPassword?: string;
  newRole?: "admin" | "user";
};

export type AdminLoginResponse = {
  access_token: string;
  token_type: string;
  expires_at: string;
  username: string;
  role: "system" | "admin" | "user";
};
