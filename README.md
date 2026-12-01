# Tàn Thời Minh Nguyệt — Unity 3D Viewer

Viewer xem lại toàn bộ model/animation Unity trích từ file
`Assetstanthoiminhnghuyet.rar` (55 MB), mở trực tiếp trên trình duyệt điện thoại,
không cần Unity, không cần cài gì thêm.

Mở tại: **https://nguyenvu16592bb.github.io/Tanthoiminhnguyet/tanthoi.html**

## Có gì trong này

| Nội dung | Số lượng |
|---|---|
| Nhân vật (mesh + material + texture cùng tên) | 138 |
| Mesh Unity (.asset) đã giải mã | 587 — 907.113 đỉnh, 592.562 tam giác |
| Material (.mat) | 992 |
| Texture (.png) | 911 |
| Animation clip Legacy (khung xương Bip01) | 355 — 163.769 key |

## Cách dùng

1. Mở trang, nhân vật **BaiFeng** tự nạp sẵn.
2. Bấm tab **Nhân vật / Mesh / Material / Texture / Animation** rồi gõ tên vào ô tìm để lọc.
3. Xoay / zoom bằng chuột hoặc chạm 2 ngón; các nút dưới viewport: Wireframe, 2 mặt, Lưới, Xoay, Xương, Vừa khung.
4. Chọn 1 animation ở tab **Animation** rồi bấm **▶ Phát** — khung xương Bip01 chạy theo đúng curve Unity (play / seek / tốc độ 0.5×–2×).
5. **Nạp texture**: bấm nút "Nạp texture", chọn thư mục `Texture2D` đã giải nén từ file RAR (911 ảnh PNG, 35 MB — không có trong repo này vì repo chỉ chứa text). Sau khi nạp, model hiện đúng màu/vải Unity.
6. **Xuất GLB**: bấm "Xuất GLB" — tải về file `.glb` gồm mesh hiện tại + skeleton Bip01 + animation đang chọn (nếu có).

## Cấu trúc file

- `tanthoi.html` / `tanthoi.css` / `tanthoi.js` — viewer (Three.js r160, vendored trong `vendor/` nên không cần mạng CDN).
- `data/manifest.json` — danh sách nhân vật/mesh/material/texture/animation + đường xương Bip01.
- `data/geometry-0..9.json` — tọa độ mesh lượng tử uint16 + UV + index (text base64).
- `data/anim-0..2.json` — curve animation float32 (text base64).
- `tools/` (không có trong repo này) — script Python giải mã file `.asset`/`.mat`/`.anim` Unity.

## Giới hạn thật (đọc trước khi dùng)

- **Mesh là tĩnh, không có skin/bone**: file `.asset` chỉ chứa đỉnh + tam giác, không có bindpose. Vì vậy mesh không tự biến dạng theo animation — animation chạy trên khung xương Bip01 dựng lại từ curve, hiển thị cạnh mesh để đối chiếu.
- **Texture không nằm trong repo**: 911 ảnh PNG (35 MB) phải nạp thủ công từ thư mục `Texture2D` trên máy. Chưa nạp thì model hiện màu xám + màu `_Color` của material.
- **Shader**: trong RAR chỉ có GUID shader, không có file shader — viewer gom thành "Shader 1..25" theo GUID, không khôi phục được hiệu ứng shader gốc.
- **Không có scene / prefab / script C#** trong file RAR — chỉ có 4 thư mục Mesh / Material / Texture2D / AnimationClip, nên không khôi phục được bố cục scene hay gameplay.
- Chuyển đổi Unity → three.js: vị trí (x, y, z) → (x, y, −z), quaternion (x, y, z, w) → (−x, −y, z, w), lật winding tam giác. Mesh được đặt đáy lên mặt đất (y = 0) để khớp bàn chân skeleton.
