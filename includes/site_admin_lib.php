<?php
/**
 * Managing the public website: settings, image lists, image upload and enquiries.
 * Everything here takes a PDO and uses portable SQL, so it can be tested without MySQL.
 */
require_once __DIR__ . '/site_lib.php';

/** An error the person editing (or the visitor sending an enquiry) should be told about in plain words. */
class SiteInputError extends Exception
{
}

const SITE_MAX_UPLOAD_BYTES = 10485760;   // 10 MB
const SITE_MAX_PIXELS = 30000000;         // keeps GD's memory use sane
const SITE_MAX_WIDTH = 1600;

function site_clean_text($v, $max)
{
    $v = is_scalar($v) ? trim((string)$v) : '';
    $v = preg_replace('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', '', $v);
    return mb_substr($v, 0, $max);
}

function site_label($key)
{
    return ucfirst(str_replace('_', ' ', $key));
}

function site_truthy($v, $default = 1)
{
    if ($v === null) {
        return $default;
    }
    return in_array(strtolower((string)$v), ['1', 'true', 'on', 'yes'], true) ? 1 : 0;
}

/* ---------------------------------------------------------------- images */

function site_upload_dir()
{
    return APP_ROOT . '/' . SITE_UPLOAD_REL;
}

/** Validates, cleans and stores an image file. Returns its relative path, e.g. uploads/site/ab12....jpg */
function site_store_image_file($tmp)
{
    if (!is_file($tmp) || filesize($tmp) === 0) {
        throw new SiteInputError('The image was empty. Please choose it again.');
    }
    if (filesize($tmp) > SITE_MAX_UPLOAD_BYTES) {
        throw new SiteInputError('That image is larger than 10 MB. Choose a smaller photo.');
    }
    $info = @getimagesize($tmp);
    $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!$info || !isset($allowed[$info['mime']])) {
        throw new SiteInputError('Only JPG, PNG or WebP pictures can be used.');
    }
    $mime = $info['mime'];
    if (function_exists('finfo_open')) {
        $fi = finfo_open(FILEINFO_MIME_TYPE);
        $real = $fi ? finfo_file($fi, $tmp) : $mime;
        if ($fi) {
            finfo_close($fi);
        }
        if ($real !== $mime) {
            throw new SiteInputError('That file is not a valid picture.');
        }
    }
    if ($info[0] * $info[1] > SITE_MAX_PIXELS) {
        throw new SiteInputError('That picture has too many pixels. Choose a smaller one.');
    }

    $dir = site_upload_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new SiteInputError('The uploads folder cannot be created. Make the "uploads" folder writable for the web server.');
    }
    if (!is_writable($dir)) {
        throw new SiteInputError('The uploads folder is not writable. Make the "uploads/site" folder writable for the web server.');
    }
    $base = bin2hex(random_bytes(12));

    if (function_exists('imagecreatefromstring') && function_exists('imagejpeg')) {
        // Re-encode: strips anything hidden in the file, fixes phone-camera rotation and limits the size.
        $src = @imagecreatefromstring((string)file_get_contents($tmp));
        if (!$src) {
            throw new SiteInputError('That picture could not be read. Try a different one.');
        }
        if ($mime === 'image/jpeg' && function_exists('exif_read_data') && function_exists('imagerotate')) {
            $ex = @exif_read_data($tmp);
            $o = is_array($ex) ? (int)($ex['Orientation'] ?? 1) : 1;
            $angle = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
            if ($angle) {
                $rot = imagerotate($src, $angle, 0);
                if ($rot) {
                    imagedestroy($src);
                    $src = $rot;
                }
            }
        }
        $w = imagesx($src);
        $h = imagesy($src);
        $nw = min($w, SITE_MAX_WIDTH);
        $nh = (int)max(1, round($h * ($nw / $w)));
        $dst = imagecreatetruecolor($nw, $nh);
        imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
        imageinterlace($dst, true);
        $rel = SITE_UPLOAD_REL . '/' . $base . '.jpg';
        $ok = imagejpeg($dst, APP_ROOT . '/' . $rel, 82);
        imagedestroy($src);
        imagedestroy($dst);
        if (!$ok) {
            throw new SiteInputError('The picture could not be saved. Check that the uploads folder is writable.');
        }
    } else {
        $rel = SITE_UPLOAD_REL . '/' . $base . '.' . $allowed[$mime];
        if (!@copy($tmp, APP_ROOT . '/' . $rel)) {
            throw new SiteInputError('The picture could not be saved. Check that the uploads folder is writable.');
        }
    }
    @chmod(APP_ROOT . '/' . $rel, 0644);
    return $rel;
}

