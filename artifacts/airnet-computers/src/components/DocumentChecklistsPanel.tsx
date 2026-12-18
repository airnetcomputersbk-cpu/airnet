import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  Eye,
  RotateCcw,
  FileCheck2,
  Power,
  MessageCircle,
  Copy,
  AlertCircle,
  Calendar,
} from "lucide-react";
import { useModal } from "../context/ModalContext";
import { useLiveSync } from "../hooks/useLiveSync";
import { formatDateDMY, getTodayDMY } from "../lib/dateUtils";
import {
  buildAcceptanceChecklistWhatsAppMessage,
  ChecklistDocumentItem,
} from "../lib/whatsapp-templates";

export interface ChecklistServiceRecord {
  id: number;
  serviceKey: string;
  serviceId?: string | null;
  serviceName: string;
  category: string;
  isActive: boolean;
  displayOrder: number;
  updatedAt: string;
  items: Array<
    ChecklistDocumentItem & {
      id: number;
      checklistServiceId: number;
      displayOrder: number;
      isActive: boolean;
      updatedAt: string;
    }
  >;
}

const REQUIREMENT_TYPES = [
  "Generally Required",
  "Mandatory",
  "Conditional",
  "Optional",
] as const;

const QUICK_ICONS = ["🪪", "📄", "📑", "🎓", "📸", "✍️", "🏠", "📜", "🏥", "💍", "🏦", "🧾", "🔐", "🆔", "👪", "📘", "📰", "🩺", "📝"];

const CATEGORIES = [
  "All",
  "Certificates",
  "Birth, Death and Marriage",
  "Government and Identity Services",
  "Employment and Scholarships",
  "General",
];

