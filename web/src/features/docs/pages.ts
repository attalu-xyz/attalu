/** The pages of `docs/guide`, in reading order. */
export interface Guide {
  title: string;
  html: string;
}

const files = import.meta.glob<Guide>("../../../../docs/guide/*.md", { eager: true, import: "default" });
export const FILES = Object.fromEntries(
  Object.entries(files).map(([path, page]) => [path.slice(path.lastIndexOf("/") + 1, -3), page]),
);

export const ORDER = ["start", "markets", "private-mode", "developers", "questions", "roadmap"];
export const PAGES = ORDER.map((name) => ({ name, ...(FILES[name] as Guide) }));
