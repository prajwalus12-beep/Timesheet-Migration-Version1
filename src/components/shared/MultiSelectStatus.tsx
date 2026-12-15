"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export const FILTER_PROJECT_STATUSES = [
  "Not Started",
  "Awaiting Info",
  "At Beta",
  "In Progress",
  "In Testing",
  "Complete",
  "To Be Deployed",
  "Duplicate - Closed",
  "Ongoing",
] as const;

export const DEFAULT_SELECTED_STATUSES: string[] = [
  "Not Started",
  "In Progress",
  "In Testing",
];

interface MultiSelectStatusProps {
  selected: string[];
  onChange: (next: string[]) => void;
}

export function MultiSelectStatus({ selected, onChange }: MultiSelectStatusProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function toggleStatus(status: string) {
    if (selected.includes(status)) {
      onChange(selected.filter((s) => s !== status));
    } else {
      onChange([...selected, status]);
    }
  }

  const label =
    selected.length === 0
      ? "All Statuses"
      : selected.length <= 2
        ? selected.join(", ")
        : `${selected.length} statuses selected`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="input-field flex w-full items-center justify-between gap-2 bg-white px-3 py-2 text-left text-sm"
      >
        <span className="truncate text-[#111827]">{label}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#718096]" />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-full min-w-[220px] rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-lg">
          <div className="mb-1 flex justify-between border-b border-[#E2E8F0] pb-1.5 text-[11px] font-semibold text-[#718096]">
            <button
              type="button"
              onClick={() => onChange([...FILTER_PROJECT_STATUSES])}
              className="hover:text-[#10182C]"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="hover:text-[#10182C]"
            >
              Clear
            </button>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {FILTER_PROJECT_STATUSES.map((status) => {
              const checked = selected.includes(status);
              return (
                <label
                  key={status}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[#111827] hover:bg-[#F8FAFC]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleStatus(status)}
                    className="h-3.5 w-3.5 accent-[#10182C]"
                  />
                  <span>{status}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
