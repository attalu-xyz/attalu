export interface Toast {
  id: number;
  text: string;
  kind: "done" | "problem";
}

let toasts: readonly Toast[] = [];
let next = 0;
const listeners = new Set<() => void>();
const publish = (value: readonly Toast[]) => {
  toasts = value;
  for (const listener of listeners) listener();
};

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const current = () => toasts;
export const dismiss = (id: number) => publish(toasts.filter((t) => t.id !== id));

/** Say that something happened. A problem stays until dismissed. */
export function toast(text: string, kind: Toast["kind"] = "done") {
  const id = ++next;
  publish([...toasts, { id, text, kind }]);
  if (kind === "done") setTimeout(() => dismiss(id), 6000);
}
