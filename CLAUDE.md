# CLAUDE.md – V-Pharma Hub (Vinmec)

## ▶ Lệnh chạy nhanh trên máy (local)

Không cần build, không cần `npm install`. Cần **Node.js ≥ 22.13** (máy này có 22.14): app có **đăng nhập**, mật khẩu kiểm tra trên máy chủ Node (`tools/dev.mjs` + `api/`), tài khoản và danh mục thuốc chung nằm trong file SQLite `data/vinmec.db` (không lên git). `chay.bat` và `serve.py` đều tự chạy máy chủ Node ở cổng 8090 (cùng địa chỉ cũ nên dữ liệu trên máy vẫn còn); không có Node thì app chỉ hiện màn "Cần mở app qua máy chủ".

**Trước lần chạy đầu tiên – tạo tài khoản Trưởng khoa** (in mật khẩu tạm một lần, lần đăng nhập đầu app bắt đổi). Đứng ở thư mục repo:

```
npm run users -- add --facility OCP2 --user TK01 --name "Tên Trưởng khoa" --role head
```

Dược sĩ: bỏ `--role head`; Quản trị: `--role admin` (sau đó tạo / khóa tài khoản, phân quyền ngay trong app: Khác → Quản trị). Xem mọi lệnh (đặt lại mật khẩu, khóa tài khoản, bật cơ sở mới…): `npm run users -- help`. Đăng nhập: mã cơ sở `OCP2` → tên đăng nhập (VD `tk01`, không phân biệt hoa thường) → mật khẩu.

**Cách 1 – không cần terminal:** nhấp đúp file **`chay.bat`** ở thư mục gốc repo. Cửa sổ đen hiện lên và trình duyệt tự mở app. Đóng cửa sổ đó là dừng app.

**Cách 2 – terminal (PowerShell, cmd hay Git Bash đều được).** Copy nguyên dòng dưới, dán vào terminal, Enter. Chạy được từ **bất kỳ thư mục nào**:

```
python "D:\55 Vinmec\VinmecProject\serve.py"
```

Nếu đang đứng sẵn ở thư mục repo thì gõ ngắn:

```
python serve.py
```

`serve.py` tự làm 3 việc: tìm thư mục `app/`, chọn cổng trống (8090, bận thì 8091…), mở trình duyệt khi server đã sẵn sàng. Terminal sẽ đứng ở dòng "đang chạy" – **đó là bình thường**, cứ để cửa sổ đó mở trong lúc dùng app.

| Việc                                  | Lệnh / thao tác                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| Dừng app                              | Bấm **Ctrl + C** trong cửa sổ đang chạy, hoặc đóng cửa sổ              |
| Không tự mở trình duyệt           | thêm `--no-open` vào cuối lệnh                                                   |
| Chọn cổng khác                      | thêm `--port 8095` vào cuối lệnh                                                 |
| Cho máy khác cùng Wi-Fi mở được | chưa hỗ trợ khi có đăng nhập (máy chủ chỉ nghe 127.0.0.1); dùng bản Vercel |
| Không có Python, dùng Node          | `node "D:\55 Vinmec\VinmecProject\tools\dev.mjs" --port 8090`                   |
| Chỉ trang tĩnh (không đăng nhập)  | `python serve.py --static` hoặc mở thẳng `app\index.html` → app chỉ hiện màn "Cần máy chủ" |

Dừng server đang chiếm cổng 8090 khi đã lỡ đóng mất cửa sổ (PowerShell):

```
Get-NetTCPConnection -LocalPort 8090 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }
```

Kiểm tra cú pháp mọi file JS (PowerShell):

```
Get-ChildItem "D:\55 Vinmec\VinmecProject\app\assets\js" -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

Kiểm tra cú pháp (Git Bash / macOS / Linux, đứng ở thư mục repo):

```
for f in app/assets/js/core/*.js app/assets/js/modules/*.js app/assets/js/app.js; do node --check "$f"; done
```

**Vì sao lệnh cũ hay hỏng** (đừng lặp lại khi viết lệnh mới vào file này):

- `python -m http.server … -d app` dùng đường dẫn tương đối: mở terminal ở thư mục khác thì server vẫn chạy nhưng trang báo **404**.
- Đường dẫn có dấu cách (`55 Vinmec`): `cd d:\55 Vinmec\VinmecProject` không có ngoặc kép sẽ lỗi. Luôn bọc đường dẫn trong `"…"`.
- Copy lệnh từ ô bảng dính dấu `` ` ``: với PowerShell đó là ký tự thoát, terminal hiện `>>` và đứng chờ. Lệnh để copy luôn đặt trong khối code riêng, mỗi khối một lệnh.
- Khối nhiều dòng "chạy server rồi mở trình duyệt": dòng server chiếm terminal nên dòng mở trình duyệt không bao giờ chạy.
- Trên Windows, Python mặc định cho 2 server cùng nghe một cổng (`SO_REUSEADDR`), trình duyệt trúng server cũ. `serve.py` giữ cổng độc quyền (`SO_EXCLUSIVEADDRUSE`).

**Lưu ý khi dùng:**

- Địa chỉ app: **http://127.0.0.1:8090/**. `serve.py` tắt cache (`Cache-Control: no-store`), sửa code xong chỉ cần F5.
- Dữ liệu nằm trong localStorage **theo địa chỉ**: `http://127.0.0.1:8090`, `http://127.0.0.1:8091`, `http://localhost:8090` và `file://` là các bộ dữ liệu riêng. Muốn làm lại từ dữ liệu mẫu: Khác → Sao lưu & khôi phục → "Đặt lại ứng dụng" (gõ `XOA`), hoặc DevTools → Application → Local Storage → xóa các khóa `vmhub.*`.
- Ảnh QR (VietQR) và font Google cần Internet. Phần còn lại chạy offline.
- Dùng Chrome hoặc Edge (tự ghi thư mục sao lưu chỉ có trên 2 trình duyệt này).

## ▶ AI (OCR hóa đơn + giọng nói): điền khóa, thử, đánh giá

App gọi AI qua máy chủ `api/` (không bao giờ gọi thẳng từ trình duyệt), hỗ trợ **OpenAI, Google Gemini, Qwen (Alibaba Cloud)** và **mô hình chạy trên máy** (llama.cpp do `npm run ai` dựng sẵn, hoặc Ollama / vLLM). Cần Node.js ≥ 20. Không có bước build.

**Không có khóa AI ngoài → đọc hóa đơn bằng mô hình trên máy** (từ 23/11/2026, `.env` của máy này đã đặt `AI_OCR_PROVIDER=local`, `LOCAL_AI_URL=http://127.0.0.1:8081/v1`, `LOCAL_OCR_MODEL=qwen3-vl-4b`; mô hình đã có sẵn ở thư mục AI-cuc-bo cạnh repo). Nhấp đúp **`chay-ai.bat`** (máy mới: lần đầu tự tải llama.cpp + mô hình ≈ 3,5 GB vào `../AI-cuc-bo`; máy RAM < 8 GB tự lấy bản 2B), để cửa sổ đó mở, rồi chạy app bằng `chay.bat` như thường. Hoặc:

```
npm run ai
```

`npm run ai -- list` (mô hình có sẵn / đã tải), `npm run ai -- setup qwen3-vl-2b`, `npm run ai -- --model qwen3-vl-2b`, `npm run ai -- --lan` (cả khoa dùng chung 1 máy). Kết quả đo và cách dùng trên máy khác: [docs/AI-cuc-bo.md](docs/AI-cuc-bo.md). Đo mô hình trên máy không cần chạy máy chủ: `npm run eval -- --only ocr --cli qwen3-vl-4b --match "^k"`; chấm lại kết quả đã lưu: `--rescore <file.json>`. Đo 23/11/2026: Qwen3-VL 4B đúng 89% số ô nhưng chỉ ~1/2 HĐ đúng đủ 4 trường quyết toán, ~3 phút / HĐ trên CPU → dược sĩ vẫn phải soát.

1. Mở file `.env` ở thư mục repo (đã tạo sẵn, khóa để trống; mẫu đầy đủ ở `.env.example`) bằng Notepad, điền khóa nào có. Để trống khóa nào thì bỏ qua nhà cung cấp đó. `.env` đã bị `.gitignore` và `.vercelignore` chặn.
2. Chạy app + AI trên máy (http://127.0.0.1:8095, dữ liệu riêng với `serve.py`). Đứng ở thư mục repo:

```
npm run dev
```

3. So sánh các nhà cung cấp trên cùng bộ mẫu. Tạo bộ mẫu mô phỏng một lần (thêm ` -- --tts` để tạo cả giọng đọc máy bằng OpenAI):

```
npm run eval:samples
```

```
npm run eval
```

Bộ hóa đơn mẫu **nhiều kiểu trình bày** để quét thử trong app (từng đơn hoặc Quét hàng loạt), kèm đáp án `DAP-AN.md`, nằm ở `eval/samples/hoa-don-thu/`:

```
npm run samples:invoices
```

**Hóa đơn điện tử (XML) giả lập từ thuốc đang có trong danh mục**, tên viết lại kiểu nhà cung cấp nhưng giữ đúng hàm lượng (thử khớp tên thuốc NCC ↔ danh mục), nằm ở `eval/samples/hoa-don-dien-tu/` + `DAP-AN.md`. Lấy file danh mục ở Khác → Danh mục chung → "Tải danh mục (Excel)" rồi:

```
npm run samples:einvoices
```

Công cụ tự lấy file `vinmec_danh_muc_chung_*.xlsx` mới nhất trong thư mục Tải về (đọc đúng thư mục Tải về của Windows kể cả khi đã chuyển sang ổ khác). File để chỗ khác: `npm run samples:einvoices "<đường dẫn .xlsx>"`; thêm số hóa đơn / số dòng: `npm run samples:einvoices "<file>" 5 3-6`. Không tìm thấy file thì đọc danh mục chung từ `DATABASE_URL` / `data/vinmec.db` (chỉ SELECT). **Đừng hướng dẫn `npm run … -- --from x`:** PowerShell bỏ dấu `--`, npm giữ `--from` cho chính nó và chỉ chuyển `x` (đo 09/12/2026). `--out` / `--seed` chỉ dùng được khi gọi thẳng `node tools/make-einvoices.mjs --out … --seed …`.

Lệnh trên tự in kèm **bản xem PDF** của từng XML vào `eval/samples/hoa-don-dien-tu/PDF/` (cần Chrome / Edge). Xem PDF của XML bất kỳ, kể cả XML thật của NCC (1 file thì tự mở PDF; PDF nằm trong thư mục `PDF\` cạnh file XML):

```
npm run xml2pdf "<file .xml hoặc thư mục chứa XML>"
```

Kết quả: `eval/results/<thời điểm>.md` (bảng tổng hợp) và `.json` (từng lần gọi). Tùy chọn: `npm run eval -- --only ocr`, `--provider gemini,qwen`, `--runs 2`, `--limit 5`. Mẫu thật (ảnh hóa đơn đã che thông tin, ghi âm của dược sĩ) đặt vào `eval/samples/ocr|stt/` theo hướng dẫn đầu file `tools/eval.mjs`; `eval/samples/` và `eval/results/` không lên git.

Trong app: Khác → Cài đặt → thẻ AI → chọn "AI của app" rồi chọn **Nhà cung cấp OCR / giọng nói** (Tự động = theo `AI_OCR_PROVIDER` / `AI_STT_PROVIDER`; trống thì cái đầu tiên có khóa theo thứ tự OpenAI → Gemini → Qwen → tự cài). Bảng "độ chính xác theo nhà cung cấp" đo trên thao tác thật của dược sĩ.

## ▶ Bản trên Vercel (dùng trên điện thoại)

Vercel phục vụ `app/` làm trang tĩnh và chạy `api/*.js` làm máy chủ AI. Cấu hình ở `vercel.json`, `.vercelignore`, `package.json`.

Lần đầu (PowerShell, mỗi lệnh một lần):

```
cd "D:\55 Vinmec\VinmecProject"
```

```
npx vercel login
```

```
npx vercel link --yes
```

**Cơ sở dữ liệu (bắt buộc từ 20/11/2026, cho đăng nhập + danh mục thuốc chung):** Vercel → project `vinmec-pharmacy` → Storage → Create → **Neon** (Postgres) → Connect to project. Vercel tự đặt biến `DATABASE_URL`; bảng tự tạo ở lần gọi đầu. Không có biến này thì `api/auth` trả 503 và không ai đăng nhập được. Tạo tài khoản trên cơ sở dữ liệu đó: dán chuỗi kết nối Neon vào `DATABASE_URL` trong `.env` (chỉ trên máy, `env:push` **không** đẩy biến này) rồi chạy `npm run users -- add …` như ở trên.

Đưa khóa trong `.env` lên Vercel (không in giá trị khóa ra màn hình), rồi deploy:

```
npm run env:push
```

```
npm run deploy
```

**Đã deploy (19/11/2026): https://vinmec-pharmacy.vercel.app** (project Vercel `vinmec-pharmacy`, máy này đã liên kết sẵn trong `.vercel/`). Hai lưu ý khi liên kết lại ở máy khác:

- `npx vercel link --yes` báo lỗi tên project vì tên thư mục `VinmecProject` có chữ hoa → dùng `npx vercel link --yes --project vinmec-pharmacy`.
- Vercel CLI tự nối `.vercel` và `.env*` vào cuối `.gitignore`; dòng `.env*` đè lên `!.env.example` làm file mẫu biến mất khỏi git → xóa 2 dòng đó (`.gitignore` đã chặn `.vercel/`, `.env`, `.env.*` sẵn).

Lệnh deploy in ra địa chỉ `https://….vercel.app`: mở trên điện thoại bằng Chrome (Android) hoặc Safari (iPhone), cho phép micro / camera khi được hỏi. Có thể "Thêm vào màn hình chính" để mở như app.

- Sửa code: chạy lại `npm run deploy`. Đổi khóa / mô hình trong `.env`: `npm run env:push` rồi `npm run deploy` (biến mới chỉ áp dụng cho bản deploy sau).
- Kiểm tra máy chủ AI: mở `https://<địa chỉ>/api/health` → `"ready": true`, trong `providers` nhà cung cấp nào có `"ready": true` là đã có khóa. Trong app: Khác → Cài đặt → thẻ AI hiện "Sẵn sàng · …".
- Bản Vercel không gọi được Qwen tự cài trong mạng nội bộ (`LOCAL_AI_URL`); chỉ `npm run dev` / `npm run eval` dùng được.
- Từ 25/11/2026 dữ liệu nghiệp vụ (đơn bán, sổ vay, hóa đơn, tồn kho, nhật ký, cài đặt chung) **tự đồng bộ giữa mọi máy cùng cơ sở** qua `api/sync` (bảng `sync_rows` trên Neon), mỗi 15 giây khi app đang mở. Không cần mang file sao lưu từ máy bàn sang điện thoại nữa: đăng nhập là có dữ liệu. Mỗi máy vẫn giữ bản trên localStorage để dùng khi mất mạng. Mỗi máy đang mở app gọi máy chủ 15 giây / lần → Neon thức (tính vào giờ chạy của gói Neon, Free = 100 CU-giờ / tháng); từ 28/11/2026 **không ai thao tác 10 phút thì app thôi hỏi máy chủ** (chip "Tạm nghỉ đồng bộ"), 5 phút sau Neon tự ngủ; chạm / rê chuột / gõ phím là đồng bộ lại ngay.
- Địa chỉ Vercel là **công khai** nhưng phải đăng nhập (mã cơ sở + tài khoản dược sĩ) mới vào được app và gọi được AI. Dữ liệu bán / vay / hóa đơn có bản sao trên từng máy (localStorage), chưa mã hóa: máy dùng chung phải kết thúc ca khi rời quầy. Đặt giới hạn chi tiêu cho từng khóa (OpenAI → Limits; Google AI Studio / Alibaba Model Studio → hạn mức dự án). Khóa Gemini **gói miễn phí** cho phép Google dùng dữ liệu để cải tiến sản phẩm: không dùng gói này cho hóa đơn thật.

---

Ghi chú dành cho Claude / lập trình viên khi tiếp tục làm việc trên repo này. Đọc file này trước, sau đó mới đến [docs/PLAN.md](docs/PLAN.md) (đặc tả) và [docs/Khaosat.md](docs/Khaosat.md) (khảo sát gốc).

## 1. Dự án là gì

Web app nội bộ cho **Nhà thuốc – Khoa Dược Vinmec**, thay sổ giấy và các file Excel rời rạc. App có 3 nghiệp vụ chính, điều hướng bằng **sidebar bên trái**:

1. **Bán lẻ**: thuốc không kê đơn (OTC), thực phẩm chức năng (TPCN), vật tư y tế (VTYT).
2. **Sổ vay thuốc** giữa Nhà thuốc (Y001) và Kho nội trú (Y003), 2 kho của Khoa Dược. Kho HO2 là kho chung toàn viện nên **không** dùng trong sổ vay. Mỗi **mã vay** gồm nhiều thuốc. Xuất file cho tool điều chuyển SAP. Có màn **Thống kê vay thuốc** (thuốc vay thường xuyên theo ngày / tuần / tháng, dự báo nhu cầu).
3. **Sổ hóa đơn** ngoại trú (OPD) / nội trú (IPD), theo luồng: hàng về → nhận HĐ → bàn giao Nghiệp vụ dược (NVD) → nhập hệ thống.

Kèm theo: Tổng quan, Lịch sử bán (đối soát OH/SAP), Danh mục hàng, Sao lưu & khôi phục, Cài đặt.

Đây là **Phase 1 (MVP)**: dữ liệu nghiệp vụ nằm trên trình duyệt (localStorage) và từ 25/11/2026 **tự đồng bộ giữa các máy cùng cơ sở** qua máy chủ (`api/sync`, xem §4 "Đồng bộ giữa các máy"). Từ 20/11/2026 có máy chủ nhỏ cho **đăng nhập** (mã cơ sở → tài khoản dược sĩ, mở rộng cho nhiều bệnh viện: OCP2 đang dùng, Times City / Central Park đã có mã nhưng chưa mở) và **danh mục thuốc chung** toàn hệ thống (chỉ Trưởng khoa thêm / sửa). Từ 23/11/2026 có vai trò **Quản trị** và **phân quyền theo từng chức năng** (Khác → Quản trị).

## 2. Chạy & kiểm tra

- **Chạy:** xem bảng "Lệnh chạy nhanh" ở đầu file. Từ 20/11/2026 mở qua `file://` / trang tĩnh chỉ hiện màn "Cần máy chủ". Trang test `file://` cũ vẫn dùng được nếu gán sẵn `vmhub.session` **và** thay `VM.auth.me` bằng hàm giả trả `{status:200,data:{user:{…}}}` trước `app.js`; test đăng nhập thật thì chạy `DATABASE_URL= POSTGRES_URL= SQLITE_FILE=<scratchpad>/t.db node tools/dev.mjs --port 8197 --no-open`, tạo tài khoản bằng `users.mjs` với **cùng 3 biến đó**, lái Chrome qua DevTools Protocol. **Bắt buộc để trống `DATABASE_URL` / `POSTGRES_URL`:** `.env` trên máy này có `DATABASE_URL` của Neon (CSDL thật của bản Vercel) và `loadEnv` chỉ bỏ qua biến đã có sẵn trong môi trường, nên chỉ đặt `SQLITE_FILE` thì `users.mjs` / `dev.mjs` vẫn ghi vào CSDL thật (22/11/2026 đã lỡ `reset` tài khoản thật OCP2/TK01 như vậy). Từ đó `users.mjs` tự dừng nếu có `SQLITE_FILE` mà vẫn trỏ Postgres, và trên Postgres các lệnh `reset` / `disable` / `enable` / `role` / `facility` phải thêm `--yes`. Trước khi tạo tài khoản thử, xem dòng "Cơ sở dữ liệu" của `dev.mjs` phải là `SQLite <scratchpad>`. Muốn OCR mà không gọi AI thật: thêm `OPENAI_API_KEY= GEMINI_API_KEY= QWEN_API_KEY= LOCAL_AI_URL=http://127.0.0.1:<cổng>/v1` và chạy một máy chủ giả kiểu OpenAI (`/chat/completions`) trả JSON đáp án.
- **Kiểm tra cú pháp:**
  ```bash
  for f in app/assets/js/core/*.js app/assets/js/modules/*.js app/assets/js/app.js; do node --check "$f"; done
  ```
- **Kiểm tra runtime:** dùng Chrome headless (`chrome.exe --headless=new --allow-file-access-from-files --virtual-time-budget=30000 --dump-dom <trang test>`).
  - Trang test là bản sao của `index.html` đặt trong scratchpad, gồm:
    - `<base href="file:///d:/55%20Vinmec/VinmecProject/app/">`;
    - một script chạy trước `util.js`: xóa localStorage, gán sẵn session `vmhub.session`, gom lỗi qua `window.onerror`;
    - một script chạy sau `app.js`: lần lượt bấm qua từng màn và ghi kết quả vào `<pre>`.
  - **Test AI của app** (18/11/2026): không chạy được qua `file://` (cần `api/` cùng tên miền). Dùng một server Node nhỏ trong scratchpad: phục vụ `app/`, `import()` đúng `api/*.js` và gọi `POST(new Request(…))`, thay `globalThis.fetch` tới `api.openai.com` bằng bản giả có ghi lại request; trang test chèn `VM.isHosted = () => true` ngay sau `util.js`. Lái Chrome headless qua DevTools Protocol (WebSocket có sẵn trong Node 22), **không** dùng `--virtual-time-budget` (MediaRecorder cần thời gian thật), thêm `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` để có micro giả. Fetch giả thay cho cả `generativelanguage.googleapis.com` và `dashscope`; đổi khóa qua `/__ctl?nokey|key|qwen|fail=N`. Kết quả (19/11/2026, nhiều nhà cung cấp): 35/35 bước + 2 bước migrate + 10 bước kiểm tra máy chủ (Origin lạ 403, quá cỡ 413, thiếu khóa 503…), 4 lần liền, không lỗi JS. Thử `tools/eval.mjs`: gán `globalThis.fetch` giả rồi `import()` với `--samples <thư mục scratchpad>` (để kết quả không rơi vào `eval/results/` của repo).
  - Lần chạy trước (18/11/2026, sau khi làm giao diện tối giản + chia đôi màn Bán hàng): **61/61** bước đều OK, 2 lần liền, không có lỗi JS. Bước mới / sửa: tab Thuốc lọc danh sách `#posRes` chỉ còn OTC; tiêu đề "Vinmec Pharmacy", ô "Tìm kiếm", không còn Hay bán, nút đổi tên, 5 tab trên 1 hàng, giỏ nằm bên phải; gõ tên + Enter / ↓ Enter / quét mã hàng thêm vào giỏ; 6 mặt hàng trong giỏ thấy hết không cuộn và nút thanh toán không khuất (1440×900); nút "Hiển thị tất cả" ẩn/hiện `.xd` và lưu `vmhub.detail`; Lịch sử bán mỗi mặt hàng 1 dòng, không cuộn ngang.
  - Lần trước (sau khi làm lại Danh mục + màu theo nghiệp vụ): 57/57. Các bước: nhóm Khác + hàm lượng trong dữ liệu mẫu, Esc không bị nuốt sau khi đổi màn, bảng danh mục không cuộn ngang, tab Khác lọc bảng, file mẫu đúng 10 cột (đọc ngược .xlsx), nhập Excel theo mẫu (ĐVT Hộp quy đổi tồn, nhóm Khác, Kho Nhà thuốc → Y001, báo thiếu HSD), form thêm 10 trường, nút Điều chỉnh tồn trong form sửa. Nhập Excel cần chờ tới ~5 giây ảo (readTable chạy bất đồng bộ).
  - Lần trước (sau khi thêm Thống kê vay thuốc + Copy quyết toán trong ngày): 47/47 bước đều OK, không có lỗi JS (2 lần liền). 12 bước mới: lịch sử vay mẫu + migrate, KPI khớp đếm tay theo ngày / tuần / tháng / chiều vay, biểu đồ riêng 1 thuốc, sắp xếp, tìm, xuất Excel, phím Q, copy 3 cột / 3 dòng, giữ số 0 đầu số HĐ, ô ngày là ngày thật. Trước đó: 35/35 sau khi làm lại Sổ vay theo mã vay. Gồm màn chọn nghiệp vụ + phím 1/2/3, tour, tạo mã vay nhiều thuốc (quét → số lượng → cộng dồn → máy quét bắn mã vào ô SL → hàng ngoài danh mục → giữ nháp → Hoàn thành → người vay/cho vay → lưu), trang chi tiết (sửa thông số, gạch sổ từng phần / cả mã vay, xác nhận, hủy), file điều chuyển, thông báo hoàn thành, quét mã hóa đơn, kết thúc ca → vào lại.
  - Trong trang test nhớ tắt tour (`vmhub.tour.<id>` = `{"off":true}`) ở các bước không kiểm tra tour, nếu không tour tự chạy sẽ che màn. Bước kết thúc ca cần chờ tới ~90 giây ảo và `--virtual-time-budget=200000` (IndexedDB chạy bằng thời gian thật nên dưới virtual time đồng hồ ảo bị phóng đại; ngoài đời chỉ vài chục ms).
  - Trong headless, `navigator.clipboard.write` có thể treo: khi test copy hãy thay `VM.copyCells` bằng hàm giả và đọc `copyCells.last` của hàm thật (được gán trước khi ghi clipboard).
  - Chụp màn hình bằng `--screenshot --window-size=1440,900` để soát giao diện.
  - Trên Windows, cửa sổ headless rộng **tối thiểu 500px**. Muốn xem bố cục mobile thì nhúng trang test vào `<iframe style="width:390px">`.
  - Ảnh chụp không theo vị trí cuộn. Phần nằm dưới màn hình thì đưa lên đầu `#view` trước khi chụp.
- **Kiểm tra bảo mật** (30/11/2026, thêm sổ vay / hóa đơn 09/12/2026): `npm run attack` (`tools/attack-test.mjs`) chạy 55 bước (kịch bản tấn công người ngoài + Dược sĩ gọi thẳng API) và kiểm tra nghiệp vụ hợp lệ vẫn chạy. Chạy hoàn toàn trên máy: tự xóa `DATABASE_URL` / `POSTGRES_URL` / khóa AI khỏi môi trường, SQLite tạm trong thư mục tạm của hệ điều hành, `fetch` ra ngoài bị chặn, tự dừng nếu không phải SQLite; `import()` thẳng `api/*.js` (không mở cổng, trừ 1 bước chạy `dev.mjs` ở cổng 8197). Phải ra `55/55 bước đạt` – sửa `api/` mà bước nào "LỌT" là đã mở lại lỗ hổng. Thêm kịch bản mới vào file này, mỗi lỗ hổng 1 bước "Tấn công" (phải CHẶN) + 1 bước "Hợp lệ" (phải CHẠY).
- Repo chưa có test tự động cho giao diện. Khi thêm, ưu tiên Playwright chạy trên `file://`.

## 3. Kiến trúc & quy ước code

- **HTML/CSS/JS thuần, không build, không thư viện ngoài.** Script thường (không phải ES module), dùng chung namespace `window.VM`. Lý do: phải chạy được qua `file://` và khi mất mạng.
- **Thứ tự nạp** trong `index.html` là bắt buộc: `core/util` → `store` → `xlsx` → `backup` → `auth` → `drugs` → `sync` → `ai` → `settle` → `loancat` → `ui` → `tour` → `modules/*` (… `master`, `backup-view`, `settings`, `admin`) → `app.js`.
  - Module mới phải thêm `<script>` vào trước `app.js`.
  - Thứ tự các thẻ `<script>` cũng chính là thứ tự xuất hiện trên menu.
- Mỗi file bọc trong `(function (VM) { 'use strict'; ... })(window.VM);`.

| File                                                           | Xuất ra                                                                                                                                                                                                                                                                         | Vai trò                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/util.js`                                               | `VM.$, $$, esc, icon, money, num, fmtDate, fmtDT, ymd, iso, daysUntil, hoursSince, ago, parseDate, parseNum, normalize, search, uid, debounce, download, sum, fileStamp, gs1, gtinKey, gtinCheck, isLocalUrl…`                                                                | Tiện ích. `search()` là fuzzy, bỏ dấu tiếng Việt. `gs1()` đọc mã DataMatrix GS1 (AI 01/17/10/21). `isLocalUrl()` nhận diện địa chỉ trong mạng nội bộ                                                                                                                                                                                                                                        |
| `core/store.js`                                              | `VM.store`                                                                                                                                                                                                                                                                     | State duy nhất, lưu vào localStorage, nhật ký (audit), dữ liệu mẫu, quy tắc nghiệp vụ. Thêm `matchScan(raw)`, `productFreq()`, `topProducts(n)`, `peopleFreq()`, `LOAN_STORES` / `loanStores()` (chỉ Y001, Y003), `loanGroup(l)`, `loanVouchers(list?)`, `voucherStatus(lines)`, `voucherOpen(v)`, `loanCode(peek)`, `CATEGORIES` (otc / supp / device / other) + `catOf(p)` |
| `core/xlsx.js`                                               | `VM.xlsx.exportXlsx(sheets, filename)`, `readTable(file)`, `readSheets(file)` (mọi sheet: `[{name, rows}]`)                                                                                                                                                                                                                    | Tự ghi/đọc .xlsx (zip không nén) và CSV, không cần thư viện                                                                                                                                                                                                                                                                                                                                               |
| `core/backup.js`                                             | `VM.backup`                                                                                                                                                                                                                                                                    | Snapshot IndexedDB, file JSON có checksum FNV-1a, ghi thư mục bằng File System Access API                                                                                                                                                                                                                                                                                                                       |
| `core/auth.js` | `VM.auth = { me, facility, login, changePassword, logout, api, expired, toLocal, lastFacility, rememberFacility, onExpired, passwordProblem, IDLE_MIN, isLocked, setLocked, hold, held }` | Gọi `api/auth`. Mã phiên nằm trong cookie HttpOnly (JS không đọc được); `vmhub.session` chỉ để vẽ giao diện. `api()` gặp 401 → `expired()` → `app.js` đưa về màn đăng nhập (chỉ tab đang trong ca). Màn hình đang khóa (`isLocked()`): `api()` không gọi máy chủ, 401 bị bỏ qua. `hold(key, on)`: việc dài không cần chạm máy, không tính là không thao tác. Trang tĩnh / `file://` → `noServer` |
| `core/drugs.js` | `VM.drugs = { sync, save, bulk, remove, apply, payload, localOnly, isHead, start, MASTER, lastAt }` | Danh mục thuốc chung (`api/drugs`). Đồng bộ khi vào ca, mỗi 5 phút, khi quay lại tab, khi có mạng. Mặt hàng trên máy nối với thuốc trên máy chủ qua `drugId` (lần đầu khớp theo mã hàng) + `drugVersion`. Chỉ ghi đè trường `MASTER`; tồn / lô / HSD / tồn tối thiểu là của từng cơ sở (đồng bộ qua `core/sync.js`). Mặt hàng mới tạo từ danh mục chung có id cố định `pd_<mã thuốc>` (từ 25/11/2026) để các máy không tạo 2 mặt hàng khác id. `remove(list)` (28/11/2026) xóa thuốc trên máy chủ (`api/drugs` action `delete`) rồi bỏ mặt hàng trên máy; `sync()` nhận `deleted[]` (từ `drug_log`) → máy / cơ sở khác tự bỏ mặt hàng nối với thuốc đã xóa |
| `core/sync.js` | `VM.sync = { start, run, soon, flush, rejoin, status, pulling, asleep, IDLE, onChange, device }` | Đồng bộ dữ liệu nghiệp vụ giữa các máy cùng cơ sở (`api/sync`), xem §4 "Đồng bộ giữa các máy". `start()` gọi trong `enter()` của `app.js`; `flush()` trước khi kết thúc ca; `rejoin()` sau khi khôi phục / đặt lại ứng dụng |
| `core/ai.js`                                                 | `VM.ai = { MODES, OCR_MODES, PROVIDERS, health, usesApp, listen, ocrInvoice, parseXmlInvoice, parseInvoiceCode, track, pct, ping, sttSupported }`                                                                                                                              | Giọng nói và OCR gọi máy chủ nội bộ (hàm `guard` chặn địa chỉ ngoài), hoặc **AI của app** (`api/stt`, `api/ocr` trên Vercel / `npm run dev` → OpenAI / Gemini / Qwen). Đọc XML hóa đơn điện tử và mã QR / chuỗi tra cứu HĐĐT (`parseInvoiceCode`). Đo độ chính xác thực tế vào `state.aiStats`                                                            |
| `core/settle.js` | `VM.settle = { readFiles, parseSheet, guessBook, save, sheets, remove, match, why, summary, open, BOOK }` | **File quyết toán** → tự xếp hóa đơn vào sổ Ngoại trú / Nội trú (xem §4 "Sổ theo file quyết toán"). Đọc .xlsx (mọi sheet, `VM.xlsx.readSheets`) / .csv, cột theo tiêu đề; `match(hóa đơn)` khớp số HĐ rồi dòng hàng; hộp "File quyết toán" (`open`) có 2 ô riêng Ngoại trú / Nội trú |
| `core/loancat.js` | `VM.loanCat = { readFile, parseSheet, save, mergePlan, merge, addOne, remove, info, items, find, forProduct, productOf, scan, search, open, waiting }` | **Danh mục thuốc vay** của Sổ vay (xem §4 "Danh mục thuốc vay"): đọc file (3 cột Mã thuốc / Tên thuốc / ĐVT), lưu `state.loanCatalog`, tra mã (`find`, `scan`), tìm nhanh (`search`), hộp tải file (`open`) |
| `core/ui.js`                                                 | `VM.ui`                                                                                                                                                                                                                                                                        | Shell gồm thanh biểu tượng (rail) và rèm (curtain), hash router `#/<id>/<arg>`, modal, confirm, toast, `done` (thông báo hoàn thành), print, `register`, `suggest` (danh sách gợi ý thả nổi), `catBar` (tab nhóm hàng, dùng chung cho Bán hàng và Danh mục), `unitPick` / `bindUnitPick` (ô chọn ĐVT). Nút `#detailBtn` (Hiển thị tất cả / Thu gọn) và `#tourBtn` (?) trên thanh tiêu đề; `fitTop` thu gọn thanh tiêu đề khi tiêu đề bị che                       |
| `core/tour.js`                                               | `VM.tour = { start, auto, has, reset, clearSession, prefs, active }`                                                                                                                                                                                                           | Hướng dẫn ban đầu dạng spotlight. Tự chạy lần đầu mở mỗi màn có `tour`; lần đầu tiên kèm các bước chung của khung (rail, rèm, sao lưu, kết thúc ca, nút ?)                                                                                                                                                                                                                           |
| `modules/*.js`                                               | `VM.pos`, `VM.loans`, `VM.invoices`, `VM.catalog`                                                                                                                                                                                                                        | Mỗi màn là một module. `loan-stats.js` (id `loanstats`, nhóm `loans`) là màn Thống kê vay thuốc, nạp ngay sau `loans.js`                                                                                                                                                                                                                                                                         |
| `api/*.js` (gốc repo, **không** nằm trong `app/`) | Vercel Functions (ES module, `export function GET/POST(Request)`): `ocr.js`, `stt.js`, `health.js`, dùng chung `_lib.js`, `_prompt.js` (prompt OCR), `_providers.js` (OpenAI / Gemini / Qwen / tự cài); file bắt đầu bằng `_` không thành đường dẫn | Máy chủ AI của bản Vercel và `npm run dev`. `package.json` có `"type":"module"` cho thư mục này                                                                                                                                                                                                                                                                                                      |
| `tools/*.mjs`, `tools/prices.json`                         | `npm run dev`, `eval`, `eval:samples`, `env:push`                                                                                                                                                                                                                        | `dev.mjs` chạy app + `api/` ở cổng 8095 với khóa trong `.env`; `eval.mjs` chấm điểm các nhà cung cấp; `make-samples.mjs` sinh hóa đơn / câu nói mẫu hư cấu; `env-push.mjs` đẩy biến `.env` lên Vercel; `prices.json` giá tham khảo để tính chi phí                                                                                                                     |
| `api/auth.js`, `api/drugs.js`, `api/admin.js`, `api/_auth.js`, `api/_perms.js`, `api/_db.js`, `tools/users.mjs` | – | Đăng nhập, phân quyền và danh mục thuốc chung (xem §7). `_db.js`: Postgres (Neon, khi có `DATABASE_URL`) hoặc SQLite `data/vinmec.db` (`node:sqlite`), cùng một bộ SQL tham số `$1…`; **schema 2** (23/11/2026) thêm `facilities.perms` + vai trò `admin`, tự nâng CSDL cũ (`upgrade()`, SQLite dựng lại bảng `users`); **schema 3** (25/11/2026) thêm `sync_head` + `sync_rows` cho `api/sync.js` (đồng bộ dữ liệu nghiệp vụ, xem §4). `_perms.js`: danh sách chức năng `FEATURES`, quyền mặc định, `permsOf(role, facilityPerms)`. `admin.js`: tài khoản + bảng phân quyền của cơ sở mình. `users.mjs`: tạo / đặt lại / khóa tài khoản, bật cơ sở, xem phân quyền |
| `modules/admin.js` | – | Màn **Quản trị** (`#/admin`, `#/admin/perms`, nhóm Khác, `perm: 'users'`): bảng tài khoản (thêm → mật khẩu tạm hiện 1 lần, sửa, đặt lại MK, khóa / mở) + bảng phân quyền Trưởng khoa / Dược sĩ (chỉ Quản trị sửa) |
| `tools/ai-local.mjs`, `chay-ai.bat` | `npm run ai` | Mô hình AI trên máy: tải llama.cpp (bản CPU Windows) + mô hình GGUF (`MODELS`: qwen3-vl-4b mặc định khi RAM ≥ 8 GB, qwen3-vl-2b cho máy ít RAM; qwen3.5-2b, gemma-3-4b đo kém, không khuyến nghị; báo trước nếu ổ không đủ chỗ) vào `LOCAL_AI_DIR` (mặc định `../AI-cuc-bo`, ngoài git), chạy `llama-server` kiểu OpenAI ở `LOCAL_AI_URL` (cổng 8081). `cliProvider()` cho `eval.mjs --cli` gọi thẳng `llama-mtmd-cli` (không cần máy chủ; **không** truyền `--log-disable` – mất luôn chữ trả về) |
| `serve.py`, `chay.bat`                                     | –                                                                                                                                                                                                                                                                               | Chạy app ở máy local (xem đầu file)                                                                                                                                                                                                                                                                                                                                                                            |
| `app.js`                                                     | `VM.app = { logout, start, chooser, changePassword, boot }`                                                                                                                                                                                                                                                   | `boot()` hỏi máy chủ (`VM.auth.me`) → mã cơ sở → đăng nhập → đổi mật khẩu tạm → chọn nghiệp vụ; F5 khi đang trong ca thì vào thẳng màn đang dùng; kết thúc ca (xóa phiên trên máy chủ), đổi mật khẩu                                                                                                                                                                                                                                                                                                                                                                           |

**Điều hướng:** rail bên trái có 3 biểu tượng nghiệp vụ là `retail` (Bán lẻ), `loans` (Sổ vay), `invoices` (Hóa đơn), cộng nút "Khác" (`system`: Tổng quan, Sao lưu, Cài đặt).

- Bấm một biểu tượng thì mở **rèm** liệt kê các module của nhóm đó và các mục con `subs()` của từng module. **Sổ vay và Hóa đơn không có rèm** (bỏ 19/11/2026 theo yêu cầu khoa, thao tác ngay trên màn): nhóm khai báo `noCur: true` trong `GROUPS` (`ui.js`), `route()` gắn `#app.no-cur` → ẩn rèm, nút ☰, scrim; bấm biểu tượng Sổ vay / Hóa đơn luôn về trang chính của nhóm (VD từ Thống kê vay về Sổ vay). Hai nhóm này vì thế không còn hộp phím tắt dưới rèm (phím vẫn chạy, có ghi trên nút / trong hướng dẫn ?). Đường dẫn `#/loans/new`, `#/loanstats/week`, `#/invoices/qt`, `#/invoices/no_invoice`… vẫn mở được. Bán lẻ và Khác giữ rèm như cũ.
- Bấm lại biểu tượng của nhóm đang mở thì thu/mở rèm. Trạng thái rèm lưu ở `vmhub.curtain`.
- Mục có `hot: true` được tô vàng nhẹ để dược sĩ dễ thấy.
- Màn < 768px: rail thành thanh tab dưới đáy, rèm thành ngăn kéo.

**Mẫu một module:**

```js
VM.ui.register({ id, title, group: 'retail'|'loans'|'invoices'|'system', icon,
  head: 'V-Pharma Hub' /* tùy chọn: chữ trên thanh tiêu đề thay cho title (rèm vẫn dùng title) */,
  detail: true /* tùy chọn: hiện nút "Hiển thị tất cả" cho màn có thông tin phụ .xd */,
  hot: true /* tùy chọn: tô nổi bật trên rèm */,
  perm: 'loans' /* tùy chọn: quyền cần có (api/_perms.js FEATURES); không có quyền → ẩn khỏi rail / rèm / màn chọn nghiệp vụ, mở đường dẫn thì hiện "chưa được cấp quyền" */,
  render(view, topActions, arg) { ...; return cleanupFn /* tùy chọn */ },   // arg lấy từ #/<id>/<arg>
  badge: () => ({ n, soft, title }) /* tùy chọn, hiện số trên rail và rèm */,
  subs: () => [{ arg, label, n, tone: 'bad'|'warn', hot }] /* tùy chọn, mục con trên rèm */,
  keys: [['F2', 'Tìm hàng'], …] /* tùy chọn, hộp phím tắt dưới rèm */,
  tour: () => [{ el: '#selector', alt: '#selectorDuPhong', title, text /* HTML tĩnh, không chèn dữ liệu người dùng */ }] /* tùy chọn */ });
