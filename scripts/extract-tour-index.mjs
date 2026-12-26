/**
 * Extracts a static tour index from the upstream source.
 *
 * The upstream site is a krpano tour: `tour.xml` includes per-collection XML
 * files, and every `<scene>` carries its cube tile template, default view and
 * thumbnail. The PHP API adds hotspots, group membership, view locks,
 * gallery material, videos, auto tours and map markers.
 *
 * This script merges both layers into one JSON document that the app can load
 * without touching the upstream origin at runtime. Every API call is
 * optional: a failing endpoint only removes that section, so the tour stays
 * usable offline.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, "..", "public", "data");

const SITE = "https://map3d.visithcmc.vn";
const API = "https://sanpham.starglobal3d.vn/managements/user_FE/theme/api";
const REFERER = `${SITE}/`;
const ID_PATH = "20250624";

/**
 * XML includes that hold `<scene>` definitions, in load order.
 *
 * `map3d.visithcmc.vn/tour_xml/*.xml` are thin stubs; the real scene bodies
 * live under the content host and are reached through `tour_view.xml`.
 */
const CONTENT = "https://sanpham.starglobal3d.com/smart-tourism-3d/sdl-tphcm";

const COLLECTIONS = [
  { id: "home", file: `${SITE}/tour_xml/tour_viewhome_linhvuc.xml` },
  { id: "wards", file: `${SITE}/tour_xml/tour_viewhome_phuong.xml` },
  { id: "gd4", file: `${CONTENT}/tour_xml/gd4/tour.xml` },
  { id: "gd3", file: `${CONTENT}/tour_xml/gd3/tour.xml` },
  { id: "gd1", file: `${CONTENT}/tour_xml/tour-gd1.xml` },
  { id: "heritage", file: `${CONTENT}/tour_xml/tour-hoi-cho-trien-lam.xml` },
  { id: "museums", file: `${CONTENT}/tour_xml/tour-bao-tang.xml` },
  { id: "landmarks", file: `${CONTENT}/tour_xml/tour-di-tich.xml` },
  { id: "religious", file: `${CONTENT}/tour_xml/tour-cong-trinh-ton-giao.xml` },
  { id: "architecture", file: `${CONTENT}/tour_xml/tour-kien-truc-du-lich.xml` },
  { id: "architecture2", file: `${CONTENT}/tour_xml/tour-kien-truc-du-lich-2.xml` },
  { id: "hotels", file: `${CONTENT}/tour_xml/tour-KS-TTHN.xml` },
  { id: "ao-dai", file: `${CONTENT}/tour_xml/le-hoi-ao-dai-2025/tour.xml` },
];

const REMOTE = [
  {
    id: "metro",
    file: "https://sanpham.starglobal3d.com/smart-city-3d/tuyen-metro-so-1/tour_xml/tour.xml",
  },
  {
    id: "baria",
    file: "https://sanpham.starglobal3d.com/smart-tourism-3d/du-lich-lien-ket-vung-dong-nam-bo/tour_xml/tour-baria-vungtau.xml",
  },
  {
    id: "binhduong",
    file: "https://sanpham.starglobal3d.com/smart-tourism-3d/du-lich-lien-ket-vung-dong-nam-bo/tour_xml/tour-binh-duong.xml",
  },
  {
    id: "heritage",
    file: "https://sanpham.starglobal3d.com/smart-heritage-3d/uy-ban-nhan-dan-tphcm/tour_xml/tour.xml",
  },
];

