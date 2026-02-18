# Google Sheet Schema — SoilFER Collect QA/QC (Soil Sampling Only)

**Sheet ID:** `1JjRG867pQu3nWK0GbtrGQqXAUp0KuQtMK19MlQ6xsj4`
**Sheet URL:** https://docs.google.com/spreadsheets/d/1JjRG867pQu3nWK0GbtrGQqXAUp0KuQtMK19MlQ6xsj4/edit
**Scope:** Soil sampling field data QA/QC only. No land cover.
**Phase 1:** GTM (Guatemala) only.

---

## Tab 1: `Sites`

One row per Kobo submission. Primary key: `uuid`.

| # | Column | Type | Writer | Description |
|---|--------|------|--------|-------------|
| 1 | uuid | string | n8n | Kobo submission UUID (primary key) |
| 2 | site_id | string | n8n | Site identifier (e.g. GTM0286_6_1C) |
| 3 | psu_id | string | n8n | Derived from site_id (e.g. GTM0286) |
| 4 | iso3 | string | n8n | Country code (GTM) |
| 5 | province | string | n8n | Province/department |
| 6 | surveyor | string | n8n | Surveyor name |
| 7 | submission_time | string | n8n | ISO timestamp from Kobo |
| 8 | start_time | string | n8n | Survey start timestamp |
| 9 | duration_min | number | n8n | Minutes between start and submission |
| 10 | gps_lat | number | n8n | Latitude |
| 11 | gps_lon | number | n8n | Longitude |
| 12 | gps_elevation | number | n8n | Elevation (m) |
| 13 | gps_accuracy | number | n8n | GPS accuracy (m) |
| 14 | accessibility | string | n8n | yes / no |
| 15 | sampling_succeeded | string | n8n | yes / no |
| 16 | r0_d1 | number | n8n | R0 topsoil depth (cm) |
| 17 | r0_d2 | number | n8n | R0 subsoil depth (cm) |
| 18 | p1_d1 | number | n8n | P1 topsoil depth (cm) |
| 19 | p1_d2 | number | n8n | P1 subsoil depth (cm) |
| 20 | p2_d1 | number | n8n | P2 topsoil depth (cm) |
| 21 | p2_d2 | number | n8n | P2 subsoil depth (cm) |
| 22 | p3_d1 | number | n8n | P3 topsoil depth (cm) |
| 23 | p3_d2 | number | n8n | P3 subsoil depth (cm) |
| 24 | avg_d1 | number | n8n | Average topsoil depth |
| 25 | avg_d2 | number | n8n | Average subsoil depth |
| 26 | barcode_topsoil | string | n8n | Topsoil barcode value |
| 27 | barcode_subsoil | string | n8n | Subsoil barcode value |
| 28 | has_photo_north | boolean | n8n | N photo present? |
| 29 | has_photo_east | boolean | n8n | E photo present? |
| 30 | has_photo_south | boolean | n8n | S photo present? |
| 31 | has_photo_west | boolean | n8n | W photo present? |
| 32 | has_photo_soil1 | boolean | n8n | Soil photo 1 present? |
| 33 | has_photo_soil2 | boolean | n8n | Soil photo 2 present? |
| 34 | qc_status | string | engine/webapp | Pending / Approved / Rejected / NeedsReview |
| 35 | qc_error_count | number | engine | Number of errors |
| 36 | qc_warning_count | number | engine | Number of warnings |
| 37 | qc_errors | string | engine | JSON array of error objects |
| 38 | qc_warnings | string | engine | JSON array of warning objects |
| 39 | qc_auto_status | string | engine | Immutable engine verdict |
| 40 | reviewer | string | webapp | Reviewer name |
| 41 | reviewed_at | string | webapp | ISO timestamp |
| 42 | reviewer_notes | string | webapp | Free-text notes |
| 43 | correction_proposals | string | engine | JSON array of proposed corrections |
| 44 | corrections_applied | string | webapp | JSON array of accepted corrections |
| 45 | comments | string | n8n | Surveyor final comments |
| 46 | form_version | string | n8n | Kobo __version__ |
| 47 | ingested_at | string | n8n | When n8n processed this record |

### Write rules
- **n8n (new UUID):** Append row, set qc_status=Pending.
- **n8n (existing UUID, qc_status=Pending):** Update cols 1-33, 45-47. Re-run validation, update 34-39.
- **n8n (existing UUID, qc_status!=Pending):** Update raw fields (1-33, 45-47) only. NEVER overwrite 34-44.
- **Webapp:** Update cols 34-44 only.

---

## Tab 2: `PSU_Summary`

One row per PSU. Recalculated by n8n on each run.

| # | Column | Type | Description |
|---|--------|------|-------------|
| 1 | psu_id | string | PSU code (e.g. GTM0286) |
| 2 | iso3 | string | Country code |
| 3 | num_sites_total | number | Total submissions |
| 4 | num_sites_pending | number | qc_status = Pending |
| 5 | num_sites_approved | number | qc_status = Approved |
| 6 | num_sites_rejected | number | qc_status = Rejected |
| 7 | num_sites_needs_review | number | qc_status = NeedsReview |
| 8 | num_sites_with_errors | number | qc_error_count > 0 |
| 9 | completion_status | string | Complete / Incomplete |
| 10 | last_submission | string | Most recent submission_time |
| 11 | last_update | string | When this row was last updated |
| 12 | map_image | string | Google Static Maps URL (optional) |

---

## Tab 3: `Audit_Log`

Append-only. One row per human/system action.

| # | Column | Type | Description |
|---|--------|------|-------------|
| 1 | log_id | string | Unique ID |
| 2 | timestamp | string | ISO timestamp |
| 3 | uuid | string | Related site UUID |
| 4 | site_id | string | Related site ID |
| 5 | action | string | APPROVE / REJECT / NEEDS_REVIEW / APPLY_CORRECTION / ADD_NOTE / INGESTED / RE_INGESTED |
| 6 | previous_status | string | qc_status before |
| 7 | new_status | string | qc_status after |
| 8 | reviewer | string | Who did it |
| 9 | notes | string | Free-text |
| 10 | correction_detail | string | JSON of correction (if applicable) |
| 11 | source | string | webapp / n8n / api |
