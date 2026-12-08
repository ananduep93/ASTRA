/**
 * Program silhouettes for the dot morph: ONE unique shape per program.
 * Original, generic icon-style forms (no logos, no brand marks, no
 * characters), each on a 100 x 100 grid. They are filled and then sampled
 * into dots by lib/textTargets.js, like the ASTRA headline. Everything is
 * bold and filled: thin details vanish when drawn as dots.
 *
 * A shape is either
 *   { d, rule }          one SVG path; rule "evenodd" lets inner sub-paths cut holes
 *   { parts: [{ d, rule }, ...] }   several paths, filled one after another (their union)
 *
 * The squad (from data/programs.js) only decides HOW the dots move between
 * shapes; the program decides WHICH shape. scripts/check-shapes.mjs fails the
 * build if any program has no shape or two programs share one.
 */

const f = (n) => +n.toFixed(2);
const circle = (cx, cy, r) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
const ellipse = (cx, cy, rx, ry) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
const polygon = (pts) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")} Z`;
const rect = (x, y, w, h) => polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const regular = (cx, cy, r, n, rot = 0) =>
  polygon(Array.from({ length: n }, (_, k) => {
    const a = rot + (k / n) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }));
/** Rotated ellipse as a polygon (for tilted note heads). */
const tiltedEllipse = (cx, cy, rx, ry, rotDeg, n = 36) => {
  const r = (rotDeg * Math.PI) / 180;
  return polygon(Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    const x = rx * Math.cos(a);
    const y = ry * Math.sin(a);
    return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)];
  }));
};
/** A thick arc (ring sector) between radii r1 < r2, from angle a0 to a1 in degrees (0 = right, 90 = down). */
const arcBand = (cx, cy, r1, r2, a0, a1, n = 28) => {
  const pt = (r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
  const outer = Array.from({ length: n + 1 }, (_, k) => pt(r2, a0 + ((a1 - a0) * k) / n));
  const inner = Array.from({ length: n + 1 }, (_, k) => pt(r1, a1 - ((a1 - a0) * k) / n));
  return polygon([...outer, ...inner]);
};
/** A thick wavy band across x0..x1, centred on y, with amplitude and thickness. */
const waveBand = (x0, x1, y, amp, thick, waves, n = 48) => {
  const top = Array.from({ length: n + 1 }, (_, k) => {
    const x = x0 + ((x1 - x0) * k) / n;
    return [x, y + amp * Math.sin(((x - x0) / (x1 - x0)) * Math.PI * 2 * waves)];
  });
  const bottom = top.map(([x, yy]) => [x, yy + thick]).reverse();
  return polygon([...top, ...bottom]);
};
const join = (...ds) => ds.join(" ");
/** Points of an n-point star (outer radius rOut, inner rIn), pointing up. */
const starPoints = (cx, cy, rOut, rIn, n) =>
  Array.from({ length: n * 2 }, (_, k) => {
    const r = k % 2 ? rIn : rOut;
    const a = -Math.PI / 2 + (k / (n * 2)) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

/** A plain T-shirt silhouette, top centre at (cx, top), scaled by s (about 44 x 40 units at s = 1). */
const tShirt = (cx, top, s) =>
  polygon(
    [[-5, 0], [-14, 3], [-22, 12], [-17, 18], [-12, 14], [-12, 40], [12, 40], [12, 14], [17, 18], [22, 12], [14, 3], [5, 0], [0, 6]].map(
      ([x, y]) => [cx + x * s, top + y * s]
    )
  );


/** A capsule (thick line with round ends) from (x0, y0) to (x1, y1), radius r. */
const capsule = (x0, y0, x1, y1, r, n = 10) => {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const arc = (cx, cy, from) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const t = from + (k / n) * Math.PI;
      return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
    });
  return polygon([...arc(x1, y1, a - Math.PI / 2), ...arc(x0, y0, a + Math.PI / 2)]);
};
/**
 * A body along the axis A -> B whose half-width at t (0..1 along the axis) is w(t): a tapered
 * band, sampled n times on each side (brush parts, strokes).
 */
const alongAxis = ([ax, ay], [bx, by], t0, t1, w, n = 16) => {
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L, uy = (by - ay) / L;
  const at = (t, side) => {
    const hw = w(t) * side;
    return [ax + ux * L * t - uy * hw, ay + uy * L * t + ux * hw];
  };
  const ts = Array.from({ length: n + 1 }, (_, k) => t0 + ((t1 - t0) * k) / n);
  return polygon([...ts.map((t) => at(t, 1)), ...ts.reverse().map((t) => at(t, -1))]);
};
/** Cubic Bezier point at t. */
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
};
/**
 * A tapered stroke along a cubic Bezier, half-width w(t), cut into pieces wherever `keepOut(x, y)`
 * is true (so a stroke can pass BEHIND another part with a clear gap instead of merging into it:
 * as dots, touching fills read as one blob).
 */
