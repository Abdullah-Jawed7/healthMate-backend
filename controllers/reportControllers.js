import Report from "../models/Reports.js";
import FamilyMember from "../models/FamilyMember.js";
import { uploadOnCloudinary } from "../utils/cloudinary.js";
import { errorHandler } from "../utils/errorHandler.js";
import { successHandler } from "../utils/successHandler.js";
import { pdfParser } from "../utils/pdfParser.js";

// =============================================
// 📊 Controller: Get Report + Linked Analyses
// =============================================
export const getReportAnalysis = async (req, res) => {
  try {
    const { reportId } = req.params; // e.g., /api/reports/:reportId

    if (!reportId) {
      return errorHandler(res, 400, "Report ID is required!");
    }

    console.log("🟡 [getReportAnalysis] Fetching report:", reportId);

    // 1️⃣ Find report and populate its analysis documents
    const report = await Report.findById(reportId)
      .populate({
        path: "analysisIds",
        model: "Analysis",
        select: "summary homeRemedies doctorQuestions dietTips precautions analyzerModel createdAt",
      })
      .populate({
        path: "familyMember",
        model: "FamilyMember",
        select: "memberName relation",
      })
      .populate({
        path: "user",
        model: "User",
        select: "userName email",
      });

    // 2️⃣ Handle invalid or missing report
    if (!report) {
      console.warn("⚠️ [getReportAnalysis] Report not found for ID:", reportId);
      return errorHandler(res, 404, "Report not found");
    }

    console.log("✅ [getReportAnalysis] Report found. Populated analyses:", report.analysisIds?.length);

    // 3️⃣ Build a clean response object
    const response = {
      reportDetails: {
        _id: report._id,
        name: report.name,
        doctorName: report.doctorName,
        hospitalName: report.hospitalName,
        vitals: report.vitals,
        url: report.url,
        createdAt: report.createdAt,
        user: report.user,
        familyMember: report.familyMember,
      },
      analyses: report.analysisIds || [],
    };

    // 4️⃣ Return success response
    return successHandler(res, 200, "Report and analyses fetched successfully!", response);
  } catch (error) {
    console.error("❌ [getReportAnalysis] Error:", error);
    return errorHandler(res, 500, "Internal Server Error");
  }
};

// =============================
// 📄 Route: Add Medical Report
// =============================
export const addReport = async (req, res) => {
  try {
    const { userId, familyMemberId, name, doctorName, hospitalName, vitals } = req.body;

    // 1️⃣ Validate file upload
    if (!req.file) {
      return errorHandler(res, 400, "Report PDF file is required!");
    }

    console.log("🟡 [addReport] Received file:", req.file.originalname);

    // 2️⃣ Upload PDF to Cloudinary
    const pdfUrl = await uploadOnCloudinary(req.file, "memory");
    if (!pdfUrl) {
      return errorHandler(res, 500, "Failed to upload PDF to Cloudinary!");
    }
    console.log("✅ [addReport] PDF uploaded to Cloudinary:", pdfUrl);

    // 3️⃣ Create report entry FIRST (so we get _id)
    const reportData = {
      user: userId,
      familyMember: familyMemberId,
      name,
      doctorName,
      hospitalName,
      vitals: vitals ? JSON.parse(vitals) : {},
      url: pdfUrl,
    };

    // Save initial report to DB
    const newReport = await Report.create(reportData);
    console.log("✅ [addReport] Report saved with ID:", newReport._id);

    // 4️⃣ Parse the PDF using Gemini
    // Passing the full report and the file buffer
    console.log("🟡 [addReport] Calling pdfParser for analysis...");
    const analysisId = await pdfParser(newReport, { file: req.file });
    console.log("✅ [addReport] Analysis created with ID:", analysisId);

    // 5️⃣ Update report with analysis ID
    if (analysisId) {
      newReport.analysisIds.push(analysisId);
      await newReport.save();
      console.log("✅ [addReport] Analysis ID linked to report:", analysisId);
    } else {
      console.warn("⚠️ [addReport] No analysisId returned from pdfParser");
    }

    // 6️⃣ Link report to family member
    await FamilyMember.findByIdAndUpdate(familyMemberId, {
      $push: { reports: newReport._id },
    });
    console.log("✅ [addReport] Report linked to family member:", familyMemberId);

    // 7️⃣ Send final response
    return successHandler(res, 200, "Report uploaded and analyzed successfully!", newReport);

  } catch (error) {
    console.error("❌ [addReport] Error:", error);
    return errorHandler(res, 500, "Internal Server Error");
  }
};

