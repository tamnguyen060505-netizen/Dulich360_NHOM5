/**
 * Internationalization dictionary and Vietnamese diacritic-insensitive search helpers.
 *
 * Covers all 6 languages exposed by the tour index (`vn`, `en`, `fr`, `es`, `de`, `zh`).
 */
import type { Scene } from "./types";

export type LanguageCode = "vn" | "en" | "fr" | "es" | "de" | "zh";

export interface UiStrings {
  brandTitle: string;
  explore: string;
  mainNavigation: string;
  language: string;
  close: string;
  gyro: string;
  gyroActive: string;
  gyroDenied: string;
  fallbackError: string;
  loadError: string;
  webglErrorTitle: string;
  webglErrorBody: string;
  search: string;
  map: string;
  gallery: string;
  autotour: string;
  share: string;
  categories: string;
  recent: string;
  recentEmpty: string;
  allCollections: string;
  searchPlaceholder: string;
  searchShortcut: string;
  noResults: string;
  resultsCount: (count: number) => string;
  back: string;
  prevScene: string;
  nextScene: string;
  loading: string;
  loadingSub: string;
  errorTitle: string;
  retry: string;
  tiles: string;
  pending: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  fullscreen: string;
  exitFullscreen: string;
  hideUi: string;
  showUi: string;
  toggleHotspots: string;
  compassLabel: string;
  north: string;
  viewerAria: string;
  hotspotsCount: (count: number) => string;
  mapTitle: string;
  mapClose: string;
  mapAria: string;
  mapChooseDestination: string;
  mapTilesFailed: string;
  mapRecenter: string;
  galleryTitle: string;
  galleryClose: string;
  gallerySceneVideos: string;
  galleryAlbums: (count: number) => string;
  galleryEmpty: string;
  galleryPhotosCount: (count: number) => string;
  galleryCloseLightbox: string;
  galleryPrevPhoto: string;
  galleryNextPhoto: string;
  autotourTitle: string;
  autotourClose: string;
  autotourEmpty: string;
  autotourScenesCount: (count: number) => string;
  autotourControls: string;
  autotourPrev: string;
  autotourNext: string;
  autotourPause: string;
  autotourResume: string;
  autotourStop: string;
  shareTitle: string;
  shareClose: string;
  shareQrFailed: string;
  shareCopyFailed: string;
  shareLinkLabel: string;
  shareCopy: string;
  shareCopied: string;
  shareNative: string;
  shareDownloadQr: string;
  debugHudToggle: string;
}

