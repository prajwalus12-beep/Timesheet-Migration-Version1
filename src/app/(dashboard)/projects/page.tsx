"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, Search } from "lucide-react";

interface MasterProject {
  projectCode: string;
  projectName: string;
  status: string;
  priority: string;
  leadEngineer: string;
  trelloLink: string;
}

const PAGE_SIZE = 15;

export default function ProjectsV1Page() {
  const [projects, setProjects] = useState<MasterProject[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter !== "ALL") qs.set("statusFilter", statusFilter);
      setLoading(true);
      fetch(`/api/projects?${qs.toString()}`)
        .then((r) => r.json())
        .then((d) => {
          setProjects(d.projects || []);
          setPage(1);
        })
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(projects.length / PAGE_SIZE));
  const pagedProjects = projects.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by project code, name, or lead engineer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="IN_PROGRESS">In-Progress</option>
          <option value="COMPLETE">Complete</option>
        </select>
      </div>

      {loading ? (
        <div className="card-surface h-48 animate-pulse" />
      ) : projects.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-[#718096]">
          No projects match your filter.
        </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-max min-w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#718096]">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Project Name</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Lead Engineer</th>
                  <th className="px-4 py-3">Trello</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {pagedProjects.map((p) => (
                  <tr key={p.projectCode} className="hover:bg-[#F8FAFC]">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#10182C]">
                      {p.projectCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#111827]">{p.projectName}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          p.status.toLowerCase() === "complete"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-sky-50 text-sky-700"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5563]">{p.priority || "—"}</td>
                    <td className="px-4 py-3 text-xs text-[#4B5563]">{p.leadEngineer || "—"}</td>
                    <td className="px-4 py-3">
                      {p.trelloLink ? (
                        <a
                          href={p.trelloLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#10182C] hover:underline"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-[#718096]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#718096]">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, projects.length)} of{" "}
              {projects.length} · Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
