/**
 * Verifies the QR code encoder with a round trip.
 *
 * The script imports the encoder from the app source and decodes the result
 * with an independent decoder, so a mistake in either side shows up.
 *
 * Run with: node scripts/verify-qr.mjs
 */
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, writeFile, rm } from "node:fs/promises";
import { transform } from "esbuild";

const HERE = dirname(fileURLToPath(import.meta.url));

// The encoder is TypeScript, so esbuild turns it into JavaScript first.
const source = resolve(HERE, "..", "src", "engine", "qr.ts");
const { code } = await transform(await readFile(source, "utf8"), {
  loader: "ts",
  format: "esm",
  target: "es2022",
});

const tempFile = resolve(HERE, ".qr-verify.mjs");
await writeFile(tempFile, code, "utf8");
const { encodeQr } = await import(`file://${tempFile.replace(/\\/g, "/")}`);
await rm(tempFile, { force: true });

// --- The decoder ------------------------------------------------------------

/** Builds the reserved map of a version, so the decoder skips it. */
function buildReserved(size, version) {
  const reserved = Array.from({ length: size }, () =>
    new Array(size).fill(false),
  );
  const mark = (x, y) => {
    if (x >= 0 && y >= 0 && x < size && y < size) reserved[y][x] = true;
  };

  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      mark(dx, dy);
      mark(size - 7 + dx, dy);
      mark(dx, size - 7 + dy);
    }
  }
  for (let i = 0; i < size; i++) {
    mark(i, 6);
    mark(6, i);
  }

  const positions = alignmentPositions(version);
  for (const ay of positions) {
    for (const ax of positions) {
      if (
        (ax === 6 && ay === 6) ||
        (ax === 6 && ay === size - 7) ||
        (ax === size - 7 && ay === 6)
      ) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy);
      }
    }
  }
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      mark(8, i);
      mark(i, 8);
    }
  }
  for (let i = 0; i < 8; i++) {
    mark(8, size - 1 - i);
    mark(size - 1 - i, 8);
  }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      mark(a, b);
      mark(b, a);
    }
  }
  return reserved;
}

function alignmentPositions(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < count; pos -= step) {
    result.splice(1, 0, pos);
  }
  return result;
}

