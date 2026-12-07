import type { Complaint } from "../types";

export type StatusGroup = "completed" | "in-progress" | "continue" | "general duty" | "other";

export const getStatusGroup = (c: Pick<Complaint, "status" | "remarks">): StatusGroup => {
    const s = (c.status || c.remarks || "").toLowerCase().trim();

    if (s.includes("general") || s.includes("duty")) return "general duty";
    if (s.includes("completed") || s.includes("done") || s.includes("resolved")) return "completed";
    if (s.includes("continue")) return "continue";
    if (
        s === "" ||
        s.includes("progress") ||
        s.includes("working") ||
        s.includes("pending") ||
        s.includes("active")
    ) return "in-progress";

    return "other";
};

export const STATUS_FILTER_TO_GROUP: Record<string, StatusGroup> = {
    "Completed": "completed",
    "In-progress": "in-progress",
    "Continue": "continue",
    "General Duty": "general duty",
};