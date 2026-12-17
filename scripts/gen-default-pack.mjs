// @ts-check
/**
 * `npm run default-pack`: draws the images of the character pack the app
 * ships with (Story 3.10), `resources/default-pack/default-buddies/img/`:
 *
 * - `buddies.png` and `buddies.json`: one spritesheet with the parts the
 *   three characters are put together from (bodies, legs, arms, faces) and
 *   the things they show (a sign, a laptop, a thought bubble, ...);
 * - `plane.png`: the paper plane they throw, pointing right.
 *
 * Everything is a plain shape worked out here (4 x 4 samples a pixel), with
 * Node's own modules only, so the images can be made again from this file
 * alone. A character is 80 x 110 base pixels, drawn at twice that: the
 * shapes of the body, the faces, the arm and the legs below use the pixels
 * of a 160 x 220 picture whose bottom centre (80, 220) is the character's
 * origin, the character facing left. `entry.js` places the parts in the same
 * pixels.
 *
 *   node scripts/gen-default-pack.mjs
 */
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Where the images go. */
export const IMAGE_DIR = path.join(
  ROOT,
  'resources',
  'default-pack',
  'default-buddies',
  'img',
);

/** Samples a pixel, each way. */
const SAMPLES = 4;
/** Transparent pixels between two parts of the sheet. */
const GAP = 2;
const SHEET_WIDTH = 512;

/**
 * @typedef {readonly [number, number, number]} Color
 * @typedef {(x: number, y: number) => boolean} Shape
 * @typedef {readonly [Shape, Color]} Layer A shape and its colour.
 * @typedef {object} Part
 * @property {number} left The part's left edge, in the picture's pixels.
 * @property {number} top Its top edge.
 * @property {number} width
 * @property {number} height
 * @property {readonly Layer[]} layers The topmost first.
 * @typedef {{ width: number, height: number, data: Buffer }} Image RGBA.
 */

/** @type {Color} */
const INK = [40, 40, 48];
/** @type {Color} */
const WHITE = [255, 255, 255];
/** @type {Color} */
const EDGE = [120, 126, 140];

/** @type {(l: number, t: number, r: number, b: number, radius: number) => Shape} */
const box = (l, t, r, b, radius) => (x, y) => {
  if (x < l || x > r || y < t || y > b) {
    return false;
  }
  const cx = Math.min(Math.max(x, l + radius), r - radius);
  const cy = Math.min(Math.max(y, t + radius), b - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
};
/** @type {(cx: number, cy: number, rx: number, ry?: number) => Shape} */
const oval =
  (cx, cy, rx, ry = rx) =>
  (x, y) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
/**
 * A line of `width` through `points`, round at its ends and corners.
 * @type {(points: readonly (readonly [number, number])[], width: number) => Shape}
 */
const stroke = (points, width) => (x, y) => {
  for (let i = 1; i < points.length; i += 1) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const [dx, dy] = [bx - ax, by - ay];
    const at = Math.min(
      Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0),
      1,
    );
    if ((x - ax - at * dx) ** 2 + (y - ay - at * dy) ** 2 <= (width / 2) ** 2) {
      return true;
    }
  }
  return false;
};
/**
 * An arc of a circle as a line, from angle `from` to `to` (degrees, 0 to the
 * right, 90 down).
 * @type {(cx: number, cy: number, r: number, from: number, to: number, width: number) => Shape}
 */
const arc = (cx, cy, r, from, to, width) => {
  /** @type {[number, number][]} */
  const points = [];
  for (let i = 0; i <= 12; i += 1) {
    const angle = ((from + ((to - from) * i) / 12) * Math.PI) / 180;
    points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  return stroke(points, width);
};
/** @type {(points: readonly (readonly [number, number])[]) => Shape} */
const polygon = (points) => (x, y) => {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      inside = !inside;
    }
  }
  return inside;
};
/** @type {(...shapes: Shape[]) => Shape} */
const any =
  (...shapes) =>
  (x, y) =>
    shapes.some((shape) => shape(x, y));
/** @type {(...shapes: Shape[]) => Shape} */
const all =
  (...shapes) =>
  (x, y) =>
    shapes.every((shape) => shape(x, y));
