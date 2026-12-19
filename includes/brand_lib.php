<?php
/** The client's own logo (saved in Settings > Business) or the bundled default. Shared by logo.php, manifest.php and the website. */

const BRAND_LOGO_PATTERN = '#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$#';
const BRAND_LOGO_MAX_CHARS = 200000;

/** Returns ['mime' => ..., 'bytes' => ...] for the custom logo, or null when the default should be used. */
function brand_custom_logo()
{
    static $logo = false;
    if ($logo !== false) {
        return $logo;
    }
    $logo = null;
    if (!function_exists('is_installed') || !is_installed()) {
        return $logo;
    }
    try {
        $st = db()->prepare("SELECT value FROM settings WHERE uuid = 'logo' AND deleted = 0");
        $st->execute();
        $v = (string)$st->fetchColumn();
        if ($v !== '' && strlen($v) <= BRAND_LOGO_MAX_CHARS && preg_match(BRAND_LOGO_PATTERN, $v, $m)) {
            $bytes = base64_decode($m[2], true);
            if ($bytes !== false && @getimagesizefromstring($bytes)) {
                $logo = ['mime' => 'image/' . $m[1], 'bytes' => $bytes];
            }
        }
    } catch (Throwable $e) {
        error_log('[inventory] logo unavailable: ' . $e->getMessage());
    }
    return $logo;
}

/** Short fingerprint for cache-busting URLs. */
function brand_version()
{
    $l = brand_custom_logo();
    return $l ? substr(md5($l['bytes']), 0, 8) : 'default';
}

function brand_setting($key, $default = '')
{
    if (!function_exists('is_installed') || !is_installed()) {
        return $default;
    }
    try {
        $st = db()->prepare('SELECT value FROM settings WHERE uuid = ? AND deleted = 0');
        $st->execute([$key]);
        $v = $st->fetchColumn();
        return ($v === false || $v === null || $v === '') ? $default : (string)$v;
    } catch (Throwable $e) {
        return $default;
    }
}
