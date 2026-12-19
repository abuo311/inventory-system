<?php
// Web app manifest: name, colour and icon follow the shop's own settings.
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/brand_lib.php';
$name = brand_setting('business_name', 'Inventory & Sales');
$color = brand_setting('brand_color', '#1f7a6d');
if (!preg_match('/^#[0-9a-f]{6}$/i', $color)) {
    $color = '#1f7a6d';
}
$v = brand_version();
header('Content-Type: application/manifest+json; charset=utf-8');
header('Cache-Control: no-cache');
echo json_encode([
    'name' => $name,
    'short_name' => mb_substr($name, 0, 12),
    'description' => 'Inventory and point-of-sale that keeps working offline.',
    'start_url' => './index.php',
    'scope' => './',
    'display' => 'standalone',
    'background_color' => '#f4f6f5',
    'theme_color' => $color,
    'icons' => [
        ['src' => 'logo.php?size=192&v=' . $v, 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
        ['src' => 'logo.php?size=512&v=' . $v, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
    ],
], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