/** @type {(shape: Shape) => Shape} */
const not = (shape) => (x, y) => !shape(x, y);

/**
 * The three characters: the body's colour, then the arm's and the legs'.
 * @type {Record<string, { body: Color, limbs: Color }>}
 */
const CHARACTERS = {
  blue: { body: [74, 144, 226], limbs: [38, 84, 150] },
  green: { body: [96, 190, 120], limbs: [48, 120, 72] },
  yellow: { body: [240, 180, 70], limbs: [176, 120, 36] },
};
/** Any character's body while it is hit. @type {Color} */
const HIT_BODY = [232, 88, 80];
/** @type {Color} */
const PURPLE = [126, 84, 190];

const EYES = /** @type {const} */ ([52, 92]);

/** Both eyes, each drawn by `eye` around its centre. */
const eyes = (/** @type {(cx: number) => Shape} */ eye) =>
  any(...EYES.map((cx) => eye(cx)));

/**
 * The faces. All have one size and place, so one can stand for another.
 * Those in SHUT_EYES start with their eyes' layers.
 * @type {Record<string, readonly Layer[]>}
 */
const FACES = {
  smile: [
    [eyes((cx) => oval(cx - 1.5, 67, 2.6)), WHITE],
    [eyes((cx) => oval(cx, 70, 8)), INK],
    [arc(72, 90, 14, 25, 155, 5.5), INK],
  ],
  // Looking up, one brow raised.
  think: [
    [eyes((cx) => oval(cx - 3, 58, 2.6)), WHITE],
    [eyes((cx) => oval(cx - 1, 62, 8)), INK],
    [
      stroke(
        [
          [82, 46],
          [100, 43],
        ],
        4.5,
      ),
      INK,
    ],
    [
      stroke(
        [
          [62, 101],
          [76, 98],
        ],
        5.5,
      ),
      INK,
    ],
  ],
  // Looking down at the work.
  focus: [
    [eyes((cx) => oval(cx - 3, 78, 2.6)), WHITE],
    [eyes((cx) => oval(cx - 1, 75, 8)), INK],
    [
      stroke(
        [
          [43, 60],
          [59, 62],
        ],
        4.5,
      ),
      INK,
    ],
    [
      stroke(
        [
          [83, 62],
          [99, 60],
        ],
        4.5,
      ),
      INK,
    ],
    [arc(71, 92, 10, 35, 145, 5), INK],
  ],
  alert: [
    [eyes((cx) => oval(cx - 3, 66, 3)), WHITE],
    [eyes((cx) => oval(cx, 70, 10)), INK],
    [
      stroke(
        [
          [42, 53],
          [57, 48],
        ],
        4.5,
      ),
      INK,
    ],
    [
      stroke(
        [
          [87, 48],
          [102, 53],
        ],
        4.5,
      ),
      INK,
    ],
    [oval(72, 103, 6, 4), [214, 96, 96]],
    [oval(72, 101, 9, 10), INK],
  ],
  puzzled: [
    [oval(50, 66, 2.8), WHITE],
    [oval(52, 70, 9.5), INK],
    [oval(92, 72, 7), INK],
    [
      stroke(
        [
          [41, 50],
          [60, 47],
        ],
        4.5,
      ),
      INK,
    ],
    [
      stroke(
        [
          [83, 59],
          [101, 62],
        ],
        4.5,
      ),
      INK,
    ],
    [
      stroke(
        [
          [59, 103],
          [66, 97],
          [74, 103],
          [82, 97],
        ],
        5,
      ),
      INK,
    ],
  ],
  happy: [
    [eyes((cx) => arc(cx, 75, 9, 200, 340, 5.5)), INK],
    [all(oval(72, 106, 9, 6), oval(72, 92, 16, 17)), [230, 112, 112]],
    [all(oval(72, 92, 16, 17), (_x, y) => y >= 92), INK],
  ],
  asleep: [
    [eyes((cx) => arc(cx, 66, 9, 25, 155, 5)), INK],
    [all(oval(72, 100, 6.5, 5.5), not(oval(72, 100, 2.6, 1.8))), INK],
  ],
  hurt: [
    [
      any(
        stroke(
          [
            [43, 61],
            [59, 70],
            [43, 79],
          ],
          5.5,
        ),
        stroke(
          [
            [101, 61],
            [85, 70],
            [101, 79],
          ],
          5.5,
        ),
      ),
      INK,
    ],
    [
      stroke(
        [
          [56, 101],
          [62, 96],
          [69, 102],
          [76, 96],
          [83, 102],
          [89, 97],
        ],
        5,
      ),
      INK,
    ],
  ],
  // Picked up by the mouse.
  startled: [
    [eyes((cx) => oval(cx, 70, 4.5)), INK],
    [eyes((cx) => oval(cx, 70, 10)), WHITE],
    [eyes((cx) => oval(cx, 70, 12)), INK],
    [oval(72, 102, 6, 7), INK],
  ],
  // The preview's: crossed eyes, a round mouth.
  hit: [
    [
      eyes((cx) =>
        any(
          stroke(
            [
              [cx - 8, 62],
              [cx + 8, 78],
            ],
            5,
          ),
          stroke(
            [
              [cx + 8, 62],
              [cx - 8, 78],
            ],
            5,
          ),
        ),
      ),
      INK,
    ],
    [all(oval(72, 100, 9), not(oval(72, 100, 5))), INK],
  ],
};

