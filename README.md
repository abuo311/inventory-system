# Inventory & Sales System (PHP + MySQL, works offline)

One system for restaurants, pharmacies, provision stores, pubs and general shops. The installer pre-fills the right labels, features and categories for your business type, and everything can be changed later under **Settings**.

## What you need
- PHP 7.4 or newer with PDO MySQL (standard on almost all hosts)
- MySQL 5.7+ or MariaDB 10.3+
- Apache (the included `.htaccess` files protect `config.php`, `includes/` and `sql/`). On Nginx, block those paths yourself.

## Install (about 2 minutes)
1. Upload the folder to your web host or to `htdocs` (XAMPP/WAMP/Laragon).
2. Make the folder writable by the web server (the installer creates `config.php`).
3. Open `http://your-site/install.php`, pick your business type, create the admin account, enter your MySQL details.
4. Sign in. Add categories and products (Products screen), then start selling (New sale).

## How offline mode works
- Every device keeps a full copy of the shop data in the browser (IndexedDB). Selling, adding products, stock updates, customers, payments and expenses all work with no internet.
- Each change is saved locally and put in an **outbox**. As soon as the connection returns (or every 30 seconds while online) the outbox uploads and new data from other devices downloads. The status pill at the top shows *Synced*, *Offline*, or *n waiting*.
- Stock levels and customer balances are never overwritten. Sales, stock movements and payments are *added*, so two tills selling the same item offline both count correctly after syncing.
- Voids, receipts, reports and the dashboard all work from local data.

