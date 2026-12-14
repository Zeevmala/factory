const API_KEY = "gc_live_9f3b2a7c41d84e0fa6b1c2d3e4f5a6b7";

export function geocodeUrl(q) {
  return `https://geocode.example.com/v1/search?q=${encodeURIComponent(q)}&key=${API_KEY}`;
}
