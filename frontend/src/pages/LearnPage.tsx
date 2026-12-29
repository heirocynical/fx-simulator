import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, Clock } from "lucide-react";
import { apiClient } from "../api/client";
import type { DocDetailResponse, DocSummary } from "../api/types";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { parseMarkdown } from "../lib/markdown";

function renderInline(text: string): ReactNode[] {
  // Lightweight safe inline formatter for **bold**, *italic*, and `code`
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} style={{ color: "var(--text)" }}>
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*")) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return <code key={i}>{tok.slice(1, -1)}</code>;
    }
    return <span key={i}>{tok}</span>;
  });
}

export default function LearnPage() {
  const { slug } = useParams<{ slug?: string }>();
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

  const activeSlug = slug ?? docs[0]?.slug ?? "fx-basics";

  useEffect(() => {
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

  const parsed = useMemo(
    () => (detail ? parseMarkdown(detail.markdown) : { blocks: [], toc: [] }),
    [detail]
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
          Learning Library
        </h1>
        <p className="m-0 max-w-2xl text-sm" style={{ color: "var(--text-soft)" }}>
          Structured guides on FX mechanics, position sizing, candlestick structure, macro analysis,
          and trading psychology. Served from <code className="font-mono-num">/api/docs</code>.
        </p>
        <ProvenanceBar meta={detail} />
      </header>

      {error && (
        <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)_210px]">
        {/* Guide Navigation Sidebar */}
        <aside aria-label="Guide topics" className="fx-card h-fit p-3">
          <div
            className="mb-2 flex items-center gap-2 px-2 text-xs font-bold uppercase tracking-wider"
            style={{ color: "var(--muted)" }}
          >
            <BookOpen size={13} aria-hidden="true" />
            Guides ({docs.length})
          </div>
          <nav aria-label="Learning guides">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {docs.map((doc) => {
                const isCurrent = doc.slug === activeSlug;
                return (
                  <li key={doc.slug}>
                    <Link
                      to={"/learn/" + doc.slug}
                      aria-current={isCurrent ? "page" : undefined}
                      className="flex flex-col gap-0.5 rounded-lg px-3 py-2 no-underline transition-colors"
                      style={{
                        background: isCurrent ? "var(--accent-soft)" : "transparent",
                        color: isCurrent ? "var(--accent)" : "var(--text-soft)",
                      }}
                    >
                      <span className="text-sm font-semibold">{doc.title}</span>
                      <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                        {doc.category} · {doc.reading_minutes} min read
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        {/* Main Guide Article */}
        <article className="fx-card min-w-0 p-5 sm:p-7">
          {detail ? (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="fx-badge fx-badge-info">{detail.category}</span>
                <span className="fx-badge">
                  <Clock size={12} aria-hidden="true" />
                  {detail.reading_minutes} min read
                </span>
              </div>
              <h2 className="m-0 text-2xl font-extrabold tracking-tight">{detail.title}</h2>
              <p className="mt-2 mb-5 text-sm" style={{ color: "var(--muted)" }}>
                {detail.summary}
              </p>

              <div className="fx-prose">
                {parsed.blocks.map((block, idx) => {
                  if (block.type === "heading") {
                    return block.level === 2 ? (
                      <h2 key={idx} id={block.id}>
                        {block.text}
                      </h2>
                    ) : (
                      <h3 key={idx} id={block.id}>
                        {block.text}
                      </h3>
                    );
                  }
                  if (block.type === "blockquote") {
                    return <blockquote key={idx}>{renderInline(block.text)}</blockquote>;
                  }
                  if (block.type === "code") {
                    return (
                      <pre key={idx}>
                        <code>{block.text}</code>
                      </pre>
                    );
                  }
                  if (block.type === "list") {
                    return (
                      <ul key={idx}>
                        {block.items.map((item, li) => (
                          <li key={li}>{renderInline(item)}</li>
                        ))}
                      </ul>
                    );
                  }
                  return <p key={idx}>{renderInline(block.text)}</p>;
                })}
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
            {parsed.toc.map((item) => (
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
