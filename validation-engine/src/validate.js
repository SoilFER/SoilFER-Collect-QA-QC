/**
 * SoilFER Collect QA/QC — Deterministic Validation Engine
 *
 * Purpose: Parse raw Kobo submissions and run soil sampling validation rules.
 * Target: n8n Code node (self-contained, no imports).
 *
 * Input:  raw Kobo record object (flat key-value from KoboToolbox API)
 * Output: { derived, errors[], warnings[], corrections[], qc_auto_status }
 *
 * Country: GTM (Guatemala) — Phase 1
 */

// ============================================================
// CONFIGURATION (from config/GTM.json — inlined for n8n)
// ============================================================

const CONFIG = {
  site_id_regex: /^GTM\d{3,5}[-_]\d+[-_]\d+[A-Z]?$/,
  barcode_regex: /.{5,}/,
  min_topsoil_depth_cm: 10,
  min_subsoil_depth_cm: 40,
  min_survey_duration_min: 5,
  max_survey_duration_min: 480,
  max_gps_accuracy_m: 50,
  expected_subsampling_points: 4,
  required_directional_photos: ['north', 'east', 'south', 'west'],
  required_soil_photos: ['soil_photo_1'],
};

// ============================================================
// FIELD RESOLVER — handles multi-version GTM form paths
// ============================================================

/**
 * Resolve a field value from a Kobo record, trying multiple paths.
 * @param {object} data - raw Kobo record
 * @param {string|string[]} paths - single path or array of paths [V3, V2, V1]
 * @returns {*} first non-null/non-undefined value found, or null
 */
function resolve(data, paths) {
  if (typeof paths === 'string') {
    const val = data[paths];
    return val !== undefined && val !== null && val !== '' ? val : null;
  }
  if (Array.isArray(paths)) {
    for (const p of paths) {
      const val = data[p];
      if (val !== undefined && val !== null && val !== '') return val;
    }
  }
  return null;
}

// ============================================================
// PARSER — extract and normalize fields from raw Kobo record
// ============================================================

