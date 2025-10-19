import  { PDFParse } from "pdf-parse";
import { GoogleGenerativeAI } from "@google/generative-ai";
import  Analysis  from "../models/AnalysisSchema.js"; // assuming you have this schema
import pdfjs from "@/utils/pdfNodeShim.js";
PDFParser.PDFJS = pdfjs;
// initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

import { errorHandler } from "./errorHandler.js";

export const pdfParser = async (report, req) => {
  try {
    if (!report.url) throw new Error("PDF URL is missing in the report");
    try {
      if (!req.file)
        return res.status(400).json({ error: "No PDF file uploaded" });

      // Step 1: Parse PDF content
      // const fileBuffer = fs.readFileSync(req.file.path);
      const parser = await new PDFParse({data:req.file.buffer});
      const text =(await parser.getText()).text;
      console.log(text)
//       parser.getText().then((result)=>{
//     console.log(result.text)
// }).finally(async ()=>{
//     await parser.destroy();
// });
    //  console.log({pdfData})
      if (!text)
        return { error: "Empty PDF or unreadable content" }
      // res
      //     .status(400)
      //     .json({ error: "Empty PDF or unreadable content" });

      // Step 2: Prompt Gemini
      const prompt = `
You are a medical analysis assistant. 
Given the text of a medical report below, extract and summarize:
1. Short overall summary
2. Home remedies (if any)
3. Questions the patient can ask the doctor
4. Diet tips
5. Precautions

If any field is not applicable or not found, return "-" for that field.
Return data in JSON format matching this schema:
{
  "summary": "",
  "homeRemedies": [],
  "doctorQuestions": [],
  "dietTips": [],
  "precautions": []
}

Report text:
${text}
    `;
// const data = {
//   inlineData: {
//     data: text,
//     mimeType: "image/png",
//   },
// };

// const result = await model.generateContent([prompt, data]);
// console.log(result.response.text());  

      const result = await model.generateContent(prompt);
      console.log(result, "-____----____-___-____-__-_")
      const rawOutput = await result.response.text();
      console.log(rawOutput, "-____----____-___-____-__-_")

      // Step 3: Clean and parse the output safely
      let parsed;
      try {
        const jsonMatch = rawOutput.match(/\{[\s\S]*\}/);
  parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawOutput);
        // parsed = JSON.parse(rawOutput);
      } catch {
        parsed = {
          summary: "-",
          homeRemedies: ["-"],
          doctorQuestions: ["-"],
          dietTips: ["-"],
          precautions: ["-"],
        };
      }
      // Step 4: Fill missing fields with "-"
      const filled = {
        summary: parsed.summary || "-",
        homeRemedies: parsed.homeRemedies?.length ? parsed.homeRemedies : ["-"],
        doctorQuestions: parsed.doctorQuestions?.length
          ? parsed.doctorQuestions
          : ["-"],
        dietTips: parsed.dietTips?.length ? parsed.dietTips : ["-"],
        precautions: parsed.precautions?.length ? parsed.precautions : ["-"],
      };
      console.log(filled, "=====> Filled error");
      // Step 5: Save to MongoDB
      const analysis = await Analysis.create({
        report: report._id, // must be passed in body
        summary: filled.summary,
        homeRemedies: filled.homeRemedies,
        doctorQuestions: filled.doctorQuestions,
        dietTips: filled.dietTips,
        precautions: filled.precautions,
        analyzerModel: "gemini",
      });
      console.log(analysis, "analysis");
     return analysis._id
    } catch (err) {
      console.error(err);
      return{ error: "Server error", details: err.message };
    }
  } catch (error) {
    return errorHandler(error);
  }
};
