// Well-studied periodic tilings with explicit coordinates.
// Each entry: { id, name, family, note, tiles: [polygon...], t1, t2 }
// where `tiles` are the tiles of one translation cell and t1, t2 the
// translation vectors that repeat the cell.

const S3 = Math.sqrt(3);
const rot = (p, deg, c = [0, 0]) => {
  const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  const x = p[0] - c[0], y = p[1] - c[1];
  return [c[0] + co * x - si * y, c[1] + si * x + co * y];
};
const rotPoly = (poly, deg, c) => poly.map((p) => rot(p, deg, c));
const halfTurn = (poly, c) => poly.map((p) => [2 * c[0] - p[0], 2 * c[1] - p[1]]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const spin = (poly, k, step, c) => Array.from({ length: k }, (_, i) => rotPoly(poly, i * step, c));

// Any triangle: a copy turned 180 degrees about an edge midpoint makes a parallelogram.
export function triangleTiling([A, B, C]) {
  return { tiles: [[A, B, C], halfTurn([A, B, C], mid(B, C))], t1: sub(B, A), t2: sub(C, A) };
}

// Any quadrilateral, convex or not: half-turns about the four edge midpoints.
export function quadTiling([A, B, C, D]) {
  return { tiles: [[A, B, C, D], halfTurn([A, B, C, D], mid(A, B))], t1: sub(C, A), t2: sub(D, B) };
}

// Conway criterion: boundary A..F where AB is a translate of ED and the other
// four edges are centrosymmetric. `outline` is the full boundary polyline and
// A, B, C, E, F are the marked points.
export function conwayTiling(outline, { A, B, C, E, F }) {
  return { tiles: [outline, halfTurn(outline, mid(B, C))], t1: sub(E, A), t2: sub(add(E, F), add(B, C)) };
}

// Hexagon with 120-degree corners at P0, P2, P4 (Reinhardt type 3): three
// copies around P0, repeated on a triangular lattice.
export function threefoldHexTiling(P1) {
  const P0 = [0, 0], P2 = [1, 0], P4 = [0.5, S3 / 2];
  const hex = [P0, P1, P2, rot(P1, -120, P2), P4, rot(P1, 120, P0)];
  return { tiles: spin(hex, 3, 120, P0), t1: [1.5, S3 / 2], t2: [-1.5, S3 / 2] };
}

const hexV = Array.from({ length: 6 }, (_, k) => rot([1, 0], 60 * k));
const hexM = hexV.map((v, k) => mid(v, hexV[(k + 1) % 6]));
const HEX_T1 = [1.5, S3 / 2], HEX_T2 = [0, S3];
const e = (3 - S3) / 6; // Cairo: gives 120-degree angles at the 3-valent corners

export const NAMED = [
  {
    id: 'square', name: 'Square tiling', family: 'Regular',
    note: 'One of the three regular tilings. Schläfli symbol {4,4}.',
    tiles: [[[0, 0], [1, 0], [1, 1], [0, 1]]], t1: [1, 0], t2: [0, 1],
  },
  {
    id: 'triangular', name: 'Triangular tiling', family: 'Regular',
    note: 'Regular tiling by equilateral triangles, six at every corner. Schläfli symbol {3,6}.',
    ...triangleTiling([[0, 0], [1, 0], [0.5, S3 / 2]]),
  },
  {
    id: 'hexagonal', name: 'Hexagonal tiling', family: 'Regular',
    note: 'The honeycomb. Schläfli symbol {6,3}. Of all ways to cut the plane into equal areas, it uses the least total boundary.',
    tiles: [hexV], t1: HEX_T1, t2: HEX_T2,
  },
  {
    id: 'rhombille', name: 'Rhombille tiling', family: 'Laves',
    note: 'Rhombi with 60 and 120 degree angles, three to a hexagon. Also called tumbling blocks. Dual of the trihexagonal tiling.',
    tiles: spin([[0, 0], hexV[0], hexV[1], hexV[2]], 3, 120), t1: HEX_T1, t2: HEX_T2,
  },
  {
    id: 'tetrakis', name: 'Tetrakis square tiling', family: 'Laves',
    note: 'Right isosceles triangles, four to a square. Dual of the truncated square tiling.',
    tiles: spin([[0, 0], [1, 0], [0.5, 0.5]], 4, 90, [0.5, 0.5]), t1: [1, 0], t2: [0, 1],
  },
  {
    id: 'triakis', name: 'Triakis triangular tiling', family: 'Laves',
    note: 'Obtuse isosceles triangles (30, 30, 120 degrees), three to an equilateral triangle. Dual of the truncated hexagonal tiling.',
    tiles: [
      ...spin([[0, 0], [1, 0], [0.5, S3 / 6]], 3, 120, [0.5, S3 / 6]),
      ...spin([[1, 0], [1.5, S3 / 2], [1, S3 / 3]], 3, 120, [1, S3 / 3]),
    ],
    t1: [1, 0], t2: [0.5, S3 / 2],
  },
  {
    id: 'kisrhombille', name: 'Kisrhombille tiling', family: 'Laves',
    note: 'Triangles with 30, 60 and 90 degree angles, twelve to a hexagon. Dual of the truncated trihexagonal tiling.',
    tiles: [...spin([[0, 0], hexV[0], hexM[0]], 6, 60), ...spin([[0, 0], hexM[0], hexV[1]], 6, 60)],
    t1: HEX_T1, t2: HEX_T2,
  },
  {
    id: 'deltoidal', name: 'Deltoidal trihexagonal tiling', family: 'Laves',
    note: 'Kites, six to a hexagon. Dual of the rhombitrihexagonal tiling.',
    tiles: spin([[0, 0], hexM[5], hexV[0], hexM[0]], 6, 60), t1: HEX_T1, t2: HEX_T2,
  },
  {
    id: 'cairo', name: 'Cairo pentagonal tiling', family: 'Laves',
    note: 'Pentagons with two right angles, four around every square corner. Named after street paving in Cairo. Dual of the snub square tiling, and a member of pentagon family 4.',
    tiles: spin([[0, 0], [1 - e, -e], [1 + e, e], [1, 1], [e, 1 - e]], 4, 90), t1: [2, 0], t2: [0, 2],
  },
  {
    id: 'prismatic', name: 'Prismatic pentagonal tiling', family: 'Laves',
    note: 'House-shaped pentagons in alternating rows. Dual of the elongated triangular tiling, and a member of pentagon family 1.',
    ...(() => {
      const h = 0.7, r = S3 / 6;
      const P = [[0, 0], [1, 0], [1, h], [0.5, h + r], [0, h]];
      return { tiles: [P, halfTurn(P, [0.75, h + r / 2])], t1: [1, 0], t2: [0.5, 2 * h + r] };
    })(),
  },
  {
    id: 'floret', name: 'Floret pentagonal tiling', family: 'Laves',
    note: 'Pentagons with one 60 degree and four 120 degree angles, six to a flower. Dual of the snub hexagonal tiling, and a member of pentagon family 5. It comes in a left-handed and a right-handed form.',
    tiles: spin([[0, 0], [2, 0], [2.5, S3 / 2], [2, S3], [1, S3]], 6, 60),
    t1: [4.5, S3 / 2], t2: rot([4.5, S3 / 2], 60),
  },
  {
    id: 'any-triangle', name: 'Any triangle', family: 'Always tiles',
    note: 'Turn a copy 180 degrees about the midpoint of one edge. The pair forms a parallelogram, and parallelograms tile by translation.',
    ...triangleTiling([[0, 0], [1.5, 0.2], [0.45, 1.05]]),
  },
  {
    id: 'any-quad', name: 'Any convex quadrilateral', family: 'Always tiles',
    note: 'Turn copies 180 degrees about the midpoint of each edge. The four angles meet at every corner and sum to 360 degrees.',
    ...quadTiling([[0, 0], [1.5, 0.15], [1.25, 1.1], [0.2, 0.75]]),
  },
  {
    id: 'dart', name: 'Any non-convex quadrilateral', family: 'Always tiles',
    note: 'The same half-turn construction works for darts and other non-convex quadrilaterals.',
    ...quadTiling([[0, 0], [1.6, 0.5], [0.55, 0.55], [0.4, 1.5]]),
  },
  {
    id: 'reinhardt-1', name: 'Hexagon family 1', family: 'Convex hexagons',
    note: 'Reinhardt type 1: one pair of opposite sides is parallel and equal. Tiles with translations and half-turns.',
    ...(() => {
      const A = [0, 0], B = [1, 0], C = [1.55, 0.6], D = [1.25, 1.4], E = [0.25, 1.4], F = [-0.4, 0.65];
      return conwayTiling([A, B, C, D, E, F], { A, B, C, E, F });
    })(),
  },
  {
    id: 'reinhardt-3', name: 'Hexagon family 3', family: 'Convex hexagons',
    note: 'Reinhardt type 3: three alternate corners are 120 degrees and the two sides at each of them are equal. Tiles with 120 degree turns.',
    ...threefoldHexTiling([0.42, -0.3]),
  },
];

export const byId = Object.fromEntries(NAMED.map((t) => [t.id, t]));
