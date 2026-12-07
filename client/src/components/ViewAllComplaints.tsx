import { useEffect, useState } from "react";
import type { Complaint } from "../types";
import { toast } from "react-toastify";
import { getStatusGroup, STATUS_FILTER_TO_GROUP } from "../utils/complaintStatus";

const API_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
const FILTER_STORAGE_KEY = "complaint-management-filters";

interface ViewAllComplaintsProps {
    complaints: Complaint[];
    onBack: () => void;
    onAddComplaint: () => void;
    onUpdateComplaint: (complaintNo: string,date:string) => void;
    onRefresh?: () => void;
}

const priorityStyles: Record<string, string> = {
    high: "bg-red-50 text-red-600",
    urgent: "bg-red-50 text-red-600",
    normal: "bg-amber-50 text-amber-600",
    medium: "bg-amber-50 text-amber-600",
    low: "bg-blue-50 text-blue-600",
};

const statusColor = (status?: string, remarks?: string) => {
    const s = (status || remarks || "").toLowerCase();
    if (s.includes("general duty"))
        return "bg-purple-50 text-purple-700";
    if (s.includes("completed") || s.includes("done") || s.includes("resolved"))
        return "bg-green-50 text-green-700";
    if (s.includes("progress") || s.includes("working"))
        return "bg-blue-50 text-blue-700";
    return "bg-orange-50 text-orange-700";
};

const normalizeFilterValue = (value: unknown) =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ");

const getDateKey = (value: unknown) => {
    const text = String(value ?? "").trim();
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "";
};

