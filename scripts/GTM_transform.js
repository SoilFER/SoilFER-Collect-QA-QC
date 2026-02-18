// PROCESS DATA (Parsing & Cleaning + Subsampling Data Extraction)

const inputItem = $input.all()[0];
if (!inputItem) return [];

const rawJson = inputItem.json;

// 1. Desempaquetado del Array (Soporte estándar, GeoJSON y API v2)
let items = [];
if (Array.isArray(rawJson)) {
  items = rawJson;
} else if (rawJson.features && Array.isArray(rawJson.features)) {
  items = rawJson.features;
} else if (rawJson.results && Array.isArray(rawJson.results)) {
  items = rawJson.results;
} else {
  items = [rawJson];
}

const processedItems = [];

for (const row of items) {

  // Soporte GeoJSON (properties)
  let data = row;
  let geometry = null;
  if (row.type === 'Feature' && row.properties) {
      data = row.properties;
      geometry = row.geometry;
  }

  // --- A. IDENTIFICADORES Y METADATA ---
  const uuid = data._uuid || data['formhub/uuid'] || null;
  const submission_time = data._submission_time || null;
  const today = data.today || null;
  const surveyor = data['soilFER_collect/section0_general_Info/surveyor_name'] || data.username || 'unknown';

  // IDs de Sitio
  const site_id = data['soilFER_collect/soil_description_sampling/Site_identification/site_id'] || '';
  const psu_id = site_id ? site_id.split(/[-_]/)[0] : '';

  // Geopoint
  let geopoint = data['soilFER_collect/soil_description_sampling/Site_identification/geopoint'];
  if (!geopoint && geometry && geometry.coordinates) {
      geopoint = `${geometry.coordinates[1]} ${geometry.coordinates[0]}`;
  }

  // --- B. DATOS DE MUESTREO (FÍSICO) ---
  const sampledVal = data['soilFER_collect/soil_description_sampling/sampling_status/sampling_succeeded'];
  const sampled = (sampledVal === 'yes' || sampledVal === true);

  const qr_top = data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d1'] || '';
  const qr_sub = data['soilFER_collect/soil_description_sampling/barcode_scan/barcode_d2'] || '';

  // Profundidades (Depth) - Solo de R0 como antes
  const depth_d1 = parseFloat(data['soilFER_collect/soil_description_sampling/sampling/sample_R0/d1_r0'] || 0);
  const depth_d2 = parseFloat(data['soilFER_collect/soil_description_sampling/sampling/sample_R0/d2_r0'] || 0);

  // Densidad Aparente (Bulk Density - Promedios)
  const average_d1 = parseFloat(data['soilFER_collect/soil_description_sampling/sampling/sample_P3/average_d1'] || 0);
  const average_d2 = parseFloat(data['soilFER_collect/soil_description_sampling/sampling/sample_P3/average_d2'] || 0);

  // --- B2. SUBSAMPLING POINTS - DEPTH-BASED VALIDATION (NEW) ---
  // Determine if samples were taken at each of the 4 points (R0, P1, P2, P3)
  // Based on depth thresholds: d1 >= 10cm (topsoil), d2 >= 40cm (subsoil)

  // Helper: Check if a subsample was taken based on depth thresholds
  const checkSubsample = (samplePath, d1Field, d2Field) => {
    const d1 = parseFloat(data[`${samplePath}/${d1Field}`] || 0);
    const d2 = parseFloat(data[`${samplePath}/${d2Field}`] || 0);

    return {
      d1_taken: d1 >= 10,  // Topsoil taken if depth >= 10cm
      d2_taken: d2 >= 40   // Subsoil taken if depth >= 40cm
    };
  };

  // Extract status for each subsampling point
  // Points: R0, P1, P2, P3
  const r0_status = checkSubsample('soilFER_collect/soil_description_sampling/sampling/sample_R0', 'd1_r0', 'd2_r0');
  const p1_status = checkSubsample('soilFER_collect/soil_description_sampling/sampling/sample_P1', 'd1_p1', 'd2_p1');
  const p2_status = checkSubsample('soilFER_collect/soil_description_sampling/sampling/sample_P2', 'd1_p2', 'd2_p2');
  const p3_status = checkSubsample('soilFER_collect/soil_description_sampling/sampling/sample_P3', 'd1_p3', 'd2_p3');

  // Calculate how many d1 subsamples were taken (topsoil, >= 10cm)
  const subsamples_d1_taken = [
    r0_status.d1_taken,
    p1_status.d1_taken,
    p2_status.d1_taken,
    p3_status.d1_taken
  ].filter(Boolean).length;

  // Calculate how many d2 subsamples were taken (subsoil, >= 40cm)
  const subsamples_d2_taken = [
    r0_status.d2_taken,
    p1_status.d2_taken,
    p2_status.d2_taken,
    p3_status.d2_taken
  ].filter(Boolean).length;

  // --- C. DESCRIPCIÓN DEL PAISAJE Y FOTOS ---
  const landform = data['soilFER_collect/landscape_description/landform_classification'] || '';

  // Fotos (Boolean: true si existe URL/nombre, false si no)
  const has_soil_photo = !!(data['soilFER_collect/soil_description_sampling/soil_description/land_feature_photos_001/photo_soil1']);
  const has_photo_north = !!(data['soilFER_collect/landscape_description/land_feature_photos/photo_north']);
  const has_photo_east = !!(data['soilFER_collect/landscape_description/land_feature_photos/photo_east']);
  const has_photo_south = !!(data['soilFER_collect/landscape_description/land_feature_photos/photo_south']);
  const has_photo_west = !!(data['soilFER_collect/landscape_description/land_feature_photos/photo_west']);

  // --- D. DESCRIPCIÓN DE COBERTURA (LANDCOVER ARRAY) ---
  const landcoverArr = data['soilFER_collect/landcover_description'];
  let landcover_type = '';

  if (Array.isArray(landcoverArr) && landcoverArr.length > 0) {
      const lcData = landcoverArr[0];
      landcover_type = lcData['soilFER_collect/landcover_description/dominant_landcover/land_cover_types'] || '';
  }

  // Normalize landcover array - shorten field names
  const landcover_description = (landcoverArr || []).map(component => {
    const prefix = 'soilFER_collect/landcover_description/dominant_landcover/';

    return {
      // Basic fields
      landcover: component[`${prefix}landcover`] || '',
      percentage: parseFloat(component[`${prefix}Maximum`] || 0),
      total: parseFloat(component[`${prefix}Total`] || 0),
      classification: component[`${prefix}land_cover_types`] || '',
      recommendation: component[`${prefix}Recommendation`] || '',

      // Vegetated fields
      artificiality: component[`${prefix}group_mz57q81/vegetation_artificiality_001`] || '',
      veg_type: component[`${prefix}group_mz57q81/Cultivated_vegatation/main_vegetation_type`] || '',
      category: component[`${prefix}group_mz57q81/Cultivated_vegatation/category_001`] || '',
      basic_grains: component[`${prefix}group_mz57q81/Cultivated_vegatation/basic_grains`] || '',
      natural_pastures: component[`${prefix}group_mz57q81/Cultivated_vegatation/natural_pastures`] || '',
      season: component[`${prefix}group_mz57q81/Cultivated_vegatation/season`] || '',
      season_type: component[`${prefix}group_mz57q81/Cultivated_vegatation/on_season_type`] || '',
      frequency: component[`${prefix}group_mz57q81/Cultivated_vegatation/frequency`] || '',
      water_supply: component[`${prefix}group_mz57q81/Cultivated_vegatation/water_supply`] || '',

      // Non-vegetated fields
      non_veg_area: component[`${prefix}artificial_surfaces_group/Non_vegetated_area`] || '',
      off_season_type: component[`${prefix}artificial_surfaces_group/off_season_type`] || ''
    };
  });

  // --- E. OTROS DATOS ---
  const total_percentage = parseFloat(data['soilFER_collect/Total_Percentage'] || 0);
  const comments = data['soilFER_collect/group_we8pb85/final_comments_site'] || '';

  // --- F. ANÁLISIS DE TIEMPO (Calculado) ---
  const startRaw = data['start'];
  let durationMinutes = 0;
  let startTimeClean = "";

  if (startRaw && submission_time) {
      const startDate = new Date(startRaw);
      const submitDate = new Date(submission_time);
      durationMinutes = Math.floor((submitDate - startDate) / (1000 * 60));
      startTimeClean = startRaw.split('.')[0];
  }

  // --- SALIDA FINAL (Sin Validación) ---
  processedItems.push({
    json: {
      // Metadatos
      uuid,
      submission_time,
      start_time: startTimeClean,
      duration_min: durationMinutes,
      surveyor,
      today,

      // Identificación
      site_id,
      psu_id,
      geopoint,

      // Muestreo
      sampled,
      qr_top,
      qr_sub,

      // *** NEW: Subsampling data ***
      subsamples_d1_taken,     // Count: 0-4 (topsoil samples)
      subsamples_d2_taken,     // Count: 0-4 (subsoil samples)

      // Raw subsample status (for detailed analysis if needed)
      r0_status,
      p1_status,
      p2_status,
      p3_status,

      // Paisaje y Cobertura
      landform,
      landcover_type,
      total_percentage,
      landcover_description,  // Full array for Land Cover HTML node

      // Fotos (Checklist)
      has_soil_photo,
      has_photo_north,
      has_photo_east,
      has_photo_south,
      has_photo_west,

      // Extra
      comments
    }
  });
}

return processedItems;
