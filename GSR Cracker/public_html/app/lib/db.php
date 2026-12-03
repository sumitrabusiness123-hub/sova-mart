<?php
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $host = env('DB_HOST', '127.0.0.1');
    $port = env('DB_PORT', '3306');
    $name = env('DB_NAME', '');
    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
    try {
        $pdo = new PDO($dsn, env('DB_USER', ''), env('DB_PASS', ''), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => true,
        ]);
        $pdo->exec("SET time_zone = '+05:30'");
    } catch (PDOException $ex) {
        error_log('DB connection failed: ' . $ex->getMessage());
        if (PHP_SAPI === 'cli') {
            throw $ex;
        }
        http_response_code(503);
        exit('The website is temporarily unavailable. Please try again shortly.');
    }
    return $pdo;
}

function db_all(string $sql, array $params = []): array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->fetchAll();
}

function db_one(string $sql, array $params = []): ?array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    $row = $st->fetch();
    return $row === false ? null : $row;
}

function db_value(string $sql, array $params = []): mixed
{
    $st = db()->prepare($sql);
    $st->execute($params);
    $v = $st->fetchColumn();
    return $v === false ? null : $v;
}

function db_exec(string $sql, array $params = []): int
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->rowCount();
}

function db_insert(string $table, array $data): int
{
    $cols = array_keys($data);
    foreach ($cols as $c) {
        if (!preg_match('/^[a-z_]+$/', $c)) {
            throw new InvalidArgumentException('Bad column');
        }
    }
    $sql = sprintf(
        'INSERT INTO `%s` (`%s`) VALUES (%s)',
        $table,
        implode('`,`', $cols),
        implode(',', array_fill(0, count($cols), '?'))
    );
    db_exec($sql, array_values($data));
    return (int) db()->lastInsertId();
}

function db_update(string $table, array $data, int $id): void
{
    $sets = [];
    foreach (array_keys($data) as $c) {
        if (!preg_match('/^[a-z_]+$/', $c)) {
            throw new InvalidArgumentException('Bad column');
        }
        $sets[] = "`{$c}` = ?";
    }
    db_exec(sprintf('UPDATE `%s` SET %s WHERE id = ?', $table, implode(', ', $sets)), [...array_values($data), $id]);
}

/** Make a slug unique within a table. */
function unique_slug(string $table, string $base, ?int $exceptId = null): string
{
    $slug = $base;
    $i = 2;
    while (db_value("SELECT id FROM `{$table}` WHERE slug = ? AND id <> ?", [$slug, $exceptId ?? 0]) !== null) {
        $slug = $base . '-' . $i++;
    }
    return $slug;
}
