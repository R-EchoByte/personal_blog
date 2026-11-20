import { type ReactNode, useEffect, useRef, useState } from "react";

type Props = {
  title: string;
  copy: string;
  errorMessage: string;
  authBusy: boolean;
  username: string;
  password: string;
  submitLabel: string;
  onClose: () => void;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (username: string, password: string) => Promise<void>;
  footer?: ReactNode;
};

export function SoftwareAdminLoginModal({
  title,
  copy,
  errorMessage,
  authBusy,
  username,
  password,
  submitLabel,
  onClose,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
  footer,
}: Props) {
  const loginUsernameRef = useRef<HTMLInputElement | null>(null);
  const loginPasswordRef = useRef<HTMLInputElement | null>(null);
  const [validationMessage, setValidationMessage] = useState("");

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => {
      loginUsernameRef.current?.focus();
    }, 0);

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (loginUsernameRef.current && loginUsernameRef.current.value !== username) {
      loginUsernameRef.current.value = username;
    }
  }, [username]);

  useEffect(() => {
    if (loginPasswordRef.current && loginPasswordRef.current.value !== password) {
      loginPasswordRef.current.value = password;
    }
  }, [password]);

  useEffect(() => {
    if (validationMessage) {
      setValidationMessage("");
    }
  }, [username, password]);

  const formMessage = errorMessage || validationMessage;

  return (
    <div className="software-admin-login-modal" role="dialog" aria-modal="true">
      <div className="software-admin-login-card">
        <div className="software-admin-login-head">
          <p className="software-admin-kicker">Admin Access</p>
          <button
            type="button"
            className="software-admin-login-close"
            onClick={onClose}
            aria-label="关闭登录窗口"
          >
            ×
          </button>
        </div>
        <h2>{title}</h2>
        <p className="software-admin-login-copy">{copy}</p>
        {formMessage ? (
          <div className="software-admin-login-error" role="alert">
            {formMessage}
          </div>
        ) : null}
        <form
          className="software-admin-login-form"
          name="admin-login"
          method="post"
          action="/api/v1/admin/login"
          autoComplete="on"
          onSubmit={async (event) => {
            event.preventDefault();
            const nextUsername = loginUsernameRef.current?.value.trim() ?? "";
            const nextPassword = loginPasswordRef.current?.value ?? "";
            onUsernameChange(nextUsername);
            onPasswordChange(nextPassword);
            if (!nextUsername) {
              setValidationMessage("请输入账号");
              loginUsernameRef.current?.focus();
              return;
            }
            if (!nextPassword) {
              setValidationMessage("请输入密码");
              loginPasswordRef.current?.focus();
              return;
            }
            await onSubmit(nextUsername, nextPassword);
          }}
        >
          <label className="software-admin-login-field">
            <span>账号</span>
            <input
              id="username"
              ref={loginUsernameRef}
              type="text"
              name="username"
              defaultValue={username}
              onInput={(event) =>
                onUsernameChange((event.target as HTMLInputElement).value)
              }
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="请输入账号"
              aria-invalid={Boolean(formMessage)}
            />
          </label>
          <label className="software-admin-login-field">
            <span>密码</span>
            <input
              id="password"
              ref={loginPasswordRef}
              type="password"
              name="password"
              defaultValue={password}
              onInput={(event) =>
                onPasswordChange((event.target as HTMLInputElement).value)
              }
              autoComplete="current-password"
              placeholder="请输入密码"
              aria-invalid={Boolean(formMessage)}
            />
          </label>
          <button
            type="submit"
            className="software-admin-login-submit"
            disabled={authBusy}
          >
            {authBusy ? "登录中..." : submitLabel}
          </button>
        </form>
        {footer}
      </div>
    </div>
  );
}
