<?php
/**
 * Sync engine (server side).
 *
 * Devices push a queue of operations (made while offline or online) and pull everything
 * that changed since their last cursor. See sql/schema.sql for the data-model notes.
 *
 * Column type codes used below:
 *   s<N> string (trimmed, cut to N chars)   n decimal number   i integer   b flag (0/1)
 *   d date or NULL   D date (defaults to today)   t local date-time   u uuid or NULL
 */

class SyncReject extends Exception
{
}

const SYNC_PAGE_SIZE = 500;
const SYNC_PRODUCT_PAGE_SIZE = 100; // products can carry a photo, so send fewer per page
const SYNC_MOVEMENT_TYPES = ['opening', 'purchase', 'adjustment', 'waste', 'return', 'count'];
const SYNC_PAYMENT_METHODS = ['cash', 'card', 'momo', 'credit'];

function sync_entities()
{
    $contact = ['name' => 's150', 'phone' => 's40', 'email' => 's150', 'address' => 's300', 'notes' => 's500'];
    return [
        'settings' => [
            'table' => 'settings', 'kind' => 'plain',
            'cols' => ['value' => 's200000'],
            'num' => [], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
        'categories' => [
            'table' => 'categories', 'kind' => 'plain',
            'cols' => ['name' => 's120', 'sort_order' => 'i'],
            'num' => [], 'int' => ['sort_order', 'deleted'], 'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
        'products' => [
            'table' => 'products', 'kind' => 'plain',
            'cols' => [
                'sku' => 's60', 'barcode' => 's60', 'name' => 's200', 'description' => 's500',
                'category_uuid' => 'u', 'unit' => 's30', 'cost_price' => 'n', 'sell_price' => 'n',
                'reorder_level' => 'n', 'track_stock' => 'b', 'expiry_date' => 'd', 'batch_no' => 's60',
                'requires_rx' => 'b', 'extra' => 's20000', 'image' => 'g', 'active' => 'b',
            ],
            'num' => ['cost_price', 'sell_price', 'stock_qty', 'reorder_level'],
            'int' => ['track_stock', 'requires_rx', 'active', 'deleted'],
            'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
        'customers' => [
            'table' => 'customers', 'kind' => 'plain',
            'cols' => $contact,
            'num' => ['credit_balance'], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
        'suppliers' => [
            'table' => 'suppliers', 'kind' => 'plain',
            'cols' => $contact,
            'num' => [], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager'],
        ],
        'expenses' => [
            'table' => 'expenses', 'kind' => 'plain',
            'cols' => ['expense_date' => 'D', 'category' => 's80', 'description' => 's300', 'amount' => 'n', 'user_name' => 's100'],
            'num' => ['amount'], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager'],
        ],
        'sales' => [
            'table' => 'sales', 'kind' => 'sale', 'cols' => [],
            'num' => ['subtotal', 'discount', 'tax', 'total', 'paid'], 'int' => ['rx_verified', 'deleted', 'user_id'],
            'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
        'stock_movements' => [
            'table' => 'stock_movements', 'kind' => 'movement', 'cols' => [],
            'num' => ['qty_change'], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager'],
        ],
        'customer_payments' => [
            'table' => 'customer_payments', 'kind' => 'payment', 'cols' => [],
            'num' => ['amount'], 'int' => ['deleted'], 'pull_roles' => ['admin', 'manager', 'cashier'],
        ],
    ];
}

function sync_can($role, $entity, $action)
{
    if ($role === 'admin') {
        return true;
    }
    if ($entity === 'settings') {
        return false;
    }
    if ($role === 'manager') {
        return true;
    }
    // Cashiers: record sales, customers and customer payments only.
    $allowed = ['sales' => ['upsert'], 'customers' => ['upsert'], 'customer_payments' => ['upsert']];
    return isset($allowed[$entity]) && in_array($action, $allowed[$entity], true);
}

function sync_cast($v, $type)
{
    $k = $type[0];
    $len = (int)substr($type, 1);
    switch ($k) {
        case 's':
            $s = is_scalar($v) ? trim((string)$v) : '';
            return $len > 0 ? mb_substr($s, 0, $len) : $s;
        case 'n':
            if (!is_numeric($v)) {
                return 0;
            }
            if (abs((float)$v) > 1e11) {
                throw new SyncReject('Number is too large');
            }
            return (float)$v;
        case 'i':
            return is_numeric($v) ? (int)$v : 0;
        case 'b':
            return ($v === true || $v === 1 || $v === '1' || $v === 'true') ? 1 : 0;
        case 'd':
        case 'D':
            if (is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}/', $v)) {
                return substr($v, 0, 10);
            }
            return $k === 'D' ? gmdate('Y-m-d') : null;
        case 't':
            if (is_string($v) && preg_match('/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/', $v, $m)) {
                return $m[1] . ' ' . $m[2] . (isset($m[3]) && $m[3] !== '' ? $m[3] : ':00');
            }
            return gmdate('Y-m-d H:i:s');
        case 'g': // product photo: a small JPEG/PNG/WebP data URL, or empty
            if (is_string($v) && strlen($v) <= 300000
                && preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$#', $v)) {
                return $v;
            }
            return '';
        case 'u':
            if (is_string($v) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $v)) {
                return strtolower($v);
            }
            return null;
    }
    return null;
}

function sync_apply_stock(PDO $pdo, $productUuid, $delta)
{
    if (!$productUuid || $delta == 0) {
        return;
    }
    $pdo->prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE uuid = ?')->execute([$delta, $productUuid]);
}

function sync_apply_credit(PDO $pdo, $customerUuid, $delta)
{
    if (!$customerUuid || $delta == 0) {
        return;
    }
    $pdo->prepare('UPDATE customers SET credit_balance = credit_balance + ? WHERE uuid = ?')->execute([$delta, $customerUuid]);
}

/** Inserts a stock movement once. Returns true only the first time (so stock is never applied twice). */
function sync_insert_movement(PDO $pdo, $uuid, $product, $qty, $type, $ref, $note, $userName, $movedAt)
{
    $st = $pdo->prepare(
        'INSERT IGNORE INTO stock_movements (uuid, product_uuid, qty_change, type, ref, note, user_name, moved_at)
         VALUES (?,?,?,?,?,?,?,?)'
    );
    $st->execute([$uuid, $product, $qty, $type, $ref, $note, $userName, $movedAt]);
    return $st->rowCount() > 0;
}

function sync_apply_op(PDO $pdo, array $user, array $op)
{
    $entities = sync_entities();
    $entity = (string)($op['entity'] ?? '');
    $action = (($op['action'] ?? 'upsert') === 'delete') ? 'delete' : 'upsert';
    $uuid = (string)($op['uuid'] ?? '');
    $data = (isset($op['data']) && is_array($op['data'])) ? $op['data'] : [];

    if (!isset($entities[$entity])) {
        throw new SyncReject('Unknown data type "' . $entity . '"');
    }
    $cfg = $entities[$entity];
    $idPattern = $entity === 'settings'
        ? '/^[a-z0-9_]{1,64}$/'
        : '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';
    if (!preg_match($idPattern, $uuid)) {
        throw new SyncReject('Invalid record id');
    }
    $uuid = strtolower($uuid);
    if (!sync_can($user['role'], $entity, $action)) {
        throw new SyncReject('Your role is not allowed to change ' . str_replace('_', ' ', $entity));
    }

    switch ($cfg['kind']) {
        case 'plain':
            sync_plain($pdo, $cfg, $uuid, $data, $action);
            break;
        case 'sale':
            if ($action === 'delete') {
                throw new SyncReject('Sales cannot be deleted; void them instead');
            }
            sync_sale($pdo, $user, $uuid, $data);
            break;
        case 'movement':
            if ($action === 'delete') {
                throw new SyncReject('Stock history cannot be deleted');
            }
            sync_movement($pdo, $user, $uuid, $data);
            break;
        case 'payment':
            if ($action === 'delete') {
                throw new SyncReject('Payments cannot be deleted');
            }
            sync_payment($pdo, $user, $uuid, $data);
            break;
    }
}

function sync_plain(PDO $pdo, array $cfg, $uuid, array $data, $action)
{
    $table = $cfg['table'];
    if ($action === 'delete') {
        $pdo->prepare("UPDATE `$table` SET deleted = 1 WHERE uuid = ?")->execute([$uuid]);
        return;
    }
    if ($table === 'settings' && $uuid === 'logo' && isset($data['value']) && $data['value'] !== '') {
        // The shop logo is shown on pages and receipts, so only a real picture is accepted.
        if (!preg_match('#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$#', (string)$data['value']) || strlen((string)$data['value']) > 200000) {
            throw new SyncReject('The logo must be a PNG, JPG or WebP picture under about 150 KB');
        }
    }
    $vals = ['uuid' => $uuid, 'deleted' => 0];
    foreach ($cfg['cols'] as $col => $type) {
        if (array_key_exists($col, $data)) {
            $vals[$col] = sync_cast($data[$col], $type);
        }
    }
    $fields = array_keys($vals);
    $quoted = array_map(function ($f) {
        return "`$f`";
    }, $fields);
    $updates = [];
    foreach ($fields as $f) {
        if ($f !== 'uuid') {
            $updates[] = "`$f` = VALUES(`$f`)";
        }
    }
    $sql = "INSERT INTO `$table` (" . implode(',', $quoted) . ') VALUES (' . implode(',', array_fill(0, count($fields), '?')) . ') '
        . 'ON DUPLICATE KEY UPDATE ' . implode(', ', $updates);
    $pdo->prepare($sql)->execute(array_values($vals));
}

function sync_sale(PDO $pdo, array $user, $uuid, array $data)
{
    $st = $pdo->prepare('SELECT status, customer_uuid, total, paid FROM sales WHERE uuid = ? FOR UPDATE');
    $st->execute([$uuid]);
    $cur = $st->fetch();
    $wantsVoid = (($data['status'] ?? 'completed') === 'void');
    $canVoid = in_array($user['role'], ['admin', 'manager'], true);
    $voidReason = mb_substr(trim((string)($data['void_reason'] ?? '')), 0, 300);

    if ($cur) {
        if ($cur['status'] === 'completed' && $wantsVoid) {
            if (!$canVoid) {
                throw new SyncReject('Only a manager or administrator can void a sale');
            }
            sync_void_sale($pdo, $uuid, $cur, $voidReason, $user);
        }
        return; // already stored: repeated pushes are harmless
    }

    $items = (isset($data['items']) && is_array($data['items'])) ? $data['items'] : [];
    if (count($items) < 1 || count($items) > 300) {
        throw new SyncReject('A sale needs between 1 and 300 items');
    }
    $method = (string)($data['payment_method'] ?? 'cash');
    if (!in_array($method, SYNC_PAYMENT_METHODS, true)) {
        $method = 'cash';
    }
    $saleTime = sync_cast($data['sale_time'] ?? null, 't');
    $customer = sync_cast($data['customer_uuid'] ?? null, 'u');
    $userName = sync_cast($data['user_name'] ?? '', 's100');
    if ($userName === '') {
        $userName = $user['full_name'];
    }
    $total = sync_cast($data['total'] ?? 0, 'n');
    $paid = sync_cast($data['paid'] ?? 0, 'n');

    $pdo->prepare(
        'INSERT INTO sales (uuid, receipt_no, sale_time, customer_uuid, user_id, user_name, table_no, subtotal, discount, tax,
                            total, paid, payment_method, status, rx_verified, note, device_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )->execute([
        $uuid,
        sync_cast($data['receipt_no'] ?? '', 's40'),
        $saleTime,
        $customer,
        (int)$user['id'],
        $userName,
        sync_cast($data['table_no'] ?? '', 's30'),
        sync_cast($data['subtotal'] ?? 0, 'n'),
        sync_cast($data['discount'] ?? 0, 'n'),
        sync_cast($data['tax'] ?? 0, 'n'),
        $total,
        $paid,
        $method,
        'completed',
        sync_cast($data['rx_verified'] ?? 0, 'b'),
        sync_cast($data['note'] ?? '', 's500'),
        sync_cast($data['device_id'] ?? '', 's40'),
    ]);

    $ins = $pdo->prepare(
        'INSERT INTO sale_items (uuid, sale_uuid, product_uuid, name, qty, unit_price, cost_price, line_total, track_stock)
         VALUES (?,?,?,?,?,?,?,?,?)'
    );
    foreach ($items as $it) {
        if (!is_array($it)) {
            throw new SyncReject('Bad sale item');
        }
        $itemUuid = sync_cast($it['uuid'] ?? '', 'u');
        if (!$itemUuid) {
            throw new SyncReject('Sale item is missing an id');
        }
        $product = sync_cast($it['product_uuid'] ?? '', 'u');
        $qty = sync_cast($it['qty'] ?? 0, 'n');
        $track = sync_cast($it['track_stock'] ?? 0, 'b');
        $ins->execute([
            $itemUuid, $uuid, $product, sync_cast($it['name'] ?? '', 's200'), $qty,
            sync_cast($it['unit_price'] ?? 0, 'n'), sync_cast($it['cost_price'] ?? 0, 'n'),
            sync_cast($it['line_total'] ?? 0, 'n'), $track,
        ]);
        if ($track && $product && $qty != 0) {
            $isNew = sync_insert_movement(
                $pdo, uuid_from('sale-' . $itemUuid), $product, -$qty, 'sale', $uuid,
                'Sale ' . sync_cast($data['receipt_no'] ?? '', 's40'), $userName, $saleTime
            );
            if ($isNew) {
                sync_apply_stock($pdo, $product, -$qty);
            }
        }
    }
    $due = round($total - $paid, 2);
    if ($due > 0 && $customer) {
        sync_apply_credit($pdo, $customer, $due);
    }

    if ($wantsVoid && $canVoid) { // created and voided while offline
        $row = ['status' => 'completed', 'customer_uuid' => $customer, 'total' => $total, 'paid' => $paid];
        sync_void_sale($pdo, $uuid, $row, $voidReason, $user);
    }
}

function sync_void_sale(PDO $pdo, $uuid, array $sale, $reason, array $user)
{
    $st = $pdo->prepare('SELECT uuid, product_uuid, qty, track_stock FROM sale_items WHERE sale_uuid = ?');
    $st->execute([$uuid]);
    foreach ($st->fetchAll() as $it) {
        if ((int)$it['track_stock'] && $it['product_uuid'] && (float)$it['qty'] != 0) {
            $isNew = sync_insert_movement(
                $pdo, uuid_from('void-' . $it['uuid']), $it['product_uuid'], (float)$it['qty'], 'return', $uuid,
                'Sale voided', $user['full_name'], gmdate('Y-m-d H:i:s')
            );
            if ($isNew) {
                sync_apply_stock($pdo, $it['product_uuid'], (float)$it['qty']);
            }
        }
    }
    $due = round((float)$sale['total'] - (float)$sale['paid'], 2);
    if ($due > 0 && !empty($sale['customer_uuid'])) {
        sync_apply_credit($pdo, $sale['customer_uuid'], -$due);
    }
    $pdo->prepare("UPDATE sales SET status = 'void', void_reason = ? WHERE uuid = ?")->execute([$reason, $uuid]);
}

function sync_movement(PDO $pdo, array $user, $uuid, array $data)
{
    $product = sync_cast($data['product_uuid'] ?? '', 'u');
    if (!$product) {
        throw new SyncReject('Stock movement is missing its product');
    }
    $type = (string)($data['type'] ?? 'adjustment');
    if (!in_array($type, SYNC_MOVEMENT_TYPES, true)) {
        throw new SyncReject('Unknown stock movement type');
    }
    $qty = sync_cast($data['qty_change'] ?? 0, 'n');
    $userName = sync_cast($data['user_name'] ?? '', 's100') ?: $user['full_name'];
    $isNew = sync_insert_movement(
        $pdo, $uuid, $product, $qty, $type, sync_cast($data['ref'] ?? '', 's64'),
        sync_cast($data['note'] ?? '', 's500'), $userName, sync_cast($data['moved_at'] ?? null, 't')
    );
    if ($isNew) {
        sync_apply_stock($pdo, $product, $qty);
    }
}

function sync_payment(PDO $pdo, array $user, $uuid, array $data)
{
    $customer = sync_cast($data['customer_uuid'] ?? '', 'u');
    $amount = sync_cast($data['amount'] ?? 0, 'n');
    if (!$customer || $amount <= 0) {
        throw new SyncReject('Payment needs a customer and an amount above zero');
    }
    $method = (string)($data['method'] ?? 'cash');
    if (!in_array($method, SYNC_PAYMENT_METHODS, true) || $method === 'credit') {
        $method = 'cash';
    }
    $st = $pdo->prepare(
        'INSERT IGNORE INTO customer_payments (uuid, customer_uuid, amount, method, note, user_name, paid_at)
         VALUES (?,?,?,?,?,?,?)'
    );
    $st->execute([
        $uuid, $customer, $amount, $method, sync_cast($data['note'] ?? '', 's300'),
        sync_cast($data['user_name'] ?? '', 's100') ?: $user['full_name'], sync_cast($data['paid_at'] ?? null, 't'),
    ]);
    if ($st->rowCount() > 0) {
        sync_apply_credit($pdo, $customer, -$amount);
    }
}

/** PDO errors in classes 22 (bad data) and 23 (constraint) will never succeed on retry. */
function sync_is_permanent(Throwable $e)
{
    if ($e instanceof SyncReject) {
        return true;
    }
    if ($e instanceof PDOException) {
        $state = (string)$e->getCode();
        return strpos($state, '22') === 0 || strpos($state, '23') === 0;
    }
    return false;
}

function sync_normalize(array $row, array $cfg)
{
    foreach ($cfg['num'] as $c) {
        if (array_key_exists($c, $row)) {
            $row[$c] = (float)$row[$c];
        }
    }
    foreach ($cfg['int'] as $c) {
        if (array_key_exists($c, $row) && $row[$c] !== null) {
            $row[$c] = (int)$row[$c];
        }
    }
    return $row;
}

function sync_pull(PDO $pdo, $entity, array $cfg, $since)
{
    $table = $cfg['table'];
    if (!is_string($since) || !preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/', $since)) {
        $since = '1970-01-01 00:00:01.000000';
    }
    $limit = $entity === 'products' ? SYNC_PRODUCT_PAGE_SIZE : SYNC_PAGE_SIZE;
    // `>=` (not `>`) so rows sharing the cursor's timestamp are never skipped; devices apply rows idempotently.
    $st = $pdo->prepare(
        "SELECT * FROM `$table` WHERE updated_at >= ? ORDER BY updated_at ASC, uuid ASC LIMIT " . ($limit + 1)
    );
    $st->execute([$since]);
    $rows = $st->fetchAll();
    $more = count($rows) > $limit;
    if ($more) {
        $rows = array_slice($rows, 0, $limit);
    }
    $cursor = $rows ? $rows[count($rows) - 1]['updated_at'] : $since;

    if ($entity === 'sales' && $rows) {
        $ids = array_column($rows, 'uuid');
        $in = implode(',', array_fill(0, count($ids), '?'));
        $its = $pdo->prepare("SELECT * FROM sale_items WHERE sale_uuid IN ($in)");
        $its->execute($ids);
        $bySale = [];
        foreach ($its->fetchAll() as $it) {
            $it['qty'] = (float)$it['qty'];
            $it['unit_price'] = (float)$it['unit_price'];
            $it['cost_price'] = (float)$it['cost_price'];
            $it['line_total'] = (float)$it['line_total'];
            $it['track_stock'] = (int)$it['track_stock'];
            $bySale[$it['sale_uuid']][] = $it;
        }
        foreach ($rows as &$r) {
            $r['items'] = $bySale[$r['uuid']] ?? [];
        }
        unset($r);
    }
    foreach ($rows as &$r) {
        $r = sync_normalize($r, $cfg);
    }
    unset($r);
    return ['rows' => $rows, 'cursor' => $cursor, 'more' => $more];
}
