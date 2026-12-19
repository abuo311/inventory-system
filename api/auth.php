<?php
require __DIR__ . '/../includes/bootstrap.php';
require_installed_json();

$action = $_GET['action'] ?? '';

// Lightweight connectivity check used by the app to tell "really online" from "wifi without internet".
if ($action === 'ping') {
    json_out(['ok' => true, 'time' => gmdate('c')]);
}

start_session();

switch ($action) {
    case 'login':
        $in = request_body();
        $username = trim((string)($in['username'] ?? ''));
        $password = (string)($in['password'] ?? '');
        if ($username === '' || $password === '') {
            json_error('Enter your username and password.', 422);
        }
        $fails = (int)($_SESSION['login_fails'] ?? 0);
        if ($fails >= 5) {
            sleep(2); // slow down guessing
        }
        $st = db()->prepare('SELECT * FROM users WHERE username = ? AND active = 1');
        $st->execute([$username]);
        $u = $st->fetch();
        if (!$u || !password_verify($password, $u['password_hash'])) {
            $_SESSION['login_fails'] = $fails + 1;
            usleep(400000);
            json_error('Wrong username or password.', 401, 'bad_login');
        }
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$u['id'];
        $_SESSION['login_fails'] = 0;
        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
                ->execute([password_hash($password, PASSWORD_DEFAULT), $u['id']]);
        }
        json_out(['ok' => true, 'user' => public_user($u), 'csrf' => csrf_token()]);
        break;

    case 'me':
        $u = current_user();
        if (!$u) {
            json_error('Not signed in.', 401, 'auth');
        }
        json_out(['ok' => true, 'user' => public_user($u), 'csrf' => csrf_token()]);
        break;

    case 'logout':
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
        json_out(['ok' => true]);
        break;

    case 'change_password':
        $u = require_auth();
        $in = request_body();
        $old = (string)($in['old_password'] ?? '');
        $new = (string)($in['new_password'] ?? '');
        if (strlen($new) < 6) {
            json_error('The new password must be at least 6 characters.', 422);
        }
        $st = db()->prepare('SELECT password_hash FROM users WHERE id = ?');
        $st->execute([$u['id']]);
        $row = $st->fetch();
        if (!$row || !password_verify($old, $row['password_hash'])) {
            json_error('Your current password is not correct.', 422);
        }
        db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($new, PASSWORD_DEFAULT), $u['id']]);
        json_out(['ok' => true]);
        break;

    default:
        json_error('Unknown action.', 404);
}
