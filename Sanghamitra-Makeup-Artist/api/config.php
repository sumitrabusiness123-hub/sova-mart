<?php
// Site settings. Copy this file's values before deploying; never commit real secrets.

// One-time key that allows creating the first admin account from admin.html.
// Set it to a long random string, create the admin, then set it back to ''.
// Alternative: run `php tools/create-admin.php <username>` over SSH.
const SETUP_KEY = '';

// Where private data (SQLite database, content backup) is stored.
// Default: a folder next to the website folder (outside public_html on Hostinger), so it can never be
// downloaded. If that parent folder is not writable, it falls back to data-private/ (blocked by .htaccess).
define('PRIVATE_DIR', (function () {
    $outside = dirname(__DIR__, 2) . '/sanghamitra-private';
    if (is_dir($outside) || (is_writable(dirname(__DIR__, 2)) && @mkdir($outside, 0750, true))) return $outside;
    return dirname(__DIR__) . '/data-private';
})());

// Optional: email address that receives a copy of each booking (uses PHP mail()). Leave '' to disable.
const BOOKING_NOTIFY_EMAIL = '';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;   // 8 MB per image
const MAX_IMAGE_SIDE = 2000;                // uploads are resized to fit
const BOOKINGS_PER_IP_PER_HOUR = 5;
const LOGIN_ATTEMPTS_PER_15_MIN = 5;