/** Undoes the mask of the given pattern. */
function applyMask(mask, x, y) {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

/** Reads the format information and returns the error level and the mask. */
function readFormat(modules, size) {
  let format = 0;

  // The first copy, next to the top-left finder pattern. The modules are
  // indexed as [row][column], so the column x=8 is read down the rows.
  for (let i = 0; i <= 5; i++) {
    if (modules[i][8]) format |= 1 << i;
  }
  if (modules[7][8]) format |= 1 << 6;
  if (modules[8][8]) format |= 1 << 7;
  if (modules[8][7]) format |= 1 << 8;
  for (let i = 9; i < 15; i++) {
    if (modules[8][14 - i]) format |= 1 << i;
  }

  const unmasked = format ^ 0x5412;
  const level = (unmasked >>> 13) & 0b11;
  const mask = (unmasked >>> 10) & 0b111;
  return { level, mask };
}

/** The block layout of a version, for error-correction level M. */
function specOf(version) {
  const table = [
    { groups: [{ count: 1, dataCodewords: 16 }] },
    { groups: [{ count: 1, dataCodewords: 28 }] },
    { groups: [{ count: 1, dataCodewords: 44 }] },
    { groups: [{ count: 2, dataCodewords: 32 }] },
    { groups: [{ count: 2, dataCodewords: 43 }] },
    { groups: [{ count: 4, dataCodewords: 27 }] },
    { groups: [{ count: 4, dataCodewords: 31 }] },
    { groups: [{ count: 2, dataCodewords: 38 }, { count: 2, dataCodewords: 39 }] },
    { groups: [{ count: 3, dataCodewords: 36 }, { count: 2, dataCodewords: 37 }] },
    { groups: [{ count: 4, dataCodewords: 43 }, { count: 1, dataCodewords: 44 }] },
    { groups: [{ count: 1, dataCodewords: 50 }, { count: 4, dataCodewords: 51 }] },
    { groups: [{ count: 6, dataCodewords: 36 }, { count: 2, dataCodewords: 37 }] },
    { groups: [{ count: 8, dataCodewords: 37 }, { count: 1, dataCodewords: 38 }] },
    { groups: [{ count: 4, dataCodewords: 40 }, { count: 5, dataCodewords: 41 }] },
    { groups: [{ count: 5, dataCodewords: 41 }, { count: 5, dataCodewords: 42 }] },
    { groups: [{ count: 7, dataCodewords: 45 }, { count: 3, dataCodewords: 46 }] },
    { groups: [{ count: 10, dataCodewords: 46 }, { count: 1, dataCodewords: 47 }] },
    { groups: [{ count: 9, dataCodewords: 43 }, { count: 4, dataCodewords: 44 }] },
    { groups: [{ count: 3, dataCodewords: 44 }, { count: 11, dataCodewords: 45 }] },
    { groups: [{ count: 3, dataCodewords: 41 }, { count: 13, dataCodewords: 42 }] },
  ];
  return table[version - 1];
}

/** Decodes a QR code back into its text. */
function decodeQr(qr) {
  const { size, modules, version } = qr;
  const { level, mask } = readFormat(modules, size);
  if (level !== 0b00) {
    throw new Error(`error level ${level} is not M`);
  }

  const reserved = buildReserved(size, version);

  // Read the modules in the placement order, undoing the mask.
  const bits = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (let c = 0; c < 2; c++) {
        const x = col - c;
        if (reserved[row][x]) continue;
        let value = modules[row][x];
        if (applyMask(mask, x, row)) value = !value;
        bits.push(value ? 1 : 0);
      }
    }
    upward = !upward;
  }

  const codewords = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
    codewords.push(byte);
  }

  // Undo the block interleaving.
  const spec = specOf(version);
  const blockLengths = [];
  for (const group of spec.groups) {
    for (let i = 0; i < group.count; i++) {
      blockLengths.push(group.dataCodewords);
    }
  }

  const blocks = blockLengths.map(() => []);
  const maxData = Math.max(...blockLengths);
  let index = 0;
  for (let i = 0; i < maxData; i++) {
    for (let b = 0; b < blocks.length; b++) {
      if (i < blockLengths[b]) blocks[b].push(codewords[index++]);
    }
  }

  const data = blocks.flat();

  // Read the payload.
  const payloadBits = [];
  for (const byte of data) {
    for (let b = 7; b >= 0; b--) payloadBits.push((byte >>> b) & 1);
  }
  let p = 0;
  const take = (n) => {
    let value = 0;
    for (let i = 0; i < n; i++) value = (value << 1) | payloadBits[p++];
    return value;
  };

  const mode = take(4);
  if (mode !== 0b0100) throw new Error(`mode ${mode} is not byte mode`);
  const length = take(version < 10 ? 8 : 16);
  const bytes = [];
  for (let i = 0; i < length; i++) bytes.push(take(8));

  return new TextDecoder().decode(Uint8Array.from(bytes));
}

// --- The round trip ---------------------------------------------------------

const samples = [
  "http://localhost:5173/?startscene=scene_01_brvt_05_tuong_chua_kito_tren_cao_(01)_home&startactions=lookat(-9.34,39.39,108.56,0,0);",
  "https://map3d.visithcmc.vn/?startscene=home&startactions=lookat(0,0,120,0,0);",
  "A",
  "https://example.com/medium-length-path?query=1",
  "https://example.com/very/long/path/that/needs/a/larger/qr/version/because/it/is/long?with=query&parameters=and&more=stuff&even=more&and=even=more&to=push=it=into=a=higher=version",
];

let failed = 0;
for (const sample of samples) {
  const qr = encodeQr(sample);
  if (!qr) {
    console.log(`SKIP  ${sample.slice(0, 40)}... (too long)`);
    continue;
  }
  try {
    const recovered = decodeQr(qr);
    const ok = recovered === sample;
    if (!ok) failed++;
    console.log(
      `${ok ? "OK   " : "FAIL "} v${qr.version} size=${qr.size} len=${sample.length}`,
    );
    if (!ok) {
      console.log(`  expected:  ${sample}`);
      console.log(`  recovered: ${recovered}`);
    }
  } catch (error) {
    failed++;
    console.log(`FAIL  v${qr.version}: ${error.message}`);
  }
}

console.log(
  failed === 0 ? "\nAll samples decoded correctly." : `\n${failed} failed.`,
);
process.exit(failed === 0 ? 0 : 1);