const VN: UiStrings = {
  brandTitle: "TP. Hồ Chí Minh 3D/360",
  explore: "Khám phá",
  mainNavigation: "Điều hướng chính",
  language: "Ngôn ngữ",
  close: "Đóng",
  gyro: "Cảm biến",
  gyroActive: "Đang xoay",
  gyroDenied: "Chưa cấp quyền cảm biến chuyển động.",
  fallbackError: "Dữ liệu tour không khả dụng.",
  loadError: "Không tải được dữ liệu tour",
  webglErrorTitle: "Trình duyệt chưa hỗ trợ WebGL2",
  webglErrorBody:
    "Khung nhìn toàn cảnh 3D cần WebGL2. Vui lòng bật tăng tốc phần cứng hoặc thử trình duyệt khác.",
  search: "Tìm kiếm",
  map: "Bản đồ",
  gallery: "Thư viện",
  autotour: "Tự động",
  share: "Chia sẻ",
  categories: "Điểm đến",
  recent: "Đã xem",
  recentEmpty: "Chưa có địa điểm nào được xem gần đây.",
  allCollections: "Tất cả",
  searchPlaceholder: "Tìm địa điểm (ví dụ: Bến Thành, Bitexco…)",
  searchShortcut: "Phím tắt /",
  noResults: "Không tìm thấy địa điểm phù hợp.",
  resultsCount: (n) => `${n} địa điểm`,
  back: "Quay lại",
  prevScene: "Cảnh trước",
  nextScene: "Cảnh tiếp",
  loading: "Đang tải không gian 3D/360…",
  loadingSub: "Chuẩn bị bản đồ toàn cảnh Thành phố Hồ Chí Minh",
  errorTitle: "Không tải được bản đồ",
  retry: "Thử lại",
  tiles: "ô",
  pending: "đang tải",
  zoomIn: "Phóng to",
  zoomOut: "Thu nhỏ",
  resetView: "Đặt lại góc nhìn",
  fullscreen: "Toàn màn hình",
  exitFullscreen: "Thoát toàn màn hình",
  hideUi: "Ẩn giao diện (H)",
  showUi: "Hiện giao diện (H)",
  toggleHotspots: "Ẩn/hiện điểm đánh dấu",
  compassLabel: "La bàn hướng nhìn — bấm để xoay về mặc định",
  north: "B",
  viewerAria: "Khung nhìn toàn cảnh 360 độ",
  hotspotsCount: (n) => `${n} điểm kết nối`,
  mapTitle: "Bản đồ 2D",
  mapClose: "Đóng bản đồ",
  mapAria:
    "Bản đồ tương tác. Dùng phím mũi tên để di chuyển; giữ Shift để di chuyển xa hơn.",
  mapChooseDestination: "Chọn địa điểm…",
  mapTilesFailed:
    "Bản đồ nền không tải được. Các điểm đánh dấu vẫn hiển thị.",
  mapRecenter: "Về vị trí hiện tại",
  galleryTitle: "Thư viện ảnh & video",
  galleryClose: "Đóng thư viện",
  gallerySceneVideos: "Video tại cảnh này",
  galleryAlbums: (n) => `Bộ sưu tập (${n})`,
  galleryEmpty: "Chưa có album nào.",
  galleryPhotosCount: (n) => `${n} ảnh`,
  galleryCloseLightbox: "Đóng ảnh phóng to",
  galleryPrevPhoto: "Ảnh trước",
  galleryNextPhoto: "Ảnh tiếp theo",
  autotourTitle: "Tham quan tự động",
  autotourClose: "Đóng tham quan tự động",
  autotourEmpty: "Chưa có hành trình tự động nào.",
  autotourScenesCount: (n) => `${n} cảnh`,
  autotourControls: "Điều khiển tham quan tự động",
  autotourPrev: "Cảnh trước",
  autotourNext: "Cảnh kế tiếp",
  autotourPause: "Tạm dừng",
  autotourResume: "Tiếp tục",
  autotourStop: "Dừng hành trình",
  shareTitle: "Chia sẻ góc nhìn",
  shareClose: "Đóng hộp thoại chia sẻ",
  shareQrFailed: "Không tạo được mã QR. Hãy sao chép liên kết bên dưới.",
  shareCopyFailed: "Không thể tự sao chép. Hãy chọn liên kết và sao chép thủ công.",
  shareLinkLabel: "Liên kết chia sẻ",
  shareCopy: "Sao chép liên kết",
  shareCopied: "Đã sao chép",
  shareNative: "Chia sẻ…",
  shareDownloadQr: "Tải mã QR",
  debugHudToggle: "Thông số kỹ thuật",
};

