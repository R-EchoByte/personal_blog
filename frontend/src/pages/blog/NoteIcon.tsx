type NoteIconProps = {
  name: "file" | "folder" | "chevron" | "sync" | "home" | "vault";
};

const paths: Record<NoteIconProps["name"], string> = {
  file: "M9 3H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V10L9 3Zm0 0v7h7M7 13h6",
  folder: "M3 6V5a1 1 0 0 1 1-1h4l2 2h6a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6Z",
  chevron: "m5 8 5 5 5-5",
  sync: "M16 7a6 6 0 0 0-10-2L3 8m0-5v5h5M4 13a6 6 0 0 0 10 2l3-3m0 5v-5h-5",
  home: "m3 9 7-6 7 6M5 8v9h4v-5h2v5h4V8",
  vault: "m10 2 6 5-2 9-5 2-5-6 1-7 5-3Zm0 0-2 8 6 6M5 5l3 5-4 2m4-2 8-3",
};

export function NoteIcon({ name }: NoteIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
