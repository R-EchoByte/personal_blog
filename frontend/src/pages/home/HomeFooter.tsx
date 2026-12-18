type HomeFooterProps = {
  copyright: string;
  icp: string;
};

export function HomeFooter({ copyright, icp }: HomeFooterProps) {
  return (
    <footer className="landing-footer">
      <span className="footer-label">{copyright}</span>
      <span className="footer-divider" aria-hidden="true">
        ·
      </span>
      <a
        className="footer-icp"
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noreferrer noopener"
      >
        {icp}
      </a>
    </footer>
  );
}