const EN: UiStrings = {
  brandTitle: "Ho Chi Minh City 3D/360",
  explore: "Explore",
  mainNavigation: "Main navigation",
  language: "Language",
  close: "Close",
  gyro: "Gyroscope",
  gyroActive: "Motion on",
  gyroDenied: "Motion sensor permission was denied.",
  fallbackError: "Tour data is unavailable.",
  loadError: "Unable to load tour data",
  webglErrorTitle: "WebGL2 is unavailable",
  webglErrorBody:
    "The 360-degree panorama viewer requires WebGL2. Please enable hardware acceleration or switch browsers.",
  search: "Search",
  map: "Map",
  gallery: "Gallery",
  autotour: "Auto Tour",
  share: "Share",
  categories: "Destinations",
  recent: "Recent",
  recentEmpty: "No recently visited places yet.",
  allCollections: "All",
  searchPlaceholder: "Search places (e.g. Ben Thanh, Bitexco…)",
  searchShortcut: "Shortcut /",
  noResults: "No matching places found.",
  resultsCount: (n) => `${n} places`,
  back: "Back",
  prevScene: "Previous scene",
  nextScene: "Next scene",
  loading: "Loading 3D/360 panorama…",
  loadingSub: "Preparing Ho Chi Minh City interactive atlas",
  errorTitle: "Unable to load map",
  retry: "Retry",
  tiles: "tiles",
  pending: "loading",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  resetView: "Reset camera view",
  fullscreen: "Enter fullscreen",
  exitFullscreen: "Exit fullscreen",
  hideUi: "Hide interface (H)",
  showUi: "Show interface (H)",
  toggleHotspots: "Toggle hotspots",
  compassLabel: "Compass heading — click to reset view",
  north: "N",
  viewerAria: "360-degree panorama viewer",
  hotspotsCount: (n) => `${n} hotspots`,
  mapTitle: "2D Map",
  mapClose: "Close map",
  mapAria:
    "Interactive map. Use arrow keys to pan; hold Shift to pan farther.",
  mapChooseDestination: "Choose a destination…",
  mapTilesFailed: "Map tiles could not load. Destinations are still available.",
  mapRecenter: "Center on current location",
  galleryTitle: "Photo & Video Gallery",
  galleryClose: "Close gallery",
  gallerySceneVideos: "Videos in this scene",
  galleryAlbums: (n) => `Albums (${n})`,
  galleryEmpty: "No albums are available.",
  galleryPhotosCount: (n) => `${n} photos`,
  galleryCloseLightbox: "Close enlarged image",
  galleryPrevPhoto: "Previous photo",
  galleryNextPhoto: "Next photo",
  autotourTitle: "Auto Tour",
  autotourClose: "Close auto tour",
  autotourEmpty: "No auto tours are available.",
  autotourScenesCount: (n) => `${n} scenes`,
  autotourControls: "Auto tour controls",
  autotourPrev: "Previous scene",
  autotourNext: "Next scene",
  autotourPause: "Pause",
  autotourResume: "Resume",
  autotourStop: "Stop tour",
  shareTitle: "Share this view",
  shareClose: "Close share dialog",
  shareQrFailed: "Could not create a QR code. Copy the link below instead.",
  shareCopyFailed: "Automatic copy failed. Select the link and copy it manually.",
  shareLinkLabel: "Share link",
  shareCopy: "Copy link",
  shareCopied: "Copied",
  shareNative: "Share…",
  shareDownloadQr: "Download QR",
  debugHudToggle: "Performance HUD",
};

const FR: UiStrings = {
  ...EN,
  brandTitle: "Hô Chi Minh-Ville 3D/360",
  explore: "Explorer",
  mainNavigation: "Navigation principale",
  language: "Langue",
  close: "Fermer",
  gyro: "Gyroscope",
  gyroActive: "Mouvement actif",
  search: "Rechercher",
  map: "Carte",
  gallery: "Galerie",
  autotour: "Visite auto",
  share: "Partager",
  categories: "Destinations",
  recent: "Récents",
  recentEmpty: "Aucun lieu consulté récemment.",
  allCollections: "Tous",
  searchPlaceholder: "Rechercher un lieu…",
  noResults: "Aucun lieu trouvé.",
  resultsCount: (n) => `${n} lieux`,
  back: "Retour",
  prevScene: "Scène précédente",
  nextScene: "Scène suivante",
  loading: "Chargement du panorama 3D/360…",
  loadingSub: "Préparation de la carte interactive",
  errorTitle: "Impossible de charger la carte",
  retry: "Réessayer",
  zoomIn: "Zoomer",
  zoomOut: "Dézoomer",
  resetView: "Réinitialiser la vue",
  fullscreen: "Plein écran",
  exitFullscreen: "Quitter le plein écran",
  hideUi: "Masquer l'interface (H)",
  showUi: "Afficher l'interface (H)",
  toggleHotspots: "Afficher/masquer les repères",
  mapTitle: "Carte 2D",
  mapClose: "Fermer la carte",
  mapChooseDestination: "Choisir une destination…",
  mapRecenter: "Recentrer",
  galleryTitle: "Galerie photo & vidéo",
  galleryClose: "Fermer la galerie",
  galleryAlbums: (n) => `Albums (${n})`,
  galleryPhotosCount: (n) => `${n} photos`,
  autotourTitle: "Visite guidée",
  autotourScenesCount: (n) => `${n} scènes`,
  autotourPause: "Pause",
  autotourResume: "Reprendre",
  autotourStop: "Arrêter",
  shareTitle: "Partager cette vue",
  shareCopy: "Copier le lien",
  shareCopied: "Copié",
  shareDownloadQr: "Télécharger QR",
};

