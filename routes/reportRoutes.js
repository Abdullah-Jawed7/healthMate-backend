import express from "express";
import { addReport, getReportAnalysis, getReportsByFamilyMember } from "../controllers/reportControllers.js";
import { memoryUpload } from "../middlewares/multer.js";

const router = express.Router();

router.post(
  "/add",
  memoryUpload.single("reportFile"), 
  addReport
);
router.get(
  "/:reportId",
  getReportAnalysis
);
router.get(
  "/all/:familyMemberId",
  getReportsByFamilyMember
);

export default router;
