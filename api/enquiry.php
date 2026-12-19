<?php
// Public endpoint: a visitor on the website sends an enquiry. No sign-in; protected by a hidden
// trap field, strict validation and a limit of a few enquiries per hour from one address.
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/site_admin_lib.php';
require_installed_json();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_error('POST required.', 405);
}
$in = request_body();
try {
    $id = site_enquiry_create(db(), $in, $_SERVER['REMOTE_ADDR'] ?? '');
} catch (SiteInputError $e) {
    json_error($e->getMessage(), 422, 'invalid');
}
json_out(['ok' => true]); // same reply for real enquiries and ignored bots
