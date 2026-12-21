<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; } // command line only
// Test helper: prints a JWT signed with the given private key. Usage: php mint.php key.pem kid '{"claims":...}' [alg]
[$_, $keyFile, $kid, $claims] = $argv; $alg = $argv[4] ?? 'RS256';
$b = fn($s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
$h = $b(json_encode(['alg' => $alg, 'kid' => $kid, 'typ' => 'JWT'])); $c = $b($claims);
if ($alg === 'none') { echo "$h.$c."; exit; }
openssl_sign("$h.$c", $sig, file_get_contents($keyFile), OPENSSL_ALGO_SHA256);
echo "$h.$c." . $b($sig);