function parseRecord(data) {
  // --- Identifiers ---
  const uuid = data._uuid || data['formhub/uuid'] || null;
  const submission_time = data._submission_time || null;
  const start = data.start || null;
  const today = data.today || null;
  const form_version = data.__version__ || null;
  const deviceid = data.deviceid || null;

  const surveyor =
    resolve(data, 'soilFER_collect/section0_general_Info/surveyor_name') ||
    data.username ||
    'unknown';

  // --- Site Identification ---
  const site_id = resolve(data, 'soilFER_collect/soil_description_sampling/Site_identification/site_id') || '';
  const psu_id = site_id ? site_id.split(/[-_]/)[0] : '';
  const iso3 = site_id ? site_id.substring(0, 3) : '';
  const province = resolve(data, 'soilFER_collect/soil_description_sampling/Site_identification/selected_province') || '';
  const accessibility = resolve(data, 'soilFER_collect/soil_description_sampling/Site_identification/accessibility_status') || '';
  const sampling_succeeded = resolve(data, 'soilFER_collect/soil_description_sampling/sampling_status/sampling_succeeded') || '';

  // --- Geopoint ---
  const geopointRaw = resolve(data, 'soilFER_collect/soil_description_sampling/Site_identification/geopoint') || '';
  let gps_lat = null, gps_lon = null, gps_elevation = null, gps_accuracy = null;
  if (geopointRaw.trim()) {
    const geoParts = geopointRaw.trim().split(/\s+/).map(Number);
    gps_lat = geoParts.length >= 1 && !isNaN(geoParts[0]) ? geoParts[0] : null;
    gps_lon = geoParts.length >= 2 && !isNaN(geoParts[1]) ? geoParts[1] : null;
    gps_elevation = geoParts.length >= 3 && !isNaN(geoParts[2]) ? geoParts[2] : null;
    gps_accuracy = geoParts.length >= 4 && !isNaN(geoParts[3]) ? geoParts[3] : null;
  }

  // --- Duration ---
  let duration_min = null;
  if (start && submission_time) {
    const startDate = new Date(start);
    const submitDate = new Date(submission_time);
    if (!isNaN(startDate) && !isNaN(submitDate)) {
      duration_min = Math.floor((submitDate - startDate) / (1000 * 60));
    }
  }

  // --- Subsampling Depths ---
  const prefix = 'soilFER_collect/soil_description_sampling/sampling';
  const parseDepth = (val) => {
    const n = parseFloat(val);
    return isNaN(n) ? 0 : n;
  };

  const r0_d1 = parseDepth(data[`${prefix}/sample_R0/d1_r0`]);
  const r0_d2 = parseDepth(data[`${prefix}/sample_R0/d2_r0`]);
  const r0_subsoil = resolve(data, `${prefix}/sample_R0/subsoil_r0`);

  const p1_d1 = parseDepth(data[`${prefix}/sample_P1/d1_p1`]);
  const p1_d2 = parseDepth(data[`${prefix}/sample_P1/d2_p1`]);
  const p1_subsoil = resolve(data, `${prefix}/sample_P1/subsoil_p1`);

  const p2_d1 = parseDepth(data[`${prefix}/sample_P2/d1_p2`]);
  const p2_d2 = parseDepth(data[`${prefix}/sample_P2/d2_p2`]);
  const p2_subsoil = resolve(data, `${prefix}/sample_P2/subsoil_p2`);

  const p3_d1 = parseDepth(data[`${prefix}/sample_P3/d1_p3`]);
  const p3_d2 = parseDepth(data[`${prefix}/sample_P3/d2_p3`]);
  const p3_subsoil = resolve(data, `${prefix}/sample_P3/subsoil_p3`);

  const avg_d1 = parseDepth(data[`${prefix}/sample_P3/average_d1`]);
  const avg_d2 = parseDepth(data[`${prefix}/sample_P3/average_d2`]);

  // --- Barcodes ---
  const barcode_topsoil = resolve(data, 'soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1') || '';
  const barcode_subsoil = resolve(data, 'soilFER_collect/soil_description_sampling/barcode_scan/barcode_d2') || '';

  // --- Photos ---
  const has_photo_north = !!resolve(data, [
    'soilFER_collect/landscape_description/land_feature_photos/photo_north',
    'soilFER_collect/soil_description_sampling/erosion_status/land_feature_photos/photo_north',
  ]);
  const has_photo_east = !!resolve(data, [
    'soilFER_collect/landscape_description/land_feature_photos/photo_east',
    'soilFER_collect/soil_description_sampling/erosion_status/land_feature_photos/photo_east',
  ]);
  const has_photo_south = !!resolve(data, [
    'soilFER_collect/landscape_description/land_feature_photos/photo_south',
    'soilFER_collect/soil_description_sampling/erosion_status/land_feature_photos/photo_south',
  ]);
  const has_photo_west = !!resolve(data, [
    'soilFER_collect/landscape_description/land_feature_photos/photo_west',
    'soilFER_collect/soil_description_sampling/erosion_status/land_feature_photos/photo_west',
  ]);
  const has_photo_soil1 = !!resolve(data, [
    'soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil1',
    'soilFER_collect/land_feature_photos_001/photo_soil1',
  ]);
  const has_photo_soil2 = !!resolve(data, [
    'soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil2',
    'soilFER_collect/land_feature_photos_001/photo_soil2',
  ]);

  // --- Comments ---
  const comments = resolve(data, [
    'soilFER_collect/group_we8pb85/final_comments_site',
    'soilFER_collect/soil_description_sampling/final_comments_site',
  ]) || '';

  return {
    uuid, site_id, psu_id, iso3, province, surveyor,
    submission_time, start_time: start ? start.split('.')[0] : '',
    duration_min,
    gps_lat, gps_lon, gps_elevation, gps_accuracy,
    accessibility, sampling_succeeded,
    r0_d1, r0_d2, r0_subsoil,
    p1_d1, p1_d2, p1_subsoil,
    p2_d1, p2_d2, p2_subsoil,
    p3_d1, p3_d2, p3_subsoil,
    avg_d1, avg_d2,
    barcode_topsoil, barcode_subsoil,
    has_photo_north, has_photo_east, has_photo_south, has_photo_west,
    has_photo_soil1, has_photo_soil2,
    comments, form_version,
  };
}

