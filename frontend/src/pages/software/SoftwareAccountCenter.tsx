import { useEffect, useMemo, useState } from "react";

import { SoftwareAccountCredentialForm } from "./SoftwareAccountCredentialForm";
import { SoftwareAccountCreateForm } from "./SoftwareAccountCreateForm";
import { SoftwareAccountListPanel } from "./SoftwareAccountListPanel";
import { SoftwareAccountProfileSummary } from "./SoftwareAccountProfileSummary";
import { useTimedMessage } from "./accountUtils";
import type {
  AdminAccount,
  AdminAccountUpdatePayload,
  AdminProfile,
} from "./types";

type Props = {
  adminAccounts: AdminAccount[];
  adminProfile: AdminProfile;
  actionBusy: boolean;
  defaultAccountFormOpen?: boolean;
  createOnly?: boolean;
  onCredentialUpdate: (
    currentPassword: string,
    newUsername: string,
    newPassword: string,
  ) => Promise<boolean>;
  onCreateAdminAccount: (
    username: string,
    password: string,
    role: "admin" | "user",
  ) => Promise<boolean>;
  onUpdateAccount: (
    username: string,
    payload: AdminAccountUpdatePayload,
  ) => Promise<boolean>;
  onDeleteAdminAccount: (username: string) => Promise<boolean>;
};

export function SoftwareAccountCenter({
  adminAccounts,
  adminProfile,
  actionBusy,
  defaultAccountFormOpen = false,
  createOnly = false,
  onCredentialUpdate,
  onCreateAdminAccount,
  onUpdateAccount,
  onDeleteAdminAccount,
}: Props) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState(adminProfile.username);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCredentialForm, setShowCredentialForm] = useState(false);
  const [showAccountForm, setShowAccountForm] = useState(defaultAccountFormOpen);
  const { message, showMessage, clearMessage } = useTimedMessage();

  const currentAccount = useMemo(
    () =>
      adminAccounts.find((account) => account.is_current) ??
      adminAccounts.find((account) => account.username === adminProfile.username) ?? {
        username: adminProfile.username,
        role: adminProfile.role,
        is_current: true,
        resource_count: 0,
      },
    [adminAccounts, adminProfile],
  );
  const isSystemAccount = currentAccount.role === "system";
  const allowAccountCreation = adminProfile.can_manage_accounts;

  useEffect(() => {
    setNewUsername(adminProfile.username);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowAccountForm(defaultAccountFormOpen && adminProfile.can_manage_accounts);
    clearMessage();
  }, [adminProfile, defaultAccountFormOpen]);

  const toggleCredentialForm = () => {
    if (createOnly) return;
    setShowCredentialForm((previous) => {
      const next = !previous;
      if (next) {
        setShowAccountForm(false);
        showMessage(
          isSystemAccount
            ? "当前登录的是系统管理员；若要修改系统账号本身，建议用普通管理员在账号列表里操作。"
            : "密码管理已展开，修改前必须先验证当前密码。",
        );
      } else {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        clearMessage();
      }
      return next;
    });
  };

  const toggleAccountForm = () => {
    if (createOnly) return;
    setShowAccountForm((previous) => {
      const next = !previous;
      if (next) {
        setShowCredentialForm(false);
        showMessage("账号中心已展开，现在可以新增、改权、删账号。");
      } else {
        clearMessage();
      }
      return next;
    });
  };

  const handleCredentialSubmit = async () => {
    const trimmedUsername = newUsername.trim() || adminProfile.username;
    if (currentPassword.trim().length < 8) {
      showMessage("当前密码至少 8 位。");
      return;
    }
    if (newPassword.trim().length < 8) {
      showMessage("新密码至少 8 位，`123456` 这种别再试了。");
      return;
    }
    if (newPassword !== confirmPassword) {
      showMessage("两次输入的新密码不一致。");
      return;
    }
    const updated = await onCredentialUpdate(
      currentPassword,
      trimmedUsername,
      newPassword,
    );
    if (!updated) {
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCredentialForm(false);
    clearMessage();
  };

  return (
    <section className="software-account-center">
      <div className="software-panel-head">
        <div>
          <p className="software-panel-kicker">Account Center</p>
          <h2>{createOnly ? "创建账号" : "账号管理"}</h2>
        </div>
      </div>

      <SoftwareAccountProfileSummary
        adminProfile={adminProfile}
        currentAccount={currentAccount}
        createOnly={createOnly}
        isSystemAccount={isSystemAccount}
        showCredentialForm={showCredentialForm}
        showAccountForm={showAccountForm}
        message={message}
        onToggleCredentialForm={toggleCredentialForm}
        onToggleAccountForm={toggleAccountForm}
      />

      {showCredentialForm && !createOnly ? (
        <SoftwareAccountCredentialForm
          actionBusy={actionBusy}
          currentPassword={currentPassword}
          newUsername={newUsername}
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          onCurrentPasswordChange={setCurrentPassword}
          onNewUsernameChange={setNewUsername}
          onNewPasswordChange={setNewPassword}
          onConfirmPasswordChange={setConfirmPassword}
          onSubmit={handleCredentialSubmit}
        />
      ) : null}

      {showAccountForm && !createOnly && adminProfile.can_manage_accounts ? (
        <section className="software-form">
          <div className="software-form-head">
            <h3>账号总览</h3>
            <p>这里集中处理账号、角色、资源数量和密码重置。旧密码不会显示明文。</p>
          </div>

          <SoftwareAccountCreateForm
            actionBusy={actionBusy}
            allowAccountCreation={allowAccountCreation}
            onCreateAdminAccount={onCreateAdminAccount}
          />
        </section>
      ) : null}

      {createOnly ? (
        <section className="software-account-create-layout">
          <div className="software-account-create-main">
            <SoftwareAccountCreateForm
              actionBusy={actionBusy}
              allowAccountCreation={allowAccountCreation}
              createOnly
              onCreateAdminAccount={onCreateAdminAccount}
            />
          </div>
          <SoftwareAccountListPanel
            accounts={adminAccounts}
            actionBusy={actionBusy}
            currentUsername={adminProfile.username}
            onUpdateAccount={onUpdateAccount}
            onDeleteAdminAccount={onDeleteAdminAccount}
          />
        </section>
      ) : null}
    </section>
  );
}
