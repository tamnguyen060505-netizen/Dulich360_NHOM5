/**
 * Probes the upstream tile host to determine the exact tile layout.
 *
 * For every level it scans the row/column range of the face template and
 * reports which indices actually exist on the host.
 */
import https from "node:https";

const REF = "https://map3d.visithcmc.vn/";
const agent = new https.Agent({ keepAlive: true, maxSockets: 24 });

function head(url) {
  return new Promise((resolve) => {
    const req = https.request(
      url,
      { method: "HEAD", agent, headers: { Referer: REF } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", () => resolve(0));
    req.setTimeout(15000, () => {
      req.destroy();
      resolve(0);
    });
    req.end();
  });
}

const pad = (n) => String(n).padStart(2, "0");

async function scanRow(face, level, base, v) {
  const row = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      head(
        `${base}/${face}/l${level}/${pad(v)}/l${level}_${face}_${pad(v)}_${pad(i)}.jpg`,
      ),
    ),
  );
  return row.map((s, i) => (s === 200 ? i : -1)).filter((i) => i >= 0);
}

const base = process.argv[2];
const multires = process.argv[3].split(",").map(Number);

for (const level of [1, 2, 3, 4]) {
  if (!multires[level]) break;
  const rows = [];
  for (let v = 0; v <= 16; v++) {
    const cols = await scanRow("f", level, base, v);
    if (cols.length === 0) {
      if (v > 0) break;
      continue;
    }
    rows.push({ v, cols });
  }
  const edge = multires[level];
  console.log(
    `level=${level} edge=${edge} floor(edge/512)+1=${Math.floor(edge / 512) + 1} rows=[${rows
      .map((r) => r.v)
      .join(",")}] cols=[${rows[0]?.cols.join(",") ?? ""}]`,
  );
  if (rows.length === 0) break;
}

agent.destroy();