```

**Thông báo hoàn thành:** sau mỗi thao tác xong (gạch sổ, lưu, thanh toán, bàn giao, khôi phục, xuất Excel…) gọi `VM.ui.done(title, sub, { action: {label, fn}, ms })`.

- Thẻ có dấu ✓ xanh hiện ở giữa phía trên màn hình, tự tắt sau 2,6 giây (5 giây nếu có nút). Không chặn thao tác tiếp theo.
- `VM.xlsx.exportXlsx` tự gọi `done('Đã xuất file Excel', tên file)`.
- `toast` chỉ dùng cho tin nhỏ, lặp nhiều (VD "Đã thêm X" khi quét ở POS) và cho cảnh báo / lỗi.

**Hướng dẫn ban đầu (`tour`):** bước nào không tìm thấy phần tử đang hiện trên màn thì tự bỏ.

- Module có nhiều màn con khai báo thêm `tourKey: () => 'loans:new'` để mỗi màn con được tính "đã xem" riêng. Sổ vay dùng `loans` / `loans:new` / `loans:detail`.
- Xong hết các bước: ghi `seen[id]`, không tự hiện lại cho màn đó.
- "Bỏ qua" / Esc: chỉ ẩn trong phiên này, lần vào ca sau hiện lại.
- Tick "Không hiện lại lần sau": ghi `off: true`, tắt tự hiện cho mọi màn. Vẫn xem lại được bằng nút ?.
- Khi tour mở, phím → / Enter / ← / Esc bị tour giữ lại, không lọt xuống phím tắt của màn.

**Ô gợi ý thả nổi:** `VM.ui.suggest(input, { items(q), head(q), empty(q), min, beforeEnter(e) })`.

- Hỗ trợ ↑ ↓ Enter Esc.
- `beforeEnter` dùng cho máy quét mã vạch: chuỗi quét kết thúc bằng Enter.

**Quy tắc bắt buộc khi viết code:**

- **Luôn `esc()`** mọi dữ liệu người dùng trước khi chèn vào `innerHTML`.
- Sửa state theo đúng trình tự: đổi `VM.store.state` → `VM.store.log(action, entity, detail, ref)` → `VM.store.save('<lý do>')`.
  - `save` tự tăng `meta.rev` rồi báo cho các listener.
  - Lý do `'restore'` hoặc `'external'` (thay đổi từ tab khác) làm cả màn hình vẽ lại.
- **Icon:** `VM.icon('name', 's')` dùng sprite SVG trong `index.html`. Muốn icon mới thì thêm `<symbol id="i-...">` vào sprite.
- **Hộp thoại:** dùng `VM.ui.modal({ title, sub, ic, size: ''|'lg'|'xl', body, foot, onMount(el, close), onClose, dismissable })`.
- **Xác nhận:** `await VM.ui.confirm({ title, message, ok, danger, input: { label, required, options } })` trả về `false`, `true` hoặc chuỗi đã nhập.
- **Hủy, không xóa:** đơn, phiếu vay, hóa đơn bị hủy chỉ đổi trạng thái và bắt buộc có lý do. Lịch sử luôn được giữ.
- **Thao tác nguy hiểm** phải gõ `XOA` để xác nhận và phải tạo snapshot trước khi chạy. Ngoại lệ do khoa yêu cầu: **Xóa mặt hàng** ở Danh mục chỉ cần bấm xác nhận (vẫn tạo snapshot).

## 4. Dữ liệu

**Các khóa lưu trữ (localStorage):**

| Khóa                        | Nội dung                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `vmhub.state.v1`           | Toàn bộ state                                                                                                                   |
| `vmhub.session`            | Người đang trong ca (bản sao thông tin từ máy chủ: `id` = tên đăng nhập in hoa, `roleKey` admin/head/pharmacist, `head`, `admin` (= vai trò Quản trị), `perms[]`, `facility`, `facilityName`). Chỉ để vẽ giao diện; quyền thật do máy chủ kiểm tra. Kiểm tra quyền trong code: `VM.store.can('<chức năng>')` (phiên cũ chưa có `perms`: Trưởng khoa đủ quyền, Dược sĩ quyền mặc định) |
| `vmhub.facility`           | Cơ sở nhập lần trước `{code, name}`, điền sẵn ở bước mã cơ sở |
| `vmhub.draft.<userId>`     | Giỏ hàng POS đang dở                                                                                                          |
| `vmhub.lastUser`           | Tên đăng nhập gần nhất (điền sẵn, không lưu mật khẩu)                                                                                                   |
| `vmhub.curtain`            | Rèm chức năng đang mở (`1`) hay thu gọn (`0`). Thay cho `vmhub.sidebarMini` cũ                                       |
| `vmhub.lastDownload`       | Lần tải file sao lưu gần nhất                                                                                                |
| `vmhub.folderWrite`        | Lần ghi thư mục sao lưu gần nhất                                                                                            |
| `vmhub.lastHome`           | Nghiệp vụ chọn lần trước ở màn chọn nghiệp vụ (`pos` / `loans` / `invoices`), được đánh dấu "Lần trước" |
| `vmhub.tour.<userId>`      | Hướng dẫn ban đầu của từng người: `{off, seen:{<moduleId>:true, __shell:true}}`                                        |
| `vmhub.loanDraft.<userId>` | Mã vay đang tạo dở: `{items[], step:'scan'                                                                                    |
| `vmhub.loanStats`          | Lựa chọn ở màn Thống kê vay: `{g:'day'                                                                                      |
| `vmhub.detail`             | Nút "Hiển thị tất cả": `1` hiện thông tin chi tiết (`.xd`), `0` / không có = tối giản (mặc định)             |
| `vmhub.qtDay`              | Lựa chọn ở hộp Copy quyết toán trong ngày: `{by:'recv'                                                                     |
| `vmhub.loanDir`            | Chiều vay đang lọc ở Sổ vay: `''` cả 2 chiều, `Y001` Nhà thuốc vay, `Y003` Kho nội trú vay |
| `vmhub.xlsRange`           | Lựa chọn ở hộp Xuất Excel theo thời gian: `{sales / loans / invoices: {mode, from, to, view}}`, mode = day / week / month / range / all |
| `vmhub.toolCopy`           | Hộp "Copy cho file tool" ở hóa đơn: `{money:'inv'|'line', head}` |
| `vmhub.device`             | Mã ngẫu nhiên của trình duyệt này (`core/sync.js`), máy chủ dùng để biết mã vay / mã đơn trùng là do máy khác tạo |
| `vmhub.act`                | Thời điểm thao tác cuối (ms), dùng chung giữa các tab để khóa màn hình khi không thao tác (ghi ≤ 1 lần / 10 giây) |
| `vmhub.lock`               | `{at, id}` khi màn hình đang khóa; tab khác thấy khóa theo, bị xóa thì mở theo (cùng người) / về màn đăng nhập (người khác) |
| `vmhub.sync`               | Trạng thái đồng bộ: `{epoch, fac, joined, cur:{r,c,i} /* con trỏ tải về */, h:{'coll/id': mã băm lần đồng bộ trước}, st:{productId: tồn lúc đồng bộ trước}, at}`. Xóa khóa này = lần sau nối lại từ đầu (gộp, không mất dữ liệu) |

IndexedDB `vmhub-backup` (**version 2**) có 2 store: `snapshots` (giữ 30 bản, có chỉ mục `at`) và `kv` (handle của thư mục sao lưu).

- Dọn bản cũ (`prune`) và lấy bản mới nhất khi khởi động đều đi qua chỉ mục `at`, không nạp dữ liệu snapshot. Chỉ màn Sao lưu mới gọi `list()` (đọc hết).
- Nâng từ v1 lên v2 tự tạo chỉ mục. Kết nối có `onversionchange` → tự đóng để lần nâng cấp sau không bị tab cũ chặn; nếu bị chặn thì hiện toast nhắc đóng tab khác.

**Cấu trúc state** (`schema: 1`):

```
meta{createdAt,updatedAt,rev,demo}
settings{pharmacyName, counter, bank{bin,account,owner}, stores[{code,name,plant,fundsCenter}],
         suppliers[], loanOverdueHours=48 /* "chưa gạch sổ sau 2 ngày", migrate 24 → 48 một lần (seq.loan48) */, expiryWarnDays=90, priceDiffPct=5, snapshotMinutes=15,
         transfer{plant='1000', fundsCenter='1000', unit:'base'|'loan', fillLot=true /* từ 23/11/2026, migrate một lần (seq.lotFill) */},
         ai{stt:'off'|'local'|'server'|'app'|'cloud', ocr:'lan'|'app', ocrProvider, sttProvider /* 'auto'|'openai'|'gemini'|'qwen'|'local' */, sttUrl, ocrUrl, ocrModel, allowPublic=false}}
aiStats{ocr{docs,fields,kept}, voice{n,top1}, by{'ocr:<nhà cung cấp>/<mô hình>':{docs,fields,kept}, 'voice:<…>':{n,top1}}}   // độ chính xác đo tại khoa
staff[{id,name,role,store,admin}]
products[{id,code,sap,gtin,name,strength,ingredient,category:'otc'|'supp'|'device'|'other',group,store,units[{name,factor,price}],defaultUnit,stock,lot,expiry,minStock,active,image}]
sales[{id,code,createdAt,sellerId,sellerName,customer /* họ và tên khách */,dob /* ngày sinh yyyy-mm-dd, từ 02/12/2026 */,pid /* chỉ đơn cũ */,items[{productId,code,sap,name,lot,unit,factor,qty,price,listPrice,total,special,seller}],total,payment:'qr'|'cash',status,recon:'pending'|'done',demo}]
loans[{id,group,line,code,createdAt,createdBy,from,to,productId,itemCode,sap,name,unit,qty,lot,expiry,lotSrc:'gs1'|'catalog'|'manual',borrower,lender,note,confirmedBy,confirmedAt,returns[{at,qty,ref,by,note}],edits[{at,by,what}],cancelled,cancelReason,sapExport{at,by,qty,how}}]
      // mỗi phần tử là MỘT THUỐC; các thuốc cùng mã vay có chung `group` (VAY-yyyymmdd-001), `line` = 1,2,3…, `code` = group/line.
      // Dữ liệu cũ không có group → loanGroup(l) = l.code (mỗi phiếu cũ là 1 mã vay 1 thuốc).
invoices[{id,book:'OPD'|'IPD',receivedAt,supplier,sellerTax,invoiceSymbol,invoiceNo,invoiceDate,refNo,prNo,poNo,itemCount,receivedBy,pharmacyReceiver,nvdReceiver,nvdAt,grNo,
          subtotal,tax,total,totalQty,taxByRate,source:'xml'|'ocr',lines[{code,name /* tên trên HĐ, giữ nguyên */,country,lot,expiry,unit,qty,price,discount,taxRate,amount,oh /* mã OH thuốc hệ thống */,ohName /* tên + hàm lượng hệ thống */,pid,pidBy:'auto'|'mem'|'user'|'none'}],status,history[{at,by,action}],note,
          bookSrc:'qt'|'manual' /* sổ lấy theo file quyết toán hay dược sĩ chọn (26/11/2026; HĐ cũ không có) */, qtRef{file,sheet,by:'invoice'|'lines'}}]
loanCatalog[{id:'lc_<thời điểm>_<n>', file, sheet, part, at, by, rows:[[mã thuốc, tên thuốc, ĐVT]]}]
      // danh mục thuốc vay đang dùng (file mới nhất), chia phần ≤ ~180 KB / bản ghi; file mới thay toàn bộ
settlements[{id:'qt_<băm file+sheet>[_n]',book:'OPD'|'IPD',file,sheet,part,at,by,cols[],rows[{inv,pr,po,oh,sap,sup,name,unit,plan,got,left,arr,date}]}]
      // file quyết toán đã nhập: 1 sheet = 1 bản ghi (sheet lớn chia nhiều phần ≤ ~180 KB vì máy chủ nhận ≤ 300 KB / bản ghi)
seq{ VAY<yyyymmdd>, ORD<yyyymmdd>, demoLoanHist, demoQtDay, demoCat2, demoCat3 }   audit[{at,userId,user,action,entity,ref,detail}] (tối đa 3000 dòng)
```

**Quy tắc quan trọng:**

- **TẠM TẮT tồn / lô / HSD** (28/11/2026, góp ý của khoa): `TRACK_STOCK = false` trong `core/store.js` (xuất `VM.store.TRACK_STOCK`). Lý do: danh mục nhập từ file của khoa không có tồn / HSD → mọi thuốc "Hết hàng", Bán hàng không chọn được. Khi tắt: `sellable(p)` = chỉ cần đang bán, `productIssue(p)` chỉ còn "Ngừng bán"; Bán hàng không chặn vượt tồn, không pill tồn thấp, giỏ không hiện lô / HSD / tồn; Danh mục ẩn cột Tồn / Hạn dùng / Số lô, bộ lọc "Cần chú ý" (`#/catalog/alert` → Đang bán), nút Điều chỉnh tồn, ô tồn / HSD / lô / tồn tối thiểu trong form (lưu giữ nguyên giá trị cũ; Dược sĩ chỉ xem, nút Đóng); nhập Excel không bắt HSD, ẩn ô "Cập nhật cả số lượng tồn"; Tổng quan không nhắc hết hàng / cận hạn. Bán vẫn trừ `stock` (không âm), Sổ vay / xuất Excel giữ nguyên. **Bật lại:** đổi thành `true` – mọi chỗ trên hiện lại.
- **Giá bán tới 3 chữ số thập phân** (10/12/2026, khoa yêu cầu – VD `96.377,125 đ`): `units[].price` lưu số làm tròn 3 số lẻ (`VM.r3`), **không** làm tròn về đồng nữa. **Dấu: `.` chỉ ngăn cách hàng nghìn, `,` chỉ đứng trước phần lẻ** (khoa chọn 10/12/2026; trước đó `2,906` / `125,125` bị đọc thành 2906 / 125125). Ô giá gõ tay dùng `VM.priceIn` (đúng quy ước trên, sai dạng như `96377.125` / `1.25` → `NaN` → form báo lỗi, không đoán); ô giá phải có thuộc tính `data-price` – `VM.ui.bindPrice(root)` (modal tự gọi) thêm dòng `.price-say` ngay dưới ô: `= 2.906 đ · Hai nghìn chín trăm lẻ sáu đồng` (`VM.moneyWords`, phần lẻ đọc "phẩy …", dùng "lẻ" không dùng "linh") hoặc dòng đỏ `VM.ui.PRICE_BAD`; rời ô thì viết lại dạng `96.377,125`. Đang dùng ở form Danh mục (cả ĐVT lớn hơn), Danh mục chung → Thêm 1 thuốc, Bán hàng → Thêm hàng mới. Giá đọc từ file dùng `VM.parsePrice`: ô số giữ nguyên, ô chữ theo quy ước Việt Nam; chỉ chữ không thể là kiểu Việt Nam mới đọc kiểu Anh (`1,250,000`, `96,377.125`, `96377.125`, `12.5`). **Không** dùng `parseNum` cho giá (nó đọc `96377.125` thành 96377125). Hiện đơn giá bằng `VM.priceText` (giữ số lẻ), `money()` vẫn tròn đồng cho tổng. Bán hàng: thành tiền từng dòng = `r3(SL × đơn giá)`, **tổng đơn (tiền mặt / QR) làm tròn tới đồng**. Máy chủ: `drug_units.price` NUMERIC(16,3) (schema 4; Postgres tự `ALTER COLUMN`, SQLite cột cũ vẫn lưu được số lẻ), `api/drugs` làm tròn 3 số lẻ, từ chối giá ≤ 0 sau làm tròn. Ô nhập giá `inputmode="decimal"`.
- **Tồn kho** luôn tính theo **đơn vị nhỏ nhất** (`factor = 1`). Số lượng bán × `factor` sẽ trừ vào `stock`. Hủy đơn thì cộng trả lại.
- **Mã chứng từ:**
  - Đơn bán: `ORD-yyyymmdd-<mã quầy>-0001`. Mỗi máy phải đặt **mã quầy riêng** để không trùng mã.
  - Mã vay: `VAY-yyyymmdd-001` (lưu ở `group`); mỗi thuốc trong mã vay có `code` = `VAY-yyyymmdd-001/1`, `/2`…
  - Bộ đếm lưu trong `state.seq`.
- **Đồng bộ giữa các máy** (25/11/2026, `core/sync.js` + `api/sync.js`; trước đó mỗi máy một bộ dữ liệu riêng nên "máy tôi khác máy bạn tôi"):
  - Đơn vị đồng bộ là **bản ghi**: 1 phần tử của `sales` / `loans` / `invoices` / `settlements` / `loanCatalog` / `products` / `audit` (theo `id`), 1 khóa của `settings` (trừ `counter`, `ai`), `staff` (khóa `settings/__staff`), 1 khóa của `seq`. **Không** đồng bộ: `aiStats`, `meta`, giỏ hàng / mã vay đang làm dở, tour, cài đặt hiển thị. Bản ghi không có `id` hợp lệ (`[A-Za-z0-9_.:-]{1,120}`) bị bỏ qua.
  - Máy chủ: bảng `sync_rows (facility, coll, id, data, num, deleted, rev, dev, grp, …)` + `sync_head (facility, rev)`. Mỗi lần gửi là 1 giao dịch: tăng `sync_head.rev` trước (khóa dòng → các lần gửi của cùng cơ sở xếp hàng), mọi bản ghi gửi lên mang `rev` đó. Tải về theo con trỏ `(rev, coll, id)`, tối đa 1.000 bản ghi / 2,5 MB một trang. Chỉ thấy dữ liệu **cơ sở của mình** (`user.facility`).
  - Trình duyệt: biết bản ghi đã đổi bằng cách so mã băm (cyrb53 của `JSON.stringify`) với `vmhub.sync.h`. Vòng đồng bộ = tải về → gửi lên, mỗi 15 giây khi tab đang hiện, 1,5 giây sau mỗi `save()`, khi quay lại tab / có mạng lại; trước khi kết thúc ca gửi nốt (`flush`, chờ tối đa 6 giây). Gửi theo lô ≤ 300 bản ghi / 1,8 MB, các thuốc cùng mã vay luôn chung 1 lô. Ghi state (`save('sync')`) và `vmhub.sync` trong **cùng một đoạn code đồng bộ** – đừng tách bằng `await`, lệch nhau sẽ làm tồn kho bị cộng 2 lần.
  - **Gộp:** máy gửi sau thắng theo từng bản ghi, trừ: **tồn kho** gửi chênh lệch `sd` (máy chủ cộng dồn vào `num` → 2 quầy cùng bán 1 thuốc không mất lượt trừ); `loans.returns`, `loans.edits`, `invoices.history` nối thêm, không ghi đè (2 người gạch sổ cùng lúc giữ cả 2 lần); `seq` lấy số lớn nhất; `audit` chỉ thêm. Bản ghi máy này đang sửa dở mà máy khác cũng đổi: giữ bản trên máy (gửi sau), tồn kho tính lại = tồn máy chủ + phần máy này đổi.
  - **Quyền** (kiểm tra trên máy chủ, bản ghi bị từ chối trả về bản trên máy chủ): `sales` cần `pos`, `loans` và `loanCatalog` cần `loans`, `invoices` và `settlements` cần `invoices`; `settings/bank` cần `bank`, `suppliers` cần `invoices` hoặc `settings`, `transfer` cần `loans` hoặc `settings`, khóa khác + `__staff` cần `settings`; `products` / `audit` / `seq` chỉ cần đăng nhập.
  - **Máy chủ kiểm tra từng bản ghi** (30/11/2026, `vet()` trong `api/sync.js`; trước đó Dược sĩ gọi thẳng API sửa được giá thuốc, xóa sổ vay, hủy đơn người khác, ghi nhật ký giả tên – xem §8):
    - `products`: thông tin gốc (`MASTER`: mã, tên, giá / ĐVT, GTIN, nhóm, đang bán…) luôn lấy từ bảng `drugs` theo `drugId` – ai gửi gì cũng bị ghi đè; người không có `catalog_edit` không tạo được mặt hàng ngoài danh mục chung, không đổi `drugId`, chỉ đổi được tồn / lô / HSD / tồn tối thiểu. `core/drugs.js` cũng áp lại danh mục chung khi thông tin gốc trên máy lệch (dù cùng `drugVersion`).
    - `sales`: người không có `catalog_edit` (Dược sĩ) không gửi được đơn có dòng hàng ngoài danh mục (`special: true`) mà bản trên máy chủ chưa có (`addsSpecial`, 30/11/2026) – bị từ chối, đơn chỉ còn trên máy đó. Đơn mới bị đóng dấu `sellerId` / `sellerName` = người đang đăng nhập. Đơn đã có: người bán sửa / hủy được đơn của mình **trong ngày** (giờ Việt Nam); người khác chỉ đổi được `recon` / `reconAt` / `reconBy` (đánh dấu đã nhập OH/SAP); có `cancel_any` thì làm gì cũng được.
    - `loans` (09/12/2026, `vetLoan`): ai có quyền `loans` cũng sửa được nội dung dòng vay **kể cả số lượng** (khoa chọn), nhưng: `group` / `line` / `code` / `createdAt` / `createdBy` không đổi sau khi tạo (dòng mới: `createdBy` / `createdById` = người đăng nhập); **lịch sử sửa (`edits`) do máy chủ ghi** – dòng đã có trên máy chủ thì bỏ `edits` máy gửi, máy chủ so với bản cũ rồi thêm `{at, by, byId, srv:1, what:'số lượng: 5 → 7 · …'}` (trường theo `LOAN_FIELDS`, không tính `productId`); gạch sổ (`returns`) lần cũ không sửa / bớt được (so theo `id`), lần mới cần SL nguyên ≥ 1 và được đóng dấu `acct` / `acctId`, tổng đã gạch ≤ SL vay (sửa SL nhỏ hơn số đã gạch bị từ chối); `confirmedAt` đã có thì giữ; hủy phải có lý do, không hủy dòng đã gạch, `cancelledBy` do máy chủ ghi; **đã hủy thì khóa hẳn** (không bỏ hủy). Mã vay / `code` phải khớp `^[A-Za-z0-9_./:-]{1,80}$` (chặn chèn HTML). Giờ do máy gửi được giữ (làm việc ngoại tuyến) trừ khi sai dạng / ở tương lai > 5 phút (`clampAt`).
    - `invoices` (09/12/2026, `vetInvoice`): dòng `history` mới luôn mang tên người đăng nhập; `createdBy` / `createdAt` không đổi. Trạng thái chỉ đi tới (`no_invoice → received → handed → entered`), riêng `received → no_invoice` được lùi như trên form; người có `cancel_any` (Trưởng khoa) lùi được. Hóa đơn **đã bàn giao / đã nhập hệ thống: khóa nội dung** (`INV_LOCK`: sổ, ngày về, NCC, MST, ký hiệu, số HĐ, ngày HĐ, tiền, SL tổng, dòng hàng – không tính `pid` ghép tên thuốc) trừ `cancel_any`; mọi thay đổi các trường đó máy chủ tự ghi 1 dòng lịch sử "Thay đổi: số HĐ 0001 → 0002 · …". Hủy cần lý do, `cancelledBy` do máy chủ ghi; đã nhập hệ thống thì chỉ `cancel_any` hủy được; **đã hủy thì khóa hẳn**. `enteredBy` / `enteredAt` do máy chủ ghi. Giao diện theo cùng luật: nút Sửa của hóa đơn đã bàn giao / đã nhập chỉ hiện với `cancel_any`; hộp "Sửa thông số" của dòng vay có ô **Số lượng** (≥ số đã gạch).
    - `audit`: `userId` / `user` bị ghi đè bằng người đang đăng nhập. `seq`: mỗi lần tăng tối đa +1.000, bộ đếm mới ≤ 100.000.
    - **Hạn mức dung lượng** mỗi cơ sở: tổng `LENGTH(data)` ≤ `SYNC_QUOTA_BYTES` (mặc định 300 MB; số đã dùng nhớ ở `app_meta` `quota:<cơ sở>`, đếm lại ≤ 10 phút / lần) → vượt thì 507.
    - **Tải về theo quyền đọc**: `sales` cần `pos` hoặc `dashboard`, `loans` cần `loans` hoặc `dashboard`, `invoices` cần `invoices` hoặc `dashboard`, `settlements` cần `invoices`, `loanCatalog` cần `loans` – loại không đọc được bị bỏ, con trỏ vẫn đi tiếp. Phản hồi GET có `scope` (các loại đọc được); `core/sync.js` thấy `scope` đổi (Quản trị sửa phân quyền) thì nối lại từ đầu (`rejoin`).
  - **Mã chứng từ:** số tiếp theo = max(bộ đếm, số lớn nhất đã có trong dữ liệu) + 1 (`nextCode(..., used)` trong `store.js`). 2 máy tạo cùng `VAY-…-001` trước khi kịp đồng bộ → máy chủ cấp số tiếp theo cho mã vay của máy gửi sau (`renamed`, app báo + chuyển trang chi tiết sang mã mới, ghi nhật ký). Đơn bán trùng mã của máy khác (2 máy cùng mã quầy) → **không** đổi mã (đã in / nằm trong nội dung CK), chỉ nhắc đặt mã quầy riêng (`dupCounter`).
  - **Lần đầu nối** (chưa có `vmhub.sync`, đổi cơ sở, sau khi khôi phục / đặt lại – `rejoin()`): tải hết về; máy chủ trống thì gửi hết dữ liệu trên máy lên (máy đầu tiên đưa cả dữ liệu mẫu lên); nếu không: bỏ đơn / vay / hóa đơn **mẫu** chỉ có trên máy này (và **mặt hàng mẫu** `demo: true` chưa nối danh mục chung, nếu máy chủ đã có mặt hàng – 28/11/2026; trước đó 41 mặt hàng mẫu bị gửi lên thành hàng thừa ngoài danh mục của khoa), nối mặt hàng trên máy với mặt hàng trên máy chủ theo `drugId` rồi mã hàng (sửa `productId` trong đơn bán / sổ vay), bản ghi có ở cả 2 nơi lấy bản trên máy chủ, bản ghi chỉ có trên máy này gửi lên. Khôi phục / đặt lại **không** gửi lệnh xóa cho máy khác; "Xóa dữ liệu mẫu" thì có (xóa trên mọi máy).
  - Xóa = dòng `deleted=1` trên máy chủ, **giữ nguyên `data`** (từ 30/11/2026, khôi phục được bằng SQL; trước đó ghi `data='{}'`) – máy khác xóa theo nếu bản trên máy họ chưa sửa. Nhật ký trên máy chỉ giữ 3.000 dòng: dòng cũ bị cắt không coi là xóa.
  - **Ai được xóa** ("Hủy, không xóa"): `sales` / `loans` / `invoices` chỉ xóa được bản ghi **mẫu** (`demo: true`, nút "Xóa dữ liệu mẫu"); `products` cần `catalog_edit`, trừ mặt hàng mẫu và mặt hàng nối với thuốc đã bị xóa khỏi danh mục chung; `audit` không bao giờ bị xóa; `settlements` / `loanCatalog` / `settings` theo quyền ghi (bỏ / thay file). Lệnh xóa bị từ chối → máy chủ trả lại bản ghi, máy gửi tự lấy lại.
  - Nhiều tab: chỉ tab giữ Web Lock `vmhub-sync-leader` tự đồng bộ; mọi vòng chạy trong lock `vmhub-sync-run`; tab khác vừa ghi localStorage thì `VM.store.reload()` nạp lại trước khi gộp. Dữ liệu về từ máy khác (`save('sync')`): `app.js` vẽ lại màn khi rảnh (không mở hộp thoại / tour, không đang gõ dở), nếu không thì chờ.
  - **Ngủ khi không thao tác** (28/11/2026, để Neon được ngủ và bớt lượt gọi Vercel): không có `pointerdown/pointermove/keydown/wheel/touchstart/scroll` (bắt ở `window`, pha capture) trong `IDLE` = 10 phút → bỏ vòng 15 giây của `core/sync.js` và vòng 5 phút của `core/drugs.js` (`VM.sync.asleep()`). Thay đổi trên máy (`save()`) vẫn gửi lên ngay khi đang ngủ (lưu không tính là thao tác). Có thao tác / quay lại tab / focus → đồng bộ sau 200 ms + tải danh mục chung nếu > 2 phút chưa tải. Đang ngủ thì màn hình không nhận dữ liệu máy khác cho tới khi có người chạm.
  - Giao diện: chip "Đã đồng bộ · lúc …" / "Đang đồng bộ…" / "Tạm nghỉ đồng bộ · chạm để tiếp tục" / "Ngoại tuyến · N thay đổi chờ gửi" / "Lỗi đồng bộ" ở cuối rèm (trên chip sao lưu) + icon trên rail; bấm = đồng bộ ngay.
  - Kiểm tra: `tools/dev.mjs` + SQLite tạm, 2 Chrome headless 2 hồ sơ riêng (= 2 máy) lái qua DevTools Protocol, đăng nhập bằng `fetch('api/auth')` trong trang rồi **tải lại có query** (`?r=1#/…` – chỉ đổi `#` thì trang không nạp lại). Muốn làm sạch dữ liệu đồng bộ của CSDL thử: `DELETE FROM sync_rows; DELETE FROM sync_head;`.
- **Danh mục thuốc vay** (28/11/2026, góp ý của khoa; `core/loancat.js`): danh mục đầy đủ thuốc của kho, **riêng** với Danh mục hàng bán lẻ.
  - Nút **Danh mục vay** (`#lCat`, kèm số thuốc; viền vàng khi chưa có) trên màn đầu Sổ vay, `#/loans/catalog` mở thẳng hộp; màn tạo mã vay có link "tải file danh mục" khi chưa có. Ai có quyền **Sổ vay** đều tải / thay / bỏ được (người dùng chọn 28/11/2026); máy chủ chặn theo quyền `loans`.
  - File của khoa có 4 cột `Mã thuốc / Tên thuốc / Đơn vị tính / Đã có mã QR` → **chỉ lấy 3 cột đầu**, cột khác bị bỏ, không lưu (hộp xem trước liệt kê). .xlsx (sheet đầu tiên có tiêu đề) hoặc .csv; dòng tiêu đề tìm trong 15 dòng đầu, tiêu đề song ngữ nhiều dòng được. Bỏ dòng thiếu mã / tên, mã trùng giữ dòng đầu (báo theo số dòng Excel thật); thiếu ĐVT vẫn nhận – khi tạo mã vay app hỏi ĐVT (mặc định Viên). File mới **thay** danh mục cũ (snapshot trước), ghi nhật ký. Ở Khác → Danh mục chung (10/12/2026) chọn được **Thêm vào danh mục đang có** (`VM.loanCat.merge`, nút **Thêm thuốc từ file** `#mdMore` mở sẵn chế độ này; nút Tải file danh mục mặc định Thay toàn bộ, đổi được trong hộp): mã mới thêm vào cuối, **mã trùng lấy bản trong file** (tên mới; ĐVT / mã SAP trong file trống thì giữ của bản cũ), thuốc cũ không có trong file giữ nguyên; hộp xem trước đếm mới / khác tên / đổi ĐVT-SAP / giống hệt và liệt kê "tên cũ → tên mới"; mọi thuốc giống hệt thì không ghi lại. Gộp ghi lại cả danh mục thành bản ghi mới (như thay file), giữ tên file cũ.
  - **Tải 1 lần, mọi máy cùng cơ sở tự nhận** (đồng bộ `loanCatalog` qua `api/sync`); chỉ tải lại khi danh mục thay đổi. Hộp ghi "Đã lưu trên hệ thống – mọi máy cùng cơ sở tự nhận", nút đổi tên "Thay bằng file mới"; mở hộp là hỏi máy chủ ngay (`VM.sync.run()`) và tự vẽ lại khi bản mới về. Máy mới đăng nhập chưa tải xong lần đầu (`VM.sync.pulling()` / `VM.loanCat.waiting()`) → nút "Danh mục vay …" + hộp "Đang tải danh mục thuốc vay từ máy chủ…", **không** viền vàng nhắc tải file; mất mạng / lỗi đồng bộ thì hộp nhắc danh mục sẽ tự về khi có mạng.
  - **"Mã thuốc" = mã OH** (trùng mã hàng ở Danh mục hàng): thuốc lấy từ danh mục vay ghi mã OH vào `itemCode`, `sap` chỉ ghi khi danh mục có cột Mã SAP khác mã OH (từ 10/12/2026; trước đó ghi luôn mã OH vào `sap` – file điều chuyển giờ bỏ qua giá trị đó), tên + ĐVT theo danh mục vay, dòng vay có `lcat: true`; có mặt hàng bán lẻ cùng mã thì nối `productId`.
  - Tạo mã vay: ô quét ghi "Quét mã QR hoặc nhập tên thuốc". Quét: `matchScan` (GTIN / DataMatrix / mã hàng) → nếu mặt hàng có trong danh mục vay thì dùng bản danh mục vay; không thì `VM.loanCat.scan` (đúng mã, hoặc mã ≥ 5 ký tự nằm trong chuỗi QR – lấy mã dài nhất). Gõ tên: gợi ý gộp thuốc danh mục vay (tag "Vay", `VM.loanCat.search` – tìm nhanh, VM.search trên 4.000 thuốc mất ~0,5 giây) + mặt hàng bán lẻ không có trong danh mục vay, xếp chung theo điểm. Quét lại cùng mã + cùng lô thì cộng dồn.
  - File điều chuyển SAP: dòng `lcat` giữ tên của danh mục vay; ĐVT không có trong Danh mục hàng thì **không** quy đổi (không bị chặn "Không quy đổi được"), có thì quy đổi như cũ.
- **Sổ vay chỉ có 2 kho:** Y001 (Nhà thuốc) ↔ Y003 (Kho nội trú). `migrate()` tự xóa HO2 khỏi `settings.stores` của dữ liệu cũ.
- **Định dạng ngày để nhập vào tool (SAP, file quyết toán): `DDMMYY`** (VD `221126`) – `VM.ddmmyy(v)`. Dùng cho DATE trong file điều chuyển và "Ngày hàng về" khi copy quyết toán. `VM.parseDate` đọc được cả `221126`, `22112026`, `22/11/26`, `2026-11-22` (ngày không có thật → '').
- **Sổ vay theo mã vay** (3 màn trong `modules/loans.js`):
  - `#/loans` – màn đầu: nút lớn **"Tạo mã vay mới"** (phím `N`, hiện "Tiếp tục…" nếu có nháp) + KPI + danh sách **mỗi dòng là một mã vay**: số thuốc, từng thuốc + SL, người vay ← người cho vay, trạng thái, nút Xác nhận / Gạch sổ. Bấm dòng → trang chi tiết.
  - `#/loans/new` – tạo mã vay, 2 bước:

    1. Quét mã thuốc → hiện ô **số lượng** + **LOT** + **HSD** (Enter: SL → LOT → HSD → thêm; Esc bỏ) → quét tiếp. LOT / HSD lấy từ DataMatrix (chính xác, Enter ở SL là thêm luôn), từ danh mục (chip "kiểm tra" – phải soát với hộp thật) hoặc dược sĩ gõ (`lotSrc`). HSD gõ `DDMMYY` hoặc dd/mm/yyyy. Sửa LOT / HSD ngay trên từng dòng của danh sách; bước 2 liệt kê LOT / HSD và cảnh báo thuốc còn thiếu. Quét lại cùng thuốc + cùng lô thì cộng dồn. Nếu máy quét bắn mã vào ô số lượng (chưa Enter thuốc trước) thì thuốc trước giữ SL 1 và mở thuốc mới. Gõ tên không có trong danh mục + Enter → hàng ngoài danh mục, hỏi thêm ĐVT.
    2. **"Hoàn thành vay thuốc"** (Ctrl+Enter) → chiều kho, người vay (mặc định người đang trong ca), người cho vay, tick đã xác nhận giao → **Lưu mã vay** (Enter ở ô người cho vay).

    - ĐVT không chọn: lấy ĐVT nhỏ nhất của thuốc trong danh mục. Màn tạo không hiện mã SAP / ghi chú.
  - **Lọc chiều vay** (`#lDir`, 25/11/2026 – thay ô "Cả 2 kho" cũ: ô đó lọc "kho xuất **hoặc** kho nhận" nên với 2 kho luôn ra đủ mọi mã vay, không có tác dụng): Cả 2 chiều / **Nhà thuốc vay** (kho nhận `to` = Y001, Y003→Y001) / **Kho nội trú vay** (`to` = Y003), cùng cách lọc với Thống kê vay. Mỗi nút kèm số mã vay của tab đang xem; KPI, số trên tab trạng thái, danh sách, In sổ, Xuất Excel và File điều chuyển SAP (khi không chọn mã vay nào) đều theo chiều đang chọn. Lưu ở `vmhub.loanDir`.
  - Mã vay đã gạch sổ / đã hủy: cả dòng mờ (`opacity .45`, pill xám), rê chuột thì rõ lại; thẻ thuốc đã xong ở trang chi tiết cũng mờ.
  - **Vị trí trạng thái cố định** (góp ý của khoa 23/11/2026): cột Trạng thái là `.st-slots` 2 ô – ô trái cố định cho "Quá hạn" (trống nếu không quá hạn), ô phải cho trạng thái chính; cột thao tác `.act-slots` – ô trái "Xác nhận", ô phải luôn là **Gạch sổ / Đã gạch sổ / Đã hủy**. Dòng chỉ có 1 trạng thái vẫn giữ đúng chỗ. Trang chi tiết dùng cùng cách xếp. Điện thoại: ô trống ẩn, xếp dọc.
  - **Cảnh báo chưa gạch sổ sau 2 ngày** (`loanOverdueHours` = 48, `VM.store.overdueText()` → "2 ngày"): KPI "Quá 2 ngày chưa gạch", Tổng quan, Cài đặt.
  - `#/loans/VAY-…` – chi tiết mã vay: thông tin chung, nút Xác nhận đã giao / Gạch sổ cả mã vay / Hủy mã vay (khi chưa thuốc nào được gạch), In phiếu, File điều chuyển SAP của riêng mã vay. Mỗi thuốc một thẻ: **thông số** (mã SAP, mã hàng, lô, HSD, ghi chú – sửa bằng "Sửa thông số", ghi vào `edits`; ô Hạn dùng (DATE) gõ **`DDMMYY`** như màn tạo mã vay – 28/11/2026, trước là ô chọn ngày mm/dd/yyyy của trình duyệt; dd/mm/yyyy cũng được, ngày sai bị chặn, Enter ở mọi ô = lưu; sửa lô / HSD → `lotSrc: manual`), **lịch sử truy xuất** (ghi sổ, xác nhận, xuất file điều chuyển, sửa thông số, từng lần gạch sổ), Gạch sổ (từng phần), Hủy thuốc này.
  - Trạng thái mã vay (`voucherStatus`): `cancelled` nếu mọi thuốc bị hủy; `settled` nếu mọi thuốc còn hiệu lực đã gạch; `partial` nếu có thuốc đã gạch (một phần hoặc đủ); `pending` nếu còn thuốc chưa xác nhận; còn lại `open`. Mã vay quá hạn khi có thuốc quá hạn.
  - Badge, rèm, Tổng quan, màn chọn nghiệp vụ đều đếm theo **mã vay**. File điều chuyển SAP vẫn mỗi thuốc 1 dòng.
- **Sổ theo file quyết toán** (góp ý của khoa 26/11/2026, thay bước "chọn sổ trước khi quét" ngày 23/11): sổ Ngoại trú (OPD) / Nội trú (IPD) của hóa đơn **dựa vào file quyết toán**, dược sĩ không phải chọn trước khi quét.
  - Khoa có **mỗi sổ một file**. Nút **File quyết toán** (`#iQtf`, `#/invoices/qtfile`) trên Sổ hóa đơn mở hộp có **2 ô riêng: Ngoại trú (OPD) và Nội trú (IPD)** (28/11/2026, góp ý của khoa; trước đó là 1 nút nhập chung + đoán sổ theo tên). Mỗi ô: danh sách file đã nhập của sổ đó (số dòng, số dòng có số HĐ, người / giờ nhập, nút bỏ) + nút **Nhập file Ngoại trú / Nội trú** (1 file .xlsx – mọi sheet – hoặc .csv mỗi lần). Nhập vào ô nào thì file mang sổ đó, không đoán; tên file / sheet ghi sổ kia (`guessBook`) → cảnh báo `#qfWrong` "kiểm tra lại đã chọn đúng ô chưa", vẫn lưu được hoặc "Bỏ file vừa chọn". File mới **thay** các file cũ cùng sổ (`save(list, {replaceBook})`, nhật ký "Thay file quyết toán"), trừ khi tick `#qfKeep` "Giữ cả file … đã nhập trước". Nhập lại cùng file + sheet thì thay bản cũ. Cột đọc theo tiêu đề trong 12 dòng đầu (Số hóa đơn, Số PR, Mã OH, NCC, Tên thuốc, ĐVT, SL dự trù, SL đã về, Hàng chưa về, Ngày hàng về…), cần ít nhất "Tên thuốc" hoặc "Số hóa đơn" + 2 cột khác. Thiếu file của 1 trong 2 sổ → nút viền vàng (tooltip ghi sổ còn thiếu), ô sổ đó viền vàng + "Chưa có file quyết toán …"; dòng nhắc ở hộp Quét hóa đơn ghi "chưa có file Nội trú / Ngoại trú".
  - `VM.settle.match(hóa đơn)`: (1) **số HĐ** (bỏ số 0 đầu; ô ghi nhiều số cách `,` `;` `/` cũng được) có trong đúng một sổ, NCC không khác hẳn (≥ 75% từ khóa tên NCC, bỏ "công ty / TNHH / dược phẩm…") → sổ đó; (2) không thì đếm **dòng hàng** khớp (mã OH trùng mã hàng, hoặc tên thuốc cùng từ đầu + ≥ 60% từ, phần "– Số lô / HSD" trong tên bị bỏ) → sổ có ≥ 1/2 số dòng và hơn hẳn sổ kia. Hai sổ ngang nhau / không thấy → `null`.
  - Form ghi hóa đơn: sổ tự chọn sau khi quét mã / XML / OCR và mỗi lần đổi số HĐ / NCC / dòng hàng; dòng `#ivBookNote` ghi nguồn ("Theo file quyết toán … – có số hóa đơn này" / "khớp 4/5 dòng hàng"). Khớp theo số HĐ thì **tự điền NCC + Số PR** của dòng quyết toán vào ô còn trống (tô vàng). Không khớp → ô sổ viền vàng + "Không tìm thấy hóa đơn này trong file quyết toán – chọn sổ"; lưu mà chưa có sổ → báo lỗi. Dược sĩ bấm sổ khác = chọn tay (ghi đè; nếu file ghi sổ khác thì nhắc "File quyết toán ghi sổ … – kiểm tra lại"). Lưu ghi `bookSrc` / `qtRef` + dòng lịch sử "Sổ Nội trú theo file quyết toán <file> / <sheet>" hoặc "… – dược sĩ chọn"; chi tiết hóa đơn hiện nguồn ở dòng "Sổ". Hóa đơn đã có: giữ sổ cũ.
  - Hộp Quét hóa đơn: dòng xanh "Sổ … tự xác định theo file quyết toán · N file Ngoại trú · M file Nội trú" (vàng nếu chưa có file) + ô **Tự động / Ngoại trú / Nội trú** (phím `0` / `1` / `2`, mặc định Tự động) + nút mở File quyết toán. Không khóa cách nhập nào.

- **Mã số thuế NCC** (`sellerTax`, góp ý của khoa 23/11/2026): ô "Mã số thuế NCC" ngay sau NCC trong form; tự điền 2 chiều (NCC đã có MST trong sổ ↔ MST đã gặp → tên NCC), OCR / XML / mã QR điền sẵn; 13 chữ số liền → `10-3`. Cảnh báo MST sai dạng (`^\d{10}(-\d{3})?$`); trùng HĐ so thêm theo MST. Hiện ở danh sách (dưới số HĐ), chi tiết, sổ in, Excel (sheet Quyết toán + Sổ hóa đơn có cột "Mã số thuế"), quét hàng loạt; ô tìm kiếm tìm theo MST.
- **Sổ hóa đơn – quét mã trước:** form ghi tay mở ra với ô "Quét mã hóa đơn" (QR trên HĐĐT, chuỗi tra cứu, hoặc gõ số HĐ), chọn file XML, hoặc "Hàng về chưa có HĐ". Các trường khác khóa cho tới khi có một trong ba. Mã quét được điền số HĐ / ký hiệu / ngày / tổng (tô vàng); NCC đoán qua `sellerTax` của hóa đơn cũ. Sửa hóa đơn đã có thì không qua bước này.
- **Quét hàng loạt** (Sổ hóa đơn → Quét hóa đơn → thẻ "Quét hàng loạt", `#/invoices/batch` mở lại kết quả): chọn nhiều ảnh / XML, cả thư mục (`webkitdirectory`, ẩn trên điện thoại) hoặc kéo thả; tối đa 40 file, file khác (PDF, .md…) bị bỏ qua và báo.
  - **Thứ tự = tên file**, so số tự nhiên (`localeCompare(…, {numeric:true})`: 2 < 10). Mỗi file một ô kết quả cố định theo số thứ tự (`batch.items[n-1]`); đọc song song tối đa 2 ảnh khi `ocr:'app'` (1 khi máy chủ nội bộ) nhưng kết quả luôn ghi vào ô của chính file → không lẫn đơn. XML đọc trên máy.
  - Mô hình trên máy (`VM.ai.ocrIsLocal()`): đọc lần lượt 1 file, chờ tối đa 640 giây / file (`LOCAL_AI_TIMEOUT` phía máy chủ, mặc định 600), hộp quét ghi "AI trên máy · 1–4 phút".
  - Lỗi tạm tự thử lại 1 lần (3 giây; 15 giây nếu nhà cung cấp báo hết hạn mức / gọi quá nhanh). Lỗi cấu hình / phiên đăng nhập (`FATAL`) dừng cả lô. Nút Dừng, Thử lại từng file, Quét tiếp. Đang quét: giữ màn hình sáng (`wakeLock`), hỏi trước khi rời trang; đóng hộp vẫn quét tiếp, xong thì `done` có nút "Xem kết quả".
  - Mỗi dòng: ảnh nhỏ, NCC · số HĐ · ngày, số dòng, SL tổng, tổng tiền, kết quả. Cảnh báo: thiếu NCC / số HĐ, **trùng** HĐ trong sổ hoặc với đơn trước trong lô (cùng số HĐ bỏ số 0 đầu + cùng MST hoặc cùng tên NCC), tổng các dòng lệch tổng in. Đơn không có cảnh báo được tick sẵn.
  - Sổ: **Tự động** (mỗi đơn theo file quyết toán, pill sổ + "theo số HĐ / theo dòng hàng trong file quyết toán" dưới tên NCC; đơn không thấy trong file → cảnh báo "Chưa rõ sổ", không tick / ghi thẳng được, đối chiếu thì form hỏi sổ) hoặc chọn Ngoại trú / Nội trú cho cả lô (ghi đè). Ngày hàng về chọn cho cả lô. **Đối chiếu lần lượt**: mở form ghi hóa đơn (`openEditor` với `opts.batch`) cho từng đơn theo thứ tự, "Lưu & sang đơn tiếp" / "Bỏ qua đơn này" / "Về danh sách"; bấm 1 dòng để xem riêng đơn đó. **Ghi thẳng N đơn** (có hỏi lại, nhắc đơn AI chưa đối chiếu): ghi theo thứ tự file, `createdAt` tăng dần từng ms → "Quyết toán ngày" ra đúng thứ tự. Lịch sử hóa đơn ghi `Quét hàng loạt – đơn k/N (tên file)`. Ghi thẳng **không** cộng vào `aiStats` (chưa có người đối chiếu).
  - Kết quả chỉ nằm trong bộ nhớ (không vào localStorage, ảnh không lưu); F5 là mất. Người khác vào ca không thấy kết quả của người trước.
- **Thống kê vay thuốc** (`modules/loan-stats.js`, `#/loanstats[/day|week|month]`, nút "Thống kê" ở màn đầu Sổ vay):
  - Gom theo **ngày** (14/30/60/90), **tuần** bắt đầu thứ Hai (8/12/26/52) hoặc **tháng** (6/12/24); lọc chiều vay theo kho nhận (`to`): Nhà thuốc vay = Y001, Kho nội trú vay = Y003.
  - Không tính dòng vay đã hủy. Số lượng quy về **ĐVT nhỏ nhất** (`qty × factor`); hàng ngoài danh mục gom theo tên.
  - Mỗi thuốc: **lượt vay** (số mã vay có thuốc đó), tổng SL, số kỳ có vay, sparkline, xu hướng (TB 1/3 số kỳ gần nhất so với TB cả khoảng, ±10% coi là ổn định), **dự báo kỳ tới**, tồn nhà thuốc.
  - **Dự báo** = `ceil(0,6 × TB 1/3 số kỳ gần nhất + 0,4 × TB các kỳ đã qua)`. Kỳ hiện tại chưa kết thúc nên chỉ hiển thị (cột nhạt), không đưa vào dự báo. Có quy đổi sang ĐVT lớn nhất (≈ N Hộp); tồn < dự báo → pill "Thiếu so với dự báo".
  - "Thường xuyên": có vay ở ≥ max(2, ⌈số kỳ / 3⌉) kỳ.
  - Biểu đồ cột 1 màu: số mã vay mỗi kỳ, bấm 1 thuốc trong bảng thì đổi sang SL của thuốc đó. Có đường trung bình và cột dự báo viền đứt.
  - Xuất Excel 3 sheet: `Thuốc vay thường xuyên`, `Theo kỳ` (ma trận thuốc × kỳ), `Tổng theo kỳ`.
- **Trạng thái phiếu vay** (hàm `loanStatus`, suy ra từ dữ liệu, không lưu thẳng):
  - `cancelled` nếu phiếu bị hủy;
  - `settled` nếu đã hoàn ≥ số lượng vay;
  - `partial` nếu đã hoàn một phần;
  - `pending` nếu chưa ai xác nhận;
  - còn lại là `open`.
  - Phiếu quá hạn: đang mở và đã quá `loanOverdueHours` giờ.
- **Trạng thái hóa đơn:** `no_invoice` → `received` → `handed` → `entered`, hoặc `cancelled`. **Không** có hạn xử lý theo số ngày (bỏ ngày 19/11/2026: hóa đơn có thể nhập sau nhiều ngày mà không sao), nên không có tab / pill "Quá hạn" ở Sổ hóa đơn. Dữ liệu cũ còn `settings.invoiceAlertDays` thì bỏ qua; liên kết cũ `#/invoices/overdue` mở tab Chưa xong.
- **Cảnh báo khi ghi hóa đơn:**
  - trùng NCC + số HĐ (bỏ số 0 ở đầu khi so);
  - hạn dùng còn dưới 180 ngày;
  - giá lệch so với **lần nhập trước** cùng mã và cùng ĐVT quá `priceDiffPct`%. Chưa có giá hợp đồng nên đang so với lần nhập trước.
- **File điều chuyển SAP** (Sổ vay → "File điều chuyển SAP"): mở hộp xem trước, rồi **Tải file Excel** hoặc **Copy để dán vào tool**.
  - Cột đúng thứ tự của tool điều chuyển, sheet `Sheet1`, dòng 1 là tiêu đề: `Mã SAP / Tên / Số lượng / Kho xuất / Kho nhận / LOT / DATE / plans / Funds center`. Không thêm cột nào khác.
  - **5 cột đầu phải chính xác:**
    - **Mã SAP thật, không bao giờ là mã OH** (10/12/2026, khoa yêu cầu; `sapOf(l)` trong `loans.js`): mã trên dòng vay nếu khác mã OH → cột Mã SAP của danh mục thuốc vay hiện tại → mã SAP ở Danh mục hàng. Không có → dòng bị chặn "Thiếu mã SAP (mới có mã OH …)". Trang chi tiết, Sửa thông số, Excel / in sổ vay hiện cùng mã này;
    - Số lượng là số **còn lại** (chưa gạch sổ);
    - Kho xuất / Kho nhận là mã kho (`from` / `to`).
  - Số lượng mặc định **quy đổi về ĐVT nhỏ nhất** theo hệ số trong danh mục, VD 2 Hộp × 100 = 200. Có thể chọn "ĐVT ghi trên phiếu".
  - LOT / DATE **điền theo từng thuốc đã lấy** (mặc định từ 23/11/2026, góp ý của khoa: để điều chuyển không lệch lô). **DATE dạng `DDMMYY`** (VD `221126`), giữ dạng chữ khi copy. Thuốc thiếu LOT / HSD → ô ghi "thiếu" (đỏ) + cảnh báo trong hộp; bỏ tick thì để trống như cũ.
  - plans / Funds center là giá trị cố định, mặc định `1000`, sửa ngay trong hộp. Lưu ở `settings.transfer`.
  - Phiếu bị chặn (dòng đỏ), không xuất được: thiếu mã SAP, thiếu kho, kho xuất = kho nhận, hoặc không quy đổi được ĐVT.
  - Nguồn phiếu: các phiếu đang chọn, nếu không chọn phiếu nào thì lấy tất cả phiếu đang mở.
  - Sau khi xuất, phiếu được ghi `sapExport{at,by,qty,how}` và hiện pill "Đã xuất ĐC". Lần sau phiếu đó không tự được chọn; nếu chọn lại thì app cảnh báo nguy cơ điều chuyển hai lần.
- **Copy sang Excel:** dùng `VM.copyCells(rows)`, không dùng `copyText`. Hàm này ghi cả text/plain lẫn text/html có `mso-number-format`:
  - chuỗi (số HĐ `0001234`, mã SAP, mã kho) giữ dạng chữ, không mất số 0 đầu;
  - ô ngày `{text, date:'yyyy-mm-dd'}` được Excel nhận là ngày thật, không phụ thuộc định dạng vùng của máy.
- **3 trường quyết toán của hóa đơn:** Ngày hàng về / SL hàng tổng đã về / Số hóa đơn.
  - SL hàng tổng = tổng `qty` các dòng hàng (`calcInvoice` ghi vào `totalQty`). Nếu không nhập chi tiết dòng thì nhập tay ô "SL hàng tổng đã về".
  - Hiện ở 3 chỗ:
    - đầu form ghi/sửa hóa đơn, cập nhật theo từng thay đổi, kể cả ngay sau OCR / XML;
    - hộp chi tiết hóa đơn;
    - nút copy trên mỗi dòng và "Copy quyết toán" khi chọn nhiều dòng.
  - "Copy cả 3 ô" cho ra 3 ô liền nhau theo thứ tự trên. **Ngày hàng về dạng `DDMMYY`** (VD `221126`, ô chữ – giữ số 0 đầu như `051126`), cả ở Quyết toán ngày.
  - **Copy quyết toán trong ngày** (nút "Quyết toán ngày", phím `Q`, đường dẫn `#/invoices/qt`): copy 3 trường của **mọi hóa đơn trong 1 ngày** một lần.
    - Lọc theo Ngày hàng về (mặc định) hoặc Ngày ghi sổ; cả 2 sổ / OPD / IPD; đổi ngày bằng ‹ › hoặc ô ngày. Bỏ hóa đơn đã hủy; hàng về chưa có số HĐ chỉ copy khi tick "Kèm hàng về chưa có HĐ".
    - Cách dán: **Mỗi HĐ một dòng** (3 cột) hoặc **Mỗi HĐ một cột** (3 dòng); tùy chọn kèm tiêu đề. Thứ tự hóa đơn theo giờ ghi sổ.
    - Có bảng xem trước đúng như sẽ dán; cột / dòng NCC tô mờ chỉ để đối chiếu, không được copy. HĐ thiếu SL tổng được báo.
    - Nút Copy được focus sẵn: `Q` rồi `Enter` là xong. Dùng `VM.copyCells` nên số HĐ giữ số 0 đầu, ô ngày là ngày thật.
  - Excel sổ hóa đơn có sheet đầu tiên là `Quyết toán`.
- **Xuất Excel ở mọi màn:**
  - **Chọn thời gian trước khi xuất** (25/11/2026) ở 3 nghiệp vụ: hộp dùng chung `VM.ui.exportRange({ key, title, sub, unit, items(onlyView), dateOf, viewLabel, summary, onExport(list, range) })` với 5 chế độ **Ngày / Tuần (thứ Hai → Chủ nhật) / Tháng / Khoảng thời gian / Tất cả**, chế độ Tuần chọn một ngày bất kỳ → hiện dải 7 ô T2 → CN của tuần đó kèm số bản ghi từng ngày (bấm 1 ô = chuyển sang chế độ Ngày của ngày đó; 28/11/2026, thay dòng chữ giải thích cũ), nút ‹ › lùi / tiến, đếm trước số bản ghi + tổng (nút xuất khóa khi 0). Ô **"Chỉ lấy theo bộ lọc đang xem"** (tab / chiều vay / sổ / ô tìm…) – bỏ tick = mọi bản ghi mọi trạng thái trong khoảng. Tên file kèm khoảng (`range.tag`: `ngay_2026-11-25`, `tuan_…_…`, `thang_2026-11`, `tu_…_den_…`, `tat_ca`). Lựa chọn nhớ ở `vmhub.xlsRange` theo `key` (`sales` dùng chung cho Bán hàng + Lịch sử bán, `loans`, `invoices`). Mốc thời gian: đơn bán theo giờ thanh toán, sổ vay theo ngày tạo mã vay, hóa đơn theo ngày hàng về;
  - Bán hàng: nút **Báo cáo bán hàng** (trước là "Báo cáo trong ngày"), mở hộp chọn thời gian (`VM.history.openExport(false)`), dùng chung `VM.history.exportSales`;
  - Lịch sử bán; Danh mục;
  - Sổ vay: sổ + file điều chuyển; Thống kê vay thuốc (3 sheet, có chọn kỳ riêng);
  - Sổ hóa đơn;
  - Tổng quan: chỉ số, doanh thu 30 ngày, bán chạy, tồn cần chú ý;
  - Sao lưu: toàn bộ dữ liệu + nhật ký;
  - Cài đặt: kho, nhân viên, NCC, thông số.
- **Dữ liệu mẫu:**
  - sinh cố định (deterministic): 30 ngày bán hàng (kể cả hôm nay, chỉ lấy các giờ đã qua), 4 mã vay đang dùng + **lịch sử vay ~10 tháng** đã gạch sổ (`demoLoanHistory`, có mùa ho để thấy xu hướng tăng), 4 hóa đơn cũ + 4 hóa đơn **hàng về hôm nay** (`demoTodayInvoices`), đều gắn cờ `demo: true`;
  - dữ liệu mẫu cũ (còn `meta.demo`) được `migrate()` bổ sung 2 phần trên **một lần** (cờ `seq.demoLoanHist`, `seq.demoQtDay`) rồi lưu lại ngay;
  - xóa ở màn Sao lưu → "Xóa dữ liệu mẫu" (danh mục hàng được giữ lại).
- **Thanh toán QR (VietQR)** (gộp từ prototype POS của nhánh `main`):
  - Danh sách **ngân hàng** (`VM.store.BANKS`, mã BIN NAPAS) dùng chung cho Cài đặt và Bán hàng; `bankName(bin)`, `bankOwner(s)` (in hoa không dấu), `payMemo(code)`.
  - **Nội dung CK** = mã đơn bỏ ký tự đặc biệt (`ORD-20261119-Q1-0001` → `ORD20261119Q10001`), vì nhiều ngân hàng tự bỏ dấu `-`. Ô tìm ở Lịch sử bán vẫn khớp vì `normalize` bỏ dấu `-`.
  - Hộp thanh toán QR: ảnh QR + ngân hàng / số TK / chủ TK / nội dung CK, nút **Chép** cho số TK và nội dung CK. Mất mạng (`navigator.onLine === false`) thì báo ngay, có nút Thử lại, có mạng lại tự tải lại.
  - Chưa có tài khoản: pill vàng **"Chưa có TK QR"** trên đầu giỏ + nút "Nhập tài khoản nhận tiền" trong hộp thanh toán, mở hộp nhập tài khoản ngay tại quầy (`openBank` trong `pos.js`). **Chỉ Quản lý** được lưu (nhân viên thường thấy chỉ đọc); mỗi lần đổi ghi nhật ký `Đổi tài khoản nhận CK`.
  - **Tài khoản mặc định của khoa** (xác nhận 19/11/2026): VietinBank (BIN `970415`) · `108876543210` · chủ TK `BV DKTQ VINMEC` (`VM.store.DEFAULT_BANK`, lấy từ prototype POS của nhánh `main`). Dữ liệu mới có sẵn; dữ liệu cũ đang trống tài khoản được `migrate()` điền **một lần** (cờ `seq.bankDefault`, dữ liệu mới đặt sẵn cờ) – Quản lý cố ý xóa trống thì không tự điền lại.
  - Ảnh QR lấy từ `img.vietqr.io`, nên cần Internet.
- **Nhóm hàng** (`VM.store.CATEGORIES`): `otc` Thuốc OTC, `supp` Thực phẩm chức năng, `device` Vật tư y tế, `other` Khác. Mỗi nhóm có `label`, `short` (tag), `tab` (chữ trên tab), `icon`. `catOf(p)` trả nhóm của mặt hàng, nhóm lạ coi là `other`; `migrate()` cũng đổi nhóm không hợp lệ thành `other`.
- **Ô chọn ĐVT** `VM.ui.unitPick(value, attrs, {label})` → `<select>` (Viên, Vỉ, Hộp, Gói, Chai, Lọ, Ống, Tuýp, Cái, Bộ, Túi + "Khác (tự gõ)…") kèm `<input ${attrs}>` ẩn giữ giá trị thật; chọn "Khác" thì hiện ô gõ. `modal()` tự gọi `bindUnitPick`, nội dung vẽ sau (VD dòng ĐVT mới) gọi `VM.ui.bindUnitPick(root)`. Dùng ở Thêm hàng mới (POS, mặc định Viên), hàng ngoài danh mục ở Sổ vay (mặc định Viên), form Danh mục (ĐVT nhỏ nhất + ĐVT lớn hơn).
- **Thanh tiêu đề tự thu gọn** (`fitTop` trong `ui.js`, chạy khi đổi màn / đổi bề rộng / đổi nút): tiêu đề bị che thì lần lượt thêm `fit1` (nút phụ chỉ còn icon), `fit2` (ẩn chữ "Hiển thị tất cả", ẩn phím), `fit3` (mọi nút chỉ icon), `fit4` (tiêu đề xuống 2 dòng, nút hẹp hơn), `fit5` (01/12/2026: vẫn bị cắt – VD Sổ vay / Sổ hóa đơn / Bán hàng trên điện thoại hiện "Sổ vay…" – thì nhóm nút `#topActions` xuống hàng riêng, tiêu đề 1 dòng đủ chữ). Nút chỉ dùng ở máy bàn ẩn trên điện thoại bằng `hide-m`: File mẫu / Nhập Excel (Danh mục), In sổ (Sổ vay), In (Sổ hóa đơn). Nút **xuất Excel** (Báo cáo bán hàng, Xuất Excel ở Lịch sử bán / Sổ vay / Sổ hóa đơn) hiện cả trên điện thoại (25/11/2026) – đừng gắn lại `hide-m`.
- **Thanh phân loại** `VM.ui.catBar(el, { cat, counts(), onCat(k) })` → `{ set, refresh, cat }`: tab Tất cả / Thuốc / TPCN / Vật tư / Khác kèm số mặt hàng; bấm lại tab đang chọn thì về Tất cả. Ở Bán hàng: lọc danh sách hàng bên trái; ở Danh mục: lọc bảng. (Nút "Hay bán" đã bỏ theo yêu cầu khoa ngày 18/11/2026; `topProducts` vẫn còn trong store, dùng cho Tổng quan.)
- **Chế độ tối giản / "Hiển thị tất cả":** mặc định chỉ hiện thông tin cần để làm việc. Phần tử có lớp `.xd` bị ẩn bằng `.app:not(.show-all) .xd{display:none!important}`; nút `#detailBtn` trên thanh tiêu đề (chỉ hiện ở màn khai báo `detail: true`: Bán hàng, Lịch sử bán, Danh mục, Sổ vay, Sổ hóa đơn) bật lớp `show-all` trên `#app`, lưu `vmhub.detail` và phát sự kiện `window` `vm-detail`. Khi viết màn mới: thông tin phụ (mã hàng, lô, HSD, PID, ngày tương đối, bộ lọc ít dùng…) gắn `.xd`, không gắn cho thứ cần để thao tác. Đã bỏ dòng chữ nhỏ (`crumb`) dưới tiêu đề ở mọi màn.
- **Màn Bán hàng** (`modules/pos.js`), tiêu đề "V-Pharma Hub", chia đôi màn:
  - **trái** (`.pos-left`): thanh phân loại `#catBar`, ô `#posSearch` (chỉ ghi "Tìm kiếm") + nút micro, danh sách hàng `#posRes` (`.pr-i`: tag nhóm, tên, cảnh báo hết hàng / cận hạn, giá / ĐVT; mã hàng · tồn là `.xd`). **Ô trống thì KHÔNG liệt kê hàng** (01/12/2026, yêu cầu của khoa): `#posRes.idle` chỉ có dòng nhắc "Gõ tên thuốc để tìm", thanh phân loại `#catBar` ẩn; gõ / quét / nói tên thuốc mới hiện kết quả (≤ 40, theo điểm khớp + `productFreq`) và thanh phân loại để lọc thêm. ↑ ↓ chọn dòng, Enter: thử `matchScan` trước (máy quét), không khớp thì thêm dòng đang tô; Esc xóa ô tìm;
  - **phải** (`aside.cart`, sticky): giỏ hàng `.crow` (tên + dòng nhỏ ĐVT / đơn giá, bước số lượng, thành tiền, xóa). **Đơn giá không sửa được** trong giỏ (bỏ 19/11/2026), giá lấy từ Danh mục; nháp cũ có giá đã sửa được đặt lại về giá danh mục khi mở, mục gập "Khách hàng" (**Họ và tên khách** + **Ngày sinh**, 02/12/2026 – bỏ ô PID: gõ `dd/mm/yyyy`, `ddmmyyyy` hoặc `ddmmyy` (năm 2 số lớn hơn năm nay → 19xx), rời ô tự chuẩn về `dd/mm/yyyy`; ngày không có thật / tương lai / quá 130 tuổi → viền đỏ + chặn thanh toán; lưu `sale.dob` = `yyyy-mm-dd`; đơn cũ còn `pid` vẫn hiện, Excel chỉ thêm cột PID khi có đơn cũ), tổng tiền, 2 nút QR (F4) / Tiền mặt (F8). Màn 1440×900 thấy ≥ 6–7 mặt hàng cùng tổng và nút thanh toán;
  - nút trên cùng: **Thêm hàng mới** (hàng ngoài danh mục; từ 30/11/2026 chỉ người có `catalog_edit` – Trưởng khoa / Quản trị – thấy nút, Dược sĩ không thấy, `openSpecial` cũng chặn), **Báo cáo bán hàng** (Excel đơn bán, chọn ngày / tuần / tháng / khoảng / tất cả), **Đơn mới** (F9). ≤1024px giỏ xuống dưới danh sách.
  - **Cảnh báo tồn thấp:** pill vàng `#lowBtn` "N tồn thấp" trên đầu giỏ (mặt hàng đang bán có `stock ≤ minStock`, kể cả hết hàng), ẩn khi N = 0, không chiếm chỗ dòng hàng. Bấm → hộp liệt kê Tồn / Tối thiểu → "Mở Danh mục" (`#/catalog/alert`). Cập nhật mỗi lần vẽ lại giỏ.
- **Lịch sử bán:** bảng `.ht` chữ 12,5px, `table-layout:fixed`, mỗi ô 1 dòng; đơn nhiều mặt hàng thì mỗi mặt hàng 1 dòng trong ô "Mặt hàng" (`tên × SL đvt`). Đơn hôm nay chỉ hiện giờ, đơn cũ hiện `dd/mm giờ`; mã đơn rút gọn (`Q1-0006`, tooltip đủ mã). Mặc định hiện **tất cả đơn** (09/12/2026), đơn hủy có pill Đã hủy và không tính vào doanh thu. Cột Khách / PID, bộ lọc ngày / dược sĩ / hình thức / đối soát, tổng QR – tiền mặt là `.xd`. Mobile còn Mã đơn / Mặt hàng / Tổng tiền.
- **Bảng Sổ hóa đơn không cuộn ngang** (`table-layout:fixed`, container query `@container it`): ≤1240px ẩn Bàn giao, ≤1080px ẩn Mặt hàng + nút thao tác chỉ còn icon, ≤900px ẩn Sổ, ≤720px ẩn Hàng về / Trạng thái và hiện dòng `.i-meta` (ngày · sổ · trạng thái) dưới tên NCC, ≤520px ẩn Tổng tiền (đưa vào `.i-meta`). Thanh "Đã chọn N" (`#iBulk`) nằm cạnh tab trạng thái, tự xuống dòng.
- **Sổ hóa đơn (tối giản):** cột Hàng về chỉ ngày; cột NCC · Số HĐ 1 dòng tên NCC + "HĐ số"; số mặt hàng, VAT, người bàn giao, thanh tiến trình, ngày HĐ / PO, ghi chú, lọc NCC / khoảng ngày là `.xd`.
- **Danh mục hàng** (`modules/catalog.js`):
  - **Nút File mẫu + Xuất Excel ở Danh mục đang ẩn** (30/11/2026, khoa: định dạng file danh mục sẽ khác; chỉ còn Nhập Excel). Code `HEAD` / `SAMPLE` / `exportXls` vẫn giữ để bật lại. **File mẫu** `Vinmec_MauNhap_DanhMuc.xlsx` đúng 10 cột, theo thứ tự: `Mã hàng / Tên hàng / Nhóm hàng / Hàm lượng / Kho / Đơn vị tính / Giá bán / Số lượng tồn / Hạn sử dụng / Số lô` (hằng `HEAD`, 3 dòng mẫu `SAMPLE`). Xuất Excel dùng 10 cột đó rồi nối thêm các cột phụ (`EXTRA`: Mã SAP, GTIN, Hoạt chất, Tồn tối thiểu, ĐVT 2/3 + hệ số + giá, ĐVT bán mặc định, Trạng thái) để nhập lại không mất dữ liệu.
  - Nhập Excel: "Nhóm hàng" nhận chữ (Thuốc OTC / Thực phẩm chức năng / Vật tư y tế / Khác, hoặc OTC / TPCN / VTYT); "Kho" nhận "Kho Nhà thuốc" → Y001, "Kho nội trú" → Y003 hoặc mã kho. "Số lượng tồn" tính theo **ĐVT của dòng**: mặt hàng đã có và ĐVT là Hộp (hệ số 100) thì 3 → tồn 300 viên. HSD trống thì giữ HSD cũ nếu mặt hàng đã có, mặt hàng mới thì báo lỗi.
  - **Nhận thẳng file danh mục + bảng giá của khoa** (28/11/2026, `headKey` trong `catalog.js`): tiêu đề song ngữ nhiều dòng trong 1 ô, dòng tiêu đề tìm trong 15 dòng đầu. `Mã OH` → mã hàng, `Tên thuốc, nồng độ, hàm lượng` → tên, `Đơn vị tính` → ĐVT, **`Giá ngoại trú (gồm VAT)`** → giá bán. **Bỏ qua, không lưu ở đâu:** cột `UOM` tiếng Anh, Tỉ lệ VAT, giá chưa VAT, giá nội trú, Ghi chú (hộp xem trước liệt kê các cột bị bỏ). File không có cột HSD → thuốc mới HSD trống, tồn 0. **Nhóm theo mã OH** (30/11/2026, `catFromCode` trong `catalog.js`): thuốc mới không có ô Nhóm tự xếp theo tiền tố mã `AA.` Thuốc · `AC.` TPCN · `AE.` Vật tư · `AD.` (dược mỹ phẩm) / `AG.` Khác, hộp xem trước ghi số thuốc mỗi nhóm (`#impByCode`); mã không theo dạng này mới dùng ô chọn nhóm (mặc định Thuốc); thuốc đã có giữ nhóm cũ (kể cả nhóm Trưởng khoa sửa tay). Form Thêm mặt hàng cũng tự chọn nhóm khi gõ mã OH, trừ khi người nhập đã tự chọn. Mã lặp lại trong file bị chặn ở dòng sau. Giá dạng chữ `1,250,000` đọc đúng. Báo lỗi theo **số dòng thật trong Excel** (`row.line` từ `VM.xlsx.readTable`, dòng trống không làm lệch số). Trưởng khoa nhập 1 lần → lên danh mục hệ thống, mọi tài khoản tự nhận khi đăng nhập.
  - **Xóa mặt hàng** (28/11/2026, chỉ Trưởng khoa / quyền `catalog_edit`): cột ô chọn đầu bảng + ô "chọn tất cả" (chọn mọi mặt hàng **đang hiện** theo bộ lọc / nhóm / ô tìm – chọn "Tất cả" để gồm hàng ngừng bán), thanh `#cBulk` "Đã chọn N · Đưa N lên hệ thống (nếu có hàng chỉ trên máy) · Xóa N mặt hàng · Bỏ chọn"; nút **Xóa mặt hàng** ở form sửa. Hộp xác nhận liệt kê tên, nhắc số thuốc thuộc danh mục hệ thống (mọi cơ sở, mọi máy mất theo) và số mặt hàng còn tồn; chỉ cần bấm **Xóa mặt hàng** trong hộp (bỏ bước gõ `XOA` theo góp ý của khoa 28/11/2026), vẫn tạo snapshot trước. Xóa = xóa hẳn (không phải ngừng bán): máy chủ xóa `drugs` + `drug_units`, ghi `drug_log` action `delete`; máy khác bỏ theo qua `VM.drugs.sync()` + `api/sync`. Đơn bán / sổ vay / hóa đơn cũ giữ tên thuốc; giỏ POS có thuốc đã xóa báo "Mặt hàng không còn trong danh mục". Dược sĩ không thấy ô chọn / nút xóa, gọi thẳng API → 403.
  - **Bỏ dòng cảnh báo "N mặt hàng chỉ có trên máy này"** (28/11/2026, góp ý của khoa – đưa lên 1 lần là cả khoa thấy): nút "Đưa lên hệ thống" chuyển vào thanh `#cBulk`, chỉ hiện khi chọn mặt hàng chưa có trên danh mục hệ thống.
  - Form thêm / sửa chỉ hiện 10 trường như file mẫu; mã SAP, GTIN, hoạt chất, ĐVT lớn hơn (Vỉ/Hộp), ĐVT bán mặc định, tồn tối thiểu, ngừng bán nằm trong mục gập "Thông tin thêm". Khi sửa, số tồn chỉ đọc; nút "Điều chỉnh tồn" ngay dưới ô mở hộp điều chỉnh (bắt buộc lý do).
  - Bảng danh mục **không cuộn ngang**: `table-layout:fixed`, mỗi ô 1 dòng + `…` (tooltip có đủ chữ). Cột phụ tự ẩn theo **container query** `@container ct` (bề rộng thật của bảng, không phải màn hình), nên thu rèm là hiện lại đủ cột: ≤1068px ẩn Kho, ≤984px ẩn Số lô, ≤894px ẩn Hàm lượng + Nhóm, ≤700px chỉ còn Tên / Giá / Tồn / Sửa. Dòng sắp hết / cận hạn tô vàng, hết hàng / hết hạn tô đỏ, kèm chip có icon. Nhấp đúp một dòng để sửa.
  - Dữ liệu mẫu có hàm lượng cho mọi mặt hàng và 1 mặt hàng nhóm Khác (KH001). Dữ liệu mẫu cũ được `migrate()` bổ sung một lần (cờ `seq.demoCat2`).
  - Thêm **26 mặt hàng gộp từ nhánh `main`** (`demoCatalogMain`, cờ `seq.demoCat3`): Panadol OTC009–013, TPCN04–09, Omron VTYT04–08, La Roche-Posay + Thái Dương KH002–011. Dược mỹ phẩm / Chăm sóc cá nhân xếp vào nhóm `other`, tên nhóm cũ giữ ở `group`. Hệ số ĐVT suy từ quy cách (VD Panadol Extra 15 vỉ × 12 viên → Hộp = 180). Thêm sau lịch sử bán mẫu nên không có đơn bán mẫu; tổng cộng 41 mặt hàng.
  - `#/catalog/alert` mở sẵn bộ lọc "Cần chú ý" (dùng cho cảnh báo tồn thấp ở Bán hàng).
- **Mã vạch:** `matchScan(raw)` khớp lần lượt GTIN (từ mã DataMatrix GS1 hoặc EAN), mã hàng, mã SAP.
  - Lô/HSD đọc từ DataMatrix được ưu tiên hơn lô/HSD trong danh mục.
  - GTIN mẫu dùng tiền tố `20` (dải dùng nội bộ của GS1), không trùng sản phẩm thật.
- **Xếp hạng gợi ý:** điểm fuzzy + số đơn có mặt hàng trong 60 ngày (`productFreq`).
  - Gõ ≤ 2 ký tự thì chỉ lấy kết quả khớp đầu từ hoặc chứa chuỗi (ngưỡng 80).
  - Tên người quen ở Sổ vay (`peopleFreq`): nhân viên 0,5 điểm; mỗi lần xuất hiện trong phiếu vay +1; trong 14 ngày gần đây +1.
- **AI (`core/ai.js`):**
  - Mọi lời gọi mạng đi qua `guard()`: địa chỉ không thuộc mạng nội bộ bị chặn, trừ khi bật `settings.ai.allowPublic`.
  - Ảnh hóa đơn chỉ giữ trong bộ nhớ, không lưu vào state.
  - XML hóa đơn điện tử (TT78 / QĐ 1450) được đọc trực tiếp, không cần OCR. Bỏ dòng `TChat` 3, 4 (chiết khấu, ghi chú).
  - Khi lưu hóa đơn từ OCR, mỗi ô máy đọc được mà dược sĩ giữ nguyên cộng vào `aiStats.ocr.kept`.
  - Khi thêm hàng bằng giọng nói, chọn đúng gợi ý đầu tiên thì cộng `aiStats.voice.top1`.
  - Chi tiết mô hình đề xuất và cách nghiệm thu: [docs/AI-cuc-bo.md](docs/AI-cuc-bo.md).
- **AI của app (bản Vercel / `npm run dev`; OpenAI, Gemini, Qwen)** – chế độ `stt: 'app'` và `ocr: 'app'`:
  - Trình duyệt gọi `api/stt`, `api/ocr`, `api/health` (đường dẫn tương đối, cùng tên miền nên **không qua `guard()`**). Khóa nằm ở biến môi trường máy chủ (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `QWEN_API_KEY`, `LOCAL_AI_URL`), **không bao giờ** xuống trình duyệt hay vào git.
  - Request mang `provider` (`settings.ai.ocrProvider` / `sttProvider`, mặc định `auto`). `pick()` trong `api/_providers.js`: nhà cung cấp được yêu cầu nếu có khóa → `AI_OCR_PROVIDER` / `AI_STT_PROVIDER` → cái đầu tiên có khóa theo `ORDER` (openai, gemini, qwen, local). Phản hồi kèm `provider`, `model`, `ms`.
  - Mô hình: biến `*_OCR_MODEL` / `*_STT_MODEL` ghi được nhiều tên, cách dấu phẩy; app dùng tên **đầu tiên**, `npm run eval` thử **tất cả**. Mặc định: OpenAI `gpt-4.1-mini` / `gpt-4o-mini-transcribe`; Gemini `gemini-3.8-flash` / `gemini-3.5-flash-lite` (Interactions API, header `x-goog-api-key`); Qwen `qwen3-vl-plus` / `qwen3-asr-flash` (DashScope chế độ tương thích OpenAI, vùng Singapore); tự cài `qwen2.5vl:7b`.
  - `api/health` trả `{ok, ready, providers:{id:{label, ready, ocr[], stt[]}}, defaults:{ocr, stt}}`. Cài đặt → thẻ AI: 2 ô chọn nhà cung cấp (ẩn khi chế độ không phải `app`; nhà cung cấp chưa có khóa bị khóa và ghi "· chưa có khóa"), dòng trạng thái liệt kê nhà cung cấp sẵn sàng, bảng độ chính xác theo `aiStats.by`. Trạng thái đọc bản nháp `st.ai`, không đọc cài đặt đã lưu.
  - Máy chủ tự dựng prompt OCR (`api/_prompt.js`, giữ khớp với `PROMPT` trong `ai.js`), chỉ nhận ảnh `data:image/(jpeg|png|webp)` → không ai dùng ké làm chatbot. Chặn `Origin` khác tên miền app (403), thân > 4,4 MB (413), sai `Content-Type` (415: `api/ocr` JSON, `api/stt` multipart). **Giới hạn lượt gọi** mỗi tài khoản (30/11/2026, `aiQuota` trong `api/_auth.js`, bảng `throttle`): `AI_OCR_PER_HOUR` (mặc định 300) / `AI_STT_PER_HOUR` (600) lần / giờ, tính trước khi gọi nhà cung cấp → 429. `api/health` chưa đăng nhập chỉ trả `{ok, ready}`, đăng nhập rồi mới có `providers` / `defaults`. Lỗi 401 / 404 / 429 của nhà cung cấp đổi thành câu tiếng Việt.
  - Giọng nói: ghi âm tối đa 10 giây → WAV 16 kHz (`toWav16k`) → `api/stt`, kèm `prompt` = tên thuốc trong danh mục (xếp theo `productFreq`, ≤ 700 ký tự) để mô hình viết đúng tên biệt dược.
  - Ảnh OCR: JPEG 2000px / 0,85; nếu > 3,8 MB thì nén lại 1600px / 0,75 (Vercel nhận tối đa 4,5 MB). OCR đọc thêm `sellerTax` (MST bán) và `invoiceSymbol`. Thời gian chờ OCR 130 giây.
  - `VM.isHosted()` (util.js) = `window.VM_APP_API === true` (do `npm run dev` chèn vào trang) hoặc trang chạy https và không phải địa chỉ nội bộ. Dữ liệu mới khi có máy chủ AI mặc định `stt:'app', ocr:'app'`; chạy `serve.py` mặc định `stt:'local', ocr:'lan'` như cũ. `migrate()` chuyển `stt` `local`/`server` → `app` **một lần** cho dữ liệu cũ (chưa có `ai.ocr`) mở trên bản Vercel, VD khôi phục file sao lưu từ máy bàn; đồng thời bổ sung `ocrProvider` / `sttProvider` = `auto`.
  - `track()` cộng thêm vào `aiStats.by['ocr:<provider>/<model>']` / `['voice:…']` để so sánh nhà cung cấp trên dữ liệu thật.
  - **Đánh giá** (`npm run eval`): OCR chấm độ đúng từng trường đầu hóa đơn và dòng hàng, tỉ lệ "đúng cả 4 trường quyết toán" (số HĐ so nguyên chuỗi kể cả số 0 đầu, ngày, tổng SL, tổng tiền), số dòng hàng, JSON hợp lệ, thời gian (trung vị / p90), chi phí / 1.000 hóa đơn (`tools/prices.json`, giá `null` = "chưa có giá"); giọng nói chấm tỉ lệ đúng tên thuốc, WER / CER sau chuẩn hóa tiếng Việt (số → chữ). Lỗi 429 thử lại 1 lần sau 20 giây.
  - Chạy local bằng `serve.py` thì **không có** `api/` (chỉ là trang tĩnh): chế độ `app` sẽ báo "AI của app chỉ chạy trên bản Vercel hoặc khi mở bằng npm run dev".

## 5. Thiết kế giao diện ("Medical modern")

- **Token màu** đặt trong `:root` của `app.css`:
  - màu chính teal `--primary #0b7a75`;
  - trạng thái: info `#1d6fd8`, success `#15803d`, warning `#b45309`, danger `#c62828`;
  - nhóm hàng: OTC xanh lá `--otc`, TPCN cam `--supp`, VTYT tím `--device`.
- **Font và khoảng chạm:** Be Vietnam Pro (Google Fonts). Vùng bấm tối thiểu `--tap: 44px`, nút lớn 48px.
- **Màu theo nghiệp vụ:** `route()` gán `#app[data-area=retail|loans|invoices|system]`, CSS đặt `--ac` / `--ac50` / `--ac100`: Bán lẻ teal `#0b7a75`, Sổ vay xanh dương `#2160c4`, Hóa đơn tím `#6d3fc0`, Khác xám `#475569`. Dùng cho viền trên thanh tiêu đề, icon trang `.page-ic`, mục đang chọn trên rail / rèm. Màu trạng thái (info / success / warning / danger) giữ nguyên ở mọi nghiệp vụ.
- **KPI:** màu theo icon (`.kpi-ic.info/warn/danger`, dùng `:has`), dải màu 4px bên trái, icon nền đặc, số đậm 800. Cỡ số tự co theo bề rộng thẻ (`container-type:inline-size`, `clamp(18px, 10.5cqi, 28px)`) để số tiền dài không tràn.
- **Rail + rèm:** rail rộng 76px (`--rail`), rèm rộng 232px (`--cur`). Mỗi mục có badge số lượng việc cần xử lý. Chip trạng thái sao lưu nằm cuối rèm, chấm màu tương ứng nằm trên rail.
- **Nổi bật mục hay dùng:** tông vàng `--hot #d97706`, nền `--hot-50` / `--hot-100`. Dùng cho mục `hot` trên rèm, chip tên người quen ở Sổ vay, ô do OCR điền (`.ai-fill`).
- **Giỏ hàng POS:** cột phải (`minmax(380px, 41%)`), mỗi mặt hàng cao ~57px (`.crow`: tên trên, ĐVT + giá nhỏ dưới). Màn 1440×900 thấy đủ 7 dòng không cần cuộn.
- **Hộp phím tắt dưới rèm** (`.cur-keys`): lưới 2 cột `max-content / 1fr`, phím không xuống dòng, chú thích tự xuống dòng, không tràn.
- **Biểu đồ Thống kê vay:** lề phải 58px cho nhãn "TB", nhãn trục X chỉ vẽ khi cách cột Dự báo ≥ 46px, tooltip bị kẹp trong khung.
- **Breakpoint:** 1380 / 1199 / 1024 / 767px.
  - Bảng rộng dùng `.table-wrap`.
  - Cột phụ ẩn trên mobile bằng `.hide-m`.
- **Trạng thái không chỉ dựa vào màu:** pill luôn có icon + chữ.
- **Biểu đồ** (Tổng quan, Thống kê vay) làm theo skill dataviz: chỉ dùng một màu, đầu cột bo 4px, lưới nhạt, có tooltip khi rê chuột, vùng giờ cao điểm 11–13h.
- **Lớp CSS hay dùng:**
  - nút: `.btn` (`primary|tonal|ghost|danger|sm|lg|xl|icon|block`);
  - form: `.field`, `.input`, `.select`, `.form-grid` + `.c3/.c4/.c5/.c6/.c8/.c12`;
  - bố cục và hiển thị: `.card`, `.kpis` / `.kpis.compact`, `.seg`, `.pill`, `.tag`, `table.t`, `.alert`, `.timeline`, `.kv`;
  - khối in: `#printArea .sign`.
- **Phím tắt:**
  - POS: F2 hoặc `/` tìm hàng, ↑ ↓ Enter chọn hàng trong danh sách, F3 nói (giọng nói), F4 thanh toán QR, F8 tiền mặt, F9 đơn mới;
  - Màn chọn nghiệp vụ (ngay sau khi vào ca): `1` Bán lẻ, `2` Sổ vay, `3` Sổ hóa đơn;
  - Hướng dẫn: → / Enter tiếp, ← quay lại, Esc bỏ qua;
  - Sổ vay: `N` tạo mã vay mới; khi tạo: F2 hoặc `/` về ô quét, Enter thêm thuốc, Esc bỏ thuốc vừa quét, Ctrl+Enter hoàn thành / lưu mã vay, Enter ở ô người cho vay thì lưu;
  - Sổ hóa đơn: `S` quét hóa đơn (XML / ảnh), `N` ghi tay, `Q` copy quyết toán trong ngày;
  - Esc đóng modal.

## 6. Sao lưu (4 lớp)

1. **Tự lưu ngay:** mỗi lần `save()` ghi thẳng vào localStorage.
2. **Snapshot trong IndexedDB:**
   - tạo mỗi `snapshotMinutes` phút nếu có thay đổi;
   - tạo khi mở app (nếu snapshot gần nhất đã quá 1 giờ), khi đóng tab, khi kết thúc ca, và trước khi khôi phục, nhập file hay xóa dữ liệu.
3. **Tự ghi vào thư mục** bằng `showDirectoryPicker`, chỉ có trên Chrome/Edge:
   - mỗi ngày một file `vinmec-pharmacy-backup_YYYY-MM-DD.json`;
   - mỗi lần mở trình duyệt phải cấp lại quyền ghi.
4. **Tải file `.json` thủ công:**
   - file có `checksum`;
   - trước khi khôi phục có bước xem trước, so sánh số bản ghi hiện tại với số bản ghi trong file.

Mức cảnh báo của `backup.status()`:

- `bad`: chưa có snapshot nào và cũng chưa từng tải file;
- `warn`: bản sao gần nhất nằm ngoài trình duyệt (thư mục hoặc file tải về) đã quá 24 giờ;
- `ok`: các trường hợp còn lại.

## 7. Bảo mật & quyền riêng tư (bắt buộc)

- **Khóa AI** (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `QWEN_API_KEY`, `LOCAL_AI_KEY`) chỉ nằm trong file `.env` trên máy (đã bị `.gitignore` / `.vercelignore` chặn) và biến môi trường của Vercel. Không ghi vào code, `vercel.json`, `.env.example` hay localStorage; các script không in giá trị khóa ra màn hình.
- Chế độ "AI của app" gửi âm thanh / ảnh hóa đơn tới nhà cung cấp đã chọn. OpenAI API và gói trả phí của Gemini / Alibaba không dùng dữ liệu để huấn luyện theo mặc định; **gói miễn phí của Gemini thì có**. Bản chạy trong mạng bệnh viện vẫn dùng chế độ nội bộ (Qwen tự cài).
- Bộ mẫu đánh giá thật (`eval/samples/`) và kết quả (`eval/results/`) không lên git. Mẫu do `make-samples.mjs` sinh dùng NCC hư cấu có chữ "(MẪU)", MST 999000xxxx và dòng "MẪU THỬ – KHÔNG CÓ GIÁ TRỊ".
- Tài liệu khảo sát yêu cầu **xóa thông tin mật**. Vì vậy:

  - trong `docs/` chỉ ghi chức danh, không ghi tên thật;
  - dữ liệu mẫu và nhân viên mẫu đều là **tên hư cấu**;
  - không đưa tên nhân viên thật, PID hay thông tin bệnh nhân vào code hoặc docs.
- `.gitignore` đã chặn file sao lưu `*.json` và `*.xlsx` xuất ra, vì có thể chứa dữ liệu kinh doanh hoặc bệnh nhân. **Không commit các file đó.**
- **Vai trò + phân quyền theo chức năng** (23/11/2026, góp ý "Nên có role Admin để quản lý chính các chức năng riêng biệt"):
  - 3 vai trò: **Quản trị** (`admin`, luôn đủ quyền, người duy nhất sửa bảng phân quyền và tài khoản Quản trị), **Trưởng khoa** (`head`), **Dược sĩ** (`pharmacist`).
  - 12 chức năng (`api/_perms.js`): `pos` (Bán hàng + Lịch sử bán + AI giọng nói), `loans` (Sổ vay + Thống kê), `invoices` (Sổ hóa đơn + AI đọc HĐ), `catalog`, `catalog_add` (thêm thuốc **mới** ở Khác → Danh mục chung, 09/12/2026), `catalog_edit` (sửa danh mục chung), `dashboard`, `cancel_any` (hủy đơn người khác / ngày cũ), `bank` (TK nhận CK), `settings` (kể cả đặt lại app), `backup`, `users` (quản lý tài khoản). Mặc định: Trưởng khoa có tất cả; Dược sĩ có pos, loans, invoices, catalog, catalog_add, dashboard, backup. Bảng quyền đã lưu trước khi có quyền mới (không có `v` ≥ `PERMS_V`) tự nhận quyền mới theo mặc định (`ADDED` trong `_perms.js`); lưu bảng thì ghi `v`.
  - Bảng quyền lưu **theo cơ sở** (`facilities.perms`), sửa ở Khác → Quản trị → Phân quyền; người dùng nhận quyền mới khi tải lại trang / vào ca sau. Đổi vai trò / khóa / đặt lại MK → phiên của người đó chết ngay.
  - Máy chủ kiểm tra: `api/drugs` POST cần `catalog_edit` (riêng action `create` nhận cả `catalog_add`; mã đã có → 409), `api/ocr` cần `invoices`, `api/stt` cần `pos`, `api/admin` cần `users` (+ `admin` cho phân quyền / tài khoản Quản trị). Không ai tự khóa / tự đổi vai trò / tự đặt lại MK của mình; chỉ sửa được tài khoản cùng cơ sở.
  - Phía trình duyệt: `perm` trên module (ẩn menu, chặn đường dẫn), `VM.store.can()` cho nút trong màn. Bảng "Nhân viên" trong Cài đặt chỉ còn là danh sách gợi ý tên (sổ vay), không cấp quyền.
- **Đăng nhập** (20/11/2026): chỉ người có tài khoản do Trưởng khoa cấp (`npm run users`) mới vào được, không có đăng ký tự do.
  - Mật khẩu băm **scrypt** (N=32768, muối riêng), so sánh thời gian hằng; tên không tồn tại cũng tốn đúng thời gian và cùng câu báo lỗi (không dò được tên đăng nhập).
  - Phiên: mã ngẫu nhiên 256 bit trong cookie `HttpOnly; SameSite=Strict` (`__Host-…; Secure` trên https); máy chủ chỉ lưu SHA-256 của mã. Kết thúc ca xóa phiên trên máy chủ.
  - **Khóa khi không thao tác** (30/11/2026, người dùng chọn 15 phút): không chuột / phím / chạm / cuộn 15 phút (`VM.auth.IDLE_MIN`) → màn khóa che kín (`#lockRoot`, phía sau `inert`, phím tắt phía sau bị chặn), gửi nốt đồng bộ, ghi nhật ký "Khóa màn hình", **xóa phiên trên máy chủ**. Mở khóa = chỉ gõ mật khẩu của người trong ca (đăng nhập lại, giữ `loginAt`). **Phải tự gõ** (02/12/2026, người dùng yêu cầu: trình duyệt đã lưu mật khẩu thì ai đứng trước máy cũng mở được): ô mật khẩu `autocomplete="new-password"`, không có ô tên đăng nhập ẩn, gắn cờ bỏ qua của LastPass / 1Password / Bitwarden / Dashlane; giá trị do tự điền (`:autofill`, sự kiện `input` không `isTrusted` / không có `inputType` / `insertReplacementText`) bị xóa + báo "Hãy tự gõ mật khẩu"; bấm Mở khóa mà ô chưa được gõ thật → từ chối. Dán (Ctrl+V) vẫn được. Màn đăng nhập thường vẫn cho trình duyệt tự điền → về đúng chỗ, form / hộp thoại gõ dở còn nguyên; "Đổi người" → màn đăng nhập (bỏ tên điền sẵn). Thao tác đầu tiên sau khi máy ngủ / gập nắp quá 15 phút → khóa, không tính là thao tác. Đang quét hóa đơn hàng loạt (`VM.auth.hold('batch')`) không khóa. Nhiều tab: dùng chung `vmhub.act` / `vmhub.lock`; mở tab mới khi tab kia đang khóa thì tab mới hiện màn đăng nhập, không đá tab đang khóa ra (`boot` giữ `vmhub.session`). Logic ở `app.js` (`lockScreen`, `unlocked`, `switchUser`).
  - **Hạn phiên trên máy chủ trượt:** `SESSION_IDLE_MIN` = 20 phút kể từ lượt gọi API cuối (mỗi lượt gọi gia hạn, ghi CSDL ≤ 1 lần / phút), tối đa `SESSION_HOURS` = 12 giờ kể từ lúc đăng nhập. Chốt chặn khi trình duyệt không kịp khóa (tắt máy, cookie bị lấy). Lệch 5 phút so với 15 để máy chủ không cắt trước trình duyệt; tab đang dùng mà không phải tab đồng bộ gọi `GET api/auth` mỗi 5 phút để giữ phiên. Không đổi schema (dùng `sessions.expires_at` + `created_at`).
  - **Khóa theo (tài khoản, máy)** (30/11/2026; trước đó sai 5 lần khóa cả tài khoản → người ngoài biết `OCP2` + `TK01` / `DS01` là khóa được cả khoa, và tài khoản có thật trả 423 / không có trả 401 → dò được tên): sai 5 lần → khóa tài khoản đó **từ IP đó** 15 phút (`throttle` khóa `lf:<cơ sở>/<tên>:<ip>`), máy khác vẫn vào. Bị dò từ nhiều IP: 50 lần sai / giờ / tài khoản (`lg:…`) → khóa với mọi máy **chưa từng đăng nhập đúng** tài khoản đó trong 30 ngày (`ok:…:<ip>`, ghi khi đăng nhập đúng) – máy quầy quen vẫn vào; Quản trị thấy "đang khóa". Tên không tồn tại đi đúng các bước + cùng câu trả lời. Đặt lại MK / mở khóa trong Quản trị xóa mọi khóa đăng nhập của tài khoản. 20 lần sai từ một IP trong 15 phút → chặn IP (như cũ). Mật khẩu ≥ 8 ký tự, có chữ và số, không chứa tên đăng nhập.
  - **Content-Security-Policy** (`vercel.json` + `tools/dev.mjs`): `script-src 'self'` – trang không còn script nội tuyến nào (không `onclick="…"`, không `<script>` trong HTML; `dev.mjs` báo "AI của app" bằng `<meta name="vm-app-api">`). Lưới an toàn thứ 2 nếu một chỗ quên `esc()`: dữ liệu Dược sĩ gõ đồng bộ sang máy Quản trị không chạy được mã. **Khi viết code mới: không dùng thuộc tính `on…=` trong chuỗi HTML**, gắn sự kiện bằng JS (ô chặn bấm xuyên dòng: `data-stop` + `td.onclick = e => e.stopPropagation()`). Nguồn ngoài được phép: font Google, ảnh `img.vietqr.io`, ảnh `data:` / `blob:`; `dev.mjs` cho thêm `connect-src http: https:` (máy chủ AI trong mạng nội bộ) và `frame-ancestors 'self'` (trang test nhúng iframe). Thêm dịch vụ ngoài mới → sửa CSP ở cả 2 chỗ.
  - **Thao tác quản trị ghi Nhật ký** (`api/admin.js` → dòng `audit` id `srv_…` trong `sync_rows`, mọi máy cùng cơ sở thấy): tạo / sửa / khóa / mở tài khoản, đặt lại mật khẩu ("TK01 đặt lại mật khẩu của ds01 …"), sửa phân quyền.
  - `tools/dev.mjs` chỉ nhận `Host` = `127.0.0.1:<cổng>` / `localhost:<cổng>` (421 nếu khác – chặn DNS rebinding gọi máy chủ đang đọc `.env`), đường dẫn tĩnh phải nằm trong `app/` (so với `APP + path.sep`).
  - Tài khoản mới / đặt lại có mật khẩu tạm, `must_change`: chưa đổi thì mọi API khác trả 403. Đổi mật khẩu, đặt lại, khóa tài khoản, tắt cơ sở → các phiên khác chết ngay.
  - `api/ocr`, `api/stt`, `api/drugs`, `api/admin` đều đòi đăng nhập (`requireUser`) + quyền chức năng (`requireUser(req, { perm })`) **trên máy chủ** (sửa localStorage giả quyền vẫn bị 403). Mọi POST bắt buộc `Content-Type: application/json` + kiểm tra `Origin` (chống CSRF).
  - Giới hạn còn lại: dữ liệu nghiệp vụ trên máy (localStorage) không mã hóa – ai dùng được trình duyệt của máy đó vẫn đọc được bằng DevTools, và khi mất mạng sửa được số TK trên mã QR của máy đó (cần chạm vào máy: khóa màn hình 15 phút, kết thúc ca khi rời quầy). `api/sync` kiểm tra quyền theo loại bản ghi + các quy tắc ở §4 "Máy chủ kiểm tra từng bản ghi"; ngoài các quy tắc đó máy chủ vẫn tin nội dung bản ghi do máy đã đăng nhập gửi lên (VD người có quyền `loans` sửa được số lượng / lô của dòng vay chưa hủy, người có `invoices` sửa được hóa đơn chưa bàn giao – theo ý khoa, nhưng mọi lần sửa đều được máy chủ ghi tên người sửa + giá trị cũ → mới).

## 8. Nhật ký thay đổi

### 10/12/2026 – Danh mục chung: sửa từng thuốc + Thêm thuốc từ file (gộp, không thay cả danh mục) (nhánh `Duy`)

- **Sửa từng thuốc** (`VM.master.editOne`): nút bút chì cuối mỗi dòng / nhấp đúp dòng ở Khác → Danh mục chung, như Danh mục hàng. 1 form cho cả 2 danh mục: Mã OH chỉ đọc (khóa của thuốc), Mã SAP, Nhóm, Tên, ĐVT, Giá gồm VAT; 2 ô tick "Danh mục thuốc vay" (quyền `loans`, ghi bằng `VM.loanCat.addOne`) và "Danh mục hàng bán lẻ" (sửa thuốc đã có: `catalog_edit`, ghi lên danh mục hệ thống qua `VM.drugs.save` – chỉ đổi ĐVT nhỏ nhất + giá của nó, ĐVT lớn hơn giữ nguyên; thêm mới: `catalog_add`). Thuốc chỉ có ở 1 danh mục thì tick để thêm vào danh mục kia. Nhóm + giá chỉ mở khi tick bán lẻ (thuốc vay lấy nhóm theo mã OH). Tên khác nhau giữa 2 danh mục → nhắc, lưu là dùng chung 1 tên. Bán lẻ ghi trước (gọi máy chủ, lỗi thì dừng), danh mục vay sau, chỉ ghi khi có thay đổi; nhật ký "Sửa mặt hàng: tên: A → B · giá: … · mã SAP: …". Trưởng khoa có nút **Form đầy đủ** (form Danh mục hàng: quy đổi Vỉ/Hộp, mã vạch…).
- **Thêm thuốc từ file** (xem §4 "Danh mục thuốc vay"): nút mới + ô chọn Thêm vào / Thay toàn bộ trong hộp tải file. Danh mục bán lẻ vốn đã cập nhật theo mã (không xóa thuốc không có trong file) nên không đổi.
- Chỉ đổi `app/` (`master.js`, `loancat.js`, `app.css`); máy chủ không đổi.
- Kiểm tra (dev.mjs + SQLite tạm, Chrome headless qua DevTools Protocol, Trưởng khoa + Dược sĩ 2 hồ sơ riêng): 23/23 – bảng có nút sửa mỗi dòng; sửa thuốc ở cả 2 danh mục: tên + giá `1.350,5` + mã SAP lên máy chủ, giữ ĐVT Hộp, danh mục vay đổi theo, nhật ký đủ; thuốc chỉ ở danh mục vay: tick bán lẻ thiếu giá bị chặn, có giá → thêm, nhóm Vật tư theo mã `AE.`; Thêm từ file: hộp đếm 1 mới / 1 khác tên / 1 giống, còn 4 thuốc, giữ thuốc cũ, tên mới thắng, ĐVT trống giữ ĐVT cũ, giữ mã SAP cũ, nhật ký + `sync_rows` đúng; Tải file mặc định Thay toàn bộ, đổi sang Thêm vào được, bỏ tick danh mục vay khóa ô chọn; file giống hệt không ghi lại; Dược sĩ máy khác nhận đủ, ô bán lẻ khóa / không có Form đầy đủ, sửa được danh mục vay; 390px không tràn ngang; không lỗi JS.

### 10/12/2026 – File điều chuyển SAP lấy mã SAP, không lấy mã OH (nhánh `Duy`)

- Trước đó dòng vay tạo từ danh mục thuốc vay không có cột Mã SAP mang `sap` = mã OH, và file điều chuyển xuất luôn mã OH. Giờ cột Mã SAP chỉ nhận mã SAP thật (xem §4 "File điều chuyển SAP"); dòng vay cũ tự lấy mã SAP từ danh mục hiện tại nếu đã có, không có thì bị chặn để bổ sung. Chỉ đổi `app/assets/js/modules/loans.js`, máy chủ không đổi.
- Kiểm tra: `node --check`; logic chọn mã 5/5 trường hợp (dòng cũ sap = OH + danh mục có SAP → SAP; danh mục không có SAP → chặn; dược sĩ gõ SAP; mặt hàng bán lẻ có SAP; hàng ngoài danh mục). **Chưa chạy trên trình duyệt.**

### 10/12/2026 – Ô nhập giá: dấu . là hàng nghìn, dấu , là phần lẻ + số tiền bằng chữ (nhánh `Duy`)

- Khoa thử sau khi có giá lẻ: `96377,125` ra phần lẻ 0,125 nhưng không rõ `2.906` là 2906 hay 2,906. Trước đó dấu phẩy + đúng 3 chữ số (`2,906`, `125,125`) bị đọc là dấu nghìn kiểu Anh → giá dưới 1.000 đ có 3 số lẻ bị lưu gấp 1000 lần, không báo gì. Khoa chọn: `.` = hàng nghìn, `,` = phần lẻ (xem §4 "Giá bán tới 3 chữ số thập phân"). Ô gõ sai dạng bị chặn khi lưu; dưới mỗi ô giá có dòng đọc số tiền bằng chữ. Chỉ đổi `app/`, máy chủ không đổi.
- Kiểm tra: `priceIn` / `parsePrice` / `moneyWords` trên 17 + 8 + 30 trường hợp (mười lăm, hai mươi mốt / tư / lăm, một trăm lẻ năm, một nghìn không trăm lẻ năm, một triệu không trăm lẻ năm, tỷ, phẩy không năm); trình duyệt (dev.mjs + SQLite tạm, Chrome headless qua DevTools Protocol, gõ bằng `Input.insertText`): 19/19 – Danh mục `2.906` → "Hai nghìn chín trăm lẻ sáu đồng", `2,906` → 2,906 đ, `96377.125` → viền đỏ + báo, rời ô `96377,125` → `96.377,125`, lưu `1.25` bị chặn, ô giá ĐVT lớn hơn thêm sau cũng có dòng chữ, lưu 96377,125 / Hộp 289131,375 → đúng trên máy + máy chủ, bảng hiện `96.377,125 đ`, form sửa hiện sẵn; Bán hàng → Thêm hàng mới `12.500` → 12500, `12.5` bị chặn; Danh mục chung → Thêm 1 thuốc `2906.5` bị chặn; 390px không tràn ngang; không lỗi JS.

### 10/12/2026 – Giá bán giữ tới 3 chữ số thập phân

- Khoa dùng giá lẻ (VD giá gồm VAT 96377,4 / 96377,125 từ bảng giá ngoại trú); trước đó mọi chỗ nhập giá (`Math.round`) và cột `drug_units.price INTEGER` làm tròn về đồng. Xem §4 "Giá bán tới 3 chữ số thập phân". **Deploy `api/` cùng `app/`**: máy chủ cũ trả 400 "giá không hợp lệ" cho giá lẻ. Hóa đơn NCC (Sổ hóa đơn) không đổi.
- Kiểm tra: `parsePrice` 15 trường hợp; `api/drugs` trên SQLite tạm 6/6 (tạo / đọc lại 96377.125, sai số dấu phẩy động, giá tròn thành 0 bị từ chối); trình duyệt (dev.mjs + SQLite tạm, Playwright): Bán hàng hiện `96.377,125 đ/ống`, 2 ống thành tiền `192.754,25 đ`, tổng + hộp thanh toán `192.754 đ`, Danh mục + Danh mục chung hiện giá lẻ, không lỗi JS; `npm run attack` 55/55. **Chưa chạy trên Neon thật** (bước `ALTER COLUMN … NUMERIC` chạy ở lần gọi API đầu sau deploy).

### 09/12/2026 – Máy chủ kiểm tra từng thao tác ở Sổ vay và Sổ hóa đơn (nhánh `Duy`)

- Trước đó máy chủ chỉ hỏi "có quyền Sổ vay / Sổ hóa đơn không" rồi nhận nguyên bản ghi → gọi thẳng `api/sync` được: gạch sổ quá số vay, sửa / bớt lần gạch cũ, đổi người tạo, ghi lịch sử giả tên người khác, hủy không lý do, bỏ hủy, sửa số HĐ / tổng tiền của hóa đơn đã bàn giao, lùi trạng thái hóa đơn, hủy hóa đơn đã nhập hệ thống. Thêm `vetLoan` / `vetInvoice` trong `api/sync.js` (xem §4 "Máy chủ kiểm tra từng bản ghi"). Khoa chọn: **ai có quyền Sổ vay cũng sửa được mã vay sau khi tạo, kể cả số lượng** → không khóa, nhưng máy chủ ghi ai sửa gì. Không đổi schema CSDL. **Deploy `app/` và `api/` cùng lúc** (app cũ vẫn chạy: bản ghi bị từ chối thì máy tự lấy lại bản máy chủ).
- Giao diện: ô Số lượng trong "Sửa thông số" (Sổ vay), lịch sử gạch sổ ghi "(tài khoản X ghi)" khi người thực hiện khác tài khoản; hóa đơn đã bàn giao / đã nhập chỉ Trưởng khoa (`cancel_any`) thấy nút Sửa; hủy hóa đơn ghi thêm `cancelledBy` / `cancelledAt`.
- Kiểm tra: `npm run attack` thêm 20 bước A6 (sổ vay) / A7 (hóa đơn) → **55/55**; chạy 20 bước đó trên `api/sync.js` cũ → 12 LỌT + 8 HỎNG (bước đã phát hiện được lỗ hổng). Trình duyệt (dev.mjs + SQLite tạm, Chrome headless qua DevTools Protocol, Dược sĩ + Trưởng khoa): 13/13 – tạo mã vay, hộp Sửa thông số có ô SL, SL 0 bị chặn, sửa 5 → 7 lên máy chủ kèm lịch sử do máy chủ ghi, máy nhận lại không nhân đôi dòng sửa, đã gạch 3 thì không sửa xuống 2, hóa đơn đã bàn giao không có nút Sửa với Dược sĩ / có với Trưởng khoa, sửa lén tổng tiền trong localStorage → máy chủ giữ bản đúng và máy tự trả về, chip đồng bộ không báo lỗi; không lỗi JS. **Chưa chạy trên Neon thật / Vercel.**

### 09/12/2026 – Quét hóa đơn tự nhận diện thuốc hệ thống + mã OH (nhánh `claude/inspiring-noether-38poaw`, gộp vào `Duy`)

- Trước: chỉ gợi ý từ Danh mục bán lẻ, dược sĩ phải bấm nhận từng dòng → sau khi quét vẫn chỉ thấy tên của NCC. Giờ mỗi dòng hàng sau quét / XML / OCR **tự nhận diện** thuốc trong hệ thống (`VM.store.autoMatchLines`): tìm trong **Danh mục bán lẻ + Danh mục thuốc vay** gộp theo mã OH (`sysItems()`, cache theo `meta.rev`). Tự nhận khi đã nhớ cho NCC này, hoặc điểm ≥ 0,72, cùng hàm lượng và hơn thuốc thứ 2 ≥ 0,08; chưa chắc → chip gợi ý để bấm; khác hàm lượng → chip đỏ "khác hàm lượng", không tự nhận.
- Chip ✓ hiện **tên + hàm lượng hệ thống + "OH mã"** kèm nhãn "tự nhận diện" / "đã nhớ", nút Đổi / ×. Tên trên HĐ giữ nguyên trong ô (là chứng từ); kết quả lưu riêng `oh`, `ohName`, `pidBy` (dòng `auto` không được dùng để "nhớ"). Chi tiết hóa đơn + sheet Excel "Chi tiết dòng hàng" có thêm Mã OH / Tên trong hệ thống. Ghi thẳng hàng loạt cũng tự nhận diện.
- Kiểm tra (dev.mjs + SQLite tạm, Playwright): 14/14 – Paracetamol 500 → đúng mã OH, thuốc chỉ có ở danh mục vay vẫn nhận, Vitamin C 500 không bị nhận thành 1000, Panadol Extra không nhầm Paracetamol, thuốc lạ không khớp, lưu + nhớ theo NCC; `npm run attack` 35/35; không lỗi JS.

### 09/12/2026 – Công cụ sinh hóa đơn điện tử giả lập từ danh mục thật (`npm run samples:einvoices`, nhánh `Duy`)

- `tools/make-einvoices.mjs`: đọc danh mục (file "Tải danh mục (Excel)" / file hợp nhất / CSV – .xlsx nén hay không đều được; hoặc CSDL, chỉ SELECT, không gọi `db()` để khỏi chạy bước tạo bảng trên Neon) → sinh XML TT78 của 5 NCC hư cấu "(MẪU)", mỗi NCC một kiểu đặt tên: IN HOA không dấu, kèm quy cách (chỉ khi biết hệ số ĐVT), kèm SĐK, đổi g ↔ mg, tiền tố Thuốc / TPBVSK / VTYT; hoạt chất kiểu quốc tế (Omeprazol → Omeprazole, chỉ đuôi -azol / -in / -id / -im / -at; Paracetamol giữ nguyên); "23G" (cỡ kim) không bị coi là gam. Mỗi dòng chỉ được nhận khi hàm lượng y hệt bản gốc **và** `nameScore` (bản sao từ `store.js` – sửa bên đó thì sửa cả ở đây) xếp đúng thuốc đó đứng đầu; thuốc trùng tên khác bị bỏ. Mã hàng trên HĐ là mã NCC (không phải mã OH) để app phải khớp theo tên.
- **Sửa lỗi ngay sau khi giao:** người dùng chạy `npm run samples:einvoices -- --from "<file>"` trong PowerShell báo "Chưa có nguồn danh mục": PowerShell bỏ dấu `--` nên npm nuốt `--from` / `--n` / `--out` (đổi thành `npm_config_*=true`), chỉ chuyển giá trị. Giờ nhận giá trị đứng trơn (file .xlsx / .csv, số hóa đơn, `4-8`) và không ghi gì thì tự tìm file "Tải danh mục (Excel)" mới nhất trong thư mục Tải về (đọc từ registry, VD `E:. Download`). Đã thử trong PowerShell: lệnh cũ có `--`, chỉ đường dẫn, không ghi gì, gọi thẳng `node … --out`; sai đường dẫn → báo rõ.
- Danh mục thật **không** đưa cho AI: người dùng tự chạy lệnh, kết quả nằm trong `eval/samples/` (đã chặn khỏi git / Vercel).
- **Bản xem PDF** (`tools/xml-to-pdf.mjs`, `npm run xml2pdf`): đọc XML TT78 (có tiền tố namespace, CDATA), dựng trang A4 kiểu "Bản thể hiện của hóa đơn điện tử" (người bán / mua, bảng 8 cột kèm lô · HSD · nước SX, thuế theo từng mức, số tiền bằng chữ, ô ký, dấu "có / không có chữ ký số", chữ chìm "MẪU THỬ" khi là mẫu) rồi in bằng Chrome headless `--print-to-pdf`; HTML tạm + hồ sơ Chrome nằm trong thư mục tạm của hệ điều hành và bị xóa sau đó. Chân trang ghi rõ đây **không** phải bản thể hiện chính thức, tra bản gốc trên hoadondientu.gdt.gov.vn. `--no-open` qua npm trong PowerShell thành `npm_config_open=false` – cả 2 dạng đều được. Kiểm tra trong PowerShell: 1 file, cả thư mục, đường dẫn có dấu cách, sai đường dẫn → báo rõ.
- Kiểm tra (danh mục hư cấu 22 thuốc, có Paracetamol 500 / 650mg, Metformin 500 / 850mg, Augmentin 1g, Kim tiêm 23G): nguồn CSV, .xlsx nén có tiêu đề song ngữ ở dòng 3, SQLite tạm có ĐVT Hộp → quy cách "Hộp 10 vỉ x 10 viên"; 9 XML hợp lệ, SL × đơn giá = thành tiền, tổng khớp; Chrome headless chạy `VM.ai.parseXmlInvoice` + `VM.store.matchName` của app trên 7 HĐ: 31/31 dòng gợi ý đúng thuốc, không dòng nào "khác hàm lượng".

### 09/12/2026 – Dược sĩ thêm thuốc ở Danh mục chung (nhánh `claude/inspiring-noether-38poaw`, gộp vào `Duy`)

- Quyền mới `catalog_add` (mặc định Trưởng khoa + Dược sĩ; cơ sở đã lưu bảng quyền riêng tự nhận theo mặc định). Khác → Danh mục chung → **Thêm 1 thuốc**: Dược sĩ tick được "Danh mục hàng bán lẻ" (cần giá bán) → gửi thẳng `api/drugs` action `create` (không qua form Danh mục), mọi máy tự nhận. Mã đã có trong bán lẻ → báo "nhờ Trưởng khoa sửa". Sửa / nhập Excel / xóa vẫn chỉ `catalog_edit`.
- Kiểm tra (dev.mjs + SQLite tạm, Playwright, tài khoản Dược sĩ): thêm thuốc → có trong bán lẻ + máy chủ + danh mục vay; trùng mã → báo; gọi thẳng API update / bulk / delete → 403, create trùng → 409; `npm run attack` 35/35.

### 09/12/2026 – Đơn bán đã hủy vẫn hiện ở Lịch sử bán (nhánh `claude/inspiring-noether-38poaw`)

- Hủy đơn vốn chỉ đổi `status: 'cancelled'` (không xóa), nhưng Lịch sử bán mặc định lọc "Đơn hoàn tất" (ô lọc nằm cuối thanh) nên đơn vừa hủy biến mất, trông như bị xóa. Giờ mặc định **Tất cả đơn**; đơn hủy giữ nguyên dòng, mã đơn gạch ngang, cột Đối soát hiện pill **Đã hủy** (tooltip giờ hủy · người hủy · lý do), điện thoại hiện "Đã hủy" dưới tổng tiền. Dòng tổng ghi "N đơn (M đã hủy) · Doanh thu …" – doanh thu / QR / tiền mặt chỉ cộng đơn hoàn tất.
- Kiểm tra (dev.mjs + SQLite tạm, Playwright 1440 và 390px): hủy đơn → dòng còn nguyên, "Đã hủy", số dòng không đổi, doanh thu trừ đơn hủy; không lỗi JS.

### 08/12/2026 – Danh mục chung ở Khác, 4 nhóm ở Sổ vay, sửa số lượng XML, copy 5 trường cho tool, khớp tên thuốc NCC (nhánh `claude/inspiring-noether-38poaw`, từ `Duy`)

- **Màn mới Khác → Danh mục chung** (`modules/master.js`, `#/master`, quyền `catalog`; tải file / thêm thuốc cần `catalog_edit` hoặc `loans`): nơi **duy nhất** tải file danh mục. 1 file hợp nhất (bảng giá + danh mục đầy đủ + mã SAP ↔ OH, cách gộp trong Excel: [docs/HuongDan-HopNhat-DanhMuc.md](docs/HuongDan-HopNhat-DanhMuc.md)) → chọn đưa vào **Danh mục thuốc vay** (mọi thuốc) và / hoặc **Danh mục hàng bán lẻ** (chỉ thuốc có giá: `VM.catalog.importRows(rows, file, {pricedOnly:true})`). Nút **Thêm 1 thuốc** (`VM.loanCat.addOne` + form Danh mục điền sẵn `openEditor(null, pre)`), **Tải danh mục (Excel)** 3 sheet (Danh mục hợp nhất / bán lẻ / thuốc vay, ô thiếu để trống), **File mẫu** 10 cột. Bảng gộp có thanh 4 nhóm, ô trống hiện "—".
- **Bỏ chỗ tải file ở Sổ vay và Danh mục hàng:** nút Nhập Excel ở Danh mục → nút "Danh mục chung"; hộp Danh mục vay ở Sổ vay chỉ xem (`VM.loanCat.open(fn, {view:true})`), link tải chuyển sang `#/master`.
- **Danh mục thuốc vay có Mã SAP:** cột "Mã SAP / Material Number in SAP" được đọc; rows lưu `[mã OH, tên, ĐVT, mã SAP]` (phần tử 4 chỉ có khi khác mã OH). Dòng vay lấy `sap` theo mã SAP thật. `catalog.js` `headKey` cũng nhận "Material Number in SAP" → mã SAP, "Old Material Number OH" → mã hàng.
- **Sổ vay – 4 nhóm:** màn tạo mã vay có thanh Tất cả / Thuốc / TPCN / Vật tư / Khác (`#nlCatBar`) lọc gợi ý; tag gợi ý theo nhóm thay cho "Vay". Nhóm của thuốc danh mục vay theo tiền tố mã OH (`VM.store.catFromCode`, `VM.loanCat.catOf`).
- **Sửa lỗi XML hóa đơn:** `SLuong` `2.000` (dấu chấm thập phân theo chuẩn XML) bị `VM.parseNum` đọc thành 2000. `parseXmlInvoice` dùng `xNum` (chấm = thập phân, bỏ dấu phẩy) cho số lượng / đơn giá / chiết khấu / tổng.
- **Copy cho file tool (5 cột):** khối "Copy cho file tool" ở form ghi hóa đơn (sau khi quét / XML / OCR) và chi tiết hóa đơn: Số HĐ · Số lô · Hạn dùng (DDMMYY) · Ngày HĐ (DDMMYY) · Tổng tiền, mỗi lô 1 dòng; tổng tiền cả HĐ hoặc thành tiền từng dòng (gồm thuế); kèm tiêu đề tùy chọn. Lựa chọn nhớ ở `vmhub.toolCopy`.
- **Quyết toán:** thứ tự đổi thành **SL hàng tổng đã về · Ngày hàng về · Số hóa đơn** (đúng thứ tự cột file quyết toán của khoa) ở form, chi tiết, Copy quyết toán, Quyết toán ngày, sheet Excel; bảng xem trước Quyết toán ngày luôn hiện tên cột.
- **Khớp tên thuốc NCC ↔ danh mục** (`VM.store.matchName`, `nameScore`): so từ khóa sau khi bỏ dấu / quy cách đóng gói + **hàm lượng phải khớp** (khác hàm lượng bị trừ điểm nặng). Mỗi dòng hàng trong form hóa đơn có chip: ✓ đã khớp / ≈ gợi ý (bấm nhận) / ⚠ khác hàm lượng / chưa khớp → "Chọn khác" mở hộp tìm. Lựa chọn lưu ở dòng hàng (`pid`, `pidBy: 'user'|'mem'|'none'`) và **được ghi nhớ** theo NCC + tên (dựng lại từ các hóa đơn cũ, đồng bộ theo `invoices`, không thêm state mới) → lần sau cùng NCC tự khớp.
- Kiểm tra (dev.mjs + SQLite tạm, Playwright): 20/20 bước – tải CSV 4 thuốc (2 có giá) → danh mục vay 4 thuốc đủ SAP + 4 nhóm, bán lẻ 2 thuốc có SAP; thêm 1 thuốc `AD.` → nhóm Khác; Excel 3 sheet, ô thiếu trống; Danh mục không còn Nhập Excel; hộp Sổ vay chỉ xem; thanh 4 nhóm + tag nhóm + lọc Vật tư; XML `2.000` → 2, thành tiền 3.000; khối tool `0004521|L123|310528|081226|3.150`, copy ra tab; chip gợi ý Paracetamol 500mg; thứ tự quyết toán mới; không lỗi JS (ngoài 401 trước khi đăng nhập).

### 02/12/2026 – Màn khóa bắt tự gõ mật khẩu; ô khách hàng đổi thành Họ tên + Ngày sinh (nhánh `Duy`)

- **Màn khóa 15 phút:** trình duyệt đã lưu mật khẩu thì tự điền ở màn khóa → ai đứng trước máy cũng bấm Mở khóa được. Giờ màn khóa không cho tự điền, chỉ nhận mật khẩu gõ / dán thật (xem §7 "Khóa khi không thao tác").
- **Bán hàng:** mục "Khách hàng / PID" → "Khách hàng" với **Họ và tên khách** + **Ngày sinh**, không nhập PID nữa (xem §4 "Màn Bán hàng"). Lịch sử bán (cột "Khách hàng", chi tiết đơn), phiếu in, Excel (cột "Ngày sinh"), file sao lưu Excel theo. Máy chủ không đổi.
- Kiểm tra (dev.mjs + SQLite tạm, trình duyệt trong app): màn khóa không có ô tên đăng nhập, `autocomplete=new-password`; giả lập tự điền (gán giá trị + sự kiện `input` không tin cậy) → ô bị xóa + báo; gán giá trị không phát sự kiện rồi bấm Mở khóa → từ chối; gõ phím thật sai → "không đúng", đúng → về Bán hàng. Bán hàng: ô PID không còn; ngày `31/02/1970` → viền đỏ, F8 không mở thanh toán, focus về ô ngày sinh; `050368` → `05/03/1968`, thanh toán tiền mặt → đơn có `customer` + `dob: 1968-03-05` (cả trên máy chủ), giỏ / nháp trống lại; Lịch sử bán + chi tiết + Excel hiện đúng; 375px không tràn ngang; không lỗi JS.

### 01/12/2026 – Màn Quản trị bị trình chặn quảng cáo ẩn; sửa nút hiện mật khẩu (nhánh `Duy`)

- **Màn Quản trị trống trên trình duyệt của người dùng nhưng hiện đủ ở trình duyệt sạch.** Nguyên nhân thật: mọi lớp / id của admin.js bắt đầu bằng `ad-` / `ad…` (`ad-wrap`, `ad-perm`, `ad-c`, `adBody`…), nên bộ lọc chung của uBlock / AdBlock / AdGuard coi là quảng cáo và ẩn cả khối. Đã đổi hết sang tiền tố `qt-` / `qt…` (admin.js + app.css). Kiểm tra lại với luật giả lập trình chặn quảng cáo `[class^="ad-"],[id^="ad"]{display:none}`: tab Tài khoản và Phân quyền vẫn hiện đủ.
- **Quy ước mới:** không đặt lớp / id bắt đầu bằng `ad-`, `ads`, `banner`, `sponsor`, `promo`… (dễ bị trình chặn quảng cáo ẩn).
- **Nút "Hiện mật khẩu" (con mắt) không ăn.** `.btn:active{transform:translateY(1px)}` ghi đè `transform:translateY(-50%)` của `.pw-eye`, nên lúc nhấn chuột nút tụt xuống nửa chiều cao, nhả chuột rơi vào ô nhập và sự kiện click không tới nút. Giờ `.pw-eye` canh giữa bằng `top:0;bottom:0;margin:auto 0`, không dùng transform. Đã kiểm tra bằng click chuột thật: password → text → password.
- Hai sửa đổi ở mục ngay dưới (bỏ `VM.ui.go` trong render, bắt lỗi trong `route()`) vẫn giữ vì có ích, nhưng không phải nguyên nhân của màn trống.

### 01/12/2026 – Sửa màn Quản trị trống trơn (nhánh `Duy`)

- Quản trị báo mở Khác → Quản trị → Phân quyền thì màn trống: tiêu đề "Quản trị", mục con "Phân quyền" vẫn sáng nhưng không có nội dung. Nguyên nhân: `render` của admin.js gọi `VM.ui.go('admin')` khi chưa có quyền xem Phân quyền rồi `return`, và trông vào `hashchange` để vẽ lại. Nếu lúc đó sự kiện bị bỏ qua (handler trong app.js bỏ qua khi `skipHash` / chưa có `currentUser`) thì `#view` còn trống. Không tái hiện được bằng các luồng thường trên máy, nhưng đây là đường duy nhất để lại đúng trạng thái đó.
- admin.js: không chuyển trang nữa. Vẽ luôn tab Tài khoản tại chỗ và chỉ sửa địa chỉ bằng `history.replaceState`. Bỏ `data` cũ khi người đăng nhập đã đổi (đăng nhập người khác mà không F5).
- ui.js `route()`: bắt lỗi khi module vẽ màn. Có lỗi thì hiện thẻ "Không hiển thị được màn …" kèm thông báo lỗi thay vì để trống; lỗi vẫn ghi ra console.
- Kiểm tra (dev.mjs + SQLite tạm): Quản trị mới (đăng nhập + đổi mật khẩu tạm qua giao diện) vào Phân quyền thấy đủ 22 ô, cả khi F5 tại `#/admin/perms`. Giả lập mất quyền: hiện bảng Tài khoản ngay, địa chỉ `#/admin`. Giả lập module ném lỗi: hiện thẻ báo lỗi.

### 01/12/2026 – Tạo tài khoản Quản trị; ẩn mục Phân quyền với tài khoản khác (nhánh `Duy`)

- Hệ thống thật (Neon) trước đó chỉ có `tk01` (Trưởng khoa) và `ds01` (Dược sĩ). Đã tạo `qt01` ("Quản trị hệ thống", vai trò `admin`, cơ sở OCP2, kho Y001) bằng `node tools/users.mjs add`, với mật khẩu tạm bắt buộc đổi ở lần đăng nhập đầu. Mật khẩu không ghi vào repo.
- `admin.js`: `permsOk()` = người đang đăng nhập có `admin`. Nếu không phải Quản trị thì không vẽ thanh tab Tài khoản/Phân quyền, `subs` trả về rỗng (mục "Phân quyền" biến mất khỏi menu), và `#/admin/perms` tự chuyển về `#/admin`. Trưởng khoa vẫn quản lý tài khoản ở tab Tài khoản. Máy chủ vẫn chặn sửa phân quyền (`api/admin` action `perms`) như cũ.
- Kiểm tra (dev.mjs + SQLite tạm): với Trưởng khoa, `#/admin/perms` chuyển về `#/admin`, không có tab và không có mục con. Với Quản trị, thấy tab, bảng có 22 ô đánh dấu đều sửa được, có nút Lưu và mục con "Phân quyền".

### 01/12/2026 – Bảng Phân quyền không còn "trống" khi xem bằng tài khoản không phải Quản trị (nhánh `Duy`)

- Trưởng khoa / Dược sĩ chỉ xem được bảng Phân quyền: các ô đánh dấu bị khóa, và quy tắc chung `.t input[type=checkbox]:disabled{opacity:.3}` (làm cho ô chọn ở Sổ vay) làm cả ô đã tick mờ 30% → trông như bảng trống. Chế độ chỉ đọc giờ hiện ✓ (có quyền) / — (không có) như cột Quản trị, dòng dưới tiêu đề ghi rõ cách đọc. Quản trị vẫn sửa bằng ô đánh dấu như cũ.
- Kiểm tra (dev.mjs + SQLite tạm, Trưởng khoa): 17 ✓ + 5 — ở 2 cột Trưởng khoa / Dược sĩ, khớp `DEFAULT_PERMS`.

### 01/12/2026 – Chọn ĐVT theo quy cách đóng gói, sửa chữ "Sổ vay" bị cắt trên điện thoại, ẩn danh mục hàng ở Bán hàng (nhánh `Duy`)

- **ĐVT theo quy cách đóng gói** (`VM.store.unitsOf(p)`, `packSpec`, `unitLabel` trong `store.js`): file danh mục của khoa chỉ có 1 ĐVT, quy cách nằm trong tên (`Hộp 35viên`, `Hộp 50v`, `H/20gói`, `H30v`, `hộp 30 gói`, `Lọ 30v`, `Hộp 3 vỉ x 10 viên`). Đọc ra ĐVT lớn hơn (Vỉ / Hộp / Lọ / Chai / Túi) khi ĐVT nhỏ nhất cùng loại (viên / gói / ống / miếng), giá = giá ĐVT nhỏ nhất × hệ số. **Chỉ tính lúc chạy, không ghi vào danh mục / máy chủ**; ĐVT danh mục đã có (cùng tên hoặc cùng hệ số) được ưu tiên. Trên 516 thuốc thật: 10 thuốc có quy cách đọc được, còn lại giữ 1 ĐVT.
  - Bán hàng: ô ĐVT trong giỏ hiện `viên` / `Hộp (35 viên)`; đổi sang ĐVT đã có dòng thì gộp số lượng; giọng nói "hai hộp" khớp được ĐVT suy ra. Đơn bán lưu `unit` + `factor` như cũ, tồn trừ theo hệ số.
  - Sổ vay (Tạo mã vay): thuốc có ĐVT lớn hơn (danh mục bán lẻ hoặc tên trong danh mục vay) có ô chọn ĐVT, hiện "= 70 viên"; **sổ vẫn ghi theo ĐVT nhỏ nhất** (2 Hộp → 70 viên) nên file điều chuyển SAP / thống kê không đổi.
- **Sổ vay trên điện thoại** tiêu đề chỉ còn ~50px ("Sổ vay…") vì 4 nút + 2 nút phụ: thêm bước `fit5` ở `fitTop` (nút thao tác xuống hàng riêng). Sổ hóa đơn và Bán hàng trên điện thoại cũng được sửa theo.
- **Bán hàng ẩn danh mục hàng** khi ô tìm trống (xem §Màn Bán hàng), hướng dẫn ? cập nhật theo.
- Kiểm tra (dev.mjs + SQLite tạm, trình duyệt trong app 375×812 và 1440×900): 8 màn trên điện thoại đều hiện đủ tiêu đề; Bán hàng trống không có danh sách, gõ "para" hiện 7 dòng + thanh phân loại; thuốc thử "Acyclovir … Hộp 35viên" chọn Hộp (35 viên) → 96.250đ; Tạo mã vay chọn Hộp, nhập 2 → dòng 70 viên. `node --check` mọi file JS.

### 30/11/2026 – Ẩn File mẫu / Xuất Excel ở Danh mục, Dược sĩ không thêm hàng ngoài danh mục ở Bán hàng (nhánh `Duy`)

- Yêu cầu của khoa: định dạng file danh mục sẽ khác → ẩn nút **File mẫu** và **Xuất Excel** ở Danh mục (giữ Nhập Excel; hướng dẫn ? chỉ vào nút Nhập Excel). Bỏ quyền Dược sĩ **Thêm hàng mới** ở Bán hàng: nút chỉ hiện với `catalog_edit`. Máy chủ cũng chặn: `api/sync` từ chối đơn bán của người không có `catalog_edit` có thêm dòng `special` (tạo mới hoặc chèn vào đơn cũ); sửa / hủy / đối soát đơn cũ đã có dòng đó vẫn được. `npm run attack` thêm 4 bước A5 → 35/35 × 2.
- Kiểm tra (dev.mjs + SQLite tạm, trình duyệt trong app): Trưởng khoa – Danh mục không còn 2 nút, còn Nhập Excel + Thêm mặt hàng, Bán hàng còn Thêm hàng mới và mở được hộp; Dược sĩ – Bán hàng không có nút Thêm hàng mới, còn Báo cáo bán hàng + Đơn mới, Danh mục không còn 2 nút; không lỗi JS.

### 30/11/2026 – Xóa mã vay thử, phân nhóm 516 thuốc theo mã OH (nhánh `Duy`)

- **Neon (OCP2)** theo yêu cầu: đánh dấu xóa mã vay `VAY-20261130-001` (3 dòng, TK01 nhập thử) và đổi nhóm 113 thuốc theo tiền tố mã OH → 403 Thuốc · 39 TPCN · 48 Vật tư · 26 Khác (`drugs.category` + `version`, `drug_log` "nhóm: otc → … (theo tiền tố mã OH)", `sync_rows` products cùng nhóm / `drugVersion`). Sao lưu trước ở `data/sao-luu-truoc-xoa-vay-phan-nhom_2026-11-30.json` (ngoài git).
- Nhập Excel / form Thêm mặt hàng tự xếp nhóm theo mã OH cho thuốc mới (xem §4 "Danh mục hàng").
- Kiểm tra (dev.mjs + SQLite tạm, trình duyệt trong app): CSV hư cấu 8 cột của khoa → 5 thuốc mới đúng nhóm theo mã + 1 mã lạ theo ô chọn, máy chủ lưu đúng nhóm; nhập lại thuốc đã sửa nhóm tay giữ nhóm cũ, thuốc mới mã `AE.` → Vật tư, không hiện ô chọn; form: gõ `AC.` / `AE.` / `AD.` → TPCN / Vật tư / Khác, đã tự chọn nhóm thì không bị đổi; không lỗi JS.

### 30/11/2026 – Kịch bản tấn công + vá lỗ hổng, `npm run attack` (nhánh `Duy`)

- Người dùng yêu cầu: tìm các kịch bản tấn công có thật trong code, **không ảnh hưởng bên khác** (không đụng Vercel / Neon thật / nhà cung cấp AI), rồi sửa. Viết `tools/attack-test.mjs` (xem §2) chạy **trước khi sửa: 5/31 bước đạt, 26 lọt**; sau khi sửa: **31/31, 2 lần liền**.
- **Cao:** (A1) Dược sĩ gửi thẳng `api/sync` sửa giá / tên / GTIN thuốc của cả cơ sở (giá 1đ nằm lì vì máy khác bỏ qua khi `drugVersion` trùng) và xóa mặt hàng; (A2) xóa vĩnh viễn mã vay / đơn bán / hóa đơn trên mọi máy (`data='{}'`); (A3) hủy / sửa tổng tiền đơn của người khác, tạo đơn ghi tên người bán khác, ghi nhật ký giả tên Trưởng khoa; (A4) người ngoài khóa cả khoa bằng 5 lần sai / tài khoản + dò được tên đăng nhập. Sửa: §4 "Máy chủ kiểm tra từng bản ghi", "Ai được xóa"; §7 "Khóa theo (tài khoản, máy)".
- **Trung bình:** (B1) không có CSP → thêm CSP, bỏ 9 thuộc tính `onclick` nội tuyến (Danh mục, Lịch sử bán, Sổ hóa đơn, Sổ vay), mã vay có HTML bị từ chối; (B2) đẩy `seq` lên 999.999.999 / gửi rác làm đầy CSDL → giới hạn +1.000, hạn mức 300 MB / cơ sở; (B3) gọi AI vòng lặp đốt tiền khóa → 300 OCR / 600 giọng nói mỗi giờ mỗi tài khoản, `api/ocr` bắt JSON; (B4) đặt lại mật khẩu người khác không để lại dấu vết → ghi Nhật ký; (B5) tài khoản bị cắt quyền Sổ hóa đơn vẫn tải được mọi hóa đơn → lọc theo quyền đọc.
- **Thấp:** (C1) `dev.mjs` không kiểm `Host` (DNS rebinding) + so đường dẫn thiếu dấu phân cách; (C2) `api/health` lộ nhà cung cấp / mô hình cho người lạ. (C3) máy quầy dùng chung: chỉ ghi vào §7, không sửa code.
- **Deploy `app/` và `api/` cùng lúc:** máy chủ mới từ chối một số bản ghi mà app cũ vẫn gửi (VD đơn người khác) – app cũ tự lấy lại bản máy chủ nên không hỏng, nhưng `isHosted()` (thẻ meta) và CSP cần app mới. Không đổi schema CSDL.
- Kiểm tra: `npm run attack` 31/31 × 2; trình duyệt trong app trên `dev.mjs` + SQLite tạm, 2 "máy" (`127.0.0.1` Trưởng khoa / `localhost` Dược sĩ): đi qua 11 màn không có vi phạm CSP, font Google + ảnh VietQR vẫn hiện, `isHosted()` đúng; Trưởng khoa đưa 3 thuốc lên + sửa giá → Dược sĩ thấy giá mới; Dược sĩ sửa giá / tên trên máy → đồng bộ xong về lại giá thật; bán bằng bàn phím (F2 → Enter → F8 → QR → Hoàn tất) → đơn mang `DS01`, tồn máy chủ 1200 → 1190; tạo mã vay `VAY-20261130-001`; "Xóa dữ liệu mẫu" ở máy Trưởng khoa → máy Dược sĩ chỉ còn đơn + mã vay thật; Dược sĩ xóa mã vay thật trên máy → máy chủ trả lại; ô chọn ở Sổ vay / Lịch sử bán không mở dòng, bấm dòng vẫn mở chi tiết; không lỗi JS. **Chưa chạy trên Neon thật / Vercel** (CSP của `vercel.json` chỉ khác `dev.mjs` ở `connect-src` / `frame-ancestors` – nên mở thử bản deploy và xem Console trước khi báo khoa).

### 30/11/2026 – Khóa màn hình sau 15 phút không thao tác (nhánh `Duy`)

- Trước đây phiên sống cố định 12 giờ, bỏ máy ở quầy giữa chừng thì ai cũng dùng tiếp được. Người dùng chọn: **15 phút**, mở khóa **chỉ gõ mật khẩu** (giữ việc đang làm), **không khóa khi đang quét hóa đơn hàng loạt**. Máy chủ thêm hạn trượt 20 phút. Xem §7 "Khóa khi không thao tác".
- **Sửa lỗi nhiều tab** tìm thấy khi test: tab đang ở màn đăng nhập vẫn còn vòng đồng bộ chạy theo phiên chung → gặp 401 là xóa `vmhub.session` của tab khác → giờ chỉ tab đang trong ca phản ứng với 401.
- Kiểm tra: máy chủ 8/8 (`dev.mjs` + SQLite tạm: phiên mới hạn 20 phút, gọi API gia hạn, không ghi lại khi đổi < 1 phút, phiên cũ 12 giờ rút về 20 phút, không vượt 12 giờ kể từ đăng nhập, quá hạn → 401 + xóa phiên); trình duyệt trong app (đồng hồ giả `Date.now`): 14 phút chưa khóa, 16 phút khóa (cả qua bộ đếm lẫn thao tác đầu tiên sau khi "ngủ"), phiên máy chủ 401, nhật ký "Khóa màn hình", gõ bàn phím thật: sai mật khẩu báo lỗi, F2 / Esc / Tab không lọt ra màn phía sau, đúng mật khẩu → về Bán hàng còn chữ đang tìm + focus, hộp thoại đang gõ dở còn nguyên; giữ khi quét hàng loạt 30 phút không khóa; 2 tab: tab kia khóa theo, mở tab mới không đá tab đang khóa, đăng nhập ở tab mới mở khóa tab cũ, "Đổi người" đưa cả 2 tab về đăng nhập; 375px không tràn ngang; không lỗi JS. Chưa thử trên điện thoại thật / Neon thật.

### 28/11/2026 – Sổ vay: "Sửa thông số" nhập Hạn dùng dạng DDMMYY (nhánh `Duy`)

- Góp ý của khoa: ô Hạn dùng (= DATE của file điều chuyển) trong hộp Sửa thông số là ô chọn ngày của trình duyệt (mm/dd/yyyy) → đổi thành ô chữ gõ `DDMMYY` (hiện sẵn HSD cũ dạng `DDMMYY`, dòng gợi ý dd/mm/yyyy · DDMMYY, rời ô tự chuẩn về `DDMMYY`). Lưu vẫn là `yyyy-mm-dd`.
- Kiểm tra (dev.mjs + SQLite tạm, gõ bằng bàn phím trong trình duyệt): HSD cũ hiện `281028`; gõ `321326` + Enter → viền đỏ + báo, không lưu; gõ `051127` + Enter → lưu 2027-11-05, lịch sử "hạn dùng", trang chi tiết hiện `05/11/2027 051127`; mở lại hiện `051127`, lưu `05/11/2027` (cùng ngày) không ghi sửa; không lỗi JS.

### 28/11/2026 – Danh mục thuốc vay: tải 1 lần, máy khác không cần tải lại (nhánh `Duy`)

- Danh mục vay vốn đã đồng bộ qua máy chủ (CSDL thật đang có file 793 thuốc do Trưởng khoa tải 21:42). Sửa phần hiển thị để máy khác không tưởng phải tải lại – xem §4 "Danh mục thuốc vay".
- Kiểm tra (dev.mjs + SQLite tạm, 2 "máy" = `127.0.0.1` / `localhost` khác localStorage): Trưởng khoa tải ở máy A → Dược sĩ trên máy B trình duyệt sạch đăng nhập là có đủ thuốc (không tải file), hộp ghi "Đã lưu trên hệ thống"; trạng thái chưa tải xong hiện "Danh mục vay …" + "Đang tải…", không viền vàng, tự chuyển sang danh mục khi về; máy A thay file 4 thuốc → máy B đang mở hộp tự đổi sang file mới, phần cũ bị bỏ; không lỗi JS.

### 28/11/2026 – Danh mục còn đúng 516 thuốc của khoa, máy cũ không gửi lại hàng mẫu đã xóa (nhánh `Duy`)

- Sau lần dọn buổi sáng, 41 mặt hàng mẫu cũ (OTC001–013, TPCN01–09, VTYT01–08, KH001–011) quay lại danh mục OCP2 (557 thay vì 516): 1 máy của TK01 mở app trước khi bản sửa `demo: true` được deploy, mặt hàng mẫu trên máy đó không có cờ `demo` nên lần nối gửi lên lại. Không đơn bán / mã vay nào dùng chúng. Đã sao lưu (`data/sao-luu-mat-hang-thua_2026-11-28.json`, ngoài git) rồi đánh dấu xóa trên Neon → còn 516 mặt hàng = 516 thuốc trong `drugs`.
- **Chặn tái diễn:** `api/sync.js` không cho bản ghi `products` đã `deleted=1` sống lại khi bản gửi lên không có `drugId` (phản hồi trả bản đã xóa → máy đó bỏ theo); `migrate()` gắn `demo: true` cho mặt hàng chưa nối danh mục chung có đúng mã + tên của bộ dữ liệu mẫu (máy mở app từ trước).

### 28/11/2026 – Danh mục thuốc vay ở Sổ vay (nhánh `Duy`)

- Tải file danh mục đầy đủ thuốc của kho (Mã thuốc · Tên thuốc · Đơn vị tính; bỏ cột "Đã có mã QR"), dùng khi quét / tìm thuốc lúc tạo mã vay – xem §4 "Danh mục thuốc vay". Collection đồng bộ mới `loanCatalog` (quyền `loans`) trong `core/sync.js` + `api/sync.js`: **deploy app và `api/` cùng lúc** (máy chủ cũ trả 400 cho cả lô có `loanCatalog`). Ô quét đổi chữ thành "Quét mã QR hoặc nhập tên thuốc".
- Kiểm tra (dev.mjs + SQLite tạm, trình duyệt trong app): CSV 4 cột hư cấu → 5 thuốc, báo đúng dòng trùng mã / thiếu mã, 1 thiếu ĐVT, cột QR không lưu; lưu → lên máy chủ; tạo mã vay: gợi ý tag "Vay", quét mã → ĐVT theo danh mục vay, quét mã trùng mặt hàng bán lẻ → tên / ĐVT danh mục vay + nối `productId`, chuỗi QR chứa mã → nhận, thiếu ĐVT → hỏi ĐVT, quét lại cùng lô cộng dồn, hàng ngoài danh mục vẫn chạy; dòng vay có mã SAP = mã thuốc, file điều chuyển không dòng nào bị chặn; tài khoản Dược sĩ trên máy mới (xóa localStorage) tự nhận danh mục và tải được; .xlsx 4.000 dòng (tiêu đề ở dòng 3, 2 dòng trong 1 ô) đọc 0,5 giây, chia 2 phần, bản cũ bị xóa trên máy chủ, tìm < 100 ms; 375px không tràn ngang; không lỗi JS.

### 28/11/2026 – Dọn dữ liệu trước ngày dùng thật, dải 7 ngày khi xuất Excel theo tuần, máy mới không gửi hàng mẫu lên (nhánh `Duy`)

- **Dọn CSDL thật (Neon, OCP2)** theo yêu cầu: đánh dấu xóa (`deleted=1`, tăng `sync_head.rev`) 228 đơn bán, 222 dòng vay, 16 hóa đơn và 41 mặt hàng mẫu không thuộc danh mục chung → còn đúng 516 mặt hàng = 516 thuốc của khoa; các máy tự bỏ theo khi đồng bộ. Sao lưu trước khi xóa ở `data/sao-luu-truoc-xoa_2026-11-28.json`, `data/sao-luu-mat-hang-mau_2026-11-28.json` (ngoài git). Giữ nguyên danh mục, tài khoản, cài đặt, nhật ký.
- **Nguyên nhân 41 mặt hàng thừa:** máy mới mở app tự sinh danh mục mẫu; mã mẫu (OTC001…) không trùng mã của khoa nên lần đầu nối bị coi là mặt hàng mới và gửi lên. Giờ mặt hàng mẫu mang `demo: true` và bị bỏ khi nối nếu máy chủ đã có mặt hàng (xem §4 "Lần đầu nối").
- **Xuất Excel – Tuần:** thay dòng "Chọn một ngày bất kỳ trong tuần (thứ Hai → Chủ nhật)" bằng dải 7 ngày có số bản ghi từng ngày (xem §4 "Xuất Excel ở mọi màn").
- Kiểm tra: Chrome headless, dải tuần 15/15 (7 ô T2…CN bắt đầu thứ Hai, có hôm nay, số từng ngày khớp đếm tay, tổng = cộng các ngày, ‹ lùi 1 tuần, đổi ngày trong ô → đổi tuần, bấm 1 ô → chế độ Ngày, không tràn ngang, 390px vừa 7 ô); máy mới nối vào máy chủ giả có danh mục: gửi lên 0 mặt hàng, chỉ còn mặt hàng của máy chủ; máy chủ trống: vẫn gửi dữ liệu mẫu lên như cũ; không lỗi JS.

### 28/11/2026 – Ngừng đồng bộ khi không thao tác 10 phút (nhánh `Duy`)

- Lý do: mỗi máy để mở app gọi `api/sync` 15 giây / lần → Neon không bao giờ ngủ (gói Free 100 CU-giờ / tháng ≈ 400 giờ thức ở 0,25 CU; quầy để máy 24/7 sẽ hết giữa tháng) và tốn lượt gọi hàm Vercel. Xem §4 "Đồng bộ giữa các máy" → "Ngủ khi không thao tác".
- Kiểm tra (dev.mjs + SQLite tạm, Chrome headless qua DevTools Protocol, đồng hồ giả `Date.now` + 11 phút): 18/18 – thức thì hỏi mỗi 15 giây, sau 10 phút chip "Tạm nghỉ đồng bộ", 46 giây không lượt `api/sync` nào, lưu trên máy khi đang ngủ vẫn gửi lên và không đánh thức, rê chuột / gõ phím → dậy, đồng bộ trong 2 giây + tải lại danh mục chung, chu kỳ 15 giây chạy lại; không lỗi JS. Chưa đo thời gian Neon thật tỉnh dậy.

### 28/11/2026 – Tạm bỏ qua tồn / lô / HSD (nhánh `Duy`)

- **Góp ý của khoa:** nhập file danh mục (không có tồn) xong thì mọi thuốc báo hết hàng, không chọn được ở Bán hàng → tạm bỏ qua tồn, lô, HSD bằng công tắc `TRACK_STOCK = false` (xem §4).
- Kiểm tra (dev.mjs + SQLite tạm, 2 Chrome = Trưởng khoa + Dược sĩ, mọi thuốc tồn 0 / HSD trống): 26/26 – Danh mục không còn 3 cột / chữ Hết hàng / bộ lọc Cần chú ý / nút Điều chỉnh tồn, không cuộn ngang, `#/catalog/alert` về Đang bán, form không có ô tồn / HSD / lô, lưu + thêm mới không cần HSD, không làm hỏng lô / HSD cũ, nhập CSV chỉ Mã / Tên / ĐVT / Giá không lỗi, Bán hàng không dòng nào bị khóa, chọn thuốc tồn 0 × 5 không báo vượt tồn, thanh toán tiền mặt xong, Tổng quan không nhắc hết hàng, Dược sĩ chỉ có nút Đóng; không lỗi JS. Xóa mặt hàng chạy lại 37/37.

### 28/11/2026 – Xóa mặt hàng khỏi danh mục, bỏ cảnh báo "chỉ có trên máy này", 2 ô file quyết toán Ngoại trú / Nội trú (nhánh `Duy`)

- **Xóa mặt hàng** (chọn nhiều / chọn tất cả / từ form sửa, chỉ Trưởng khoa, hộp xác nhận + snapshot; ban đầu bắt gõ `XOA`, khoa yêu cầu bỏ ngay trong ngày) – xem §4 "Danh mục hàng". `api/drugs` thêm POST `{action:'delete', ids}` (≤ 1000, quyền `catalog_edit`) và GET trả thêm `deleted[]`; không đổi schema CSDL.
- Bỏ dòng cảnh báo "N mặt hàng chỉ có trên máy này"; "Đưa lên hệ thống" nằm trong thanh "Đã chọn N".
- **Sửa lỗi** (sau deploy): dòng đã chọn ở bảng Danh mục vỡ bố cục (mọi ô co lại) vì lớp `picked` trùng lớp `.picked` dùng chung (`display:flex`) → đổi thành `ct-on`. Đừng đặt tên lớp cho dòng bảng trùng lớp chung trong `app.css`.
- **File quyết toán: 2 ô riêng Ngoại trú / Nội trú**, nhập vào ô nào mang sổ đó – xem §4 "Sổ theo file quyết toán". **Sửa lỗi** trong lúc làm: xóa `value` của ô chọn file trước khi đọc làm rỗng luôn `FileList` (Chrome) → giờ chép `Array.from(files)` trước.
- Kiểm tra (dev.mjs + SQLite tạm, Chrome headless qua DevTools Protocol): xóa mặt hàng 36/36 × 2 lần (2 Chrome = Trưởng khoa + Dược sĩ: không còn cảnh báo, chọn tất cả → đưa 41 mặt hàng lên, dược sĩ không có ô chọn / nút xóa / API 403, gõ sai `XOA` không xóa, xóa 2 + xóa từ form → máy chủ còn 38 + `deleted` đủ, snapshot + nhật ký, máy dược sĩ tự bỏ 3 mặt hàng, nhiều vòng đồng bộ không mặt hàng nào quay lại, giỏ POS báo hàng không còn, xóa hàng chỉ trên máy, bảng không cuộn ngang); file quyết toán 31/31 (2 ô trống viền vàng, nhập vào ô Ngoại trú → sổ OPD, ô Nội trú vẫn trống + nút vẫn vàng, nhập nhầm ô → cảnh báo + bỏ được, file tên không rõ sổ vẫn theo ô, thay file cũ / giữ cả file cũ, `match` đúng sổ và không khớp file đã thay, bỏ file, hộp quét nhắc thiếu file Nội trú, 390px xếp dọc không tràn); không lỗi JS.

### 28/11/2026 – Nhập file danh mục + bảng giá thật của khoa, chặn file dữ liệu thật khỏi git / Vercel (nhánh `Duy`)

- Khoa gửi file danh mục thuốc + bảng giá (8 cột: Mã OH, Tên thuốc, ĐVT, UOM, Tỉ lệ VAT, Giá ngoại trú chưa VAT / gồm VAT, Ghi chú) và file quyết toán nội trú / ngoại trú thật. File thật để **ngoài repo**; không đưa cho AI (kể cả Claude) – cần mẫu cột thì dùng bản chỉ có tiêu đề + dòng bịa.
- Nhập Excel ở Danh mục nhận thẳng file của khoa, chỉ lấy 4 cột cần (xem §4 "Danh mục hàng"). `VM.xlsx.readTable` / `parseCSV` gắn `row.line` (số dòng thật) – trước đây dòng trống làm "Dòng N" trong báo lỗi bị lệch.
- `.gitignore` / `.vercelignore` chặn thêm `*.xls, *.xlsm, *.xlsb, *.csv, *.ods`, thư mục `du-lieu-that/` (trước chỉ chặn `*.xlsx`: file `.csv` đặt trong `app/` sẽ lên Vercel công khai). `.vercelignore` chặn `Voice/`.
- Kiểm tra (dev.mjs + SQLite tạm, 2 Chrome = Trưởng khoa máy A + Dược sĩ máy B, file hư cấu đúng 8 tiêu đề): 25/25 × 2 lần – 4 mới / 1 cập nhật / 2 lỗi (trùng mã, thiếu giá) đúng số dòng, liệt kê 4 cột bỏ qua, giá gồm VAT lên máy chủ, `1,350,000`, làm tròn, thuốc đã có giữ nhóm, ghi chú / UOM / giá chưa VAT **không** có trong localStorage, `drugs`, `drug_units`, `drug_log`, `sync_rows`; máy B tự nhận đủ thuốc + giá không cần nhập; Dược sĩ nhập mã mới bị chặn; file mẫu 10 cột cũ vẫn bắt HSD. 1.500 dòng: 3 lô, 1,5 giây. Không lỗi JS.

### 26/11/2026 – Sổ Ngoại trú / Nội trú theo file quyết toán (nhánh `Duy`)

- **Góp ý của khoa:** chọn sổ OPD / IPD dựa vào **file quyết toán** (mỗi sổ một file / một sheet), không bắt dược sĩ chọn trước khi quét nữa. Thêm `core/settle.js` + nút "File quyết toán" ở Sổ hóa đơn, collection đồng bộ mới `settlements` (quyền `invoices`), `VM.xlsx.readSheets`, trường hóa đơn `bookSrc` / `qtRef` (xem §4 "Sổ theo file quyết toán"). Bỏ bước 1 "Hóa đơn này của sổ nào?" ở hộp quét / form ghi tay (`bookPickHtml`, `.book-pick`, `.scan-opts.locked`).
- `npm run samples:invoices` sinh thêm 2 file quyết toán mẫu + cột "Sổ" trong `DAP-AN.md`.
- Kiểm tra: Node 42/42 (đọc 2 CSV, đoán sổ, 10 hóa đơn mẫu khớp đúng sổ theo số HĐ / số HĐ mất số 0 đầu / chỉ theo tên thuốc khi OCR đọc sai số HĐ, NCC khác hẳn không khớp, "Bình Minh" ≠ "Minh Tâm", nhập lại không nhân đôi, sheet 4.000 dòng chia 3 phần < 300 KB); trình duyệt 36/36 × 2 lần (Chrome headless qua DevTools Protocol trên `dev.mjs` + SQLite tạm: nút viền vàng khi chưa có file, nhập 2 file + đoán sổ, XML → Ngoại trú theo file + lưu `bookSrc` / lịch sử, ghi tay số HĐ Nội trú → tự chọn + tự điền NCC / PR, số HĐ lạ → hỏi sổ + chặn lưu, chọn tay ghi đè + cảnh báo, phím 2 ở hộp quét, quét hàng loạt 3 XML: pill sổ / "Chưa rõ sổ" không ghi thẳng được / chọn sổ cho cả lô / ghi thẳng, chi tiết hiện nguồn sổ, `settlements` lên máy chủ, bỏ + nhập lại file, 390px không tràn ngang); không lỗi JS. **Lưu ý:** máy chủ chạy bản `api/sync.js` cũ sẽ trả 400 "Bản ghi không hợp lệ" cho cả lô gửi lên có `settlements` → deploy app và `api/` cùng lúc.

### 25/11/2026 – Xuất Excel theo ngày / tuần / tháng / khoảng thời gian / tất cả (nhánh `Duy`)

- Trước đây nút Xuất Excel ở Bán hàng chỉ xuất đơn hôm nay, còn Lịch sử bán / Sổ vay / Sổ hóa đơn xuất đúng những gì đang lọc trên màn (Sổ vay mặc định tab "Chưa gạch" nên không xuất được cả tháng). Giờ cả 3 nghiệp vụ mở hộp chọn thời gian dùng chung `VM.ui.exportRange` (xem §4 "Xuất Excel ở mọi màn"). Nội dung các sheet không đổi.
- **Xuất được trên điện thoại:** bỏ `hide-m` ở nút Báo cáo bán hàng (POS), Xuất Excel (Sổ vay), Excel (Sổ hóa đơn) – trước đây 3 nút này bị ẩn ≤767px nên điện thoại không xuất được. Hộp chọn thời gian trên điện thoại: 5 chế độ xếp lưới 3 cột, ô ngày / tháng / Từ – Đến giãn hết bề rộng. File tải về bằng `VM.download` (thẻ `a download` + blob), chạy trên Chrome Android và Safari iOS ≥ 13.
- Kiểm tra: Chrome headless `file://` (phiên giả), 35/35 bước × 2 lần: 5 chế độ, ‹ › theo ngày / tuần / tháng, tuần thứ Hai → Chủ nhật, từ > đến tự đảo, 7 / 30 ngày qua, số đếm khớp đếm tay ở cả 3 nghiệp vụ, số dòng trong sheet khớp, tên file theo khoảng, ô "theo bộ lọc đang xem", nhớ lựa chọn, khoảng trống → nút khóa; không lỗi JS. Điện thoại (iframe 390px): 47/47 bước × 2 lần ở Bán hàng / Lịch sử bán / Sổ vay / Sổ hóa đơn – nút xuất thấy và bấm được, thanh tiêu đề + hộp không tràn ngang ở cả 5 chế độ, nút Xuất không bị khuất, tạo file .xlsx thật (zip hợp lệ), hộp đóng + báo "Đã xuất file Excel"; không lỗi JS.

### 25/11/2026 – Đồng bộ dữ liệu giữa các máy, chọn tất cả, lưu vết gạch sổ (nhánh `Duy`)

- **Vì sao 2 máy thấy khác nhau:** trước đây chỉ tài khoản và danh mục thuốc chung nằm trên máy chủ; đơn bán, sổ vay, hóa đơn, tồn kho, nhật ký nằm trong localStorage của **từng trình duyệt** (mỗi máy còn tự sinh dữ liệu mẫu riêng). Giờ đồng bộ giữa mọi máy cùng cơ sở: `api/sync.js` + bảng `sync_rows` / `sync_head` (CSDL schema 3, tự tạo), `core/sync.js` (xem §4 "Đồng bộ giữa các máy"). Mặt hàng tạo từ danh mục chung có id `pd_<mã thuốc>`; mã vay / mã đơn lấy số sau số lớn nhất đã có.
- **Ô "chọn tất cả"** ở Lịch sử bán và Sổ vay: hiện tick khi đã chọn hết, gạch ngang khi chọn một phần, bấm lại là bỏ chọn hết; không còn dòng nào chọn được (VD tab "Đã gạch") thì ô bị khóa + mờ. Trước đây ô đầu bảng ở Lịch sử bán không được đặt lại trạng thái sau khi vẽ lại, còn ở Sổ vay tab "Đã gạch" bấm vào không có gì để chọn nên tick tự mất.
- **Sổ vay – lưu vết gạch sổ:** "Đã gạch sổ" / "Đã hủy" ở danh sách và trang chi tiết kèm giờ + người gạch (lần gạch cuối) / người hủy; dòng "Hoàn tất – đã gạch sổ" trong lịch sử truy xuất ghi người + giờ; ô Tiến độ ghi "Hoàn tất <giờ> · <người>"; Excel sheet Mã vay thêm 2 cột. Trạng thái đã xong không còn trông như nút (mờ, viền đứt, không bấm được); ô chọn không bấm được mờ hẳn.
- **Sổ vay – lọc chiều vay có tác dụng thật** (ô "Cả 2 kho" cũ chọn kho nào cũng ra đủ mã vay) và dòng đã gạch / đã hủy mờ hẳn (xem §4). Kiểm tra: 11/11 bước (số trên nút khớp đếm tay, mỗi chiều chỉ còn mã vay đúng kho nhận, KPI theo chiều, nhớ lựa chọn, File điều chuyển SAP theo chiều, độ mờ dòng đã gạch, 390px không tràn ngang), không lỗi JS.
- Kiểm tra: máy chủ 23/23 (tồn kho cộng dồn 2 máy, gạch sổ 2 máy cùng lúc giữ cả 2 lần, Dược sĩ sửa TK ngân hàng bị từ chối, mã vay trùng máy khác được đổi số, `dupCounter`, bộ đếm lấy max, nhật ký không sửa được, xóa, phân trang 1.200+ bản ghi không trùng / thiếu, con trỏ vượt → `reset`, Origin lạ 403, > 400 bản ghi 413); trình duyệt 31/31 × 3 lần (2 Chrome = 2 máy: máy đầu đưa dữ liệu lên, máy sau nối vào không nhân đôi dữ liệu mẫu + nối đúng mặt hàng, 2 máy cùng bán 1 thuốc tồn trừ đủ, gạch sổ ở máy này máy kia thấy kèm người / giờ, chọn tất cả 2 màn, tự vẽ lại khi có đơn mới, mất mạng → "N thay đổi chờ" → có mạng tự gửi, xóa dữ liệu mẫu lan sang máy kia, đặt lại ứng dụng tải lại đúng dữ liệu chung, không mặt hàng trùng mã); không lỗi JS. **Chưa chạy trên Neon thật** (SQL viết chung cho Postgres / SQLite như các bảng khác).

### 23/11/2026 – Góp ý của khoa (trạng thái sổ vay cố định, MST, chọn sổ trước khi quét, LOT/DATE, 2 ngày, Quản trị + phân quyền, DDMMYY) + AI đọc hóa đơn trên máy (nhánh `Duy`)

- **Sổ vay:** trạng thái và nút ở ô cố định (`.st-slots` / `.act-slots`); cảnh báo "chưa gạch sổ sau 2 ngày" (`loanOverdueHours` 24 → 48, migrate một lần); nhập LOT / HSD cho từng thuốc khi tạo mã vay (`lotSrc`); file điều chuyển SAP điền LOT / DATE mặc định, DATE dạng `DDMMYY`, báo thuốc thiếu lô.
- **Sổ hóa đơn:** bước chọn sổ OPD / IPD trước khi quét / ghi tay (phím 1 / 2, không chọn sẵn); ô Mã số thuế NCC (tự điền 2 chiều, kiểm tra dạng, hiện ở danh sách / chi tiết / in / Excel / tìm kiếm); "Ngày hàng về" khi copy quyết toán dạng `DDMMYY`. **Sửa lỗi:** phím 1 / 2 ở hộp chọn sổ không ăn khi focus còn ở trang phía sau (giờ chỉ xử lý khi hộp là lớp trên cùng).
- **Quản trị + phân quyền** (xem §7): vai trò `admin`, 11 chức năng, bảng quyền theo cơ sở (`facilities.perms`, CSDL schema 2 tự nâng), màn Khác → Quản trị, `api/admin`, `npm run users -- add … --role admin` / `perms`.
- **AI trên máy** (`tools/ai-local.mjs`, `npm run ai`, `chay-ai.bat`): llama.cpp CPU + Qwen3-VL GGUF, nhà cung cấp `local` mặc định khi không có khóa; quét hàng loạt đọc lần lượt, chờ tới 640 giây / HĐ. Đo 4 mô hình trên 15 hóa đơn mẫu (bảng ở docs/AI-cuc-bo.md): Qwen3-VL 4B 89,1% số ô / 46,7% quyết toán đúng / ~3 phút; 2B 66,9% / 13,3%; Qwen3.5 2B 60,9%; Gemma 3 4B 32,3% (đã xóa 2 mô hình kém khỏi máy). Thêm `tidyOcr` (`api/_prompt.js`, giữ khớp `tidyTax` / `tidySymbol` trong `ai.js`) + 1 quy tắc prompt về ký hiệu / MST; `eval.mjs --rescore`.
- Kiểm tra: máy chủ 38/38 (SQLite tạm: phân quyền từng API, Quản trị / Trưởng khoa / Dược sĩ, không tự khóa / tự đổi vai trò, chỉ trong cơ sở mình, nâng CSDL schema 1 → 2 giữ tài khoản + khóa ngoại); trình duyệt 25/25 (Chrome headless qua DevTools Protocol trên `dev.mjs` + SQLite tạm + máy chủ llama giả: ẩn menu / chặn đường dẫn theo quyền, thêm tài khoản + bảng quyền, bước chọn sổ + OCR "local" + MST + DDMMYY, vị trí trạng thái sổ vay, "Quá 2 ngày", file điều chuyển LOT / DATE, 390px không tràn ngang); không lỗi JS. Chưa chạy `llama-server` thật trong app (lệnh chạy nền bị chặn) – mô hình thật mới chỉ chạy qua `eval --cli`.

### 22/11/2026 – Quét hóa đơn hàng loạt + bộ hóa đơn mẫu nhiều kiểu (nhánh `Duy`)

- **Quét hàng loạt** ở Sổ hóa đơn (xem §4): chọn nhiều ảnh / XML rồi chờ, kết quả xếp đúng thứ tự tên file, đối chiếu lần lượt hoặc ghi thẳng theo thứ tự.
- **`npm run samples:invoices`** (`tools/make-invoice-samples.mjs`): 10 ảnh hóa đơn hư cấu, mỗi ảnh một kiểu (mẫu TT78 chuẩn, lô / HSD trong tên hàng, chiết khấu + số kiểu `1,250,000`, khổ ngang 10–12 dòng + HSD `dd/mm/yy`, phiếu bán hàng hẹp không VAT, song ngữ có ô QR, bản scan có dấu đỏ + chữ viết tay, chụp nghiêng, mờ tối, dòng khuyến mại giá 0 + 3 mức thuế) + 2 XML (1 mới, 1 trùng file 01) → `eval/samples/hoa-don-thu/` + `DAP-AN.md` (từ 26/11/2026 có cột "Sổ" + 2 file quyết toán mẫu `quyet-toan/QT-Ngoai-tru-11-2026.csv`, `QT-Noi-tru-11-2026.csv`: file lẻ → Ngoại trú, file chẵn → Nội trú, kèm 3 dòng hàng chưa về); ảnh + đáp án cũng chép vào `eval/samples/ocr/k*.png/.json` để `npm run eval` chấm theo kiểu. 2 chữ số cuối số HĐ = số thứ tự file.
- Kiểm tra: Chrome headless qua DevTools Protocol trên `dev.mjs` + SQLite tạm + máy chủ OCR giả (trả đáp án theo kích thước ảnh, trễ ngẫu nhiên 0,3–2,8 giây, file 09 lỗi lần đầu): 21/21 bước (chọn 13 file xáo trộn → xếp 01→12 + bỏ `DAP-AN.md`, ≤ 2 file chạy cùng lúc, số HĐ từng dòng khớp số thứ tự, #12 báo trùng #1 và không tick, tự thử lại #09, đối chiếu 1 → 2 → bỏ qua 3 → về danh sách, #12 đổi sang "trùng HĐ trong sổ", ghi thẳng 8 đơn đúng thứ tự `createdAt`, tổng tiền + SL tổng đúng, 390px không tràn ngang); không lỗi JS.
- **AI thật trên 10 ảnh mẫu mới** (`gpt-4.1-mini`): lần đầu 97,3% số ô, quyết toán đúng 10/10, ~4,3 s/HĐ. Sai chủ yếu ở mẫu khổ ngang: lấy cột "Cộng" (đã gồm thuế) làm thành tiền, đảo ngày / tháng ở HSD `dd/mm/yy`. Thêm 2 quy tắc vào prompt OCR (`api/_prompt.js` + `PROMPT` trong `ai.js`): `amount` là thành tiền **chưa thuế**, ngày viết ngày trước tháng → 99,6% (2 lần chạy); còn sai ký hiệu HĐ của mẫu 02 và 1 HSD của mẫu 04. Bộ 30 ảnh cũ không đổi (98,0%).
- **Sự cố + chốt chặn:** lúc test đã `reset` nhầm mật khẩu thật OCP2/TK01 trên Neon (mật khẩu Trưởng khoa đổi ngày 21/11 bị thay bằng mật khẩu tạm). Mật khẩu người dùng tự đổi trong app vẫn lưu vĩnh viễn (`pass_hash` + `pass_changed_at`), chỉ `reset` thay được. `users.mjs` thêm chốt chặn (xem §2).

### 21/11/2026 – Logo + tên mới "V-Pharma Hub" (nhánh `Duy`)

- **Logo:** biểu tượng viên thuốc chữ V (cắt từ logo khoa gửi, nền teal) thay icon chữ thập ở rail, màn đăng nhập, màn chọn nghiệp vụ. Thêm favicon và icon "Thêm vào màn hình chính" (`app/assets/img/`: `logo-mark.png` 256px cho giao diện, `favicon-32/64.png`, `icon-192.png`, `apple-touch-icon.png` 180px). Ảnh là file riêng, không nhúng base64.
- **Tên:** "Vinmec Pharmacy Hub" / "Pharmacy Hub" / "Vinmec Pharmacy" → **V-Pharma Hub** ở tiêu đề tab, cạnh logo, tiêu đề màn Bán hàng, thông báo máy chủ, `serve.py`, `chay.bat`, `npm run users`. Dòng phụ "VINMEC · KHOA DƯỢC" giữ nguyên. **Không** đổi tên khóa localStorage `vmhub.*`, tên file sao lưu `vinmec-pharmacy-backup_*.json`, project Vercel `vinmec-pharmacy` (đổi sẽ mất dữ liệu cũ / link cũ).
- Kiểm tra: Chrome headless qua DevTools Protocol trên `dev.mjs` + SQLite tạm: logo hiện ở 3 màn, 4 thẻ icon trong `<head>`, không lỗi JS.

### 20/11/2026 – Đăng nhập theo cơ sở + tài khoản dược sĩ, danh mục thuốc chung (nhánh `Duy`)

- **Mở rộng nhiều bệnh viện:** màn đầu là **mã cơ sở** (không phân biệt hoa thường / dấu cách / gạch: `ocp-2`, `Times City` đều được). OCP2 dùng được; `TIMESCITY`, `CENTRALPARK` báo "chưa được đưa vào sử dụng" cho tới khi bật (`npm run users -- facility --code TIMESCITY --enable`).
- **Đăng nhập từng dược sĩ** bằng mật khẩu, kiểm tra trên máy chủ (§7). Bỏ danh sách chọn tên và ô "nhập tên tự do". Lần đầu bắt đổi mật khẩu tạm. Hộp kết thúc ca có nút **Đổi mật khẩu**. Phiên hết hạn / bị thu hồi → về màn đăng nhập, dữ liệu trên máy giữ nguyên.
- **Cơ sở dữ liệu có cấu trúc** (`api/_db.js`): `facilities`, `users`, `sessions`, `drugs` (mã, tên, hàm lượng, hoạt chất, nhóm, kho, mã SAP, GTIN, ĐVT mặc định, đang bán, `version`), `drug_units` (ĐVT / hệ số / giá), `drug_log` (ai thêm / sửa thuốc nào, từ cơ sở nào), `throttle`. Neon Postgres trên Vercel, SQLite trên máy.
- **Danh mục thuốc chung:** chỉ Trưởng khoa thêm / sửa (form, nhập Excel theo lô ≤ 500 dòng / lần, nút "Đưa lên hệ thống" cho mặt hàng chỉ có trên máy); mọi máy tự nhận bản mới. Sửa đồng thời: máy chủ so `version`, bản cũ bị từ chối (409) và tải bản mới. Dược sĩ: nút Thêm mặt hàng khóa, form sửa chỉ mở HSD / số lô / tồn tối thiểu + Điều chỉnh tồn; nhập Excel chỉ cập nhật tồn / lô / HSD, dòng mã mới bị chặn.
- `chay.bat`, `serve.py` chạy máy chủ Node ở cổng 8090. `api/ocr`, `api/stt` đòi đăng nhập (khóa AI tính tiền theo lần gọi). Cài đặt không còn đổi quyền của người đang đăng nhập.
- Kiểm tra: máy chủ 49/49 (mã cơ sở, cookie, khóa tài khoản 423, chặn IP 429, Origin 403, Content-Type 415, đổi mật khẩu bắt buộc, thu hồi phiên, kiểm tra thuốc / GTIN / ĐVT, trùng mã 409, xung đột `version`, bulk tất cả hoặc không, nhật ký, hash trong DB); trình duyệt 49/49 + 10/10 (Chrome headless qua DevTools Protocol trên `dev.mjs` với SQLite tạm: 3 mã cơ sở, sai mật khẩu, đổi mật khẩu tạm, F5 trong ca, kết thúc ca, Trưởng khoa đưa 41 mặt hàng mẫu lên + thêm / sửa giá, dược sĩ máy khác nhận qua đồng bộ, form khóa, gọi thẳng API / sửa localStorage → 403, đặt lại mật khẩu → bị đẩy ra, nhập Excel 2 vai trò, `file://` → màn cần máy chủ); không lỗi JS.

### 19/11/2026 – Góp ý của khoa: ĐVT mặc định Viên, khóa giá trong giỏ, sửa lệch / cắt chữ, kiểm tra trên điện thoại (nhánh `Duy`)

- **Bán hàng:** Thêm hàng mới có ô ĐVT dạng sổ xuống, mặc định **Viên**, chọn "Khác…" để tự gõ (trước là ô gõ có gợi ý, dễ tưởng là sổ xuống). **Bỏ sửa đơn giá trong giỏ** (giá theo Danh mục). Nút **?** cạnh micro mở hộp "Mẹo tìm thuốc bằng giọng nói" (nói tên + số lượng + ĐVT, nhiều thuốc một lần, chọn gợi ý, nghe sai thì Esc).
- **Sổ vay:** số bước **1 / 2** khi tạo mã vay là nút bấm để chuyển qua lại (sang 2 cần ≥ 1 thuốc, quay về 1 vẫn giữ người vay đã gõ). Hàng ngoài danh mục chọn ĐVT bằng ô sổ xuống, mặc định Viên. **Bỏ hẳn rèm** của Sổ vay (kể cả Thống kê vay) và Sổ hóa đơn: bấm biểu tượng trên rail là vào thẳng màn (xem §3 Điều hướng).
- **Danh mục:** form thêm / sửa xếp lại 4 hàng thẳng cột (Tên · Mã / Nhóm · Kho · Hàm lượng / ĐVT · Giá · Tồn / HSD · Lô), bỏ ô trống thừa và luật CSS làm lệch trên điện thoại; ô mã hàng cùng cỡ chữ với ô khác. Bảng trên điện thoại: tên hàng xuống 2 dòng.
- **Sổ hóa đơn:** chọn nhiều hóa đơn không còn đẩy bảng tràn ngang và che cột thao tác (xem §4). Điện thoại: tab trạng thái xuống dòng, ngày / sổ / tổng tiền / trạng thái gom dưới tên NCC.
- **Thống kê vay:** tên thuốc ở thẻ "Vay nhiều nhất" xuống 2 dòng thay vì bị cắt; biểu đồ vẽ theo bề rộng thật (chữ trục không còn tí hon trên điện thoại, vẽ lại khi đổi bề rộng); chú thích không gãy chữ; ô tìm / sắp xếp không bị cắt. Bảng trên điện thoại bỏ cột # và mã hàng, không cuộn ngang.
- **Thanh tiêu đề:** tiêu đề không còn bị cắt ("Vinmec Phar…", "Danh mục…") nhờ `fitTop` (xem §4).
- Kiểm tra: 77 bước × 6 bề rộng (1440, 1280, 1024, 800, 500px và 390px nhúng iframe): mọi màn không tràn ngang, tiêu đề đủ chữ, nút trong khung, ĐVT mặc định Viên / chọn Hộp / tự gõ, giỏ không còn nút sửa giá, hộp mẹo giọng nói, chuyển bước 1 ↔ 2, form Danh mục thẳng hàng, bảng hóa đơn không cuộn ngang khi chọn 3 dòng, thống kê ngày / tuần / tháng không cắt chữ, Sổ vay / Hóa đơn không có rèm (25–27 bước riêng: rèm ẩn, không nút ☰, thanh tiêu đề sát rail, bấm rail về trang chính, Bán lẻ / Khác vẫn có rèm, điện thoại không mở ngăn kéo); không lỗi JS.

### 19/11/2026 – Bỏ hạn "quá 2 ngày" của hóa đơn, kết thúc ca không tự tải file sao lưu (nhánh `Duy`)

- **Sổ hóa đơn:** bỏ tab "Quá 2 ngày", pill "Quá hạn" trên dòng, dòng "Quá hạn xử lý" trong chi tiết, mục "hóa đơn tồn quá N ngày" ở Tổng quan, ô "Hóa đơn tồn đọng sau (ngày)" ở Cài đặt (kể cả Excel Cài đặt) và hàm `VM.store.invoiceOverdue`. Badge Hóa đơn chỉ đỏ khi có hàng về chưa có HĐ. Lý do: hóa đơn có thể nhập sau nhiều ngày mà không sao.
- **Kết thúc ca:** ô "Tải bản sao lưu trước khi kết thúc ca" mặc định **không** tick (trước đây tự tick khi `backup.status()` khác `ok`, nên mỗi lần kết thúc ca lại tải một file `.json`). Snapshot IndexedDB khi kết thúc ca vẫn chạy như cũ.
- Thêm tài khoản nhận CK mặc định của khoa (xem §4).
- Kiểm tra: 7/7 bước (tab hóa đơn, không còn chữ Quá hạn, liên kết cũ, Tổng quan, Cài đặt, ô sao lưu không tick), không lỗi JS.

### 19/11/2026 – Số tiền thanh toán không còn tràn, thử AI với khóa OpenAI thật (nhánh `Duy`)

- **Điện thoại (≤767px):** thành tiền từng dòng trong giỏ rơi vào cột 28px của nút × nên bị cắt → xếp lại `"nm nm x" / "st tt tt"`. Cột giỏ dùng `minmax(0,1fr)` thay `1fr`, đầu giỏ cho xuống dòng (pill "Chưa có TK QR" + "tồn thấp" từng kéo rộng cả trang). Tổng tiền, số tiền trong hộp thanh toán, tiền thối co theo bề rộng (`clamp`).
- **Máy tính:** cột thành tiền 88px cắt số ≥ 10 chữ số → `minmax(88px, max-content)`.
- **768–1024px:** nút trên thanh tiêu đề không co nên đẩy "Hiển thị tất cả" và "?" ra ngoài, phải kéo ngang ở Bán hàng / Danh mục / Sổ vay / Sổ hóa đơn → các nút chỉ còn icon ở khoảng này.
- Kiểm tra: đo `scrollWidth` của trang ở 10 màn (kể cả hộp thanh toán QR / tiền mặt) × 7 bề rộng (500–1440px), giỏ 4 mặt hàng × 999 (tổng 126.173.700 đ): không màn nào tràn (code cũ: 6 màn tràn ở 800px). QR 33/33 bước.
- **AI thật (chỉ có `OPENAI_API_KEY`):** `npm run eval -- --provider openai` trên 30 ảnh hóa đơn mô phỏng + 16 câu giọng máy: OCR `gpt-4.1-mini` đúng 98,0% số ô, quyết toán đúng cả 4 trường 90%, 0 lỗi gọi, ~6 s/HĐ, ≈ $1,8 / 1.000 HĐ; giọng nói `gpt-4o-mini-transcribe` đúng tên thuốc 94,4% (hay sai "Omeprazole"), 0,5 s, ≈ $0,16 / 1.000 lần. Gemini / Qwen chưa có khóa nên chưa so được.

### 19/11/2026 – Gộp phần thanh toán QR từ prototype POS nhánh `main` (nhánh `Duy`)

- Lấy từ `legacy/vinmec_ocp2_v1.html` (bản POS của nhánh `main`): sửa tài khoản nhận tiền ngay ở màn Bán hàng, hiện đủ ngân hàng / số TK / chủ TK, nút chép nội dung CK, nội dung CK không có dấu `-`, báo mất mạng khi tạo QR, tên chủ TK tự in hoa. Viết lại theo kiến trúc app (modal, `VM.store.log`, chỉ Quản lý được đổi tài khoản), không chép nguyên khối HTML.
- Danh sách ngân hàng chuyển từ `settings.js` sang `VM.store.BANKS`, thêm 12 ngân hàng (OCB, MSB, SeABank, LPBank, Eximbank…). Cài đặt cũng chuẩn hóa tên chủ TK khi lưu.
- Không lấy: nút "mô phỏng mất mạng", bước "Kiểm tra đơn" riêng trước khi thanh toán. Tài khoản mặc định VietinBank 108876543210 ban đầu chưa lấy, khoa xác nhận là tài khoản của khoa nên đã thêm sau (xem §4).
- Kiểm tra: 33/33 bước (chưa có TK → pill + nút khóa, nhập TK báo lỗi / lưu bằng Enter / ghi nhật ký, URL VietQR đúng, chép, mất mạng → có mạng lại, hoàn tất đơn QR, gỡ listener, nhân viên thường chỉ đọc, Cài đặt dùng chung danh sách), không lỗi JS; chụp 1440×900 thấy mã VietQR thật tải về đúng số tiền và nội dung.

### 19/11/2026 – Nhiều nhà cung cấp AI (OpenAI / Gemini / Qwen) + công cụ đánh giá (nhánh `Duy`)

- **Máy chủ AI** (`api/_providers.js`, `_prompt.js`): OpenAI, Google Gemini (Interactions API), Qwen trên Alibaba Cloud (DashScope: `qwen3-vl-plus` / `qwen-vl-ocr`, `qwen3-asr-flash`) và Qwen tự cài (Ollama / vLLM, như thiết kế ban đầu). Chọn theo request → `AI_*_PROVIDER` → cái đầu tiên có khóa. `api/health` trả trạng thái từng nhà cung cấp.
- **Khóa trong `.env`** (mẫu `.env.example`): `npm run dev` chạy app + AI trên máy (cổng 8095), `npm run env:push` đẩy biến lên Vercel, `npm run deploy`.
- **App:** Cài đặt có 2 ô chọn nhà cung cấp OCR / giọng nói và bảng độ chính xác theo nhà cung cấp (`aiStats.by`); màn quét hóa đơn ghi rõ ảnh gửi tới nhà cung cấp nào.
- **Đánh giá:** `npm run eval:samples` sinh 30 ảnh hóa đơn hư cấu (5 kiểu: rõ, chụp nghiêng, xoay, mờ, tối) + 16 câu nói mẫu (`--tts` tạo giọng máy); `npm run eval` chấm OCR / giọng nói cho mọi nhà cung cấp × mô hình, ghi `eval/results/*.md`.
- **Sửa lỗi:** `track()` ghi nhầm `s.byProvider` thay vì `s.by`.
- Kiểm tra (fetch giả cho cả 3 nhà cung cấp): trình duyệt 35/35 bước, 4 lần liền, không lỗi JS; máy chủ 10/10 (Origin lạ 403, quá cỡ 413, thiếu khóa 503, chọn nhà cung cấp, lỗi 401 → tiếng Việt…); migrate 2/2; `eval.mjs` chấm đúng (số HĐ mất số 0 đầu bị tính sai, 429 thử lại, liệt kê lỗi). **Chưa chạy với khóa thật**: dạng request của Gemini Interactions / Qwen ASR, tên mô hình Qwen và giá Gemini / Qwen cần xác nhận ở lần `npm run eval` đầu tiên.

### 18/11/2026 – Sửa lệnh chạy local, AI giọng nói + OCR qua OpenAI, deploy Vercel (nhánh `Duy`)

- **Lệnh chạy:** lệnh cũ hỏng vì đường dẫn tương đối (`-d app` → 404 khi đứng sai thư mục), đường dẫn có dấu cách không bọc ngoặc kép, và dấu backtick dính khi copy từ bảng (PowerShell hiện `>>`). Thêm `serve.py` (tự tìm `app/`, tự chọn cổng trống, tự mở trình duyệt, tắt cache, giữ cổng độc quyền trên Windows) và `chay.bat` (nhấp đúp). Viết lại phần lệnh đầu file: mỗi lệnh một khối code.
- **AI của app:** thêm `api/ocr.js`, `api/stt.js`, `api/health.js` (Vercel Functions gọi OpenAI), chế độ `app` cho giọng nói và OCR trong `core/ai.js`, ô chọn OCR + trạng thái máy chủ trong Cài đặt. Bản Vercel mặc định dùng AI của app; chạy local vẫn mặc định không gửi gì ra ngoài.
- **Quyết định của người dùng (18/11/2026):** dùng OpenAI cho cả 2; chấp nhận gửi âm thanh / ảnh hóa đơn ra ngoài trên bản Vercel (khác khuyến nghị trong docs/AI-cuc-bo.md, đã ghi rõ ở đó); không đặt mã truy cập vì sau này mỗi tài khoản sẽ có đăng nhập.
- **Sửa lỗi:** hóa đơn nhập từ XML có `invoiceSymbol` nhưng form ghi hóa đơn không giữ lại.
- Kiểm tra: xem mục "Test AI của app" ở §2.

### 18/11/2026 – Hợp nhất nhánh `main` vào `Duy`

- `main` có 2 commit của một thành viên khác: prototype POS 1 file `vinmec_ocp2_v1.html` (bán hàng, thống kê trên màn bán, danh mục dạng thẻ có ảnh, sửa nhanh giá), sửa lớn `vinmec_retail_pharmacy.html`, đổi tên PRD thành "Vinmec Pharma (Retail POS)" (sau merge đã đổi lại thành **Vinmec Pharmacy** theo quyết định của khoa, khớp tiêu đề app), ~85 ảnh sản phẩm và 4 file Word khảo sát lấy từ website Nhà thuốc Long Châu.
- Merge commit `d8d85d2`: conflict duy nhất là `.gitignore` (gộp 2 bản). Thay đổi PRD / prototype cũ tự đi theo vào `docs/`, `legacy/`. `vinmec_ocp2_v1.html` chuyển vào `legacy/`. Ảnh + file Word **bỏ khỏi cây thư mục** (ảnh/giá của nhà thuốc khác, có bản trùng, ~31 MB); vẫn lấy lại được từ commit `5db369b`. Prototype trong `legacy/` vì thế sẽ thiếu ảnh cục bộ (nó tự lấy ảnh dự phòng từ CDN bên ngoài).
- Theo quyết định của khoa: **không** đưa ảnh sản phẩm vào `app/` (giữ tối giản, tránh vượt dung lượng localStorage); **giữ 4 nhóm hàng**; chỉ gộp 2 thứ: 26 mặt hàng mẫu và cảnh báo tồn thấp ở màn Bán hàng. Thống kê trên màn bán, dạng thẻ / ảnh, "đặt hàng bổ sung" (chỉ là toast giả), chế độ ngoại tuyến giả lập không đưa vào.
- Kiểm tra: 28 bước (41 mặt hàng, mã / GTIN không trùng, quy đổi tồn, 4 nhóm, pill + hộp tồn thấp, `#/catalog/alert`, mở mọi màn) + 4 bước migrate dữ liệu mẫu cũ, đều OK, không lỗi JS; chụp 1440×900 thấy đủ 6 mặt hàng trong giỏ + nút thanh toán.

### 18/11/2026 – Giao diện tối giản, Bán hàng chia đôi màn (nhánh `Duy`)

- **Bán hàng chia đôi:** trái là tab nhóm + ô "Tìm kiếm" + danh sách hàng (chọn bằng chuột hoặc ↑ ↓ Enter, máy quét vẫn thêm thẳng), phải là giỏ hàng + tổng + nút thanh toán, thấy 6–7 mặt hàng đã chọn không cần cuộn. Tiêu đề "Vinmec Pharmacy". Nút đổi tên: "Hàng ngoài DM" → **Thêm hàng mới**, "Excel hôm nay" → **Báo cáo trong ngày**.
- **Bỏ "Hay bán"** ở Bán hàng và Danh mục (cả CSS `.hot-btn/.hot-dd/.hot-i`). 5 tab nhóm hàng nằm trên 1 hàng, không bị che khi mở rèm.
- **Tối giản toàn app:** bỏ dòng chữ nhỏ dưới tiêu đề mọi màn; thông tin chi tiết (`.xd`) chỉ hiện khi bấm **Hiển thị tất cả** (lưu `vmhub.detail`). Áp dụng cho Bán hàng, Lịch sử bán, Danh mục, Sổ vay, Sổ hóa đơn. Ô tìm kiếm chỉ ghi "Tìm kiếm".
- **Lịch sử bán:** chữ nhỏ hơn, mỗi ô 1 dòng, đơn nhiều mặt hàng thì mỗi mặt hàng xuống 1 dòng; không còn ngày lặp hai lần trên một dòng (hôm nay chỉ hiện giờ).
- **Sổ hóa đơn:** mỗi dòng chỉ còn ngày về, NCC + số HĐ, sổ, tổng tiền, trạng thái, nút thao tác.
- **Sửa hiển thị:** hộp phím tắt dưới rèm bị tràn; biểu đồ Thống kê vay bị chèn nhãn (nhãn ngày đè "Dự báo", "TB" đè cột, tooltip ra ngoài khung); bảng Lịch sử bán trên mobile lệch tiêu đề cột; thanh nút trên cùng mobile xếp dọc.
- **Sửa lỗi:** màn vào ca gọi `focus()` lên phần tử đã bị gỡ nếu chuyển màn trong 30 ms (`app.js`).
- Kiểm tra: 61/61 bước OK, 2 lần liền, không lỗi JS; chụp màn 1440×900 và 390px.

### 18/11/2026 – Danh mục theo file mẫu, thanh phân loại + Hay bán, màu theo nghiệp vụ (nhánh `Duy`)

- **Thanh phân loại** dùng chung (`VM.ui.catBar`) ở Bán hàng và Danh mục: tab Thuốc / TPCN / Vật tư / Khác bên trái, nút **Hay bán** bên phải thả xuống danh sách xếp hạng. Bỏ dải chip "Hay bán" cũ ở POS (`#hotStrip`).
- **Nhóm hàng mới `other` (Khác)** và trường **`strength` (Hàm lượng)** cho mặt hàng.
- **Danh mục:** file mẫu Excel đúng 10 cột theo mẫu của khoa; form thêm mặt hàng chỉ 10 trường đó (phần còn lại gập trong "Thông tin thêm"); nhập Excel quy đổi tồn theo ĐVT của dòng; bảng hiện đủ thông tin trên một dòng, không cuộn ngang (container query ẩn bớt cột khi bảng hẹp); nút Điều chỉnh tồn trong form sửa.
- **Giao diện** (tham khảo các mẫu dashboard y tế, POS, bảng dữ liệu hiện đại): mỗi nghiệp vụ một màu nhấn; KPI nổi màu, số to hơn và tự co khi dài; chữ bảng 13,5px; pill có viền; nút chính dạng gradient; icon trang cạnh tiêu đề (ẩn ≤1380px); thanh nút trên cùng không xuống dòng ở 1280px.
- **Sửa lỗi:** đổi màn khi danh sách Hay bán đang mở thì listener Esc trên `document` còn lại và nuốt lần bấm Esc kế tiếp (VD không đóng được modal) → listener tự gỡ khi thanh đã bị gỡ khỏi trang.
- Kiểm tra: 57/57 bước OK, không lỗi JS; chụp màn 1440×900, 1280×800 và 390–420px.

### 18/11/2026 – Thống kê vay thuốc + Copy quyết toán trong ngày (nhánh `Duy`)

- **Thống kê vay thuốc** (màn mới `loanstats`): thuốc vay thường xuyên theo ngày / tuần / tháng, lọc chiều vay, biểu đồ theo kỳ (tổng hoặc từng thuốc), dự báo kỳ tới so với tồn nhà thuốc, xuất Excel. Nút "Thống kê" ở Sổ vay, mục con trên rèm.
- **Copy quyết toán trong ngày** ở Sổ hóa đơn (phím `Q`): copy Ngày hàng về / SL tổng / Số HĐ của mọi hóa đơn trong ngày, dán theo dòng hoặc theo cột, có xem trước. Nút In sổ / Xuất Excel ở thanh trên chuyển sang dạng chỉ icon cho vừa một hàng.
- Dữ liệu mẫu: thêm lịch sử vay ~10 tháng và 4 hóa đơn hàng về hôm nay; migrate bổ sung một lần cho dữ liệu mẫu cũ.
- **Sao lưu:** IndexedDB lên v2 với chỉ mục `at`; dọn snapshot cũ và đọc bản mới nhất không còn nạp cả 30 bản (trước đây mỗi lần snapshot đọc lại toàn bộ). Thêm `onversionchange` / `onblocked`.
- Kiểm tra: 47/47 bước OK, 2 lần liền, không lỗi JS; thử nâng cấp IndexedDB v1 có 32 bản → v2; chụp màn 1440×900 và 390px.

### 18/11/2026 – Sổ vay theo mã vay (nhiều thuốc một lần) + thông báo hoàn thành (nhánh `Duy`)

- **Sổ vay** làm lại thành 3 màn: màn đầu "Tạo mã vay mới" + danh sách theo mã vay; màn tạo mã vay (quét → số lượng → … → Hoàn thành vay thuốc → người vay / cho vay); trang chi tiết mã vay (thông số + lịch sử truy xuất từng thuốc, gạch sổ từng thuốc hoặc cả mã vay, sửa thông số, hủy).
- Dữ liệu: thêm `group`, `line`, `edits` cho dòng vay; store thêm `loanGroup`, `loanVouchers`, `voucherStatus`, `voucherOpen`, `loanCode(peek)`. Dữ liệu mẫu có mã vay 2–3 thuốc. Dữ liệu cũ vẫn đọc được (mỗi phiếu cũ = 1 mã vay).
- Mã vay đang tạo được giữ nháp (`vmhub.loanDraft.<userId>`), rời màn rồi quay lại vẫn còn.
- **Thông báo hoàn thành** `VM.ui.done` cho mọi thao tác xong: gạch sổ, tạo mã vay, xác nhận, hủy, sửa thông số, xuất file điều chuyển / Excel, thanh toán POS, ghi / bàn giao / nhập hóa đơn, lưu danh mục / tồn kho / cài đặt, đối soát, hủy đơn, sao lưu / khôi phục.
- Tour: thêm `tourKey` để mỗi màn con có hướng dẫn riêng.
- Kiểm tra: 35 bước chạy thử đều OK, không có lỗi JS; chụp màn 1440×900 và 390px.

### 18/11/2026 – Sổ vay 2 kho, quét mã trước khi nhập, chọn nghiệp vụ khi vào ca, hướng dẫn ban đầu (nhánh `Duy`)

- **Sổ vay:**
  - bỏ kho HO2 (kho chung toàn viện), chỉ còn Y001 ↔ Y003; chiều kho là 2 ô bấm để đảo;
  - bỏ ô chọn ĐVT: ĐVT lấy theo thuốc (ĐVT nhỏ nhất + hệ số quy đổi);
  - form khóa cho tới khi quét / chọn được thuốc.
- **Sổ hóa đơn:** ghi tay bắt đầu bằng bước quét mã hóa đơn (QR HĐĐT / chuỗi tra cứu / số HĐ), file XML, hoặc "chưa có HĐ". Thêm `VM.ai.parseInvoiceCode`, trường `sellerTax`, `invoiceSymbol`.
- **Vào ca:** sau khi chọn tên, hiện màn chọn 1 trong 3 nghiệp vụ (kèm số việc đang chờ, đánh dấu "Lần trước", phím 1/2/3, link Tổng quan, nút Đổi người).
- **Hướng dẫn ban đầu:** `core/tour.js` + thuộc tính `tour` trên POS, Sổ vay, Sổ hóa đơn. Có Bỏ qua, "Không hiện lại lần sau", nút ? để xem lại.
- **Kiểm tra:** 24 bước chạy thử, 2 lần liền đều OK, không có lỗi JS; chụp màn 1440×900 và 390px.

### 17/11/2026 – Xuất Excel mọi màn, file điều chuyển SAP dùng được ngay, copy nhanh 3 trường quyết toán (nhánh `Duy`)

- **Sổ vay:** viết lại file điều chuyển SAP:
  - đúng 9 cột của tool;
  - quy đổi số lượng về ĐVT nhỏ nhất;
  - LOT/DATE để trống; plans/Funds center cố định;
  - chặn phiếu thiếu mã SAP;
  - đánh dấu phiếu đã xuất;
  - thêm nút copy để dán thẳng vào tool.
- **Sổ hóa đơn:**
  - thêm khối "Nhập nhanh file quyết toán" (3 ô bấm để copy);
  - thêm trường `totalQty`;
  - nút copy trên từng dòng và copy hàng loạt;
  - sheet `Quyết toán` trong file Excel.
- **Xuất Excel bổ sung** cho các màn Bán hàng (đơn hôm nay), Tổng quan và Cài đặt.
- **util:** thêm `copyText`, `copyCells`, `tsv`.
- **Kiểm tra:** thêm 22 bước chạy thử. Hàm tải file được chặn lại để đọc ngược file .xlsx vừa tạo, kiểm tra tiêu đề và giá trị từng ô. Tất cả đều OK, không có lỗi JS.

### 17/11/2026 – Làm lại giao diện cho nhanh và chính xác, thêm quét mã / giọng nói / OCR (nhánh `Duy`)

- **Điều hướng:** bỏ sidebar 248px. Thay bằng rail 3 biểu tượng (Bán lẻ, Sổ vay, Hóa đơn) + "Khác", và rèm chức năng con thu gọn được. Router nhận `#/<id>/<arg>` để mở thẳng mục con, VD `#/loans/new`, `#/invoices/scan`.
- **Bán lẻ:**
  - ô tìm có danh sách gợi ý thả nổi ngay từ 1–2 ký tự, hàng hay bán đứng trước (★);
  - gõ được kèm số lượng: "2 para" hoặc "para x3";
  - máy quét mã vạch / DataMatrix thêm thẳng vào giỏ;
  - giỏ hàng mỗi mặt hàng một dòng, thấy đủ 6 dòng;
  - nhập bằng giọng nói (F3); nói nhiều mặt hàng thì mở hộp xác nhận từng dòng.
- **Sổ vay:** form 4 bước: quét mã → số lượng → người vay → người cho vay. Gợi ý tên người quen (danh sách thả nổi + chip). Thêm tab "Chờ xác nhận".
- **Sổ hóa đơn:**
  - nút "Quét hóa đơn": đọc file XML hóa đơn điện tử (chính xác 100%) hoặc ảnh qua OCR chạy trong mạng nội bộ;
  - ô do máy đọc tô vàng, hết vàng khi sửa;
  - so tổng tính được với tổng in trên hóa đơn.
- **Cài đặt:** thẻ "AI cục bộ" để chọn chế độ giọng nói, máy chủ OCR/STT, kiểm tra kết nối, xem độ chính xác đo tại khoa.
- **Danh mục:** thêm trường Mã vạch (GTIN), có kiểm tra số cuối và trùng mã. Nhập/xuất Excel có cột GTIN.
- **Quyền riêng tư:** chế độ giọng nói mặc định chuyển từ Web Speech thường (gửi âm thanh lên máy chủ Google) sang nhận dạng ngay trên máy.
- **Sửa lỗi khi chạy thử:**
  - thiếu `$$` trong `ui.js` làm rail không gắn được sự kiện;
  - Sổ vay tràn ngang trên mobile vì cột `1fr` không co được dưới bề rộng `<select>`, đổi sang `minmax(0,1fr)`.

### 17/11/2026 – Dựng Phase 1 (nhánh `Duy`)

- Sắp lại repo: dùng `git mv` chuyển `PRD_Vinmec_Retail_Pharmacy.md` vào `docs/` và `vinmec_retail_pharmacy.html` vào `legacy/` (prototype cũ, chỉ để tham chiếu).
- Thêm tài liệu:
  - `docs/Khaosat.md`: tổng hợp Google Doc khảo sát (TL;DR, AS-IS, điểm nghẽn, trường dữ liệu, ý tưởng, câu hỏi mở);
  - `docs/PLAN.md`: mục tiêu, vai trò, kiến trúc thông tin, design system, đặc tả module, lộ trình, tiêu chí nghiệm thu, rủi ro;
  - `README.md` và `.gitignore`.
- Viết toàn bộ thư mục `app/`: core (util, store, xlsx, backup, ui), 8 module (dashboard, pos, history, catalog, loans, invoices, backup-view, settings) và `app.js` (màn vào ca, kết thúc ca có tổng kết doanh thu ca và gợi ý tải bản sao lưu).
- Thiết kế lại giao diện so với `legacy/`:
  - menu chuyển sang sidebar bên trái;
  - nút to, rõ, có icon kèm chữ;
  - tông màu y tế teal;
  - KPI bấm được; trang "Cần chú ý" gom việc tồn đọng.
- Sửa lỗi phát hiện khi chạy thử:
  - `datalist` nằm trong `tbody` làm hỏng `tr:last-child` ở bảng nhân viên (Cài đặt);
  - `history.replaceState` lỗi khi trang có `<base>`, nên đã bọc `try` và chỉ chạy một lần;
  - thêm `VM.ui.teardown()` để gỡ phím tắt của màn hiện tại khi đăng xuất;
  - bảng sổ vay bị tràn: gộp cột, thao tác đặt dưới cột trạng thái;
  - số tiền và pill không xuống dòng; nút `.seg` không gãy dòng;
  - dữ liệu mẫu có thêm đơn hôm nay để biểu đồ không trống.

## 9. Việc còn mở

**Cần bệnh viện xác nhận** (xem thêm Khaosat §6 và PLAN §10):

1. Giá trị **plans / Funds center** của Y001, Y003. Hiện đang để trống trong Cài đặt. (HO2 đã bỏ khỏi sổ vay theo yêu cầu khoa ngày 18/11/2026.)
2. ~~Thứ tự cột của tool điều chuyển SAP~~: đã xác nhận ngày 17/11/2026. Còn cần kiểm tra:
   - tool nhận số lượng theo **ĐVT nhỏ nhất** hay theo ĐVT khác (app đang mặc định quy đổi về ĐVT nhỏ nhất);
   - giá trị plans / Funds center cố định thật là gì (đang để `1000`).
3. Sổ vay là "lấy tạm" hay "khoản nợ thuốc"? Hiện app hỗ trợ cả hai nhờ gạch sổ từng phần.
4. ~~Tài khoản ngân hàng nhận tiền qua QR~~: VietinBank 108876543210 (xác nhận 19/11/2026; còn cần xác nhận tên chủ TK chính xác, đang để `BV DKTQ VINMEC`). Ai được quyền sửa giá bán lẻ.
5. Mỗi thuốc có một hay nhiều mã SAP? SAP/OH có API hoặc cơ chế import/export không?

**Phase 2 – thử nghiệm tại khoa:**

- ~~quản lý tài khoản ngay trong app~~ (xong 23/11/2026: Khác → Quản trị); phân quyền theo từng người (hiện theo vai trò); đăng nhập khi mất mạng;
- dùng giá hợp đồng để cảnh báo lệch giá;
- in mã QR cho kệ hoặc lô hàng;
- kiểm kê.

**Phase 3:**

- ~~backend dùng chung cho nhiều máy~~ (25/11/2026: đồng bộ qua `api/sync`, localStorage vẫn là bản làm việc trên từng máy); còn lại: ~~kiểm tra hủy đơn / sửa giá trên máy chủ~~ (30/11/2026), ~~kiểm tra nội dung sổ vay / hóa đơn theo từng thao tác~~ (09/12/2026), mã hóa dữ liệu trên máy, sao lưu Neon định kỳ ra ngoài Neon, xác thực 2 lớp cho tài khoản Quản trị / Trưởng khoa;
- tích hợp OH/SAP;
- đối soát QR tự động.

## 10. Lưu ý về Git

- Nhánh làm việc: `Duy`. Nhánh chính: `main`.
- **Chỉ commit hoặc push khi người dùng yêu cầu.**
- Khi viết file này, hầu hết thay đổi đã được stage, riêng file PRD và file HTML cũ ở thư mục gốc đang hiện là ` D`. Lý do: bản mới đã được stage trong `docs/` và `legacy/`, còn thao tác xóa bản cũ thì chưa. Trước khi commit, chạy `git add -A` để Git ghi nhận đây là thao tác đổi tên/di chuyển file.