// ============================================================
// VALIDATION RULES
// ============================================================

function validate(parsed, allSiteIds, allBarcodes) {
  // allSiteIds: optional Set of existing site_ids (for duplicate check)
  // allBarcodes: optional Set of existing barcodes (for duplicate check)
  const errors = [];
  const warnings = [];
  const corrections = [];

  const sampled = parsed.sampling_succeeded === 'yes';
  const accessible = parsed.accessibility === 'yes';

  // Helper to push structured issues
  const err = (rule, msg, field) => errors.push({ rule, message: msg, field: field || null });
  const warn = (rule, msg, field) => warnings.push({ rule, message: msg, field: field || null });
  const correct = (rule, msg, field, suggested) => corrections.push({ rule, message: msg, field, suggested_value: suggested });

  // ---- R1: IDs and Consistency ----

  // R1.1 site_id present
  if (!parsed.site_id) {
    err('R1.1', 'site_id is missing', 'site_id');
  } else {
    // R1.2 site_id format
    if (!CONFIG.site_id_regex.test(parsed.site_id)) {
      warn('R1.2', `site_id format unexpected: "${parsed.site_id}"`, 'site_id');
    }
    // R1.3 PSU derivable
    if (!parsed.psu_id) {
      err('R1.3', 'Cannot derive PSU from site_id', 'psu_id');
    }
    // R1.4 Country code
    if (parsed.iso3 !== 'GTM') {
      warn('R1.4', `Country code is "${parsed.iso3}", expected "GTM"`, 'iso3');
    }
  }

  // R1.5 Duplicate site_id (cross-record)
  if (allSiteIds && parsed.site_id && allSiteIds.has(parsed.site_id)) {
    err('R1.5', `Duplicate site_id: "${parsed.site_id}" already exists`, 'site_id');
  }

  // R1.6 Duplicate barcode (cross-record)
  if (allBarcodes) {
    if (parsed.barcode_topsoil && allBarcodes.has(parsed.barcode_topsoil)) {
      err('R1.6', `Duplicate topsoil barcode: "${parsed.barcode_topsoil}"`, 'barcode_topsoil');
    }
    if (parsed.barcode_subsoil && allBarcodes.has(parsed.barcode_subsoil)) {
      err('R1.6', `Duplicate subsoil barcode: "${parsed.barcode_subsoil}"`, 'barcode_subsoil');
    }
  }

  // ---- R2: Sampling Structure ----

  if (sampled) {
    const points = [
      { name: 'R0', d1: parsed.r0_d1, d2: parsed.r0_d2, subsoil: parsed.r0_subsoil },
      { name: 'P1', d1: parsed.p1_d1, d2: parsed.p1_d2, subsoil: parsed.p1_subsoil },
      { name: 'P2', d1: parsed.p2_d1, d2: parsed.p2_d2, subsoil: parsed.p2_subsoil },
      { name: 'P3', d1: parsed.p3_d1, d2: parsed.p3_d2, subsoil: parsed.p3_subsoil },
    ];

    // R2.1 All 4 points must have d1 > 0
    for (const pt of points) {
      if (pt.d1 <= 0) {
        err('R2.1', `${pt.name} topsoil depth is 0 or missing`, `${pt.name.toLowerCase()}_d1`);
      }
    }

    // R2.2 Topsoil min depth
    for (const pt of points) {
      if (pt.d1 > 0 && pt.d1 < CONFIG.min_topsoil_depth_cm) {
        warn('R2.2', `${pt.name} topsoil depth ${pt.d1} cm < minimum ${CONFIG.min_topsoil_depth_cm} cm`, `${pt.name.toLowerCase()}_d1`);
      }
    }

    // R2.3 Subsoil consistency
    for (const pt of points) {
      if (pt.subsoil === 'yes' && pt.d2 < CONFIG.min_subsoil_depth_cm) {
        err('R2.3', `${pt.name} subsoil marked "yes" but depth ${pt.d2} cm < minimum ${CONFIG.min_subsoil_depth_cm} cm`, `${pt.name.toLowerCase()}_d2`);
      }
    }

    // R2.4 Ghost sample (topsoil): barcode exists but no topsoil collected
    const anyTopsoilCollected = points.some(pt => pt.d1 > 0);
    if (!anyTopsoilCollected && parsed.barcode_topsoil) {
      err('R2.4', 'Topsoil barcode scanned but no topsoil depth > 0 at any point', 'barcode_topsoil');
    }

    // R2.5 Ghost sample (subsoil): barcode exists but no subsoil collected
    const anySubsoilCollected = points.some(pt => pt.subsoil === 'yes' && pt.d2 > 0);
    if (!anySubsoilCollected && parsed.barcode_subsoil) {
      err('R2.5', 'Subsoil barcode scanned but no subsoil collected at any point', 'barcode_subsoil');
    }

    // R2.6 Missing barcode (topsoil)
    if (anyTopsoilCollected && !parsed.barcode_topsoil) {
      err('R2.6', 'Topsoil collected but topsoil barcode is missing', 'barcode_topsoil');
    }

    // R2.7 Missing barcode (subsoil)
    if (anySubsoilCollected && !parsed.barcode_subsoil) {
      err('R2.7', 'Subsoil collected but subsoil barcode is missing', 'barcode_subsoil');
    }
  }

  // ---- R3: Barcode Format ----

  if (parsed.barcode_topsoil && !CONFIG.barcode_regex.test(parsed.barcode_topsoil)) {
    warn('R3.1', `Topsoil barcode format invalid: "${parsed.barcode_topsoil}"`, 'barcode_topsoil');
  }
  if (parsed.barcode_subsoil && !CONFIG.barcode_regex.test(parsed.barcode_subsoil)) {
    warn('R3.1', `Subsoil barcode format invalid: "${parsed.barcode_subsoil}"`, 'barcode_subsoil');
  }

  // ---- R4: Photos ----

  if (sampled) {
    const photoMap = {
      north: parsed.has_photo_north,
      east: parsed.has_photo_east,
      south: parsed.has_photo_south,
      west: parsed.has_photo_west,
    };

    // R4.1 Directional photos
    for (const dir of CONFIG.required_directional_photos) {
      if (!photoMap[dir]) {
        err('R4.1', `Missing required ${dir} photo`, `has_photo_${dir}`);
      }
    }

    // R4.2 Soil photo
    if (!parsed.has_photo_soil1) {
      warn('R4.2', 'Soil photo 1 is missing', 'has_photo_soil1');
    }
  }

  // ---- R5: Geolocation ----

  if (accessible) {
    // R5.1 Geopoint present
    if (parsed.gps_lat === null || parsed.gps_lon === null) {
      err('R5.1', 'Geopoint is missing or unparseable', 'gps_lat');
    } else {
      // R5.2 Well-formed (already parsed, but check range)
      // R5.3 Lat/Lon range
      if (parsed.gps_lat < -90 || parsed.gps_lat > 90) {
        err('R5.3', `Latitude ${parsed.gps_lat} out of range [-90, 90]`, 'gps_lat');
      }
      if (parsed.gps_lon < -180 || parsed.gps_lon > 180) {
        err('R5.3', `Longitude ${parsed.gps_lon} out of range [-180, 180]`, 'gps_lon');
      }
      // R5.4 Accuracy threshold
      if (parsed.gps_accuracy !== null && parsed.gps_accuracy > CONFIG.max_gps_accuracy_m) {
        warn('R5.4', `GPS accuracy ${parsed.gps_accuracy.toFixed(1)} m > threshold ${CONFIG.max_gps_accuracy_m} m`, 'gps_accuracy');
      }
    }
  }

  // ---- R6: Timing ----

  if (parsed.duration_min !== null) {
    if (parsed.duration_min < CONFIG.min_survey_duration_min) {
      warn('R6.1', `Survey duration ${parsed.duration_min} min < minimum ${CONFIG.min_survey_duration_min} min`, 'duration_min');
    }
    if (parsed.duration_min > CONFIG.max_survey_duration_min) {
      warn('R6.2', `Survey duration ${parsed.duration_min} min > maximum ${CONFIG.max_survey_duration_min} min (possibly left open)`, 'duration_min');
    }
  }

  // ---- R7: Accessibility / Sampling Coherence ----

  if (accessible && parsed.sampling_succeeded === 'no') {
    warn('R7.1', 'Site accessible but sampling did not succeed — needs explanation', 'sampling_succeeded');
  }
  if (!accessible && sampled) {
    err('R7.2', 'Site NOT accessible but sampling succeeded — contradiction', 'sampling_succeeded');
  }

  // ---- Determine auto status ----
  let qc_auto_status;
  if (errors.length === 0 && warnings.length === 0) {
    qc_auto_status = 'Approved';
  } else if (errors.length > 0) {
    qc_auto_status = 'Rejected';
  } else {
    qc_auto_status = 'NeedsReview';
  }

  return {
    errors,
    warnings,
    corrections,
    qc_auto_status,
    qc_error_count: errors.length,
    qc_warning_count: warnings.length,
  };
}

