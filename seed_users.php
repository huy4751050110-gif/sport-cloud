<?php
// Chạy MỘT LẦN từ dòng lệnh:  php seed_users.php
// Tạo 2 tài khoản mẫu. Hãy đổi mật khẩu trước khi đưa hệ thống vào dùng thật.
if (PHP_SAPI !== 'cli') {
    exit('Chỉ chạy bằng dòng lệnh.');
}
require __DIR__ . '/config.php';
$pdo = db();

$users = [
    // [họ tên, vai trò, tên đăng nhập, mật khẩu]
    ['Lễ tân mẫu',  'LeTan',  'letan1',  'letan123'],
    ['Quản lý mẫu', 'QuanLy', 'quanly1', 'quanly123'],
];

foreach ($users as [$ten, $vaiTro, $tk, $mk]) {
    $st = $pdo->prepare('SELECT COUNT(*) FROM tai_khoan WHERE ten_dang_nhap = ?');
    $st->execute([$tk]);
    if ((int)$st->fetchColumn() > 0) {
        echo "Bỏ qua $tk (đã tồn tại)\n";
        continue;
    }
    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO nguoi_dung (ho_ten, vai_tro) VALUES (?, ?)')->execute([$ten, $vaiTro]);
    $id = (int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO tai_khoan (id_nguoi_dung, ten_dang_nhap, mat_khau_hash) VALUES (?, ?, ?)')
        ->execute([$id, $tk, password_hash($mk, PASSWORD_DEFAULT)]);
    $pdo->commit();
    echo "Đã tạo $tk / $mk ($vaiTro)\n";
}
