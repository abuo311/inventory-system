<?php
// Serves the shop's logo. ?size=64|180|192|512 gives a square icon (used for the browser tab, phone home screen and install).
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/brand_lib.php';

$logo = brand_custom_logo();
$size = (int)($_GET['size'] ?? 0);
$sizes = [64, 180, 192, 512];

function logo_out($mime, $bytes)
{
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=3600');
    header('ETag: "' . md5($bytes) . '"');
    header('X-Content-Type-Options: nosniff');
    echo $bytes;
    exit;
}

if ($size && in_array($size, $sizes, true)) {
    $default = __DIR__ . '/assets/brand/icon-' . $size . '.png';
    if (!$logo || !function_exists('imagecreatefromstring')) {
        logo_out('image/png', (string)file_get_contents($default));
    }
    // Fit the logo, whatever its shape, onto a white rounded square.
    $src = @imagecreatefromstring($logo['bytes']);
    if (!$src) {
        logo_out('image/png', (string)file_get_contents($default));
    }
    $canvas = imagecreatetruecolor($size, $size);
    imagealphablending($canvas, true);
    imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
    $pad = (int)round($size * 0.12);
    $box = $size - 2 * $pad;
    $w = imagesx($src);
    $h = imagesy($src);
    $k = min($box / $w, $box / $h);
    $nw = max(1, (int)round($w * $k));
    $nh = max(1, (int)round($h * $k));
    imagecopyresampled($canvas, $src, (int)(($size - $nw) / 2), (int)(($size - $nh) / 2), 0, 0, $nw, $nh, $w, $h);
    ob_start();
    imagepng($canvas);
    logo_out('image/png', ob_get_clean());
}

if ($logo) {
    logo_out($logo['mime'], $logo['bytes']);
}
logo_out('image/png', (string)file_get_contents(__DIR__ . '/assets/brand/bentech-mark.png'));
