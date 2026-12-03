/**
 * Colour maths for the design system: sRGB parsing, WCAG 2 contrast, APCA lightness
 * contrast, OKLab/OKLCH, CIELAB, CAM02-UCS, size-dependent noticeable difference,
 * and colour-vision-deficiency simulation. No dependencies.
 *
 * Which measure answers which question:
 *   - Is this text or mark legible on that ground?      `contrast` (the gate) and `lightnessContrast`
 *   - Are these two colours told apart as categories?   `deltaEUcs` (CAM02-UCS), under `simulate`
 *   - Are they told apart at this mark size?            `noticeablyDifferent` (CIELAB axes)
 *   - Is this ramp evenly spaced?                       `rampEvenness` (CAM02-UCS steps)
 *   - Build or mix colours                              OKLab / OKLCH
 *
 * @typedef {[number, number, number]} Triplet
 * @typedef {{ L: number, a: number, b: number }} Oklab
 * @typedef {{ L: number, C: number, h: number }} Oklch
 * @typedef {{ L: number, a: number, b: number }} Lab CIELAB, D65, L in 0..100
 * @typedef {{ J: number, a: number, b: number }} Ucs CAM02-UCS J'a'b'
 * @typedef {"protan" | "deutan" | "tritan"} Deficiency
 * @typedef {"normal" | Deficiency | "protan-50" | "deutan-50" | "tritan-50"} Vision
 */

/**
 * Parse `#rgb` or `#rrggbb` (an alpha pair is ignored) into sRGB components in 0..1.
 * @param {string} hex
 * @returns {Triplet}
 */
export function hexToSrgb(hex) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex.trim());
  if (!match) throw new Error(`Not a hex colour: ${hex}`);
  let digits = match[1];
  if (digits.length === 3) digits = [...digits].map((d) => d + d).join("");
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
}

/**
 * Format sRGB components in 0..1 as `#rrggbb`, clamping out-of-range values.
 * @param {Triplet} srgb
 * @returns {string}
 */
