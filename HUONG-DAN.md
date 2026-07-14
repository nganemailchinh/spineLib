# Hướng dẫn: Tool tải tự động thư mục "Spine Source" từ Google Drive

Tool này tải **toàn bộ** thư mục Spine Source về máy Windows, **tuần tự từng thư mục một** — tải xong thư mục này mới sang thư mục kế tiếp — và **tự động tiếp tục (resume)** nếu bị ngắt giữa chừng.

👉 Bạn có thể tải **nhiều ngày**: cứ tải một lúc, tắt máy, hôm sau mở lại chạy tiếp. File nào đã tải xong sẽ được **bỏ qua tự động**.

Tool dùng **rclone** (công cụ miễn phí chuyên tải Google Drive), ổn định hơn nhiều so với tải file ZIP qua trình duyệt Chrome. Vì tải trực tiếp nên **tên thư mục sạch sẵn** (ví dụ `40+ Boss Animation`) — **không** bị dính đuôi rác kiểu `-20260710T084248Z-2-001.zip` như khi tải bằng trình duyệt.

> **Về vụ "Chrome sai tài khoản":** bạn **không cần** trình duyệt của Claude, cũng không cần đăng nhập sẵn trong Chrome. Việc chọn đúng tài khoản Google diễn ra **một lần** ở Bước 2 bên dưới.

---

## Các file trong bộ tool

| File | Công dụng |
|------|-----------|
| `Cai-Dat-rclone.bat` | Chạy **1 lần** để đăng nhập Google |
| `Tai-Spine.bat` | Bấm đúp để **bắt đầu / tiếp tục tải** |
| `Hoan-Thien.bat` | Chạy **1 lần lúc cuối** để dọn dẹp (gộp thư mục lồng nhau) |
| `HUONG-DAN.md` | File bạn đang đọc |
| `rclone.exe` | **Bạn tự tải về** ở Bước 1 và bỏ vào đây |
| `rclone.conf` | Tự sinh sau Bước 2 (chứa đăng nhập) |
| `duong-dan.txt` | Tự sinh — nhớ đường dẫn nơi lưu file |
| `logs/` | Nhật ký tải của từng thư mục |

*(Hai file `.ps1` là bộ não của tool — không cần mở, không chạy trực tiếp.)*

---

## Bước 1 — Tải rclone.exe

1. Vào **https://rclone.org/downloads/**
2. Tải bản **Windows — Intel/AMD — 64 Bit** (file `.zip`).
3. Giải nén, tìm file **`rclone.exe`**.
4. Chép **`rclone.exe`** vào **cùng thư mục** với bộ tool này (chỗ đang có `Tai-Spine.bat`).

---

## Bước 2 — Đăng nhập Google (chỉ làm 1 lần)

Bấm đúp **`Cai-Dat-rclone.bat`**. Cửa sổ đen hiện ra, rclone hỏi lần lượt, bạn gõ (Enter sau mỗi dòng):

```
n                 →  New remote (tạo mới)
gdrive            →  đặt tên là  gdrive   (phải đúng chữ này)
drive             →  chọn loại Google Drive
(để trống, Enter) →  client_id
(để trống, Enter) →  client_secret
2                 →  scope = drive.readonly (chỉ đọc — đủ để tải, an toàn)
(để trống, Enter) →  root_folder_id
(để trống, Enter) →  service_account_file
n                 →  Edit advanced config? = No
y                 →  Use web browser to authenticate? = Yes
```

➡️ Trình duyệt tự mở. **Chọn ĐÚNG tài khoản Google** mà thư mục Spine Source được chia sẻ tới.
- Không thấy tài khoản đúng → bấm **"Sử dụng tài khoản khác / Use another account"** rồi đăng nhập.
- Bấm **Allow / Cho phép**.

Quay lại cửa sổ đen, gõ tiếp:

```
y                 →  xác nhận remote "gdrive"
q                 →  Quit config (thoát)
```

Xong. Không phải làm lại bước này, kể cả khi chuyển sang máy khác.

---

## Bước 3 — Bắt đầu (hoặc tiếp tục) tải

Bấm đúp **`Tai-Spine.bat`**. Lần đầu nó sẽ hỏi **nơi lưu file**:

```
Thu muc se luu file tai ve:
   ...\SpineSource
Bam Enter de dung duong dan tren, HOAC go duong dan khac (vd: D:\SpineSource) roi Enter:
```

