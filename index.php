<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/brand_lib.php';
if (!is_installed()) {
    header('Location: install.php');
    exit;
}
function h($s)
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}
function asset($path)
{
    return $path . '?v=' . (@filemtime(__DIR__ . '/' . $path) ?: 1);
}
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1f7a6d">
<title>Inventory</title>
<script>try{var t=localStorage.getItem('inv_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}</script>
<link rel="manifest" href="manifest.php">
<link rel="icon" id="favicon" href="logo.php?size=64&v=<?= h(brand_version()) ?>" type="image/png">
<link rel="apple-touch-icon" id="touchicon" href="logo.php?size=180&v=<?= h(brand_version()) ?>">
<link rel="stylesheet" href="<?= asset('assets/css/app.css') ?>">
</head>
<body>
<div id="app"><div class="boot">Loading…</div></div>
<div id="modal-root"></div>
<div id="toasts" aria-live="polite"></div>
<div id="print-area"></div>
<noscript>This application needs JavaScript.</noscript>
<script src="<?= asset('assets/js/db.js') ?>"></script>
<script src="<?= asset('assets/js/core.js') ?>"></script>
<script src="<?= asset('assets/js/ui.js') ?>"></script>
<script src="<?= asset('assets/js/data.js') ?>"></script>
<script src="<?= asset('assets/js/sync.js') ?>"></script>
<script src="<?= asset('assets/js/page-dashboard.js') ?>"></script>
<script src="<?= asset('assets/js/page-pos.js') ?>"></script>
<script src="<?= asset('assets/js/page-sales.js') ?>"></script>
<script src="<?= asset('assets/js/page-products.js') ?>"></script>
<script src="<?= asset('assets/js/page-import.js') ?>"></script>
<script src="<?= asset('assets/js/page-stock.js') ?>"></script>
<script src="<?= asset('assets/js/page-people.js') ?>"></script>
<script src="<?= asset('assets/js/page-expenses.js') ?>"></script>
<script src="<?= asset('assets/js/page-reports.js') ?>"></script>
<script src="<?= asset('assets/js/page-settings.js') ?>"></script>
<script src="<?= asset('assets/js/page-website.js') ?>"></script>
<script src="<?= asset('assets/js/app.js') ?>"></script>
</body>
</html>
