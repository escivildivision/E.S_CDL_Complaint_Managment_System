const connectGoogleSheet = require("../config/googleSheets");

const isSpreadsheetErrorValue = (value) => {
    if (value === null || value === undefined) return true;
    const text = String(value).trim();
    return !text || /^#.*!$/.test(text);
};

const sanitizeComplaintNumber = (value, fallback = "") => {
    if (isSpreadsheetErrorValue(value)) {
        return fallback;
    }

    return String(value).trim();
};

const getNumericComplaintNumber = (value) => {
    const cleaned = sanitizeComplaintNumber(value);
    if (!cleaned) {
        return Number.NaN;
    }

    const parsed = Number.parseInt(cleaned, 10);
    return Number.isNaN(parsed) ? Number.NaN : parsed;
};

const safeLoadHeaderRow = async (sheet) => {
    try {
        await sheet.loadHeaderRow();
    } catch (err) {
        if (err.message && err.message.includes("Duplicate header detected")) {
            console.error(
                `\n❌ GOOGLE SHEET HEADER ERROR: ${err.message}\n` +
                `👉 FIX: Open your Google Sheet ("Complaints" tab) and check Row 1 (Header row).\n` +
                `   You currently have two columns named "Remarks".\n` +
                `   Please delete or rename the extra duplicate "Remarks" column in Row 1 so all header names are unique.\n`
            );
        }
        throw err;
    }
};

const getComplaintNumberHeader = (sheet) => {
    const header = sheet.headerValues.find((value) =>
        ["complaint no", "complaint number"].includes(
            value.toString().trim().toLowerCase().replace(/[^a-z0-9 ]/g, "")
        )
    );

    if (!header) {
        throw new Error(
            `Complaints sheet must contain a Complaint No header. Found: ${sheet.headerValues.join(", ")}`
        );
    }

    return header;
};


// Get Categories
const getCategories = async () => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Categories"];

    const rows = await sheet.getRows();

    return rows.map((row) => ({
        id: row.get("ID"),
        category: row.get("Category"),
    }));
};

// Get Priorities
const getPriorities = async () => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Priorities"];

    const rows = await sheet.getRows();

    return rows.map((row) => ({
        id: row.get("ID"),
        priority: row.get("Priority"),
    }));
};