const ES: UiStrings = {
  ...EN,
  brandTitle: "Ciudad Ho Chi Minh 3D/360",
  explore: "Explorar",
  mainNavigation: "Navegación principal",
  language: "Idioma",
  close: "Cerrar",
  gyro: "Giroscopio",
  gyroActive: "Movimiento",
  search: "Buscar",
  map: "Mapa",
  gallery: "Galería",
  autotour: "Tour auto",
  share: "Compartir",
  categories: "Destinos",
  recent: "Recientes",
  recentEmpty: "No hay lugares visitados recientemente.",
  allCollections: "Todos",
  searchPlaceholder: "Buscar lugares…",
  noResults: "No se encontraron resultados.",
  resultsCount: (n) => `${n} lugares`,
  back: "Atrás",
  prevScene: "Escena anterior",
  nextScene: "Siguiente escena",
  loading: "Cargando panorama 3D/360…",
  loadingSub: "Preparando el mapa interactivo",
  errorTitle: "No se pudo cargar el mapa",
  retry: "Reintentar",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
  resetView: "Restablecer vista",
  fullscreen: "Pantalla completa",
  exitFullscreen: "Salir de pantalla completa",
  hideUi: "Ocultar interfaz (H)",
  showUi: "Mostrar interfaz (H)",
  toggleHotspots: "Mostrar/ocultar puntos",
  mapTitle: "Mapa 2D",
  mapClose: "Cerrar mapa",
  mapChooseDestination: "Elegir un destino…",
  mapRecenter: "Centrar en ubicación actual",
  galleryTitle: "Galería de fotos y videos",
  galleryClose: "Cerrar galería",
  galleryAlbums: (n) => `Álbumes (${n})`,
  galleryPhotosCount: (n) => `${n} fotos`,
  autotourTitle: "Recorrido automático",
  autotourScenesCount: (n) => `${n} escenas`,
  autotourPause: "Pausar",
  autotourResume: "Reanudar",
  autotourStop: "Detener",
  shareTitle: "Compartir esta vista",
  shareCopy: "Copiar enlace",
  shareCopied: "Copiado",
  shareDownloadQr: "Descargar QR",
};

const DE: UiStrings = {
  ...EN,
  brandTitle: "Ho-Chi-Minh-Stadt 3D/360",
  explore: "Entdecken",
  mainNavigation: "Hauptnavigation",
  language: "Sprache",
  close: "Schließen",
  gyro: "Gyroskop",
  gyroActive: "Bewegung aktiv",
  search: "Suche",
  map: "Karte",
  gallery: "Galerie",
  autotour: "Autotour",
  share: "Teilen",
  categories: "Reiseziele",
  recent: "Verlauf",
  recentEmpty: "Noch keine kürzlich besuchten Orte.",
  allCollections: "Alle",
  searchPlaceholder: "Orte suchen…",
  noResults: "Keine passenden Orte gefunden.",
  resultsCount: (n) => `${n} Orte`,
  back: "Zurück",
  prevScene: "Vorherige Szene",
  nextScene: "Nächste Szene",
  loading: "3D/360-Panorama wird geladen…",
  loadingSub: "Interaktive Karte wird vorbereitet",
  errorTitle: "Karte konnte nicht geladen werden",
  retry: "Erneut versuchen",
  zoomIn: "Vergrößern",
  zoomOut: "Verkleinern",
  resetView: "Ansicht zurücksetzen",
  fullscreen: "Vollbild",
  exitFullscreen: "Vollbild beenden",
  hideUi: "Oberfläche ausblenden (H)",
  showUi: "Oberfläche einblenden (H)",
  toggleHotspots: "Hotspots umschalten",
  mapTitle: "2D-Karte",
  mapClose: "Karte schließen",
  mapChooseDestination: "Ziel auswählen…",
  mapRecenter: "Auf aktuellen Ort zentrieren",
  galleryTitle: "Foto- & Videogalerie",
  galleryClose: "Galerie schließen",
  galleryAlbums: (n) => `Alben (${n})`,
  galleryPhotosCount: (n) => `${n} Fotos`,
  autotourTitle: "Automatische Tour",
  autotourScenesCount: (n) => `${n} Szenen`,
  autotourPause: "Pause",
  autotourResume: "Fortsetzen",
  autotourStop: "Beenden",
  shareTitle: "Ansicht teilen",
  shareCopy: "Link kopieren",
  shareCopied: "Kopiert",
  shareDownloadQr: "QR herunterladen",
};

