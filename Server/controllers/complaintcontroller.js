const {
    createComplaint,
    GetAllComplaint,
    UpdateComplaint,
    GetSpecificComplaint,
    DelComplaint,
    getNextComplaintNo,
} = require("../services/googleSheetservice");

const addComplaint = async (req, res) => {
    try {
        const complaint = await createComplaint(req.body);

        return res.status(201).json({
            success: true,
            message: "Complaint Added Successfully",
            data: complaint,
        });
    } catch (error) {
        console.log(error);
        return res.status(500).json({
            success: false,
            message: "Failed to add complaint",
        });
    }
};

const getAllComplaints = async (req, res) => {
    try {
        const complaints = await GetAllComplaint();

        return res.status(200).json({
            success: true,
            message: "Complaints Fetched Successfully",
            data: complaints,
        });
    } catch (error) {
        console.log(error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch complaints",
        });
    }
};


const updateComplaint = async (req, res) => {
    try {
        const complaint = await UpdateComplaint(req.params.complaintNo, req.body);

        return res.status(200).json({
            success: true,
            message: "Complaint Updated Successfully",
            data: complaint,
        });
    } catch (error) {
        console.log(error);
        return res.status(500).json({
            success: false,
            message: "Failed to update complaint",
        });
    }
};


const getSpecificComplaint = async (req, res) => {
    try {
        const complaint = await GetSpecificComplaint(req.params.complaintNo, req.params.date);

        return res.status(200).json({
            success: true,
            message: "Complaint Fetched Successfully",
            data: complaint,
        });
    } catch (error) {
        console.log(error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch complaint",
        });
    }
};

const DeleteComplaint = async (req, res) => {
    try {

        const { complaintNo } = req.params;
        const { date } = req.query;


        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({
                success: false,
                message: "Valid date is required",
            });
        }


        const complaint = await DelComplaint(complaintNo, date);

        // covers null, 0 rows affected, or an empty array
        if (!complaint || complaint.affectedRows === 0 || complaint.rowCount === 0 || complaint.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Complaint not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: `Complaint ${req.params.complaintNo} deleted successfully`,
            data: complaint,
        });
    } catch (error) {
        console.log(error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete complaint",
        });
    }
};

const nextComplaintNo = async (req, res) => {
    try {
        const complaintNo = await getNextComplaintNo();
        return res.status(200).json({
            success: true,
            data: { complaintNo },
        });
    } catch (error) {
        console.log(error);
        return res.status(500).json({
            success: false,
            message: "Failed to get next complaint number",
        });
    }
};

module.exports = {
    addComplaint,
    getAllComplaints,
    updateComplaint,
    getSpecificComplaint,
    DeleteComplaint,
    nextComplaintNo,
};