/**
 * The faces that blink: each has a second picture, `face-<name>-shut`, with
 * its eyes shut at `y` in place of its first `layers` (its open eyes) and
 * the rest, brows and mouth, as it is.
 * @type {Record<string, { layers: number, y: number } | undefined>}
 */
const SHUT_EYES = {
  smile: { layers: 2, y: 68 },
  think: { layers: 2, y: 60 },
  focus: { layers: 2, y: 73 },
  alert: { layers: 2, y: 68 },
  puzzled: { layers: 3, y: 68 },
};

/** A thick letter, its outline in white so it shows on any desktop. */
const z = (/** @type {number} */ width) =>
  stroke(
    [
      [8, 8],
      [24, 8],
      [8, 26],
      [24, 26],
    ],
    width,
  );

/**
 * Every part of the sheet, in its order.
 * @returns {Map<string, Part>}
 */
function parts() {
  /** @type {Map<string, Part>} */
  const out = new Map();
  const body = (/** @type {Color} */ color) => ({
    left: 28,
    top: 18,
    width: 104,
    height: 154,
    layers: [/** @type {Layer} */ ([box(30, 20, 130, 170, 40), color])],
  });
  for (const [name, colors] of Object.entries(CHARACTERS)) {
    out.set(`body-${name}`, body(colors.body));
    out.set(`leg-${name}`, {
      left: 42,
      top: 158,
      width: 32,
      height: 62,
      layers: [[box(44, 160, 72, 218, 8), colors.limbs]],
    });
    out.set(`arm-${name}`, {
      left: 0,
      top: 114,
      width: 62,
      height: 24,
      layers: [[box(2, 116, 60, 136, 8), colors.limbs]],
    });
  }
  out.set('body-hit', body(HIT_BODY));
  for (const [name, layers] of Object.entries(FACES)) {
    const place = { left: 34, top: 38, width: 80, height: 76 };
    out.set(`face-${name}`, { ...place, layers });
    const shut = SHUT_EYES[name];
    if (shut !== undefined) {
      out.set(`face-${name}-shut`, {
        ...place,
        layers: [
          [eyes((cx) => box(cx - 8, shut.y, cx + 8, shut.y + 5, 2.5)), INK],
          ...layers.slice(shut.layers),
        ],
      });
    }
  }
  // What they show, each in pixels of its own.
  out.set('sign', {
    left: 0,
    top: 0,
    width: 56,
    height: 96,
    layers: [
      [any(box(24.5, 10, 31.5, 34, 3.5), oval(28, 42, 4.2)), [224, 72, 60]],
      [box(5, 5, 51, 51, 8), WHITE],
      [box(2, 2, 54, 54, 11), [224, 72, 60]],
      [box(25, 52, 31, 94, 3), [150, 112, 78]],
    ],
  });
  // Its tail points at the head, so this one is mirrored; the mark is not.
  out.set('balloon', {
    left: 0,
    top: 0,
    width: 56,
    height: 62,
    layers: [
      [
        any(
          oval(28, 27, 23),
          polygon([
            [12, 40],
            [30, 47],
            [10, 56],
          ]),
        ),
        WHITE,
      ],
      [
        any(
          oval(28, 27, 26),
          polygon([
            [8, 38],
            [32, 50],
            [6, 61],
          ]),
        ),
        PURPLE,
      ],
    ],
  });
  out.set('question', {
    left: 0,
    top: 0,
    width: 24,
    height: 40,
    layers: [
      [
        any(
          arc(12, 12, 8, 180, 385, 6),
          stroke(
            [
              [19.2, 15.4],
              [12, 22],
              [12, 26],
            ],
            6,
          ),
          oval(12, 35, 3.9),
        ),
        PURPLE,
      ],
    ],
  });
  out.set('bubble', {
    left: 0,
    top: 0,
    width: 72,
    height: 62,
    layers: [
      [any(box(5, 5, 67, 39, 17), oval(17, 47, 5), oval(8, 56, 2.6)), WHITE],
      [any(box(2, 2, 70, 42, 20), oval(17, 47, 7.5), oval(8, 56, 5)), EDGE],
    ],
  });
  out.set('dot', {
    left: 0,
    top: 0,
    width: 14,
    height: 14,
    layers: [[oval(7, 7, 5.5), [86, 96, 116]]],
  });
  out.set('laptop', {
    left: 0,
    top: 0,
    width: 96,
    height: 62,
    layers: [
      [oval(48, 27, 6), [236, 240, 246]],
      [box(13, 4, 83, 52, 5), [168, 176, 190]],
      [box(10, 1, 86, 54, 8), EDGE],
      [box(2, 52, 94, 61, 4), [92, 98, 112]],
    ],
  });
  out.set('tap', {
    left: 0,
    top: 0,
    width: 40,
    height: 20,
    layers: [
      [
        any(
          stroke(
            [
              [7, 8],
              [11, 15],
            ],
            4.5,
          ),
          stroke(
            [
              [20, 4],
              [20, 13],
            ],
            4.5,
          ),
          stroke(
            [
              [33, 8],
              [29, 15],
            ],
            4.5,
          ),
        ),
        [250, 204, 84],
      ],
      [
        any(
          stroke(
            [
              [7, 8],
              [11, 15],
            ],
            7.5,
          ),
          stroke(
            [
              [20, 4],
              [20, 13],
            ],
            7.5,
          ),
          stroke(
            [
              [33, 8],
              [29, 15],
            ],
            7.5,
          ),
        ),
        [170, 124, 32],
      ],
    ],
  });
  out.set('z', {
    left: 0,
    top: 0,
    width: 32,
    height: 34,
    layers: [
      [z(6), [84, 120, 196]],
      [z(12), WHITE],
    ],
  });
  out.set('drop', {
    left: 0,
    top: 0,
    width: 22,
    height: 32,
    layers: [
      [oval(8, 20, 2.4, 3.4), [214, 240, 255]],
      [
        any(
          oval(11, 20, 7.5),
          polygon([
            [11, 3],
            [17.4, 16],
            [4.6, 16],
          ]),
        ),
        [92, 176, 236],
      ],
      [
        any(
          oval(11, 20, 10),
          polygon([
            [11, 0],
            [20, 16],
            [2, 16],
          ]),
        ),
        WHITE,
      ],
    ],
  });
  out.set('heart', {
    left: 0,
    top: 0,
    width: 36,
    height: 34,
    layers: [
      [
        any(
          oval(11.5, 12, 7.5),
          oval(24.5, 12, 7.5),
          polygon([
            [5.6, 16.6],
            [18, 30],
            [30.4, 16.6],
            [18, 10],
          ]),
        ),
        [236, 104, 132],
      ],
      [
        any(
          oval(11.5, 12, 10),
          oval(24.5, 12, 10),
          polygon([
            [3.4, 18],
            [18, 33.8],
            [32.6, 18],
            [18, 8],
          ]),
        ),
        WHITE,
      ],
    ],
  });
  return out;
}

