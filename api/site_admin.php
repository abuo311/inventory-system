<?php
// Website management (administrators only, online only).
require __DIR__ . '/../includes/bootstrap.php';
require __DIR__ . '/../includes/site_admin_lib.php';
require_installed_json();
start_session();
$me = require_auth(['admin']);
session_write_close();
$pdo = db();
$action = $_GET['action'] ?? 'all';
$type = (string)($_GET['type'] ?? '');

/** Multipart forms (image uploads) arrive in $_POST, everything else as JSON. */
function site_input()
{
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/') === 0) {
        return $_POST;
    }
    return request_body();
}

try {
    switch ($action) {
        case 'all':
            $out = ['ok' => true, 'settings' => site_settings_all($pdo), 'new_enquiries' => site_enquiry_new_count($pdo)];
            foreach (array_keys(site_lists()) as $t) {
                $out[$t] = site_item_list($pdo, $t);
            }
            json_out($out);
            break;

        case 'counts':
            json_out(['ok' => true, 'new_enquiries' => site_enquiry_new_count($pdo)]);
            break;

        case 'save_settings':
            $in = request_body();
            json_out(['ok' => true, 'settings' => site_settings_save($pdo, is_array($in['settings'] ?? null) ? $in['settings'] : [])]);
            break;

        case 'item_save':
            $in = site_input();
            $file = isset($_FILES['image']) ? $_FILES['image'] : null;
            $row = site_item_save($pdo, $type, $in, $file, !empty($in['remove_image']));
            json_out(['ok' => true, 'item' => $row]);
            break;

        case 'item_delete':
            $in = request_body();
            site_item_delete($pdo, $type, (int)($in['id'] ?? 0));
            json_out(['ok' => true]);
            break;

        case 'item_move':
            $in = request_body();
            site_item_move($pdo, $type, (int)($in['id'] ?? 0), ($in['dir'] ?? '') === 'up' ? 'up' : 'down');
            json_out(['ok' => true, 'items' => site_item_list($pdo, $type)]);
            break;

        case 'faq_seed':
            $n = site_faq_seed($pdo);
            json_out(['ok' => true, 'added' => $n, 'items' => site_item_list($pdo, 'faq')]);
            break;

        case 'enquiries':
            $page = max(0, (int)($_GET['page'] ?? 0));
            $r = site_enquiry_list($pdo, (string)($_GET['status'] ?? ''), $page * 100, 100);
            json_out(['ok' => true, 'rows' => $r['rows'], 'total' => $r['total'], 'new_enquiries' => site_enquiry_new_count($pdo)]);
            break;

        case 'enquiry_status':
            $in = request_body();
            site_enquiry_set_status($pdo, (int)($in['id'] ?? 0), (string)($in['status'] ?? ''));
            json_out(['ok' => true, 'new_enquiries' => site_enquiry_new_count($pdo)]);
            break;

        case 'enquiry_delete':
            $in = request_body();
            site_enquiry_delete($pdo, (int)($in['id'] ?? 0));
            json_out(['ok' => true, 'new_enquiries' => site_enquiry_new_count($pdo)]);
            break;

        default:
            json_error('Unknown action.', 404);
    }
} catch (SiteInputError $e) {
    json_error($e->getMessage(), 422, 'invalid');
}
