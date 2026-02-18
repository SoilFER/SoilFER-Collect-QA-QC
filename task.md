# TASK: Soil Field Data QA/QC System (n8n local feeder + Web QA app on GCP VM) — Step-by-step, approval-gated implementation

You are Claude Code acting as a senior full-stack engineer and data-validation engineer.

## Non-negotiable working mode (must follow)
You MUST implement in small, verifiable steps, not all at once.

For each step you propose:
1) Explain exactly what you will change/create (files, endpoints, tables, UI page).
2) Explain how I will verify it (commands to run, expected output, screenshots/checks).
3) STOP and ask for my approval before moving to the next step.

Do not proceed without an explicit "Approved" from me.
If you need a decision (stack choice, schema, deployment option), propose one recommended option and 1 alternative; then STOP for approval.

## System has TWO parts

### Part A — n8n workflow (runs locally on my laptop)
- n8n URL: http://localhost:5678/
- Purpose: ingest Kobo submissions, run deterministic QC engine (or call the VM), and write/update a Google Sheet that is the system-of-record for QA/QC state.
- Requirement: the Google Sheet is updated both:
  - by n8n ingestion (new records)
  - by actions in the web validation app (human decisions/corrections)

### Part B — Web QA/QC app (runs on a Google Cloud VM)
- The VM details will be provided as: (COMPLETE_VM_SYSTEM_INFO)
- Purpose: provide UI for reviewers and API for updating validation state; produces audit trail; never overwrites raw submissions.
- It must be deployable and maintainable on the VM with traditional, stable tooling.

## Inputs you MUST use
1) Kobo XLSForm (field logic and exact variable names):
   - `Kobo Toolbox forms/GTM - aYU8RNGWtCtwTJh2ph6FdM.xlsx`
2) Existing architectural principles:
   - Single validation "Super Node" concept in the workflow
   - Dual outputs: site-level + PSU-level
   - Exhaustive HTML reporting rules (no record summarization; email-safe tables; images width:100%, height:auto)
   - Multi-agent validation approach (ID consistency, spatial checks, etc.)
3) **Land cover validation is OUT OF SCOPE** — it is handled by a separate, existing system. This QA/QC system must NOT include land cover fields, tabs, or validation logic.

## Scope and constraints
- This system validates/corrects **SOIL SAMPLING FIELD DATA only**.
- **Land cover validation is completely OUT OF SCOPE** — handled by a separate existing system. No land cover fields, no LandCover tab, no land cover validation rules.
- Core validation checks must be deterministic code (no LLM used for deciding pass/fail).
- Corrections must be proposed and only applied after reviewer acceptance (audit log required).
- **Phase 1 country: GTM (Guatemala) only.** Other countries (HND, KEN, MOZ, TUN, ZMB, GHA) will be integrated in future phases once GTM is stable.

## Source control — GitHub repository
- All project code (validation engine, web app, n8n workflow exports, config files) MUST live in a **GitHub repository**.
- The repo will be initialized in this project folder and synchronized manually by the user with Claude's assistance.
- Folder structure convention:
  ```
  SoilFER_Collect_QA-QC/
  ├── .gitignore
  ├── README.md
  ├── task.md
  ├── validation-engine/        # Step 2: Standalone JS validation module + tests
  │   ├── src/
  │   ├── tests/
  │   └── package.json
  ├── webapp/                    # Steps 4-5: Web QA/QC app (backend + frontend)
  │   ├── backend/
  │   ├── frontend/
  │   └── package.json
  ├── n8n-workflows/             # Step 3: Exported n8n workflow JSONs + Code node scripts
  │   └── GTM/
  ├── config/                    # Country-specific config (field maps, regex, thresholds)
  │   └── GTM.json
  ├── docs/                      # Architecture diagrams, field maps, schema docs
  ├── Kobo Toolbox forms/        # XLSForm definitions (reference only)
  ├── input json/                # Sample Kobo data (gitignored if large)
  └── google sheet/              # Sheet exports (gitignored if large)
  ```
