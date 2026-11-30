<?php
// API Sport Cloud. Gọi dạng: api.php?action=<tên>
// Khách hàng: courts, availability, book, my_bookings, cancel
// Lễ tân:     day, book (counter=true), checkin, cancel
// Quản lý:    stats, court_save, court_delete (cộng thêm quyền của lễ tân)
require __DIR__ . '/config.php';
date_default_timezone_set('Asia/Ho_Chi_Minh');
session_start();
header('Content-Type: application/json; charset=utf-8');

function out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function body(): array {
    return json_decode(file_get_contents('php://input'), true) ?? [];
}
function is_staff(): bool {
    return in_array($_SESSION['role'] ?? '', ['LeTan', 'QuanLy'], true);
}
function need(array $roles): void {
    $r = $_SESSION['role'] ?? null;
    if (!$r) out(['error' => 'Cần đăng nhập.'], 401);
    if (!in_array($r, $roles, true)) out(['error' => 'Bạn không đủ quyền.'], 403);
}
function gia(array $san, int $gio): int {
    return ($gio >= 17 && $gio < 21) ? (int)$san['gia_cao_diem'] : (int)$san['gia_thuong'];
}
function da_qua(string $ngay, int $gio): bool {
    $hom_nay = date('Y-m-d');
    return $ngay < $hom_nay || ($ngay === $hom_nay && $gio <= (int)date('G'));
}
function ngay_hop_le(string $d): bool {
    $x = DateTime::createFromFormat('Y-m-d', $d);
    return $x && $x->format('Y-m-d') === $d;
}

$action = $_GET['action'] ?? '';
$pdo = db();

