<?php
// One endpoint for both directions: push queued operations, then pull what changed.
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/sync_lib.php';
require_installed_json();
start_session();
$user = require_auth();
session_write_close(); // do not hold the session lock while syncing

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_error('POST required.', 405);
}

$in = request_body();
$ops = (isset($in['ops']) && is_array($in['ops'])) ? array_slice($in['ops'], 0, 100) : [];
$cursors = (isset($in['cursors']) && is_array($in['cursors'])) ? $in['cursors'] : [];
$pdo = db();

$results = [];
foreach ($ops as $op) {
    if (!is_array($op) || !isset($op['id'])) {
        continue;
    }
    $id = (string)$op['id'];
    try {
        $pdo->beginTransaction();
        sync_apply_op($pdo, $user, $op);
        $pdo->commit();
        $results[$id] = ['ok' => true];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (sync_is_permanent($e)) {
            $msg = $e instanceof SyncReject ? $e->getMessage() : 'The server could not store this record';
            $results[$id] = ['ok' => false, 'permanent' => true, 'error' => $msg];
            continue;
        }
        error_log('[inventory sync] ' . $e->getMessage());
        $results[$id] = ['ok' => false, 'permanent' => false, 'error' => 'Temporary server problem'];
        break; // keep the remaining operations queued so order is preserved
    }
}

$changes = [];
foreach (sync_entities() as $name => $cfg) {
    if (!in_array($user['role'], $cfg['pull_roles'], true)) {
        continue;
    }
    $since = isset($cursors[$name]) ? $cursors[$name] : null;
    $changes[$name] = sync_pull($pdo, $name, $cfg, $since);
}

json_out([
    'ok' => true,
    'results' => (object)$results,
    'changes' => $changes,
    'server_time' => gmdate('c'),
    'user' => public_user($user),
]);
