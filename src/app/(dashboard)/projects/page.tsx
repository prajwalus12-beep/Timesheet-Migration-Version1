"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, RotateCcw, Search } from "lucide-react";
import {
  DEFAULT_SELECTED_STATUSES,
  MultiSelectStatus,
} from "@/components/shared/MultiSelectStatus";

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
  const [defaultLead, setDefaultLead] = useState("");
  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(DEFAULT_SELECTED_STATUSES);
  const [priorityFilter, setPriorityFilter] = useState("");
  const [leadFilter, setLeadFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/projects").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ])
      .then(([projData, meData]) => {
        setProjects(projData.projects || []);
        const empName = meData?.user?.employeeName || "";
        setDefaultLead(empName);
        setLeadFilter(empName);
      })
      .finally(() => setLoading(false));
  }, []);

  const leadOptions = useMemo(() => {
    const set = new Set(projects.map((p) => p.leadEngineer).filter(Boolean));
    if (defaultLead) set.add(defaultLead);
    return Array.from(set).sort();
  }, [projects, defaultLead]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const prio = priorityFilter.trim().toLowerCase();
    const statusSet = new Set(selectedStatuses.map((s) => s.toLowerCase()));
    const leadLower = leadFilter.trim().toLowerCase();

    return projects.filter((p) => {
      if (statusSet.size > 0 && !statusSet.has(p.status.trim().toLowerCase())) {
        return false;
      }
      if (leadLower && p.leadEngineer.trim().toLowerCase() !== leadLower) {
        return false;
      }
      if (prio && p.priority.trim().toLowerCase() !== prio) {
        return false;
      }
      if (
        q &&
        !p.projectCode.toLowerCase().includes(q) &&
        !p.projectName.toLowerCase().includes(q) &&
        !p.leadEngineer.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).sort((a, b) =>
      b.projectCode.localeCompare(a.projectCode, undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [projects, search, selectedStatuses, priorityFilter, leadFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedStatuses, priorityFilter, leadFilter]);

  function handleClearFilters() {
    setSearch("");
    setSelectedStatuses([...DEFAULT_SELECTED_STATUSES]);
    setPriorityFilter("");
    setLeadFilter(defaultLead);
  }

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / PAGE_SIZE));
  const pagedProjects = filteredProjects.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="card-surface grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#718096]" />
          <input
            type="text"
            placeholder="Search by code, name, or lead..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <MultiSelectStatus selected={selectedStatuses} onChange={setSelectedStatuses} />

        <input
          type="text"
          inputMode="decimal"
          placeholder="Priority (e.g. 1, 1.1)"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="input-field w-full px-3 py-2 text-sm"
        />

        <select
          value={leadFilter}
          onChange={(e) => setLeadFilter(e.target.value)}
          className="input-field w-full px-3 py-2 text-sm"
        >
          <option value="">All Lead Engineers</option>
          {leadOptions.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleClearFilters}
          className="btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Clear Filters
        </button>
      </div>

      {loading ? (
        <div className="card-surface h-48 animate-pulse" />
      ) : filteredProjects.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-[#718096]">
          No projects match your filter.
        </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="max-h-[65vh] overflow-y-auto overflow-x-auto">
            <table className="w-max min-w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#718096]">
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
                    <td
                      className="max-w-[280px] truncate px-4 py-3 font-medium text-[#111827]"
                      title={`${p.projectCode} ${p.projectName}`}
                    >
                      {p.projectName}
                    </td>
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
              Showing {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, filteredProjects.length)} of {filteredProjects.length} ·
              Page {page} of {totalPages}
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
