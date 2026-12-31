/**
 * A QR code encoder for byte mode.
 *
 * The encoder implements the parts of ISO/IEC 18004 that a link shortener
 * needs: versions 1 to 20, error-correction level M, the eight data masks
 * with the penalty scoring, the Reed-Solomon blocks and the module
 * placement.
 *
 * The share dialog uses it to draw a QR code of the current deep link
 * without pulling in a runtime dependency.
 */

// --- Galois field ---------------------------------------------------------

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let value = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

const gfMul = (a: number, b: number) =>
  a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];

/** The Reed-Solomon generator polynomial of a degree. */
const rsGenerator = (degree: number): number[] => {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
};

/** The error-correction codewords of a data block. */
const rsEncode = (data: number[], degree: number): number[] => {
  const generator = rsGenerator(degree);
  const result = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.shift();
    result.push(0);
    if (factor !== 0) {
      for (let i = 0; i < generator.length; i++) {
        result[i] ^= gfMul(generator[i], factor);
      }
    }
  }
  return result;
};

// --- Version tables --------------------------------------------------------

/**
 * The number of error-correction codewords per block and the block layout,
 * for error-correction level M.
 *
 * Each entry lists the total codewords, the codewords per block and the
 * number of blocks, for versions 1 to 20.
 */
const VERSIONS: {
  total: number;
  eccPerBlock: number;
  groups: { count: number; dataCodewords: number }[];
}[] = [
  // 1
  { total: 26, eccPerBlock: 10, groups: [{ count: 1, dataCodewords: 16 }] },
  // 2
  { total: 44, eccPerBlock: 16, groups: [{ count: 1, dataCodewords: 28 }] },
  // 3
  { total: 70, eccPerBlock: 26, groups: [{ count: 1, dataCodewords: 44 }] },
  // 4
  {
    total: 100,
    eccPerBlock: 18,
    groups: [{ count: 2, dataCodewords: 32 }],
  },
  // 5
  {
    total: 134,
    eccPerBlock: 24,
    groups: [{ count: 2, dataCodewords: 43 }],
  },
  // 6
  {
    total: 172,
    eccPerBlock: 16,
    groups: [{ count: 4, dataCodewords: 27 }],
  },
  // 7
  {
    total: 196,
    eccPerBlock: 18,
    groups: [{ count: 4, dataCodewords: 31 }],
  },
  // 8
  {
    total: 242,
    eccPerBlock: 22,
    groups: [{ count: 2, dataCodewords: 38 }, { count: 2, dataCodewords: 39 }],
  },
  // 9
  {
    total: 292,
    eccPerBlock: 22,
    groups: [{ count: 3, dataCodewords: 36 }, { count: 2, dataCodewords: 37 }],
  },
  // 10
  {
    total: 346,
    eccPerBlock: 26,
    groups: [{ count: 4, dataCodewords: 43 }, { count: 1, dataCodewords: 44 }],
  },
  // 11
  {
    total: 404,
    eccPerBlock: 30,
    groups: [{ count: 1, dataCodewords: 50 }, { count: 4, dataCodewords: 51 }],
  },
  // 12
  {
    total: 466,
    eccPerBlock: 22,
    groups: [{ count: 6, dataCodewords: 36 }, { count: 2, dataCodewords: 37 }],
  },
  // 13
  {
    total: 532,
    eccPerBlock: 22,
    groups: [{ count: 8, dataCodewords: 37 }, { count: 1, dataCodewords: 38 }],
  },
  // 14
  {
    total: 581,
    eccPerBlock: 24,
    groups: [{ count: 4, dataCodewords: 40 }, { count: 5, dataCodewords: 41 }],
  },
  // 15
  {
    total: 655,
    eccPerBlock: 24,
    groups: [{ count: 5, dataCodewords: 41 }, { count: 5, dataCodewords: 42 }],
  },
  // 16
  {
    total: 733,
    eccPerBlock: 28,
    groups: [{ count: 7, dataCodewords: 45 }, { count: 3, dataCodewords: 46 }],
  },
  // 17
  {
    total: 815,
    eccPerBlock: 28,
    groups: [{ count: 10, dataCodewords: 46 }, { count: 1, dataCodewords: 47 }],
  },
  // 18
  {
    total: 901,
    eccPerBlock: 26,
    groups: [{ count: 9, dataCodewords: 43 }, { count: 4, dataCodewords: 44 }],
  },
  // 19
  {
    total: 991,
    eccPerBlock: 26,
    groups: [{ count: 3, dataCodewords: 44 }, { count: 11, dataCodewords: 45 }],
  },
  // 20
  {
    total: 1085,
    eccPerBlock: 26,
    groups: [{ count: 3, dataCodewords: 41 }, { count: 13, dataCodewords: 42 }],
  },
];

