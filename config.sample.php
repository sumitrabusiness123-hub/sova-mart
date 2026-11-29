<?php
// Sova Mart configuration.
// Copy this file to config.php and edit it. config.php is never committed to git.
// Without a config.php the shop uses these defaults (SQLite, no setup needed).
return [
    'db' => [
        // 'sqlite' = a single file in /data, works everywhere with zero setup.
        // 'mysql'  = Hostinger MySQL database (hPanel → Databases → MySQL Databases).
        'driver' => 'sqlite',
        'path'   => __DIR__ . '/data/sova.sqlite',

        // Only used when driver is 'mysql'. From the website itself the host is 127.0.0.1.
        'host' => '127.0.0.1',
        'port' => 3306,
        'name' => '',
        'user' => '',
        'pass' => '',
    ],
    // Show PHP errors on screen. Keep false on the live site.
    'debug' => false,
    'timezone' => 'Asia/Kolkata',
];
