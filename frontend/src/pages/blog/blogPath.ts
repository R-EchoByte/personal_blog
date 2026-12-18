export function normalizeRepoPath(path: string): string | null {
  const parts: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join("/");
}

/**
 * Resolve a Markdown link/image target against the note's folder.
 * Returns a repository-relative POSIX path, or null when the target is
 * external (scheme, protocol-relative) or a bare in-page anchor.
 */
export function resolveRepoPath(fromFolder: string, href: string): string | null {
  if (!href) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
  if (href.startsWith("//") || href.startsWith("#")) return null;

  let target = href.trim();
  try {
    target = decodeURIComponent(target);
  } catch {
    // keep the raw value when it is not percent-encoded
  }

  const hashIndex = target.indexOf("#");
  if (hashIndex >= 0) target = target.slice(0, hashIndex);
  const queryIndex = target.indexOf("?");
  if (queryIndex >= 0) target = target.slice(0, queryIndex);
  if (!target) return null;

  if (target.startsWith("/")) return normalizeRepoPath(target.slice(1));
  return normalizeRepoPath(fromFolder ? `${fromFolder}/${target}` : target);
}
