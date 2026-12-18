import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { SoftwareAdminLoginModal } from "../software/SoftwareAdminLoginModal";
import { useBlogAdminGate } from "./useBlogAdminGate";

type Props = {
  children: React.ReactNode;
};

export function BlogLoginGate({ children }: Props) {
  const navigate = useNavigate();
  const gate = useBlogAdminGate();

  useEffect(() => {
    if (!gate.profile) return;
    gate.setLoginUsername(gate.profile.username);
  }, [gate.profile]);

  useEffect(() => {
    if (gate.allowed) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        navigate("/", { replace: true });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [gate.allowed, navigate]);

  if (gate.allowed) {
    return <>{children}</>;
  }

  return (
    <>
      <section className="blog-page blog-page-locked">
        <div className="blog-empty">
          {gate.authReady ? "Blog 仅超级管理员可访问。" : "正在验证管理员权限..."}
        </div>
      </section>
      {gate.authReady ? (
        <SoftwareAdminLoginModal
          title="登录 Blog 管理入口"
          copy="仅超级管理员可进入文章与笔记页。"
          errorMessage={gate.errorMessage}
          authBusy={gate.authBusy}
          username={gate.loginUsername}
          password={gate.loginPassword}
          submitLabel="进入 Blog"
          onClose={() => navigate("/", { replace: true })}
          onUsernameChange={(value) => {
            gate.clearFeedback();
            gate.setLoginUsername(value);
          }}
          onPasswordChange={(value) => {
            gate.clearFeedback();
            gate.setLoginPassword(value);
          }}
          onSubmit={async (username, password) => {
            await gate.handleLogin(username, password);
          }}
        />
      ) : null}
    </>
  );
}
