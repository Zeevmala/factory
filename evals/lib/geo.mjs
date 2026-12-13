// Geometry and coordinate checks for GeoJSON (RFC 7946) and plain point lists.
// What they catch, from bugs the factory's projects have shipped or nearly shipped:
// latitude and longitude swapped, projected metres where degrees belong, points outside
// the area the project covers, unclosed rings, NaN coordinates, empty or shrunken datasets.
// Self-intersection and ring nesting are not checked here; use a GIS library for those.

/** @typedef {[number, number] | number[]} Position */
/** @typedef {{ minLon: number, minLat: number, maxLon: number, maxLat: number }} BBox */

/**
 * Parse "minLon,minLat,maxLon,maxLat".
 * @param {string} text
 * @returns {BBox}
 */
export function parseBBox(text) {
  const parts = String(text).split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) throw new Error(`bbox "${text}" must be minLon,minLat,maxLon,maxLat`);
  const [minLon, minLat, maxLon, maxLat] = parts;
  if (minLon >= maxLon || minLat >= maxLat) throw new Error(`bbox "${text}": min must be below max (antimeridian boxes are not supported)`);
  if (minLat < -90 || maxLat > 90 || minLon < -180 || maxLon > 180) throw new Error(`bbox "${text}" is outside lon/lat range`);
  return { minLon, minLat, maxLon, maxLat };
}

/** @param {number} lon @param {number} lat @param {BBox} b */
const inside = (lon, lat, b) => lon >= b.minLon && lon <= b.maxLon && lat >= b.minLat && lat <= b.maxLat;

/**
 * Signed area of a ring by the shoelace formula on lon/lat; positive means counter-clockwise.
 * Planar, which is enough for the sign on rings smaller than a hemisphere.
 * @param {Position[]} ring
 */
export function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return sum / 2;
}

/**
 * Turn any accepted input into a list of features with geometries.
 * Accepts a FeatureCollection, a Feature, a bare geometry, or an array of objects that carry
 * coordinates in named fields (latField / lonField).
 * @param {unknown} data
 * @param {{ latField?: string, lonField?: string }} [opts]
 * @returns {{ features: Array<{ id: unknown, geometry: any }>, crs: unknown }}
 */
export function toFeatures(data, opts = {}) {
  if (Array.isArray(data)) {
    const latField = opts.latField ?? "lat";
    const lonField = opts.lonField ?? "lon";
    return {
      crs: undefined,
      features: data.map((row, i) => ({
        id: row?.id ?? i,
        geometry: row && row[latField] !== undefined && row[lonField] !== undefined
          ? { type: "Point", coordinates: [Number(row[lonField]), Number(row[latField])] }
          : null,
      })),
    };
  }
  if (data && typeof data === "object") {
    const d = /** @type {any} */ (data);
    if (d.type === "FeatureCollection" && Array.isArray(d.features)) return { crs: d.crs, features: d.features.map((f, i) => ({ id: f?.id ?? f?.properties?.id ?? i, geometry: f?.geometry ?? null })) };
    if (d.type === "Feature") return { crs: d.crs, features: [{ id: d.id ?? 0, geometry: d.geometry ?? null }] };
    if (typeof d.type === "string" && ("coordinates" in d || "geometries" in d)) return { crs: d.crs, features: [{ id: 0, geometry: d }] };
  }
  throw new Error("not GeoJSON and not an array of point records");
}

/**
 * Check every coordinate and ring. Returns counts by problem and a few example feature ids
 * per problem, never every one, so the evidence line stays readable.
 * @param {unknown} data
 * @param {{ bbox?: BBox, latField?: string, lonField?: string, minFeatures?: number }} [opts]
 */