/** The paper plane, pointing right. @type {Part} */
const PLANE = {
  left: 0,
  top: 0,
  width: 52,
  height: 32,
  layers: [
    // The fold, the near wing, the far wing, then the outline.
    [
      polygon([
        [14, 16.5],
        [47, 16],
        [20, 27],
      ]),
      [196, 206, 222],
    ],
    [
      polygon([
        [5, 5],
        [47, 16],
        [14, 16.5],
      ]),
      WHITE,
    ],
    [
      polygon([
        [1, 1.5],
        [51.5, 16],
        [18, 31],
        [10.5, 17.5],
      ]),
      [104, 116, 140],
    ],
  ],
};

/** `part` drawn. @type {(part: Part) => Image} */
function drawn({ left, top, width, height, layers }) {
  const data = Buffer.alloc(width * height * 4);
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const sum = [0, 0, 0];
      let hits = 0;
      for (let i = 0; i < SAMPLES * SAMPLES; i += 1) {
        const x = left + px + ((i % SAMPLES) + 0.5) / SAMPLES;
        const y = top + py + (Math.floor(i / SAMPLES) + 0.5) / SAMPLES;
        const layer = layers.find(([shape]) => shape(x, y));
        if (layer !== undefined) {
          hits += 1;
          layer[1].forEach((value, channel) => {
            sum[channel] += value;
          });
        }
      }
      if (hits > 0) {
        const at = (py * width + px) * 4;
        data.set(
          [
            ...sum.map((value) => Math.round(value / hits)),
            Math.round((255 * hits) / SAMPLES ** 2),
          ],
          at,
        );
      }
    }
  }
  return { width, height, data };
}

