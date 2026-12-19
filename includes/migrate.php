<?php
/**
 * Automatic database upgrades for installs made with an older version.
 * Runs once per request (one cheap query when already up to date) and is safe to run repeatedly.
 *
 * Versions:
 *   1  original schema
 *   2  products.image (product photos)
 *   3  website management tables (slides, gallery, testimonials, FAQ, enquiries, settings)
 */
const SCHEMA_VERSION = 3;

class UserFacingException extends RuntimeException
{
}

function column_exists(PDO $pdo, $table, $column)
{
    // information_schema accepts placeholders (SHOW COLUMNS ... LIKE ? does not).
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $st->execute([$table, $column]);
    return (int)$st->fetchColumn() > 0;
}

function ensure_schema(PDO $pdo)
{
    try {
        try {
            $st = $pdo->prepare('SELECT v FROM app_meta WHERE k = ?');
            $st->execute(['schema_version']);
            $have = (int)$st->fetchColumn();
        } catch (PDOException $e) {
            if ($e->getCode() !== '42S02') { // anything but "table doesn't exist yet"
                throw $e;
            }
            $pdo->exec('CREATE TABLE IF NOT EXISTS `app_meta` (`k` VARCHAR(50) NOT NULL PRIMARY KEY, `v` VARCHAR(255) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
            $have = 0;
        }
        if ($have >= SCHEMA_VERSION) {
            return;
        }
        if ($have < 2 && !column_exists($pdo, 'products', 'image')) {
            try {
                $pdo->exec('ALTER TABLE `products` ADD COLUMN `image` MEDIUMTEXT NULL');
            } catch (PDOException $e) {
                // 1060 = duplicate column: another request upgraded it a moment ago.
                if (!isset($e->errorInfo[1]) || (int)$e->errorInfo[1] !== 1060) {
                    throw $e;
                }
            }
        }
        if ($have < 3) {
            foreach (site_tables_sql() as $sql) {
                $pdo->exec($sql);
            }
        }
        $pdo->prepare('REPLACE INTO app_meta (k, v) VALUES (?, ?)')->execute(['schema_version', (string)SCHEMA_VERSION]);
    } catch (PDOException $e) {
        error_log('[inventory] schema upgrade failed: ' . $e->getMessage());
        // Show the real reason: permissions are only one of several possible causes.
        throw new UserFacingException('The database upgrade failed: ' . $e->getMessage());
    }
}

/** Tables for the managed public website. Plain SQL that MySQL and MariaDB both accept. */
function site_tables_sql()
{
    $t = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    return [
        "CREATE TABLE IF NOT EXISTS `site_settings` (`k` VARCHAR(60) NOT NULL PRIMARY KEY, `v` TEXT NULL) $t",
        "CREATE TABLE IF NOT EXISTS `site_slides` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `image` VARCHAR(120) NOT NULL,
            `title` VARCHAR(160) NOT NULL DEFAULT '', `subtitle` VARCHAR(300) NOT NULL DEFAULT '',
            `button_label` VARCHAR(60) NOT NULL DEFAULT '', `button_url` VARCHAR(255) NOT NULL DEFAULT '',
            `sort_order` INT NOT NULL DEFAULT 0, `active` TINYINT(1) NOT NULL DEFAULT 1) $t",
        "CREATE TABLE IF NOT EXISTS `site_gallery` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `image` VARCHAR(120) NOT NULL,
            `caption` VARCHAR(200) NOT NULL DEFAULT '', `sort_order` INT NOT NULL DEFAULT 0, `active` TINYINT(1) NOT NULL DEFAULT 1) $t",
        "CREATE TABLE IF NOT EXISTS `site_testimonials` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `name` VARCHAR(100) NOT NULL DEFAULT '',
            `role` VARCHAR(120) NOT NULL DEFAULT '', `quote` VARCHAR(600) NOT NULL DEFAULT '', `photo` VARCHAR(120) NOT NULL DEFAULT '',
            `rating` TINYINT NOT NULL DEFAULT 5, `sort_order` INT NOT NULL DEFAULT 0, `active` TINYINT(1) NOT NULL DEFAULT 1) $t",
        "CREATE TABLE IF NOT EXISTS `site_faq` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `question` VARCHAR(250) NOT NULL DEFAULT '',
            `answer` TEXT NULL, `sort_order` INT NOT NULL DEFAULT 0, `active` TINYINT(1) NOT NULL DEFAULT 1) $t",
        "CREATE TABLE IF NOT EXISTS `site_enquiries` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `name` VARCHAR(100) NOT NULL DEFAULT '',
            `phone` VARCHAR(40) NOT NULL DEFAULT '', `email` VARCHAR(150) NOT NULL DEFAULT '',
            `business_type` VARCHAR(80) NOT NULL DEFAULT '', `message` VARCHAR(1500) NOT NULL DEFAULT '',
            `status` VARCHAR(12) NOT NULL DEFAULT 'new', `ip` VARCHAR(45) NOT NULL DEFAULT '',
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY `idx_created` (`created_at`), KEY `idx_ip` (`ip`, `created_at`)) $t",
    ];
}