/** The alignment-pattern centres per version, for versions 2 to 20. */
const ALIGNMENT_POSITIONS: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90],
];

// --- Encoder ---------------------------------------------------------------

export interface QrCode {
  version: number;
  size: number;
  /** `modules[y][x]` is true when the module is dark. */
  modules: boolean[][];
}

/** Builds the QR code of a text, or returns `null` when it is too long. */
export function encodeQr(text: string): QrCode | null {
  const bytes = new TextEncoder().encode(text);

  let version = 0;
  for (let v = 1; v <= VERSIONS.length; v++) {
    const capacity = VERSIONS[v - 1].groups.reduce(
      (sum, group) => sum + group.count * group.dataCodewords,
      0,
    );
    const headerBits = 4 + (v < 10 ? 8 : 16);
    if (bytes.length * 8 + headerBits <= capacity * 8) {
      version = v;
      break;
    }
  }
  if (version === 0) return null;

  const spec = VERSIONS[version - 1];
  const size = version * 4 + 17;

  // --- The function patterns and the reserved areas ---
  const modules: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );

  const setModule = (x: number, y: number, value: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = value;
    reserved[y][x] = true;
  };

  const placeFinder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const inRing =
          (dx >= 0 && dx <= 6 && (dy === 0 || dy === 6)) ||
          (dy >= 0 && dy <= 6 && (dx === 0 || dx === 6));
        const inCore = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        setModule(x, y, inRing || inCore);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(size - 7, 0);
  placeFinder(0, size - 7);

  // The timing patterns.
  for (let i = 8; i < size - 8; i++) {
    setModule(i, 6, i % 2 === 0);
    setModule(6, i, i % 2 === 0);
  }

  // The alignment patterns.
  const positions = ALIGNMENT_POSITIONS[version - 1];
  for (const ay of positions) {
    for (const ax of positions) {
      // The three patterns that overlap a finder are skipped.
      const overlapsFinder =
        (ax === 6 && ay === 6) ||
        (ax === 6 && ay === size - 7) ||
        (ax === size - 7 && ay === 6);
      if (overlapsFinder) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ring = Math.max(Math.abs(dx), Math.abs(dy));
          setModule(ax + dx, ay + dy, ring !== 1);
        }
      }
    }
  }

  // The dark module.
  setModule(8, size - 8, true);

  // The version information, for versions 7 and above.
  if (version >= 7) {
    const info = versionInfoBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((info >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setModule(a, b, bit);
      setModule(b, a, bit);
    }
  }

  // Reserve the format-information area.
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      reserved[i][8] = true;
      reserved[8][i] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[size - 1 - i][8] = true;
    reserved[8][size - 1 - i] = true;
  }

  // --- The data codewords ---
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) pushBits(byte, 8);

  const totalDataCodewords = spec.groups.reduce(
    (sum, group) => sum + group.count * group.dataCodewords,
    0,
  );

  // The terminator and the padding to a byte boundary.
  pushBits(0, Math.min(4, totalDataCodewords * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
    dataCodewords.push(byte);
  }

  // The padding bytes.
  const padding = [0xec, 0x11];
  let padIndex = 0;
  while (dataCodewords.length < totalDataCodewords) {
    dataCodewords.push(padding[padIndex % 2]);
    padIndex++;
  }

  // --- The error correction ---
  const blocks: number[][] = [];
  for (const group of spec.groups) {
    for (let i = 0; i < group.count; i++) {
      blocks.push(
        dataCodewords.splice(0, group.dataCodewords),
      );
    }
  }
  const eccBlocks = blocks.map((block) => rsEncode(block, spec.eccPerBlock));

  // The blocks are interleaved when the codewords are read back.
  const finalCodewords: number[] = [];
  const maxData = Math.max(...blocks.map((block) => block.length));
  for (let i = 0; i < maxData; i++) {
    for (const block of blocks) {
      if (i < block.length) finalCodewords.push(block[i]);
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (const block of eccBlocks) {
      finalCodewords.push(block[i]);
    }
  }

  // --- The data placement ---
  let bitIndex = 0;
  const nextBit = () => {
    if (bitIndex >= finalCodewords.length * 8) return 0;
    const bit = (finalCodewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1;
    bitIndex++;
    return bit;
  };

  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (let c = 0; c < 2; c++) {
        const x = col - c;
        if (reserved[row][x]) continue;
        modules[row][x] = nextBit() === 1;
      }
    }
    upward = !upward;
  }

  // --- The mask ---
  const maskFunctions: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestModules: boolean[][] = [];

  for (let mask = 0; mask < 8; mask++) {
    // The function patterns stay as they are; only the data modules are
    // masked.
    const candidate = modules.map((row) => row.slice());
    const fn = maskFunctions[mask];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (reserved[y][x]) continue;
        if (fn(x, y)) candidate[y][x] = !candidate[y][x];
      }
    }
    const penalty = penaltyScore(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  // --- The format information ---
  // Error-correction level M is encoded as 0b00.
  const formatData = (0b00 << 3) | bestMask;
  const format = formatBits(formatData);

  const write = (x: number, y: number, value: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    bestModules[y][x] = value;
  };

  // The first copy sits next to the top-left finder pattern.
  for (let i = 0; i <= 5; i++) {
    write(8, i, ((format >>> i) & 1) === 1);
  }
  write(8, 7, ((format >>> 6) & 1) === 1);
  write(8, 8, ((format >>> 7) & 1) === 1);
  write(7, 8, ((format >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i++) {
    write(14 - i, 8, ((format >>> i) & 1) === 1);
  }

  // The second copy is split between the left and the bottom.
  for (let i = 0; i < 8; i++) {
    write(size - 1 - i, 8, ((format >>> i) & 1) === 1);
  }
  for (let i = 8; i < 15; i++) {
    write(8, size - 15 + i, ((format >>> i) & 1) === 1);
  }

  return { version, size, modules: bestModules };
}

/**
 * The BCH-encoded format information.
 *
 * The result already includes the mask 0x5412, so the caller writes it
 * directly.
 */
function formatBits(data: number): number {
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

/** The BCH remainder of the version information. */
function versionInfoBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  }
  return (version << 12) | rem;
}

/** The penalty score of a masked candidate. */
function penaltyScore(modules: boolean[][], size: number): number {
  let score = 0;

  // The runs of five or more modules of the same colour.
  for (let y = 0; y < size; y++) {
    let run = 1;
    for (let x = 1; x < size; x++) {
      if (modules[y][x] === modules[y][x - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let x = 0; x < size; x++) {
    let run = 1;
    for (let y = 1; y < size; y++) {
      if (modules[y][x] === modules[y - 1][x]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }

  // The two-by-two blocks of the same colour.
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const value = modules[y][x];
      if (
        value === modules[y][x + 1] &&
        value === modules[y + 1][x] &&
        value === modules[y + 1][x + 1]
      ) {
        score += 3;
      }
    }
  }

  // The finder-like patterns: a dark-light-dark-dark-dark-light-dark run
  // that is followed or preceded by four light modules.
  const FINDER = [true, false, true, true, true, false, true];
  const hasFinder = (get: (i: number) => boolean, start: number) => {
    for (let i = 0; i < 7; i++) {
      if (get(start + i) !== FINDER[i]) return false;
    }
    // Four light modules on either side.
    for (let i = -4; i < 0; i++) {
      if (get(start + i)) return false;
    }
    for (let i = 7; i < 11; i++) {
      if (get(start + i)) return false;
    }
    return true;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x <= size - 7; x++) {
      if (hasFinder((i) => modules[y][i] ?? false, x)) score += 40;
    }
  }
  for (let x = 0; x < size; x++) {
    for (let y = 0; y <= size - 7; y++) {
      if (hasFinder((i) => modules[i]?.[x] ?? false, y)) score += 40;
    }
  }

  // The balance of dark and light modules.
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) dark++;
    }
  }
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}
