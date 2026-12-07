<?php
// Create or reset an admin account from the command line (SSH):
//   php tools/create-admin.php <username>
// You will be asked for the password; it is never stored in shell history.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require __DIR__ . '/../api/lib.php';
$user = $argv[1] ?? '';
if (!preg_match('/^[A-Za-z0-9_.-]{3,40}$/', $user)) { fwrite(STDERR, "Usage: php tools/create-admin.php <username>\n"); exit(1); }
fwrite(STDOUT, "Password (10+ characters): ");
if (DIRECTORY_SEPARATOR === '/') system('stty -echo 2>/dev/null');
$pass = trim((string)fgets(STDIN));
if (DIRECTORY_SEPARATOR === '/') { system('stty echo 2>/dev/null'); fwrite(STDOUT, "\n"); }
if (strlen($pass) < 10) { fwrite(STDERR, "Password too short.\n"); exit(1); }
db()->prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?,?,?) ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash')
  ->execute([$user, password_hash($pass, PASSWORD_DEFAULT), gmdate('c')]);
fwrite(STDOUT, "Admin '$user' saved.\n");