const createComplaint = async (data) => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);

    const complaintNumberHeader = getComplaintNumberHeader(sheet);

    const rows = await sheet.getRows();

    // ---------------------------------------------
    // Convert any date into YYYY-MM-DD
    // ---------------------------------------------
    const getDateOnly = (value) => {
        if (!value) return null;

        // If Google Sheets returns a Date object
        if (value instanceof Date && !Number.isNaN(value.getTime())) {
            const year = value.getFullYear();
            const month = String(value.getMonth() + 1).padStart(2, "0");
            const day = String(value.getDate()).padStart(2, "0");

            return `${year}-${month}-${day}`;
        }

        const stringValue = String(value).trim();

        // Already YYYY-MM-DD
        if (/^\d{4}-\d{2}-\d{2}/.test(stringValue)) {
            return stringValue.substring(0, 10);
        }

        // MM/DD/YYYY
        const match = stringValue.match(
            /^(\d{1,2})\/(\d{1,2})\/(\d{4})/
        );

        if (match) {
            const month = match[1].padStart(2, "0");
            const day = match[2].padStart(2, "0");
            const year = match[3];

            return `${year}-${month}-${day}`;
        }

        return null;
    };

    // ---------------------------------------------
    // New complaint date
    // ---------------------------------------------
    const newDate = getDateOnly(data.date);

    if (!newDate) {
        throw new Error("Invalid complaint date");
    }

    // ---------------------------------------------
    // Get existing valid complaints
    // ---------------------------------------------
    const complaints = rows
        .map((row) => {
            const complaintNo = getNumericComplaintNumber(
                row.get(complaintNumberHeader)
            );

            const date = getDateOnly(row.get("Date"));

            return {
                row,
                complaintNo,
                date,
            };
        })
        .filter(
            (item) =>
                !Number.isNaN(item.complaintNo) &&
                item.complaintNo < 10000 &&
                item.date
        );

    // ---------------------------------------------
    // Find correct complaint number
    // ---------------------------------------------
    let newComplaintNo;

    if (complaints.length === 0) {
        newComplaintNo = 1;
    } else {

        // Find complaints with date <= new complaint date
        const complaintsBeforeOrSameDate = complaints.filter(
            (item) => item.date <= newDate
        );

        if (complaintsBeforeOrSameDate.length === 0) {
            newComplaintNo = 1;

        } else {
            const highestNumber = Math.max(
                ...complaintsBeforeOrSameDate.map(
                    (item) => item.complaintNo
                )
            );
            newComplaintNo = highestNumber + 1;
        }
    }

    // ---------------------------------------------
    // Shift existing complaint numbers — one batch API call via loadCells
    const rowsToShift = complaints.filter(
        (item) => item.complaintNo >= newComplaintNo
    );

    if (rowsToShift.length > 0) {
        // Find the column index for the complaint number header (0-indexed)
        const headerColIndex = sheet.headerValues.indexOf(complaintNumberHeader);

        // Determine the row range we need to touch (rowNumber is 1-indexed spreadsheet row)
        const minRow = Math.min(...rowsToShift.map((i) => i.row.rowNumber));
        const maxRow = Math.max(...rowsToShift.map((i) => i.row.rowNumber));

        // Load ONLY the complaint-number column for those rows — one read request
        await sheet.loadCells({
            startRowIndex: minRow - 1,   // 0-indexed
            endRowIndex: maxRow,       // exclusive
            startColumnIndex: headerColIndex,
            endColumnIndex: headerColIndex + 1,
        });

        // Mutate cell values in memory
        for (const item of rowsToShift) {
            const cell = sheet.getCell(item.row.rowNumber - 1, headerColIndex);
            cell.value = String(item.complaintNo + 1);
        }

        // Flush all changes in ONE API call
        await sheet.saveUpdatedCells();
    }

    // ---------------------------------------------
    // Create new complaint
    const newRow = await sheet.addRow({
        Date: data.date || "",
        Location: data.location || "",
        Category: data.category || "",
        "Complained Person": data.complainedPerson || "",
        "Complaint Details": data.complaintDetails || "",
        "Time Note": data.timeNote || "",
        "Time Done": data.timeDone || "",
        Supervisor: data.supervisor || "",
        Priority: data.priority || "",
        Status: data.status || data.remarks || "",
        Remarks: data.remarks || "",
        "Attended By": data.attendedBy || "",
        "Workers Assigned": data.workerNames || "",
        "Completion Date": data.completionDate || "",
        "Material Consumed": data.materialConsumed || "",
    });

    // Assign automatically generated number
    newRow.set(
        complaintNumberHeader,
        String(newComplaintNo)
    );

    await newRow.save();

    return {
        ...data,
        complaintNo: String(newComplaintNo),
    };
};

const GetAllComplaint = async () => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);
    const complaintNumberHeader = getComplaintNumberHeader(sheet);

    const rows = await sheet.getRows();

    return rows
        .map((row) => {
            const complaintNoValue = sanitizeComplaintNumber(row.get(complaintNumberHeader), "");
            return {
                complaintNo: complaintNoValue,
                date: row.get("Date"),
                location: row.get("Location"),
                category: row.get("Category"),
                complainedPerson: row.get("Complained Person"),
                complaintDetails: row.get("Complaint Details"),
                timeNote: row.get("Time Note"),
                timeDone: row.get("Time Done"),
                attendedBy: row.get("Attended By"),
                workerNames: row.get("Workers Assigned"),
                completionDate: row.get("Completion Date"),
                supervisor: row.get("Supervisor"),
                priority: row.get("Priority"),
                status: row.get("Status") || row.get("Remarks") || "",
                remarks: row.get("Remarks") || "",
                materialConsumed: row.get("Material Consumed"),
            };
        })
        .sort((a, b) => {
            const numA = getNumericComplaintNumber(a.complaintNo);
            const numB = getNumericComplaintNumber(b.complaintNo);
            if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
                return numB - numA;
            }
            return (b.complaintNo || "").localeCompare(a.complaintNo || "");
        });
};
const toDate = (v) => {
    const t = String(v || "").trim();
    const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : t.slice(0, 10);
};

