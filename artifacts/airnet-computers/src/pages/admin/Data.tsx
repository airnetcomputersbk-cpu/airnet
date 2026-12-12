import React, { useState, useEffect, useMemo } from "react";
import {
  Database,
  Search,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Pencil,
  Copy,
  Check,
  Filter,
  RefreshCw,
  Phone,
  MessageCircle,
  KeyRound,
  FileText,
  Calendar,
  X,
  ExternalLink,
  ShieldCheck,
  User,
  ArrowUpDown,
  Lock,
  Route as RouteIcon
} from "lucide-react";
import { useModal } from "../../context/ModalContext";
import { usePathway } from "../../context/PathwayContext";
import { useLiveSync } from "../../hooks/useLiveSync";
import { formatDateDMY, formatDateTimeDMY } from "../../lib/dateUtils";
import { AdminPagination, DEFAULT_ADMIN_PAGE_SIZE } from "../../components/AdminPagination";

export interface CustomerDataRecord {
  id: number;
  customerId: string;
  customerName: string;
  serviceName: string;
  mobileNumber: string;
  aadhaarNumber: string | null;
  emailId: string | null;
  username: string | null;
  encryptedPassword?: string | null;
  password?: string | null;
  maskedPassword?: string;
  hasPassword?: boolean;
  acknowledgementNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function CustomerDataPage() {
  const { showSuccess, showError, showWarning, confirmDelete } = useModal();
  const { openPathway } = usePathway();

  const [records, setRecords] = useState<CustomerDataRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [servicesList, setServicesList] = useState<string[]>([]);

  // Search, Filter, Sort & Pagination
  const [search, setSearch] = useState("");
  const [selectedService, setSelectedService] = useState("All");
  const [sortBy, setSortBy] = useState<"createdAt" | "customerName" | "customerId">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [serverStats, setServerStats] = useState<{
    total: number;
    uniqueCustomers: number;
    withCredentials: number;
    withAck: number;
  } | null>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<CustomerDataRecord | null>(null);
  const [viewingRecord, setViewingRecord] = useState<CustomerDataRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Copy Feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Password Reveal States
  const [revealedPasswords, setRevealedPasswords] = useState<Record<number, string>>({});
  const [showFormPassword, setShowFormPassword] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    customerId: "",
    customerName: "",
    serviceName: "",
    mobileNumber: "",
    aadhaarNumber: "",
    emailId: "",
    username: "",
    password: "",
    acknowledgementNumber: "",
    notes: "",
  });

  const fetchRecords = async (silent = false, targetPage = currentPage) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (selectedService !== "All") params.set("service", selectedService);
      params.set("sortBy", sortBy);
      params.set("sortOrder", sortOrder);
      params.set("page", String(targetPage));
      params.set("limit", String(DEFAULT_ADMIN_PAGE_SIZE));

      const res = await fetch(`/api/admin/data?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load records");
      const data = await res.json();
      setRecords(data.records || []);
      setTotalRecords(typeof data.total === "number" ? data.total : (data.records || []).length);
      setTotalPages(typeof data.totalPages === "number" ? Math.max(1, data.totalPages) : 1);
      if (typeof data.page === "number" && data.page !== currentPage) {
        setCurrentPage(data.page);
      }
      if (data.stats) {
        setServerStats(data.stats);
      }
      if (Array.isArray(data.services) && data.services.length > 0) {
        setServicesList(data.services);
      }
    } catch (err: any) {
      console.error("Error fetching customer data:", err);
      if (!silent) {
        showError("Loading Failed", err.message || "Failed to load customer database.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords(false, currentPage);
  }, [search, selectedService, sortBy, sortOrder, currentPage]);

  // Real-time synchronization
  useLiveSync("data", () => fetchRecords(true));
  useLiveSync("tracker", () => fetchRecords(true));
  useLiveSync("enquiries", () => fetchRecords(true));

  // Copy to clipboard helper
  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Reveal password for a specific record
  const toggleRevealPassword = async (recordId: number) => {
    if (revealedPasswords[recordId]) {
      // Toggle hide
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[recordId];
        return next;
      });
      return;
    }

    try {
      const res = await fetch(`/api/admin/data/${recordId}/reveal-password`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to decrypt password");
      const data = await res.json();
      setRevealedPasswords((prev) => ({
        ...prev,
        [recordId]: data.password || "(empty)",
      }));
    } catch (err: any) {
      showError("Decryption Failed", "Could not decrypt customer password.");
    }
  };

  // Copy decrypted password directly
  const copyPasswordDirectly = async (record: CustomerDataRecord, copyKey: string) => {
    if (revealedPasswords[record.id]) {
      handleCopy(revealedPasswords[record.id], copyKey);
      return;
    }
    try {
      const res = await fetch(`/api/admin/data/${record.id}/reveal-password`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to decrypt password");
      const data = await res.json();
      const plain = data.password || "";
      if (plain) {
        handleCopy(plain, copyKey);
      } else {
        showWarning("No Password", "This customer has no password saved.");
      }
    } catch (err) {
      showError("Copy Error", "Failed to retrieve password for clipboard.");
    }
  };

  // Generate Customer ID helper
  const generateCustomerId = () => `AN-${Math.floor(10000 + Math.random() * 90000)}`;

  // Open Add Modal
  const openAddModal = () => {
    setFormData({
      customerId: generateCustomerId(),
      customerName: "",
      serviceName: servicesList[0] || "Aadhaar Card Update",
      mobileNumber: "",
      aadhaarNumber: "",
      emailId: "",
      username: "",
      password: "",
      acknowledgementNumber: "",
      notes: "",
    });
    setShowFormPassword(false);
    setShowAddModal(true);
  };

  // Open Edit Modal
  const openEditModal = async (record: CustomerDataRecord) => {
    setEditingRecord(record);
    setShowFormPassword(false);
    // Fetch detail with decrypted password
    try {
      const res = await fetch(`/api/admin/data/${record.id}`);
      if (res.ok) {
        const detail: CustomerDataRecord = await res.json();
        setFormData({
          customerId: detail.customerId,
          customerName: detail.customerName,
          serviceName: detail.serviceName,
          mobileNumber: detail.mobileNumber,
          aadhaarNumber: detail.aadhaarNumber || "",
          emailId: detail.emailId || "",
          username: detail.username || "",
          password: detail.password || "",
          acknowledgementNumber: detail.acknowledgementNumber || "",
          notes: detail.notes || "",
        });
      }
    } catch {
      setFormData({
        customerId: record.customerId,
        customerName: record.customerName,
        serviceName: record.serviceName,
        mobileNumber: record.mobileNumber,
        aadhaarNumber: record.aadhaarNumber || "",
        emailId: record.emailId || "",
        username: record.username || "",
        password: "",
        acknowledgementNumber: record.acknowledgementNumber || "",
        notes: record.notes || "",
      });
    }
  };

  // Open View Modal
  const openViewModal = async (record: CustomerDataRecord) => {
    try {
      const res = await fetch(`/api/admin/data/${record.id}`);
      if (res.ok) {
        const detail = await res.json();
        setViewingRecord(detail);
      } else {
        setViewingRecord(record);
      }
    } catch {
      setViewingRecord(record);
    }
  };

  // Handle Save (Create or Update)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.customerName.trim() || !formData.serviceName.trim() || !formData.mobileNumber.trim()) {
      showWarning("Missing Fields", "Customer Name, Service Name, and Mobile Number are required.");
      return;
    }

    setIsSaving(true);
    try {
      if (editingRecord) {
        // Update
        const res = await fetch(`/api/admin/data/${editingRecord.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        if (!res.ok) throw new Error("Failed to update record");
        showSuccess("Record Updated", `Customer record for ${formData.customerName} has been saved.`);
        setEditingRecord(null);
      } else {
        // Create
        const res = await fetch("/api/admin/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        if (!res.ok) throw new Error("Failed to create record");
        showSuccess("Record Created", `Customer ${formData.customerName} added to database.`);
        setShowAddModal(false);
      }
      fetchRecords(true);
    } catch (err: any) {
      showError("Save Failed", err.message || "Failed to save customer data.");
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Delete with Confirmation Dialog
  const handleDelete = (record: CustomerDataRecord) => {
    confirmDelete({
      title: "Delete Customer Record?",
      message: `Are you sure you want to delete the record for "${record.customerName}" (${record.customerId} - ${record.serviceName})? This action cannot be undone.`,
      itemName: record.customerName,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/data/${record.id}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Failed to delete record");
          showSuccess("Record Deleted", `Customer data for ${record.customerName} has been removed.`);
          fetchRecords(true);
          if (viewingRecord?.id === record.id) setViewingRecord(null);
        } catch (err: any) {
          showError("Delete Failed", err.message || "Could not delete customer record.");
        }
      },
    });
  };

  // Quick stats (uses server-wide totals when paginated)
  const stats = useMemo(() => {
    if (serverStats) return serverStats;
    const total = records.length;
    const uniqueCustomers = new Set(records.map((r) => r.customerId)).size;
    const withCredentials = records.filter((r) => r.hasPassword || (r.username && r.username.trim())).length;
    const withAck = records.filter((r) => r.acknowledgementNumber && r.acknowledgementNumber.trim()).length;
    return { total, uniqueCustomers, withCredentials, withAck };
  }, [records, serverStats]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-in fade-in duration-150">
      {/* =====================================================================
          HEADER SECTION
         ===================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-2xl text-white shadow-sm shrink-0">
            <Database className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-[#032e60] tracking-tight">
                Customer Data Management
              </h1>
              <span className="text-xs bg-cyan-100 text-cyan-800 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                Database
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Centralised vault for storing, managing, viewing, editing, and securing customer profiles and credentials.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => fetchRecords()}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            title="Refresh database"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#032e60] hover:bg-[#022349] text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-all transform active:scale-98 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer Data</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          METRIC SUMMARY CARDS
         ===================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Entries</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 grid place-items-center">
              <Database className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#032e60] mt-1.5">{stats.total}</div>
          <span className="text-[11px] text-slate-400">Application records</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Unique Customers</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 grid place-items-center">
              <User className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1.5">{stats.uniqueCustomers}</div>
          <span className="text-[11px] text-slate-400">Distinct Customer IDs</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Saved Credentials</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 grid place-items-center">
              <KeyRound className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-black text-purple-700 mt-1.5">{stats.withCredentials}</div>
          <span className="text-[11px] text-slate-400">Encrypted AES-256</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">With Ack / App No.</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 grid place-items-center">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1.5">{stats.withAck}</div>
          <span className="text-[11px] text-slate-400">Tracked submissions</span>
        </div>
      </div>

      {/* =====================================================================
          CONTROLS: SEARCH, SERVICE FILTER & SORT BAR
         ===================================================================== */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Customer ID, Name, Mobile, Service, Aadhaar, Username..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-9 pr-4 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-800"
          />
          {search && (
            <button
              onClick={() => {
                setSearch("");
                setCurrentPage(1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filters and Sorting */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Service Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={selectedService}
              onChange={(e) => {
                setSelectedService(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer max-w-[160px] truncate"
            >
              <option value="All">All Services</option>
              {servicesList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setCurrentPage(1);
              }}
              className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="createdAt">Creation Date</option>
              <option value="customerName">Customer Name</option>
              <option value="customerId">Customer ID</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                setCurrentPage(1);
              }}
              className="font-bold text-blue-600 hover:text-blue-800 px-1"
              title={sortOrder === "asc" ? "Ascending order" : "Descending order"}
            >
              {sortOrder === "asc" ? "▲" : "▼"}
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          CUSTOMER DATA TABLE
         ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4">Customer ID</th>
                <th className="py-3.5 px-4">Customer Name</th>
                <th className="py-3.5 px-4">Service Name</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Aadhaar No.</th>
                <th className="py-3.5 px-4">Email ID</th>
                <th className="py-3.5 px-4">Credentials (User / Pass)</th>
                <th className="py-3.5 px-4">Ack / App No.</th>
                <th className="py-3.5 px-4">Created Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && records.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
                      <span>Loading customer database...</span>
                    </div>
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Database className="w-8 h-8 text-slate-300" />
                      <span className="font-semibold text-slate-600">No customer records found</span>
                      <span className="text-[11px] text-slate-400">
                        {search ? "Try clearing your search query" : "Click 'Add Customer Data' above to create a record"}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                records.map((r) => {
                  const isPasswordRevealed = Boolean(revealedPasswords[r.id]);
                  const displayedPassword = isPasswordRevealed
                    ? revealedPasswords[r.id]
                    : (r.hasPassword ? "••••••••" : "");

                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/60 transition-colors group"
                    >
                      {/* 1. Customer ID */}
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{r.customerId}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(r.customerId, `cid-${r.id}`)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                            title="Copy Customer ID"
                          >
                            {copiedKey === `cid-${r.id}` ? (
                              <Check size={11} className="text-emerald-600" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* 2. Customer Name */}
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{r.customerName}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(r.customerName, `name-${r.id}`)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                            title="Copy Name"
                          >
                            {copiedKey === `name-${r.id}` ? (
                              <Check size={11} className="text-emerald-600" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* 3. Service Name */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-100 inline-block">
                          {r.serviceName}
                        </span>
                      </td>

                      {/* 4. Mobile Number */}
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{r.mobileNumber}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(r.mobileNumber, `mob-${r.id}`)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                            title="Copy Mobile"
                          >
                            {copiedKey === `mob-${r.id}` ? (
                              <Check size={11} className="text-emerald-600" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                          {r.mobileNumber && (
                            <a
                              href={`https://wa.me/91${r.mobileNumber.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-emerald-600 hover:text-emerald-700 p-0.5"
                              title="Message on WhatsApp"
                            >
                              <MessageCircle size={13} />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* 5. Aadhaar Number */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {r.aadhaarNumber ? (
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <span>{r.aadhaarNumber}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(r.aadhaarNumber!, `adh-${r.id}`)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                              title="Copy Aadhaar"
                            >
                              {copiedKey === `adh-${r.id}` ? (
                                <Check size={11} className="text-emerald-600" />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Not Provided</span>
                        )}
                      </td>

                      {/* 6. Email ID */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r.emailId ? (
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium max-w-[150px] truncate">
                            <span className="truncate">{r.emailId}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(r.emailId!, `eml-${r.id}`)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                              title="Copy Email"
                            >
                              {copiedKey === `eml-${r.id}` ? (
                                <Check size={11} className="text-emerald-600" />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Not Provided</span>
                        )}
                      </td>

                      {/* 7. Credentials (Username & Password) */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {r.username || r.hasPassword ? (
                          <div className="space-y-1">
                            {r.username && (
                              <div className="flex items-center gap-1 text-[11px] text-slate-800">
                                <span className="text-slate-400 font-sans">U:</span>
                                <span className="font-bold">{r.username}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(r.username!, `usr-${r.id}`)}
                                  className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                                  title="Copy Username"
                                >
                                  {copiedKey === `usr-${r.id}` ? (
                                    <Check size={10} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={10} />
                                  )}
                                </button>
                              </div>
                            )}

                            {r.hasPassword && (
                              <div className="flex items-center gap-1 text-[11px] text-slate-800">
                                <span className="text-slate-400 font-sans">P:</span>
                                <span>{displayedPassword}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleRevealPassword(r.id)}
                                  className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                                  title={isPasswordRevealed ? "Hide Password" : "Reveal Password"}
                                >
                                  {isPasswordRevealed ? <EyeOff size={11} /> : <Eye size={11} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyPasswordDirectly(r, `pwd-${r.id}`)}
                                  className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                                  title="Copy Password"
                                >
                                  {copiedKey === `pwd-${r.id}` ? (
                                    <Check size={10} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={10} />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Not Provided</span>
                        )}
                      </td>

                      {/* 8. Ack / App Number */}
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {r.acknowledgementNumber ? (
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <span>{r.acknowledgementNumber}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(r.acknowledgementNumber!, `ack-${r.id}`)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity cursor-pointer"
                              title="Copy Ack No"
                            >
                              {copiedKey === `ack-${r.id}` ? (
                                <Check size={11} className="text-emerald-600" />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Not Provided</span>
                        )}
                      </td>

                      {/* 9. Created Date (DD-MM-YYYY format) */}
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {formatDateDMY(r.createdAt)}
                      </td>

                      {/* 10. Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {/* Launch Pathway */}
                          <button
                            type="button"
                            onClick={() => openPathway(r.customerId)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Open in Pathway Floating Dossier"
                          >
                            <RouteIcon size={14} />
                          </button>

                          {/* View details */}
                          <button
                            type="button"
                            onClick={() => openViewModal(r)}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="View Complete Customer Details"
                          >
                            <Eye size={14} />
                          </button>

                          {/* Edit */}
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Customer Information"
                          >
                            <Pencil size={14} />
                          </button>

                          {/* Delete */}
                          <button
                            type="button"
                            onClick={() => handleDelete(r)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Customer Record"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer pagination & encryption status bar */}
        <AdminPagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalRecords}
          pageSize={DEFAULT_ADMIN_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="customer records"
          rightSlot={
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <ShieldCheck size={13} className="text-emerald-600" />
              AES-256 GCM Reversible Credentials Protection
            </span>
          }
        />
      </div>

      {/* =====================================================================
          VIEW DETAILS MODAL
         ===================================================================== */}
      {viewingRecord && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-4 bg-[#032e60] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-cyan-400" />
                <h3 className="font-bold text-base">Customer Details Dossier</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="text-white/70 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 overflow-y-auto space-y-3.5 custom-scrollbar text-xs">
              <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-blue-700 font-bold uppercase block">Customer Reference</span>
                  <span className="font-mono text-base font-black text-[#032e60] mt-0.5 block">
                    {viewingRecord.customerId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(viewingRecord.customerId, "view-cid")}
                  className="px-2.5 py-1 bg-white border border-blue-200 text-blue-700 rounded-lg font-bold text-xs hover:bg-blue-100 flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === "view-cid" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  <span>{copiedKey === "view-cid" ? "Copied" : "Copy ID"}</span>
                </button>
              </div>

              {/* 9 Field Details Grid */}
              <div className="space-y-2">
                {/* Name */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Customer Name</span>
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <span>{viewingRecord.customerName}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(viewingRecord.customerName, "v-name")}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {copiedKey === "v-name" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>

                {/* Service */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Service Name</span>
                  <div className="flex items-center gap-2 font-bold text-blue-700">
                    <span>{viewingRecord.serviceName}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(viewingRecord.serviceName, "v-srv")}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {copiedKey === "v-srv" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>

                {/* Mobile */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Mobile Number</span>
                  <div className="flex items-center gap-2 font-mono font-bold text-slate-900">
                    <span>{viewingRecord.mobileNumber}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(viewingRecord.mobileNumber, "v-mob")}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {copiedKey === "v-mob" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>

                {/* Aadhaar */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Aadhaar Number</span>
                  <div className="flex items-center gap-2 font-mono font-semibold">
                    <span className={viewingRecord.aadhaarNumber ? "text-slate-900" : "text-slate-400 italic"}>
                      {viewingRecord.aadhaarNumber || "Not Provided"}
                    </span>
                    {viewingRecord.aadhaarNumber && (
                      <button
                        type="button"
                        onClick={() => handleCopy(viewingRecord.aadhaarNumber!, "v-adh")}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {copiedKey === "v-adh" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Email */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Email ID</span>
                  <div className="flex items-center gap-2 font-medium">
                    <span className={viewingRecord.emailId ? "text-slate-900" : "text-slate-400 italic"}>
                      {viewingRecord.emailId || "Not Provided"}
                    </span>
                    {viewingRecord.emailId && (
                      <button
                        type="button"
                        onClick={() => handleCopy(viewingRecord.emailId!, "v-eml")}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {copiedKey === "v-eml" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Username */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Portal Username</span>
                  <div className="flex items-center gap-2 font-mono font-bold">
                    <span className={viewingRecord.username ? "text-slate-900" : "text-slate-400 italic"}>
                      {viewingRecord.username || "Not Provided"}
                    </span>
                    {viewingRecord.username && (
                      <button
                        type="button"
                        onClick={() => handleCopy(viewingRecord.username!, "v-usr")}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {copiedKey === "v-usr" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Password */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Portal Password</span>
                  <div className="flex items-center gap-2 font-mono font-bold">
                    <span className={viewingRecord.password ? "text-slate-900" : "text-slate-400 italic"}>
                      {viewingRecord.password ? (showFormPassword ? viewingRecord.password : "••••••••") : "Not Provided"}
                    </span>
                    {viewingRecord.password && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowFormPassword(!showFormPassword)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                          title={showFormPassword ? "Hide Password" : "Show Password"}
                        >
                          {showFormPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(viewingRecord.password!, "v-pwd")}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          title="Copy Password"
                        >
                          {copiedKey === "v-pwd" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Ack Number */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 font-semibold">Ack / App Number</span>
                  <div className="flex items-center gap-2 font-mono font-bold">
                    <span className={viewingRecord.acknowledgementNumber ? "text-slate-900" : "text-slate-400 italic"}>
                      {viewingRecord.acknowledgementNumber || "Not Provided"}
                    </span>
                    {viewingRecord.acknowledgementNumber && (
                      <button
                        type="button"
                        onClick={() => handleCopy(viewingRecord.acknowledgementNumber!, "v-ack")}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {copiedKey === "v-ack" ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Dates */}
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-[11px] text-slate-500">
                  <span>Record Created: {formatDateDMY(viewingRecord.createdAt)}</span>
                  <span>Updated: {formatDateDMY(viewingRecord.updatedAt)}</span>
                </div>

                {/* Notes */}
                {viewingRecord.notes && (
                  <div className="p-2.5 bg-amber-50 rounded-lg border border-amber-100 text-amber-900">
                    <span className="font-bold block mb-0.5">Notes:</span>
                    <p className="whitespace-pre-wrap">{viewingRecord.notes}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => {
                  const toEdit = viewingRecord;
                  setViewingRecord(null);
                  openEditModal(toEdit);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Pencil size={13} />
                <span>Edit Record</span>
              </button>

              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ADD / EDIT MODAL
         ===================================================================== */}
      {(showAddModal || editingRecord) && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-4 bg-[#032e60] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-cyan-400" />
                <h3 className="font-bold text-base">
                  {editingRecord ? `Edit Customer: ${editingRecord.customerName}` : "Add New Customer Record"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setEditingRecord(null);
                }}
                className="text-white/70 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 custom-scrollbar text-xs">
              {/* Customer ID & Auto-Generate */}
              <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 flex items-center justify-between">
                <div>
                  <label className="text-[10px] font-bold text-blue-900 uppercase block">Customer ID</label>
                  <input
                    type="text"
                    value={formData.customerId}
                    onChange={(e) => setFormData({ ...formData, customerId: e.target.value })}
                    className="font-mono font-bold text-sm text-[#032e60] bg-transparent focus:outline-none"
                    placeholder="AN-10001"
                    required
                  />
                </div>
                {!editingRecord && (
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, customerId: generateCustomerId() })}
                    className="text-[11px] bg-white text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg font-bold hover:bg-blue-100 cursor-pointer"
                  >
                    Generate New ID
                  </button>
                )}
              </div>

              {/* Required Core Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Customer Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Customer Name"
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-semibold text-slate-800"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 9876543210"
                    value={formData.mobileNumber}
                    onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-mono font-semibold text-slate-800"
                  />
                </div>
              </div>

              {/* Service Name */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Service Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Scholarships / Caste Certificate / PAN Card"
                  value={formData.serviceName}
                  onChange={(e) => setFormData({ ...formData, serviceName: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-semibold text-blue-700"
                />
              </div>

              {/* Optional Section: Credentials & Identifiers */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                  <span className="font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5 text-[11px]">
                    <KeyRound size={13} className="text-blue-600" />
                    <span>Optional Credentials & Identifiers</span>
                  </span>
                  <span className="text-[10px] text-slate-400 italic">Saved securely</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">
                      Aadhaar Number <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="12-digit Aadhaar number"
                      maxLength={14}
                      value={formData.aadhaarNumber}
                      onChange={(e) => setFormData({ ...formData, aadhaarNumber: e.target.value })}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-mono text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">
                      Email ID <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="email"
                      placeholder="e.g. name@example.com"
                      value={formData.emailId}
                      onChange={(e) => setFormData({ ...formData, emailId: e.target.value })}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">
                      Portal Username <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Portal User ID / Username"
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-mono text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">
                      Portal Password <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showFormPassword ? "text" : "password"}
                        placeholder="Portal password (encrypted at rest)"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        className="w-full p-2.5 pr-8 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-mono text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPassword(!showFormPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        title={showFormPassword ? "Hide password" : "Show password"}
                      >
                        {showFormPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-600 block mb-1">
                    Acknowledgement / Application Number <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ACK-2026-90412"
                    value={formData.acknowledgementNumber}
                    onChange={(e) => setFormData({ ...formData, acknowledgementNumber: e.target.value })}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs font-mono text-slate-800"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Internal Notes <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional notes, document status, or verification remarks..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs text-slate-800 resize-none"
                />
              </div>

              {/* Form Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingRecord(null);
                  }}
                  className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-[#032e60] hover:bg-[#022349] text-white rounded-xl font-bold text-xs shadow-sm transition-all transform active:scale-98 disabled:opacity-70 cursor-pointer flex items-center gap-1.5"
                >
                  {isSaving ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingRecord ? "Save Changes" : "Create Record"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
