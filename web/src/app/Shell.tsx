import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { ModeSwitch } from "../mode/ModeSwitch";
import { useServices } from "../session/services";
import { Toaster } from "../ui/Toaster/Toaster";
import { Account } from "./Account";
import { BRAND } from "./brand";
import { Mark } from "./Mark";
import styles from "./Shell.module.css";

const NAV = [
  ["/markets", "Markets"],
  ["/portfolio", "Portfolio"],
  ["/vault", "Vault"],
] as const;

export function Shell() {
  const { demo } = useServices();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);

  // A new screen starts at its heading for keyboard and screen reader users; the first load is left alone.
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const heading = main.current?.querySelector("h1");
    (heading ?? main.current)?.focus({ preventScroll: true });
    // The landing headline is a slogan, not a page name.
    document.title = heading && pathname !== "/" ? `${heading.textContent} · ${BRAND}` : BRAND;
  }, [pathname]);

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        {demo && <p className={styles.demo}>Demo: pretend money and invented markets.</p>}
        <div className={`wrap ${styles.bar}`}>
          <Link to="/" className={styles.brand}>
            <Mark />
            {BRAND}
          </Link>
          <nav className={styles.nav} aria-label="Main">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end>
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
        <div className="wrap">
          <p>
            {BRAND} is a yes-or-no prediction market on a test network. The money is test money and the code
            has not been audited. A person, the admin, resolves every market.
          </p>
        </div>
      </footer>
      <Toaster />
      <ScrollRestoration />
    </div>
  );
}
