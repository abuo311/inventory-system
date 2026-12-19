<?php
/**
 * Shared helpers: config, database, sessions, JSON responses, auth.
 * Written to run on PHP 7.4+.
 */
if (!defined('APP_ROOT')) {
    define('APP_ROOT', dirname(__DIR__));
}
require_once __DIR__ . '/migrate.php';
mb_internal_encoding('UTF-8');

function app_config()
{
    static $cfg = null;
    if ($cfg === null) {
        $file = APP_ROOT . '/config.php';
        $cfg = is_file($file) ? (require $file) : [];
    }
    return $cfg;
}

function is_installed()
{
    return is_file(APP_ROOT . '/config.php');
}

function make_pdo(array $c, $withDb = true)
{
    $dsn = 'mysql:host=' . $c['db_host'] . ';port=' . (int)($c['db_port'] ?? 3306);
    if ($withDb) {
        $dsn .= ';dbname=' . $c['db_name'];
    }
    $dsn .= ';charset=utf8mb4';
    $pdo = new PDO($dsn, $c['db_user'], $c['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    // One fixed time zone so every `updated_at` cursor is comparable.
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

function db()
{
    static $pdo = null;
    if ($pdo === null) {
        $pdo = make_pdo(app_config());
        ensure_schema($pdo);
    }
    return $pdo;
}

function uuid_v4()
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    $h = bin2hex($b);
    return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20, 12);
}

/** Deterministic UUID derived from a string (used for server-generated stock movements). */
function uuid_from($seed)
{
    $h = md5($seed);
    return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20, 12);
}

function json_out($data, $code = 200)
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}

function json_error($message, $code = 400, $error = 'error')
{
    json_out(['ok' => false, 'error' => $error, 'message' => $message], $code);
}

function request_body()
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function is_https()
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function start_session()
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $life = 60 * 60 * 24 * 30; // keep staff signed in for 30 days so offline devices can resume syncing
    ini_set('session.gc_maxlifetime', (string)$life);
    session_name('INVSESSID');
    session_set_cookie_params([
        'lifetime' => $life,
        'path' => '/',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function csrf_token()
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(24));
    }
    return $_SESSION['csrf'];
}

function public_user(array $u)
{
    return [
        'id' => (int)$u['id'],
        'username' => $u['username'],
        'full_name' => $u['full_name'],
        'role' => $u['role'],
    ];
}

function current_user()
{
    if (empty($_SESSION['uid'])) {
        return null;
    }
    $st = db()->prepare('SELECT id, username, full_name, role, active FROM users WHERE id = ?');
    $st->execute([(int)$_SESSION['uid']]);
    $u = $st->fetch();
    if (!$u || !(int)$u['active']) {
        return null;
    }
    return $u;
}

/** Requires a signed-in user (optionally with one of $roles) and, for POST, a valid CSRF token. */
function require_auth(array $roles = [])
{
    $u = current_user();
    if (!$u) {
        json_error('Please sign in again.', 401, 'auth');
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!$sent || !hash_equals(csrf_token(), $sent)) {
            json_error('Security token expired. Please refresh the page.', 403, 'csrf');
        }
    }
    if ($roles && !in_array($u['role'], $roles, true)) {
        json_error('You do not have permission to do that.', 403, 'forbidden');
    }
    return $u;
}

function require_installed_json()
{
    if (!is_installed()) {
        json_error('The system has not been installed yet.', 503, 'not_installed');
    }
}

set_exception_handler(function ($e) {
    error_log('[inventory] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    $msg = $e instanceof UserFacingException ? $e->getMessage() : 'Server error. Please try again.';
    echo json_encode(['ok' => false, 'error' => 'server', 'message' => $msg]);
});