function getRequirementBadgeClass(type: string) {
  switch (type) {
    case "Mandatory":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Conditional":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Optional":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

export default function DocumentChecklistsPanel({
  preselectServiceName,
}: {
  preselectServiceName?: string | null;
}) {
  const { showSuccess, showError, showWarning, confirm, confirmDelete } = useModal();
  const [services, setServices] = useState<ChecklistServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Add / Edit Document Modal
  const [docModal, setDocModal] = useState<{
    mode: "add" | "edit";
    itemId?: number;
    documentName: string;
    documentIcon: string;
    documentDescription: string;
    requirementType: string;
    conditionalTag: string;
    isActive: boolean;
  } | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);

  // Add New Checklist Service Modal
  const [newServiceModal, setNewServiceModal] = useState<{
    serviceName: string;
    category: string;
    initialDocsText: string;
  } | null>(null);
  const [savingNewService, setSavingNewService] = useState(false);

  // Edit Service Metadata Modal
  const [editingServiceMeta, setEditingServiceMeta] = useState<{
    id: number;
    serviceName: string;
    category: string;
  } | null>(null);

  // WhatsApp Preview Modal
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const fetchChecklists = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/admin/checklists");
      if (!res.ok) throw new Error("Failed to fetch document checklists");
      const data = await res.json();
      const list: ChecklistServiceRecord[] = data.services || [];
      setServices(list);
      if (silent && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("airnet_checklists_updated"));
        try {
          localStorage.setItem("airnet_checklists_updated", String(Date.now()));
        } catch {
          // Ignore storage errors
        }
      }
      setSelectedServiceId((curr) => {
        if (curr && list.some((s) => s.id === curr)) return curr;
        if (preselectServiceName) {
          const matched = list.find(
            (s) => s.serviceName.toLowerCase() === preselectServiceName.toLowerCase()
          );
          if (matched) return matched.id;
        }
        return list[0]?.id ?? null;
      });
    } catch (err: any) {
      console.error(err);
      if (!silent) showError("Load Failed", err.message || "Could not load document checklists.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchChecklists();
  }, []);

  useEffect(() => {
    if (preselectServiceName && services.length > 0) {
      const matched = services.find(
        (s) => s.serviceName.toLowerCase() === preselectServiceName.toLowerCase()
      );
      if (matched) {
        setSelectedServiceId(matched.id);
      } else {
        setNewServiceModal({
          serviceName: preselectServiceName,
          category: "General",
          initialDocsText: "",
        });
      }
    }
  }, [preselectServiceName]);

  useLiveSync("checklists", () => {
    fetchChecklists(true);
  });

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const matchesCat = categoryFilter === "All" || s.category === categoryFilter;
      const matchesSearch =
        !q ||
        s.serviceName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.items.some((i) => i.documentName.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [services, search, categoryFilter]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const previewMessage = useMemo(() => {
    if (!selectedService) return "";
    return buildAcceptanceChecklistWhatsAppMessage({
      customerId: "AN-10421",
      customerName: "Customer Name",
      serviceName: selectedService.serviceName,
      applicationDate: getTodayDMY(),
      checklistServiceName: selectedService.serviceName,
      items: selectedService.items.filter((i) => i.isActive),
      includeConfirmation: true,
      includeChecklist: true,
    });
  }, [selectedService]);

  const handleToggleServiceActive = async (svc: ChecklistServiceRecord) => {
    try {
      const res = await fetch(`/api/admin/checklists/services/${svc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !svc.isActive }),
      });
      if (!res.ok) throw new Error("Failed to toggle checklist status");
      await fetchChecklists(true);
      showSuccess(
        !svc.isActive ? "Checklist Enabled" : "Checklist Disabled",
        `Document checklist for "${svc.serviceName}" is now ${!svc.isActive ? "Active" : "Inactive"}.`
      );
    } catch (err: any) {
      showError("Update Failed", err.message || "Could not update status.");
    }
  };

  const handleSaveServiceMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingServiceMeta || !editingServiceMeta.serviceName.trim()) return;
    try {
      const res = await fetch(`/api/admin/checklists/services/${editingServiceMeta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceName: editingServiceMeta.serviceName.trim(),
          category: editingServiceMeta.category,
        }),
      });
      if (!res.ok) throw new Error("Failed to update service details");
      setEditingServiceMeta(null);
      await fetchChecklists(true);
      showSuccess("Service Updated", "Checklist service name and category updated.");
    } catch (err: any) {
      showError("Update Failed", err.message || "Could not update service metadata.");
    }
  };

  const handleCreateNewService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceModal || !newServiceModal.serviceName.trim()) {
      showWarning("Missing Name", "Please enter the service name.");
      return;
    }
    setSavingNewService(true);
    try {
      const parsedItems = newServiceModal.initialDocsText
        .split(/\r?\n|,/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const hasIfApplicable = /\(\s*if applicable\s*\)/i.test(line);
          const hasIfAvailable = /\(\s*if available\s*\)/i.test(line);
          const cleanName = line
            .replace(/\(\s*if applicable\s*\)/gi, "")
            .replace(/\(\s*if available\s*\)/gi, "")
            .trim();
          return {
            documentName: cleanName || line,
            documentIcon: "📄",
            documentDescription: hasIfApplicable
              ? "If Applicable"
              : hasIfAvailable
              ? "If Available"
              : null,
            requirementType: hasIfApplicable || hasIfAvailable ? "Conditional" : "Generally Required",
            conditionalTag: hasIfApplicable
              ? "If Applicable"
              : hasIfAvailable
              ? "If Available"
              : null,
          };
        });

      const res = await fetch("/api/admin/checklists/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceName: newServiceModal.serviceName.trim(),
          category: newServiceModal.category,
          items: parsedItems,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to create service checklist");
      }
      const created = await res.json();
      setNewServiceModal(null);
      await fetchChecklists(true);
      setSelectedServiceId(created.id);
      showSuccess("Checklist Created", `Created document checklist for "${created.serviceName}".`);
    } catch (err: any) {
      showError("Creation Failed", err.message || "Could not create checklist.");
    } finally {
      setSavingNewService(false);
    }
  };

  const handleDeleteService = async (svc: ChecklistServiceRecord) => {
    await confirmDelete({
      title: "Delete Service Checklist?",
      message: "Previously sent customer WhatsApp audit logs will remain unchanged.",
      itemName: svc.serviceName,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/checklists/services/${svc.id}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("Failed to delete service checklist");
        await fetchChecklists(true);
      },
    });
  };

  const handleSaveDocumentItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService || !docModal || !docModal.documentName.trim()) {
      showWarning("Missing Document Name", "Please enter a required document name.");
      return;
    }

    setSavingDoc(true);
    try {
      const payload = {
        documentName: docModal.documentName.trim(),
        documentIcon: docModal.documentIcon.trim() || "📄",
        documentDescription: docModal.documentDescription.trim() || null,
        requirementType: docModal.requirementType,
        conditionalTag:
          docModal.requirementType === "Conditional" && docModal.conditionalTag !== "None"
            ? docModal.conditionalTag
            : null,
        isActive: docModal.isActive,
      };

      const url =
        docModal.mode === "add"
          ? `/api/admin/checklists/services/${selectedService.id}/items`
          : `/api/admin/checklists/items/${docModal.itemId}`;
      const method = docModal.mode === "add" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Failed to save document requirement");
      setDocModal(null);
      await fetchChecklists(true);
      showSuccess(
        docModal.mode === "add" ? "Document Added" : "Document Updated",
        `"${payload.documentName}" saved to ${selectedService.serviceName}.`
      );
    } catch (err: any) {
      showError("Save Failed", err.message || "Could not save document requirement.");
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteItem = async (item: ChecklistServiceRecord["items"][number]) => {
    await confirmDelete({
      title: "Delete Document Requirement?",
      message: "Remove this document from future checklists? Historical sent messages remain unchanged.",
      itemName: item.documentName,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/checklists/items/${item.id}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("Failed to delete document item");
        await fetchChecklists(true);
      },
    });
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    if (!selectedService) return;
    const items = [...selectedService.items];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const [moved] = items.splice(index, 1);
    items.splice(targetIdx, 0, moved);

    // Optimistic update
    setServices((prev) =>
      prev.map((s) => (s.id === selectedService.id ? { ...s, items } : s))
    );

    try {
      const res = await fetch(`/api/admin/checklists/services/${selectedService.id}/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: items.map((i) => i.id) }),
      });
      if (!res.ok) throw new Error("Failed to save display order");
      await fetchChecklists(true);
    } catch (err: any) {
      showError("Reorder Failed", err.message || "Could not reorder items.");
      fetchChecklists(true);
    }
  };

  const handleRestoreDefaults = async (serviceKey?: string) => {
    const confirmed = await confirm({
      title: serviceKey ? "Restore Default Checklist?" : "Restore All DOCX Defaults?",
      message: serviceKey
        ? "Restore this service's document list to the original Service name 1.docx requirements? Past WhatsApp logs will remain unchanged."
        : "Restore all 26 default DOCX checklists to their original requirements? Past WhatsApp logs will remain unchanged.",
      confirmText: "Restore Defaults",
    });
    if (!confirmed) return;

    try {
      const res = await fetch("/api/admin/checklists/restore-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(serviceKey ? { serviceKey } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to restore defaults");
      }
      await fetchChecklists(true);
      showSuccess("Defaults Restored", "Document checklist requirements restored from DOCX baseline.");
    } catch (err: any) {
      showError("Restore Failed", err.message || "Could not restore default checklist.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search checklist services or documents..."
              className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50/60"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs font-semibold text-gray-700 bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "All" ? "All Categories" : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleRestoreDefaults()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors cursor-pointer"
            title="Restore all 26 default service checklists from Service name 1.docx"
          >
            <RotateCcw size={14} />
            <span>Restore All Defaults</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setNewServiceModal({
                serviceName: "",
                category: "General",
                initialDocsText: "",
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Service Checklist</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout: Responsive on Mobile, Tablet, Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Searchable Services List */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Configured Services ({filteredServices.length})
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-gray-500">Loading document checklists...</div>
          ) : filteredServices.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-500">
              No matching service checklist found.
            </div>
          ) : (
            <div className="max-h-[540px] overflow-y-auto divide-y divide-gray-100 custom-scrollbar">
              {filteredServices.map((svc) => {
                const isSelected = svc.id === selectedServiceId;
                const activeCount = svc.items.filter((i) => i.isActive).length;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => setSelectedServiceId(svc.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected
                        ? "bg-blue-50/80 border-l-4 border-l-[#2563eb]"
                        : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#032e60] truncate">
                        {svc.serviceName}
                      </div>
                      <div className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{svc.category}</span>
                        <span>•</span>
                        <span>{activeCount} docs</span>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        svc.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-gray-200 text-gray-600"
                      }`}
                    >
                      {svc.isActive ? "Active" : "Disabled"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Service Document Requirements Editor */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {selectedService ? (
            <>
              {/* Service Header */}
              <div className="p-4 sm:p-5 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-[#032e60] truncate">
                      {selectedService.serviceName}
                    </h2>
                    <span className="text-[11px] font-mono bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded">
                      ID: {selectedService.serviceKey}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingServiceMeta({
                          id: selectedService.id,
                          serviceName: selectedService.serviceName,
                          category: selectedService.category,
                        })
                      }
                      className="p-1 text-gray-400 hover:text-blue-600 rounded cursor-pointer"
                      title="Edit Service Name / Category"
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex items-center gap-3 flex-wrap">
                    <span>Category: <strong>{selectedService.category}</strong></span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12} />
                      Updated: {formatDateDMY(selectedService.updatedAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Eye size={14} />
                    <span>Preview WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleServiceActive(selectedService)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                      selectedService.isActive
                        ? "bg-white border-amber-300 text-amber-800 hover:bg-amber-50"
                        : "bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                    title={selectedService.isActive ? "Disable this checklist" : "Enable this checklist"}
                  >
                    <Power size={13} />
                    <span>{selectedService.isActive ? "Disable" : "Enable"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRestoreDefaults(selectedService.serviceKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 text-gray-600 text-xs font-semibold cursor-pointer"
                    title="Restore default DOCX items for this service"
                  >
                    <RotateCcw size={13} />
                    <span className="hidden sm:inline">Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteService(selectedService)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete Checklist Service"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {!selectedService.isActive && (
                <div className="mx-4 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-xs text-amber-900">
                  <AlertCircle size={15} className="text-amber-600 shrink-0" />
                  <span>
                    This service checklist is currently <strong>Disabled</strong>. It will not be auto-included in acceptance messages until re-enabled.
                  </span>
                </div>
              )}

              {/* Documents List Header */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <FileCheck2 size={14} className="text-blue-600" />
                    <span>Required Documents ({selectedService.items.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDocModal({
                        mode: "add",
                        documentName: "",
                        documentIcon: "📄",
                        documentDescription: "",
                        requirementType: "Generally Required",
                        conditionalTag: "None",
                        isActive: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#032e60] hover:bg-[#022349] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Document</span>
                  </button>
                </div>

                {selectedService.items.length === 0 ? (
                  <div className="p-8 text-center border border-dashed border-gray-200 rounded-xl text-xs text-gray-500">
                    No documents configured yet for this service. Click &ldquo;Add Document&rdquo; to add requirements.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedService.items.map((item, idx) => (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          item.isActive
                            ? "bg-white border-gray-200 hover:border-blue-200"
                            : "bg-gray-50 border-gray-200 opacity-65"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="text-xs font-mono font-bold text-gray-400 mt-0.5 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="text-base leading-none mt-0.5 shrink-0">
                            {item.documentIcon || "📄"}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-gray-900 break-words">
                              {item.documentName}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getRequirementBadgeClass(
                                  item.requirementType
                                )}`}
                              >
                                {item.requirementType}
                              </span>
                              {item.conditionalTag && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                  ⚪ {item.conditionalTag}
                                </span>
                              )}
                              {item.documentDescription &&
                                item.documentDescription.toLowerCase() !==
                                  (item.conditionalTag || "").toLowerCase() && (
                                  <span className="text-[11px] text-gray-500">
                                    {item.documentDescription}
                                  </span>
                                )}
                              {!item.isActive && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-200 text-gray-600">
                                  Hidden
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveItem(idx, -1)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedService.items.length - 1}
                            onClick={() => handleMoveItem(idx, 1)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDocModal({
                                mode: "edit",
                                itemId: item.id,
                                documentName: item.documentName,
                                documentIcon: item.documentIcon || "📄",
                                documentDescription: item.documentDescription || "",
                                requirementType: item.requirementType || "Generally Required",
                                conditionalTag: item.conditionalTag || "None",
                                isActive: item.isActive,
                              })
                            }
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
                            title="Edit Document Requirement"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                            title="Delete Document Requirement"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-sm text-gray-500">
              Select a service from the left to view and manage its document checklist.
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          MODAL: ADD / EDIT DOCUMENT REQUIREMENT
         ===================================================================== */}
      {docModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDocModal(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-4 sm:p-5 bg-[#032e60] text-white flex items-center justify-between">
              <h3 className="font-bold text-base">
                {docModal.mode === "add" ? "Add Document Requirement" : "Edit Document Requirement"}
              </h3>
              <button
                type="button"
                onClick={() => setDocModal(null)}
                className="text-white/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDocumentItem} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Document Name *
                </label>
                <input
                  type="text"
                  required
                  value={docModal.documentName}
                  onChange={(e) => setDocModal({ ...docModal, documentName: e.target.value })}
                  placeholder="e.g. Aadhaar Card, Ration Card, Transfer Certificate"
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Document Icon
                </label>
                <div className="flex items-center gap-2 mb-1.5">
                  <input
                    type="text"
                    value={docModal.documentIcon}
                    onChange={(e) => setDocModal({ ...docModal, documentIcon: e.target.value })}
                    className="w-16 text-center border border-gray-300 rounded-lg p-2 text-base"
                    maxLength={4}
                  />
                  <div className="flex items-center gap-1 flex-wrap">
                    {QUICK_ICONS.slice(0, 10).map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setDocModal({ ...docModal, documentIcon: ic })}
                        className={`w-7 h-7 rounded border text-sm flex items-center justify-center cursor-pointer ${
                          docModal.documentIcon === ic
                            ? "bg-blue-50 border-blue-400"
                            : "bg-gray-50 border-gray-200 hover:bg-gray-100"
                        }`}
                      >
                        {ic}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Classification
                  </label>
                  <select
                    value={docModal.requirementType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDocModal({
                        ...docModal,
                        requirementType: val,
                        conditionalTag:
                          val === "Conditional" && docModal.conditionalTag === "None"
                            ? "If Applicable"
                            : val !== "Conditional"
                            ? "None"
                            : docModal.conditionalTag,
                      });
                    }}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    {REQUIREMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Conditional Tag
                  </label>
                  <select
                    value={docModal.conditionalTag}
                    disabled={docModal.requirementType !== "Conditional"}
                    onChange={(e) => setDocModal({ ...docModal, conditionalTag: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm disabled:bg-gray-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="None">None</option>
                    <option value="If Applicable">⚪ If Applicable</option>
                    <option value="If Available">⚪ If Available</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Description / Note (Optional)
                </label>
                <input
                  type="text"
                  value={docModal.documentDescription}
                  onChange={(e) =>
                    setDocModal({ ...docModal, documentDescription: e.target.value })
                  }
                  placeholder="Optional note shown beside document"
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={docModal.isActive}
                  onChange={(e) => setDocModal({ ...docModal, isActive: e.target.checked })}
                  className="rounded text-blue-600"
                />
                <span>Active (Include in WhatsApp checklist messages)</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setDocModal(null)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="px-5 py-2 rounded-lg bg-[#032e60] hover:bg-[#022349] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingDoc ? "Saving..." : "Save Requirement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: ADD NEW SERVICE & CHECKLIST
         ===================================================================== */}
      {newServiceModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNewServiceModal(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-4 sm:p-5 bg-[#032e60] text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Add New Service Document Checklist</h3>
              <button
                type="button"
                onClick={() => setNewServiceModal(null)}
                className="text-white/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateNewService} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Service Name *
                </label>
                <input
                  type="text"
                  required
                  value={newServiceModal.serviceName}
                  onChange={(e) =>
                    setNewServiceModal({ ...newServiceModal, serviceName: e.target.value })
                  }
                  placeholder="e.g. Driving Licence Renewal"
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Category
                </label>
                <select
                  value={newServiceModal.category}
                  onChange={(e) =>
                    setNewServiceModal({ ...newServiceModal, category: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {CATEGORIES.filter((c) => c !== "All").map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Initial Documents (one per line or comma-separated, optional)
                </label>
                <textarea
                  rows={4}
                  value={newServiceModal.initialDocsText}
                  onChange={(e) =>
                    setNewServiceModal({ ...newServiceModal, initialDocsText: e.target.value })
                  }
                  placeholder={"Aadhaar Card\nPassport Size Photo\nPrevious Licence (If applicable)"}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setNewServiceModal(null)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNewService}
                  className="px-5 py-2 rounded-lg bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingNewService ? "Creating..." : "Create Checklist"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: EDIT SERVICE METADATA
         ===================================================================== */}
      {editingServiceMeta && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingServiceMeta(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-4 bg-[#032e60] text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Checklist Service Details</h3>
              <button
                type="button"
                onClick={() => setEditingServiceMeta(null)}
                className="text-white/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveServiceMeta} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Service Name *
                </label>
                <input
                  type="text"
                  required
                  value={editingServiceMeta.serviceName}
                  onChange={(e) =>
                    setEditingServiceMeta({ ...editingServiceMeta, serviceName: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Category</label>
                <select
                  value={editingServiceMeta.category}
                  onChange={(e) =>
                    setEditingServiceMeta({ ...editingServiceMeta, category: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm"
                >
                  {CATEGORIES.filter((c) => c !== "All").map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingServiceMeta(null)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#032e60] text-white text-xs font-bold cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: PREVIEW WHATSAPP CHECKLIST MESSAGE
         ===================================================================== */}
      {showPreviewModal && selectedService && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPreviewModal(false);
          }}
        >
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-200 bg-gray-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <MessageCircle size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-gray-900">
                    WhatsApp Message Preview
                  </h3>
                  <p className="text-xs text-gray-500">{selectedService.serviceName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 custom-scrollbar space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500 font-semibold">
                  Sample preview using current database checklist:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(previewMessage);
                    setCopiedPreview(true);
                    setTimeout(() => setCopiedPreview(false), 2000);
                  }}
                  className="text-emerald-700 hover:text-emerald-900 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedPreview ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedPreview ? "Copied!" : "Copy Sample"}</span>
                </button>
              </div>
              <div className="p-3.5 bg-slate-900 text-slate-100 rounded-xl font-mono text-xs leading-relaxed whitespace-pre-wrap border border-slate-800">
                {previewMessage}
              </div>
            </div>

            <div className="p-3.5 border-t border-gray-200 bg-gray-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="px-5 py-2 rounded-lg bg-[#032e60] text-white text-xs font-bold cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