const fetchText = async (url, referer = REFERER) => {
  const res = await fetch(url, { headers: { Referer: referer } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
};

const fetchJson = async (url) => {
  const res = await fetch(url, { headers: { Referer: REFERER } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};

/** Runs an API call and returns the fallback when it fails. */
const tryJson = async (url, fallback) => {
  try {
    return await fetchJson(url);
  } catch (error) {
    console.warn(`${url}: ${error.message}`);
    return fallback;
  }
};

/**
 * Runs an API call that answers with plain text.
 *
 * The Google Maps key endpoint returns the key as a bare string rather than
 * as JSON.
 */
const tryText = async (url, fallback) => {
  try {
    const res = await fetch(url, { headers: { Referer: REFERER } });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const text = (await res.text()).trim();
    return text || fallback;
  } catch (error) {
    console.warn(`${url}: ${error.message}`);
    return fallback;
  }
};

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`${name}="([^"]*)"`));
  return m ? m[1] : undefined;
};

const decodeEntities = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * Extracts `<scene>` blocks.
 *
 * Scenes nest: a group scene contains child scenes, so a flat regex would cut
 * at the first closing tag. This walks the tag stream and keeps a stack, which
 * also lets a child inherit its parent's collection.
 */
function parseScenes(xml) {
  const scenes = [];
  const tagRe = /<(\/?)(scene)\b([^>]*?)(\/?)>/g;
  const stack = [];
  let match;

  while ((match = tagRe.exec(xml)) !== null) {
    const [, closing, , attrs, selfClosing] = match;
    if (closing) {
      stack.pop();
      continue;
    }
    const name = attr(attrs, "name");
    if (!name) {
      if (!selfClosing) stack.push(null);
      continue;
    }
    const parent = [...stack].reverse().find(Boolean);
    scenes.push({
      name,
      title: decodeEntities(attr(attrs, "title") ?? name),
      thumbnail: attr(attrs, "thumburl"),
      lat: attr(attrs, "lat") ? Number(attr(attrs, "lat")) : null,
      lng: attr(attrs, "lng") ? Number(attr(attrs, "lng")) : null,
      alt: attr(attrs, "alt") ? Number(attr(attrs, "alt")) : null,
      heading: attr(attrs, "heading") ? Number(attr(attrs, "heading")) : null,
      parent: parent?.name ?? null,
      depth: stack.filter(Boolean).length,
    });
    if (!selfClosing) stack.push({ name });
  }

  // Second pass: pair each scene with its `<view>`, `<preview>` and `<cube>`.
  const bodyRe = /<scene\b([^>]*\bname="([^"]+)"[^>]*)>([\s\S]*?)<\/scene>/g;
  const bodies = new Map();
  let bodyMatch;
  while ((bodyMatch = bodyRe.exec(xml)) !== null) {
    const [, , name, body] = bodyMatch;
    if (!bodies.has(name)) bodies.set(name, body);
  }

  for (const scene of scenes) {
    const body = bodies.get(scene.name) ?? "";
    const viewTag = body.match(/<view\b([^>]*?)\/?>/);
    const view = viewTag ? viewTag[1] : "";
    const cubeMatch = body.match(/<cube\s+url="([^"]+)"\s+multires="([^"]+)"/);
    const previewMatch = body.match(/<preview\s+url="([^"]+)"/);

    scene.view = {
      hlookat: Number(attr(view, "hlookat") ?? 0),
      vlookat: Number(attr(view, "vlookat") ?? 0),
      fov: Number(attr(view, "fov") ?? 100),
      fovmin: Number(attr(view, "fovmin") ?? 70),
      fovmax: Number(attr(view, "fovmax") ?? 140),
    };
    scene.preview = previewMatch ? previewMatch[1] : null;
    scene.cube = cubeMatch
      ? { url: cubeMatch[1], multires: cubeMatch[2].split(",").map(Number) }
      : null;
  }

  return scenes;
}

/**
 * Flattens the gallery tree.
 *
 * The API returns categories whose children carry the media objects, and the
 * children can nest further. This walks the tree and produces one flat list
 * of albums, each with its media items.
 */
function flattenGallery(nodes, parentLabel = null) {
  const albums = [];
  for (const node of nodes ?? []) {
    const label =
      node.displayname_vn || node.displayname_en || node.name || node.id;
    const objects = node.objects ?? [];
    if (objects.length > 0) {
      albums.push({
        id: node.id,
        label,
        parent: parentLabel,
        items: objects.map((object) => ({
          id: object.id,
          label: object.name ?? object.description ?? label,
          thumbnail: object.thumbnail ?? object.file ?? null,
          file: object.file ?? object.thumbnail ?? null,
          kind: "image",
        })),
      });
    }
    albums.push(...flattenGallery(node.children, label));
  }
  return albums;
}