- Bấm **Enter** để lưu vào thư mục `SpineSource` cạnh tool, **hoặc** gõ đường dẫn khác (khuyến nghị ổ nhiều dung lượng, vd `D:\SpineSource`).
- Đường dẫn được **ghi nhớ** trong `duong-dan.txt`, các lần sau chỉ cần Enter.

Sau đó tool tự tải **từng thư mục một**, hiện tiến độ `[3/35] DANG TAI: ...`, đợi xong mới sang thư mục kế.

### Tải nhiều ngày (dừng / tiếp tục)

Muốn dừng: cứ **đóng cửa sổ** là được. Hôm sau bấm đúp lại `Tai-Spine.bat` (Enter chọn đúng thư mục cũ) — nó **bỏ qua mọi file đã tải xong** và chỉ tải phần còn thiếu. Không bao giờ tải trùng.

Khi tải hết **tất cả**, tool báo **"HOAN TAT!"** và hỏi bạn có muốn dọn dẹp luôn không (xem Bước 4).

---

## Bước 4 — Dọn dẹp (gộp thư mục lồng nhau)

Khi đã **tải xong hết**, tool sẽ tự hỏi *"Ban co muon DON DEP...?"* → bấm **Enter** để đồng ý. (Hoặc chạy tay bằng cách bấm đúp **`Hoan-Thien.bat`**.)

Bước này sẽ:
- **Gộp thư mục lồng nhau**: nếu một thư mục chỉ chứa đúng một thư mục con bên trong, nó kéo nội dung ra ngoài — biến `a > b > các file` thành `a > các file`.
- Giải nén file `.zip` nếu tình cờ có, và sửa tên bỏ đuôi rác Google (vd `40+ Boss Animation-2026...-001.zip` → `40+ Boss Animation`).

> ⚠️ **Chỉ chạy dọn dẹp khi đã tải XONG HẾT.** Nếu chạy giữa chừng rồi tải tiếp, cấu trúc thư mục thay đổi sẽ khiến rclone tải lại. Đang tải dở thì đừng bấm `Hoan-Thien.bat`.

---

## Về mười mấy file ZIP bạn đã tải trước đó

Chúng là ZIP tải bằng trình duyệt (có đuôi rác `-2026...-001.zip`). Cách gọn nhất: **xóa các ZIP cũ đi**, để rclone tải lại mấy thư mục đó trực tiếp cho sạch và đúng cấu trúc. Không mất nhiều thời gian vì rclone chỉ tải phần còn thiếu.

---

## Chuyển tool sang máy khác

Không cần đăng nhập lại:

1. Copy **cả thư mục** này (gồm `rclone.exe` và `rclone.conf`) sang USB / máy mới.
2. Trên máy mới, bấm đúp **`Tai-Spine.bat`**. Khi hỏi đường dẫn, gõ nơi lưu trên máy mới.

*(Đăng nhập lưu trong `rclone.conf` ngay trong thư mục nên đi đâu cũng theo.)*

---

## Xử lý sự cố

- **"quota exceeded" / "Download quota exceeded"**: Google giới hạn lượt tải file chia sẻ trong ngày. Đợi vài tiếng (hoặc hôm sau) rồi **chạy lại** — nó tải nốt phần thiếu.
- **Hay bị chặn / lỗi rate limit**: mở `Tai-Spine.ps1` bằng Notepad, đổi `--transfers` từ `4` xuống `1`, và `--tpslimit` từ `10` xuống `5`.
- **Tải quá chậm nhưng mạng khỏe**: tăng `--transfers` lên `8`.
- **Muốn đổi nơi lưu**: xóa file `duong-dan.txt` (lần chạy sau sẽ hỏi lại), hoặc mở nó sửa đường dẫn.
- **Sau khi chuyển máy báo lỗi đăng nhập**: mở cửa sổ lệnh trong thư mục tool, gõ:
  `rclone.exe config reconnect gdrive: --config rclone.conf`
- **Xem lỗi chi tiết một thư mục**: mở file log tương ứng trong thư mục `logs`.

---

## (Nâng cao) Tải tất cả bằng 1 lệnh

```
rclone.exe copy "gdrive:" "D:\SpineSource" --drive-root-folder-id 1TfmOOyCvgyn1pz2XcykigA5i-i0wJ0Hs --config rclone.conf --drive-acknowledge-abuse --fast-list --size-only --transfers 4 --tpslimit 10 --retries 10 -P
```

Lệnh này tải toàn bộ Spine Source, tự resume y như tool trên.
