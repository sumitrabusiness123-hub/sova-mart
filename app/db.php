<?php
declare(strict_types=1);

const SCHEMA_VERSION = 1;

function db(): PDO
{
    static $pdo = null;
    if ($pdo) {
        return $pdo;
    }
    $c = $GLOBALS['config']['db'];
    $opts = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];
    if ($c['driver'] === 'mysql') {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], (int)($c['port'] ?? 3306), $c['name']);
        $pdo = new PDO($dsn, $c['user'], $c['pass'], $opts);
    } else {
        $dir = dirname($c['path']);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $pdo = new PDO('sqlite:' . $c['path'], null, null, $opts);
        $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    }
    migrate($pdo, $c['driver']);
    return $pdo;
}

function db_driver(): string
{
    return $GLOBALS['config']['db']['driver'] === 'mysql' ? 'mysql' : 'sqlite';
}

function migrate(PDO $pdo, string $driver): void
{
    try {
        $v = (int)$pdo->query("SELECT svalue FROM settings WHERE skey='schema_version'")->fetchColumn();
    } catch (PDOException $e) {
        $v = 0;
    }
    if ($v >= SCHEMA_VERSION) {
        return;
    }

    $pk = $driver === 'mysql' ? 'INT UNSIGNED AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $tail = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';

    $tables = [
        "CREATE TABLE IF NOT EXISTS settings (
            skey VARCHAR(100) NOT NULL PRIMARY KEY,
            svalue TEXT
        )",
        "CREATE TABLE IF NOT EXISTS admins (
            id $pk,
            username VARCHAR(100) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            created_at VARCHAR(19) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS categories (
            id $pk,
            name VARCHAR(200) NOT NULL,
            slug VARCHAR(200) NOT NULL UNIQUE,
            description TEXT,
            image VARCHAR(255),
            sort_order INT NOT NULL DEFAULT 0,
            active INT NOT NULL DEFAULT 1,
            created_at VARCHAR(19) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS products (
            id $pk,
            category_id INT,
            name VARCHAR(255) NOT NULL,
            slug VARCHAR(255) NOT NULL,
            sku VARCHAR(100),
            description TEXT,
            price DECIMAL(10,2) NOT NULL DEFAULT 0,
            mrp DECIMAL(10,2),
            stock INT,
            active INT NOT NULL DEFAULT 1,
            featured INT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 0,
            created_at VARCHAR(19) NOT NULL,
            updated_at VARCHAR(19) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS product_images (
            id $pk,
            product_id INT NOT NULL,
            path VARCHAR(255) NOT NULL,
            sort_order INT NOT NULL DEFAULT 0
        )",
        "CREATE TABLE IF NOT EXISTS orders (
            id $pk,
            code VARCHAR(20) UNIQUE,
            token VARCHAR(64) NOT NULL,
            customer_name VARCHAR(200) NOT NULL,
            phone VARCHAR(20) NOT NULL,
            email VARCHAR(200),
            address TEXT,
            city VARCHAR(100),
            pincode VARCHAR(12),
            note TEXT,
            subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
            shipping DECIMAL(10,2) NOT NULL DEFAULT 0,
            total DECIMAL(10,2) NOT NULL DEFAULT 0,
            payment_method VARCHAR(20) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'new',
            admin_note TEXT,
            created_at VARCHAR(19) NOT NULL,
            updated_at VARCHAR(19) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS order_items (
            id $pk,
            order_id INT NOT NULL,
            product_id INT,
            name VARCHAR(255) NOT NULL,
            sku VARCHAR(100),
            price DECIMAL(10,2) NOT NULL,
            qty INT NOT NULL,
            line_total DECIMAL(10,2) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS login_attempts (
            ip VARCHAR(64) NOT NULL,
            attempted_at INT NOT NULL
        )",
    ];
    foreach ($tables as $sql) {
        $pdo->exec($sql . $tail);
    }

    $indexes = [
        'idx_products_cat' => 'products (category_id)',
        'idx_images_product' => 'product_images (product_id)',
        'idx_items_order' => 'order_items (order_id)',
        'idx_orders_status' => 'orders (status)',
        'idx_login_ip' => 'login_attempts (ip)',
    ];
    foreach ($indexes as $name => $on) {
        try {
            $pdo->exec($driver === 'mysql' ? "CREATE INDEX $name ON $on" : "CREATE INDEX IF NOT EXISTS $name ON $on");
        } catch (PDOException $e) {
            // index already exists (MySQL has no IF NOT EXISTS for indexes)
        }
    }

    $stmt = $pdo->prepare($driver === 'mysql'
        ? 'REPLACE INTO settings (skey, svalue) VALUES (?, ?)'
        : 'INSERT OR REPLACE INTO settings (skey, svalue) VALUES (?, ?)');
    $stmt->execute(['schema_version', (string)SCHEMA_VERSION]);
}

/** Run a prepared query. */
function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

function one(string $sql, array $params = []): ?array
{
    $row = q($sql, $params)->fetch();
    return $row === false ? null : $row;
}

function all(string $sql, array $params = []): array
{
    return q($sql, $params)->fetchAll();
}

function scalar(string $sql, array $params = [])
{
    $v = q($sql, $params)->fetchColumn();
    return $v === false ? null : $v;
}

/** Insert a row; column names come from code, never from user input. */
function insert(string $table, array $data): int
{
    $cols = array_keys($data);
    $sql = sprintf('INSERT INTO %s (%s) VALUES (%s)', $table, implode(', ', $cols), implode(', ', array_fill(0, count($cols), '?')));
    q($sql, array_values($data));
    return (int)db()->lastInsertId();
}

function update(string $table, array $data, int $id): void
{
    $set = implode(', ', array_map(fn($c) => "$c = ?", array_keys($data)));
    q("UPDATE $table SET $set WHERE id = ?", [...array_values($data), $id]);
}

function setting_save(string $key, ?string $value): void
{
    $sql = db_driver() === 'mysql'
        ? 'REPLACE INTO settings (skey, svalue) VALUES (?, ?)'
        : 'INSERT OR REPLACE INTO settings (skey, svalue) VALUES (?, ?)';
    q($sql, [$key, $value]);
}