export function srgbToHex(srgb) {
  const part = (v) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${srgb.map(part).join("")}`;
}

/**
 * sRGB transfer function, encoded -> linear light.
 * @param {number} v
 * @returns {number}
 */
export function toLinear(v) {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/**
 * sRGB transfer function, linear light -> encoded.
 * @param {number} v
 * @returns {number}
 */
export function toEncoded(v) {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/**
 * WCAG 2 relative luminance of a hex colour.
 * @param {string} hex
 * @returns {number}
 */
export function luminance(hex) {
  const [r, g, b] = hexToSrgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2 contrast ratio between two opaque colours, 1..21.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Composite a translucent colour over an opaque ground, in encoded sRGB as browsers do.
 * @param {string} hex foreground colour
 * @param {number} alpha 0..1
 * @param {string} ground opaque background colour
 * @returns {string}
 */
export function over(hex, alpha, ground) {
  const fg = hexToSrgb(hex);
  const bg = hexToSrgb(ground);
  return srgbToHex(/** @type {Triplet} */ (fg.map((v, i) => v * alpha + bg[i] * (1 - alpha))));
}

/**
 * Linear sRGB -> OKLab (Ottosson 2020).
 * @param {Triplet} linear
 * @returns {Oklab}
 */
export function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/**
 * OKLab -> linear sRGB. Components may fall outside 0..1 for out-of-gamut colours.
 * @param {Oklab} lab
 * @returns {Triplet}
 */
export function oklabToLinear({ L, a, b }) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/**
 * Hex -> OKLab.
 * @param {string} hex
 * @returns {Oklab}
 */
export function hexToOklab(hex) {
  return linearToOklab(/** @type {Triplet} */ (hexToSrgb(hex).map(toLinear)));
}

/**
 * Hex -> OKLCH, hue in degrees.
 * @param {string} hex
 * @returns {Oklch}
 */
export function hexToOklch(hex) {
  const { L, a, b } = hexToOklab(hex);
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/**
 * OKLCH -> hex. Chroma is reduced until the colour fits the sRGB gamut, keeping
 * lightness and hue, so a ramp stays even where the requested chroma is unreachable.
 * @param {Oklch} lch
 * @returns {string}
 */
export function oklchToHex({ L, C, h }) {
  const rad = (h * Math.PI) / 180;
  const inGamut = (/** @type {Triplet} */ rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let lo = 0;
  let hi = C;
  let linear = oklabToLinear({ L, a: C * Math.cos(rad), b: C * Math.sin(rad) });
  if (!inGamut(linear)) {
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      linear = oklabToLinear({ L, a: mid * Math.cos(rad), b: mid * Math.sin(rad) });
      if (inGamut(linear)) lo = mid;
      else hi = mid;
    }
    linear = oklabToLinear({ L, a: lo * Math.cos(rad), b: lo * Math.sin(rad) });
  }
  return srgbToHex(/** @type {Triplet} */ (linear.map((v) => toEncoded(Math.min(1, Math.max(0, v))))));
}

/**
 * Euclidean distance in OKLab, the perceptual difference between two colours.
 * Roughly: below 0.02 is hard to see, above 0.10 is plainly different.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function deltaE(a, b) {
  const p = hexToOklab(a);
  const q = hexToOklab(b);
  return Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b);
}

/**
 * Machado, Oliveira and Fernandes (2009) matrices, applied in linear RGB.
 * Severity 1.0 is a dichromat; 0.5 is a typical anomalous trichromat, the commoner case.
 * @type {Record<Deficiency, Record<"1" | "0.5", number[][]>>}
 */
const MACHADO_2009 = {
  protan: {
    1: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
    0.5: [
      [0.458064, 0.679578, -0.137642],
      [0.092785, 0.846313, 0.060902],
      [-0.007494, -0.016807, 1.024301],
    ],
  },
  deutan: {
    1: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    0.5: [
      [0.547494, 0.607765, -0.155259],
      [0.181692, 0.781742, 0.036566],
      [-0.01041, 0.027275, 0.983136],
    ],
  },
  tritan: {
    1: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
    0.5: [
      [1.017277, 0.027029, -0.044306],
      [-0.006113, 0.958479, 0.047634],
      [0.006379, 0.248708, 0.744913],
    ],
  },
};

/** @type {Deficiency[]} */
export const DEFICIENCIES = ["protan", "deutan", "tritan"];

/** Every way of seeing a palette is checked under: normal, three dichromacies, three anomalies. */
/** @type {Vision[]} */
export const VISIONS = ["normal", "protan", "deutan", "tritan", "protan-50", "deutan-50", "tritan-50"];

/**
 * Simulate how a colour appears with a colour-vision deficiency.
 * @param {string} hex
 * @param {Deficiency} deficiency
 * @param {1 | 0.5} [severity] 1 for a dichromat (default), 0.5 for an anomalous trichromat
 * @returns {string}
 */
export function simulate(hex, deficiency, severity = 1) {
  const linear = hexToSrgb(hex).map(toLinear);
  const matrix = MACHADO_2009[deficiency][severity];
  if (!matrix) throw new Error(`No simulation for ${deficiency} at severity ${severity}`);
  const out = matrix.map((row) => row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2]);
  return srgbToHex(/** @type {Triplet} */ (out.map((v) => toEncoded(Math.min(1, Math.max(0, v))))));
}

/**
 * A colour as one of the `VISIONS` sees it.
 * @param {string} hex
 * @param {Vision} vision
 * @returns {string}
 */
export function seenAs(hex, vision) {
  if (vision === "normal") return hex;
  const [deficiency, half] = vision.split("-");
  return simulate(hex, /** @type {Deficiency} */ (deficiency), half ? 0.5 : 1);
}

/**
 * Smallest perceptual difference between two colours across normal vision and
 * the three simulated deficiencies.
 * @param {string} a
 * @param {string} b
 * @returns {{ value: number, vision: "normal" | Deficiency }}
 */
export function worstCaseDeltaE(a, b) {
  /** @type {{ value: number, vision: "normal" | Deficiency }} */
  let worst = { value: deltaE(a, b), vision: "normal" };
  for (const deficiency of DEFICIENCIES) {
    const value = deltaE(simulate(a, deficiency), simulate(b, deficiency));
    if (value < worst.value) worst = { value, vision: deficiency };
  }
  return worst;
}

/** D65 white in XYZ scaled to Y = 100, as CIELAB and CIECAM02 use it. */
const WHITE_D65 = [95.047, 100, 108.883];

/**
 * Hex -> CIE XYZ (D65), Y in 0..100.
 * @param {string} hex
 * @returns {Triplet}
 */
export function hexToXyz(hex) {
  const [r, g, b] = hexToSrgb(hex).map(toLinear);
  return [
    100 * (0.4124564 * r + 0.3575761 * g + 0.1804375 * b),
    100 * (0.2126729 * r + 0.7151522 * g + 0.072175 * b),
    100 * (0.0193339 * r + 0.119192 * g + 0.9503041 * b),
  ];
}

/**
 * Hex -> CIELAB (D65).
 * @param {string} hex
 * @returns {Lab}
 */
export function hexToLab(hex) {
  const f = (/** @type {number} */ t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 / 116) * t + 16 / 116);
  const [x, y, z] = hexToXyz(hex).map((v, i) => f(v / WHITE_D65[i]));
  return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

/**
 * CIECAM02 viewing conditions for an sRGB screen in an average surround
 * (the conditions colorspacious, viscm and Petroff's palette search use).
 */
const CAM02 = (() => {
  const LA = 64 / Math.PI / 5;
  const Yb = 20;
  const F = 1;
  const c = 0.69;
  const Nc = 1;
  const k = 1 / (5 * LA + 1);
  const FL = 0.2 * k ** 4 * (5 * LA) + 0.1 * (1 - k ** 4) ** 2 * Math.cbrt(5 * LA);
  const n = Yb / WHITE_D65[1];
  const Nbb = 0.725 * (1 / n) ** 0.2;
  const z = 1.48 + Math.sqrt(n);
  const D = Math.min(1, Math.max(0, F * (1 - (1 / 3.6) * Math.exp((-LA - 42) / 92))));
  return { c, Nc, FL, n, Nbb, Ncb: Nbb, z, D };
})();

const M_CAT02 = [
  [0.7328, 0.4296, -0.1624],
  [-0.7036, 1.6975, 0.0061],
  [0.003, 0.0136, 0.9834],
];
/** Hunt-Pointer-Estevez matrix times the inverse of M_CAT02. */
const M_CAT02_TO_HPE = [
  [0.7409792, 0.2180250, 0.0410058],
  [0.2853532, 0.6242014, 0.0904454],
  [-0.0096280, -0.0056980, 1.0153260],
];

/**
 * @param {number[][]} m
 * @param {number[]} v
 * @returns {Triplet}
 */
function apply(m, v) {
  return /** @type {Triplet} */ (m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]));
}

/**
 * Achromatic response and opponent signals of an XYZ colour under the CAM02 conditions.
 * @param {number[]} xyz
 * @returns {{ A: number, a: number, b: number, sum: number }}
 */
function cam02Adapted(xyz) {
  const white = apply(M_CAT02, WHITE_D65);
  const adapted = apply(M_CAT02, xyz).map((v, i) => ((CAM02.D * WHITE_D65[1]) / white[i] + 1 - CAM02.D) * v);
  const [r, g, b] = apply(M_CAT02_TO_HPE, adapted).map((v) => {
    const p = ((CAM02.FL * Math.abs(v)) / 100) ** 0.42;
    return (Math.sign(v) * 400 * p) / (27.13 + p) + 0.1;
  });
  return {
    A: (2 * r + g + b / 20 - 0.305) * CAM02.Nbb,
    a: r - (12 * g) / 11 + b / 11,
    b: (r + g - 2 * b) / 9,
    sum: r + g + (21 / 20) * b,
  };
}

const CAM02_WHITE_A = cam02Adapted(WHITE_D65).A;

/**
 * Hex -> CAM02-UCS (Luo, Cui and Li 2006). Euclidean distance in this space is the
 * measure palette research uses for "how different do these two colours look".
 * @param {string} hex
 * @returns {Ucs}
 */
export function hexToUcs(hex) {
  const { A, a, b, sum } = cam02Adapted(hexToXyz(hex));
  const h = Math.atan2(b, a);
  const J = 100 * Math.max(0, A / CAM02_WHITE_A) ** (CAM02.c * CAM02.z);
  const et = 0.25 * (Math.cos(h + 2) + 3.8);
  const t = ((50000 / 13) * CAM02.Nc * CAM02.Ncb * et * Math.hypot(a, b)) / sum;
  const C = Math.max(0, t) ** 0.9 * Math.sqrt(J / 100) * (1.64 - 0.29 ** CAM02.n) ** 0.73;
  const M = C * CAM02.FL ** 0.25;
  const m = Math.log(1 + 0.0228 * M) / 0.0228;
  return { J: (1.7 * J) / (1 + 0.007 * J), a: m * Math.cos(h), b: m * Math.sin(h) };
}

/**
 * Perceptual difference between two colours: Euclidean distance in CAM02-UCS.
 * About 1 is a just-noticeable difference for large patches side by side; a
 * categorical palette of six wants 20 between every pair (Petroff 2021).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function deltaEUcs(a, b) {
  const p = hexToUcs(a);
  const q = hexToUcs(b);
  return Math.hypot(p.J - q.J, p.a - q.a, p.b - q.b);
}

/**
 * Smallest CAM02-UCS difference between two colours across the given ways of seeing.
 * @param {string} a
 * @param {string} b
 * @param {Vision[]} [visions]
 * @returns {{ value: number, vision: Vision }}
 */
export function worstCaseUcs(a, b, visions = VISIONS) {
  /** @type {{ value: number, vision: Vision }} */
  let worst = { value: Infinity, vision: "normal" };
  for (const vision of visions) {
    const value = deltaEUcs(seenAs(a, vision), seenAs(b, vision));
    if (value < worst.value) worst = { value, vision };
  }
  return worst;
}

/** CSS reference pixel in degrees of visual angle (1.278 arc-minutes). */
const DEGREES_PER_PX = 1.278 / 60;

/**
 * The CIELAB difference, per axis, that half of observers notice between two marks
 * of a given size (Stone, Szafir and Setlur 2014). Small marks need far more
 * difference than large ones, and hue (a, b) degrades faster than lightness.
 * Below about 16px the model is extrapolated beyond its tested range.
 * @param {number} sizePx smallest dimension of the mark, CSS pixels
 * @param {number} [p] share of observers who should see the difference, 0..1
 * @returns {Lab}
 */
export function noticeableDifference(sizePx, p = 0.5) {
  const s = sizePx * DEGREES_PER_PX;
  return { L: p * (10.16 + 1.5 / s), a: p * (10.68 + 3.08 / s), b: p * (10.7 + 5.74 / s) };
}

/**
 * By how much two colours exceed the noticeable difference at a mark size: the
 * largest ratio over the three CIELAB axes. At or above 1, half of observers
 * tell the marks apart; palette tools aim for 3.
 * @param {string} a
 * @param {string} b
 * @param {number} sizePx
 * @returns {number}
 */
export function noticeability(a, b, sizePx) {
  const p = hexToLab(a);
  const q = hexToLab(b);
  const nd = noticeableDifference(sizePx);
  return Math.max(Math.abs(p.L - q.L) / nd.L, Math.abs(p.a - q.a) / nd.a, Math.abs(p.b - q.b) / nd.b);
}

/**
 * Lightness contrast Lc of text or a mark on a ground, 0..~108, by the APCA-W3
 * method (constants 0.0.98G-4g). The sign says which is lighter: positive for dark
 * on light. Unlike the WCAG 2 ratio it does not over-rate dark pairs, so it is the
 * design measure on dark themes; the WCAG 2 ratio stays the conformance gate.
 * Guide levels: 90 body text, 75 small text, 60 other text, 45 fine marks,
 * 30 solid marks, below 15 reads as absent.
 * @param {string} text foreground colour
 * @param {string} ground background colour
 * @returns {number}
 */
export function lightnessContrast(text, ground) {
  const y = (/** @type {string} */ hex) => {
    const [r, g, b] = hexToSrgb(hex).map((v) => v ** 2.4);
    const lum = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    return lum < 0.022 ? lum + (0.022 - lum) ** 1.414 : lum;
  };
  const yt = y(text);
  const yg = y(ground);
  if (Math.abs(yg - yt) < 0.0005) return 0;
  if (yg > yt) {
    const sapc = (yg ** 0.56 - yt ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  const sapc = (yg ** 0.65 - yt ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

/**
 * Mix two colours in OKLab.
 * @param {string} a
 * @param {string} b
 * @param {number} t 0 gives a, 1 gives b
 * @returns {string}
 */
export function mix(a, b, t) {
  const p = hexToOklab(a);
  const q = hexToOklab(b);
  const linear = oklabToLinear({ L: p.L + (q.L - p.L) * t, a: p.a + (q.a - p.a) * t, b: p.b + (q.b - p.b) * t });
  return srgbToHex(/** @type {Triplet} */ (linear.map((v) => toEncoded(Math.min(1, Math.max(0, v))))));
}

/**
 * Sample a ramp given as evenly spaced stops, interpolating in OKLab, as
 * MapLibre's `interpolate-oklab` and CSS `linear-gradient(in oklab, ...)` do.
 * @param {string[]} stops
 * @param {number} count number of samples, at least 2
 * @returns {string[]}
 */
export function sampleRamp(stops, count) {
  return Array.from({ length: count }, (_, i) => {
    const position = (i / (count - 1)) * (stops.length - 1);
    const index = Math.min(stops.length - 2, Math.floor(position));
    return mix(stops[index], stops[index + 1], position - index);
  });
}

/**
 * How evenly a ramp is spaced: the CAM02-UCS distance of each step, their
 * coefficient of variation and the ratio of the smallest step to the largest.
 * An even ramp has a low `cv` and a `ratio` near 1.
 * @param {string[]} colours
 * @returns {{ steps: number[], cv: number, ratio: number, length: number }}
 */
export function rampEvenness(colours) {
  const steps = colours.slice(1).map((colour, i) => deltaEUcs(colours[i], colour));
  const length = steps.reduce((sum, step) => sum + step, 0);
  const mean = length / steps.length;
  const cv = Math.sqrt(steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / steps.length) / mean;
  return { steps, cv, ratio: Math.min(...steps) / Math.max(...steps), length };
}

/**
 * Multiply blend of a colour over an opaque ground at an opacity, in encoded sRGB
 * as renderers do: darkens the ground by the colour, so linework underneath survives.
 * @param {string} hex
 * @param {number} alpha 0..1
 * @param {string} ground
 * @returns {string}
 */
export function multiplyOver(hex, alpha, ground) {
  const fg = hexToSrgb(hex);
  const bg = hexToSrgb(ground);
  return srgbToHex(/** @type {Triplet} */ (fg.map((v, i) => v * bg[i] * alpha + bg[i] * (1 - alpha))));
}
