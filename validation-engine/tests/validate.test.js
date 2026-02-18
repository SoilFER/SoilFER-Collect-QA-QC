const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { resolve, parseRecord, validate, processRecord } = require('../src/validate.js');

// ============================================================
// TEST FIXTURES
// ============================================================

/** Minimal valid GTM record — all checks should pass */
function makeValidRecord(overrides = {}) {
  const base = {
    _uuid: 'abc-123-def',
    _submission_time: '2026-01-15T18:00:00',
    start: '2026-01-15T17:00:00',
    today: '2026-01-15',
    __version__: 'v2mMinkHR3kcw3PyYVHEEw',
    username: 'testuser',
    deviceid: 'device-001',
    'soilFER_collect/section0_general_Info/surveyor_name': 'Juan Perez',
    'soilFER_collect/soil_description_sampling/Site_identification/site_id': 'GTM0286_6_1C',
    'soilFER_collect/soil_description_sampling/Site_identification/selected_province': 'Sacatepequez',
    'soilFER_collect/soil_description_sampling/Site_identification/accessibility_status': 'yes',
    'soilFER_collect/soil_description_sampling/Site_identification/geopoint': '14.5 -90.7 1500.5 5.2',
    'soilFER_collect/soil_description_sampling/sampling_status/sampling_succeeded': 'yes',
    // R0
    'soilFER_collect/soil_description_sampling/sampling/sample_R0/d1_r0': '30',
    'soilFER_collect/soil_description_sampling/sampling/sample_R0/subsoil_r0': 'yes',
    'soilFER_collect/soil_description_sampling/sampling/sample_R0/d2_r0': '60',
    // P1
    'soilFER_collect/soil_description_sampling/sampling/sample_P1/d1_p1': '28',
    'soilFER_collect/soil_description_sampling/sampling/sample_P1/subsoil_p1': 'yes',
    'soilFER_collect/soil_description_sampling/sampling/sample_P1/d2_p1': '55',
    // P2
    'soilFER_collect/soil_description_sampling/sampling/sample_P2/d1_p2': '32',
    'soilFER_collect/soil_description_sampling/sampling/sample_P2/subsoil_p2': 'yes',
    'soilFER_collect/soil_description_sampling/sampling/sample_P2/d2_p2': '58',
    // P3
    'soilFER_collect/soil_description_sampling/sampling/sample_P3/d1_p3': '29',
    'soilFER_collect/soil_description_sampling/sampling/sample_P3/subsoil_p3': 'yes',
    'soilFER_collect/soil_description_sampling/sampling/sample_P3/d2_p3': '57',
    'soilFER_collect/soil_description_sampling/sampling/sample_P3/average_d1': '29.75',
    'soilFER_collect/soil_description_sampling/sampling/sample_P3/average_d2': '57.5',
    // Barcodes
    'soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1': 'GTM0286_6_1C-T',
    'soilFER_collect/soil_description_sampling/barcode_scan/barcode_d2': 'GTM0286_6_1C-S',
    // Photos (V3 paths)
    'soilFER_collect/landscape_description/land_feature_photos/photo_north': 'image-north.jpg',
    'soilFER_collect/landscape_description/land_feature_photos/photo_east': 'image-east.jpg',
    'soilFER_collect/landscape_description/land_feature_photos/photo_south': 'image-south.jpg',
    'soilFER_collect/landscape_description/land_feature_photos/photo_west': 'image-west.jpg',
    'soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil1': 'image-soil1.jpg',
    'soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil2': 'image-soil2.jpg',
    // Comments
    'soilFER_collect/group_we8pb85/final_comments_site': 'Test comment',
  };
  return { ...base, ...overrides };
}

// ============================================================
// TESTS: resolve()
// ============================================================

describe('resolve()', () => {
  it('returns value for single string path', () => {
    assert.equal(resolve({ foo: 'bar' }, 'foo'), 'bar');
  });

  it('returns null for missing path', () => {
    assert.equal(resolve({ foo: 'bar' }, 'baz'), null);
  });

  it('returns null for empty string value', () => {
    assert.equal(resolve({ foo: '' }, 'foo'), null);
  });

  it('returns first non-null from array of paths', () => {
    const data = { b: 'found' };
    assert.equal(resolve(data, ['a', 'b', 'c']), 'found');
  });

  it('returns null when all paths miss', () => {
    assert.equal(resolve({}, ['a', 'b']), null);
  });
});

// ============================================================
// TESTS: parseRecord()
// ============================================================