// ============================================================
// MAIN ENTRY POINT — processRecord()
// ============================================================

/**
 * Full pipeline: parse raw Kobo record → validate → return sheet-ready row.
 * @param {object} rawData - raw Kobo record (flat key-value)
 * @param {Set} [allSiteIds] - existing site_ids for duplicate check
 * @param {Set} [allBarcodes] - existing barcodes for duplicate check
 * @returns {object} { derived, validation }
 */
function processRecord(rawData, allSiteIds, allBarcodes) {
  const derived = parseRecord(rawData);
  const validation = validate(derived, allSiteIds, allBarcodes);

  return {
    derived,
    validation,
    // Sheet-ready flat row (columns 1-47 from schema)
    sheetRow: {
      uuid: derived.uuid,
      site_id: derived.site_id,
      psu_id: derived.psu_id,
      iso3: derived.iso3,
      province: derived.province,
      surveyor: derived.surveyor,
      submission_time: derived.submission_time,
      start_time: derived.start_time,
      duration_min: derived.duration_min,
      gps_lat: derived.gps_lat,
      gps_lon: derived.gps_lon,
      gps_elevation: derived.gps_elevation,
      gps_accuracy: derived.gps_accuracy,
      accessibility: derived.accessibility,
      sampling_succeeded: derived.sampling_succeeded,
      r0_d1: derived.r0_d1,
      r0_d2: derived.r0_d2,
      p1_d1: derived.p1_d1,
      p1_d2: derived.p1_d2,
      p2_d1: derived.p2_d1,
      p2_d2: derived.p2_d2,
      p3_d1: derived.p3_d1,
      p3_d2: derived.p3_d2,
      avg_d1: derived.avg_d1,
      avg_d2: derived.avg_d2,
      barcode_topsoil: derived.barcode_topsoil,
      barcode_subsoil: derived.barcode_subsoil,
      has_photo_north: derived.has_photo_north,
      has_photo_east: derived.has_photo_east,
      has_photo_south: derived.has_photo_south,
      has_photo_west: derived.has_photo_west,
      has_photo_soil1: derived.has_photo_soil1,
      has_photo_soil2: derived.has_photo_soil2,
      qc_status: validation.qc_auto_status,
      qc_error_count: validation.qc_error_count,
      qc_warning_count: validation.qc_warning_count,
      qc_errors: JSON.stringify(validation.errors),
      qc_warnings: JSON.stringify(validation.warnings),
      qc_auto_status: validation.qc_auto_status,
      // Reviewer fields — left empty, set by webapp
      reviewer: '',
      reviewed_at: '',
      reviewer_notes: '',
      correction_proposals: JSON.stringify(validation.corrections),
      corrections_applied: '',
      comments: derived.comments,
      form_version: derived.form_version,
      ingested_at: new Date().toISOString(),
    },
  };
}

// ============================================================
// EXPORTS (for unit testing — stripped when pasting into n8n)
// ============================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { resolve, parseRecord, validate, processRecord, CONFIG };
}
