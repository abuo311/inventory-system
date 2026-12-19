<?php
/**
 * Public website content: defaults, validation helpers and the loader used by website/index.php.
 * Plain SQL only, so it behaves the same on MySQL, MariaDB and the SQLite used in tests.
 */

const SITE_UPLOAD_REL = 'uploads/site';
const SITE_IMAGE_PATTERN = '#^uploads/site/[a-f0-9]{16,40}\.(jpg|png|webp)$#';

/** Every editable text field: key => [default, max length, kind]. kind: text | url | link | email | digits | social */
function site_fields()
{
    return [
        'site_name' => ['Inventory & Sales', 60, 'text'],
        'hero_title' => ['One system for every shop on the street.', 140, 'text'],
        'hero_subtitle' => ['Sell, keep count of your stock and see what you earned. When the internet drops, the till keeps going and catches up on its own.', 300, 'text'],
        'cta_primary_label' => ['Request a demo', 40, 'text'],
        'cta_primary_url' => ['#contact', 255, 'link'],
        'cta_secondary_label' => ['Open the system', 40, 'text'],
        'cta_secondary_url' => ['../index.php', 255, 'link'],
        'whatsapp_number' => ['', 30, 'text'],
        'whatsapp_message' => ['Hello, I would like to know more about your inventory and sales system.', 200, 'text'],
        'country_code' => ['233', 4, 'digits'],
        'phone' => ['', 40, 'text'],
        'email' => ['', 120, 'email'],
        'address' => ['', 200, 'text'],
        'hours' => ['', 120, 'text'],
        'stat1_value' => ['6', 20, 'text'], 'stat1_label' => ['shop types ready to use', 60, 'text'],
        'stat2_value' => ['2 min', 20, 'text'], 'stat2_label' => ['to set up your shop', 60, 'text'],
        'stat3_value' => ['Offline', 20, 'text'], 'stat3_label' => ['selling carries on without internet', 60, 'text'],
        'facebook' => ['', 255, 'social'], 'instagram' => ['', 255, 'social'], 'x_twitter' => ['', 255, 'social'],
        'tiktok' => ['', 255, 'social'], 'youtube' => ['', 255, 'social'],
        'seo_title' => ['Inventory and sales system for shops, restaurants and pharmacies', 70, 'text'],
        'seo_description' => ['Sell, track stock and see your profit. Works for restaurants, pharmacies, provision stores, pubs and any shop. Keeps working without internet.', 180, 'text'],
        'footer_note' => ['', 160, 'text'],
    ];
}

function site_defaults()
{
    $out = [];
    foreach (site_fields() as $k => $f) {
        $out[$k] = $f[0];
    }
    return $out;
}

/** Image lists and what each one stores. image_col is the file column; required says whether a file must be provided. */
function site_lists()
{
    return [
        'slides' => ['table' => 'site_slides', 'image_col' => 'image', 'image_required' => true,
            'fields' => ['title' => ['text', 160], 'subtitle' => ['text', 300], 'button_label' => ['text', 60], 'button_url' => ['link', 255]]],
        'gallery' => ['table' => 'site_gallery', 'image_col' => 'image', 'image_required' => true,
            'fields' => ['caption' => ['text', 200]]],
        'testimonials' => ['table' => 'site_testimonials', 'image_col' => 'photo', 'image_required' => false,
            'fields' => ['name' => ['text', 100], 'role' => ['text', 120], 'quote' => ['text', 600], 'rating' => ['rating', 1]]],
        'faq' => ['table' => 'site_faq', 'image_col' => null, 'image_required' => false,
            'fields' => ['question' => ['text', 250], 'answer' => ['text', 2000]]],
    ];
}

/**
 * Accepts '', '#anchor', relative paths and http/https/mailto/tel links. Anything else (javascript:, data:, ...) becomes ''.
 */
function site_clean_link($v, $max = 255)
{
    $v = trim((string)$v);
    if ($v === '' || strlen($v) > $max || preg_match('/[\x00-\x1f\x7f\s]/', $v)) {
        return '';
    }
    if (preg_match('/^([a-z][a-z0-9+.\-]*):/i', $v, $m)) {
        return in_array(strtolower($m[1]), ['http', 'https', 'mailto', 'tel'], true) ? $v : '';
    }
    if (strpos($v, '//') === 0) { // protocol-relative: keep it simple and refuse
        return '';
    }
    return $v;
}

function site_clean_social($v)
{
    $v = site_clean_link($v);
    return preg_match('#^https?://#i', $v) ? $v : '';
}

/** Digits for a wa.me link. A leading 0 becomes the country code; returns '' if it cannot be a real number. */
function site_wa_digits($number, $countryCode = '233')
{
    $d = preg_replace('/\D+/', '', (string)$number);
    if ($d === '') {
        return '';
    }
    if (strpos($d, '00') === 0) {
        $d = substr($d, 2);
    } elseif ($d[0] === '0') {
        $d = preg_replace('/\D+/', '', (string)$countryCode) . substr($d, 1);
    }
    return (strlen($d) >= 8 && strlen($d) <= 15) ? $d : '';
}

function site_wa_url($number, $countryCode, $message = '')
{
    $d = site_wa_digits($number, $countryCode);
    if ($d === '') {
        return '';
    }
    return 'https://wa.me/' . $d . ($message !== '' ? '?text=' . rawurlencode($message) : '');
}

/** Relative path of an uploaded file, only if it looks like one we created. */
function site_image_path($rel)
{
    $rel = (string)$rel;
    return preg_match(SITE_IMAGE_PATTERN, $rel) ? $rel : '';
}

/** Loads everything the public page needs. Always returns a complete structure. */
function site_load(PDO $pdo)
{
    $settings = site_defaults();
    foreach ($pdo->query('SELECT k, v FROM site_settings')->fetchAll() as $row) {
        if (array_key_exists($row['k'], $settings)) {
            $settings[$row['k']] = (string)$row['v'];
        }
    }
    $lists = [];
    foreach (site_lists() as $type => $cfg) {
        $lists[$type] = $pdo->query('SELECT * FROM ' . $cfg['table'] . ' WHERE active = 1 ORDER BY sort_order ASC, id ASC')->fetchAll();
        foreach ($lists[$type] as &$r) {
            if ($cfg['image_col']) {
                $r[$cfg['image_col']] = site_image_path($r[$cfg['image_col']]);
            }
        }
        unset($r);
    }
    return ['settings' => $settings] + $lists;
}

function site_empty()
{
    return ['settings' => site_defaults(), 'slides' => [], 'gallery' => [], 'testimonials' => [], 'faq' => []];
}

/** Suggested questions an admin can add with one click and then edit. Every answer describes what the system actually does. */
function site_suggested_faq()
{
    return [
        ['Does it work without internet?', 'Yes. Selling, stock, customers and reports keep working with no connection. Changes are saved on the device and upload by themselves when the internet returns.'],
        ['Can I use it on my phone?', 'Yes. Open it in the phone browser and add it to the home screen. You can even take product photos with the phone camera.'],
        ['Can I bring my existing product list?', 'Yes. Save your spreadsheet as a CSV file and import it. Hundreds of products arrive in a minute, including prices and opening stock.'],
        ['Which kinds of shop is it for?', 'Restaurants and cafes, pharmacies, provision stores, pubs and bars, and general shops. If your shop sells things, you can start from the blank setup and add the fields you need.'],
        ['Can my staff have their own logins?', 'Yes. Cashiers can sell, managers handle stock and reports, and only the owner can change settings or add staff.'],
    ];
}
