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
6. **Xuất GLB**: bấm "Xuất GLB" — tải về file `.glb` gồm mesh hiện tại + skeleton Bip01 + animation đang chọn (nếu có). Nếu nhân vật đã **ghép hoàn chỉnh** (xem mục dưới), GLB sẽ kèm **toàn bộ animation của nhân vật đó**.

## Nhận diện nhân vật + ghép hoàn chỉnh tự động

- **Nhận diện:** bấm vào bất kỳ mesh, material, texture hay animation nào, panel chi tiết sẽ hiện **🧍 Hồ sơ nhân vật** của nhân vật liên quan: checklist Mesh / Material / Texture / Skeleton / Animation, mesh phụ (bấm để đổi) và animation của nhân vật (bấm để phát). Mở 1 mesh, dòng HUD trên khung xem cũng ghi "Nhân vật: \<tên\> (đã nhận diện)" hoặc "Nhân vật: chưa rõ" nếu không nhận ra.
- **Ghép hoàn chỉnh:** bấm 1 nhân vật ở tab Nhân vật (hoặc link "🧩 Ghép hoàn chỉnh nhân vật" trong hồ sơ) — viewer tự làm trong 1 lần: nạp mesh chính → áp material + texture (nếu đã nạp thư mục Texture2D) → dựng khung xương Bip01 → tự phát clip Idle riêng của nhân vật (vd `Idle_BaiFeng`; nếu không có Idle thì phát clip đầu tiên của nhân vật). Nhân vật có nhiều mesh (vd BaiFeng, BaiFeng05, BaiFeng_X) thì mesh chính làm mặc định, mesh phụ liệt kê trong hồ sơ để bấm đổi.
- **Auto update texture:** nạp thư mục Texture2D xong, texture tự áp cho model đang xem ngay, checklist trong hồ sơ tự đổi ✗ → ✓ không cần bấm lại, có dòng tóm tắt "Đã nạp N ảnh, khớp M/911 texture — X/138 nhân vật đã đủ texture". Kéo-thả 1 hoặc nhiều file PNG/JPG vào khung xem cũng vậy (khung sẽ viền vàng khi đang kéo file qua); nếu không nhận ra texture thuộc nhân vật nào thì báo rõ.
- **Kiểm tra bản mới:** nút "🔄 Kiểm tra bản mới" ở thanh trên cùng — tải lại `manifest.json` và so hash; có bản mới thì tự cập nhật danh sách (giữ nguyên mục đang xem nếu còn), không có thì báo "Đã là bản mới nhất". Nút này không tự tải lại trang.

## Cấu trúc file

- `tanthoi.html` / `tanthoi.css` / `tanthoi.js` — viewer (Three.js r160, vendored trong `vendor/` nên không cần mạng CDN).
- `char-data.js` — logic thuần nhận diện nhân vật / gom mesh-material-texture-animation / hash manifest (không DOM, chạy được bằng Node).
- `char-ui.js` — toast, hồ sơ nhân vật, kéo-thả texture, nút kiểm tra bản mới.
- `data/manifest.json` — danh sách nhân vật/mesh/material/texture/animation + đường xương Bip01.
- `data/geometry-0..9.json` — tọa độ mesh lượng tử uint16 + UV + index (text base64).
- `data/anim-0..2.json` — curve animation float32 (text base64).
- `tools/` (không có trong repo này) — script Python giải mã file `.asset`/`.mat`/`.anim` Unity.

## Giới hạn thật (đọc trước khi dùng)

- **Mesh là tĩnh, không có skin/bone**: file `.asset` chỉ chứa đỉnh + tam giác, không có bindpose. Vì vậy mesh không tự biến dạng theo animation — animation chạy trên khung xương Bip01 dựng lại từ curve, hiển thị cạnh mesh để đối chiếu.
- **Texture không nằm trong repo**: 911 ảnh PNG (35 MB) phải nạp thủ công từ thư mục `Texture2D` trên máy. Chưa nạp thì model hiện màu xám + màu `_Color` của material.
- **Shader**: trong RAR chỉ có GUID shader, không có file shader — viewer gom thành "Shader 1..25" theo GUID, không khôi phục được hiệu ứng shader gốc.
- **Không có scene / prefab / script C#** trong file RAR — chỉ có 4 thư mục Mesh / Material / Texture2D / AnimationClip, nên không khôi phục được bố cục scene hay gameplay.
- **Nhận diện dựa trên khớp tên/GUID, không phải AI nhận diện hình ảnh**: nhân vật được nhận ra khi tên file/tên clip chứa đúng tên nhân vật, hoặc qua liên kết material → `_MainTex` → nhân vật. Tên không khớp thì viewer ghi rõ "Chưa nhận diện được" thay vì đoán bừa.
- **Clip nhóm chung không gán cho 1 nhân vật**: clip kiểu `Atk1_fat`, `Idle_nan`, `Run_nv` dùng chung cho cả nhóm (fat/nan/nv/strong) — panel ghi rõ là clip nhóm chung. Chỉ **9/138 nhân vật có animation riêng** (6 có Idle + skeleton Bip01); nhân vật còn lại chỉ phát được clip nhóm chung hoặc không có clip nào. **274/355 clip không gán được** cho nhân vật hay nhóm nào (tên clip không chứa tên nhân vật, vd `Ani_AroundLoop`, `Take 001`) — vẫn xem được ở tab Animation, nhưng không tự phát khi ghép nhân vật.
- **Kéo-thả file không hoạt động trên đa số trình duyệt điện thoại** — trên phone vẫn dùng nút 📁 Nạp texture (chọn thư mục Texture2D) làm đường chính.
- Chuyển đổi Unity → three.js: vị trí (x, y, z) → (x, y, −z), quaternion (x, y, z, w) → (−x, −y, z, w), lật winding tam giác. Mesh được đặt đáy lên mặt đất (y = 0) để khớp bàn chân skeleton.