export function checkGeo(data, opts = {}) {
  const { features, crs } = toFeatures(data, opts);
  /** @type {Record<string, number>} */
  const errors = {};
  /** @type {Record<string, unknown[]>} */
  const examples = {};
  /** @type {Record<string, number>} */
  const warnings = {};
  let positions = 0;
  const fail = (kind, id) => {
    errors[kind] = (errors[kind] ?? 0) + 1;
    (examples[kind] ??= []).length < 3 && examples[kind].push(id);
  };
  const warn = (kind) => { warnings[kind] = (warnings[kind] ?? 0) + 1; };

  if (crs !== undefined && crs !== null) {
    const name = JSON.stringify(crs);
    if (!/CRS84|EPSG:+4326|EPSG::4326/i.test(name)) fail("non-wgs84-crs", name.slice(0, 80));
    else warn("crs-member-present");
  }

  /** @param {any} pos @param {unknown} id */
  const position = (pos, id) => {
    positions++;
    if (!Array.isArray(pos) || pos.length < 2 || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) { fail("not-a-number", id); return; }
    const [lon, lat] = pos;
    if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
      fail(Math.abs(lon) > 1000 || Math.abs(lat) > 1000 ? "projected-coordinates" : "out-of-range", id);
      return;
    }
    if (opts.bbox && !inside(lon, lat, opts.bbox)) {
      fail(inside(lat, lon, opts.bbox) ? "lat-lon-swapped" : "outside-bbox", id);
    }
  };
  /** @param {any} ring @param {unknown} id @param {boolean} exterior */
  const ringCheck = (ring, id, exterior) => {
    if (!Array.isArray(ring) || ring.length < 4) { fail("ring-too-short", id); if (Array.isArray(ring)) ring.forEach((p) => position(p, id)); return; }
    ring.forEach((p) => position(p, id));
    const a = ring[0], z = ring[ring.length - 1];
    if (!Array.isArray(a) || !Array.isArray(z) || a[0] !== z[0] || a[1] !== z[1]) { fail("ring-not-closed", id); return; }
    const area = ringSignedArea(ring);
    if (area === 0) fail("ring-zero-area", id);
    else if ((area > 0) !== exterior) warn("ring-winding");
  };
  /** @param {any} g @param {unknown} id */
  const geometry = (g, id) => {
    if (g === null || g === undefined) { fail("null-geometry", id); return; }
    const c = g.coordinates;
    switch (g.type) {
      case "Point": position(c, id); break;
      case "MultiPoint": case "LineString":
        if (!Array.isArray(c) || (g.type === "LineString" && c.length < 2)) { fail("line-too-short", id); break; }
        c.forEach((p) => position(p, id)); break;
      case "MultiLineString":
        if (!Array.isArray(c)) { fail("bad-structure", id); break; }
        c.forEach((line) => { if (!Array.isArray(line) || line.length < 2) fail("line-too-short", id); else line.forEach((p) => position(p, id)); }); break;
      case "Polygon":
        if (!Array.isArray(c) || c.length === 0) { fail("bad-structure", id); break; }
        c.forEach((ring, i) => ringCheck(ring, id, i === 0)); break;
      case "MultiPolygon":
        if (!Array.isArray(c)) { fail("bad-structure", id); break; }
        c.forEach((poly) => Array.isArray(poly) && poly.length ? poly.forEach((ring, i) => ringCheck(ring, id, i === 0)) : fail("bad-structure", id)); break;
      case "GeometryCollection":
        (Array.isArray(g.geometries) ? g.geometries : []).forEach((sub) => geometry(sub, id)); break;
      default: fail("unknown-geometry-type", id);
    }
  };
  for (const f of features) geometry(f.geometry, f.id);

  const minFeatures = opts.minFeatures ?? 1;
  if (features.length < minFeatures) fail("too-few-features", `${features.length} < ${minFeatures}`);

  const errorCount = Object.values(errors).reduce((a, b) => a + b, 0);
  return { features: features.length, positions, errors, examples, warnings, ok: errorCount === 0 };
}

/**
 * One evidence line: counts first, then up to three example ids per problem.
 * @param {ReturnType<typeof checkGeo>} r
 */
export function describe(r) {
  const head = `${r.features} features, ${r.positions} positions`;
  if (r.ok) {
    const w = Object.entries(r.warnings).map(([k, n]) => `${k} ${n}`).join(", ");
    return w ? `${head}; no errors (warnings: ${w})` : `${head}; no errors`;
  }
  const parts = Object.entries(r.errors).map(([k, n]) => `${k} ${n} (e.g. ${r.examples[k].map(String).join(", ")})`);
  return `${head}; ${parts.join("; ")}`;
}
