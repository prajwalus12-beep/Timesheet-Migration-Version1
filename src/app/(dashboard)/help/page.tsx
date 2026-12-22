"use client";

import React, { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { ChevronDown, Image as ImageIcon, LifeBuoy, Search, X } from "lucide-react";

interface HelpDoc {
  id: string;
  title: string;
  role: string;
  content: string;
}

interface GuideCard {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  role: string;
}

interface GuideCategory {
  name: string;
  items: GuideCard[];
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/^[•\-*]\s*/, "")
    .trim();
}

function parseDocToCategories(doc: HelpDoc): GuideCategory[] {
  const lines = doc.content.split(/\r?\n/);
  const categories: GuideCategory[] = [];
  let currentCategory: GuideCategory | null = null;
  let currentTitle = "";
  let currentBody: string[] = [];

  const flushCard = () => {
    const body = currentBody.join("\n").trim();
    if (!currentCategory || (!currentTitle && !body)) return;

    const firstLine =
      currentBody
        .map((l) => stripMarkdown(l))
        .find((l) => l.length > 0) || "Click to view full instructions and details.";
    const summary = firstLine.length > 96 ? `${firstLine.slice(0, 93)}...` : firstLine;

    currentCategory.items.push({
      id: `${doc.id}-${currentCategory.name}-${currentTitle}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      title: currentTitle || currentCategory.name,
      summary,
      content: body,
      category: currentCategory.name,
      role: doc.role,
    });
    currentTitle = "";
    currentBody = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    // Top-level document title (# ...) is skipped; page hero shows title
    if (/^#\s+/.test(line)) continue;

    // Category section (## ...)
    const h2Match = line.match(/^##\s+(?:\d+\.\s*)?(.+)$/);
    if (h2Match) {
      flushCard();
      const catName = h2Match[1].trim();
      currentCategory = { name: catName, items: [] };
      categories.push(currentCategory);
      continue;
    }

    if (!currentCategory) continue;

    // Individual guide card (### ...)
    const h3Match = line.match(/^###\s+(?:\d+\.\s*)?(.+)$/);
    if (h3Match) {
      flushCard();
      currentTitle = h3Match[1].trim();
      continue;
    }

    // Top-level bullet formatted like "- **Topic Name:** Description..." becomes a clean card
    const bulletMatch = line.match(/^-\s+\*\*(.+?):?\*\*\s*(.*)$/);
    if (bulletMatch && !currentTitle) {
      flushCard();
      currentTitle = bulletMatch[1].replace(/:$/, "").trim();
      if (bulletMatch[2].trim()) {
        currentBody.push(bulletMatch[2].trim());
      }
      continue;
    }

    if (currentTitle || currentBody.length > 0 || line.trim()) {
      currentBody.push(line);
    }
  }

  flushCard();
  return categories.filter((c) => c.items.length > 0);
}

export default function HelpCenterPage() {
  const [docs, setDocs] = useState<HelpDoc[]>([]);
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewImg, setPreviewImg] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    fetch("/api/help")
      .then((r) => r.json())
      .then((d) => setDocs(d.docs || []))
      .finally(() => setLoading(false));
  }, []);

  const isAdmin = docs.some((d) => d.role === "admin");
  const roleLabel = isAdmin ? "Administrator" : "Employee";

  const categories = useMemo(() => {
    const all: GuideCategory[] = [];
    for (const doc of docs) {
      const parsed = parseDocToCategories(doc);
      for (const cat of parsed) {
        all.push(cat);
      }
    }
    const q = query.trim().toLowerCase();
    if (!q) return all;

    return all
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            cat.name.toLowerCase().includes(q) ||
            item.title.toLowerCase().includes(q) ||
            item.summary.toLowerCase().includes(q) ||
            item.content.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [docs, query]);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="card-surface h-36 animate-pulse" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="card-surface h-20 animate-pulse" />
          <div className="card-surface h-20 animate-pulse" />
          <div className="card-surface h-20 animate-pulse" />
          <div className="card-surface h-20 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hero Search Card */}
      <div className="card-surface p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F1F4F9] text-[#10182C]">
            <LifeBuoy className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold tracking-tight text-[#10182C]">Help Guides</h2>
            <p className="mt-1 text-sm text-[#718096]">
              Role-based how-to guides for{" "}
              <span className="font-semibold text-[#111827]">{roleLabel}</span>. Only guides
              relevant to the current logged-in user are shown here.
            </p>
          </div>
        </div>

        <div className="relative mt-5 max-w-2xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            placeholder="Search guides, topics, or steps..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field w-full rounded-xl py-2.5 pl-10 pr-4 text-sm"
          />
        </div>
      </div>

      {/* Category Sections with 2-Column Accordion Guide Cards */}
      {categories.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-[#718096]">
          No help guides matched your search.
        </div>
      ) : (
        <div className="space-y-6">
          {categories.map((cat) => (
            <section key={cat.name} className="space-y-3">
              <h3 className="px-0.5 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                {cat.name}
              </h3>

              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
                {cat.items.map((item) => {
                  const isOpen = expandedId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`overflow-hidden rounded-xl bg-white shadow-xs transition-all ${
                        isOpen
                          ? "border border-[#10182C] ring-1 ring-[#10182C]/10 md:col-span-2"
                          : "border border-[#E2E8F0] hover:border-[#94A3B8]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
                        aria-expanded={isOpen}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#10182C]">{item.title}</p>
                          <p className="mt-1 truncate text-xs text-[#718096]">{item.summary}</p>
                        </div>
                        <ChevronDown
                          className={`mt-1 h-4 w-4 shrink-0 text-[#94A3B8] transition-transform duration-200 ${
                            isOpen ? "rotate-180 text-[#10182C]" : ""
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]/60 px-5 py-4">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            rehypePlugins={[rehypeSanitize]}
                            components={{
                              p: ({ children }) => (
                                <p className="mb-2.5 text-sm leading-relaxed text-[#4B5563] last:mb-0">
                                  {children}
                                </p>
                              ),
                              ul: ({ children }) => (
                                <ul className="mb-3 list-disc space-y-1.5 pl-5 text-sm text-[#4B5563] last:mb-0">
                                  {children}
                                </ul>
                              ),
                              ol: ({ children }) => (
                                <ol className="mb-3 list-decimal space-y-1.5 pl-5 text-sm text-[#4B5563] last:mb-0">
                                  {children}
                                </ol>
                              ),
                              li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                              strong: ({ children }) => (
                                <strong className="font-semibold text-[#111827]">{children}</strong>
                              ),
                              code: ({ children }) => (
                                <code className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-xs font-medium text-[#10182C]">
                                  {children}
                                </code>
                              ),
                              blockquote: ({ children }) => (
                                <blockquote className="my-3 border-l-4 border-[#10182C] bg-white px-4 py-2.5 text-sm text-[#4B5563]">
                                  {children}
                                </blockquote>
                              ),
                              img: ({ src, alt }) =>
                                src ? (
                                  <figure className="my-3 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewImg({
                                          src: String(src),
                                          alt: alt || "Screenshot",
                                        })
                                      }
                                      className="block w-full cursor-zoom-in p-2"
                                      title="Click to preview full screenshot"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={String(src)}
                                        alt={alt || "Help screenshot"}
                                        loading="lazy"
                                        decoding="async"
                                        className="mx-auto max-h-80 w-auto max-w-full rounded-lg border border-[#E2E8F0] bg-white object-contain"
                                      />
                                    </button>
                                    <figcaption className="flex items-center gap-1.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#718096]">
                                      <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">{alt || "Attached Screenshot"}</span>
                                    </figcaption>
                                  </figure>
                                ) : null,
                            }}
                          >
                            {item.content}
                          </ReactMarkdown>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Full-size Screenshot Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/70 p-4 backdrop-blur-xs"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
              <span className="truncate text-sm font-semibold text-[#10182C]">
                {previewImg.alt}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9] hover:text-[#10182C]"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-[#F8FAFC] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewImg.src}
                alt={previewImg.alt}
                className="mx-auto h-auto max-w-full rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
