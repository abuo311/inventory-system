/* Sync engine: pushes the outbox, pulls changes, re-applies still-pending effects.
 * Runs on start-up, when the browser comes back online, after each local change,
 * when the tab becomes visible, and on a timer. */
(function () {
  'use strict';
  var App = window.App;
  var Sync = App.Sync = { running: false, pendingSet: new Set(), errors: [] };
  var timer = null;
  var debounce = null;

  Sync.refreshPending = function () {
    return IDB.outboxAll().then(function (ops) {
      var set = new Set();
      ops.forEach(function (o) { set.add(o.entity + ':' + o.uuid); });
      Sync.pendingSet = set;
      App.state.pending = ops.length;
      App.emit('sync');
      return ops;
    });
  };

  Sync.isPending = function (entity, uuid) { return Sync.pendingSet.has(entity + ':' + uuid); };

  /** Schedules a sync shortly after local changes (so bursts of changes go out together). */
  Sync.kick = function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () { Sync.run(); }, 500);
  };

  function sumFx(ops) {
    var fx = { stock: {}, credit: {} };
    ops.forEach(function (o) {
      if (!o.fx) return;
      Object.keys(o.fx.stock || {}).forEach(function (k) { fx.stock[k] = (fx.stock[k] || 0) + o.fx.stock[k]; });
      Object.keys(o.fx.credit || {}).forEach(function (k) { fx.credit[k] = (fx.credit[k] || 0) + o.fx.credit[k]; });
    });
    return fx;
  }

  function logError(op, message) {
    return IDB.metaGet('sync_errors').then(function (list) {
      list = list || [];
      list.unshift({ at: App.stamp(), entity: op.entity, action: op.action, uuid: op.uuid, message: message });
      return IDB.metaSet('sync_errors', list.slice(0, 50));
    });
  }

  Sync.getErrors = function () { return IDB.metaGet('sync_errors').then(function (l) { return l || []; }); };
  Sync.clearErrors = function () { return IDB.metaSet('sync_errors', []); };

  function applyChanges(changes, pendingOps) {
    var fx = sumFx(pendingOps);
    var pendingKeys = new Set();
    pendingOps.forEach(function (o) { if (o.action === 'upsert') pendingKeys.add(o.entity + ':' + o.uuid); });
    var cursors = null;
    var more = false;
    var touched = 0;

    return IDB.metaGet('cursors').then(function (c) {
      cursors = c || {};
      var puts = [];
      var dels = [];
      Object.keys(changes).forEach(function (entity) {
        var ch = changes[entity];
        if (!App.Data.maps[entity]) return;
        ch.rows.forEach(function (row) {
          var have = App.Data.maps[entity].get(row.uuid);
          if (!have && row.deleted) return; // tombstone for something this device never had
          if (have && have.updated_at && have.updated_at === row.updated_at && !!have.deleted === !!row.deleted) return; // unchanged
          if (pendingKeys.has(entity + ':' + row.uuid)) return; // our newer local edit is on its way
          if (entity === 'products') row.stock_qty = App.qty(App.num(row.stock_qty) + (fx.stock[row.uuid] || 0));
          if (entity === 'customers') row.credit_balance = App.round2(App.num(row.credit_balance) + (fx.credit[row.uuid] || 0));
          if (row.deleted && entity !== 'sales') {
            App.Data.maps[entity].delete(row.uuid);
            dels.push([entity, row.uuid]);
          } else {
            App.Data.maps[entity].set(row.uuid, row);
            puts.push([entity, row]);
          }
          touched++;
        });
        cursors[entity] = ch.cursor;
        if (ch.more) more = true;
      });
      var stores = IDB.ENTITIES.concat(['meta']);
      return IDB.write(stores, function (tx) {
        puts.forEach(function (p) { tx.put(p[0], p[1]); });
        dels.forEach(function (d) { tx.del(d[0], d[1]); });
        tx.metaSet('cursors', cursors);
      });
    }).then(function () { return { more: more, touched: touched }; });
  }

  Sync.run = function () {
    if (Sync.running || !App.state.user) return Promise.resolve();
    if (App.state.authExpired) return Promise.resolve();
    Sync.running = true;
    App.state.syncing = true;
    App.state.syncError = '';
    App.emit('sync');
    var anyChange = false;

    function loop(guard) {
      if (guard > 200) return Promise.resolve();
      var ops, cursors;
      return Promise.all([IDB.outboxAll(), IDB.metaGet('cursors')]).then(function (r) {
        ops = r[0].slice(0, 100);
        cursors = r[1] || {};
        return App.api('api/sync.php', {
          device_id: App.deviceId,
          cursors: cursors,
          ops: ops.map(function (o) { return { id: o.id, entity: o.entity, action: o.action, uuid: o.uuid, data: o.data }; })
        });
      }).then(function (res) {
        if (res.status === 401) { App.state.authExpired = true; App.emit('auth'); return null; }
        if (res.status === 403 && res.json && res.json.error === 'csrf') {
          return App.api('api/auth.php?action=me').then(function (me) {
            if (me.json && me.json.ok) { App.state.csrf = me.json.csrf; return loop(guard + 1); }
            App.state.authExpired = true; App.emit('auth'); return null;
          });
        }
        if (!res.json || !res.json.ok) throw new Error((res.json && res.json.message) || 'Sync failed (server error)');
        var results = res.json.results || {};
        var acked = 0;
        var transient = false;
        var chain = Promise.resolve();
        ops.forEach(function (op) {
          var r = results[op.id];
          if (!r) return;
          if (r.ok) {
            acked++;
            chain = chain.then(function () { return deleteOp(op.id); });
          } else if (r.permanent) {
            acked++;
            chain = chain.then(function () { return logError(op, r.error); }).then(function () { return deleteOp(op.id); });
          } else {
            transient = true;
          }
        });
        return chain.then(function () { return IDB.outboxAll(); }).then(function (pending) {
          return applyChanges(res.json.changes || {}, pending).then(function (ap) {
            if (ap.touched || acked) anyChange = true;
            return IDB.outboxCount().then(function (left) {
              if (transient) throw new Error('The server had a temporary problem. Will retry.');
              if (ap.more || (left > 0 && acked > 0)) return loop(guard + 1);
            });
          });
        });
      });
    }

    // Before sending anything, make sure the server session belongs to the person using this device
    // (matters after an offline sign-in), so queued work is never submitted under someone else's role.
    function verifySession() {
      if (App.state.sessionVerified) return Promise.resolve(true);
      return App.api('api/auth.php?action=me').then(function (r) {
        if (r.status === 200 && r.json && r.json.ok) {
          if (App.state.user && r.json.user.id !== App.state.user.id) {
            App.state.authExpired = true;
            App.emit('auth');
            return false;
          }
          App.state.user = r.json.user;
          App.state.csrf = r.json.csrf;
          App.state.sessionVerified = true;
          App.state.authExpired = false;
          App.persistSession();
          return true;
        }
        if (r.status === 401) { App.state.authExpired = true; App.emit('auth'); }
        return false;
      });
    }

    return verifySession().then(function (ok) {
      if (!ok) return;
      return loop(0).then(function () {
        if (!App.state.authExpired) {
          App.state.lastSync = new Date();
          IDB.metaSet('last_sync', App.state.lastSync.toISOString());
        }
      });
    }).catch(function (e) {
      if (!e.network) App.state.syncError = e.message || 'Sync failed';
    }).then(function () {
      Sync.running = false;
      App.state.syncing = false;
      return Sync.refreshPending();
    }).then(function () {
      if (anyChange) { App.reloadSettings(); App.emit('data'); }
      App.emit('sync');
    });
  };

  function deleteOp(id) { return IDB.write(['outbox'], function (tx) { tx.outboxDel(id); }); }

  Sync.start = function () {
    Sync.refreshPending();
    window.addEventListener('online', function () { App.setOnline(true); Sync.run(); });
    window.addEventListener('offline', function () { App.setOnline(false); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) Sync.run(); });
    clearInterval(timer);
    timer = setInterval(function () { if (!document.hidden) Sync.run(); }, 30000);
    Sync.run();
  };

  /** Throw away downloaded data and fetch everything again (only allowed with nothing waiting to sync). */
  Sync.fullResync = function () {
    return IDB.outboxCount().then(function (n) {
      if (n > 0) throw new Error('There are ' + n + ' changes not yet sent to the server. Sync them first.');
      return IDB.write(IDB.ENTITIES.concat(['meta']), function (tx) {
        IDB.ENTITIES.forEach(function (e) { tx.clear(e); });
        tx.metaSet('cursors', {});
      });
    }).then(function () { return App.Data.load(); }).then(function () { return Sync.run(); });
  };
})();