/** A PNG file of `image` (8-bit RGBA, no filter). @type {(image: Image) => Buffer} */
export function pngOf({ width, height, data }) {
  /** @type {(type: string, body: Buffer) => Buffer} */
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    data.copy(
      rows,
      (width * 4 + 1) * y + 1,
      width * 4 * y,
      width * 4 * (y + 1),
    );
  }
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The sheet: the parts in rows, in order, each row as high as its highest
 * part. The gap keeps a neighbour from bleeding in when it is scaled.
 * @returns {{ image: Image, json: object }}
 */
export function buildSheet() {
  /** @type {{ name: string, x: number, y: number, image: Image }[]} */
  const placed = [];
  let [x, y, rowHeight] = [GAP, GAP, 0];
  for (const [name, part] of parts()) {
    if (x + part.width + GAP > SHEET_WIDTH) {
      x = GAP;
      y += rowHeight + GAP;
      rowHeight = 0;
    }
    placed.push({ name, x, y, image: drawn(part) });
    x += part.width + GAP;
    rowHeight = Math.max(rowHeight, part.height);
  }
  const height = y + rowHeight + GAP;
  const data = Buffer.alloc(SHEET_WIDTH * height * 4);
  for (const { x: left, y: top, image } of placed) {
    for (let row = 0; row < image.height; row += 1) {
      image.data.copy(
        data,
        ((top + row) * SHEET_WIDTH + left) * 4,
        row * image.width * 4,
        (row + 1) * image.width * 4,
      );
    }
  }
  return {
    image: { width: SHEET_WIDTH, height, data },
    json: {
      frames: Object.fromEntries(
        placed.map(({ name, x: left, y: top, image }) => [
          name,
          { frame: { x: left, y: top, w: image.width, h: image.height } },
        ]),
      ),
      meta: {
        image: 'buddies.png',
        size: { w: SHEET_WIDTH, h: height },
        scale: 1,
      },
    },
  };
}

/** The paper plane's image. @returns {Image} */
export function buildPlane() {
  return drawn(PLANE);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const sheet = buildSheet();
  writeFileSync(path.join(IMAGE_DIR, 'buddies.png'), pngOf(sheet.image));
  writeFileSync(
    path.join(IMAGE_DIR, 'buddies.json'),
    `${JSON.stringify(sheet.json, null, 2)}\n`,
  );
  writeFileSync(path.join(IMAGE_DIR, 'plane.png'), pngOf(buildPlane()));
  console.info(
    `[default-pack] drew ${Object.keys(/** @type {{ frames: object }} */ (sheet.json).frames).length} parts and the plane`,
  );
}
