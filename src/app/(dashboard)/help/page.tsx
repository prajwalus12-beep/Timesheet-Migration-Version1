"use client";

import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { BookOpen, Search, Shield } from "lucide-react";

interface HelpDoc {
  id: string;
  title: string;
  role: string;
  content: string;
}

export default function HelpCenterPage() {
  const [docs, setDocs] = useState<HelpDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/help")
      .then((r) => r.json())
      .then((d) => {
        const list: HelpDoc[] = d.docs || [];
        setDocs(list);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredDocs = docs.filter(
    (d) =>
      !query.trim() ||
      d.title.toLowerCase().includes(query.toLowerCase()) ||
      d.content.toLowerCase().includes(query.toLowerCase())
  );

  const activeDoc = filteredDocs.find((d) => d.id === selectedId) || filteredDocs[0];

  if (loading) {
    return <div className="card-surface h-48 animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
      {/* Left Topic Navigation */}
      <div className="card-surface h-fit space-y-3 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#718096]" />
          <input
            type="text"
            placeholder="Search help..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <div className="space-y-1">
          {filteredDocs.map((doc) => {
            const active = activeDoc?.id === doc.id;
            return (
              <button
                key={doc.id}
                onClick={() => setSelectedId(doc.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? "border border-[#94A3B8] bg-[#F1F4F9] font-semibold text-[#10182C]"
                    : "border border-transparent font-medium text-[#4B5563] hover:bg-[#F8FAFC] hover:text-[#10182C]"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {doc.role === "admin" ? (
                    <Shield className="h-4 w-4 shrink-0 text-[#10182C]" />
                  ) : (
                    <BookOpen className="h-4 w-4 shrink-0 text-[#718096]" />
                  )}
                  <span className="truncate">{doc.title}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Document Viewer */}
      <div className="card-surface p-6 sm:p-8 lg:col-span-3">
        {activeDoc ? (
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F1F4F9] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#10182C]">
                {activeDoc.role === "admin" ? "Administrator Documentation" : "Employee Documentation"}
              </span>
            </div>

            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeSanitize]}
              components={{
                h1: ({ children }) => (
                  <h1 className="mb-4 text-2xl font-bold tracking-tight text-[#10182C]">
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2 className="mb-3 mt-7 border-b border-[#E2E8F0] pb-2 text-lg font-bold text-[#10182C]">
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="mb-2 mt-5 text-base font-semibold text-[#111827]">{children}</h3>
                ),
                p: ({ children }) => (
                  <p className="mb-3 text-sm leading-relaxed text-[#4B5563]">{children}</p>
                ),
                ul: ({ children }) => (
                  <ul className="mb-4 list-disc space-y-2 pl-5 text-sm text-[#4B5563]">
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol className="mb-4 list-decimal space-y-2 pl-5 text-sm text-[#4B5563]">
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                strong: ({ children }) => (
                  <strong className="font-semibold text-[#111827]">{children}</strong>
                ),
                code: ({ children }) => (
                  <code className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-xs font-medium text-[#10182C]">
                    {children}
                  </code>
                ),
                blockquote: ({ children }) => (
                  <blockquote className="my-4 border-l-4 border-[#10182C] bg-[#F8FAFC] px-4 py-3 text-sm text-[#4B5563]">
                    {children}
                  </blockquote>
                ),
              }}
            >
              {activeDoc.content}
            </ReactMarkdown>
          </div>
        ) : (
          <p className="text-sm text-[#718096]">No help documentation matched your search.</p>
        )}
      </div>
    </div>
  );
}