const UpdateComplaint = async (complaintNo, data) => {

    const doc = await connectGoogleSheet();
    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);
    const numberHeader = getComplaintNumberHeader(sheet);
    const target = sanitizeComplaintNumber(complaintNo, "");

    // all entries of this complaint, oldest first
    const entries = (await sheet.getRows())
        .filter((r) => sanitizeComplaintNumber(r.get(numberHeader), "") === target)
        .sort((a, b) => toDate(a.get("Date")).localeCompare(toDate(b.get("Date"))));
    if (!entries.length) throw new Error("Complaint not found");
    const clickedDate = toDate(data.date || data.Date);
    const latest =
        entries.find((r) => toDate(r.get("Date")) === clickedDate) ||
        entries[entries.length - 1];

    const fieldMap = {
        "Date": ["date", "Date"],
        "Location": ["location", "Location"],
        "Category": ["category", "Category"],
        "Complained Person": ["complainedPerson", "Complained Person"],
        "Complaint Details": ["complaintDetails", "Complaint Details"],
        "Time Note": ["timeNote", "Time Note"],
        "Time Done": ["timeDone", "Time Done"],
        "Attended By": ["attendedBy", "Attended By"],
        "Workers Assigned": ["workerNames", "Workers Assigned"],
        "Completion Date": ["completionDate", "Completion Date"],
        "Supervisor": ["supervisor", "Supervisor"],
        "Priority": ["priority", "Priority"],
        "Status": ["status", "Status"],
        "Remarks": ["remarks", "Remarks"],
        "Material Consumed": ["materialConsumed", "Material Consumed"],
    };
    const getValue = (header) => {
        const key = fieldMap[header].find((k) => data[k] !== undefined);
        return key ? data[key] : undefined;
    };

    if (String(getValue("Status") || "").trim().toLowerCase() === "continue") {
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
        const sent = toDate(getValue("Date"));
        // specific date if you changed it, otherwise today
     const newDate = sent && sent !== toDate(latest.get("Date")) ? sent : today;
        if (newDate < toDate(entries[0].get("Date"))) {
            throw new Error("Date is earlier than the original complaint");
        }
        const workers = getValue("Workers Assigned");
        const remarks=getValue("Remarks");
        const ComplaintDetails=getValue("Complaint Details");

        // same date already exists: only update it
        const sameDay = entries.find((r) => toDate(r.get("Date")) === newDate);
        if (sameDay) {
            if (workers !== undefined) sameDay.set("Workers Assigned", workers);
            if (remarks !== undefined) sameDay.set("Remarks", remarks);
            if (ComplaintDetails !== undefined) sameDay.set("Complaint Details", ComplaintDetails);

            sameDay.set("Status", "Continue");
            await sameDay.save();
            return sameDay.toObject();
        }

        // new entry: same number and data, new date and workers
        const entry = {};
        for (const header of sheet.headerValues) entry[header] = latest.get(header) || "";
        entry[numberHeader] = target;
        entry["Date"] = newDate;
        entry["Status"] = "Continue";
        entry["Completion Date"] = "";
        if (workers !== undefined) entry["Workers Assigned"] = workers;
        if (remarks !== undefined) entry["Remarks"] = remarks;
        if (ComplaintDetails !== undefined) entry["Complaint Details"] = ComplaintDetails;
        const added = await sheet.addRow(entry);
        return added.toObject();
    }

    for (const header of Object.keys(fieldMap)) {
        if (header === "Date") continue;
        const value = getValue(header);
        if (value !== undefined) latest.set(header, value);
    }
    await latest.save();
    const newStatus = String(getValue("Status") || "").trim().toLowerCase();

    if (newStatus === "completed") {
        const completionDate = getValue("Completion Date");
        const openStatuses = ["continue", "in-progress", "in progress", "inprogress"];
        for (const row of entries) {

            if (row === latest) continue;

            const rowStatus = String(row.get("Status") || "").trim().toLowerCase();
            if (!openStatuses.includes(rowStatus)) continue;
            row.set("Status", getValue("Status"));
            if (completionDate !== undefined) row.set("Completion Date", completionDate);
            await row.save();


        }

    }
    return latest.toObject();



};

