/**
 * Hardened tile proxy.
 *
 * Forwards GET/HEAD tile image requests for the allowlisted bucket prefix
 * with the required upstream Referer, caps response sizes while streaming,
 * enforces strict path & Content-Type validation, and writes cache entries
 * atomically via temp-file rename.
 */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { dirname, join, posix, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = resolve(HERE, "..", ".tile-cache");
const UPSTREAM = "https://s3.hcm-1.cloud.cmctelecom.vn";
const REFERER = "https://map3d.visithcmc.vn/";
const ALLOWED_PREFIX = "/starglobal-3d/";

const PORT = Number(process.env.PORT ?? 8787);
const MAX_CACHE_BYTES = 512 * 1024 * 1024;
const MAX_OBJECT_BYTES = 10 * 1024 * 1024; // 10 MB per image
const UPSTREAM_TIMEOUT_MS = 15_000;
const cacheEntries = new Map();
let cacheBytes = 0;
let cacheIndexPromise = null;
let cacheWriteQueue = Promise.resolve();

const CONTENT_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const extname = (path) => {
  const index = path.lastIndexOf(".");
  return index < 0 ? "" : path.slice(index).toLowerCase();
};

const cachePathFor = (path) =>
  join(CACHE_DIR, createHash("sha256").update(path).digest("hex"));

function validateUpstreamTarget(rawPath) {
  if (!rawPath.startsWith("/tile/")) return null;
  const sub = rawPath.slice("/tile".length);
  // Reject query/fragment/percent/backslash/control characters after decoding.
  if (/[?#%\\\x00-\x1f\x7f]/.test(sub)) return null;
  const normalized = posix.normalize(sub);
  if (!normalized.startsWith(ALLOWED_PREFIX)) return null;
  const ext = extname(normalized);
  if (!Object.prototype.hasOwnProperty.call(CONTENT_TYPES, ext)) return null;

  const encodedPath = normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  let upstreamUrl;
  try {
    upstreamUrl = new URL(encodedPath, UPSTREAM);
  } catch {
    return null;
  }
  if (
    upstreamUrl.origin !== UPSTREAM ||
    upstreamUrl.search !== "" ||
    upstreamUrl.hash !== ""
  ) {
    return null;
  }
  return {
    cacheKey: normalized,
    upstreamUrl: upstreamUrl.href,
    contentType: CONTENT_TYPES[ext],
  };
}

const ALLOWED_ORIGINS = new Set(
  (
    process.env.ALLOWED_ORIGIN ??
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

function corsHeaders(request) {
  const origin = request.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      Vary: "Origin",
    };
  }
  return { Vary: "Origin" };
}

function isValidImageSignature(buffer, contentType) {
  if (!buffer || buffer.byteLength < 12) return false;
  if (contentType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (contentType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (contentType === "image/webp") {
    return (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    );
  }
  return false;
}

function isAllowedUpstreamContentType(headerValue) {
  if (!headerValue) return false;
  const mime = headerValue.split(";")[0].trim().toLowerCase();
  return (
    mime === "image/jpeg" ||
    mime === "image/png" ||
    mime === "image/webp" ||
    mime === "application/octet-stream"
  );
}

async function ensureCacheIndex() {
  if (!cacheIndexPromise) {
    cacheIndexPromise = (async () => {
      await mkdir(CACHE_DIR, { recursive: true });
      const files = await readdir(CACHE_DIR);
      const entries = [];
      for (const name of files) {
        if (name.endsWith(".tmp")) {
          await unlink(join(CACHE_DIR, name)).catch(() => {});
          continue;
        }
        const file = join(CACHE_DIR, name);
        try {
          const info = await stat(file);
          if (info.isFile()) {
            entries.push({
              file,
              size: info.size,
              accessed: info.atimeMs || info.mtimeMs,
            });
          }
        } catch {
          // Ignore files that disappear while building the index.
        }
      }
      entries.sort((a, b) => a.accessed - b.accessed);
      for (const { file, size } of entries) {
        cacheEntries.set(file, size);
        cacheBytes += size;
      }
      while (cacheBytes > MAX_CACHE_BYTES) {
        if (!(await evictOldestCacheFile())) break;
      }
    })();
  }
  await cacheIndexPromise;
}

async function evictOldestCacheFile() {
  const oldest = cacheEntries.keys().next();
  if (oldest.done) return false;
  const size = cacheEntries.get(oldest.value) ?? 0;
  try {
    await unlink(oldest.value);
  } catch (error) {
    if (error.code !== "ENOENT") return false;
  }
  cacheEntries.delete(oldest.value);
  cacheBytes -= size;
  return true;
}

function touchCacheFile(file, size) {
  const previousSize = cacheEntries.get(file);
  if (previousSize !== undefined) {
    cacheEntries.delete(file);
    cacheBytes -= previousSize;
  }
  cacheEntries.set(file, size);
  cacheBytes += size;
}

async function serveFromCache(cacheKey, contentType, method, request, response) {
  const file = cachePathFor(cacheKey);
  let info;
  try {
    await ensureCacheIndex();
    info = await stat(file);
    if (!info.isFile()) return false;
  } catch {
    return false;
  }
  touchCacheFile(file, info.size);
  if (response.destroyed) return true;
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": info.size,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    ...corsHeaders(request),
    "X-Tile-Cache": "hit",
  });
  if (method === "HEAD") {
    response.end();
    return true;
  }
  try {
    await pipeline(createReadStream(file), response);
  } catch {
    if (!response.destroyed) response.destroy();
  }
  return true;
}

async function store(file, buffer) {
  await ensureCacheIndex();
  const write = cacheWriteQueue.then(async () => {
    const previousSize = cacheEntries.get(file);
    if (previousSize !== undefined) {
      cacheEntries.delete(file);
      cacheBytes -= previousSize;
    }
    while (cacheBytes + buffer.byteLength > MAX_CACHE_BYTES) {
      if (!(await evictOldestCacheFile())) return;
    }
    const tmpFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmpFile, buffer);
      await rename(tmpFile, file);
    } catch (error) {
      await unlink(tmpFile).catch(() => {});
      throw error;
    }
    cacheEntries.set(file, buffer.byteLength);
    cacheBytes += buffer.byteLength;
  });
  cacheWriteQueue = write.catch(() => {});
  await write;
}

async function readBoundedBuffer(upstreamResponse, limitBytes) {
  const declared = Number(upstreamResponse.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limitBytes) {
    await upstreamResponse.body?.cancel().catch(() => {});
    return null;
  }
  if (!upstreamResponse.body) return Buffer.alloc(0);
  const chunks = [];
  let total = 0;
  for await (const chunk of upstreamResponse.body) {
    total += chunk.byteLength;
    if (total > limitBytes) {
      await upstreamResponse.body.cancel().catch(() => {});
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

const server = http.createServer(async (request, response) => {
  const method = request.method ?? "GET";
  const cors = corsHeaders(request);

  if (method === "OPTIONS") {
    response.writeHead(204, {
      ...cors,
      "Access-Control-Allow-Methods": "GET,HEAD,OPTIONS",
      "Access-Control-Allow-Headers": "Accept",
    });
    response.end();
    return;
  }

  if (method !== "GET" && method !== "HEAD") {
    response.writeHead(405, {
      ...cors,
      Allow: "GET, HEAD, OPTIONS",
    });
    response.end("method not allowed");
    return;
  }

  let decodedPath;
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400, {
      ...cors,
      "Cache-Control": "no-store",
    });
    response.end("malformed tile path");
    return;
  }

  const target = validateUpstreamTarget(decodedPath);
  if (!target) {
    response.writeHead(403, {
      ...cors,
      "Cache-Control": "no-store",
    });
    response.end("forbidden");
    return;
  }

  if (
    await serveFromCache(
      target.cacheKey,
      target.contentType,
      method,
      request,
      response,
    )
  ) {
    return;
  }

  try {
    const upstream = await fetch(target.upstreamUrl, {
      method: method === "HEAD" ? "HEAD" : "GET",
      headers: { Referer: REFERER },
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel().catch(() => {});
      response.writeHead(upstream.status, {
        ...cors,
        "Cache-Control": "no-store",
      });
      response.end();
      return;
    }

    if (!isAllowedUpstreamContentType(upstream.headers.get("content-type"))) {
      await upstream.body?.cancel().catch(() => {});
      response.writeHead(502, {
        ...cors,
        "Cache-Control": "no-store",
      });
      response.end("invalid upstream content type");
      return;
    }

    if (method === "HEAD") {
      await upstream.body?.cancel().catch(() => {});
      const len = upstream.headers.get("content-length");
      response.writeHead(200, {
        "Content-Type": target.contentType,
        ...(len ? { "Content-Length": len } : {}),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        ...cors,
      });
      response.end();
      return;
    }

    const buffer = await readBoundedBuffer(upstream, MAX_OBJECT_BYTES);
    if (!buffer) {
      response.writeHead(502, { ...cors, "Cache-Control": "no-store" });
      response.end("upstream object too large");
      return;
    }

    if (!isValidImageSignature(buffer, target.contentType)) {
      response.writeHead(502, { ...cors, "Cache-Control": "no-store" });
      response.end("invalid image payload");
      return;
    }

    await store(cachePathFor(target.cacheKey), buffer).catch(() => {});

    response.writeHead(200, {
      "Content-Type": target.contentType,
      "Content-Length": buffer.byteLength,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ...cors,
    });
    response.end(buffer);
  } catch {
    if (!response.headersSent) {
      response.writeHead(502, { ...cors, "Cache-Control": "no-store" });
      response.end("upstream fetch failed");
    }
  }
});

server.requestTimeout = 20_000;
server.headersTimeout = 10_000;

server.listen(PORT, "127.0.0.1", () => {
  console.log(`tile proxy listening on http://127.0.0.1:${PORT}`);
});
