import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const MOBILE_BREAKPOINT = 760;
const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 280;
const MAX_WIDTH = 520;

function getViewportWidth() {
  return typeof window === "undefined" ? 0 : window.innerWidth;
}

export function useResizableSidebar() {
  const pageRef = useRef<HTMLElement | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_WIDTH);
  const [viewportWidth, setViewportWidth] = useState(getViewportWidth);

  useEffect(() => {
    const handlePointerUp = () => {
      document.body.classList.remove("blog-resizing");
    };
    const handleResize = () => {
      setViewportWidth(getViewportWidth());
    };

    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("resize", handleResize);
      document.body.classList.remove("blog-resizing");
    };
  }, []);

  const handleResizeStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (window.innerWidth <= MOBILE_BREAKPOINT) return;
    const pageElement = pageRef.current;
    if (!pageElement) return;

    const pageBounds = pageElement.getBoundingClientRect();
    const maxWidth = Math.min(MAX_WIDTH, pageBounds.width * 0.5);

    document.body.classList.add("blog-resizing");

    const updateSidebarWidth = (clientX: number) => {
      const nextWidth = clientX - pageBounds.left;
      setSidebarWidth(Math.max(MIN_WIDTH, Math.min(maxWidth, nextWidth)));
    };

    updateSidebarWidth(event.clientX);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      updateSidebarWidth(moveEvent.clientX);
    };

    const handlePointerUp = () => {
      document.body.classList.remove("blog-resizing");
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  };

  return {
    pageRef,
    sidebarWidth,
    isDesktop: viewportWidth > MOBILE_BREAKPOINT,
    handleResizeStart,
  };
}