try {
    switch ($action) {

        // ---------- Đăng nhập (lễ tân, quản lý) ----------
        case 'login':
            $b = body();
            $st = $pdo->prepare(
                "SELECT n.id, n.ho_ten, n.vai_tro, t.mat_khau_hash
                 FROM tai_khoan t JOIN nguoi_dung n ON n.id = t.id_nguoi_dung
                 WHERE t.ten_dang_nhap = ?"
            );
            $st->execute([trim($b['username'] ?? '')]);
            $u = $st->fetch();
            if (!$u || !password_verify($b['password'] ?? '', $u['mat_khau_hash'])) {
                out(['error' => 'Sai tên đăng nhập hoặc mật khẩu.'], 401);
            }
            session_regenerate_id(true);
            $_SESSION['uid']  = (int)$u['id'];
            $_SESSION['role'] = $u['vai_tro'];
            out(['ho_ten' => $u['ho_ten'], 'vai_tro' => $u['vai_tro']]);

        case 'logout':
            $_SESSION = [];
            session_destroy();
            out(['ok' => true]);

        case 'me':
            out(['vai_tro' => $_SESSION['role'] ?? null]);

        // ---------- Khách hàng ----------
        case 'courts':
            out($pdo->query(
                "SELECT s.id, s.ten, l.id AS id_loai_san, l.ten AS mon,
                        s.gia_thuong, s.gia_cao_diem, s.trang_thai
                 FROM san_bai s JOIN loai_san l ON l.id = s.id_loai_san ORDER BY s.id"
            )->fetchAll());

        case 'availability': // các giờ đã bị đặt của 1 sân trong 1 ngày
            $st = $pdo->prepare("SELECT gio FROM chi_tiet_dat WHERE id_san = ? AND ngay = ? AND hieu_luc = 1");
            $st->execute([(int)($_GET['cid'] ?? 0), $_GET['date'] ?? '']);
            out(array_map('intval', array_column($st->fetchAll(), 'gio')));

        case 'book': // khách đặt online, hoặc lễ tân đặt tại quầy (counter = true)
            $b = body();
            $counter = !empty($b['counter']);
            if ($counter) need(['LeTan', 'QuanLy']);

            $cid   = (int)($b['cid'] ?? 0);
            $ngay  = (string)($b['date'] ?? '');
            $gios  = array_values(array_unique(array_map('intval', $b['hours'] ?? [])));
            $ten   = trim($b['name'] ?? '');
            $sdt   = trim($b['phone'] ?? '');
            $pt    = $counter ? 'Tiền mặt' : (string)($b['method'] ?? '');

            if ($ten === '') out(['error' => 'Vui lòng nhập họ tên.'], 422);
            if ($sdt !== '' || !$counter) {
                if (!preg_match('/^\d{9,11}$/', $sdt)) out(['error' => 'Số điện thoại gồm 9 đến 11 chữ số.'], 422);
            }
            if (!$counter && !in_array($pt, ['VNPAY', 'MoMo', 'QR Banking'], true)) {
                out(['error' => 'Phương thức thanh toán không hợp lệ.'], 422);
            }
            if (!ngay_hop_le($ngay)) out(['error' => 'Ngày không hợp lệ.'], 422);
            if (!$gios) out(['error' => 'Chưa chọn khung giờ.'], 422);
            foreach ($gios as $g) {
                if ($g < 6 || $g > 21) out(['error' => 'Khung giờ không hợp lệ.'], 422);
                if (da_qua($ngay, $g)) out(['error' => 'Có khung giờ đã qua.'], 422);
            }

            $st = $pdo->prepare("SELECT * FROM san_bai WHERE id = ? AND trang_thai = 'Hoạt động'");
            $st->execute([$cid]);
            $san = $st->fetch();
            if (!$san) out(['error' => 'Sân không tồn tại hoặc đang bảo trì.'], 404);

            $pdo->beginTransaction();
            try {
                $pdo->prepare("INSERT INTO don_dat (ten_khach, sdt_khach, phuong_thuc, id_nhan_vien) VALUES (?,?,?,?)")
                    ->execute([$ten, $sdt !== '' ? $sdt : null, $pt, $counter ? $_SESSION['uid'] : null]);
                $id_don = (int)$pdo->lastInsertId();
                $ma = 'SC' . str_pad((string)$id_don, 4, '0', STR_PAD_LEFT);
                $pdo->prepare("UPDATE don_dat SET ma_don = ? WHERE id = ?")->execute([$ma, $id_don]);

                $ins = $pdo->prepare("INSERT INTO chi_tiet_dat (id_don, id_san, ngay, gio, don_gia) VALUES (?,?,?,?,?)");
                $tong = 0;
                foreach ($gios as $g) {
                    $dg = gia($san, $g);
                    $ins->execute([$id_don, $cid, $ngay, $g, $dg]); // trùng giờ sẽ ném lỗi 23000
                    $tong += $dg;
                }
                $pdo->commit();
                out(['ma_don' => $ma, 'tong_tien' => $tong], 201);
            } catch (PDOException $e) {
                $pdo->rollBack();
                if ($e->getCode() === '23000') {
                    out(['error' => 'Có khung giờ vừa được người khác đặt. Hãy chọn lại.'], 409);
                }
                throw $e;
            }

        case 'my_bookings':
            $sdt = trim($_GET['phone'] ?? '');
            if (!preg_match('/^\d{9,11}$/', $sdt)) out([]);
            $st = $pdo->prepare(
                "SELECT c.id, d.ma_don, s.ten AS san, c.ngay, c.gio, c.don_gia, c.trang_thai, d.phuong_thuc
                 FROM chi_tiet_dat c
                 JOIN don_dat d ON d.id = c.id_don
                 JOIN san_bai s ON s.id = c.id_san
                 WHERE d.sdt_khach = ? ORDER BY c.ngay, c.gio"
            );
            $st->execute([$sdt]);
            out($st->fetchAll());

        case 'cancel': // body: {id, phone?}. Khách phải gửi đúng số điện thoại của đơn.
            $b = body();
            $st = $pdo->prepare(
                "SELECT c.id, c.ngay, c.gio, c.trang_thai, d.sdt_khach
                 FROM chi_tiet_dat c JOIN don_dat d ON d.id = c.id_don WHERE c.id = ?"
            );
            $st->execute([(int)($b['id'] ?? 0)]);
            $r = $st->fetch();
            if (!$r) out(['error' => 'Không tìm thấy lịch.'], 404);
            if (!is_staff() && ($r['sdt_khach'] === null || $r['sdt_khach'] !== trim($b['phone'] ?? ''))) {
                out(['error' => 'Bạn không có quyền hủy lịch này.'], 403);
            }
            if ($r['trang_thai'] !== 'Đã xác nhận') out(['error' => 'Chỉ hủy được lịch đang ở trạng thái Đã xác nhận.'], 409);
            if (!is_staff() && da_qua($r['ngay'], (int)$r['gio'])) out(['error' => 'Không thể hủy lịch đã qua.'], 409);
            $pdo->prepare("UPDATE chi_tiet_dat SET trang_thai = 'Đã hủy', hieu_luc = NULL WHERE id = ?")->execute([$r['id']]);
            out(['ok' => true]);

        // ---------- Lễ tân ----------
        case 'day': // ma trận lịch đặt của 1 ngày
            need(['LeTan', 'QuanLy']);
            $ngay = $_GET['date'] ?? '';
            if (!ngay_hop_le($ngay)) out(['error' => 'Ngày không hợp lệ.'], 422);
            $st = $pdo->prepare(
                "SELECT c.id, c.id_san, c.gio, c.don_gia, c.trang_thai,
                        d.ma_don, d.ten_khach, d.sdt_khach, d.phuong_thuc
                 FROM chi_tiet_dat c JOIN don_dat d ON d.id = c.id_don
                 WHERE c.ngay = ? AND c.hieu_luc = 1"
            );
            $st->execute([$ngay]);
            out($st->fetchAll());

        case 'checkin': // body: {id}
            need(['LeTan', 'QuanLy']);
            $b = body();
            $st = $pdo->prepare(
                "UPDATE chi_tiet_dat SET trang_thai = 'Đã check-in'
                 WHERE id = ? AND trang_thai = 'Đã xác nhận' AND ngay = CURDATE()"
            );
            $st->execute([(int)($b['id'] ?? 0)]);
            if ($st->rowCount() === 0) out(['error' => 'Chỉ check-in được lịch Đã xác nhận trong ngày hôm nay.'], 409);
            out(['ok' => true]);

        // ---------- Quản lý ----------
        case 'stats':
            need(['QuanLy']);
            $t = $pdo->query("SELECT COALESCE(SUM(don_gia),0) AS doanh_thu, COUNT(*) AS luot_dat
                              FROM chi_tiet_dat WHERE trang_thai <> 'Đã hủy'")->fetch();
            $hom_nay = (int)$pdo->query("SELECT COUNT(*) FROM chi_tiet_dat WHERE ngay = CURDATE() AND hieu_luc = 1")->fetchColumn();
            $so_san  = (int)$pdo->query("SELECT COUNT(*) FROM san_bai WHERE trang_thai = 'Hoạt động'")->fetchColumn();
            $theo_san = $pdo->query(
                "SELECT s.id, s.ten, COALESCE(SUM(c.don_gia),0) AS doanh_thu
                 FROM san_bai s LEFT JOIN chi_tiet_dat c ON c.id_san = s.id AND c.trang_thai <> 'Đã hủy'
                 GROUP BY s.id, s.ten ORDER BY s.id"
            )->fetchAll();
            out([
                'doanh_thu'  => (int)$t['doanh_thu'],
                'luot_dat'   => (int)$t['luot_dat'],
                'lap_day_hom_nay' => $so_san ? (int)round($hom_nay / ($so_san * 16) * 100) : 0,
                'theo_san'   => $theo_san,
            ]);

        case 'court_save': // thêm (không có id) hoặc sửa (có id)
            need(['QuanLy']);
            $b = body();
            $ten = trim($b['ten'] ?? '');
            $loai = (int)($b['id_loai_san'] ?? 0);
            $g1 = (int)($b['gia_thuong'] ?? 0);
            $g2 = (int)($b['gia_cao_diem'] ?? 0);
            $tt = ($b['trang_thai'] ?? 'Hoạt động') === 'Bảo trì' ? 'Bảo trì' : 'Hoạt động';
            if ($ten === '' || $loai <= 0) out(['error' => 'Thiếu tên sân hoặc loại sân.'], 422);
            if ($g1 <= 0 || $g2 <= 0) out(['error' => 'Giá phải lớn hơn 0.'], 422);
            if (!empty($b['id'])) {
                $pdo->prepare("UPDATE san_bai SET ten=?, id_loai_san=?, gia_thuong=?, gia_cao_diem=?, trang_thai=? WHERE id=?")
                    ->execute([$ten, $loai, $g1, $g2, $tt, (int)$b['id']]);
                out(['ok' => true]);
            }
            $pdo->prepare("INSERT INTO san_bai (ten, id_loai_san, gia_thuong, gia_cao_diem, trang_thai) VALUES (?,?,?,?,?)")
                ->execute([$ten, $loai, $g1, $g2, $tt]);
            out(['id' => (int)$pdo->lastInsertId()], 201);

        case 'court_delete': // body: {id}
            need(['QuanLy']);
            $id = (int)(body()['id'] ?? 0);
            $st = $pdo->prepare("SELECT COUNT(*) FROM chi_tiet_dat WHERE id_san = ?");
            $st->execute([$id]);
            if ((int)$st->fetchColumn() > 0) {
                out(['error' => 'Sân đã có lịch đặt nên không xóa được. Hãy chuyển sang Bảo trì.'], 409);
            }
            $pdo->prepare("DELETE FROM san_bai WHERE id = ?")->execute([$id]);
            out(['ok' => true]);

        default:
            out(['error' => 'Hành động không hợp lệ.'], 404);
    }
} catch (Throwable $e) {
    error_log($e->getMessage());
    out(['error' => 'Lỗi máy chủ.'], 500);
}