**Important requirements for offline use**
- The app must be opened **once with internet** on each device so it can download the app and data, and each person must **sign in online once** on a device. After that, signing in and working offline both work.
- Browsers only allow offline apps over **HTTPS or `localhost`**. A shop network address like `http://192.168.1.10` will *not* work offline on other computers. Use a real domain with HTTPS (free certificates from Let's Encrypt), or run the server on the till itself and open `http://localhost/...`.
- Use a normal (non-private) browser window.

## Upgrading an existing install (WampServer)
1. Unzip the new version and copy everything into your existing `inventory-system` folder, choosing **Replace**. Your `config.php` is not in the zip, so your database settings are kept.
2. Open the app and press **Ctrl + F5** once so the browser picks up the new files.
3. The database upgrades itself the first time the app talks to the server (it adds one column for product photos). Nothing to run by hand. On WampServer the default `root` user already has permission.
4. Your products, sales and stock are untouched.

## Product photos
Open a product and press **Add photo** (on a phone this offers the camera). Photos are shrunk on the device to about 360 px and stored with the product, so they work offline and sync like everything else. Turn them off under Settings, Labels & features, Product photos.

## Importing from a spreadsheet (CSV)
Products, Customers and Suppliers each have an **Import CSV** button.
1. In Excel choose **File, Save As, CSV**. The first row must be column names. A template can be downloaded from the import window.
2. Choose the file. Columns are matched by name automatically (for example `Price (GHS)` is recognised as the selling price); change any match with the drop-downs.
3. The preview shows how many items are new, updated or skipped, and why any row has a problem. Rows with problems are left out and can be downloaded as a CSV to fix.
4. Press **Import**. Existing items are matched by barcode, then SKU, then name, and can be updated or left alone. Dates such as `31/12/2027` are read day first. Opening stock is recorded as a stock movement. Imports work offline and upload with the normal sync. Limit: 5,000 rows per file.

## Dark and light theme
The moon/sun button in the top bar switches theme. **Settings, Business, Appearance** also offers *Auto*, which follows the device. Each device remembers its own choice.

## Showcase website
`http://localhost/inventory-system/website/` is a public page that shows the kinds of shop the system runs (restaurant, pharmacy, provision store, pub, general shop and more). It reads the store types from `assets/presets.json`, so adding a preset there adds it to the page. It matches the theme chosen in the app. Its headings use a web font when online and fall back to a system font offline.

## Using it on a smartphone
**On the shop Wi-Fi (recommended, works even when the internet is down):**
1. Put the phone and the WampServer computer on the same Wi-Fi.
2. Left-click the WampServer tray icon and choose **Put Online**.
3. When Windows asks, allow **Apache HTTP Server** on **Private networks** (or later: Windows Defender Firewall, Allow an app).
4. On the computer open Command Prompt, type `ipconfig`, and note the **IPv4 Address**, for example `192.168.1.15`. In your router, reserve that address for the computer so it does not change.
5. On the phone's browser open `http://192.168.1.15/inventory-system/` (use your own address) and sign in. Use the browser menu, **Add to Home screen**, to get an app icon.
This needs no internet at all, only the Wi-Fi and the computer running WampServer.

**Offline even when the phone cannot reach the computer:** browsers only allow offline apps on HTTPS or `localhost`, so a plain `http://192.168...` address cannot be saved for offline use. Either host the system on a web host with HTTPS (then Add to Home screen and it works offline), or on Android Chrome open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://192.168.1.15`, enable it and relaunch.

## Roles
- **Cashier**: makes sales, adds customers, records customer payments.
- **Manager**: also manages products, stock, suppliers, expenses and reports, and can void sales.
- **Admin**: everything, including settings and staff accounts (staff accounts are managed online).

## Customising for a shop (Settings)
- **Business**: name, address, currency, tax rate, brand colour, receipt text. You can re-apply any business-type preset.
- **Labels & features**: rename things (Product → Medicine / Menu item / Drink; Customer → Patient), and switch on or off: tables, barcodes, expiry dates, batch numbers, prescription-only items, customer credit, discounts, tax, stock tracking, selling below zero.
- **Extra fields**: add your own fields to products (brand, strength, ABV, size…).
- **Sync & backup**: sync now, see what is waiting, download a JSON backup, re-download all data.

## Things to know
- If two devices edit the **same product or customer record** while offline, the one that syncs last wins for that record's details. Stock quantities and balances are unaffected.
- Receipt numbers are per device (device code + date + counter), so offline tills never clash.
- Change `VERSION` in `sw.js` after editing any file so devices pick up the new version.
- Back up your MySQL database regularly (for example with your host's backup tool or `mysqldump`).

## Files
`index.php` app · `website/` showcase website · `install.php` one-time setup · `api/` JSON endpoints (`sync.php` does push and pull) · `includes/` PHP helpers · `sql/schema.sql` tables · `includes/migrate.php` automatic database upgrades · `assets/js` front end · `sw.js` offline app shell · `assets/presets.json` business-type presets

## Managing the public website (administrators)

Sign in as an administrator and open **Website** in the menu (it needs the internet; selling does not).

- **Page content**: headline, buttons, WhatsApp number, phone, email, address, opening hours, the three "at a glance" numbers, social links, search-engine title and description.
- **Slider**: big pictures that slide across the top, each with an optional headline and button. Reorder with the arrows, hide without deleting.
- **Gallery**: upload many pictures at once. Visitors can open them full screen.
- **Reviews**: add only comments real customers gave you.
- **Questions**: "Add suggested questions" gives you five honest starter answers to edit.
- **Enquiries**: everything visitors send through the form. Reply by WhatsApp, call or email with one tap, mark as new / contacted / closed, export to CSV. A red number in the menu shows new enquiries.

**WhatsApp**: type the number with the country code (233241234567) or in local style (0241234567; the country code field is used). A floating WhatsApp button then appears on the website, and every enquiry shows a "reply on WhatsApp" button.

**Upgrading**: copy all files over your install (keep `config.php`), press Ctrl+F5. The new tables are created automatically on the first visit, as for earlier upgrades (the database user needs CREATE permission once).

**Uploaded pictures** are saved in `uploads/site/`. Pictures are shrunk in the browser, then re-encoded on the server (so nothing hidden can ride along). The `uploads/.htaccess` file stops any script from running there, which needs Apache's `AllowOverride` on (the Wamp default).

**Enquiries are not emailed** (Wamp has no mail server). They are stored in the system: check the Website screen. Visitors can send at most 5 enquiries an hour.

## Logo and icon (per client)

The system ships with the Bentech mark as its default icon (`assets/brand/`). Each client can replace it without touching any file:

1. Sign in as administrator, open **Settings → Business → Logo**, and upload the client's logo (PNG, JPG, WebP or SVG; a square logo on a transparent background looks best).
2. It then appears on the sign-in page, the menu, receipts (only when a client logo is set), the public website header, the browser tab icon, and the phone home-screen icon when the app is installed. Business name and brand colour also feed the installed app's name and colour.
3. **Use default** puts the Bentech mark back.

The logo is stored with the other settings, so it works offline and reaches every device by itself. If you want a different built-in default for your own deployments, replace the files in `assets/brand/` (`bentech-mark.png`, `bentech-logo.png`, `icon-64/180/192/512.png`). Devices that already installed the app may need to remove and add it to the home screen again to pick up a new phone icon.