export default function ViewAllComplaints({
    complaints,
    onBack,
    onAddComplaint,
    onUpdateComplaint,
    onRefresh,
}: ViewAllComplaintsProps) {
    const savedFilters = localStorage.getItem(FILTER_STORAGE_KEY);
    const initialFilters = savedFilters ? JSON.parse(savedFilters) : {};

    const [searchQuery, setSearchQuery] = useState(initialFilters.searchQuery || "");
    const [dateFilter, setDateFilter] = useState(initialFilters.dateFilter || "All");
    const [selectedCategory, setSelectedCategory] = useState(initialFilters.selectedCategory || "All Categories");
    const [selectedPriority, setSelectedPriority] = useState(initialFilters.selectedPriority || "All Priorities");
    const [selectedStatus, setSelectedStatus] = useState(initialFilters.selectedStatus || "All Statuses");
    const [startDate, setStartDate] = useState(initialFilters.startDate || "");
    const [endDate, setEndDate] = useState(initialFilters.endDate || "");
    const [refreshing, setRefreshing] = useState(false);

    const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
    const [showModal, setShowModal] = useState(false);

    // Delete popup states
    const [deleteTarget, setDeleteTarget] = useState<Complaint | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [deletedMsg, setDeletedMsg] = useState<string | null>(null);

    useEffect(() => {
        localStorage.setItem(
            FILTER_STORAGE_KEY,
            JSON.stringify({
                searchQuery,
                dateFilter,
                selectedCategory,
                selectedPriority,
                selectedStatus,
                startDate,
                endDate,
            })
        );
    }, [searchQuery, dateFilter, selectedCategory, selectedPriority, selectedStatus, startDate, endDate]);

    // Get unique categories and priorities dynamically from complaints data
    const categories = Array.from(new Set(complaints.map((c) => c.category).filter(Boolean)));
    const priorities = Array.from(new Set(complaints.map((c) => c.priority).filter(Boolean)));
    const statuses = ["Completed", "In-progress", "Continue", "General Duty"];
    const highestComplaintNo = complaints.reduce((highest, complaint) => {
        const number = Number.parseInt(complaint.complaintNo || "", 10);
        return Number.isNaN(number) ? highest : Math.max(highest, number);
    }, 0);

    const handleRefresh = async () => {
        if (!onRefresh) return;
        setRefreshing(true);
        try {
            await onRefresh();
            toast.success("Complaints refreshed");
        } catch {
            toast.error("Failed to refresh complaints");
        } finally {
            setRefreshing(false);
        }
    };
    const handleClear = () => {
        setSearchQuery("");
        setDateFilter("All");
        setSelectedCategory("All Categories");
        setSelectedPriority("All Priorities");
        setSelectedStatus("All Statuses");
        setStartDate("");
        setEndDate("");
    };

    const filteredComplaints = complaints.filter((c) => {
        // 1. Search Query Filter
        if (searchQuery.trim()) {
            const query = normalizeFilterValue(searchQuery);
            const matchesSearch =
                normalizeFilterValue(c.complaintNo).includes(query) ||
                normalizeFilterValue(c.complainedPerson).includes(query) ||
                normalizeFilterValue(c.complaintDetails).includes(query) ||
                normalizeFilterValue(c.category).includes(query) ||
                normalizeFilterValue(c.location).includes(query) ||
                normalizeFilterValue(c.supervisor).includes(query);
            if (!matchesSearch) return false;
        }

        // 2. Category Filter
        if (
            selectedCategory !== "All Categories" &&
            normalizeFilterValue(c.category) !== normalizeFilterValue(selectedCategory)
        ) {
            return false;
        }

        // 3. Priority Filter
        if (
            selectedPriority !== "All Priorities" &&
            normalizeFilterValue(c.priority) !== normalizeFilterValue(selectedPriority)
        ) {
            return false;
        }

      // Status Filter
if (
    selectedStatus !== "All Statuses" &&
    getStatusGroup(c) !== STATUS_FILTER_TO_GROUP[selectedStatus]
) {
    return false;
}
        // 4. Quick Date Filter (Daily, Monthly, Yearly)
        if (dateFilter !== "All") {
            const itemDateKey = getDateKey(c.date);
            if (!itemDateKey) return false;

            const today = new Date();
            const todayDateKey = [
                today.getFullYear(),
                String(today.getMonth() + 1).padStart(2, "0"),
                String(today.getDate()).padStart(2, "0"),
            ].join("-");

            if (dateFilter === "Daily") {
                if (itemDateKey !== todayDateKey) return false;
            } else if (dateFilter === "Monthly") {
                if (itemDateKey.slice(0, 7) !== todayDateKey.slice(0, 7)) return false;
            } else if (dateFilter === "Yearly") {
                if (itemDateKey.slice(0, 4) !== todayDateKey.slice(0, 4)) return false;
            }
        }

        // 5. Custom Date Range Filter
        const itemDateKey = getDateKey(c.date);
        if (startDate && (!itemDateKey || itemDateKey < startDate)) {
            return false;
        }

        if (endDate && (!itemDateKey || itemDateKey > endDate)) {
            return false;
        }

        return true;
    }).sort((a, b) => {
        const byDate = getDateKey(b.date).localeCompare(getDateKey(a.date));
        if (byDate !== 0) return byDate;

        // same date: highest complaint number first
        return (parseInt(b.complaintNo, 10) || 0) - (parseInt(a.complaintNo, 10) || 0);
    });

    const handleDownloadPDF = () => {
        toast.info("Generating PDF report... 📄");

        const params = new URLSearchParams();
        if (searchQuery) params.append("search", searchQuery);
        if (selectedCategory !== "All Categories") params.append("category", selectedCategory);
        if (selectedPriority !== "All Priorities") params.append("priority", selectedPriority);
        if (selectedStatus !== "All Statuses") params.append("status", selectedStatus);
        if (dateFilter !== "All") params.append("dateFilter", dateFilter);
        if (startDate) params.append("startDate", startDate);
        if (endDate) params.append("endDate", endDate);

        // Opens backend PDF report endpoint
        window.open(`${API_URL}/reports/download-complaints?${params.toString()}`, "_blank");
    };

    const handleViewComplaint = (item: Complaint) => {
        setSelectedComplaint(item);
        setShowModal(true);
    };

    // Called when "Yes, Delete" is clicked in the popup
    const confirmDelete = async () => {

        if (!deleteTarget) return;
        const { complaintNo } = deleteTarget;
        const date = getDateKey(deleteTarget.date);
        if (!date) {
            toast.error("This complaint has no valid date, so it can't be deleted safely");
            setDeleteTarget(null);
            return;
        }

        setDeleting(true);
        try {
            const response = await fetch(
                `${API_URL}/complaints/delete-complaint/${encodeURIComponent(complaintNo)}?date=${encodeURIComponent(date)}`,
                { method: "DELETE" }

            );
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error("Delete failed");
            }
            setDeletedMsg(`Complaint ${deleteTarget} of ${date} deleted successfully`);
            setTimeout(() => setDeletedMsg(null), 3000);
            onRefresh?.();
        } catch {
            toast.error("Failed to delete complaint");
        } finally {
            setDeleting(false);
            setDeleteTarget(null);
        }
    };

    return (
        <>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-gray-900 tracking-tight">All Complaints</h2>
                    <p className="text-sm text-gray-500 mt-1">Manage and track all customer complaints</p>
                </div>
                <div className="flex gap-3 flex-wrap">
                    <button
                        onClick={handleDownloadPDF}
                        className="bg-gradient-to-r from-purple-500 to-purple-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:from-purple-600 hover:to-purple-700 cursor-pointer flex items-center gap-1.5 shadow-sm"
                    >
                        📥 Download PDF
                    </button>

                    <button
                        onClick={onAddComplaint}
                        className="bg-gradient-to-r from-emerald-500 to-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:from-emerald-600 hover:to-emerald-700 cursor-pointer shadow-sm"
                    >
                        ➕ Add Complaint
                    </button>
                    <button
                        onClick={onBack}
                        className="bg-white text-gray-700 border border-gray-200 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 hover:border-gray-300 cursor-pointer shadow-sm"
                    >
                        ← Dashboard
                    </button>
                    <button
                        onClick={handleRefresh}
                        disabled={refreshing}
                        className="bg-white text-gray-700 border border-gray-200 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 hover:border-gray-300 cursor-pointer shadow-sm flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <span className={refreshing ? "animate-spin inline-block" : "inline-block"}>🔄</span>
                        {refreshing ? "Refreshing..." : "Refresh"}
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
                <div className="mb-6 space-y-4">

                    {/* First Row */}
                    <div className="flex flex-col lg:flex-row justify-between gap-4">

                        <h3 className="text-base font-semibold text-gray-900 whitespace-nowrap">
                            Showing {filteredComplaints.length} of {complaints.length} complaints
                            <span className="ml-2 text-sm font-normal text-gray-500">
                                (highest complaint no. {highestComplaintNo})
                            </span>
                        </h3>

                        <input
                            type="text"
                            placeholder="🔍 Search by Complaint No, Person, Category..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full lg:w-96 px-4 py-2.5 border border-gray-200 rounded-xl bg-gray-50 text-sm"
                        />

                    </div>

                    {/* Second Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-3">

                        <select
                            value={dateFilter}
                            onChange={(e) => setDateFilter(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        >
                            <option value="All">All Time</option>
                            <option value="Daily">Daily (Today)</option>
                            <option value="Monthly">Monthly (This Month)</option>
                            <option value="Yearly">Yearly (This Year)</option>
                        </select>

                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        >
                            <option value="All Categories">All Categories</option>
                            {categories.map((cat) => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>

                        <select
                            value={selectedPriority}
                            onChange={(e) => setSelectedPriority(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        >
                            <option value="All Priorities">All Priorities</option>
                            {priorities.map((p) => (
                                <option key={p} value={p}>{p}</option>
                            ))}
                        </select>

                        <select
                            value={selectedStatus}
                            onChange={(e) => setSelectedStatus(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        >
                            <option value="All Statuses">All Statuses</option>
                            {statuses.map((status) => (
                                <option key={status} value={status}>
                                    {status === "In-progress" ? "In Progress" : status}
                                </option>
                            ))}
                        </select>

                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        />

                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 outline-none focus:border-blue-500"
                        />

                        <button
                            onClick={handleClear}
                            className="bg-gray-100 hover:bg-gray-200 border border-gray-200 text-gray-700 rounded-xl text-sm font-medium transition-colors cursor-pointer"
                        >
                            Clear Filters
                        </button>

                    </div>

                </div>
                <div className="max-h-[65vh] overflow-y-auto">
                    <table className="w-full border-collapse table-fixed">
                        <thead>
                            <tr>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide first:rounded-l-lg w-[8%]">Complaint No</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[8%]">Person</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[10%]">Work/Location</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[8%]">Category</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[14%]">Details</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[8%]">Shift Incharge</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[7%]">Priority</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[8%]">Status</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[8%]">Initial Date</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide w-[9%]">Completion</th>
                                <th className="bg-gray-50 px-2 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide last:rounded-r-lg w-[12%]">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredComplaints.map((item) => (
                                <tr key={item.complaintNo} onClick={() => handleViewComplaint(item)} className="hover:bg-gray-50/60 cursor-pointer">

                                    <td className="px-2 py-2 text-xs font-semibold text-blue-500 border-b border-gray-100 truncate">{item.complaintNo}</td>
                                    <td className="px-2 py-2 text-xs font-semibold text-gray-900 border-b border-gray-100 truncate">{item.complainedPerson}</td>
                                    <td className="px-2 py-2 text-xs text-gray-600 border-b border-gray-100 truncate">{item.location}</td>
                                    <td className="px-2 py-2 text-xs text-gray-600 border-b border-gray-100 truncate">{item.category}</td>
                                    <td className="px-2 py-2 text-xs text-gray-500 border-b border-gray-100 truncate">{item.complaintDetails}</td>
                                    <td className="px-2 py-2 text-xs text-gray-600 border-b border-gray-100 truncate">{item.supervisor}</td>
                                    <td className="px-2 py-2 border-b border-gray-100">
                                        <span className={`inline-block px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${priorityStyles[item.priority?.toLowerCase()] || "bg-gray-50 text-gray-600"}`}>{item.priority}</span>
                                    </td>
                                    <td className="px-2 py-2 border-b border-gray-100">
                                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusColor(item.status, item.remarks)}`}>{item.status || item.remarks || "Pending"}</span>
                                    </td>
                                    <td className="px-2 py-2 text-[10px] text-gray-400 border-b border-gray-100 truncate">{item.date}</td>
                                    <td className="px-2 py-2 text-[10px] text-emerald-600 font-medium border-b border-gray-100 truncate">{item.completionDate || "-"}</td>
                                    <td className="px-2 py-2 border-b border-gray-100">
                                        <div className="flex gap-1">
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onUpdateComplaint(item.complaintNo, item.date)
                                                }}
                                                className="bg-blue-500 hover:bg-blue-600 text-white px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                                            >
                                                Update
                                            </button>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteTarget(item);
                                                }}
                                                className="bg-red-500 hover:bg-red-600 text-white px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {filteredComplaints.length === 0 && (
                    <div className="text-center py-10 text-gray-400 text-sm">
                        No complaints found matching your search.
                    </div>
                )}
            </div>

            {showModal && selectedComplaint && (
                <div
                    className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in"
                    onClick={() => setShowModal(false)}
                >
                    <div
                        className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-100 w-full max-w-lg overflow-hidden transform transition-all"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="bg-gradient-to-r from-slate-800 to-slate-900 px-6 py-4 flex justify-between items-center text-white">
                            <div className="flex items-center gap-2.5">
                                <span className="text-xl">📋</span>
                                <div>
                                    <h3 className="font-bold text-lg leading-tight">Complaint Details</h3>
                                    <p className="text-xs text-slate-300 font-mono">{selectedComplaint.complaintNo}</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowModal(false)}
                                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-sm transition-colors cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <div>
                                    <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block">Person</span>
                                    <span className="text-sm font-semibold text-gray-900 mt-0.5 block">{selectedComplaint.complainedPerson || "N/A"}</span>
                                </div>
                                <div>
                                    <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block">Type of Work/Location</span>
                                    <span className="text-sm font-semibold text-gray-900 mt-0.5 block">{selectedComplaint.location || "N/A"}</span>
                                </div>
                                <div>
                                    <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block">Category</span>
                                    <span className="text-sm font-semibold text-gray-900 mt-0.5 block">{selectedComplaint.category || "N/A"}</span>
                                </div>
                                <div>
                                    <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block">Supervisor</span>
                                    <span className="text-sm font-semibold text-gray-900 mt-0.5 block">{selectedComplaint.supervisor || "Unassigned"}</span>
                                </div>
                            </div>

                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block mb-1">Complaint Details</span>
                                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{selectedComplaint.complaintDetails || "No details provided."}</p>
                            </div>
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block mb-1">Assigned Worker</span>
                                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{selectedComplaint.workerNames || "Not assigned."}</p>
                            </div>

                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <span className="text-xs font-medium text-gray-400 uppercase tracking-wider block mb-1">Remarks</span>
                                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{selectedComplaint.remarks || "No remarks added."}</p>
                            </div>

                            <div className="grid grid-cols-4 gap-3">
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                                    <span className="text-xs text-gray-400 font-medium block mb-1">Priority</span>
                                    <span className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-semibold ${priorityStyles[selectedComplaint.priority?.toLowerCase()] || "bg-gray-100 text-gray-600"}`}>
                                        {selectedComplaint.priority || "Normal"}
                                    </span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                                    <span className="text-xs text-gray-400 font-medium block mb-1">Status</span>
                                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusColor(selectedComplaint.status, selectedComplaint.remarks)}`}>
                                        {selectedComplaint.status || selectedComplaint.remarks || "Pending"}
                                    </span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                                    <span className="text-xs text-gray-400 font-medium block mb-1">Date Created</span>
                                    <span className="text-xs font-semibold text-gray-700 block mt-1">{selectedComplaint.date || "N/A"}</span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                                    <span className="text-xs text-gray-400 font-medium block mb-1">Completion Date</span>
                                    <span className="text-xs font-semibold text-green-700 block mt-1">{selectedComplaint.completionDate || "Pending"}</span>
                                </div>
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-100 flex justify-end">
                            <button
                                onClick={() => setShowModal(false)}
                                className="bg-slate-800 hover:bg-slate-900 text-white px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-all shadow-sm"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete confirmation popup */}
            {deleteTarget && (
                <div
                    className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4"
                    onClick={() => !deleting && setDeleteTarget(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="text-4xl mb-3">🗑️</div>
                        <h3 className="text-lg font-bold text-gray-900">Delete Complaint?</h3>
                        <p className="text-sm text-gray-500 mt-2">
                            Complaint <span className="font-semibold text-gray-800">{deleteTarget.complaintNo}</span> dated{" "}
                            <span className="font-semibold text-gray-800">{getDateKey(deleteTarget.date)}</span> will be
                            deleted permanently. This cannot be undone.
                        </p>
                        <div className="flex gap-3 mt-6">
                            <button
                                onClick={() => setDeleteTarget(null)}
                                disabled={deleting}
                                className="flex-1 bg-white border border-gray-200 text-gray-700 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-50 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmDelete}
                                disabled={deleting}
                                className="flex-1 bg-red-500 hover:bg-red-600 text-white py-2.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
                            >
                                {deleting ? "Deleting..." : "Yes, Delete"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Success popup */}
            {deletedMsg && (
                <div className="fixed top-5 right-5 z-50 bg-green-50 text-green-700 border border-green-200 px-5 py-3 rounded-xl text-sm font-medium shadow-lg">
                    ✅ {deletedMsg}
                </div>
            )}
        </>
    );
}