/** Turns the video index into a per-scene list. */
function flattenVideos(raw) {
  const perScene = {};
  for (const [scene, videos] of Object.entries(raw ?? {})) {
    if (!Array.isArray(videos) || videos.length === 0) continue;
    perScene[scene] = videos.map((video) => ({
      id: video.UUID,
      label: video.displayname_vn || video.displayname || video.UUID,
      url: video.URL ?? null,
      thumbnail: video.thumbnail ?? null,
    }));
  }
  return perScene;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  const entries = [
    ...COLLECTIONS.map((c) => ({ ...c, file: c.file })),
    ...REMOTE,
  ];

  const all = [];
  for (const entry of entries) {
    try {
      const xml = await fetchText(entry.file);
      const scenes = parseScenes(xml);
      for (const scene of scenes) {
        scene.collection = entry.id;
        all.push(scene);
      }
      console.log(`${entry.id}: ${scenes.length} scenes`);
    } catch (error) {
      console.warn(`${entry.id}: ${error.message}`);
    }
  }

  // Deduplicate by scene name; first definition wins.
  const unique = new Map();
  for (const scene of all) {
    if (!unique.has(scene.name)) unique.set(scene.name, scene);
  }
  const scenes = [...unique.values()];

  const apiBase = API;

  const apiScenesVn = await tryJson(
    `${apiBase}/audio_group/get/get_list_scenes.php?id=${ID_PATH}&language=vn`,
    {},
  );
  const apiScenesEn = await tryJson(
    `${apiBase}/audio_group/get/get_list_scenes.php?id=${ID_PATH}&language=en`,
    {},
  );

  const groups = await tryJson(
    `${apiBase}/group_view/get/get_all_group_parent_limit.php?id=${ID_PATH}&language=vn`,
    [],
  );

  const languages = await tryJson(
    `${apiBase}/audio_group/get/get_languages.php?id=${ID_PATH}`,
    [],
  );

  // Gallery: the categories tree holds the albums and their media.
  const galleryRoot = await tryJson(
    `${apiBase}/gallery/get/get_photos.php?id=${ID_PATH}&language=vn`,
    [],
  );
  const galleryAlbums = flattenGallery(
    Array.isArray(galleryRoot) ? galleryRoot : [galleryRoot],
  );

  // Videos are keyed by the scene they belong to.
  const videos = flattenVideos(
    await tryJson(`${apiBase}/video/get/get_videos.php?id=${ID_PATH}&language=vn`, {}),
  );

  // Auto tours are ordered playlists of scenes.
  const autoTours = await tryJson(
    `${apiBase}/autotour/get/get_autotours.php?id=${ID_PATH}&language=vn`,
    [],
  );

  // Map markers and the Google Maps configuration drive the 2D map.
  const mapMarkers = await tryJson(
    `${apiBase}/google_map/get/get_markers_google_map.php?id=${ID_PATH}`,
    [],
  );
  const googleMap = await tryJson(
    `${apiBase}/google_map/get/get_googlemap_default.php?id=${ID_PATH}`,
    [],
  );
  const googleMapKey = await tryText(
    `${apiBase}/google_map/get/get_google_api_key.php?id=${ID_PATH}`,
    null,
  );
  const minimapMarkers = await tryJson(
    `${apiBase}/minimap/get/get_markers.php?id=${ID_PATH}`,
    [],
  );

  // Merge the API layer: hotspots, group and lock limits per scene (case-insensitive).
  const apiByLower = new Map();
  const apiEnByLower = new Map();
  for (const [name, scene] of Object.entries(apiScenesEn)) {
    apiEnByLower.set(name.toLowerCase(), scene);
  }
  const hotspotsByScene = new Map();
  for (const [name, scene] of Object.entries(apiScenesVn)) {
    const lower = name.toLowerCase();
    apiByLower.set(lower, scene);
    const hotspots = [];
    for (const hotspot of Object.values(scene.hotspots ?? {})) {
      const titles = {};
      if (hotspot.displayname_vn) titles.vn = hotspot.displayname_vn;
      if (hotspot.displayname_en) titles.en = hotspot.displayname_en;
      if (hotspot.displayname_fr) titles.fr = hotspot.displayname_fr;
      if (hotspot.displayname_de) titles.de = hotspot.displayname_de;
      if (hotspot.displayname_es) titles.es = hotspot.displayname_es;
      if (hotspot.displayname_zh) titles.zh = hotspot.displayname_zh;
      hotspots.push({
        id: hotspot.UUID,
        target: hotspot.Link,
        title: hotspot.displayname_vn || hotspot.displayname_en || "",
        titles,
        ath: Number(hotspot.ath ?? 0),
        atv: Number(hotspot.atv ?? 0),
        style: hotspot.style ?? null,
        scale: Number(hotspot.scale ?? 0),
      });
    }
    hotspotsByScene.set(lower, hotspots);
  }

  const videosByLower = new Map();
  for (const [k, v] of Object.entries(videos)) {
    videosByLower.set(k.toLowerCase(), v);
  }

  const enriched = scenes.map((scene) => {
    const lower = scene.name.toLowerCase();
    const api = apiByLower.get(lower) ?? apiEnByLower.get(lower);
    const apiEn = apiEnByLower.get(lower);
    const labelVn = api?.name ?? scene.title;
    const labelEn = apiEn?.name ?? labelVn;
    return {
      ...scene,
      group: api?.scene_group ?? null,
      label: labelVn,
      labels: {
        vn: labelVn,
        en: labelEn,
      },
      hotspots: hotspotsByScene.get(lower) ?? [],
      videos: videosByLower.get(lower) ?? [],
      lock: api?.scene_lock && !Array.isArray(api.scene_lock)
        ? {
            limitview: api.scene_lock.limitview,
            hlookatmin: Number(api.scene_lock.hlookatmin ?? -180),
            hlookatmax: Number(api.scene_lock.hlookatmax ?? 180),
            vlookatmin: Number(api.scene_lock.vlookatmin ?? -25),
            vlookatmax: Number(api.scene_lock.vlookatmax ?? 90),
          }
        : null,
    };
  });

  const index = {
    generatedAt: new Date().toISOString(),
    site: SITE,
    api: apiBase,
    idPath: ID_PATH,
    languages: Array.isArray(languages)
      ? languages.map((l) => ({ id: l.id, label: l.display_name, flag: l.image }))
      : [],
    collections: entries.map((e) => ({ id: e.id, file: e.file })),
    groups: Array.isArray(groups) ? groups : (groups?.data ?? []),
    gallery: galleryAlbums,
    autoTours: (Array.isArray(autoTours) ? autoTours : []).map((tour) => {
      const rawScenes = (tour.list_scenes ?? [])
        .map((entry) => entry.scene)
        .filter(Boolean);
      const scenesList = rawScenes.filter(
        (scene, idx) => idx === 0 || scene !== rawScenes[idx - 1],
      );
      return {
        id: tour.id,
        label: tour.name ?? tour.id,
        thumbnail: tour.thumbnail ?? null,
        scenes: scenesList,
      };
    }),
    map: {
      googleMapKey: googleMapKey ?? null,
      default: Array.isArray(googleMap) ? googleMap[0] ?? null : null,
      markers: (Array.isArray(mapMarkers) ? mapMarkers : []).map((marker) => ({
        id: marker.UUID_google_map ?? marker.id,
        scene: marker.google_map_scene ?? null,
        label:
          marker.google_map_title || marker.title_en || marker.title_vn || "",
        lat: Number(marker.google_map_lat ?? 0),
        lng: Number(marker.google_map_long ?? 0),
      })),
      minimapMarkers: (Array.isArray(minimapMarkers)
        ? minimapMarkers
        : []
      ).map((marker) => ({
        id: marker.id,
        scene: marker.dest ?? null,
        label: marker.display_vn || marker.name || "",
        x: Number(marker.x ?? 0),
        y: Number(marker.y ?? 0),
        map: marker.parent ?? null,
      })),
    },
    scenes: enriched,
  };

  await writeFile(
    resolve(OUT_DIR, "tour-index.json"),
    JSON.stringify(index),
    "utf8",
  );
  console.log(
    `wrote ${enriched.length} scenes, ${index.gallery.length} albums, ` +
      `${index.autoTours.length} auto tours, ${index.map.markers.length} map markers`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
