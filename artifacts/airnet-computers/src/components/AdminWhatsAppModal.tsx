import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  MessageCircle,
  Copy,
  Check,
  X,
  ArrowUpRight,
  ShieldCheck,
  Phone,
  RotateCcw,
  FileCheck2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import {
  NotificationApplication,
  ChecklistDocumentItem,
  getAcceptedWhatsAppMessage,
  getRejectedWhatsAppMessage,
  getOnHoldWhatsAppMessage,
  getInProcessWhatsAppMessage,
  buildAcceptanceChecklistWhatsAppMessage,
  openWhatsAppChat,
  AIRNET_WHATSAPP_BUSINESS_NUMBER,
} from "../lib/whatsapp-templates";
import { getTodayDMY } from "../lib/dateUtils";

interface ResolvedChecklistService {
  id: number;
  serviceKey: string;
  serviceId?: string | null;
  serviceName: string;
  category: string;
  isActive: boolean;
  items?: ChecklistDocumentItem[];
}

interface SummaryChecklistOption {
  id: number;
  serviceKey: string;
  serviceId?: string | null;
  serviceName: string;
  category: string;
  isActive: boolean;
  itemCount: number;
}

export interface AdminWhatsAppModalProps {
  isOpen: boolean;
  status: "Accepted" | "Rejected" | "On Hold" | "In Progress" | "Under Process" | "Process" | string | null;
  application: NotificationApplication | null;
  idempotencyKey?: string;
  onClose: () => void;
  onTrackerNavigate?: () => void;
  onConfigureChecklist?: (serviceName: string) => void;
}

