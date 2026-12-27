<?php
/**
 * Copy this file to api/config.php (or one folder ABOVE public_html as sovamart-config.php,
 * which is safer) and fill in your values. Never commit the real file.
 */
return [
    'db' => [
        'host' => '127.0.0.1',          // On Hostinger use 127.0.0.1 (or localhost)
        'port' => 3306,
        'name' => 'u000000000_sovamart',
        'user' => 'u000000000_sovamart',
        'pass' => 'CHANGE-ME',
    ],
    'site_url' => 'https://www.sovamart.in',
    'timezone' => 'Asia/Kolkata',
    'app_key' => 'CHANGE-ME-64-random-hex-characters',    // php -r "echo bin2hex(random_bytes(32));"  Keep a copy: the backups on the server open only with this key
    'install_token' => 'CHANGE-ME-random',               // at least 32 random characters; used once by the web installer, then remove it
    'cookie_secure' => true,                             // false only for local http testing
    // Optional: keep uploaded photos outside public_html so a deployment can never delete them.
    // 'upload_dir' => dirname(__DIR__) . '/sovamart-uploads',   // full path; adjust to where this file is
    'debug' => false,
];
