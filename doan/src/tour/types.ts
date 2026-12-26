/** Shared types for the tour index produced by `scripts/extract-tour-index.mjs`. */

export interface Hotspot {
  id: string;
  /** Scene name or external URL this hotspot navigates to. */
  target: string;
  title: string;
  /** Localized titles keyed by language id (vn, en, fr, de, es, zh). */
  titles?: Record<string, string>;
  /** Horizontal angle in degrees. */
  ath: number;
  /** Vertical angle in degrees. */
  atv: number;
  style: string | null;
  scale: number;
}

export interface ViewLock {
  limitview: string;
  hlookatmin: number;
  hlookatmax: number;
  vlookatmin: number;
  vlookatmax: number;
}

export interface VideoItem {
  id: string;
  label: string;
  url: string | null;
  thumbnail: string | null;
}

export interface Scene {
  name: string;
  title: string;
  label: string;
  /** Localized labels keyed by language id (vn, en, ...). */
  labels?: Record<string, string>;
  collection: string;
  parent: string | null;
  depth: number;
  thumbnail: string | null;
  lat: number | null;
  lng: number | null;
  alt: number | null;
  heading: number | null;
  group: string | null;
  view: {
    hlookat: number;
    vlookat: number;
    fov: number;
    fovmin: number;
    fovmax: number;
  };
  preview: string | null;
  cube: { url: string; multires: number[] } | null;
  hotspots: Hotspot[];
  /** Videos that belong to the scene. */
  videos: VideoItem[];
  lock: ViewLock | null;
}

export interface Group {
  id: string;
  id_group?: string;
  display: string;
  display_vn?: string;
  display_en?: string;
  thumbnail: string | null;
  child_count?: string;
  type?: string;
  level?: number;
  thumbnailArray?: string[];
  parent_group?: string;
}

/** A gallery album with its media items. */
export interface GalleryAlbum {
  id: string;
  label: string;
  parent: string | null;
  items: {
    id: string;
    label: string;
    thumbnail: string | null;
    file: string | null;
    kind: "image";
  }[];
}

/** An ordered playlist of scenes. */
export interface AutoTour {
  id: string;
  label: string;
  thumbnail: string | null;
  scenes: string[];
}

/** A marker on the 2D map. */
export interface MapMarker {
  id: string;
  scene: string | null;
  label: string;
  lat: number;
  lng: number;
}

export interface MinimapMarker {
  id: string;
  scene: string | null;
  label: string;
  x: number;
  y: number;
  map: string | null;
}

export interface MapData {
  /** Google Maps API key, or `null` when the upstream did not provide one. */
  googleMapKey: string | null;
  default: {
    zoom: string;
    lat: string;
    lng: string;
    mapTypeId: string;
  } | null;
  markers: MapMarker[];
  minimapMarkers: MinimapMarker[];
}

export interface TourIndex {
  generatedAt: string;
  site: string;
  api: string;
  idPath: string;
  languages: { id: string; label: string; flag: string }[];
  collections: { id: string; file: string }[];
  groups: Group[];
  gallery: GalleryAlbum[];
  autoTours: AutoTour[];
  map: MapData;
  scenes: Scene[];
}

/** Scene names, indexed for fast lookup (exact and lowercase). */
export function indexScenes(scenes: Scene[]): Map<string, Scene> {
  const map = new Map<string, Scene>();
  for (const scene of scenes) {
    map.set(scene.name, scene);
    const lower = scene.name.toLowerCase();
    if (!map.has(lower)) map.set(lower, scene);
  }
  return map;
}

/** Resolves a scene by exact or case-insensitive name. */
export function findScene(
  scenes: Scene[],
  name: string | null | undefined,
): Scene | null {
  if (!name) return null;
  const direct = scenes.find((s) => s.name === name);
  if (direct) return direct;
  const lower = name.toLowerCase();
  return scenes.find((s) => s.name.toLowerCase() === lower) ?? null;
}

/** Groups the scenes by their collection id. */
export function scenesByCollection(
  scenes: Scene[],
): Map<string, Scene[]> {
  const map = new Map<string, Scene[]>();
  for (const scene of scenes) {
    const list = map.get(scene.collection);
    if (list) list.push(scene);
    else map.set(scene.collection, [scene]);
  }
  return map;
}
