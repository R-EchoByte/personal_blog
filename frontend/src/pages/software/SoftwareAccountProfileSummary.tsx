import { getAccountRoleLabel } from "./accountUtils";
import type { AdminAccount, AdminProfile } from "./types";

type Props = {
  adminProfile: AdminProfile;
  currentAccount: AdminAccount;
  createOnly: boolean;
  isSystemAccount: boolean;
  showCredentialForm: boolean;
  showAccountForm: boolean;
  message: string;
  onToggleCredentialForm: () => void;
  onToggleAccountForm: () => void;
};

export function SoftwareAccountProfileSummary({
  adminProfile,
  currentAccount,
  createOnly,
  isSystemAccount,
  showCredentialForm,
  showAccountForm,
  message,
  onToggleCredentialForm,
  onToggleAccountForm,
}: Props) {
  return (
    <div className="software-admin-profile">
      <span className="software-admin-badge">已登录</span>
      <strong>{adminProfile.username}</strong>
      <p>{adminProfile.can_manage_accounts ? "当前为管理员账号。" : "当前为普通用户账号。"}</p>
      <div className="software-account-overview">
        <article className="software-account-overview-card">
          <span>当前账号</span>
          <strong>{currentAccount.username}</strong>
        </article>
        <article className="software-account-overview-card">
          <span>当前权限</span>
          <strong>{getAccountRoleLabel(currentAccount.role)}</strong>
        </article>
        <article className="software-account-overview-card">
          <span>上传文件</span>
          <strong>{currentAccount.resource_count}</strong>
        </article>
        <article className="software-account-overview-card">
          <span>密码状态</span>
          <strong>已加密存储</strong>
        </article>
      </div>
      <div className="software-card-actions">
        {!createOnly ? (
          <button
            type="button"
            className="software-primary-btn"
            onClick={onToggleCredentialForm}
            disabled={isSystemAccount}
          >
            {isSystemAccount
              ? "系统账号请到账号列表修改"
              : showCredentialForm
                ? "收起修改密码"
                : "修改密码"}
          </button>
        ) : null}
        {!createOnly && adminProfile.can_manage_accounts ? (
          <button
            type="button"
            className="software-muted-btn"
            onClick={onToggleAccountForm}
          >
            {showAccountForm ? "收起账号列表" : "展开账号列表"}
          </button>
        ) : null}
      </div>
      {message ? (
        <p className="software-inline-tip software-inline-tip-info">{message}</p>
      ) : isSystemAccount ? (
        <p className="software-inline-tip software-inline-tip-info">
          当前登录的是系统管理员；若需改系统账号或密码，请用普通管理员在账号列表中编辑。
        </p>
      ) : null}
    </div>
  );
}