/** Entry point for $_FILES entries. Returns '' when no file was chosen. */
function site_upload_image(array $f)
{
    $err = $f['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($err === UPLOAD_ERR_NO_FILE) {
        return '';
    }
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
        throw new SiteInputError('That image is larger than the server allows (' . ini_get('upload_max_filesize') . '). Choose a smaller photo.');
    }
    if ($err !== UPLOAD_ERR_OK || empty($f['tmp_name']) || !is_uploaded_file($f['tmp_name'])) {
        throw new SiteInputError('The image did not upload. Please try again.');
    }
    return site_store_image_file($f['tmp_name']);
}

function site_delete_image($rel)
{
    $rel = site_image_path($rel);
    if ($rel !== '' && is_file(APP_ROOT . '/' . $rel)) {
        @unlink(APP_ROOT . '/' . $rel);
    }
}

/* ------------------------------------------------------------- settings */

function site_settings_all(PDO $pdo)
{
    $s = site_defaults();
    foreach ($pdo->query('SELECT k, v FROM site_settings')->fetchAll() as $row) {
        if (array_key_exists($row['k'], $s)) {
            $s[$row['k']] = (string)$row['v'];
        }
    }
    return $s;
}

function site_settings_save(PDO $pdo, array $in)
{
    $fields = site_fields();
    $clean = [];
    foreach ($in as $k => $v) {
        if (!isset($fields[$k])) {
            continue;
        }
        list($def, $max, $kind) = $fields[$k];
        $v = site_clean_text($v, $max);
        if ($kind === 'link' || $kind === 'social') {
            $ok = $kind === 'link' ? site_clean_link($v, $max) : site_clean_social($v);
            if ($v !== '' && $ok === '') {
                throw new SiteInputError(site_label($k) . ': that link is not allowed. Use a full https:// address' . ($kind === 'link' ? ', a #section, or a page address.' : '.'));
            }
            $v = $ok;
        } elseif ($kind === 'email') {
            if ($v !== '' && !filter_var($v, FILTER_VALIDATE_EMAIL)) {
                throw new SiteInputError('Email: that does not look like an email address.');
            }
        } elseif ($kind === 'digits') {
            $v = preg_replace('/\D+/', '', $v);
            if ($v === '') {
                $v = $def;
            }
        }
        $clean[$k] = $v;
    }
    if (isset($clean['whatsapp_number']) && $clean['whatsapp_number'] !== '') {
        $cc = $clean['country_code'] ?? site_settings_all($pdo)['country_code'];
        if (site_wa_digits($clean['whatsapp_number'], $cc) === '') {
            throw new SiteInputError('WhatsApp number: enter the full number with country code, for example 233241234567 or 0241234567.');
        }
    }
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('REPLACE INTO site_settings (k, v) VALUES (?, ?)');
        foreach ($clean as $k => $v) {
            $st->execute([$k, $v]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return site_settings_all($pdo);
}

/* ------------------------------------------------------------ item lists */

function site_list_cfg($type)
{
    $l = site_lists();
    if (!isset($l[$type])) {
        throw new SiteInputError('Unknown list.');
    }
    return $l[$type];
}

function site_item_list(PDO $pdo, $type)
{
    $cfg = site_list_cfg($type);
    $rows = $pdo->query('SELECT * FROM ' . $cfg['table'] . ' ORDER BY sort_order ASC, id ASC')->fetchAll();
    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['active'] = (int)$r['active'];
        $r['sort_order'] = (int)$r['sort_order'];
        if (isset($r['rating'])) {
            $r['rating'] = (int)$r['rating'];
        }
        if ($cfg['image_col']) {
            $r[$cfg['image_col']] = site_image_path($r[$cfg['image_col']]);
        }
    }
    unset($r);
    return $rows;
}

function site_item_get(PDO $pdo, $type, $id)
{
    $cfg = site_list_cfg($type);
    $st = $pdo->prepare('SELECT * FROM ' . $cfg['table'] . ' WHERE id = ?');
    $st->execute([(int)$id]);
    return $st->fetch() ?: null;
}

/**
 * Creates or updates an item. $file is an entry of $_FILES (or null). Returns the saved row.
 * A newly stored image is removed again if saving the row fails.
 */
function site_item_save(PDO $pdo, $type, array $post, $file = null, $removeImage = false)
{
    $cfg = site_list_cfg($type);
    $id = (int)($post['id'] ?? 0);
    $existing = $id ? site_item_get($pdo, $type, $id) : null;
    if ($id && !$existing) {
        throw new SiteInputError('That item no longer exists.');
    }

    $vals = [];
    foreach ($cfg['fields'] as $col => $spec) {
        list($kind, $max) = $spec;
        $v = array_key_exists($col, $post) ? $post[$col] : ($existing[$col] ?? ($kind === 'rating' ? 5 : ''));
        if ($kind === 'rating') {
            $vals[$col] = max(1, min(5, (int)$v ?: 5));
        } elseif ($kind === 'link') {
            $v = site_clean_text($v, $max);
            $ok = site_clean_link($v, $max);
            if ($v !== '' && $ok === '') {
                throw new SiteInputError('That button link is not allowed. Use a full https:// address, a #section, or a page address.');
            }
            $vals[$col] = $ok;
        } else {
            $vals[$col] = site_clean_text($v, $max);
        }
    }
    if ($type === 'testimonials' && ($vals['name'] === '' || $vals['quote'] === '')) {
        throw new SiteInputError('Enter the customer\'s name and what they said.');
    }
    if ($type === 'faq' && ($vals['question'] === '' || $vals['answer'] === '')) {
        throw new SiteInputError('Enter both the question and the answer.');
    }
    $active = site_truthy($post['active'] ?? null, $existing ? (int)$existing['active'] : 1);

    $imgCol = $cfg['image_col'];
    $newImage = '';
    if ($imgCol && $file && is_array($file)) {
        $newImage = site_upload_image($file);
    }
    if ($imgCol && $cfg['image_required'] && !$existing && $newImage === '') {
        throw new SiteInputError('Choose a picture first.');
    }

    try {
        if ($existing) {
            $set = [];
            $args = [];
            foreach ($vals as $col => $v) {
                $set[] = "$col = ?";
                $args[] = $v;
            }
            $set[] = 'active = ?';
            $args[] = $active;
            if ($imgCol && ($newImage !== '' || ($removeImage && !$cfg['image_required']))) {
                $set[] = "$imgCol = ?";
                $args[] = $newImage;
            }
            $args[] = $id;
            $pdo->prepare('UPDATE ' . $cfg['table'] . ' SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($args);
            if ($imgCol && ($newImage !== '' || ($removeImage && !$cfg['image_required']))) {
                site_delete_image($existing[$imgCol]);
            }
        } else {
            $next = (int)$pdo->query('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM ' . $cfg['table'])->fetchColumn();
            $cols = array_keys($vals);
            $args = array_values($vals);
            if ($imgCol) {
                $cols[] = $imgCol;
                $args[] = $newImage;
            }
            $cols[] = 'sort_order';
            $args[] = $next;
            $cols[] = 'active';
            $args[] = $active;
            $pdo->prepare('INSERT INTO ' . $cfg['table'] . ' (' . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')')->execute($args);
            $id = (int)$pdo->lastInsertId();
        }
    } catch (Throwable $e) {
        site_delete_image($newImage);
        throw $e;
    }
    $row = site_item_get($pdo, $type, $id);
    if ($imgCol) {
        $row[$imgCol] = site_image_path($row[$imgCol]);
    }
    return $row;
}

function site_item_delete(PDO $pdo, $type, $id)
{
    $cfg = site_list_cfg($type);
    $row = site_item_get($pdo, $type, $id);
    if (!$row) {
        return;
    }
    $pdo->prepare('DELETE FROM ' . $cfg['table'] . ' WHERE id = ?')->execute([(int)$id]);
    if ($cfg['image_col']) {
        site_delete_image($row[$cfg['image_col']]);
    }
}

/** Moves an item one place up or down by renumbering the whole list. */
function site_item_move(PDO $pdo, $type, $id, $dir)
{
    $cfg = site_list_cfg($type);
    $ids = array_map('intval', $pdo->query('SELECT id FROM ' . $cfg['table'] . ' ORDER BY sort_order ASC, id ASC')->fetchAll(PDO::FETCH_COLUMN));
    $i = array_search((int)$id, $ids, true);
    if ($i === false) {
        return;
    }
    $j = $dir === 'up' ? $i - 1 : $i + 1;
    if ($j < 0 || $j >= count($ids)) {
        return;
    }
    $tmp = $ids[$i];
    $ids[$i] = $ids[$j];
    $ids[$j] = $tmp;
    $st = $pdo->prepare('UPDATE ' . $cfg['table'] . ' SET sort_order = ? WHERE id = ?');
    foreach ($ids as $pos => $rowId) {
        $st->execute([$pos + 1, $rowId]);
    }
}

/** Adds the suggested questions that are not there yet. Returns how many were added. */
function site_faq_seed(PDO $pdo)
{
    $have = [];
    foreach ($pdo->query('SELECT question FROM site_faq')->fetchAll(PDO::FETCH_COLUMN) as $q) {
        $have[mb_strtolower($q)] = true;
    }
    $n = 0;
    foreach (site_suggested_faq() as $qa) {
        if (isset($have[mb_strtolower($qa[0])])) {
            continue;
        }
        site_item_save($pdo, 'faq', ['question' => $qa[0], 'answer' => $qa[1]]);
        $n++;
    }
    return $n;
}

/* ------------------------------------------------------------- enquiries */

const SITE_ENQUIRY_STATUSES = ['new', 'contacted', 'closed'];
const SITE_ENQUIRY_LIMIT_PER_HOUR = 5;

/** Stores a visitor's enquiry. Returns the id, or 0 for a silently ignored bot. */
function site_enquiry_create(PDO $pdo, array $in, $ip)
{
    if (!empty($in['website'])) { // hidden field only bots fill in
        return 0;
    }
    $name = site_clean_text($in['name'] ?? '', 100);
    $phone = trim(preg_replace('/[^0-9+()\- ]/', '', (string)($in['phone'] ?? '')));
    $email = site_clean_text($in['email'] ?? '', 150);
    $type = site_clean_text($in['business_type'] ?? '', 80);
    $msg = site_clean_text($in['message'] ?? '', 1500);
    if ($name === '') {
        throw new SiteInputError('Please enter your name.');
    }
    if ($phone === '' && $email === '') {
        throw new SiteInputError('Please enter a phone number or an email address so we can reply.');
    }
    if ($phone !== '' && (strlen(preg_replace('/\D+/', '', $phone)) < 6 || strlen($phone) > 30)) {
        throw new SiteInputError('That phone number does not look right.');
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new SiteInputError('That email address does not look right.');
    }
    $since = gmdate('Y-m-d H:i:s', time() - 3600);
    $st = $pdo->prepare('SELECT COUNT(*) FROM site_enquiries WHERE ip = ? AND created_at > ?');
    $st->execute([(string)$ip, $since]);
    if ((int)$st->fetchColumn() >= SITE_ENQUIRY_LIMIT_PER_HOUR) {
        throw new SiteInputError('You have sent several enquiries already. Please use WhatsApp or try again later.');
    }
    $pdo->prepare('INSERT INTO site_enquiries (name, phone, email, business_type, message, status, ip, created_at) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$name, $phone, $email, $type, $msg, 'new', mb_substr((string)$ip, 0, 45), gmdate('Y-m-d H:i:s')]);
    return (int)$pdo->lastInsertId();
}

function site_enquiry_new_count(PDO $pdo)
{
    return (int)$pdo->query("SELECT COUNT(*) FROM site_enquiries WHERE status = 'new'")->fetchColumn();
}

function site_enquiry_list(PDO $pdo, $status = '', $offset = 0, $limit = 100)
{
    $where = '';
    $args = [];
    if (in_array($status, SITE_ENQUIRY_STATUSES, true)) {
        $where = ' WHERE status = ?';
        $args[] = $status;
    }
    $st = $pdo->prepare('SELECT COUNT(*) FROM site_enquiries' . $where);
    $st->execute($args);
    $total = (int)$st->fetchColumn();
    $st = $pdo->prepare('SELECT * FROM site_enquiries' . $where . ' ORDER BY id DESC LIMIT ' . (int)$limit . ' OFFSET ' . (int)$offset);
    $st->execute($args);
    $rows = $st->fetchAll();
    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        unset($r['ip']);
    }
    unset($r);
    return ['rows' => $rows, 'total' => $total];
}

function site_enquiry_set_status(PDO $pdo, $id, $status)
{
    if (!in_array($status, SITE_ENQUIRY_STATUSES, true)) {
        throw new SiteInputError('Unknown status.');
    }
    $pdo->prepare('UPDATE site_enquiries SET status = ? WHERE id = ?')->execute([$status, (int)$id]);
}

function site_enquiry_delete(PDO $pdo, $id)
{
    $pdo->prepare('DELETE FROM site_enquiries WHERE id = ?')->execute([(int)$id]);
}
