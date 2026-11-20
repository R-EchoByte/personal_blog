type Props = {
  actionBusy: boolean;
  currentPassword: string;
  newUsername: string;
  newPassword: string;
  confirmPassword: string;
  onCurrentPasswordChange: (value: string) => void;
  onNewUsernameChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onSubmit: () => Promise<void>;
};

export function SoftwareAccountCredentialForm({
  actionBusy,
  currentPassword,
  newUsername,
  newPassword,
  confirmPassword,
  onCurrentPasswordChange,
  onNewUsernameChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
}: Props) {
  return (
    <form
      className="software-form"
      onSubmit={async (event) => {
        event.preventDefault();
        await onSubmit();
      }}
    >
      <div className="software-form-head">
        <h3>账号密码管理</h3>
        <p>旧密码不显示明文，系统只保存哈希。想改密码就老老实实先输当前密码。</p>
      </div>
      <div className="software-form-grid">
        <label>
          <span>当前密码</span>
          <input
            type="password"
            value={currentPassword}
            onChange={(event) => onCurrentPasswordChange(event.target.value)}
            required
          />
        </label>
        <label>
          <span>新账号</span>
          <input
            type="text"
            value={newUsername}
            onChange={(event) => onNewUsernameChange(event.target.value)}
            required
          />
        </label>
        <label className="is-full">
          <span>新密码</span>
          <input
            type="password"
            value={newPassword}
            minLength={8}
            onChange={(event) => onNewPasswordChange(event.target.value)}
            required
          />
        </label>
        <label className="is-full">
          <span>确认新密码</span>
          <input
            type="password"
            value={confirmPassword}
            minLength={8}
            onChange={(event) => onConfirmPasswordChange(event.target.value)}
            required
          />
        </label>
      </div>
      <div className="software-form-actions">
        <button
          type="submit"
          className="software-primary-btn"
          disabled={actionBusy}
        >
          {actionBusy ? "更新中..." : "更新当前账号"}
        </button>
      </div>
    </form>
  );
}
