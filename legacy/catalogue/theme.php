<?php
// Colours chosen in admin → Appearance, as CSS variables (all values are validated hex colours).
require dirname(__DIR__) . '/lib.php';
header('Content-Type: text/css; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=300');
echo theme_css(theme());
