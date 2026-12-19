/* Local database (IndexedDB). Everything the shop needs to keep working with no internet
 * is stored here; `outbox` holds changes waiting to be sent to the server. */
(function () {
  'use strict';
  var DB_NAME = 'inventory_app';
  var DB_VER = 1;
  var ENTITIES = ['categories', 'products', 'customers', 'suppliers', 'sales', 'stock_movements', 'customer_payments', 'expenses', 'settings'];
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        ENTITIES.forEach(function (e) {
          if (!db.objectStoreNames.contains(e)) db.createObjectStore(e, { keyPath: 'uuid' });
        });
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function request(store, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var r = fn(db.transaction(store, mode).objectStore(store));
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  /** Runs several writes in ONE transaction so a sale, its stock changes and its outbox entry are saved together or not at all. */
  function write(stores, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(stores, 'readwrite');
        var api = {
          put: function (s, o) { tx.objectStore(s).put(o); },
          del: function (s, k) { tx.objectStore(s).delete(k); },
          clear: function (s) { tx.objectStore(s).clear(); },
          outboxAdd: function (op) { tx.objectStore('outbox').add(op); },
          outboxDel: function (id) { tx.objectStore('outbox').delete(id); },
          metaSet: function (k, v) { tx.objectStore('meta').put({ k: k, v: v }); }
        };
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error || new Error('Transaction aborted')); };
        try { fn(api); } catch (e) { try { tx.abort(); } catch (x) { /* already finished */ } reject(e); }
      });
    });
  }

  window.IDB = {
    ENTITIES: ENTITIES,
    open: open,
    write: write,
    getAll: function (s) { return request(s, 'readonly', function (st) { return st.getAll(); }); },
    count: function (s) { return request(s, 'readonly', function (st) { return st.count(); }); },
    outboxAll: function () { return request('outbox', 'readonly', function (st) { return st.getAll(); }); },
    outboxCount: function () { return request('outbox', 'readonly', function (st) { return st.count(); }); },
    metaGet: function (k) {
      return request('meta', 'readonly', function (st) { return st.get(k); }).then(function (r) { return r ? r.v : undefined; });
    },
    metaSet: function (k, v) { return write(['meta'], function (tx) { tx.metaSet(k, v); }); }
  };
})();
