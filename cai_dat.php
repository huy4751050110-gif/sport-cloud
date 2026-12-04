<?php
// Mở trên trình duyệt: http://localhost/sport-cloud/cai_dat.php
//   - Kiểm tra kết nối MySQL và các bảng.
//   - Tạo tài khoản mẫu letan1 và quanly1 nếu chưa có.
//   - Thêm ?reset=1 vào địa chỉ để đặt lại mật khẩu 2 tài khoản này về mặc định.
// XÓA FILE NÀY sau khi dùng xong.
if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
    http_response_code(403);
    exit('Chỉ chạy được trên máy cục bộ.');
}
header('Content-Type: text/plain; charset=utf-8');
require __DIR__ . '/config.php';

try {
    $pdo = db();
    echo "1. Kết nối MySQL: OK\n";
} catch (Throwable $e) {
    exit("1. Kết nối MySQL: LỖI - " . $e->getMessage() . "\nHãy bật MySQL trong XAMPP và kiểm tra lại config.php.\n");
}

$thieu = false;
foreach (['loai_san', 'san_bai', 'nguoi_dung', 'tai_khoan', 'don_dat', 'chi_tiet_dat'] as $bang) {
    try {
        $n = $pdo->query("SELECT COUNT(*) FROM `$bang`")->fetchColumn();
        echo "2. Bảng $bang: OK ($n dòng)\n";
    } catch (Throwable $e) {
        $thieu = true;
        echo "2. Bảng $bang: THIẾU hoặc lỗi\n";
    }
}
if ($thieu) {
    exit("\nHãy chạy lại toàn bộ file schema.sql trong phpMyAdmin rồi mở lại trang này.\n");
}

$users = [
    ['Lễ tân mẫu',  'LeTan',  'letan1',  'letan123'],
    ['Quản lý mẫu', 'QuanLy', 'quanly1', 'quanly123'],
];
$reset = isset($_GET['reset']);

foreach ($users as [$ten, $vaiTro, $tk, $mk]) {
    $st = $pdo->prepare('SELECT t.id, t.id_nguoi_dung FROM tai_khoan t WHERE t.ten_dang_nhap = ?');
    $st->execute([$tk]);
    $row = $st->fetch();
    if (!$row) {
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO nguoi_dung (ho_ten, vai_tro) VALUES (?, ?)')->execute([$ten, $vaiTro]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO tai_khoan (id_nguoi_dung, ten_dang_nhap, mat_khau_hash) VALUES (?, ?, ?)')
            ->execute([$id, $tk, password_hash($mk, PASSWORD_DEFAULT)]);
        $pdo->commit();
        echo "3. Đã tạo tài khoản $tk ($vaiTro)\n";
    } elseif ($reset) {
        $pdo->prepare('UPDATE tai_khoan SET mat_khau_hash = ? WHERE id = ?')
            ->execute([password_hash($mk, PASSWORD_DEFAULT), $row['id']]);
        $pdo->prepare('UPDATE nguoi_dung SET vai_tro = ? WHERE id = ?')->execute([$vaiTro, $row['id_nguoi_dung']]);
        echo "3. Đã đặt lại mật khẩu và vai trò của $tk\n";
    } else {
        echo "3. Tài khoản $tk đã tồn tại (thêm ?reset=1 vào địa chỉ để đặt lại mật khẩu)\n";
    }
}

echo "\n4. Thử đăng nhập:\n";
foreach ($users as [$ten, $vaiTro, $tk, $mk]) {
    $st = $pdo->prepare(
        'SELECT n.vai_tro, t.mat_khau_hash FROM tai_khoan t JOIN nguoi_dung n ON n.id = t.id_nguoi_dung WHERE t.ten_dang_nhap = ?'
    );
    $st->execute([$tk]);
    $r = $st->fetch();
    $ok = $r && password_verify($mk, $r['mat_khau_hash']) && $r['vai_tro'] === $vaiTro;
    echo "   $tk / $mk: " . ($ok ? 'OK' : 'KHÔNG ĐÚNG (thêm ?reset=1 vào địa chỉ để sửa)') . "\n";
}
echo "\nXong. Hãy XÓA file cai_dat.php khỏi thư mục dự án.\n";
