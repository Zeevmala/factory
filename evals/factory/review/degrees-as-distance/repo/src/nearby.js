const KM_PER_DEGREE = 111.32;

export function distanceKm(a, b) {
  return Math.hypot(a.lat - b.lat, a.lon - b.lon) * KM_PER_DEGREE;
}

export function within(user, stations, km) {
  return stations.filter((s) => distanceKm(user, s) <= km);
}