const bezierStroke = (p0, p1, p2, p3, w, keepOut = () => false, n = 64) => {
  const pts = Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n;
    const [x, y] = bez(p0, p1, p2, p3, t);
    const [x2, y2] = bez(p0, p1, p2, p3, Math.min(1, t + 1e-3));
    const [x1, y1] = bez(p0, p1, p2, p3, Math.max(0, t - 1e-3));
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    return { t, x, y, nx: -(y2 - y1) / l, ny: (x2 - x1) / l };
  });
  const runs = [];
  let run = [];
  for (const p of pts) {
    if (keepOut(p.x, p.y)) {
      if (run.length > 1) runs.push(run);
      run = [];
    } else run.push(p);
  }
  if (run.length > 1) runs.push(run);
  return runs.map((r) =>
    polygon([
      ...r.map((p) => [p.x + p.nx * w(p.t), p.y + p.ny * w(p.t)]),
      ...[...r].reverse().map((p) => [p.x - p.nx * w(p.t), p.y - p.ny * w(p.t)]),
    ])
  );
};
/** Distance from (x, y) to the segment A -> B. */
const segDist = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

/* Reverse Marketing: the arrow's head at the left end of its arc (centre 54,32; radius 24; 205 deg),
   pointing along the arc as it turns back (down and to the left, toward the mouthpiece). */
const megaphoneArrowHead = () => {
  const a = (205 * Math.PI) / 180;
  const [ex, ey] = [54 + 24 * Math.cos(a), 32 + 24 * Math.sin(a)];
  const [tx, ty] = [Math.sin(a), -Math.cos(a)]; // direction of travel (decreasing angle)
  const [nx, ny] = [Math.cos(a), Math.sin(a)]; // radial
  return [[ex + tx * 11, ey + ty * 11], [ex + nx * 9, ey + ny * 9], [ex - nx * 9, ey - ny * 9]];
};
/* Marketing Game: a price tag in its own frame (tip at the origin, body along +x), turned by `deg`
   and moved so its tip sits at (tx, ty). The punched hole is cut out with evenodd. */
const priceTag = (tx, ty, deg) => {
  const a = (deg * Math.PI) / 180;
  const at = ([x, y]) => [tx + x * Math.cos(a) - y * Math.sin(a), ty + x * Math.sin(a) + y * Math.cos(a)];
  const [hx, hy] = at([12.5, 0]);
  return join(polygon([[0, 0], [10, -10.5], [31, -10.5], [31, 10.5], [10, 10.5]].map(at)), circle(f(hx), f(hy), 5.2));
};
/* A rounded square (x, y, size, corner radius r). */
const roundSquare = (x, y, s, r) =>
  `M${x + r} ${y} L${x + s - r} ${y} Q${x + s} ${y} ${x + s} ${y + r} L${x + s} ${y + s - r} Q${x + s} ${y + s} ${x + s - r} ${y + s} ` +
  `L${x + r} ${y + s} Q${x} ${y + s} ${x} ${y + s - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`;
