<?php
// Public: receive a booking enquiry.
require __DIR__ . '/lib.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Method not allowed', 405);

$d = body_json();
// Spam traps: hidden field filled, or submitted faster than a person could type.
if (!empty($d['website']) || (int)($d['elapsed'] ?? 0) < 3000) json_out(['ok' => true]);

if (!rate_ok('booking', BOOKINGS_PER_IP_PER_HOUR, 3600)) fail('Too many requests. Please call or WhatsApp instead.', 429);

$name = clean_text($d['name'] ?? '', 80);
$phone = clean_text($d['phone'] ?? '', 20);
$email = clean_text($d['email'] ?? '', 120);
$date = clean_text($d['event_date'] ?? '', 10);
$location = clean_text($d['location'] ?? '', 120);
$service = clean_text($d['service'] ?? '', 80);
$message = clean_text($d['message'] ?? '', 1000);

if (mb_strlen($name) < 2) fail('Please enter your name.');
if (!preg_match('/^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/', $phone)) fail('Enter a 10-digit Indian mobile number.');
if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Enter a valid email address.');
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || !checkdate((int)substr($date, 5, 2), (int)substr($date, 8, 2), (int)substr($date, 0, 4))) fail('Choose your event date.');
if ($date < date('Y-m-d', strtotime('-1 day'))) fail('The event date is in the past.');
if ($service === '') fail('Choose a service.');

rate_hit('booking');
db()->prepare('INSERT INTO bookings (created_at, name, phone, email, event_date, location, service, message, ip) VALUES (?,?,?,?,?,?,?,?,?)')
    ->execute([gmdate('c'), $name, $phone, $email, $date, $location, $service, $message, client_ip()]);

if (BOOKING_NOTIFY_EMAIL !== '') {
    $body = "New booking enquiry\n\nName: $name\nMobile: $phone\nEmail: $email\nEvent date: $date\nLocation: $location\nService: $service\n\n$message\n";
    @mail(BOOKING_NOTIFY_EMAIL, 'New booking: ' . $service . ' on ' . $date, $body, 'Content-Type: text/plain; charset=utf-8');
}
json_out(['ok' => true]);
