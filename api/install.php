<?php
/**
 * Installer / upgrader.
 *
 * Command line (SSH):
 *   php api/install.php --name="Owner Name" --email=owner@example.com [--password=...]
 *   php api/install.php --migrate          (apply new migrations only)
 *
 * Web (when there is no SSH): POST https://your-site/api/install.php with form fields
 *   token=<install_token from config.php>, name, email[, password]
 * For a second shop (see docs/DEPLOYMENT.md): token and copy=1 fill its empty database from the main shop.
 * The web installer locks itself after the first Super Admin is created.
 */
declare(strict_types=1);

define('SOVAMART_CLI', PHP_SAPI === 'cli');
require __DIR__ . '/lib/core.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/install.php';

$lock = STORAGE_DIR . '/installed.lock';
try {
    if (SOVAMART_CLI) {
        $o = getopt('', ['name:', 'email:', 'password:', 'migrate']);
        $applied = run_migrations();
        echo 'Migrations applied: ' . ($applied ? implode(', ', $applied) : 'none (up to date)') . "\n";
        $seeded = seed_initial();
        echo 'Seeded: ' . ($seeded ? implode(', ', $seeded) : 'nothing (data exists)') . "\n";
        if (isset($o['migrate'])) exit(0);
        if (!empty($o['email'])) {
            $pw = create_super_admin($o['name'] ?? 'Store Owner', $o['email'], $o['password'] ?? null);
            @mkdir(STORAGE_DIR, 0750, true); touch($lock);
            echo "Super Admin created: {$o['email']}\n" . (empty($o['password']) ? "Temporary password: $pw\n" : '') . "You'll be asked to change the password at first sign-in.\n";
        }
        exit(0);
    }

    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new HttpError(405, 'POST only.');
    $token = (string) config('install_token', '');
    if (strlen($token) < 32 || str_starts_with($token, 'CHANGE-ME')) throw new HttpError(403, 'Set install_token in the config to at least 32 random characters.');
    if (!hash_equals($token, (string) ($_POST['token'] ?? ''))) throw new HttpError(403, 'Invalid install token.');
    if (!empty($_POST['copy'])) {
        require __DIR__ . '/lib/copy_shop.php';
        echo json_encode(copy_shop());
        exit;
    }
    $applied = run_migrations();
    $seeded = seed_initial();
    $out = ['migrations' => $applied, 'seeded' => $seeded];
    if (!empty($_POST['email'])) {
        if (is_file($lock) || val('SELECT COUNT(*) FROM admin_users')) throw new HttpError(409, 'Already installed. Sign in at /admin/.');
        $pw = create_super_admin((string) ($_POST['name'] ?? 'Store Owner'), (string) $_POST['email'], ($_POST['password'] ?? '') ?: null);
        @mkdir(STORAGE_DIR, 0750, true); touch($lock);
        $out['admin'] = $_POST['email'];
        if (empty($_POST['password'])) $out['temporary_password'] = $pw;
    }
    echo json_encode($out);
} catch (HttpError $e) {
    if (SOVAMART_CLI) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
    http_response_code($e->getCode() ?: 400);
    echo json_encode(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    if (SOVAMART_CLI) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
    http_response_code(500);
    echo json_encode(['error' => 'Install failed: ' . $e->getMessage()]);
}
