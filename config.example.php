<?php
// Chép file này thành config.php rồi sửa thông tin kết nối. config.php đã được .gitignore bỏ qua.
// Sửa 4 dòng này cho khớp MySQL của bạn (XAMPP mặc định: root, không mật khẩu).
const DB_HOST = '127.0.0.1';
const DB_NAME = 'sport_cloud';
const DB_USER = 'root';
const DB_PASS = '';

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]
        );
    }
    return $pdo;
}