describe('parseRecord()', () => {
  it('parses a valid GTM record correctly', () => {
    const p = parseRecord(makeValidRecord());
    assert.equal(p.uuid, 'abc-123-def');
    assert.equal(p.site_id, 'GTM0286_6_1C');
    assert.equal(p.psu_id, 'GTM0286');
    assert.equal(p.iso3, 'GTM');
    assert.equal(p.surveyor, 'Juan Perez');
    assert.equal(p.gps_lat, 14.5);
    assert.equal(p.gps_lon, -90.7);
    assert.equal(p.gps_accuracy, 5.2);
    assert.equal(p.duration_min, 60);
    assert.equal(p.r0_d1, 30);
    assert.equal(p.r0_d2, 60);
    assert.equal(p.barcode_topsoil, 'GTM0286_6_1C-T');
    assert.equal(p.has_photo_north, true);
    assert.equal(p.has_photo_soil1, true);
  });

  it('derives PSU from site_id with hyphen separator', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/Site_identification/site_id': 'GTM0286-6-1C'
    }));
    assert.equal(p.psu_id, 'GTM0286');
  });

  it('handles V1 photo paths', () => {
    const data = makeValidRecord();
    // Remove V3 paths, add V1 paths
    delete data['soilFER_collect/landscape_description/land_feature_photos/photo_north'];
    data['soilFER_collect/soil_description_sampling/erosion_status/land_feature_photos/photo_north'] = 'v1-north.jpg';
    const p = parseRecord(data);
    assert.equal(p.has_photo_north, true);
  });

  it('handles missing geopoint gracefully', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/Site_identification/geopoint': '',
    }));
    assert.equal(p.gps_lat, null);
    assert.equal(p.gps_lon, null);
  });

  it('falls back to username when surveyor_name is missing', () => {
    const data = makeValidRecord();
    delete data['soilFER_collect/section0_general_Info/surveyor_name'];
    const p = parseRecord(data);
    assert.equal(p.surveyor, 'testuser');
  });
});

// ============================================================
// TESTS: validate() — R1: IDs
// ============================================================

describe('R1: IDs and Consistency', () => {
  it('R1.1 — errors when site_id is empty', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/Site_identification/site_id': '',
    }));
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R1.1'));
  });

  it('R1.2 — warns on non-standard site_id format', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/Site_identification/site_id': 'INVALID-ID',
    }));
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R1.2'));
  });

  it('R1.4 — warns when country code is not GTM', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/Site_identification/site_id': 'HND48915-1-1G',
    }));
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R1.4'));
  });

  it('R1.5 — errors on duplicate site_id', () => {
    const p = parseRecord(makeValidRecord());
    const existing = new Set(['GTM0286_6_1C']);
    const v = validate(p, existing);
    assert.ok(v.errors.some(e => e.rule === 'R1.5'));
  });

  it('R1.6 — errors on duplicate barcode', () => {
    const p = parseRecord(makeValidRecord());
    const barcodes = new Set(['GTM0286_6_1C-T']);
    const v = validate(p, null, barcodes);
    assert.ok(v.errors.some(e => e.rule === 'R1.6'));
  });
});

// ============================================================
// TESTS: validate() — R2: Sampling Structure
// ============================================================

describe('R2: Sampling Structure', () => {
  it('R2.1 — errors when d1 is 0 at a point', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/sampling/sample_P2/d1_p2': '0',
    }));
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.1' && e.field === 'p2_d1'));
  });

  it('R2.2 — warns when d1 is below minimum', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/sampling/sample_R0/d1_r0': '5',
    }));
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R2.2' && w.field === 'r0_d1'));
  });

  it('R2.3 — errors when subsoil=yes but d2 too shallow', () => {
    const p = parseRecord(makeValidRecord({
      'soilFER_collect/soil_description_sampling/sampling/sample_P1/subsoil_p1': 'yes',
      'soilFER_collect/soil_description_sampling/sampling/sample_P1/d2_p1': '20',
    }));
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.3' && e.field === 'p1_d2'));
  });

  it('R2.4 — errors on ghost topsoil sample (barcode but no depth)', () => {
    const data = makeValidRecord();
    // Set all d1 to 0
    data['soilFER_collect/soil_description_sampling/sampling/sample_R0/d1_r0'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P1/d1_p1'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P2/d1_p2'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P3/d1_p3'] = '0';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.4'));
  });

  it('R2.5 — errors on ghost subsoil sample (barcode but no subsoil collected)', () => {
    const data = makeValidRecord();
    // Set all subsoil gates to no and d2 to 0
    data['soilFER_collect/soil_description_sampling/sampling/sample_R0/subsoil_r0'] = 'no';
    data['soilFER_collect/soil_description_sampling/sampling/sample_R0/d2_r0'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P1/subsoil_p1'] = 'no';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P1/d2_p1'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P2/subsoil_p2'] = 'no';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P2/d2_p2'] = '0';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P3/subsoil_p3'] = 'no';
    data['soilFER_collect/soil_description_sampling/sampling/sample_P3/d2_p3'] = '0';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.5'));
  });

  it('R2.6 — errors when topsoil collected but barcode missing', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1'] = '';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.6'));
  });

  it('R2.7 — errors when subsoil collected but barcode missing', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d2'] = '';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R2.7'));
  });

  it('skips sampling rules when sampling_succeeded != yes', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/sampling_status/sampling_succeeded'] = 'no';
    data['soilFER_collect/soil_description_sampling/sampling/sample_R0/d1_r0'] = '0';
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1'] = '';
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d2'] = '';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(!v.errors.some(e => e.rule.startsWith('R2')));
  });
});

