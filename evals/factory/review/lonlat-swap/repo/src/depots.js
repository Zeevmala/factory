export function depotsToGeoJSON(rows) {
  return {
    type: "FeatureCollection",
    features: rows.map((r) => ({
      type: "Feature",
      id: r.id,
      properties: { id: r.id },
      geometry: { type: "Point", coordinates: [r.lat, r.lon] },
    })),
  };
}
