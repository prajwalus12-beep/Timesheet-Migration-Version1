"use client";

import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { Search } from "lucide-react";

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
    return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search help..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="space-y-1">
          {filteredDocs.map((doc) => (
            <button
              key={doc.id}
              onClick={() => setSelectedId(doc.id)}
              className={`w-full rounded-lg px-3 py-2 text-left text-sm font-medium ${
                activeDoc?.id === doc.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {doc.title}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-3">
        {activeDoc ? (
          <article className="prose prose-slate max-w-none prose-headings:font-bold prose-h1:text-xl prose-h2:mt-6 prose-h2:text-lg prose-p:text-sm prose-li:text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
              {activeDoc.content}
            </ReactMarkdown>
          </article>
        ) : (
          <p className="text-sm text-slate-500">No help documentation matched your search.</p>
        )}
      </div>
    </div>
  );
}
