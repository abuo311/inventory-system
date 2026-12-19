<?php
// Staff account management (admin only, online only).
require __DIR__ . '/../includes/bootstrap.php';
require_installed_json();
start_session();
$me = require_auth(['admin']);
$pdo = db();
$action = $_GET['action'] ?? 'list';

function active_admin_count(PDO $pdo, $exceptId = 0)
{
    $st = $pdo->prepare("SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id <> ?");
    $st->execute([(int)$exceptId]);
    return (int)$st->fetchColumn();
}

function valid_role($r)
{
    return in_array($r, ['admin', 'manager', 'cashier'], true);
}

if ($action === 'list') {
    $rows = $pdo->query('SELECT id, username, full_name, role, active, created_at FROM users ORDER BY full_name')->fetchAll();
    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['active'] = (int)$r['active'];
    }
    json_out(['ok' => true, 'users' => $rows]);
}

$in = request_body();

if ($action === 'create') {
    $username = strtolower(trim((string)($in['username'] ?? '')));
    $name = trim((string)($in['full_name'] ?? ''));
    $role = (string)($in['role'] ?? 'cashier');
    $pass = (string)($in['password'] ?? '');
    if (!preg_match('/^[a-z0-9._-]{3,50}$/', $username)) {
        json_error('Username: 3-50 letters, numbers, dot, dash or underscore.', 422);
    }
    if ($name === '' || !valid_role($role)) {
        json_error('Enter a name and choose a role.', 422);
    }
    if (strlen($pass) < 6) {
        json_error('Password must be at least 6 characters.', 422);
    }
    $st = $pdo->prepare('SELECT 1 FROM users WHERE username = ?');
    $st->execute([$username]);
    if ($st->fetch()) {
        json_error('That username is already taken.', 422);
    }
    $pdo->prepare('INSERT INTO users (username, full_name, role, password_hash) VALUES (?,?,?,?)')
        ->execute([$username, $name, $role, password_hash($pass, PASSWORD_DEFAULT)]);
    json_out(['ok' => true]);
}

if ($action === 'update') {
    $id = (int)($in['id'] ?? 0);
    $st = $pdo->prepare('SELECT * FROM users WHERE id = ?');
    $st->execute([$id]);
    $u = $st->fetch();
    if (!$u) {
        json_error('User not found.', 404);
    }
    $name = trim((string)($in['full_name'] ?? $u['full_name']));
    $role = (string)($in['role'] ?? $u['role']);
    $active = isset($in['active']) ? ((int)(bool)$in['active']) : (int)$u['active'];
    if ($name === '' || !valid_role($role)) {
        json_error('Enter a name and choose a role.', 422);
    }
    // Never lock everyone out: at least one other active admin must remain.
    $staysAdmin = ($role === 'admin' && $active === 1);
    if (!$staysAdmin && $u['role'] === 'admin' && active_admin_count($pdo, $id) < 1) {
        json_error('There must be at least one active administrator.', 422);
    }
    $pass = (string)($in['password'] ?? '');
    if ($pass !== '') {
        if (strlen($pass) < 6) {
            json_error('Password must be at least 6 characters.', 422);
        }
        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($pass, PASSWORD_DEFAULT), $id]);
    }
    $pdo->prepare('UPDATE users SET full_name = ?, role = ?, active = ? WHERE id = ?')
        ->execute([$name, $role, $active, $id]);
    json_out(['ok' => true]);
}

json_error('Unknown action.', 404);