const GetSpecificComplaint = async (complaintNo,date) => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);
    const complaintNumberHeader = getComplaintNumberHeader(sheet);

    const rows = await sheet.getRows();

    const targetComplaintNo = sanitizeComplaintNumber(complaintNo, "");
    const targetDate = String(date || "").trim().slice(0, 10);
    const row = rows.find(
        (row) => sanitizeComplaintNumber(row.get(complaintNumberHeader), "") === targetComplaintNo && String(row.get("Date") || "").trim().slice(0, 10) === targetDate
    );

    if (!row) {
        throw new Error("Complaint not found");
    }

    const cleanedRow = row.toObject();
    const cleanComplaintNo = sanitizeComplaintNumber(cleanedRow[complaintNumberHeader], targetComplaintNo || "");
    if (cleanComplaintNo && cleanComplaintNo !== cleanedRow[complaintNumberHeader]) {
        row.set(complaintNumberHeader, cleanComplaintNo);
        await row.save();
    }

    return {
        ...cleanedRow,
        [complaintNumberHeader]: cleanComplaintNo,
        complaintNo: cleanComplaintNo,
        workerNames: row.get("Workers Assigned") || "",
    };
};

const DelComplaint = async (complaintNo, date) => {
    const doc = await connectGoogleSheet();

    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);
    const complaintNumberHeader = getComplaintNumberHeader(sheet);

    const rows = await sheet.getRows();
    const targetComplaintNo = sanitizeComplaintNumber(complaintNo, "");
    const targetNumber = Number(targetComplaintNo);

    const dateheader = "Date"
    const target = rows.find((row) => {
        const rowNo = sanitizeComplaintNumber(row.get(complaintNumberHeader), "")
        const rowDate = String(row.get(dateheader) ?? "").trim().slice(0, 10);

        return rowNo === targetComplaintNo && rowDate === date;

    });

    if (!target) {
        throw new Error("Complaint not found");
    }
    const deletedData = target.toObject();

    await target.delete();


    const remainingRows = await sheet.getRows();

    if (remainingRows.length === 0) {
        return deletedData;
    }
    // Decrease numbers greater than deleted number — one batch API call via loadCells
    const rowsToDecrement = remainingRows.filter((row) => {
        const n = Number(sanitizeComplaintNumber(row.get(complaintNumberHeader), ""));
        return !Number.isNaN(n) && n > targetNumber;
    });

    if (rowsToDecrement.length > 0) {
        const headerColIndex = sheet.headerValues.indexOf(complaintNumberHeader);

        const minRow = Math.min(...rowsToDecrement.map((r) => r.rowNumber));
        const maxRow = Math.max(...rowsToDecrement.map((r) => r.rowNumber));

        await sheet.loadCells({
            startRowIndex: minRow - 1,
            endRowIndex: maxRow,
            startColumnIndex: headerColIndex,
            endColumnIndex: headerColIndex + 1,
        });

        for (const row of rowsToDecrement) {
            const currentNumber = Number(
                sanitizeComplaintNumber(row.get(complaintNumberHeader), "")
            );
            const cell = sheet.getCell(row.rowNumber - 1, headerColIndex);
            cell.value = String(currentNumber - 1);
        }

        await sheet.saveUpdatedCells();
    }

    return deletedData;

};

const getNextComplaintNo = async () => {
    const doc = await connectGoogleSheet();
    const sheet = doc.sheetsByTitle["Complaints"];
    await safeLoadHeaderRow(sheet);
    const complaintNumberHeader = getComplaintNumberHeader(sheet);
    const rows = await sheet.getRows();
    const existingNumbers = rows
        .map((row) => getNumericComplaintNumber(row.get(complaintNumberHeader)))
        .filter((n) => !Number.isNaN(n) && n < 10000);

    const maxNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) : 0;
    return String(maxNumber + 1);
};

module.exports = {
    getCategories,
    getPriorities,
    createComplaint,
    GetAllComplaint,
    UpdateComplaint,
    GetSpecificComplaint,
    DelComplaint,
    getNextComplaintNo,
    sanitizeComplaintNumber,
    getNumericComplaintNumber,
};