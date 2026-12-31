# Du Lịch 360° TP. Hồ Chí Minh — Nhóm 5 (`Dulich360_NHOM5`)

Ứng dụng web tham quan toàn cảnh **3D/360° TP. Hồ Chí Minh** xây dựng bằng **React 19 + TypeScript + WebGL2 + Vite**, hỗ trợ xem panorama đa độ phân giải, bản đồ 2D OpenStreetMap, thư viện ảnh/video, tham quan tự động (Auto Tour), chia sẻ kèm mã QR nội bộ, đa ngôn ngữ (6 ngôn ngữ) và cảm biến con quay hồi chuyển trên di động.

---

## Cấu trúc thư mục

```text
Dulich360_NHOM5/
├── doan/                     # Mã nguồn ứng dụng web 3D/360
│   ├── public/data/          # Dữ liệu chỉ mục tour tĩnh (tour-index.json)
│   ├── scripts/              # Tile proxy cục bộ, trích xuất dữ liệu, kiểm chứng QR
│   ├── src/
│   │   ├── components/       # UI: PanoramaViewer, MapView, Gallery, ExplorePanel, ShareDialog...
│   │   ├── engine/           # WebGL2 renderer, TileCache LRU, ViewController, cube math, QR encoder
│   │   ├── hooks/            # useDialogFocus, useGyroscope
│   │   ├── styles/           # CSS hệ thống giao diện
│   │   └── tour/             # Store, deepLink, external URL guard, search, i18n
│   └── tests/                # Bộ kiểm thử chức năng & hiệu năng (node:test)
└── Tuần 1 .. Tuần 8/         # Tài liệu báo cáo tiến độ đồ án theo tuần
```

---

## Hướng dẫn chạy & kiểm thử

Yêu cầu: **Node.js >= 22** (đã kiểm thử trên Node 26).

```bash
cd doan
npm ci

# Chạy môi trường phát triển (http://localhost:5173)
npm run dev

# Chạy bộ test chức năng & hiệu năng (24 test cases)
npm test

# Kiểm tra TypeScript & build production
npm run build

# Chạy tile proxy cục bộ độc lập (http://127.0.0.1:8787)
npm run proxy
```

### Biến môi trường tùy chọn
- `VITE_TILE_PROXY_PREFIX`: tiền tố proxy tile ảnh (mặc định `/tile`).
- `VITE_OSM_TILE_URL`: template URL bản đồ nền 2D (mặc định `https://tile.openstreetmap.org/{z}/{x}/{y}.png`).
- `ALLOWED_ORIGIN`: danh sách origin được phép gọi `scripts/tile-proxy.mjs` qua CORS.

---

## Phân công nhiệm vụ & Quy trình Git (Nhóm 5)

| Thành viên (GitHub) | Vai trò chính | Nhánh phụ trách | Hạng mục đã hoàn thành |
| :--- | :--- | :--- | :--- |
| **`tamnguyen060505-netizen`** | Trưởng nhóm / Kiến trúc & Hiệu năng | `main`, `toi-uu-hieu-nang` | Khởi tạo kiến trúc web 3D/360, tối ưu WebGL face culling, cache `visibleTiles`, LRU cache O(1), WeakMap search cache, tách chunk `engine`, quản lý merge & phát hành `main`. |
| **`minhtrong261205`** | Bảo mật & Sửa lỗi (Security / QA) | `test-bao-mat` | Kiểm tra bảo mật mã nguồn, xóa API key rò rỉ, vá SSRF/CORS/magic-bytes trên tile proxy & Vite dev proxy, chặn URL độc hại, sửa rò rỉ event listener trên bản đồ 2D. |
| **`minhlong234576-maker`** | Logic nghiệp vụ & Kiểm thử chức năng | `test-chuc-nang` | Kiểm toán & tách phụ thuộc API bên ngoài (`external.ts`), chuẩn hóa logic tìm kiếm & điều hướng (`search.ts`, `useTour.ts`), xây dựng bộ test tự động 21+ test cases. |

### Quy ước làm việc Git của nhóm
1. **Không commit trực tiếp code đang thử nghiệm lên `main`**: mọi tính năng/bản vá phát triển trên nhánh riêng theo chức năng (`test-bao-mat`, `test-chuc-nang`, `toi-uu-hieu-nang`).
2. **Conventional Commits**: sử dụng tiền tố rõ ràng (`feat:`, `fix:`, `security:`, `perf:`, `docs:`, `chore:`, `revert:`).
3. **Kiểm tra trước khi merge**: bắt buộc chạy `npm test` và `npm run build` đều pass trước khi merge vào `main`.
4. **Tích hợp bằng `--no-ff` merge commit (hoặc Pull Request)**: giữ nguyên lịch sử đóng góp của từng thành viên và từng nhánh chức năng trên biểu đồ Git.