/* Face Painting geometry: the brush lies on this axis (handle end -> bristle tip). */
const BRUSH_A = [14, 90];
const BRUSH_B = [82, 22];
/* Corporate Walk: hips and the stride. */
const WALK = { shoulderL: [41.5, 30.5], shoulderR: [58.5, 30.5] };

export const SHAPES = {
  /* ------------------------------------------- the 5 original hero shapes */

  // Photography: camera lens. Outer barrel ring, glass with a six-blade aperture, a glint.
  lens: {
    rule: "evenodd",
    d: [circle(50, 50, 46), circle(50, 50, 39), circle(50, 50, 32), regular(50, 50, 13, 6, Math.PI / 6), circle(38, 38, 4)].join(" "),
  },

  // Coding Competition: angle brackets with a slash.
  brackets: {
    rule: "nonzero",
    d: [
      polygon([[32, 18], [8, 50], [32, 82], [41, 75], [22, 50], [41, 25]]),
      polygon([[68, 18], [92, 50], [68, 82], [59, 75], [78, 50], [59, 25]]),
      polygon([[56, 14], [65, 17], [44, 86], [35, 83]]),
    ].join(" "),
  },

  // E-Sports: generic game controller; d-pad and buttons cut out.
  controller: {
    rule: "evenodd",
    d: [
      "M24 28 Q16 28 13 38 L5 66 Q2 80 13 84 Q22 87 29 76 L35 66 L65 66 L71 76 Q78 87 87 84 Q98 80 95 66 L87 38 Q84 28 76 28 Z",
      polygon([[25, 40], [31, 40], [31, 34], [37, 34], [37, 40], [43, 40], [43, 46], [37, 46], [37, 52], [31, 52], [31, 46], [25, 46]]),
      circle(66, 38, 4),
      circle(75, 45, 4),
      circle(66, 52, 4),
      circle(57, 45, 4),
    ].join(" "),
  },

  // Business Quiz: question mark cut out of a speech bubble.
  questionBubble: {
    rule: "evenodd",
    d: [
      "M20 10 L80 10 Q92 10 92 22 L92 60 Q92 72 80 72 L42 72 L22 90 L26 72 L20 72 Q8 72 8 60 L8 22 Q8 10 20 10 Z",
      "M37 32 Q37 18 50 18 Q63 18 63 30 Q63 39 55 43 Q52 45 52 49 L52 53 L45 53 L45 48 Q45 40 52 36 Q56 34 56 30 Q56 25 50 25 Q44 25 44 32 Z",
      circle(48.5, 62, 4.5),
    ].join(" "),
  },

  // Scavenger Hunt: map pin with a round hole.
  mapPin: {
    rule: "evenodd",
    d: ["M50 94 C40 78 20 62 20 40 A30 30 0 1 1 80 40 C80 62 60 78 50 94 Z", circle(50, 39, 12)].join(" "),
  },

  /* ------------------------------------------------------ 10 new shapes */



  // Theme Dance: two beamed music notes riding a flowing wave.
  noteWave: {
    parts: [
      { d: join(tiltedEllipse(30, 60, 10.5, 7.5, -22), tiltedEllipse(68, 52, 10.5, 7.5, -22)), rule: "nonzero" },
      { d: join(rect(36.5, 16, 5, 44), rect(74.5, 8, 5, 44)), rule: "nonzero" },
      { d: polygon([[36.5, 16], [79.5, 8], [79.5, 19], [36.5, 27]]), rule: "nonzero" },
      { d: waveBand(4, 96, 82, 5, 7, 1.5), rule: "nonzero" },
    ],
  },

  // Fashion Show Group: three T-shirts side by side, the middle one larger (a group of outfits).
  // (Replaced three hangers: thin hooks vanished as dots and the row read as triangles.)
  threeShirts: {
    rule: "nonzero",
    d: join(tShirt(18, 36, 0.66), tShirt(50, 29, 0.75), tShirt(82, 36, 0.66)),
  },

  // Fashion Show Single: one dress on a hanger.
  dressOnHanger: {
    parts: [
      { d: arcBand(50, 12, 3.5, 7.5, 180, 360), rule: "nonzero" },
      { d: rect(48, 12, 4, 8), rule: "nonzero" },
      { d: polygon([[50, 19], [78, 32], [74, 36], [50, 25], [26, 36], [22, 32]]), rule: "nonzero" },
      { d: "M37 32 L63 32 L60 48 L62 53 L84 92 L16 92 L38 53 L40 48 Z", rule: "nonzero" },
    ],
  },

  // Reel Making: a film reel (disc with six round windows and a hub).
  filmReel: {
    rule: "evenodd",
    d: join(
      circle(50, 50, 45),
      ...Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
        return circle(f(50 + 26 * Math.cos(a)), f(50 + 26 * Math.sin(a)), 10);
      }),
      circle(50, 50, 6)
    ),
  },



  // Logo Design: a pen-tool nib drawing a curve that carries three anchor points.
  penCurve: {
    parts: [
      { d: join("M50 6 L67 32 L59 58 L50 66 L41 58 L33 32 Z", rect(48, 30, 4, 22), circle(50, 30, 4.5)), rule: "evenodd" },
      { d: "M6 86 C24 66 40 62 50 72 C60 82 76 78 94 62 L96 70 C78 88 60 92 48 80 C38 70 26 74 10 92 Z", rule: "nonzero" },
      { d: join(rect(2, 81, 11, 11), rect(44.5, 70, 11, 11), rect(87, 59, 11, 11)), rule: "nonzero" },
    ],
  },

  /* ---------------------------------- redrawn: clear outlines at 390px */

  // Face Painting: a paintbrush (handle, ferrule, bristles) lying diagonally, with a curved paint
  // stroke behind it. Every gap is at least ~8 units: sampling thickens shapes by HALFTONE.bold
  // (3.2), so narrower gaps close and the parts read as one blob.
  brushStroke: {
    parts: [
      { d: join(alongAxis(BRUSH_A, BRUSH_B, 0, 0.47, (t) => 2.6 + 1.6 * (t / 0.47)), circle(BRUSH_A[0], BRUSH_A[1], 2.6)), rule: "nonzero" },
      { d: alongAxis(BRUSH_A, BRUSH_B, 0.55, 0.67, () => 5.4, 4), rule: "nonzero" },
      { d: alongAxis(BRUSH_A, BRUSH_B, 0.75, 1, (t) => { const u = (t - 0.75) / 0.25; return (5.6 + 2.4 * Math.sin(Math.PI * Math.min(u, 0.5))) * Math.pow(1 - u, 0.55); }), rule: "nonzero" },
      {
        d: join(
          ...bezierStroke(
            [5, 62], [26, 22], [58, 98], [96, 46],
            (t) => 1.2 + 6.4 * Math.pow(Math.sin(Math.PI * t), 0.55),
            (x, y) => segDist(x, y, BRUSH_A, BRUSH_B) < 14
          )
        ),
        rule: "nonzero",
      },
    ],
  },

  // RJ Hunt: a vintage microphone: a tall capsule drawn as an outline with two grille bars, in a
  // U-shaped yoke on a short stand, with two sound-wave rings on each side (wide gaps, see above).
  vintageMic: {
    parts: [
      {
        d: join(
          "M36 22 A14 14 0 0 1 64 22 L64 42 A14 14 0 0 1 36 42 Z",
          "M41.5 22.5 A8.5 8.5 0 0 1 58.5 22.5 L58.5 41.5 A8.5 8.5 0 0 1 41.5 41.5 Z"
        ),
        rule: "evenodd",
      },
      { d: join(rect(41, 24.5, 18, 3), rect(41, 36.5, 18, 3)), rule: "nonzero" },
      { d: arcBand(50, 44, 19.5, 23.5, 28, 152), rule: "nonzero" },
      { d: join(rect(47.8, 67, 4.4, 14), "M33 87 Q33 81 39 81 L61 81 Q67 81 67 87 L67 89 L33 89 Z"), rule: "nonzero" },
      {
        d: join(
          ...[[31, 34.5, 30], [42.5, 46, 27]].flatMap(([r1, r2, a]) => [
            arcBand(50, 32, r1, r2, -a, a),
            arcBand(50, 32, r1, r2, 180 - a, 180 + a),
          ])
        ),
        rule: "nonzero",
      },
    ],
  },

  // Corporate Walk: a figure in a suit mid-stride, a briefcase in the back hand, on a thin runway
  // line. Head, case and line keep clear gaps from the body (see the note above).
  suitWalk: {
    parts: [
      { d: circle(50, 10, 6.8), rule: "nonzero" },
      {
        d: join(
          polygon([[38.5, 25], [61.5, 25], [59, 56], [41, 56]]),
          polygon([[45.5, 25], [54.5, 25], [50, 37]])
        ),
        rule: "evenodd",
      },
      { d: join(capsule(...WALK.shoulderL, 27, 49, 3.4), capsule(...WALK.shoulderR, 69, 46, 3.4)), rule: "nonzero" },
      { d: join(arcBand(25, 57.5, 2.6, 5, 180, 360), "M16 57.5 L33.5 57.5 Q35 57.5 35 59 L35 71 Q35 72.5 33.5 72.5 L16 72.5 Q14.5 72.5 14.5 71 L14.5 59 Q14.5 57.5 16 57.5 Z"), rule: "nonzero" },
      {
        d: join(
          capsule(53.5, 56, 67, 83, 4.4),
          capsule(46.5, 56, 41, 83, 4.4),
          polygon([[63, 82], [75, 82.5], [76, 87], [63, 87]]),
          polygon([[37, 82], [46, 82], [46, 87], [34, 87]])
        ),
        rule: "nonzero",
      },
      { d: rect(4, 95, 92, 2.2), rule: "nonzero" },
    ],
  },

  // Mini Militia: a generic crosshair (ring, four ticks, centre dot).
  crosshair: {
    parts: [
      { d: join(circle(50, 50, 38), circle(50, 50, 30)), rule: "evenodd" },
      { d: join(rect(46.5, 4, 7, 30), rect(46.5, 66, 7, 30), rect(4, 46.5, 30, 7), rect(66, 46.5, 30, 7)), rule: "nonzero" },
      { d: circle(50, 50, 5), rule: "nonzero" },
    ],
  },

  // Best Manager: a trophy cup with handles on a two-step base.
  trophy: {
    parts: [
      { d: "M27 12 L73 12 L71 38 Q69 58 50 60 Q31 58 29 38 Z", rule: "nonzero" },
      { d: join(arcBand(27, 28, 8, 14, 90, 270), arcBand(73, 28, 8, 14, -90, 90)), rule: "nonzero" },
      { d: join(rect(45, 60, 10, 14), rect(33, 74, 34, 7), rect(27, 82, 46, 9)), rule: "nonzero" },
    ],
  },

  /* ----------------------------------------------- added 2026-12-08 (4) */

  // Reverse Marketing: a megaphone facing right, with an arrow above it that turns back over the
  // top and points down at the mouthpiece (the message going backwards).
  megaphoneBack: {
    parts: [
      { d: join(polygon([[24, 51], [74, 36], [74, 84], [24, 69]]), rect(11, 53.5, 10, 13), rect(74, 33, 7, 54)), rule: "nonzero" },
      { d: capsule(44, 76, 40, 93, 4), rule: "nonzero" },
      { d: arcBand(54, 32, 21, 27, 205, 340), rule: "nonzero" },
      { d: polygon(megaphoneArrowHead()), rule: "nonzero" },
    ],
  },

  // Shark Tank: a shark fin cutting through a wave, with a light bulb (an idea) above it.
  finIdea: {
    parts: [
      { d: join(circle(50, 15, 11), rect(44.5, 24, 11, 5), rect(46.5, 30.5, 7, 3.5)), rule: "nonzero" },
      { d: join(...[180, 215, 325, 360].map((a) => {
        const r = (a * Math.PI) / 180;
        return capsule(f(50 + 19 * Math.cos(r)), f(15 + 19 * Math.sin(r)), f(50 + 26 * Math.cos(r)), f(15 + 26 * Math.sin(r)), 2.4, 6);
      })), rule: "nonzero" },
      { d: "M24 80 Q42 66 60 44 Q57 64 76 80 Z", rule: "nonzero" },
      { d: waveBand(3, 97, 79, 4, 8, 2), rule: "nonzero" },
    ],
  },

  // Best Social Worker: two cupped hands (thumbs up, palms meeting below) holding a heart.
  handsHeart: {
    parts: [
      { d: "M50 62 L33 45 C25 37 26 24 36 21 C43 19 48 23 50 29 C52 23 57 19 64 21 C74 24 75 37 67 45 Z", rule: "nonzero" },
      {
        d: join(
          "M6 58 C4 70 10 81 22 88 L34 94 L46 94 L46 85 L36 80 C26 75 20 68 19 58 C18 52 14 49 11 50 C8 51 6 54 6 58 Z",
          "M94 58 C96 70 90 81 78 88 L66 94 L54 94 L54 85 L64 80 C74 75 80 68 81 58 C82 52 86 49 89 50 C92 51 94 54 94 58 Z"
        ),
        rule: "nonzero",
      },
      { d: join(capsule(31, 78, 37, 66, 3.6), capsule(69, 78, 63, 66, 3.6)), rule: "nonzero" },
    ],
  },

  // Marketing Game: a game die (five pips, cut out) with a price tag hanging from its corner on a
  // short string. Not Reverse Marketing's megaphone: a different program.
  dieTag: {
    parts: [
      { d: join(roundSquare(5, 5, 56, 9), ...[[19, 19], [47, 19], [33, 33], [19, 47], [47, 47]].map(([x, y]) => circle(x, y, 5))), rule: "evenodd" },
      { d: capsule(56, 56, 65, 65, 1.8), rule: "nonzero" },
      { d: priceTag(64, 64, 45), rule: "evenodd" },
    ],
  },


};

/** The shape of every program, by program id from data/programs.js. No defaults. */
export const PROGRAM_SHAPES = {
  photography: "lens",
  "face-painting": "brushStroke",
  "theme-dance": "noteWave",
  "fashion-show-group": "threeShirts",
  "fashion-show-single": "dressOnHanger",
  "reel-making": "filmReel",
  "logo-design": "penCurve",
  "coding-competition": "brackets",
  "e-sports": "controller",
  "mini-militia": "crosshair",
  "best-manager": "trophy",
  "business-quiz": "questionBubble",
  "corporate-walk": "suitWalk",
  "rj-hunt": "vintageMic",
  "scavenger-hunt": "mapPin",
  "reverse-marketing": "megaphoneBack",
  "shark-tank": "finIdea",
  "best-social-worker": "handsHeart",
  "marketing-game": "dieTag",
};

/** The shape key for a program. Every program has its own (checked at build time). */
export const shapeFor = (program) => PROGRAM_SHAPES[program.id];

/** A 3:4 poster card (100 tall, centred): what the detail's dots form before a program's poster fades in. */
export const POSTER_SHAPE = { d: "M12.5 0H87.5V100H12.5Z" };
