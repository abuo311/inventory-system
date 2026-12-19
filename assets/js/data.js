/* Data layer. All screens read from in-memory maps (fast, works offline) and write through
 * save()/completeSale()/etc., which update memory, persist to IndexedDB and queue the change for the server.
 *
 * Each queued operation carries `fx`: the stock / customer-balance effect it will have on the server.
 * After a sync, server values are downloaded and `fx` of still-unsent operations is re-applied on top,
 * so what you see offline always matches what the server will end up with. */
(function () {
  'use strict';
  var App = window.App;
  var Data = App.Data = { maps: {} };

  // Fields that only the server may change (they are derived from movements / sales / payments).
  var SERVER_ONLY = { stock_qty: 1, credit_balance: 1, updated_at: 1, created_at: 1 };

  Data.load = function () {
    return Promise.all(IDB.ENTITIES.map(function (e) {
      return IDB.getAll(e).then(function (rows) {
        var m = new Map();
        rows.forEach(function (r) { m.set(r.uuid, r); });
        Data.maps[e] = m;
      });
    }));
  };

  Data.list = function (entity) {
    var out = [];
    Data.maps[entity].forEach(function (o) { if (!o.deleted) out.push(o); });
    return out;
  };
  Data.get = function (entity, id) { return Data.maps[entity].get(id); };
  Data.byName = function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }); };

  function snapshot(obj) {
    var copy = JSON.parse(JSON.stringify(obj));
    Object.keys(SERVER_ONLY).forEach(function (k) { delete copy[k]; });
    return copy;
  }

  function emitChange() {
    if (App.Sync) { App.Sync.refreshPending().then(function () { App.Sync.kick(); }); }
    App.emit('data');
  }

  /** Stores a record and queues it for sync. `extra` is an optional hook to add more writes in the same transaction. */
  Data.save = function (entity, obj, fx) {
    if (!obj.uuid) obj.uuid = App.uuid();
    delete obj.deleted;
    Data.maps[entity].set(obj.uuid, obj);
    return IDB.write([entity, 'outbox'], function (tx) {
      tx.put(entity, obj);
      tx.outboxAdd({ entity: entity, action: 'upsert', uuid: obj.uuid, data: snapshot(obj), fx: fx || null, ts: Date.now() });
    }).then(function () { emitChange(); return obj; });
  };

  Data.remove = function (entity, uuid) {
    Data.maps[entity].delete(uuid);
    return IDB.write([entity, 'outbox'], function (tx) {
      tx.del(entity, uuid);
      tx.outboxAdd({ entity: entity, action: 'delete', uuid: uuid, data: {}, fx: null, ts: Date.now() });
    }).then(emitChange);
  };

  Data.setSetting = function (key, value) {
    var existing = Data.get('settings', key) || { uuid: key };
    existing.value = typeof value === 'string' ? value : JSON.stringify(value);
    return Data.save('settings', existing).then(function () { App.reloadSettings(); });
  };

  /** Applies stock / balance deltas to local rows; returns the changed rows so they can be persisted. */
  function applyFx(fx) {
    var changed = { products: [], customers: [] };
    if (!fx) return changed;
    Object.keys(fx.stock || {}).forEach(function (id) {
      var p = Data.get('products', id);
      if (p) { p.stock_qty = App.qty(App.num(p.stock_qty) + fx.stock[id]); changed.products.push(p); }
    });
    Object.keys(fx.credit || {}).forEach(function (id) {
      var c = Data.get('customers', id);
      if (c) { c.credit_balance = App.round2(App.num(c.credit_balance) + fx.credit[id]); changed.customers.push(c); }
    });
    return changed;
  }

  function saveWithFx(entity, obj, fx) {
    if (!obj.uuid) obj.uuid = App.uuid();
    Data.maps[entity].set(obj.uuid, obj);
    var changed = applyFx(fx);
    return IDB.write([entity, 'products', 'customers', 'outbox'], function (tx) {
      tx.put(entity, obj);
      changed.products.forEach(function (p) { tx.put('products', p); });
      changed.customers.forEach(function (c) { tx.put('customers', c); });
      tx.outboxAdd({ entity: entity, action: 'upsert', uuid: obj.uuid, data: snapshot(obj), fx: fx, ts: Date.now() });
    }).then(function () { emitChange(); return obj; });
  }

  /**
   * Saves many records at once (used by CSV import): one local transaction, one queue refresh.
   * items: [{ entity, obj, fx }] in the order they must reach the server (a product before its stock movement).
   */
  Data.saveBatch = function (items) {
    var stores = { outbox: 1, products: 1, customers: 1 };
    var touchedProducts = new Set(), touchedCustomers = new Set();
    items.forEach(function (it) {
      if (!it.obj.uuid) it.obj.uuid = App.uuid();
      delete it.obj.deleted;
      Data.maps[it.entity].set(it.obj.uuid, it.obj);
      stores[it.entity] = 1;
      var ch = applyFx(it.fx);
      ch.products.forEach(function (p) { touchedProducts.add(p); });
      ch.customers.forEach(function (c) { touchedCustomers.add(c); });
    });
    return IDB.write(Object.keys(stores), function (tx) {
      items.forEach(function (it) { tx.put(it.entity, it.obj); });
      touchedProducts.forEach(function (p) { tx.put('products', p); });
      touchedCustomers.forEach(function (c) { tx.put('customers', c); });
      items.forEach(function (it) {
        tx.outboxAdd({ entity: it.entity, action: 'upsert', uuid: it.obj.uuid, data: snapshot(it.obj), fx: it.fx || null, ts: Date.now() });
      });
    }).then(emitChange);
  };

  /** Records a stock movement (purchase, adjustment, waste, ...) and updates the local stock figure. */
  Data.addMovement = function (m) {
    var mv = {
      uuid: App.uuid(),
      product_uuid: m.product_uuid,
      qty_change: App.qty(m.qty_change),
      type: m.type || 'adjustment',
      ref: m.ref || '',
      note: m.note || '',
      user_name: App.state.user ? App.state.user.full_name : '',
      moved_at: App.stamp()
    };
    var fx = { stock: {} };
    fx.stock[mv.product_uuid] = mv.qty_change;
    return saveWithFx('stock_movements', mv, fx);
  };

  Data.completeSale = function (sale) {
    var fx = { stock: {}, credit: {} };
    sale.items.forEach(function (it) {
      if (it.track_stock && it.product_uuid) fx.stock[it.product_uuid] = (fx.stock[it.product_uuid] || 0) - it.qty;
    });
    var due = App.round2(sale.total - sale.paid);
    if (due > 0 && sale.customer_uuid) fx.credit[sale.customer_uuid] = due;
    return saveWithFx('sales', sale, fx);
  };

  Data.voidSale = function (sale, reason) {
    if (sale.status === 'void') return Promise.resolve(sale);
    var fx = { stock: {}, credit: {} };
    sale.items.forEach(function (it) {
      if (it.track_stock && it.product_uuid) fx.stock[it.product_uuid] = (fx.stock[it.product_uuid] || 0) + it.qty;
    });
    var due = App.round2(sale.total - sale.paid);
    if (due > 0 && sale.customer_uuid) fx.credit[sale.customer_uuid] = -due;
    sale.status = 'void';
    sale.void_reason = reason || '';
    return saveWithFx('sales', sale, fx);
  };

  Data.addPayment = function (p) {
    var pay = {
      uuid: App.uuid(),
      customer_uuid: p.customer_uuid,
      amount: App.round2(p.amount),
      method: p.method || 'cash',
      note: p.note || '',
      user_name: App.state.user ? App.state.user.full_name : '',
      paid_at: App.stamp()
    };
    var fx = { credit: {} };
    fx.credit[pay.customer_uuid] = -pay.amount;
    return saveWithFx('customer_payments', pay, fx);
  };

  /** Products with their category name, newest data first-class helpers used by several screens. */
  Data.products = function () { return Data.list('products').sort(Data.byName); };
  Data.categoryName = function (id) { var c = id && Data.get('categories', id); return c ? c.name : ''; };
  Data.categories = function () {
    return Data.list('categories').sort(function (a, b) { return (a.sort_order - b.sort_order) || Data.byName(a, b); });
  };

  Data.extra = function (p) {
    try { return p.extra ? JSON.parse(p.extra) : {}; } catch (e) { return {}; }
  };

  /** Stock status for badges: 'out' | 'low' | 'ok' | 'untracked'. */
  Data.stockState = function (p) {
    if (!p.track_stock) return 'untracked';
    var q = App.num(p.stock_qty);
    if (q <= 0) return 'out';
    if (q <= App.num(p.reorder_level)) return 'low';
    return 'ok';
  };

  /** 'expired' | 'soon' (within 30 days) | '' */
  Data.expiryState = function (p) {
    if (!p.expiry_date) return '';
    var today = App.today();
    if (p.expiry_date < today) return 'expired';
    if (p.expiry_date <= App.addDays(today, 30)) return 'soon';
    return '';
  };

  /* ---- report maths shared by dashboard, sales and reports ---- */
  /** Completed (non-void) sales whose shop-local date is within [from, to] (YYYY-MM-DD, inclusive). */
  Data.salesBetween = function (from, to) {
    return Data.list('sales').filter(function (s) {
      if (s.status === 'void') return false;
      var d = String(s.sale_time).slice(0, 10);
      return d >= from && d <= to;
    });
  };
  Data.saleCogs = function (s) {
    return (s.items || []).reduce(function (a, i) { return a + App.num(i.cost_price) * App.num(i.qty); }, 0);
  };
  /** Revenue excluding tax, after discount. */
  Data.saleNet = function (s) { return App.num(s.subtotal) - App.num(s.discount); };
  Data.saleProfit = function (s) { return Data.saleNet(s) - Data.saleCogs(s); };

  /** Entire local database as a plain object (for backups). */
  Data.exportAll = function () {
    var out = { exported_at: new Date().toISOString(), device: App.deviceId, data: {} };
    IDB.ENTITIES.forEach(function (e) { out.data[e] = Array.from(Data.maps[e].values()); });
    return IDB.outboxAll().then(function (ob) { out.unsynced_operations = ob; return out; });
  };
})();
