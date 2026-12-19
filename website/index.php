<?php
/**
 * Public website: showcases the kinds of shops this system can run.
 * Page text, pictures, reviews, questions and contact details are managed by the administrator
 * (Website screen in the app). Store types come from ../assets/presets.json.
 */
require_once __DIR__ . '/../includes/bootstrap.php';
require_once __DIR__ . '/../includes/site_lib.php';
require_once __DIR__ . '/../includes/brand_lib.php';

$presets = json_decode((string)@file_get_contents(__DIR__ . '/../assets/presets.json'), true);
if (!is_array($presets)) {
    $presets = [];
}
function h($s)
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}
/** Link from the content editor, re-checked at output time. */
function href($s)
{
    return h(site_clean_link($s) !== '' ? $s : '#');
}
function img($rel)
{
    return h('../' . $rel);
}

$installed = is_installed();
$site = site_empty();
if ($installed) {
    try {
        $site = site_load(db());
    } catch (Throwable $e) {
        error_log('[inventory] website content unavailable: ' . $e->getMessage());
    }
}
$S = $site['settings'];
$slides = $site['slides'];
$gallery = $site['gallery'];
$reviews = $site['testimonials'];
$faq = $site['faq'];
$waUrl = site_wa_url($S['whatsapp_number'], $S['country_code'], $S['whatsapp_message']);
$socials = [];
foreach (['facebook' => 'Facebook', 'instagram' => 'Instagram', 'x_twitter' => 'X', 'tiktok' => 'TikTok', 'youtube' => 'YouTube'] as $k => $label) {
    if (site_clean_social($S[$k]) !== '') {
        $socials[$label] = $S[$k];
    }
}
$socialIcons = [
    'Facebook' => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8.2h2.6V4.6H14c-2.4 0-4 1.6-4 4.1v2.2H7.5v3.6H10V21h3.7v-6.5h2.7l.5-3.6h-3.2V9.1c0-.6.3-.9 1-.9z"/></svg>',
    'Instagram' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
    'X' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5h3.6l11.4 15h-3.6z" stroke-linejoin="round"/><path d="M19 4.5l-6.2 6.9M5 19.5l6.2-6.9"/></svg>',
    'TikTok' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3.8v10.7a3.6 3.6 0 1 1-3.6-3.6"/><path d="M14 3.8c.3 2.4 1.9 4 4.4 4.2"/></svg>',
    'YouTube' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><rect x="2.8" y="5.5" width="18.4" height="13" rx="4"/><path d="M10 9.4v5.2l4.6-2.6z" fill="currentColor"/></svg>',
];
$origin = (is_https() ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
$baseUrl = $origin . rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/website/index.php'), '/') . '/';
$ogImage = $slides ? $baseUrl . '../' . $slides[0]['image'] : '';
$hasSlides = count($slides) > 0;
$logoV = brand_version();
$awning = ['restaurant' => '#c8372d', 'pharmacy' => '#138a72', 'provision' => '#d99a12', 'pub' => '#2f5d9e', 'retail' => '#7a4ea3', 'custom' => '#56606f'];
$spare = ['#c8372d', '#138a72', '#d99a12', '#2f5d9e', '#7a4ea3', '#56606f'];
$short = ['restaurant' => 'Restaurant or café', 'pharmacy' => 'Pharmacy', 'provision' => 'Provision store', 'pub' => 'Pub or bar', 'retail' => 'General shop', 'custom' => 'Any other shop'];
$tagline = [
    'restaurant' => 'Menu items, table orders, and food that does not need counting.',
    'pharmacy' => 'Expiry dates, batches and prescription-only medicines.',
    'provision' => 'Barcode scanning, expiry dates and customers who buy on credit.',
    'pub' => 'Drinks by the bottle, tables, and tabs that get paid later.',
    'retail' => 'Clothes, electronics, hardware: anything with a size, brand or colour.',
    'custom' => 'Start blank and switch on only what your shop needs.',
];
$icons = [
    'restaurant' => '<path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17.5 3c-2.2 1.6-3 4-3 6.5 0 1.9 1 3 3 3V3zM17.5 12.5V21"/>',
    'pharmacy' => '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7.5v9M7.5 12h9"/>',
    'provision' => '<path d="M3 4h2.4l2.2 10.4a1.6 1.6 0 0 0 1.6 1.3h8a1.6 1.6 0 0 0 1.6-1.2L20.4 8H6"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
    'pub' => '<path d="M5 8h10v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM15 10h1.6a2.4 2.4 0 0 1 2.4 2.4v1.2a2.4 2.4 0 0 1-2.4 2.4H15M5 8a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3M9 12v5M12 12v5"/>',
    'retail' => '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    'custom' => '<rect x="3" y="3" width="18" height="18" rx="4" stroke-dasharray="3 3"/><path d="M12 8v8M8 12h8"/>',
];
$featureText = [
    'table_service' => 'Table numbers on orders',
    'barcode' => 'Barcode scanning at the till',
    'expiry' => 'Expiry dates, and expired stock cannot be sold',
    'batch' => 'Batch numbers on every item',
    'prescription' => 'Prescription-only items need a check at the till',
    'credit' => 'Customer accounts for buying on credit',
    'tax' => 'Tax added to sales',
    'discount' => 'Discounts at checkout',
    'track_stock_default' => 'Stock counted down as you sell',
    'allow_negative_stock' => 'Keeps selling even if the count is behind',
];
$others = ['Bakery', 'Hardware store', 'Boutique', 'Cosmetics shop', 'Bookshop', 'Phone accessories', 'Electronics', 'Wholesaler', 'Chop bar', 'Canteen', 'Stationery', 'Farm supplies', 'Toy shop', 'Gift shop'];
$included = [
    ['A till that never stops', 'Sell, print receipts, take cash, card or mobile money, and put the rest on a customer account.'],
    ['Stock you can trust', 'Receive goods, record waste, run a stock take, and get warned before anything runs out or expires.'],
    ['Photos and barcodes', 'Add a photo to every product so the right item gets tapped, and scan barcodes when you have them.'],
    ['Bring your price list', 'Upload a spreadsheet saved as CSV. Hundreds of products arrive in a minute, even offline.'],
    ['Staff with the right access', 'Cashiers sell, managers handle stock and reports, and only the owner changes settings.'],
    ['Reports in plain numbers', 'Daily sales, profit, best sellers, expenses and who owes you money.'],
    ['Light and dark', 'Switch the screen to suit a bright counter or a dim bar.'],
    ['Your words on the screen', 'Medicines, menu items, drinks. Patients, guests, customers. Rename anything.'],
];
$i = 0;
foreach ($presets as $key => $p) {
    $presets[$key]['_color'] = $awning[$key] ?? $spare[$i % count($spare)];
    $i++;
}
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= h($S['seo_title']) ?></title>
<meta name="description" content="<?= h($S['seo_description']) ?>">
<meta property="og:type" content="website">
<meta property="og:title" content="<?= h($S['seo_title']) ?>">
<meta property="og:description" content="<?= h($S['seo_description']) ?>">
<?php if ($ogImage): ?><meta property="og:image" content="<?= h($ogImage) ?>"><meta name="twitter:card" content="summary_large_image"><?php endif; ?>
<script>try{var t=localStorage.getItem('inv_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}document.documentElement.className+=' js';</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&display=swap">
<link rel="icon" href="../logo.php?size=64&amp;v=<?= h($logoV) ?>" type="image/png">
<link rel="stylesheet" href="site.css?v=<?= (int)@filemtime(__DIR__ . '/site.css') ?>">
<noscript><style>.panel[hidden]{display:block}.rv{opacity:1!important;transform:none!important}</style></noscript>
</head>
<body>
<header class="bar">
  <a class="mark" href="#top"><span class="mark-img"><img src="../logo.php?v=<?= h($logoV) ?>" alt=""></span><span><?= h($S['site_name']) ?></span></a>
  <nav aria-label="Page sections"><a href="#shops">Shops</a><a href="#offline">Offline</a><a href="#included">Included</a><?php if ($gallery): ?><a href="#gallery">Gallery</a><?php endif; ?><?php if ($faq): ?><a href="#faq">Questions</a><?php endif; ?><a href="#contact">Contact</a></nav>
  <button class="theme" id="theme" type="button" aria-label="Switch theme"></button>
  <a class="btn solid" href="<?= href($S['cta_primary_url']) ?>"><?= h($S['cta_primary_label']) ?></a>
</header>

<main id="top">
<?php if ($hasSlides): ?>
<section class="hero hero-slider" id="slider" aria-roledescription="carousel" aria-label="Featured pictures">
  <div class="slides">
    <?php foreach ($slides as $i => $sl): ?>
      <figure class="slide<?= $i === 0 ? ' is-active' : '' ?>" data-i="<?= $i ?>" aria-roledescription="slide" aria-label="<?= ($i + 1) . ' of ' . count($slides) ?>"<?= $i === 0 ? '' : ' aria-hidden="true"' ?>>
        <img src="<?= img($sl['image']) ?>" alt="<?= h($sl['title']) ?>" <?= $i === 0 ? 'fetchpriority="high"' : 'loading="lazy"' ?> decoding="async">
        <?php if ($sl['title'] !== '' || $sl['subtitle'] !== '' || $sl['button_label'] !== ''): ?>
        <figcaption class="cap">
          <?php if ($sl['title'] !== ''): ?><b><?= h($sl['title']) ?></b><?php endif; ?>
          <?php if ($sl['subtitle'] !== ''): ?><span><?= h($sl['subtitle']) ?></span><?php endif; ?>
          <?php if ($sl['button_label'] !== '' && $sl['button_url'] !== ''): ?><a class="btn solid" href="<?= href($sl['button_url']) ?>"><?= h($sl['button_label']) ?></a><?php endif; ?>
        </figcaption>
        <?php endif; ?>
      </figure>
    <?php endforeach; ?>
  </div>
  <div class="hero-copy">
    <h1><?= h($S['hero_title']) ?></h1>
    <p class="sub"><?= h($S['hero_subtitle']) ?></p>
    <div class="actions"><a class="btn big light" href="<?= href($S['cta_primary_url']) ?>"><?= h($S['cta_primary_label']) ?></a><a class="btn big ghost" href="<?= href($S['cta_secondary_url']) ?>"><?= h($S['cta_secondary_label']) ?></a></div>
  </div>
  <?php if (count($slides) > 1): ?>
  <div class="s-ctrl">
    <button type="button" class="s-btn" data-dir="-1" aria-label="Previous slide"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="dots" role="tablist" aria-label="Choose a slide"><?php foreach ($slides as $i => $sl): ?><button type="button" role="tab" data-go="<?= $i ?>" aria-label="Slide <?= $i + 1 ?>" aria-selected="<?= $i === 0 ? 'true' : 'false' ?>"></button><?php endforeach; ?></div>
    <button type="button" class="s-btn" data-dir="1" aria-label="Next slide"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
    <button type="button" class="s-btn" id="s-pause" aria-label="Pause the slideshow"><svg class="i-pause" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg><svg class="i-play" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7z"/></svg></button>
  </div>
  <?php endif; ?>
</section>
<?php else: ?>
<section class="hero">
  <h1><?= h($S['hero_title']) ?></h1>
  <p class="sub"><?= h($S['hero_subtitle']) ?></p>
  <div class="actions"><a class="btn solid big" href="<?= href($S['cta_primary_url']) ?>"><?= h($S['cta_primary_label']) ?></a><a class="btn big" href="<?= href($S['cta_secondary_url']) ?>"><?= h($S['cta_secondary_label']) ?></a></div>
</section>
<?php endif; ?>

<section class="stats wrap" aria-label="At a glance">
  <?php foreach ([1, 2, 3] as $n): if ($S["stat{$n}_value"] === '') { continue; } ?>
    <div class="stat rv"><b data-count><?= h($S["stat{$n}_value"]) ?></b><span><?= h($S["stat{$n}_label"]) ?></span></div>
  <?php endforeach; ?>
</section>

<section class="street-wrap" id="shops" aria-labelledby="shops-h">
  <h2 id="shops-h" class="sr">Shops this system runs</h2>
  <div class="street" role="tablist" aria-label="Kinds of shop">
    <?php $n = 0; foreach ($presets as $key => $p): $n++; $label = $short[$key] ?? $p['label']; ?>
      <button class="shop" role="tab" type="button" id="tab-<?= h($key) ?>" data-shop="<?= h($key) ?>" aria-controls="shop-<?= h($key) ?>" aria-selected="<?= $n === 1 ? 'true' : 'false' ?>" tabindex="<?= $n === 1 ? '0' : '-1' ?>" style="--c:<?= h($p['_color']) ?>;--i:<?= $n ?>">
        <span class="awning" aria-hidden="true"></span>
        <span class="front">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><?= $icons[$key] ?? $icons['custom'] ?></svg>
          <b><?= h($label) ?></b>
          <small><?= h($tagline[$key] ?? ($p['description'] ?? '')) ?></small>
        </span>
      </button>
    <?php endforeach; ?>
  </div>

  <div class="panels">
    <?php $n = 0; foreach ($presets as $key => $p): $n++; $label = $short[$key] ?? $p['label'];
        $on = [];
        foreach ($featureText as $f => $txt) {
            if (!empty($p['features'][$f])) { $on[] = $txt; }
        }
        $terms = $p['terms'] ?? [];
        $cats = $p['categories'] ?? [];
        $fields = $p['custom_fields'] ?? [];
    ?>
    <article class="panel" role="tabpanel" id="shop-<?= h($key) ?>" aria-labelledby="tab-<?= h($key) ?>" <?= $n === 1 ? '' : 'hidden' ?> style="--c:<?= h($p['_color']) ?>">
      <div class="panel-head">
        <h3><?= h($label) ?></h3>
        <p><?= h($p['description'] ?? '') ?></p>
      </div>
      <div class="panel-grid">
        <div>
          <h4>What it calls things</h4>
          <dl class="terms">
            <dt>Each item is a</dt><dd><?= h(strtolower($terms['item'] ?? 'Product')) ?></dd>
            <dt>Buyers are</dt><dd><?= h(strtolower($terms['customer'] ?? 'Customer')) ?>s</dd>
            <dt>Items are grouped by</dt><dd><?= h(strtolower($terms['category'] ?? 'Category')) ?></dd>
          </dl>
          <?php if ($cats): ?>
            <h4>Shelves it starts with</h4>
            <ul class="chips"><?php foreach ($cats as $c): ?><li><?= h($c) ?></li><?php endforeach; ?></ul>
          <?php endif; ?>
          <?php if ($fields): ?>
            <h4>Extra details on every <?= h(strtolower($terms['item'] ?? 'item')) ?></h4>
            <ul class="plain"><?php foreach ($fields as $f): ?><li><?= h($f['label']) ?></li><?php endforeach; ?></ul>
          <?php endif; ?>
        </div>
        <div>
          <h4>Switched on from the start</h4>
          <ul class="ticks"><?php foreach ($on as $t): ?><li><?= h($t) ?></li><?php endforeach; ?></ul>
          <p class="note">Every one of these can be switched on or off later in Settings.</p>
        </div>
      </div>
    </article>
    <?php endforeach; ?>
  </div>
</section>

<section class="band" id="offline" aria-labelledby="off-h">
  <div class="wrap two">
    <div>
      <h2 id="off-h">Works when the internet doesn't</h2>
      <p>Power cuts and patchy data should not stop a sale. The system keeps a full copy of your shop on each device, so selling, stock and reports carry on offline.</p>
      <p>Two tills can sell the same item while both are offline. When they reconnect, both sales count and the stock figure comes out right.</p>
    </div>
    <ol class="steps">
      <li><b>Sell as normal</b><span>The sale is saved on the device and the receipt prints.</span></li>
      <li><b>Connection returns</b><span>The screen shows how many sales are waiting to upload.</span></li>
      <li><b>Everything catches up</b><span>Sales, stock and payments reach the server by themselves.</span></li>
    </ol>
  </div>
</section>

<section class="more" aria-labelledby="more-h">
  <div class="wrap rv">
    <h2 id="more-h">Not on the street? It probably still fits.</h2>
    <p>If your shop sells things and keeps stock, start from the blank setup and add the fields you need.</p>
  </div>
  <div class="marquee" aria-hidden="true">
    <ul class="track a"><?php foreach (array_merge($others, $others) as $o): ?><li><?= h($o) ?></li><?php endforeach; ?></ul>
    <ul class="track b"><?php foreach (array_merge(array_reverse($others), array_reverse($others)) as $o): ?><li><?= h($o) ?></li><?php endforeach; ?></ul>
  </div>
  <ul class="chips sr"><?php foreach ($others as $o): ?><li><?= h($o) ?></li><?php endforeach; ?></ul>
</section>

<section class="wrap" id="included" aria-labelledby="inc-h">
  <h2 id="inc-h" class="rv">Included in every shop</h2>
  <dl class="included">
    <?php foreach ($included as $k => $row): ?>
      <div class="rv" style="--d:<?= ($k % 2) * 90 ?>ms"><dt><?= h($row[0]) ?></dt><dd><?= h($row[1]) ?></dd></div>
    <?php endforeach; ?>
  </dl>
</section>

<?php if ($gallery): ?>
<section class="wrap" id="gallery" aria-labelledby="gal-h">
  <h2 id="gal-h" class="rv">See it in action</h2>
  <ul class="gal">
    <?php foreach ($gallery as $i => $g): ?>
      <li class="rv" style="--d:<?= ($i % 4) * 70 ?>ms"><a href="<?= img($g['image']) ?>" data-cap="<?= h($g['caption']) ?>"><img src="<?= img($g['image']) ?>" alt="<?= h($g['caption'] !== '' ? $g['caption'] : 'Gallery picture ' . ($i + 1)) ?>" loading="lazy" decoding="async"><?php if ($g['caption'] !== ''): ?><span><?= h($g['caption']) ?></span><?php endif; ?></a></li>
    <?php endforeach; ?>
  </ul>
</section>
<dialog id="lb" aria-label="Picture viewer">
  <button type="button" class="lb-x" aria-label="Close">&times;</button>
  <button type="button" class="lb-n prev" aria-label="Previous picture">&lsaquo;</button>
  <figure><img alt=""><figcaption></figcaption></figure>
  <button type="button" class="lb-n next" aria-label="Next picture">&rsaquo;</button>
</dialog>
<?php endif; ?>

<?php if ($reviews): ?>
<section class="reviews" id="reviews" aria-labelledby="rev-h">
  <div class="wrap">
    <h2 id="rev-h" class="rv">What shop owners say</h2>
    <div class="rv-track" id="rv-track" tabindex="0" aria-label="Customer reviews">
      <?php foreach ($reviews as $r): ?>
        <blockquote class="rv-card">
          <div class="stars" role="img" aria-label="<?= (int)$r['rating'] ?> out of 5 stars"><?= str_repeat('★', (int)$r['rating']) . str_repeat('☆', 5 - (int)$r['rating']) ?></div>
          <p><?= h($r['quote']) ?></p>
          <footer>
            <span class="av"><?php if ($r['photo']): ?><img src="<?= img($r['photo']) ?>" alt="" loading="lazy"><?php else: ?><?= h(mb_strtoupper(mb_substr($r['name'], 0, 1))) ?><?php endif; ?></span>
            <span><b><?= h($r['name']) ?></b><?php if ($r['role'] !== ''): ?><small><?= h($r['role']) ?></small><?php endif; ?></span>
          </footer>
        </blockquote>
      <?php endforeach; ?>
    </div>
    <?php if (count($reviews) > 1): ?><div class="rv-nav"><button type="button" data-rv="-1" aria-label="Previous review">&lsaquo;</button><button type="button" data-rv="1" aria-label="Next review">&rsaquo;</button></div><?php endif; ?>
  </div>
</section>
<?php endif; ?>

<?php if ($faq): ?>
<section class="wrap faq" id="faq" aria-labelledby="faq-h">
  <h2 id="faq-h" class="rv">Questions people ask</h2>
  <div class="faq-list rv">
    <?php foreach ($faq as $q): ?>
      <details><summary><?= h($q['question']) ?></summary><div class="ans"><?= nl2br(h($q['answer'])) ?></div></details>
    <?php endforeach; ?>
  </div>
</section>
<?php endif; ?>

<section class="contact" id="contact" aria-labelledby="ct-h">
  <div class="wrap two">
    <div class="rv from-l">
      <h2 id="ct-h">Set up your shop in about two minutes.</h2>
      <p class="lead">Tell us about your shop and we will help you get started. Or open the system and try it now.</p>
      <ul class="reach">
        <?php if ($waUrl): ?><li><a class="wa-btn" href="<?= h($waUrl) ?>" target="_blank" rel="noopener"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14c-.2.6-1.2 1.2-1.7 1.2-.4.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.200 2.200 1.300.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l1.900.9c.2.1.4.2.5.3.1.2.1.8-.1 1.400z"/></svg> Chat on WhatsApp</a></li><?php endif; ?>
        <?php if ($S['phone'] !== ''): ?><li><span>Call</span><a href="tel:<?= h(preg_replace('/[^0-9+]/', '', $S['phone'])) ?>"><?= h($S['phone']) ?></a></li><?php endif; ?>
        <?php if ($S['email'] !== ''): ?><li><span>Email</span><a href="mailto:<?= h($S['email']) ?>"><?= h($S['email']) ?></a></li><?php endif; ?>
        <?php if ($S['address'] !== ''): ?><li><span>Visit</span><?= h($S['address']) ?></li><?php endif; ?>
        <?php if ($S['hours'] !== ''): ?><li><span>Hours</span><?= h($S['hours']) ?></li><?php endif; ?>
      </ul>
      <p><a class="btn solid big" href="<?= href($S['cta_secondary_url']) ?>"><?= h($S['cta_secondary_label']) ?></a></p>
    </div>
    <div class="rv from-r">
    <?php if ($installed): ?>
      <form class="enq-form" id="enq" novalidate>
        <h3>Send an enquiry</h3>
        <div class="hp" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
        <label>Your name<input name="name" required maxlength="100" autocomplete="name"></label>
        <div class="two-f">
          <label>Phone or WhatsApp<input name="phone" type="tel" maxlength="30" autocomplete="tel" inputmode="tel"></label>
          <label>Email<input name="email" type="email" maxlength="150" autocomplete="email"></label>
        </div>
        <label>Kind of shop<select name="business_type"><option value="">Choose one</option><?php foreach ($presets as $key => $p): ?><option><?= h($short[$key] ?? $p['label']) ?></option><?php endforeach; ?></select></label>
        <label>Message<textarea name="message" rows="4" maxlength="1500" placeholder="What would you like to know?"></textarea></label>
        <p class="hint">Give a phone number or an email so we can reply.</p>
        <button class="btn solid big" type="submit">Send enquiry</button>
        <p class="form-msg" id="enq-msg" role="status" aria-live="polite"></p>
      </form>
    <?php else: ?>
      <div class="enq-form"><h3>Send an enquiry</h3><p>The enquiry form works once the system has been installed.</p></div>
    <?php endif; ?>
    </div>
  </div>
</section>
</main>

<footer class="foot">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="mark" href="#top"><span class="mark-img"><img src="../logo.php?v=<?= h($logoV) ?>" alt=""></span><span><?= h($S['site_name']) ?></span></a>
      <p><?= h($S['footer_note'] !== '' ? $S['footer_note'] : $S['seo_description']) ?></p>
      <?php if ($socials): ?>
      <ul class="soc" aria-label="Follow us">
        <?php foreach ($socials as $label => $url): ?>
          <li><a href="<?= h($url) ?>" target="_blank" rel="noopener" aria-label="<?= h($label) ?>" title="<?= h($label) ?>" data-s="<?= h(strtolower($label)) ?>"><?= $socialIcons[$label] ?></a></li>
        <?php endforeach; ?>
      </ul>
      <?php endif; ?>
    </div>
    <nav class="foot-col" aria-label="Footer">
      <h4>Explore</h4>
      <a href="#shops">Shops it runs</a><a href="#offline">Works offline</a><a href="#included">What is included</a>
      <?php if ($gallery): ?><a href="#gallery">Gallery</a><?php endif; ?>
      <?php if ($faq): ?><a href="#faq">Questions</a><?php endif; ?>
      <a href="#contact">Contact</a><a href="../index.php">Sign in</a>
    </nav>
    <div class="foot-col">
      <h4>Get in touch</h4>
      <?php if ($waUrl): ?><a href="<?= h($waUrl) ?>" target="_blank" rel="noopener">WhatsApp us</a><?php endif; ?>
      <?php if ($S['phone'] !== ''): ?><a href="tel:<?= h(preg_replace('/[^0-9+]/', '', $S['phone'])) ?>"><?= h($S['phone']) ?></a><?php endif; ?>
      <?php if ($S['email'] !== ''): ?><a href="mailto:<?= h($S['email']) ?>"><?= h($S['email']) ?></a><?php endif; ?>
      <?php if ($S['address'] !== ''): ?><span><?= h($S['address']) ?></span><?php endif; ?>
      <?php if ($S['hours'] !== ''): ?><span><?= h($S['hours']) ?></span><?php endif; ?>
      <?php if (!$waUrl && $S['phone'] === '' && $S['email'] === ''): ?><a href="#contact">Send an enquiry</a><?php endif; ?>
    </div>
  </div>
  <div class="foot-base"><div class="wrap"><span>&copy; <?= date('Y') ?> <?= h($S['site_name']) ?>. All rights reserved.</span><a href="#top">Back to top &uarr;</a></div></div>
</footer>

<?php if ($waUrl): ?>
<a class="wa-float" href="<?= h($waUrl) ?>" target="_blank" rel="noopener" aria-label="Chat with us on WhatsApp"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14c-.2.6-1.2 1.2-1.7 1.2-.4.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.3 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.200 2.200 1.300.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l1.900.9c.2.1.4.2.5.3.1.2.1.8-.1 1.400z"/></svg></a>
<?php endif; ?>
<script>window.SITE = <?= json_encode(['wa' => $waUrl, 'waText' => $S['whatsapp_message'], 'cc' => $S['country_code'], 'wanum' => $S['whatsapp_number']], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;</script>
<script src="site.js?v=<?= (int)@filemtime(__DIR__ . '/site.js') ?>"></script>
</body>
</html>
