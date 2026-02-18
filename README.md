# 🚀 Workflow Documentation: SoilFER QA/QC Automation (FAO Guatemala)

**Project:** SoilFER Data Validation & Reporting System
**Platform:** n8n
**Last Updated:** [Current Date]
**Status:** Operational / Optimization Phase

## 1. Executive Summary

The objective of this workflow is to automate the Quality Assurance/Quality Control (QA/QC) process for soil sampling data collected via **KoboToolbox**. The system fetches daily data, validates it against strict scientific and geographic protocols, archives processed records to **Google Sheets**, and generates a highly detailed, actionable HTML report via **Google Gemini (AI)** to be emailed to project coordinators.

## 2. Workflow Architecture

The workflow follows a linear pipeline structure:

1. **Ingestion:** Fetches survey data from KoboToolbox API (last 30 days window) and filters for **new** records only (comparing UUIDs against a historical Google Sheet).
2. **Processing (The "Super Node"):** A complex JavaScript engine that cleans data and runs multi-agent validation logic.
3. **Archiving:** Splits the data into "Detailed Sites" and "PSU Summaries" and appends them to Google Sheets.
4. **Reporting:** Sends the validated JSON to an LLM (Google Gemini) to generate a "bulletproof" HTML email.
5. **Delivery:** Sends the HTML report via Gmail.

---

## 3. Key Components & Logic

### A. The "Super Node" (JavaScript Validation Engine)

*Formerly known as "Geo-Validation & Map Engine"*

Instead of using multiple nodes or AI for basic logic, we consolidated all validation into one high-performance JavaScript node that simulates three "Expert Agents":

1. **🕵️ Agent 1: PSU & Spatial Expert**
* **Input:** Site GPS coordinates vs. PSU Bounding Box (Reference Data).
* **Logic:** Checks if the point falls inside the assigned PSU.
* **Output:** Generates dynamic Google Static Maps URLs (drawing the bounding box and markers) and flags "OUT_OF_BOUNDS" errors.


2. **🔬 Agent 2: Data Consistency Expert**
* **Logic:**
* **Time:** Flags surveys shorter than 5 minutes.
* **Photos:** Checks for existence of 5 required photos (Soil + N/E/S/W).
* **Sampling Logic (Critical):** Detects contradictions, specifically **"Ghost Samples"** (e.g., Depth D2 = 0cm BUT a QR code was scanned).




3. **🌿 Agent 3: Land Cover Expert**
* **Logic:**
* Ensures `landcover_total` >= 100%.
* Ensures a valid `landcover_type` is selected (cannot be empty).





### B. Google Sheets Integration

The workflow writes to a file with two specific tabs. Since the "Super Node" outputs a nested JSON, intermediate Code Nodes were created to split the stream:

* **Tab "Site":** Records individual survey details (UUID, Depths, QR codes, Errors, Validation Status).
* **Tab "PSU":** Tracks the aggregate status of the Sampling Unit (Pending/Complete, Map Image URL, Missing sites count).

### C. The AI Reporting Engine (LLM)

We iterated significantly on the Prompt and System Message to ensure the HTML output is robust for email clients (Outlook/Gmail).

* **Model:** Google Gemini (via LangChain).
* **System Persona:** "Senior Data Analyst" – constructive, professional, and exhaustive.
* **Key Prompt Instructions:**
* **No Summary:** Forced the model to list **all** 20+ records, not just a summary of 5.
* **Strict HTML:** Uses `<table>` layouts instead of CSS Grid (which breaks in emails).
* **Image Handling:** Forces `width: 100%; height: auto` to prevent map images from being cut off.
* **Visual Diagnostics:**
* **Red:** Critical errors (PSU bounds, Ghost Samples).
* **Orange:** Warnings (Land Cover classification missing).
* **Green:** Approved data.





---

## 4. Current State of Development

### ✅ Completed

* [x] **Data Parsing:** Extraction of nested Kobo fields (arrays for land cover).
* [x] **Validation Logic:** All three agents (Spatial, Data, LC) are implemented in JS.
* [x] **Database:** Google Sheets connection is configured with correct column headers.
* [x] **Reporting:** The HTML template is optimized. It successfully detects "Ghost Samples" and "Missing Classification" and renders maps correctly without cropping.

### ⚠️ Pending / To-Do

* **Connect Google Sheets:** You need to connect the actual nodes `Prepare Site Data` and `Prepare PSU Data` to the output of the Super Node.
* **Authentication:** Ensure the Google Service Account credentials have "Editor" access to the specific Spreadsheet ID.
* **Live Testing:** Run the full flow with 20+ real records to confirm the LLM doesn't hallucinate or truncate the list (the prompt is designed to prevent this, but verification is needed).

## 5. Technical Reference (for Developers)

**Critical Code Snippet (Logic Check in JS):**

```javascript
// Example of the "Ghost Sample" check in the Super Node
if (data.depth_d2 == 0 && data.qr_sub) {
    recordErrors.push("[DATA] ⚠️ Logical Error: QR scanned for 0cm depth");
}

```

**Critical Prompt Instruction (for HTML):**

```text
"EXHAUSTIVENESS: Your task is to report, not summarize. If you receive 20 records, you must generate a table with 20 rows. PROHIBITED to omit rows."
"IMAGES: Never use 'object-fit: cover'. Use 'width: 100%; height: auto;'."

```
