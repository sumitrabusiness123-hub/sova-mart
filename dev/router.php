<?php
// Local development only: php -S localhost:8800 dev/router.php
// Mimics the production .htaccess rules (API routing, sitemap/robots, private folders).
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$root = dirname(__DIR__);
if (preg_match('#^/(storage|api/(lib|routes|migrations)|api/config\.php|dev)(/|$)#', $path)) { http_response_code(403); exit('Forbidden'); }
if (preg_match('#^/uploads/.*\.php#i', $path)) { http_response_code(403); exit('Forbidden'); }
if (preg_match('#^/uploads/(.+)$#', $path, $m) && !is_file($root . $path)) { $_GET['f'] = rawurldecode($m[1]); require $root . '/api/upload.php'; return true; }
if (preg_match('#^/catalog/?$#', $path)) { header('Location: /catalogue/', true, 302); return true; }
if ($path === '/sitemap.xml' || $path === '/robots.txt') { $_GET['__path'] = ltrim($path, '/'); require $root . '/api/index.php'; return true; }
$agents = ['/llms.txt' => 'llms.txt', '/mcp' => 'mcp', '/.well-known/mcp/server-card.json' => 'mcp-server-card'];
if (isset($agents[$path])) { $_GET['__path'] = $agents[$path]; require $root . '/api/index.php'; return true; }
if (preg_match('#^/(terms|privacy|shipping|returns)\.html$#', $path, $m)) { header("Location: /policies.html#$m[1]", true, 301); return true; }
if (preg_match('#^/([a-f0-9]{32})\.txt$#', $path, $m)) { $_GET['__path'] = 'indexnow-key/' . $m[1]; require $root . '/api/index.php'; return true; }
if (preg_match('#^/landing(/|$)#', $path)) { header('Location: /', true, 302); return true; }   // retired landing page
if ($path === '/') { $_GET['page'] = 'index'; require $root . '/api/render.php'; return true; }   // homepage = store home
if (preg_match('#^/(index|shop|product)\.html$#', $path, $m)) { $_GET['page'] = $m[1]; require $root . '/api/render.php'; return true; }
if (str_starts_with($path, '/api/') && $path !== '/api/install.php') { $_GET['__path'] = substr($path, 5); require $root . '/api/index.php'; return true; }
if ($path === '/admin' ) { header('Location: /admin/'); return true; }
return false;
