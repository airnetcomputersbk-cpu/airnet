import React, { useState, useEffect, useRef } from "react";
import {
  Route,
  Search,
  ExternalLink,
  Copy,
  Check,
  Phone,
  MessageCircle,
  Calendar,
  User,
  ShieldCheck,
  AlertCircle,
  Clock,
  FolderOpen,
  RefreshCw,
  FileText,
  Bookmark,
  Sparkles,
  Eye,
  EyeOff,
  KeyRound
} from "lucide-react";
import { usePathway, PathwayCustomer } from "../../context/PathwayContext";
import { formatDateTimeDMY } from "../../lib/dateUtils";
import { copyTextToClipboard } from "../../lib/clipboard";

type PopoutTab = "flow" | "details" | "notes" | "documents";

function CopyableFieldCard({
  label,
  value,
  fieldKey,
  copiedField,
  onCopy,
  mono = false,
  valueClassName = "text-slate-900",
}: {
  label: string;
  value?: string | number | null;
  fieldKey: string;
  copiedField: string | null;
  onCopy: (text: string, field: string, targetEl?: EventTarget | HTMLElement | null) => void;
  mono?: boolean;
  valueClassName?: string;
}) {
  const rawValue = value === null || value === undefined ? "" : String(value);
  const hasValue = rawValue.trim().length > 0;
  return (
    <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80 flex items-center justify-between gap-1.5 min-w-0">
      <div className="min-w-0 flex-1">
        <span className="text-[10px] text-slate-500 font-bold uppercase block leading-tight select-none">
          {label}
        </span>
        <span
          title={hasValue ? rawValue : "Not Provided"}
          className={`text-xs truncate block mt-0.5 select-text ${mono ? "font-mono" : ""} ${
            hasValue ? `font-semibold ${valueClassName}` : "text-slate-400 italic select-none"
          }`}
        >
          {hasValue ? rawValue : "Not Provided"}
        </span>
      </div>
      {hasValue && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onCopy(rawValue, fieldKey, e.currentTarget);
          }}
          className={`px-1.5 py-1 rounded border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${
            copiedField === fieldKey
              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
              : "bg-white border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-blue-50"
          }`}
          title={`Copy ${label}`}
          aria-label={`Copy ${label}`}
        >
          {copiedField === fieldKey ? (
            <>
              <Check size={11} className="text-emerald-600" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={11} />
              <span>Copy</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

export function PathwayPopoutView({
  onRestore,
  initialTab = "details",
}: {
  onRestore?: () => void;
  initialTab?: PopoutTab;
}) {
  const {
    activeCustomer,
    customers,
    isLoading,
    selectCustomer,
    refreshPathwayData,
  } = usePathway();

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<PopoutTab>(initialTab);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [revealPassword, setRevealPassword] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const copyErrorTimerRef = useRef<number | null>(null);
  const [popoutSize, setPopoutSize] = useState<{ width: number; height: number }>({
    width: 580,
    height: 680,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPopoutSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Always resolve against the latest saved customer record
  const currentCustomer: PathwayCustomer | null =
    (activeCustomer &&
      customers.find((c) => String(c.id) === String(activeCustomer.id))) ||
    activeCustomer;

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (copyErrorTimerRef.current) window.clearTimeout(copyErrorTimerRef.current);
    };
  }, []);

  // Notes & Scratchpad State
  const [noteTab, setNoteTab] = useState<"customer" | "general">("customer");
  const [generalNote, setGeneralNote] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("airnet_pathway_user_notes");
      if (saved) return JSON.parse(saved).generalNote || "";
    } catch (e) {}
    return "";
  });
  const [customerNotes, setCustomerNotes] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("airnet_pathway_user_notes");
      if (saved) return JSON.parse(saved).customerNotes || {};
    } catch (e) {}
    return {};
  });

  const activeCustKey = activeCustomer ? (activeCustomer.customerId || activeCustomer.id) : "general";
  const currentNoteText = noteTab === "general" ? generalNote : (customerNotes[activeCustKey] || "");

  const handleNoteChange = (text: string) => {
    if (noteTab === "general") {
      setGeneralNote(text);
      try {
        const saved = JSON.parse(localStorage.getItem("airnet_pathway_user_notes") || "{}");
        localStorage.setItem("airnet_pathway_user_notes", JSON.stringify({ ...saved, generalNote: text }));
      } catch (e) {}
    } else {
      const updated = { ...customerNotes, [activeCustKey]: text };
      setCustomerNotes(updated);
      try {
        const saved = JSON.parse(localStorage.getItem("airnet_pathway_user_notes") || "{}");
        localStorage.setItem("airnet_pathway_user_notes", JSON.stringify({ ...saved, customerNotes: updated }));
      } catch (e) {}
    }
  };

  const handleCopy = async (
    text: string | number | null | undefined,
    field: string,
    targetEl?: EventTarget | HTMLElement | null
  ) => {
    if (text === null || text === undefined) return;
    const rawValue = String(text);
    if (rawValue.length === 0) return;

    const ok = await copyTextToClipboard(rawValue, targetEl, containerRef.current?.ownerDocument);
    if (ok) {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (copyErrorTimerRef.current) window.clearTimeout(copyErrorTimerRef.current);
      setCopyError(null);
      setCopiedField(field);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } else {
      if (copyErrorTimerRef.current) window.clearTimeout(copyErrorTimerRef.current);
      setCopiedField(null);
      setCopyError(`Could not copy ${field}. Click Copy to retry.`);
      copyErrorTimerRef.current = window.setTimeout(() => {
        setCopyError(null);
      }, 3500);
    }
  };

  const customerList = Array.isArray(customers) ? customers : [];
  const filteredCustomers = customerList.filter((c) => {
    if (!c) return false;
    const q = (searchQuery || "").toLowerCase();
    return (
      (c.customerName || "").toLowerCase().includes(q) ||
      String(c.customerId || "").toLowerCase().includes(q) ||
      String(c.mobileNumber || "").includes(q) ||
      (c.serviceName || "").toLowerCase().includes(q)
    );
  });

  const embedOrigin = typeof window !== "undefined" && window.location.port !== "5000" ? window.location.origin : "http://localhost:5001";
  const bookmarkletCode = `javascript:(function(){var s=document.createElement('script');s.src='${embedOrigin}/api/pathway/embed.js?t='+Date.now();document.body.appendChild(s);})();`;

  return (
    <div ref={containerRef} className="h-screen overflow-hidden bg-slate-100 flex flex-col font-sans text-slate-800">
      {/* Popout Header */}
      <header className="bg-gradient-to-r from-[#022349] via-[#032e60] to-[#044085] text-white p-3 flex items-center justify-between gap-2 shadow-md shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-cyan-500 to-blue-500 flex items-center justify-center shrink-0">
            <Route className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-sm tracking-tight flex items-center gap-1.5 min-w-0">
              <span className="truncate">
                {popoutSize.width < 360 && activeCustomer ? activeCustomer.customerName : "Airnet Pathway"}
              </span>
              {popoutSize.width >= 380 && (
                <span className="text-[10px] font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 px-1.5 py-0.2 rounded shrink-0">
                  Popout Companion
                </span>
              )}
            </h1>
            {popoutSize.width >= 380 && (
              <p className="text-[10px] text-blue-200/80 truncate">
                Floating dossier for external websites & government portals
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {onRestore && (
            <button
              type="button"
              onClick={onRestore}
              className="px-2.5 py-1 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 rounded-lg text-xs font-bold transition-colors cursor-pointer"
              title="Dock back to main Airnet window"
            >
              Dock Back
            </button>
          )}
          <button
            type="button"
            onClick={refreshPathwayData}
            disabled={isLoading}
            className="p-1.5 text-cyan-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
            title="Refresh Data from Airnet Server"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* Customer Quick Selector & Search */}
      <div className="p-3 bg-white border-b border-slate-200 shrink-0 space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customer name, phone, or ID..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-500 text-slate-800"
          />
        </div>

        <select
          value={activeCustomer?.id || ""}
          onChange={(e) => {
            const found = customers.find((c) => String(c.id) === e.target.value);
            if (found) selectCustomer(found);
          }}
          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
        >
          {filteredCustomers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.customerName} ({c.customerId || "ID"}) - {c.serviceName}
            </option>
          ))}
        </select>
      </div>

      {/* Customer Quick Identity Card */}
      {activeCustomer ? (
        <div className="p-3 bg-gradient-to-r from-blue-50 to-indigo-50/50 border-b border-blue-100 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-slate-900 truncate">
                  {currentCustomer?.customerName || activeCustomer.customerName}
                </span>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCopy(currentCustomer?.customerName || activeCustomer.customerName, "name", e.currentTarget);
                  }}
                  className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  title="Copy Customer Name"
                >
                  {copiedField === "name" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                </button>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-600 flex-wrap">
                <span className="font-semibold text-blue-700 bg-blue-100/70 px-1.5 py-0.2 rounded text-[11px]">
                  {currentCustomer?.serviceName || activeCustomer.serviceName}
                </span>
                {(currentCustomer?.mobileNumber || activeCustomer.mobileNumber) && (
                  <span className="flex items-center gap-1 font-mono text-slate-700 text-[11px]">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span>{currentCustomer?.mobileNumber || activeCustomer.mobileNumber}</span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopy(currentCustomer?.mobileNumber || activeCustomer.mobileNumber, "phone", e.currentTarget);
                      }}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      title="Copy Phone"
                    >
                      {copiedField === "phone" ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    </button>
                    <a
                      href={`https://wa.me/91${(currentCustomer?.mobileNumber || activeCustomer.mobileNumber || "").replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 hover:text-emerald-700"
                      title="WhatsApp"
                    >
                      <MessageCircle size={12} />
                    </a>
                  </span>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                activeCustomer.applicationStatus === "Completed"
                  ? "bg-emerald-100 text-emerald-800"
                  : activeCustomer.applicationStatus === "In Progress"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-blue-100 text-blue-800"
              }`}>
                {activeCustomer.applicationStatus || "In Progress"}
              </span>
              <div className="text-xs font-extrabold text-[#032e60] mt-1">
                {activeCustomer.progressPercent ?? 30}%
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 text-center text-xs text-slate-500 bg-white border-b border-slate-200">
          No customer selected. Please select a customer above.
        </div>
      )}

      {/* Internal Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-2 pt-2 gap-2 shrink-0 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("flow")}
          className={`pb-2 text-[11px] sm:text-xs font-bold transition-colors border-b-2 flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            activeTab === "flow" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"
          }`}
        >
          <Route className="w-3.5 h-3.5 shrink-0" />
          <span>Stage Pipeline</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("details")}
          className={`pb-2 text-[11px] sm:text-xs font-bold transition-colors border-b-2 flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            activeTab === "details" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Details & Form Fields</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("notes")}
          className={`pb-2 text-[11px] sm:text-xs font-bold transition-colors border-b-2 flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            activeTab === "notes" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>Notes & Scratchpad</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("documents")}
          className={`pb-2 text-[11px] sm:text-xs font-bold transition-colors border-b-2 flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            activeTab === "documents" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Documents</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
        {activeCustomer ? (
          <>
            {activeTab === "flow" && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Application Milestones
                </div>
                {activeCustomer.steps && activeCustomer.steps.length > 0 ? (
                  activeCustomer.steps.map((s, idx) => (
                    <div key={s.id || idx} className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-start gap-2 text-xs">
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-white shrink-0 mt-0.5 ${
                        s.status === "completed" ? "bg-emerald-500" : s.status === "in-progress" ? "bg-blue-600" : "bg-slate-300 text-slate-600"
                      }`}>
                        {s.status === "completed" ? "✓" : idx + 1}
                      </div>
                      <div className="flex-1">
                        <div className="font-semibold text-slate-900">{s.title}</div>
                        {s.note && <div className="text-[11px] text-slate-500 mt-0.5">{s.note}</div>}
                      </div>
                      <span className="text-[10px] text-slate-500 capitalize">{s.status}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-6 text-xs text-slate-400">No milestones recorded.</div>
                )}
              </div>
            )}

            {activeTab === "details" && (
              <div className="space-y-2">
                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5 text-xs">
                  {/* Header */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <span className="font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5 select-none">
                      <KeyRound size={13} className="text-blue-600" />
                      <span>Forms & Details</span>
                    </span>
                    {copyError ? (
                      <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                        ! {copyError}
                      </span>
                    ) : copiedField && copiedField !== "all" ? (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        ✓ Copied {copiedField}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 select-none">
                        {popoutSize.width < 340 ? "Compact View" : "2-Column View"}
                      </span>
                    )}
                  </div>

                  {/* Two-Column Forms & Details Grid */}
                  <div className={`grid gap-2 ${popoutSize.width < 340 ? "grid-cols-1" : "grid-cols-2"}`}>
                    <CopyableFieldCard
                      label="Customer ID"
                      value={currentCustomer?.customerId}
                      fieldKey="ID"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      mono
                    />

                    <CopyableFieldCard
                      label="Customer Name"
                      value={currentCustomer?.customerName}
                      fieldKey="Name"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                    />

                    <CopyableFieldCard
                      label="Service Name"
                      value={currentCustomer?.serviceName}
                      fieldKey="Service"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      valueClassName="text-blue-700"
                    />

                    <CopyableFieldCard
                      label="Mobile Number"
                      value={currentCustomer?.mobileNumber}
                      fieldKey="Mobile"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      mono
                    />

                    <CopyableFieldCard
                      label="Aadhaar Number"
                      value={currentCustomer?.aadhaarNumber}
                      fieldKey="Aadhaar"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      mono
                    />

                    <CopyableFieldCard
                      label="Email ID"
                      value={currentCustomer?.emailId}
                      fieldKey="Email"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                    />

                    <CopyableFieldCard
                      label="Portal Username"
                      value={currentCustomer?.username}
                      fieldKey="Username"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      mono
                    />

                    {/* 8. Password */}
                    <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80 flex items-center justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] text-slate-500 font-bold uppercase block leading-tight select-none">
                          Portal Password
                        </span>
                        <span
                          className={`font-mono text-xs truncate block mt-0.5 select-text ${
                            currentCustomer?.password ? "font-semibold text-slate-900" : "text-slate-400 italic select-none"
                          }`}
                        >
                          {currentCustomer?.password
                            ? revealPassword
                              ? currentCustomer.password
                              : currentCustomer.maskedPassword || "••••••••"
                            : "Not Provided"}
                        </span>
                      </div>
                      {currentCustomer?.password && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevealPassword(!revealPassword);
                            }}
                            className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
                            title={revealPassword ? "Mask password" : "Show password"}
                            aria-label={revealPassword ? "Mask password" : "Show password"}
                          >
                            {revealPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(currentCustomer.password || "", "Password", e.currentTarget);
                            }}
                            className={`px-1.5 py-1 rounded border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              copiedField === "Password"
                                ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                                : "bg-white border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                            }`}
                            title="Copy Portal Password"
                            aria-label="Copy Portal Password"
                          >
                            {copiedField === "Password" ? (
                              <>
                                <Check size={11} className="text-emerald-600" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={11} />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    <CopyableFieldCard
                      label="Ack / App Number"
                      value={currentCustomer?.acknowledgementNumber || currentCustomer?.applicationNumber}
                      fieldKey="AppNo"
                      copiedField={copiedField}
                      onCopy={handleCopy}
                      mono
                    />

                    {/* 10. Official Portal Link */}
                    <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80 flex items-center justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] text-slate-500 font-bold uppercase block leading-tight select-none">
                          Official Portal
                        </span>
                        {currentCustomer?.applyUrl ? (
                          <a
                            href={currentCustomer.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 font-semibold truncate max-w-full mt-0.5 select-text"
                          >
                            <span>Open Portal</span>
                            <ExternalLink size={11} className="shrink-0" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400 italic block mt-0.5 select-none">Direct Dept</span>
                        )}
                      </div>
                      {currentCustomer?.applyUrl && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(currentCustomer.applyUrl || "", "PortalUrl", e.currentTarget);
                          }}
                          className={`px-1.5 py-1 rounded border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${
                            copiedField === "PortalUrl"
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                              : "bg-white border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                          }`}
                          title="Copy Portal URL"
                          aria-label="Copy Portal URL"
                        >
                          {copiedField === "PortalUrl" ? (
                            <>
                              <Check size={11} className="text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Dynamic / Optional Extra Fields (if configured on customer record) */}
                    {(() => {
                      const extraSource =
                        (currentCustomer as any)?.customFields ||
                        (currentCustomer as any)?.extraFields ||
                        (currentCustomer as any)?.additionalFields;
                      if (!extraSource || typeof extraSource !== "object") return null;
                      const entries = Array.isArray(extraSource)
                        ? extraSource.map((item: any, idx: number) => [
                            String(item?.label || item?.name || `Field ${idx + 1}`),
                            item?.value,
                          ])
                        : Object.entries(extraSource);
                      return entries
                        .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== "")
                        .map(([k, val]) => (
                          <CopyableFieldCard
                            key={`dyn-${String(k)}`}
                            label={String(k)}
                            value={String(val)}
                            fieldKey={String(k)}
                            copiedField={copiedField}
                            onCopy={handleCopy}
                          />
                        ));
                    })()}
                  </div>

                  {currentCustomer?.notes && (
                    <div className="p-2 bg-amber-50 rounded-lg text-amber-900 text-[11px] flex items-start justify-between gap-2">
                      <div className="select-text">
                        <strong>Notes:</strong> {currentCustomer.notes}
                      </div>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(currentCustomer.notes || "", "DetailsNotes", e.currentTarget);
                        }}
                        className="p-1 text-amber-700 hover:text-amber-900 hover:bg-amber-100 rounded shrink-0 cursor-pointer"
                        title="Copy Notes"
                        aria-label="Copy Notes"
                      >
                        {copiedField === "DetailsNotes" ? (
                          <Check size={12} className="text-emerald-600" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!currentCustomer) return;
                      const summary = [
                        "CUSTOMER DOSSIER (Airnet Computers)",
                        `Customer ID: ${currentCustomer.customerId || "Not Provided"}`,
                        `Customer Name: ${currentCustomer.customerName || "Not Provided"}`,
                        `Service Name: ${currentCustomer.serviceName || "Not Provided"}`,
                        `Mobile Number: ${currentCustomer.mobileNumber || "Not Provided"}`,
                        `Aadhaar Number: ${currentCustomer.aadhaarNumber || "Not Provided"}`,
                        `Email ID: ${currentCustomer.emailId || "Not Provided"}`,
                        `Username: ${currentCustomer.username || "Not Provided"}`,
                        `Password: ${currentCustomer.password || "Not Provided"}`,
                        `Acknowledgement Number: ${currentCustomer.acknowledgementNumber || currentCustomer.applicationNumber || "Not Provided"}`,
                        currentCustomer.notes ? `Notes: ${currentCustomer.notes}` : "",
                      ]
                        .filter(Boolean)
                        .join("\n");
                      handleCopy(summary, "all", e.currentTarget);
                    }}
                    className="w-full mt-1 py-2 bg-[#022349] hover:bg-[#032e60] text-white rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedField === "all" ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copiedField === "all" ? "Copied All Form Fields!" : "Copy All Form Fields to Clipboard"}</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === "notes" && (
              <div className="space-y-3">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">📝 Notes & Scratchpad</span>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                        Auto-Saved
                      </span>
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setNoteTab("customer")}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded transition-all cursor-pointer ${
                          noteTab === "customer" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {(currentCustomer?.customerName || activeCustomer?.customerName || "Customer").split(" ")[0]} Note
                      </button>
                      <button
                        type="button"
                        onClick={() => setNoteTab("general")}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded transition-all cursor-pointer ${
                          noteTab === "general" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Scratchpad
                      </button>
                    </div>
                  </div>

                  {/* Toolbar */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = `[Customer Info]\nName: ${activeCustomer.customerName}\nMobile: ${activeCustomer.mobileNumber}\nApp No: ${activeCustomer.applicationNumber || "-"}\nService: ${activeCustomer.serviceName}\n---\n`;
                        handleNoteChange(currentNoteText ? `${currentNoteText}\n${snippet}` : snippet);
                      }}
                      className="text-[10px] font-semibold px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200 cursor-pointer"
                    >
                      + Customer Info
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        const timeStamp = `[${formatDateTimeDMY(now)}] `;
                        handleNoteChange(currentNoteText ? `${currentNoteText} ${timeStamp}` : timeStamp);
                      }}
                      className="text-[10px] font-semibold px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200 cursor-pointer"
                    >
                      + Timestamp
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm("Clear this note?")) {
                          handleNoteChange("");
                        }
                      }}
                      className="text-[10px] font-semibold px-2 py-0.5 text-red-600 hover:bg-red-50 rounded cursor-pointer ml-auto"
                    >
                      Clear
                    </button>
                  </div>

                  {/* Textarea */}
                  <textarea
                    rows={6}
                    value={currentNoteText}
                    onChange={(e) => handleNoteChange(e.target.value)}
                    placeholder={
                      noteTab === "customer"
                        ? `Write specific notes, application notes, or pending items for ${activeCustomer.customerName}...`
                        : "Write quick notes, reference numbers, or clipboard text here across all tabs..."
                    }
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 bg-slate-50/50 resize-y"
                  />

                  {/* Copy Button & Stats */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-slate-500 font-mono">
                      {currentNoteText.length} chars • {currentNoteText.trim().split(/\s+/).filter(Boolean).length} words
                    </span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopy(currentNoteText, "note", e.currentTarget);
                      }}
                      disabled={!currentNoteText}
                      className="px-3 py-1.5 bg-[#022349] hover:bg-[#032e60] disabled:opacity-40 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                    >
                      {copiedField === "note" ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      <span>{copiedField === "note" ? "Copied Accurately!" : "Copy Notes Accurately"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "documents" && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Uploaded Customer Files
                </div>
                {activeCustomer.documents && activeCustomer.documents.length > 0 ? (
                  activeCustomer.documents.map((doc) => (
                    <a
                      key={doc.id}
                      href={`/api/documents/${doc.id}/download`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="font-semibold text-slate-800 truncate">{doc.fileName}</span>
                      </div>
                      <span className="text-[10px] text-blue-600 font-bold shrink-0">Open ↗</span>
                    </a>
                  ))
                ) : (
                  <div className="text-center py-6 text-xs text-slate-400">No documents found.</div>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Bottom Bookmarklet Quick Access Footer */}
      <footer className="p-2.5 bg-slate-200 border-t border-slate-300 text-[11px] text-slate-600 flex items-center justify-between shrink-0">
        <span>💡 Use on any website:</span>
        <a
          ref={(el) => {
            if (el) el.setAttribute("href", bookmarkletCode);
          }}
          href="#bookmarklet"
          onClick={(e) => {
            e.preventDefault();
            handleCopy(bookmarkletCode, "bmark", e.currentTarget);
          }}
          className="text-blue-700 hover:underline font-bold flex items-center gap-1 cursor-pointer"
          title="Click to copy bookmarklet code or drag to your bookmarks bar"
        >
          <Bookmark size={11} />
          <span>{copiedField === "bmark" ? "Copied Bookmarklet!" : "Copy Bookmarklet Link"}</span>
        </a>
      </footer>
    </div>
  );
}

export default function PathwayPopout() {
  return <PathwayPopoutView />;
}
