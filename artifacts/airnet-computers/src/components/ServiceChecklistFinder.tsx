import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  FileCheck2,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useLiveSync } from "../hooks/useLiveSync";
import { copyTextToClipboard } from "../lib/clipboard";

export interface PublicChecklistItem {
  id: number;
  documentName: string;
  documentIcon: string | null;
  documentDescription: string | null;
  requirementType: string;
  conditionalTag: string | null;
  displayOrder: number;
}

export interface PublicChecklistService {
  id: number;
  serviceKey: string;
  serviceName: string;
  category: string;
  displayOrder: number;
  updatedAt: string;
  items: PublicChecklistItem[];
}

function getRequirementBadgeClass(type: string) {
  switch (type) {
    case "Mandatory":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Conditional":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Optional":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-[#e6f0fa] text-[#032e60] border-[#c8daec]";
  }
}

export function formatChecklistForCopy(
  service: PublicChecklistService,
  contactNumber: string
): string {
  const lines: string[] = [
    "AIRNET COMPUTERS",
    "",
    `DOCUMENTS REQUIRED FOR: ${service.serviceName}`,
    "",
    "📄 Required Documents:",
  ];

  service.items.forEach((item, index) => {
    const cleanName = (item.documentName || "").trim();
    const cleanTag = (item.conditionalTag || "").trim();
    const cleanDesc = (item.documentDescription || "").trim();

    let suffix = "";
    if (
      cleanTag &&
      cleanTag.toLowerCase() !== "none" &&
      !cleanName.toLowerCase().includes(cleanTag.toLowerCase())
    ) {
      suffix += ` (${cleanTag})`;
    }
    if (
      cleanDesc &&
      cleanDesc.toLowerCase() !== cleanTag.toLowerCase() &&
      cleanDesc.toLowerCase() !== cleanName.toLowerCase()
    ) {
      suffix += ` — ${cleanDesc}`;
    }

    lines.push(`${index + 1}. ${cleanName}${suffix}`);
  });

  lines.push("");
  lines.push("Please ensure all required documents are ready before applying.");
  lines.push("");
  lines.push(`Contact: ${contactNumber || "+91 7892881086"}`);

  return lines.join("\n");
}

export function ServiceChecklistFinder({
  helplinePhone,
  onNotice,
}: {
  helplinePhone: string;
  onNotice: (message: string) => void;
}) {
  const [services, setServices] = useState<PublicChecklistService[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [selectedServiceLabel, setSelectedServiceLabel] = useState("");

  // Popup state
  const [popupOpen, setPopupOpen] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeChecklist, setActiveChecklist] = useState<PublicChecklistService | null>(null);
  const [copied, setCopied] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const fetchChecklistServices = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoadingList(true);
      }
      setListError(null);
      try {
        const res = await fetch("/api/document-checklists", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Unable to load service checklists (${res.status})`);
        }
        const data = await res.json();
        const list: PublicChecklistService[] = Array.isArray(data?.services) ? data.services : [];
        setServices(list);

        // Keep selected service synchronized if admin renamed or deleted it
        setSelectedServiceId((currId) => {
          if (!currId) return currId;
          const match = list.find((s) => s.id === currId);
          if (!match) {
            setSelectedServiceLabel("");
            return null;
          }
          setSelectedServiceLabel(match.serviceName);
          return currId;
        });

        setActiveChecklist((currActive) => {
          if (!currActive) return currActive;
          const updated = list.find((s) => s.id === currActive.id);
          return updated || currActive;
        });
      } catch (err: any) {
        console.error("[ServiceChecklistFinder] Failed to fetch checklists:", err);
        if (!silent) {
          setListError(err?.message || "Failed to load document checklists.");
        }
      } finally {
        if (!silent) {
          setLoadingList(false);
        }
      }
    },
    []
  );

  const fetchChecklistDetail = useCallback(
    async (serviceId: number, fallbackLabel?: string) => {
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
      const controller = new AbortController();
      detailAbortRef.current = controller;

      setLoadingDetail(true);
      setDetailError(null);
      setCopied(false);

      try {
        const res = await fetch(`/api/document-checklists/${serviceId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          if (res.status === 404) {
            await fetchChecklistServices(true);
            throw new Error(
              `${fallbackLabel || "This service"} checklist is no longer available. Please choose another service.`
            );
          }
          throw new Error("Could not retrieve document checklist from the server.");
        }
        const data = await res.json();
        if (!data?.service) {
          throw new Error("Checklist details were unavailable.");
        }
        setActiveChecklist(data.service);
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        console.error("[ServiceChecklistFinder] Detail fetch error:", err);
        setDetailError(err?.message || "Failed to fetch required documents.");
        setActiveChecklist(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoadingDetail(false);
        }
      }
    },
    [fetchChecklistServices]
  );

  // Initial load + live synchronization (SSE, focus, visibility, storage, relaxed polling)
  useEffect(() => {
    fetchChecklistServices(false);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchChecklistServices(true);
      }
    }, 25000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        fetchChecklistServices(true);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === "airnet_checklists_updated") {
        fetchChecklistServices(true);
      }
    };

    const onCustomUpdate = () => fetchChecklistServices(true);

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("storage", onStorage);
    window.addEventListener("airnet_checklists_updated", onCustomUpdate);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("airnet_checklists_updated", onCustomUpdate);
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [fetchChecklistServices]);

  useLiveSync("checklists", () => {
    fetchChecklistServices(true);
    if (popupOpen && selectedServiceId) {
      fetchChecklistDetail(selectedServiceId, selectedServiceLabel);
    }
  });

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [dropdownOpen]);

  // Escape closes popup or dropdown
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (popupOpen) {
          setPopupOpen(false);
        } else if (dropdownOpen) {
          setDropdownOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popupOpen, dropdownOpen]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.serviceName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [services, searchQuery]);

  const handleSelectService = (svc: PublicChecklistService) => {
    setSelectedServiceId(svc.id);
    setSelectedServiceLabel(svc.serviceName);
    setSearchQuery("");
    setDropdownOpen(false);
    setPopupOpen(true);
    setActiveChecklist(null);
    fetchChecklistDetail(svc.id, svc.serviceName);
  };

  const handleOpenSelected = () => {
    if (!selectedServiceId) {
      setDropdownOpen(true);
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return;
    }
    setPopupOpen(true);
    fetchChecklistDetail(selectedServiceId, selectedServiceLabel);
  };

  const handleCopyChecklist = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!activeChecklist || activeChecklist.items.length === 0) return;
    const text = formatChecklistForCopy(activeChecklist, helplinePhone);
    const ok = await copyTextToClipboard(text, e.currentTarget);
    if (ok) {
      setCopied(true);
      onNotice("Document checklist copied successfully!");
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2400);
    } else {
      onNotice("Unable to copy automatically. Please try again.");
    }
  };

  return (
    <>
      <div
        className="mt-6 sm:mt-8 rounded-2xl border border-[#ded5c6] bg-[#fcfaf5] p-6 sm:p-7 shadow-2xs"
        data-testid="service-document-checklist-card"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-[540px]">
            <p className="eyebrow flex items-center gap-1.5">
              <FileCheck2 size={13} className="text-[#177d70]" />
              <span>Service Document Checklist</span>
            </p>
            <h3 className="font-display mt-2 text-xl sm:text-2xl font-bold leading-tight tracking-[-.04em] text-[#032e60]">
              Check Required Documents by Service
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#667276]">
              Select your service below to instantly view the required documents checklist and copy it for WhatsApp or reference.
            </p>
          </div>

          <div className="w-full lg:max-w-[460px] space-y-2">
            <div ref={dropdownRef} className="relative">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  data-testid="checklist-dropdown-trigger"
                  aria-haspopup="listbox"
                  aria-expanded={dropdownOpen}
                  onClick={() => {
                    setDropdownOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        window.setTimeout(() => searchInputRef.current?.focus(), 40);
                      }
                      return next;
                    });
                  }}
                  className="flex-1 min-w-0 flex items-center justify-between gap-2.5 h-12 rounded-xl border border-[#d6cbb9] bg-[#fffdf8] px-4 text-left text-sm font-semibold text-[#032e60] shadow-2xs transition-colors hover:border-[#177d70] focus:outline-none focus:border-[#177d70] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Search size={16} className="text-[#177d70] shrink-0" />
                    <span className={`truncate ${selectedServiceLabel ? "text-[#032e60]" : "text-[#7a8688] font-medium"}`}>
                      {loadingList && services.length === 0
                        ? "Loading services..."
                        : selectedServiceLabel || "Search or select a service..."}
                    </span>
                  </span>
                  <ChevronDown
                    size={17}
                    className={`text-[#667276] shrink-0 transition-transform duration-150 ${
                      dropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {selectedServiceId && (
                  <button
                    type="button"
                    data-testid="button-view-selected-checklist"
                    onClick={handleOpenSelected}
                    className="h-12 px-4 sm:px-5 shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#032e60] hover:bg-[#0b477e] text-[#f8f4eb] text-sm font-bold transition-colors cursor-pointer"
                  >
                    <FileText size={15} className="text-[#f2b544]" />
                    <span>View Documents</span>
                  </button>
                )}
              </div>

              {dropdownOpen && (
                <div
                  className="absolute left-0 right-0 z-40 mt-2 rounded-2xl border border-[#d6cbb9] bg-[#fffdf8] shadow-[0_20px_48px_rgba(3,46,96,0.16)] overflow-hidden"
                  data-testid="checklist-dropdown-menu"
                >
                  {/* Search input inside dropdown */}
                  <div className="p-2.5 border-b border-[#ece3d5] bg-[#fcfaf5] flex items-center gap-2">
                    <Search size={15} className="text-[#667276] ml-1.5 shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      data-testid="checklist-service-search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Type service name (e.g. Income, PAN, Passport)..."
                      aria-label="Search service checklists"
                      className="w-full bg-transparent py-1.5 text-sm text-[#032e60] placeholder-[#899496] focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear service search"
                        className="p-1 text-[#667276] hover:text-[#032e60] rounded-lg cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {/* Service Options List */}
                  <div
                    role="listbox"
                    aria-label="Available service checklists"
                    className="max-h-64 overflow-y-auto divide-y divide-[#f1eadf] custom-scrollbar"
                  >
                    {loadingList && services.length === 0 ? (
                      <div className="p-5 text-center text-xs font-medium text-[#667276] flex items-center justify-center gap-2">
                        <Loader2 size={15} className="animate-spin text-[#177d70]" />
                        <span>Loading document checklists...</span>
                      </div>
                    ) : listError ? (
                      <div className="p-4 text-center space-y-2">
                        <p className="text-xs font-semibold text-red-700">{listError}</p>
                        <button
                          type="button"
                          onClick={() => fetchChecklistServices(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#032e60] text-white text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw size={12} /> Retry
                        </button>
                      </div>
                    ) : filteredServices.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#667276]">
                        {services.length === 0
                          ? "No service document checklists are currently configured."
                          : `No service matching "${searchQuery}".`}
                      </div>
                    ) : (
                      filteredServices.map((svc) => {
                        const isSelected = svc.id === selectedServiceId;
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            data-testid={`checklist-option-${svc.id}`}
                            onClick={() => handleSelectService(svc)}
                            className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#eaf3f6] text-[#032e60]"
                                : "hover:bg-[#f4efe4]/75 text-[#032e60]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">{svc.serviceName}</div>
                              <div className="text-[11px] text-[#667276] mt-0.5 truncate">
                                {svc.category}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#e6f0fa] text-[#032e60] border border-[#d2e2f2]">
                              {svc.items.length} {svc.items.length === 1 ? "doc" : "docs"}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {listError && !dropdownOpen && (
              <div className="flex items-center justify-between gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <span>{listError}</span>
                <button
                  type="button"
                  onClick={() => fetchChecklistServices(false)}
                  className="font-bold underline shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Document Checklist Popup / Modal */}
      {popupOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#032e60]/75 p-3 sm:p-4 md:p-6 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPopupOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="checklist-popup-title"
            data-testid="document-checklist-popup"
            className="w-full max-w-[600px] max-h-[86vh] sm:max-h-[88vh] flex flex-col rounded-2xl sm:rounded-3xl border border-[#ded5c6] bg-[#fffdf8] text-[#15263b] shadow-[0_24px_80px_rgba(3,46,96,.4)] overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 pb-4 bg-[#fcfaf5] border-b border-[#e8dfcf] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <p className="eyebrow">AIRNET COMPUTERS</p>
                <h2
                  id="checklist-popup-title"
                  className="font-display mt-1 text-xl sm:text-2xl font-bold leading-tight tracking-[-.04em] text-[#032e60]"
                >
                  Documents Required for{" "}
                  {activeChecklist?.serviceName || selectedServiceLabel || "Selected Service"}
                </h2>
                {activeChecklist && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#667276]">
                    <span className="rounded-full bg-[#e6f0fa] px-2.5 py-0.5 font-semibold text-[#032e60]">
                      {activeChecklist.category}
                    </span>
                    <span className="font-semibold text-[#177d70]">
                      {activeChecklist.items.length}{" "}
                      {activeChecklist.items.length === 1 ? "document" : "documents"} listed
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                data-testid="button-close-checklist-x"
                onClick={() => setPopupOpen(false)}
                aria-label="Close document checklist popup"
                title="Close (Esc)"
                className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-full bg-[#ede8dc] text-[#52616b] hover:bg-[#d96f4a] hover:text-white transition-all shadow-xs shrink-0 cursor-pointer"
              >
                <X size={19} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 custom-scrollbar space-y-3">
              {loadingDetail ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 size={28} className="animate-spin text-[#177d70]" />
                  <p className="text-sm font-semibold text-[#032e60]">
                    Loading required documents...
                  </p>
                </div>
              ) : detailError ? (
                <div className="p-5 rounded-2xl border border-red-200 bg-red-50 text-center space-y-3">
                  <AlertCircle size={26} className="mx-auto text-red-600" />
                  <p className="text-sm font-semibold text-red-800">{detailError}</p>
                  {selectedServiceId && (
                    <button
                      type="button"
                      onClick={() => fetchChecklistDetail(selectedServiceId, selectedServiceLabel)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#032e60] text-white text-xs font-bold cursor-pointer"
                    >
                      <RefreshCw size={13} /> Retry
                    </button>
                  )}
                </div>
              ) : activeChecklist && activeChecklist.items.length === 0 ? (
                <div
                  className="p-6 rounded-2xl border border-dashed border-[#d6cbb9] bg-[#fcfaf5] text-center space-y-2.5"
                  data-testid="empty-checklist-message"
                >
                  <FileText size={28} className="mx-auto text-[#177d70]" />
                  <h3 className="font-display text-base font-bold text-[#032e60]">
                    No documents configured yet
                  </h3>
                  <p className="text-xs sm:text-sm text-[#667276] max-w-md mx-auto leading-relaxed">
                    No documents are currently listed for{" "}
                    <strong className="text-[#032e60]">{activeChecklist.serviceName}</strong>.
                    Please contact Airnet Computers at{" "}
                    <strong className="text-[#032e60]">{helplinePhone}</strong> before applying.
                  </p>
                </div>
              ) : activeChecklist ? (
                <>
                  <div className="space-y-2.5" data-testid="checklist-documents-list">
                    {activeChecklist.items.map((item, idx) => {
                      const showDescription =
                        item.documentDescription &&
                        item.documentDescription.trim().toLowerCase() !==
                          (item.conditionalTag || "").trim().toLowerCase() &&
                        item.documentDescription.trim().toLowerCase() !==
                          item.documentName.trim().toLowerCase();

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[#e5dccd] bg-[#fcfaf5] p-3.5 sm:p-4 flex items-start gap-3 transition-colors hover:border-[#c8baa3]"
                        >
                          <div className="flex items-center gap-2 shrink-0 mt-0.5">
                            <CheckSquare size={16} className="text-[#177d70]" />
                            <span className="text-xs font-mono font-bold text-[#52616b]">
                              {idx + 1}.
                            </span>
                            <span className="text-base leading-none" aria-hidden="true">
                              {item.documentIcon || "📄"}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-[#032e60] leading-snug break-words">
                              {item.documentName}
                            </div>

                            {(showDescription ||
                              item.conditionalTag ||
                              (item.requirementType &&
                                item.requirementType !== "Generally Required")) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {item.requirementType &&
                                  item.requirementType !== "Generally Required" && (
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getRequirementBadgeClass(
                                        item.requirementType
                                      )}`}
                                    >
                                      {item.requirementType}
                                    </span>
                                  )}
                                {item.conditionalTag &&
                                  item.conditionalTag.toLowerCase() !== "none" && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                      ⚪ {item.conditionalTag}
                                    </span>
                                  )}
                                {showDescription && (
                                  <span className="text-xs text-[#667276] leading-snug">
                                    {item.documentDescription}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl bg-[#f4efe4] border border-[#e3d9c8] px-4 py-3 text-xs text-[#556467] leading-relaxed">
                    Please ensure all applicable documents are clear and ready before applying. For guidance, contact{" "}
                    <strong className="text-[#032e60]">{helplinePhone}</strong>.
                  </div>
                </>
              ) : null}
            </div>

            {/* Footer Actions */}
            <div className="p-4 sm:p-5 bg-[#fcfaf5] border-t border-[#e8dfcf] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="button-close-checklist-popup"
                onClick={() => setPopupOpen(false)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-full border border-[#d6cbb9] bg-white hover:bg-[#f4efe4] text-[#032e60] text-sm font-bold transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="button-copy-checklist-documents"
                disabled={
                  loadingDetail ||
                  Boolean(detailError) ||
                  !activeChecklist ||
                  activeChecklist.items.length === 0
                }
                onClick={handleCopyChecklist}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#032e60] hover:bg-[#0b477e] disabled:opacity-45 disabled:cursor-not-allowed text-[#f8f4eb] text-sm font-bold transition-colors shadow-xs cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check size={16} className="text-[#a5d8c9]" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={15} className="text-[#f2b544]" />
                    <span>Copy Documents</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