export function AdminWhatsAppModal({
  isOpen,
  status,
  application,
  idempotencyKey,
  onClose,
  onTrackerNavigate,
  onConfigureChecklist,
}: AdminWhatsAppModalProps) {
  const [copied, setCopied] = useState(false);

  // Acceptance Checklist Controls (only active when status === "Accepted")
  const [includeConfirmation, setIncludeConfirmation] = useState(true);
  const [includeChecklist, setIncludeChecklist] = useState(true);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [matchStatus, setMatchStatus] = useState<
    "matched" | "ambiguous_group" | "not_configured" | "disabled" | "idle"
  >("idle");
  const [selectedService, setSelectedService] = useState<ResolvedChecklistService | null>(null);
  const [checklistItems, setChecklistItems] = useState<ChecklistDocumentItem[]>([]);
  const [candidateServices, setCandidateServices] = useState<ResolvedChecklistService[]>([]);
  const [allServices, setAllServices] = useState<SummaryChecklistOption[]>([]);

  // Message editing & reset state
  const [editedMessage, setEditedMessage] = useState<string>("");
  const [isManuallyEdited, setIsManuallyEdited] = useState(false);

  // Sending, retry & idempotency states
  const [isSending, setIsSending] = useState(false);
  const [sendState, setSendState] = useState<"idle" | "sent" | "failed">("idle");
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{
    alreadySent?: boolean;
    logId?: number;
    channel?: string;
    whatsappUrl?: string;
  } | null>(null);
  const sessionKeyRef = useRef<string>("");

  const isAcceptedMode = status === "Accepted";

  // Fetch matching checklist whenever an Accepted modal opens
  useEffect(() => {
    if (!isOpen || !application || status !== "Accepted") {
      setMatchStatus("idle");
      setSelectedService(null);
      setChecklistItems([]);
      setCandidateServices([]);
      setSendState("idle");
      setSendError(null);
      setSentInfo(null);
      setIsManuallyEdited(false);
      return;
    }

    sessionKeyRef.current =
      idempotencyKey ||
      `accept-${application.customerId || "cust"}-${application.enquiryId || application.taskId || Date.now()}`;

    setIncludeConfirmation(true);
    setIncludeChecklist(true);
    setIsManuallyEdited(false);
    setSendState("idle");
    setSendError(null);
    setSentInfo(null);

    let cancelled = false;
    const loadChecklist = async () => {
      setChecklistLoading(true);
      try {
        const params = new URLSearchParams();
        if (application.serviceId) params.set("serviceId", application.serviceId);
        if (application.serviceName) params.set("serviceName", application.serviceName);
        const res = await fetch(`/api/admin/checklists/resolve?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to resolve document checklist");
        const data = await res.json();
        if (cancelled) return;

        setMatchStatus(data.matchStatus || "not_configured");
        setSelectedService(data.matchedService || null);
        setChecklistItems(Array.isArray(data.items) ? data.items : []);
        setCandidateServices(Array.isArray(data.candidateServices) ? data.candidateServices : []);
        setAllServices(Array.isArray(data.allServices) ? data.allServices : []);

        if (data.matchStatus !== "matched" || !data.items || data.items.length === 0) {
          setIncludeChecklist(false);
        }
      } catch (err) {
        console.error("[AdminWhatsAppModal] Checklist resolve failed:", err);
        if (!cancelled) {
          setMatchStatus("not_configured");
          setIncludeChecklist(false);
        }
      } finally {
        if (!cancelled) setChecklistLoading(false);
      }
    };

    loadChecklist();
    return () => {
      cancelled = true;
    };
  }, [isOpen, status, application?.customerId, application?.serviceName, application?.serviceId, idempotencyKey]);

  const handleSelectSpecificChecklist = async (checklistServiceId: number | "") => {
    if (!checklistServiceId) {
      setSelectedService(null);
      setChecklistItems([]);
      setIncludeChecklist(false);
      return;
    }

    setChecklistLoading(true);
    try {
      const res = await fetch(
        `/api/admin/checklists/resolve?checklistServiceId=${Number(checklistServiceId)}`
      );
      if (!res.ok) throw new Error("Failed to load selected checklist");
      const data = await res.json();
      setSelectedService(data.matchedService || null);
      const items = Array.isArray(data.items) ? data.items : [];
      setChecklistItems(items);
      if (data.matchedService && items.length > 0 && data.matchStatus === "matched") {
        setMatchStatus("matched");
        setIncludeChecklist(true);
      } else if (data.matchStatus === "disabled") {
        setMatchStatus("disabled");
        setIncludeChecklist(false);
      }
    } catch (err) {
      console.error("[AdminWhatsAppModal] Failed switching checklist:", err);
    } finally {
      setChecklistLoading(false);
    }
  };

  // Non-accepted fallback message (exact existing templates preserved)
  const fallbackMessage = useMemo(() => {
    if (!application || !status) return "";
    switch (status) {
      case "Accepted":
        return getAcceptedWhatsAppMessage(application);
      case "Rejected":
        return getRejectedWhatsAppMessage(application);
      case "On Hold":
        return getOnHoldWhatsAppMessage(application);
      case "In Progress":
      case "Under Process":
      case "Process":
      default:
        return getInProcessWhatsAppMessage(application);
    }
  }, [application, status]);

  const generatedAcceptedMessage = useMemo(() => {
    if (!application || !isAcceptedMode) return "";
    return buildAcceptanceChecklistWhatsAppMessage({
      customerId: application.customerId,
      customerName: application.customerName,
      serviceName: application.serviceName,
      applicationDate: application.applicationDate || getTodayDMY(),
      checklistServiceName: selectedService?.serviceName || application.serviceName,
      items: checklistItems,
      includeConfirmation,
      includeChecklist,
    });
  }, [
    application,
    isAcceptedMode,
    selectedService?.serviceName,
    checklistItems,
    includeConfirmation,
    includeChecklist,
  ]);

  // Sync generated text into editable textarea unless admin manually customized it
  useEffect(() => {
    if (!isAcceptedMode) return;
    if (!isManuallyEdited) {
      setEditedMessage(generatedAcceptedMessage);
    }
  }, [isAcceptedMode, generatedAcceptedMessage, isManuallyEdited]);

  if (!isOpen || !application || !status) return null;

  const activeMessageText = isAcceptedMode ? editedMessage : fallbackMessage;
  const rawDigits = (application.mobileNumber || "").replace(/\D/g, "");
  const cleanPhone = rawDigits.length >= 10 ? rawDigits.slice(-10) : "";

  const handleCopy = () => {
    if (activeMessageText) {
      navigator.clipboard.writeText(activeMessageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleResetToGenerated = () => {
    setEditedMessage(generatedAcceptedMessage);
    setIsManuallyEdited(false);
  };

  const handleSend = async () => {
    if (!cleanPhone || !activeMessageText.trim() || isSending) return;

    // Non-acceptance statuses preserve existing direct openWhatsAppChat cleanly
    if (!isAcceptedMode) {
      openWhatsAppChat(application.mobileNumber, activeMessageText);
      return;
    }

    if (sendState === "sent") {
      return;
    }

    setIsSending(true);
    setSendError(null);

    try {
      const res = await fetch("/api/admin/whatsapp/send-checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: sessionKeyRef.current,
          enquiryId: application.enquiryId,
          taskId: application.taskId,
          customerId: application.customerId,
          customerName: application.customerName,
          mobileNumber: cleanPhone,
          checklistServiceId: selectedService?.id ?? null,
          serviceKey: selectedService?.serviceKey ?? null,
          serviceName: application.serviceName,
          includeConfirmation,
          includeChecklist,
          checklistSnapshot: includeChecklist
            ? checklistItems.map((item, idx) => ({
                id: item.id,
                documentName: item.documentName,
                documentIcon: item.documentIcon,
                documentDescription: item.documentDescription || null,
                requirementType: item.requirementType,
                conditionalTag: item.conditionalTag || null,
                displayOrder: item.displayOrder ?? idx + 1,
              }))
            : [],
          messageContent: activeMessageText,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setSendState("failed");
        setSendError(data.error || "WhatsApp sending failed. Please retry safely.");
        return;
      }

      if (data.alreadySent) {
        setSendState("sent");
        setSentInfo({
          alreadySent: true,
          logId: data.log?.id,
          channel: data.mode,
          whatsappUrl: data.whatsappUrl,
        });
        return;
      }

      if (data.mode === "whatsapp_web" && data.whatsappUrl) {
        window.open(data.whatsappUrl, "_blank");
      }

      setSendState("sent");
      setSentInfo({
        alreadySent: false,
        logId: data.log?.id,
        channel: data.mode,
        whatsappUrl: data.whatsappUrl,
      });
    } catch (err: any) {
      setSendState("failed");
      setSendError(err?.message || "Network interruption while sending WhatsApp message.");
    } finally {
      setIsSending(false);
    }
  };

  const statusConfig =
    {
      Accepted: {
        title: "Application Accepted",
        badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-300",
        accentBorder: "border-emerald-500",
        iconColor: "text-emerald-600",
      },
      Rejected: {
        title: "Application Rejected",
        badgeColor: "bg-rose-100 text-rose-800 border-rose-300",
        accentBorder: "border-rose-500",
        iconColor: "text-rose-600",
      },
      "On Hold": {
        title: "Application On Hold",
        badgeColor: "bg-amber-100 text-amber-800 border-amber-300",
        accentBorder: "border-amber-500",
        iconColor: "text-amber-600",
      },
    }[status] || {
      title: `Application ${status}`,
      badgeColor: "bg-blue-100 text-blue-800 border-blue-300",
      accentBorder: "border-blue-500",
      iconColor: "text-blue-600",
    };

  const activeChecklistCount = checklistItems.filter((i) => i.isActive !== false).length;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 text-left"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-200 flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-gray-100 flex items-start justify-between gap-3 bg-gray-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <MessageCircle size={22} />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-lg text-gray-900 leading-snug">
                {statusConfig.title} — WhatsApp Notification
              </h3>
              <p className="text-xs text-gray-500 truncate">
                {isAcceptedMode
                  ? "Review confirmation & document checklist before sending to customer"
                  : "Notify customer from official Airnet Computers Business Account"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-gray-200 hover:bg-gray-300 text-gray-600 grid place-items-center shrink-0 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 custom-scrollbar text-xs">
          {/* Sender & Recipient Metadata Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 border border-slate-200 p-2.5 rounded-xl">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-gray-400">Official Sender Account</div>
                <div className="font-bold text-gray-800">{AIRNET_WHATSAPP_BUSINESS_NUMBER}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Phone size={15} className="text-blue-600 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-gray-400">Recipient Customer</div>
                <div className="font-bold text-gray-800">
                  {application.customerName} {cleanPhone ? `(+91 ${cleanPhone})` : "(Invalid/Missing Mobile)"}
                </div>
              </div>
            </div>
          </div>

          {!cleanPhone && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-center gap-2 font-semibold">
              <AlertTriangle size={15} className="text-rose-600 shrink-0" />
              <span>Customer mobile number is missing or invalid. Please verify before sending WhatsApp.</span>
            </div>
          )}

          {/* Application Details Summary */}
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500 font-semibold">Customer / Application ID:</span>
              <span className="font-mono font-bold text-gray-900">{application.customerId}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500 font-semibold">Selected Service:</span>
              <span className="font-bold text-gray-900 truncate max-w-[300px]">{application.serviceName}</span>
            </div>
            {application.applicationDate && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-500 font-semibold">Application Date:</span>
                <span className="font-mono font-semibold text-gray-800">{application.applicationDate}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1 border-t border-gray-200">
              <span className="text-gray-500 font-semibold">Updated Status:</span>
              <span className={`px-2 py-0.5 rounded-md font-bold text-[11px] border ${statusConfig.badgeColor}`}>
                ● Application {status}
              </span>
            </div>
          </div>

          {/* Admin Document Checklist Controls (Accepted Applications) */}
          {isAcceptedMode && (
            <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-[#032e60] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <FileCheck2 size={14} className="text-blue-600" />
                  <span>WhatsApp Message & Document Checklist Controls</span>
                </span>
                {checklistLoading && (
                  <span className="text-[11px] text-blue-700 font-semibold animate-pulse">
                    Checking checklist database...
                  </span>
                )}
              </div>

              {/* Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 p-2.5 bg-white rounded-lg border border-gray-200 cursor-pointer hover:border-blue-300">
                  <input
                    type="checkbox"
                    checked={includeConfirmation}
                    onChange={(e) => {
                      setIncludeConfirmation(e.target.checked);
                      setIsManuallyEdited(false);
                    }}
                    className="rounded text-blue-600 h-4 w-4"
                  />
                  <span className="font-semibold text-gray-800">
                    Send WhatsApp Application Confirmation
                  </span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 bg-white rounded-lg border border-gray-200 ${
                    activeChecklistCount === 0
                      ? "opacity-70 cursor-not-allowed"
                      : "cursor-pointer hover:border-blue-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={includeChecklist}
                    disabled={activeChecklistCount === 0}
                    onChange={(e) => {
                      setIncludeChecklist(e.target.checked);
                      setIsManuallyEdited(false);
                    }}
                    className="rounded text-blue-600 h-4 w-4"
                  />
                  <span className="font-semibold text-gray-800">
                    Include Required Documents Checklist
                    {activeChecklistCount > 0 && (
                      <span className="ml-1 text-[10px] font-bold text-emerald-700">
                        ({activeChecklistCount})
                      </span>
                    )}
                  </span>
                </label>
              </div>

              {/* Ambiguous Combined Public Service Selector */}
              {!checklistLoading && matchStatus === "ambiguous_group" && candidateServices.length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                  <div className="text-amber-900 font-semibold flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                    <span>
                      Multiple checklist variants apply to &ldquo;{application.serviceName}&rdquo;. Select the exact service type:
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {candidateServices.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          handleSelectSpecificChecklist(cand.id);
                          setIsManuallyEdited(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                          selectedService?.id === cand.id
                            ? "bg-[#032e60] text-white border-[#032e60]"
                            : "bg-white text-[#032e60] border-amber-300 hover:bg-amber-100"
                        }`}
                      >
                        {cand.serviceName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Not Configured / Disabled Notice + Configure / Override Controls */}
              {!checklistLoading && (matchStatus === "not_configured" || matchStatus === "disabled") && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-amber-900 font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                      <span>
                        {matchStatus === "disabled"
                          ? `Document checklist is disabled for "${selectedService?.serviceName || application.serviceName}".`
                          : "Document checklist not configured"}
                      </span>
                    </span>
                    {onConfigureChecklist && (
                      <button
                        type="button"
                        onClick={() => onConfigureChecklist(application.serviceName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#032e60] hover:bg-[#022349] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <span>Configure Checklist</span>
                        <ExternalLink size={11} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Service Checklist Switcher (always accessible so admin can switch/attach checklist if needed) */}
              {allServices.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-[11px] font-semibold text-gray-600 shrink-0">
                    Checklist Source:
                  </label>
                  <select
                    value={selectedService?.id || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleSelectSpecificChecklist(val ? Number(val) : "");
                      setIsManuallyEdited(false);
                    }}
                    className="flex-1 min-w-[200px] bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- No document checklist attached --</option>
                    {allServices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.serviceName} ({s.itemCount} docs){!s.isActive ? " [Disabled]" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Matched Checklist Summary Pills */}
              {includeChecklist && activeChecklistCount > 0 && (
                <div className="p-2.5 bg-white border border-emerald-200 rounded-lg space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    Included Checklist ({selectedService?.serviceName || application.serviceName}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {checklistItems
                      .filter((i) => i.isActive !== false)
                      .map((doc, idx) => (
                        <span
                          key={doc.id || idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-800"
                        >
                          <span>{doc.documentIcon || "📄"}</span>
                          <span>{doc.documentName}</span>
                          {doc.conditionalTag && (
                            <span className="text-[9px] font-bold text-amber-800 bg-amber-100 px-1 rounded">
                              ⚪ {doc.conditionalTag}
                            </span>
                          )}
                        </span>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Send Status / Failure + Retry Alerts */}
          {sendState === "sent" && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 flex items-center justify-between gap-2 flex-wrap font-semibold">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>
                  {sentInfo?.alreadySent
                    ? "Already sent for this application acceptance (duplicate message prevented)."
                    : "WhatsApp message initiated & snapshot logged in audit history."}
                </span>
              </div>
              {sentInfo?.whatsappUrl && (
                <a
                  href={sentInfo.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                >
                  <span>Open WhatsApp</span>
                  <ExternalLink size={11} />
                </a>
              )}
            </div>
          )}

          {sendState === "failed" && sendError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                <span>{sendError}</span>
              </div>
              <button
                type="button"
                onClick={handleSend}
                disabled={isSending}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* WhatsApp Message Preview / Editor */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <span className="text-[11px] font-bold text-gray-700">
                {isAcceptedMode ? "WhatsApp Message Preview (Editable):" : "Message Preview:"}
              </span>
              <div className="flex items-center gap-3">
                {isAcceptedMode && isManuallyEdited && (
                  <button
                    type="button"
                    onClick={handleResetToGenerated}
                    className="text-[11px] font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Reset to Generated Message</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  {copied ? "Copied to Clipboard!" : "Copy Text"}
                </button>
              </div>
            </div>

            {isAcceptedMode ? (
              <textarea
                rows={11}
                value={editedMessage}
                onChange={(e) => {
                  setEditedMessage(e.target.value);
                  setIsManuallyEdited(true);
                }}
                placeholder={
                  !includeConfirmation && !includeChecklist
                    ? "Enable confirmation or document checklist above, or write a custom message..."
                    : "WhatsApp message preview..."
                }
                className="w-full p-3 bg-slate-900 text-slate-100 rounded-xl font-mono text-[11.5px] leading-relaxed border border-slate-800 shadow-inner focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y custom-scrollbar"
              />
            ) : (
              <div className="p-3 bg-slate-900 text-slate-100 rounded-xl font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap select-all max-h-52 overflow-y-auto custom-scrollbar border border-slate-800 shadow-inner">
                {fallbackMessage}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 sm:p-4 border-t border-gray-200 bg-gray-50 flex flex-col sm:flex-row gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSend}
            disabled={!cleanPhone || !activeMessageText.trim() || isSending || (isAcceptedMode && sendState === "sent")}
            className="flex-1 flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20ba5a] disabled:opacity-55 disabled:cursor-not-allowed text-white font-bold py-2.5 px-4 rounded-xl shadow-sm transition-all cursor-pointer text-xs"
          >
            <MessageCircle size={16} />
            <span>
              {isSending
                ? "Sending..."
                : isAcceptedMode && sendState === "sent"
                ? "✓ WhatsApp Sent"
                : isAcceptedMode && sendState === "failed"
                ? "Retry Send WhatsApp"
                : isAcceptedMode
                ? "Send WhatsApp"
                : "Send on WhatsApp"}
            </span>
            <ArrowUpRight size={14} />
          </button>

          {status === "Accepted" && onTrackerNavigate && (
            <button
              type="button"
              onClick={onTrackerNavigate}
              className="flex items-center justify-center gap-1.5 bg-[#032e60] hover:bg-[#0b477e] text-white font-bold py-2.5 px-3 rounded-xl transition-colors cursor-pointer text-xs"
            >
              <span>Go to Tracker</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 font-semibold transition-colors cursor-pointer text-xs"
          >
            {isAcceptedMode ? "Cancel" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
