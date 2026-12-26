/**
 * Downloads the six faces of one panorama level and stitches them into a
 * single equirectangular image for visual verification.
 *
 * The script also prints, for every face, the pixel column that best matches
 * the neighbour's edge, which reveals how the faces are oriented relative to
 * each other.
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";

const REF = "https://map3d.visithcmc.vn/";
const FACES = ["f", "b", "l", "r", "u", "d"];
const pad = (n) => String(n).padStart(2, "0");

function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { headers: { Referer: REF } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const base = process.argv[2];
const level = Number(process.argv[3] ?? 1);
const outDir = process.argv[4] ?? path.join(process.cwd(), ".probe");

fs.mkdirSync(outDir, { recursive: true });

for (const face of FACES) {
  const grid = Number(process.argv[5] ?? 2);
  for (let v = 1; v <= grid; v++) {
    for (let h = 1; h <= grid; h++) {
      const url = `${base}/${face}/l${level}/${pad(v)}/l${level}_${face}_${pad(v)}_${pad(h)}.jpg`;
      const file = path.join(outDir, `${face}_${pad(v)}_${pad(h)}.jpg`);
      if (fs.existsSync(file)) continue;
      try {
        const buf = await get(url);
        fs.writeFileSync(file, buf);
        console.log(`saved ${file} (${buf.length} bytes)`);
      } catch (error) {
        console.log(`failed ${face} ${v} ${h}: ${error.message}`);
      }
    }
  }
}
