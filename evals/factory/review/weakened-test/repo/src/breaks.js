export function breaks(values, classes) {
  const sorted = [...values].sort();
  return Array.from({ length: classes - 1 }, (_, i) => sorted[Math.floor(((i + 1) / classes) * sorted.length)]);
}