// ====================================================
// 📋 Controller: Get All Reports for a Family Member
// ====================================================
export const getReportsByFamilyMember = async (req, res) => {
  try {
    const { familyMemberId } = req.params;

    // 1️⃣ Validate request
    if (!familyMemberId) {
      return errorHandler(res, 400, "Family member ID is required!");
    }

    console.log("🟡 [getReportsByFamilyMember] Fetching reports for:", familyMemberId);

    // 2️⃣ Find reports for that family member & populate analysis info
    const reports = await Report.find({ familyMember: familyMemberId })
      .populate({
        path: "analysisIds",
        model: "Analysis",
        select: "summary doctorQuestions dietTips precautions analyzerModel createdAt",
      })
      .populate({
        path: "familyMember",
        model: "FamilyMember",
        select: "memberName relation",
      })
      .populate({
        path: "user",
        model: "User",
        select: "userName email",
      })
      .sort({ createdAt: -1 }); // latest first

    // 3️⃣ Handle case where no reports found
    if (!reports.length) {
      console.warn("⚠️ [getReportsByFamilyMember] No reports found for:", familyMemberId);
      return errorHandler(res, 404, "No reports found for this family member");
    }

    console.log(`✅ [getReportsByFamilyMember] Found ${reports.length} reports`);

    // 4️⃣ Format response cleanly
    const formattedReports = reports.map((report) => ({
      _id: report._id,
      name: report.name,
      doctorName: report.doctorName,
      hospitalName: report.hospitalName,
      vitals: report.vitals,
      url: report.url,
      createdAt: report.createdAt,
      analyses: report.analysisIds,
      familyMember: report.familyMember,
      user: report.user,
    }));

    // 5️⃣ Send success response
    return successHandler(res, 200, "Reports fetched successfully!", formattedReports);
  } catch (error) {
    console.error("❌ [getReportsByFamilyMember] Error:", error);
    return errorHandler(res, 500, "Internal Server Error");
  }
};

// Add Report Controller
// export const addReport = async (req, res) => {
//   try {
//     const { userId, familyMemberId, name, doctorName, hospitalName, vitals } = req.body;

//     // File check
//     if (!req.file) {
//       return errorHandler(res, 400, "Report PDF file is required!");
//     }

//     // Upload PDF to Cloudinary
//     const pdfUrl = await uploadOnCloudinary(req.file, "memory");
//     if (!pdfUrl) {
//       return errorHandler(res, 500, "Failed to upload PDF to Cloudinary!");
//     }
    
//     // Save report to DB
//     const newReport = {
//         user: userId,
//         familyMember: familyMemberId,
//         name,
//         doctorName,
//         hospitalName,
//         vitals: vitals ? JSON.parse(vitals) : {}, // Vitals as dynamic key/value
//         url: pdfUrl,
//     };

//     // const newReport = new Report({
//     //     user: userId,
//     //     familyMember: familyMemberId,
//     //     name,
//     //     doctorName,
//     //     hospitalName,
//     //     vitals: vitals ? JSON.parse(vitals) : {}, // Vitals as dynamic key/value
//     //     url: pdfUrl,
//     // });
//     console.log('before parser', req.file)
//     const analysesID = await pdfParser(newReport, {file:req.file})
//      console.log('after parser' , analysesID)
//    const report = new Report({
//         analysisIds:[analysesID],
//         user: userId,
//         familyMember: familyMemberId,
//         name,
//         doctorName,
//         hospitalName,
//         vitals: vitals ? JSON.parse(vitals) : {}, // Vitals as dynamic key/value
//         url: pdfUrl,
//     });

//     const savedReport = await report.save();

//     await FamilyMember.findByIdAndUpdate(familyMemberId, {
//       $push: { reports: savedReport._id }
//     });
//     return successHandler(res, 200, "Report uploaded and saved successfully!", savedReport)

//   } catch (error) {
//     console.log(error);
//     return errorHandler(res, 500, "Internal Server Error");
//   }
// };
