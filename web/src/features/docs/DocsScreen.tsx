import type { MouseEvent } from "react";
import { Link, type LoaderFunctionArgs, useNavigate, useParams } from "react-router";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import styles from "./Docs.module.css";
import { ORDER, PAGES } from "./pages";

/** A page name nobody wrote is the app's not-found screen. */
export function docsLoader({ params }: LoaderFunctionArgs) {
  if (params.page && !ORDER.includes(params.page)) throw new Response(null, { status: 404 });
  return null;
}

export function DocsScreen() {
  const { page: name = ORDER[0] } = useParams();
  const navigate = useNavigate();
  const at = PAGES.findIndex((p) => p.name === name);
  const page = PAGES[at];
  if (!page) return null;
  const previous = PAGES[at - 1];
  const next = PAGES[at + 1];

  /** Links in the text are plain HTML; the ones to other pages go through the router. */
  function follow(event: MouseEvent) {
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    const plain = event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    if (!plain || !href?.startsWith("/")) return;
    event.preventDefault();
    navigate(href);
  }

  return (
    <>
      <PageHeader title={page.title} variant="plain" />
      <div className={`wrap ${styles.docs}`}>
        <nav className={styles.list} aria-label="Docs">
          <ul>
            {PAGES.map((p) => (
              <li key={p.name}>
                <Link to={`/docs/${p.name}`} aria-current={p === page ? "page" : undefined}>
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.column}>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a key press on a link arrives here as a click */}
          <div
            className={styles.text}
            onClick={follow}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: our own files, turned into HTML at build time
            dangerouslySetInnerHTML={{ __html: page.html }}
          />
          <nav className={styles.turn} aria-label="Previous and next page">
            {previous && (
              <Link to={`/docs/${previous.name}`}>
                <span>Previous</span>
                {previous.title}
              </Link>
            )}
            {next && (
              <Link to={`/docs/${next.name}`} className={styles.next}>
                <span>Next</span>
                {next.title}
              </Link>
            )}
          </nav>
        </div>
      </div>
    </>
  );
}
