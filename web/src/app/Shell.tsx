import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { ModeSwitch } from "../mode/ModeSwitch";
import { BRAND } from "../ui/brand";
import { Toaster } from "../ui/Toaster/Toaster";
import { Account } from "./Account";
import { Mark } from "./Mark";
import { NetworkBar } from "./NetworkBar";
import styles from "./Shell.module.css";

const NAV = [
  ["/markets", "Markets"],
  ["/portfolio", "Portfolio"],
  ["/vault", "Vault"],
  ["/docs", "Docs"],
] as const;

// Worded unlike the nav above, so that a link's name still leads to one place.
const FOOTER = [
  [
    "Product",
    [
      ["/markets", "All markets"],
      ["/new", "New market"],
      ["/portfolio", "Your bets"],
      ["/vault", "Deposit notes"],
    ],
  ],
  [
    "Docs",
    [
      ["/docs", "Start here"],
      ["/docs/private-mode", "Private mode"],
      ["/docs/developers", "How it works"],
      ["/docs/questions", "Questions"],
      ["/docs/roadmap", "Roadmap"],
    ],
  ],
] as const;

export function Shell() {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);

  // A new screen starts at its heading for keyboard and screen reader users; the first load is left alone.
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const heading = main.current?.querySelector("h1");
    (heading ?? main.current)?.focus({ preventScroll: true });
    // Every other screen's PageHeader names the tab; the landing headline is a slogan, not a page name.
    if (pathname === "/") document.title = BRAND;
  }, [pathname]);

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        <NetworkBar />
        <div className={`wrap ${styles.bar}`}>
          <Link to="/" className={styles.brand}>
            <Mark />
            {BRAND}
          </Link>
          <nav className={styles.nav} aria-label="Main">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to !== "/docs"}>
                {label}
              </NavLink>
            ))}
          </nav>
          {/* The landing page has its own big sun, and nothing to pay for. */}
          {pathname !== "/" && (
            <>
              <div className={styles.account}>
                <Account />
              </div>
              {/* Last, so that nothing beside it can push it around. */}
              <ModeSwitch />
            </>
          )}
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        <div className={`wrap ${styles.columns}`}>
          <div>
            <p className={styles.sign}>
              <Mark />
              {BRAND}
            </p>
            <p>Built on Stellar</p>
          </div>
          {FOOTER.map(([title, links]) => (
            <div key={title}>
              <p className={styles.title} id={`footer-${title}`}>
                {title}
              </p>
              <ul aria-labelledby={`footer-${title}`}>
                {links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to}>{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </footer>
      <Toaster />
      {/* Every fresh load has the key "default": without the address, one page's position beats the next one's #link. */}
      <ScrollRestoration getKey={({ key, pathname, hash }) => (key === "default" ? pathname + hash : key)} />
    </div>
  );
}
