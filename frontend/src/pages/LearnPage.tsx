import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BookOpen, Clock, FolderKanban } from "lucide-react";
import { apiClient } from "../api/client";
import type { DocDetailResponse, DocSummary } from "../api/types";
import { parseMarkdown } from "../lib/markdown";

function slugifyHeading(node: ReactNode): string {
  const text = extractText(node);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (node && typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: ReactNode } }).props;
    return extractText(props?.children ?? "");
  }
  return "";
}

function mapRelativeMdHref(href: string): string | null {
  if (!href || href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:") || href.startsWith("#")) {
    return null;
  }
  const clean = href.replace(/^\.\//, "").replace(/^docs\//, "");
  if (clean.endsWith(".md")) {
    const slug = clean.slice(0, -3).replace(/[^a-zA-Z0-9_-]/g, "");
    return "/learn/" + slug;
  }
  return null;
}

export default function LearnPage() {
  const { slug } = useParams<{ slug?: string }>();
  const [searchParams] = useSearchParams();
  const requestedCategory = searchParams.get("category");

  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [detail, setDetail] = useState<DocDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .listDocs()
      .then((res) => {
        if (active) setDocs(res.docs);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load guides.");
      });
    return () => {
      active = false;
    };
  }, []);

  // Group guides by optional category (fallback "Learn"), sorted by order
  const groupedDocs = useMemo(() => {
    const groups = new Map<string, DocSummary[]>();
    const sorted = [...docs].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    for (const d of sorted) {
      const cat = d.category && d.category.trim().length > 0 ? d.category : "Learn";
      const list = groups.get(cat) ?? [];
      list.push(d);
      groups.set(cat, list);
    }
    return Array.from(groups.entries());
  }, [docs]);

  const activeSlug = useMemo(() => {
    if (slug) {
      const exact = docs.find((d) => d.slug === slug);
      if (exact) return exact.slug;
      const partial = docs.find((d) => d.slug.includes(slug));
      if (partial) return partial.slug;
      return slug;
    }
    if (requestedCategory) {
      const match = groupedDocs.find(
        ([cat]) =>
          cat.toLowerCase() === requestedCategory.toLowerCase() ||
          cat.toLowerCase().replace(/\s+/g, "-") === requestedCategory.toLowerCase()
      );
      if (match && match[1].length > 0) return match[1][0].slug;
    }
    return docs[0]?.slug ?? "01-forex-basics";
  }, [slug, requestedCategory, docs, groupedDocs]);

  useEffect(() => {
    if (!activeSlug) return;
    let active = true;
    apiClient
      .getDoc(activeSlug)
      .then((res) => {
        if (active) {
          setDetail(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load guide.");
      });
    return () => {
      active = false;
    };
  }, [activeSlug]);

  const toc = useMemo(
    () => (detail ? parseMarkdown(detail.content_markdown).toc : []),
    [detail]
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            {requestedCategory ? requestedCategory + " · Learning Library" : "Learning Library"}
          </h1>
          <span className="fx-badge">
            <BookOpen size={12} aria-hidden="true" />
            {docs.length} guides · Served via /api/docs
          </span>
        </div>
        <p className="m-0 max-w-2xl text-sm" style={{ color: "var(--text-soft)" }}>
          Original educational guides covering FX mechanics, risk management, position sizing,
          candlestick structure, macro market drivers, and economic calendars.
        </p>
      </header>

      {error && (
        <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[275px_minmax(0,1fr)_210px]">
        {/* Grouped Category Sidebar */}
        <aside aria-label="Guide topics grouped by category" className="fx-card h-fit p-3.5">
          <nav aria-label="Learning guides">
            <div className="flex flex-col gap-4">
              {groupedDocs.map(([category, items]) => (
                <div key={category} className="flex flex-col gap-1">
                  <div
                    className="flex items-center gap-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: "var(--muted)" }}
                  >
                    <FolderKanban size={12} aria-hidden="true" />
                    {category} ({items.length})
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {items.map((doc) => {
                      const isCurrent = doc.slug === activeSlug;
                      return (
                        <li key={doc.slug}>
                          <Link
                            to={"/learn/" + doc.slug}
                            aria-current={isCurrent ? "page" : undefined}
                            className="flex flex-col gap-0.5 rounded-lg px-2.5 py-2 no-underline transition-colors"
                            style={{
                              background: isCurrent ? "var(--accent-soft)" : "transparent",
                              color: isCurrent ? "var(--accent)" : "var(--text-soft)",
                            }}
                          >
                            <span className="text-sm font-semibold leading-snug">{doc.title}</span>
                            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                              {doc.reading_time_min} min read
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
        </aside>

        {/* Guide Article rendered with react-markdown + remark-gfm */}
        <article className="fx-card min-w-0 p-5 sm:p-7">
          {detail ? (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="fx-badge fx-badge-info">{detail.category || "Learn"}</span>
                <span className="fx-badge">
                  <Clock size={12} aria-hidden="true" />
                  {detail.reading_time_min} min read
                </span>
                {detail.tags?.map((tag) => (
                  <span key={tag} className="fx-badge text-[11px]">
                    #{tag}
                  </span>
                ))}
              </div>
              <h2 className="m-0 text-2xl font-extrabold tracking-tight">{detail.title}</h2>
              <p className="mt-2 mb-5 text-sm" style={{ color: "var(--muted)" }}>
                {detail.summary}
              </p>

              <div className="fx-prose">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: () => null,
                    h2: ({ children }) => <h2 id={slugifyHeading(children)}>{children}</h2>,
                    h3: ({ children }) => <h3 id={slugifyHeading(children)}>{children}</h3>,
                    table: ({ children }) => (
                      <div className="fx-table-wrap" role="region" aria-label="Data table" tabIndex={0}>
                        <table>{children}</table>
                      </div>
                    ),
                    a: ({ href = "", children }) => {
                      const internal = mapRelativeMdHref(href);
                      if (internal) {
                        return <Link to={internal}>{children}</Link>;
                      }
                      if (href.startsWith("#")) {
                        return <a href={href}>{children}</a>;
                      }
                      return (
                        <a href={href} target="_blank" rel="noopener noreferrer">
                          {children}
                        </a>
                      );
                    },
                  }}
                >
                  {detail.content_markdown}
                </Markdown>
              </div>
            </>
          ) : (
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Loading guide...
            </p>
          )}
        </article>

        {/* On-Page Table of Contents */}
        <aside aria-label="Table of contents" className="fx-card-subtle hidden h-fit p-4 lg:block">
          <div
            className="mb-2 text-xs font-bold uppercase tracking-wider"
            style={{ color: "var(--muted)" }}
          >
            On this page
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-xs">
            {toc.map((item) => (
              <li key={item.id} style={{ paddingLeft: item.level === 3 ? "0.75rem" : 0 }}>
                <a
                  href={"#" + item.id}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="no-underline hover:underline"
                  style={{ color: "var(--text-soft)" }}
                >
                  {item.text}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
