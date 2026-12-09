// Phân quyền theo chức năng (góp ý của khoa 23/11/2026: "Nên có role Admin để quản lý chính các chức năng riêng biệt").
//  - 3 vai trò: admin (Quản trị), head (Trưởng khoa), pharmacist (Dược sĩ).
//  - Quản trị luôn có mọi quyền và là người duy nhất sửa được bảng phân quyền + tài khoản Quản trị.
//  - Trưởng khoa / Dược sĩ: quyền theo bảng của TỪNG cơ sở (facilities.perms, JSON {head:[…], pharmacist:[…]}), trống = mặc định dưới đây.
// File này dùng chung cho máy chủ (api/) và được chép sang trình duyệt qua api/auth (danh sách quyền của người đăng nhập).

export const ROLES = {
  admin: { label: 'Quản trị', title: 'Quản trị hệ thống' },
  head: { label: 'Trưởng khoa', title: 'Trưởng khoa Dược' },
  pharmacist: { label: 'Dược sĩ', title: 'Dược sĩ' },
};
export const ROLE_IDS = Object.keys(ROLES);

// key, nhãn, nhóm, mô tả. Thứ tự = thứ tự trên bảng phân quyền.
export const FEATURES = [
  ['pos', 'Bán hàng + Lịch sử bán', 'Nghiệp vụ', 'Bán lẻ, thanh toán QR / tiền mặt, xem lịch sử bán, nói tên thuốc (AI giọng nói)'],
  ['loans', 'Sổ vay thuốc', 'Nghiệp vụ', 'Tạo mã vay, gạch sổ, file điều chuyển SAP, thống kê vay'],
  ['invoices', 'Sổ hóa đơn', 'Nghiệp vụ', 'Ghi / quét hóa đơn (AI đọc hóa đơn), bàn giao NVD, copy quyết toán'],
  ['catalog', 'Xem Danh mục hàng', 'Danh mục', 'Xem danh mục, sửa HSD / số lô / tồn tối thiểu, điều chỉnh tồn trên máy'],
  ['catalog_add', 'Thêm thuốc mới vào danh mục chung', 'Danh mục', 'Thêm 1 thuốc chưa có (Khác → Danh mục chung); không sửa / xóa thuốc đã có'],
  ['catalog_edit', 'Thêm / sửa thuốc trong danh mục chung', 'Danh mục', 'Thêm thuốc, sửa tên / giá / ĐVT, nhập Excel lên hệ thống (áp dụng mọi cơ sở)'],
  ['dashboard', 'Tổng quan', 'Quản lý', 'Chỉ số, doanh thu, việc cần chú ý'],
  ['cancel_any', 'Hủy đơn của người khác / ngày cũ', 'Quản lý', 'Không có quyền này thì chỉ hủy được đơn của chính mình trong ngày'],
  ['bank', 'Đổi tài khoản nhận chuyển khoản (QR)', 'Quản lý', 'Ngân hàng, số tài khoản, chủ tài khoản'],
  ['settings', 'Cài đặt', 'Quản lý', 'Thông tin nhà thuốc, kho, NCC, ngưỡng cảnh báo, AI'],
  ['backup', 'Sao lưu & khôi phục', 'Quản lý', 'Tải / khôi phục file sao lưu, xóa dữ liệu mẫu, đặt lại ứng dụng'],
  ['users', 'Quản lý tài khoản', 'Quản trị', 'Tạo tài khoản, đặt lại mật khẩu, khóa / mở, đổi vai trò (không đụng tới tài khoản Quản trị)'],
];
export const FEATURE_IDS = FEATURES.map(f => f[0]);

export const DEFAULT_PERMS = {
  head: ['pos', 'loans', 'invoices', 'catalog', 'catalog_add', 'catalog_edit', 'dashboard', 'cancel_any', 'bank', 'settings', 'backup', 'users'],
  pharmacist: ['pos', 'loans', 'invoices', 'catalog', 'catalog_add', 'dashboard', 'backup'],
};
// Quyền thêm sau khi cơ sở đã lưu bảng phân quyền riêng: bảng lưu trước đó (không có v ≥ PERMS_V) tự nhận theo mặc định.
// 09/12/2026: catalog_add (Dược sĩ thêm thuốc ở Danh mục chung).
export const PERMS_V = 2;
const ADDED = { 2: ['catalog_add'] };

/** Bảng quyền của cơ sở (chuỗi JSON trong facilities.perms) → { head:[…], pharmacist:[…] } đã lọc khóa lạ */
export function permTable(raw) {
  let t = null;
  try { t = raw ? JSON.parse(raw) : null; } catch { t = null; }
  const out = {};
  for (const r of ['head', 'pharmacist']) {
    let list = t && Array.isArray(t[r]) ? t[r] : DEFAULT_PERMS[r];
    if (t && Array.isArray(t[r])) for (let v = (+t.v || 1) + 1; v <= PERMS_V; v++) list = list.concat((ADDED[v] || []).filter(f => DEFAULT_PERMS[r].includes(f)));
    out[r] = FEATURE_IDS.filter(f => list.includes(f));
  }
  return out;
}
/** Danh sách quyền của một vai trò ở một cơ sở */
export const permsOf = (role, raw) => role === 'admin' ? [...FEATURE_IDS] : (permTable(raw)[role] || []);
