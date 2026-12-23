<?php
// Public, read-only: the current site content.
require __DIR__ . '/lib.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') fail('Method not allowed', 405);
json_out(read_content());