const ZH: UiStrings = {
  ...EN,
  brandTitle: "胡志明市 3D/360",
  explore: "探索",
  mainNavigation: "主导航",
  language: "语言",
  close: "关闭",
  gyro: "陀螺仪",
  gyroActive: "体感开启",
  search: "搜索",
  map: "地图",
  gallery: "图库",
  autotour: "自动导览",
  share: "分享",
  categories: "景点分类",
  recent: "最近浏览",
  recentEmpty: "暂无最近浏览的景点。",
  allCollections: "全部",
  searchPlaceholder: "搜索景点名称…",
  noResults: "未找到匹配的景点。",
  resultsCount: (n) => `${n} 个景点`,
  back: "返回",
  prevScene: "上一场景",
  nextScene: "下一场景",
  loading: "正在加载 3D/360 全景…",
  loadingSub: "正在准备胡志明市全景地图",
  errorTitle: "无法加载地图",
  retry: "重试",
  tiles: "瓦片",
  pending: "加载中",
  zoomIn: "放大",
  zoomOut: "缩小",
  resetView: "重置视角",
  fullscreen: "全屏",
  exitFullscreen: "退出全屏",
  hideUi: "隐藏界面 (H)",
  showUi: "显示界面 (H)",
  toggleHotspots: "显示/隐藏热点",
  north: "北",
  mapTitle: "2D 地图",
  mapClose: "关闭地图",
  mapChooseDestination: "选择景点…",
  mapRecenter: "回到当前位置",
  galleryTitle: "图片与视频库",
  galleryClose: "关闭图库",
  gallerySceneVideos: "当前场景视频",
  galleryAlbums: (n) => `相册 (${n})`,
  galleryPhotosCount: (n) => `${n} 张照片`,
  autotourTitle: "自动导览",
  autotourScenesCount: (n) => `${n} 个场景`,
  autotourPause: "暂停",
  autotourResume: "继续",
  autotourStop: "停止",
  shareTitle: "分享此视角",
  shareCopy: "复制链接",
  shareCopied: "已复制",
  shareDownloadQr: "下载二维码",
};

const UI_DICTIONARY: Record<string, UiStrings> = {
  vn: VN,
  en: EN,
  fr: FR,
  es: ES,
  de: DE,
  zh: ZH,
};

export const HTML_LANG_MAP: Record<string, string> = {
  vn: "vi",
  en: "en",
  fr: "fr",
  es: "es",
  de: "de",
  zh: "zh-Hans",
};

export const LANGUAGE_DISPLAY_LABELS: Record<string, string> = {
  vn: "Tiếng Việt",
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
  zh: "中文",
};

export const COLLECTION_LABELS: Record<
  string,
  { vn: string; en: string; fr?: string; es?: string; de?: string; zh?: string }
