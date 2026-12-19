import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { SoftwareAdminLoginModal } from "./software/SoftwareAdminLoginModal";
import "./SoftwareAdminPage.css";
import "./AiToolsPage.css";

const MAGPIE_URL = "https://magpie.resohub.top/?k=1fad061a9b9b8ed6c9d32e63fb9f1f1e";
const MAGPIE_USERNAME = "rxw";
const MAGPIE_PASSWORD = "QC@12345Qwert";
// 服务端资源紧张，中转站暂停开放；恢复时改回 true
const AI_TOOLS_AVAILABLE = false;
export default function AiToolsPage() {
  const navigate = useNavigate();
  const [loginOpen, setLoginOpen] = useState(true);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        navigate("/", { replace: true });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigate]);

  useEffect(() => {
    if (AI_TOOLS_AVAILABLE && !loginOpen && !errorMessage) {
      // 弹窗已关闭且验证通过，执行导航
      window.location.href = MAGPIE_URL;
    }
  }, [loginOpen, errorMessage]);
  const handleLogin = (username: string, password: string) => {
    setAuthBusy(true);
    setErrorMessage("");
    if (
      username.trim() === MAGPIE_USERNAME &&
      password === MAGPIE_PASSWORD
    ) {
      // 关闭弹窗后由 useEffect 执行导航，脱离事件处理上下文
      setLoginOpen(false);
      setAuthBusy(false);
      return Promise.resolve();
    }
    setErrorMessage("账号或密码错误");
    setAuthBusy(false);
    return Promise.resolve();
  };

  return (
    <section className="aihub-page">
      <main className="aihub-main">
        <div className="aihub-locked-note">
          AI 中转站仅授权用户可访问。
        </div>
      </main>

      {AI_TOOLS_AVAILABLE ? (
        loginOpen ? (
          <SoftwareAdminLoginModal
            title="登录 AI 中转站"
            copy="请输入中转站账号与密码，验证通过后进入。"
            errorMessage={errorMessage}
            authBusy={authBusy}
            username={loginUsername}
            password={loginPassword}
            submitLabel="进入中转站"
            onClose={() => navigate("/", { replace: true })}
            onUsernameChange={(value) => {
              setErrorMessage("");
              setLoginUsername(value);
            }}
            onPasswordChange={(value) => {
              setErrorMessage("");
              setLoginPassword(value);
            }}
            onSubmit={handleLogin}
          />
        ) : null
      ) : (
        <div className="aihub-paused-card" role="status">
          <h1>AI 中转站 · 暂未开放</h1>
          <p>服务正在升级维护，开放时间另行通知。</p>
          <button type="button" onClick={() => navigate("/", { replace: true })}>
            返回首页
          </button>
        </div>
      )}
    </section>
  );
}