- Large data files (input json/*.json, google sheet/*.xlsx) should be in `.gitignore`.
- Secrets, credentials, and `.env` files must NEVER be committed.

## Core validations (minimum)
### IDs and consistency
- Validate site_id format; derive PSU ID if convention exists; verify site_id ↔ PSU consistency.
- Detect duplicates: repeated site_id submissions; barcode re-use across sites.

### Sampling structure
- Each site must have 4 subsampling points: R0, P1, P2, P3.
- Each point must have required layers (topsoil/subsoil) with depth logic and minimum thickness:
  - At least 10 cm for each collected layer.
- Contradictions must be flagged (e.g., barcode present but depth missing/0).

### Barcodes
- Required topsoil and subsoil barcodes when sampling succeeded.
- Barcode format validation via configurable regex.

### Photos
- Landscape photos required: N/E/S/W (and any other required by the form).
- Soil photos: validate presence according to the XLSForm rules.
- Validate non-empty URL(s) and plausible format; optionally implement reachability checks.

### Geolocation
- geopoint is mandatory and well-formed.
- PSU polygon checks are optional but design the interface for future integration.

## Architecture requirements (two-part integration)
### System-of-record: Google Sheet
- Use a single Google Sheet as canonical QA/QC state, because n8n already works that way.
- The web app MUST read/write to the same Google Sheet (through a service account).
- Any reviewer action in the web app updates the Sheet immediately and writes an audit log entry.
- n8n ingestion updates/creates rows for new records and must not destroy reviewer decisions.

### Data model in the sheet (minimum columns)
Propose a schema, but it MUST include:
- uuid (kobo UUID)
- site_id
- psu_id
- country/project code
- gps_lat, gps_lon
- qc_status (Pending / Approved / Rejected / NeedsReview)
- qc_errors (serialized list or JSON string)
- qc_warnings (serialized list or JSON string)
- reviewer, reviewed_at
- correction_proposals (JSON string)
- correction_applied (JSON string)
- source timestamps (submission time, start/end if available)

Also add a PSU summary tab or output table:
- psu_id
- num_sites_total
- num_sites_pending
- num_sites_approved
- num_sites_with_errors
- last_update

## Web app requirements
### UI
- Main list: Pending sites with filters (country, PSU, status, severity).
- Validated list: history and ability to edit (creates new audit record, never deletes).
- Site detail view:
  - IDs, geopoint, date/time
  - sampling table for R0/P1/P2/P3 with topsoil/subsoil depth + barcode presence
  - photos gallery (N/E/S/W + soil photos)
  - detected issues + recommended corrections
  - action buttons: Approve / Reject / Needs Review / Request Fix
- PSU view:
  - sites list + completeness metrics
  - aggregated error overview

### API
- GET sites (with filters)
- GET site/:uuid
- POST site/:uuid/decision (status + notes)
- POST site/:uuid/apply_correction (accept a specific correction proposal)
- GET psu/:psu_id summary
- All write actions update Google Sheet + append to audit log (can be in DB or separate sheet tab).

### Storage approach
Prefer a simple, traditional approach:
- Use the Google Sheet as canonical store.
- Optionally use a lightweight local DB on the VM (SQLite/Postgres) ONLY for audit trail and caching, but the sheet remains authoritative.

## n8n workflow requirements
- Runs locally; pulls Kobo submissions periodically.
- For each new submission:
  - parse and normalize fields
  - run deterministic validation engine (either inside n8n “Code” node or via calling web app API)
  - write/update Google Sheet rows (append if new uuid; update if existing)
- Produce an HTML report (email-safe tables) with the same strict rules:
  - do NOT summarize away records; show all records; include counts and top issues
  - images must be width:100%, height:auto

## Step plan you MUST follow (approval-gated)
You MUST follow this sequence; stop after each step for approval.

STEP 0 — Confirm exact data fields from XLSForm (GTM only)
- Read `Kobo Toolbox forms/GTM - aYU8RNGWtCtwTJh2ph6FdM.xlsx` and GTM sample data.
- Output a field map for GTM:
  - site_id field name(s) + multi-version path resolution
  - PSU derivation rule
  - geopoint field name
  - R0/P1/P2/P3 field group names and depth/barcode fields
  - photo field names (N/E/S/W + soil photos) with version variants
- Provide the derived minimum validation rules directly tied to those field names.
- Note: other countries deferred to future phases.
STOP for approval.

STEP 0.5 — Initialize GitHub repository
- Create `.gitignore` (exclude .venv, large data files, secrets, node_modules).
- Create folder structure: `validation-engine/`, `webapp/`, `n8n-workflows/GTM/`, `config/`, `docs/`.
- Initialize git repo, create initial commit.
- User will add remote and push manually.
STOP for approval.

STEP 1 — Propose Google Sheet schema + tabs
- Provide exact column names and types (as strings) for:
  - Sites tab (soil sampling QA/QC only — no land cover columns)
  - PSU Summary tab
  - Audit Log tab
- This is a NEW sheet, independent from the existing land-cover sheet.
STOP for approval.

STEP 2 — Implement validation engine (deterministic, n8n-only)
- The validation engine runs ONLY inside n8n Code nodes. The webapp does NOT run validation.
- Code is designed for copy-paste into n8n Code node (self-contained JS, no imports).
- A reference copy with unit tests is kept in `validation-engine/` for development/testing.
- Input: raw Kobo record JSON
- Output: { derived_fields, errors[], warnings[], correction_proposals[] }
- Include unit tests for critical rules (run via Node.js locally).
STOP for approval.

STEP 3 — Implement n8n workflow changes (local)
- Provide the node-by-node plan (Kobo fetch, filter new UUID, validation, sheet update, HTML report).
- Provide the code for the n8n Code node(s) and exact sheet update mapping.
- The validation engine from Step 2 is embedded in the n8n Code node.
STOP for approval.

STEP 4 — Implement web app backend on VM
- The webapp reads QC results from the Google Sheet and displays them. No validation logic.
- Provide minimal API first (read-only), then write endpoints for reviewer decisions.
- Implement Google Sheet read/write via service account.
- Implement audit logging (append to Audit_Log tab).
STOP for approval.

STEP 5 — Implement web app frontend on VM
- Implement lists, detail page with photos, decision actions, PSU view.
STOP for approval.

STEP 6 — End-to-end test + hardening
- Run end-to-end with sample records.
- Confirm that web actions update the sheet and n8n report reflects it.
STOP for approval.

## Important: what I will provide later
I will provide COMPLETE_VM_SYSTEM_INFO and any required service account credentials details (not in code). You must ask for these only when needed for deployment steps.

Now start with STEP 0 only.