> = {
  home: {
    vn: "Toàn cảnh theo lĩnh vực",
    en: "Overview by Sector",
    fr: "Vue d'ensemble par secteur",
    es: "Vista general por sector",
    de: "Übersicht nach Bereich",
    zh: "按领域全景",
  },
  wards: {
    vn: "Toàn cảnh Phường / Xã",
    en: "Wards & Communes",
    fr: "Quartiers & Communes",
    es: "Barrios y Comunas",
    de: "Stadtteile & Gemeinden",
    zh: "坊/社全景",
  },
  landmarks: {
    vn: "Di tích lịch sử",
    en: "Historical Landmarks",
    fr: "Monuments historiques",
    es: "Monumentos históricos",
    de: "Historische Wahrzeichen",
    zh: "历史遗迹",
  },
  museums: {
    vn: "Bảo tàng",
    en: "Museums",
    fr: "Musées",
    es: "Museos",
    de: "Museen",
    zh: "博物馆",
  },
  heritage: {
    vn: "Di sản & Hội chợ triển lãm",
    en: "Heritage & Exhibitions",
    fr: "Patrimoine & Expositions",
    es: "Patrimonio y Exposiciones",
    de: "Kulturerbe & Ausstellungen",
    zh: "遗产与展览",
  },
  religious: {
    vn: "Công trình tôn giáo",
    en: "Religious Sites",
    fr: "Sites religieux",
    es: "Sitios religiosos",
    de: "Religiöse Stätten",
    zh: "宗教建筑",
  },
  architecture: {
    vn: "Kiến trúc du lịch",
    en: "Tourism Architecture",
    fr: "Architecture touristique",
    es: "Arquitectura turística",
    de: "Tourismusarchitektur",
    zh: "旅游建筑",
  },
  architecture2: {
    vn: "Kiến trúc & Điểm đến",
    en: "Architecture & Destinations",
    fr: "Architecture & Destinations",
    es: "Arquitectura y Destinos",
    de: "Architektur & Ziele",
    zh: "建筑与目的地",
  },
  hotels: {
    vn: "Khách sạn & Trung tâm hội nghị",
    en: "Hotels & Convention Centers",
    fr: "Hôtels & Centres de congrès",
    es: "Hoteles y Centros de convenciones",
    de: "Hotels & Kongresszentren",
    zh: "酒店与会议中心",
  },
  "ao-dai": {
    vn: "Lễ hội Áo dài",
    en: "Ao Dai Festival",
    fr: "Festival de l'Áo dài",
    es: "Festival de Ao Dai",
    de: "Ao-Dai-Festival",
    zh: "奥黛节",
  },
  metro: {
    vn: "Tuyến Metro số 1",
    en: "Metro Line 1",
    fr: "Ligne de métro 1",
    es: "Línea 1 del Metro",
    de: "Metrolinie 1",
    zh: "地铁1号线",
  },
  baria: {
    vn: "Bà Rịa - Vũng Tàu",
    en: "Ba Ria - Vung Tau",
    zh: "巴地-头顿",
  },
  binhduong: {
    vn: "Bình Dương",
    en: "Binh Duong",
    zh: "平阳",
  },
  gd1: {
    vn: "Điểm tham quan trung tâm (GĐ 1)",
    en: "Central Attractions (Phase 1)",
    zh: "中心景点（一期）",
  },
  gd3: {
    vn: "Điểm tham quan mở rộng (GĐ 3)",
    en: "Extended Attractions (Phase 3)",
    zh: "扩展景点（三期）",
  },
  gd4: {
    vn: "Điểm tham quan ngoại thành (GĐ 4)",
    en: "Suburban Attractions (Phase 4)",
    zh: "郊区景点（四期）",
  },
};

export function getUiText(language: string): UiStrings {
  return UI_DICTIONARY[language] ?? EN;
}

export function getSceneLabel(scene: Scene, language: string): string {
  if (language === "vn") {
    return scene.labels?.vn || scene.label || scene.title;
  }
  return (
    scene.labels?.[language] ||
    scene.labels?.en ||
    scene.label ||
    scene.title
  );
}

export function getCollectionLabel(collection: string, language: string): string {
  const entry = COLLECTION_LABELS[collection];
  if (!entry) return collection;
  const localized = entry[language as keyof typeof entry];
  return localized ?? (language === "vn" ? entry.vn : entry.en);
}

/**
 * Folds Vietnamese diacritics (`Chợ Bến Thành` -> `cho ben thanh`, `Đ` -> `d`)
 * and normalizes case/whitespace for resilient search matching.
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