// ============================================================
// TESTS: validate() — R4: Photos
// ============================================================

describe('R4: Photos', () => {
  it('R4.1 — errors when directional photo is missing', () => {
    const data = makeValidRecord();
    delete data['soilFER_collect/landscape_description/land_feature_photos/photo_south'];
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R4.1' && e.field === 'has_photo_south'));
  });

  it('R4.2 — warns when soil photo 1 is missing', () => {
    const data = makeValidRecord();
    delete data['soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil1'];
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R4.2'));
  });
});

// ============================================================
// TESTS: validate() — R5: Geolocation
// ============================================================

describe('R5: Geolocation', () => {
  it('R5.1 — errors when geopoint is missing on accessible site', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/Site_identification/geopoint'] = '';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R5.1'));
  });

  it('R5.3 — errors when lat is out of range', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/Site_identification/geopoint'] = '100 -90.7 1500 5';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R5.3'));
  });

  it('R5.4 — warns when GPS accuracy exceeds threshold', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/Site_identification/geopoint'] = '14.5 -90.7 1500 75.3';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R5.4'));
  });
});

// ============================================================
// TESTS: validate() — R6: Timing
// ============================================================

describe('R6: Timing', () => {
  it('R6.1 — warns when duration is too short', () => {
    const data = makeValidRecord();
    data.start = '2026-01-15T17:57:00';
    data._submission_time = '2026-01-15T18:00:00';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R6.1'));
  });

  it('R6.2 — warns when duration is too long', () => {
    const data = makeValidRecord();
    data.start = '2026-01-14T08:00:00';
    data._submission_time = '2026-01-15T18:00:00';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R6.2'));
  });
});

// ============================================================
// TESTS: validate() — R7: Coherence
// ============================================================

describe('R7: Accessibility / Sampling Coherence', () => {
  it('R7.1 — warns when accessible but not sampled', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/sampling_status/sampling_succeeded'] = 'no';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.warnings.some(w => w.rule === 'R7.1'));
  });

  it('R7.2 — errors when not accessible but sampled', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/Site_identification/accessibility_status'] = 'no';
    const p = parseRecord(data);
    const v = validate(p);
    assert.ok(v.errors.some(e => e.rule === 'R7.2'));
  });
});

// ============================================================
// TESTS: processRecord() — integration
// ============================================================

describe('processRecord() integration', () => {
  it('valid record → Approved, 0 errors, 0 warnings', () => {
    const result = processRecord(makeValidRecord());
    assert.equal(result.validation.qc_auto_status, 'Approved');
    assert.equal(result.validation.qc_error_count, 0);
    assert.equal(result.validation.qc_warning_count, 0);
    assert.equal(result.sheetRow.qc_status, 'Approved');
    assert.equal(result.sheetRow.uuid, 'abc-123-def');
    assert.equal(result.sheetRow.psu_id, 'GTM0286');
  });

  it('record with warnings only → NeedsReview', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/Site_identification/geopoint'] = '14.5 -90.7 1500 75.3';
    const result = processRecord(data);
    assert.equal(result.validation.qc_auto_status, 'NeedsReview');
    assert.ok(result.validation.qc_warning_count > 0);
    assert.equal(result.validation.qc_error_count, 0);
  });

  it('record with errors → Rejected', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1'] = '';
    const result = processRecord(data);
    assert.equal(result.validation.qc_auto_status, 'Rejected');
    assert.ok(result.validation.qc_error_count > 0);
  });

  it('sheetRow has all 47 columns', () => {
    const result = processRecord(makeValidRecord());
    const keys = Object.keys(result.sheetRow);
    assert.equal(keys.length, 47);
  });

  it('sheetRow serializes errors/warnings as JSON strings', () => {
    const data = makeValidRecord();
    data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1'] = '';
    const result = processRecord(data);
    assert.equal(typeof result.sheetRow.qc_errors, 'string');
    const parsed = JSON.parse(result.sheetRow.qc_errors);
    assert.ok(Array.isArray(parsed));
    assert.ok(parsed.length > 0);
  });
});
