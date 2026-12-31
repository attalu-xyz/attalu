import type { ReactNode } from "react";

const icon = (path: ReactNode) => () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {path}
  </svg>
);

export const CheckIcon = icon(<path d="M4 10.5l4 4 8-9" />);
export const CrossIcon = icon(<path d="M5 5l10 10M15 5L5 15" />);
export const PlusIcon = icon(<path d="M10 4v12M4 10h12" />);
export const MinusIcon = icon(<path d="M4 10h12" />);
export const CopyIcon = icon(<path d="M7 7h9v9H7zM13 4H4v9" />);
export const InfoIcon = icon(<path d="M10 9v5M10 6h.01M10 2a8 8 0 100 16 8 8 0 000-16z" />);
export const WarningIcon = icon(<path d="M10 3l8 14H2L10 3zM10 8.5v3.5M10 14.5h.01" />);
