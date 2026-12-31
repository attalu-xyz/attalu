import { createBrowserRouter, type RouteObject } from "react-router";
import { ErrorScreen, NotFound } from "./Problem";
import { Shell } from "./Shell";

const screens: RouteObject[] = [
  {
    index: true,
    lazy: () => import("../features/landing/LandingScreen").then((m) => ({ Component: m.LandingScreen })),
  },
  {
    path: "markets",
    lazy: () => import("../features/markets/MarketsScreen").then((m) => ({ Component: m.MarketsScreen })),
  },
  {
    path: "m/:id",
    lazy: () => import("../features/market/MarketScreen").then((m) => ({ Component: m.MarketScreen })),
  },
  {
    path: "new",
    lazy: () => import("../features/open/OpenMarketScreen").then((m) => ({ Component: m.OpenMarketScreen })),
  },
  {
    path: "portfolio",
    lazy: () =>
      import("../features/portfolio/PortfolioScreen").then((m) => ({ Component: m.PortfolioScreen })),
  },
  {
    path: "vault",
    lazy: () => import("../features/vault/VaultScreen").then((m) => ({ Component: m.VaultScreen })),
  },
  {
    path: "docs/:page?",
    lazy: () =>
      import("../features/docs/DocsScreen").then((m) => ({ Component: m.DocsScreen, loader: m.docsLoader })),
  },
  ...(import.meta.env.DEV
    ? [{ path: "kit", lazy: () => import("./Kit").then((m) => ({ Component: m.Kit })) }]
    : []),
  { path: "*", Component: NotFound },
];

export const router = createBrowserRouter([
  {
    Component: Shell,
    HydrateFallback: () => null,
    children: [{ ErrorBoundary: ErrorScreen, children: screens }],
  },
]);
