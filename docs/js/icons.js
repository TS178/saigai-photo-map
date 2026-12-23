(function (root) {
  'use strict';
  root.SPM = root.SPM || {};
  var paths = {
    camera: ['M3 7h4l2-3h6l2 3h4v13H3z', 'M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
    photo: ['M3 3h18v18H3z', 'M3 17l6-6 4 4 3-3 5 5', 'M16 7h.01'],
    video: ['M3 6h12v12H3z', 'M15 10l6-4v12l-6-4'],
    pin: ['M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z', 'M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
    map: [{ d: 'M18 6c0 4-6 10-6 10S6 10 6 6a6 6 0 1 1 12 0z M14.5 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', fill: true }, 'M6 15l-2 1-2 6 6-2 8 2 6-2-2-6-2 1 M8 17v3 M16 18v4'],
    searchPin: [{ d: 'M17 8.2C13 7.5 9 10.5 9 15c0 1.1.2 2.1.7 3L9 19S2 12 2 7a7 7 0 1 1 14 0z M11.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', fill: true }, 'M20 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0', 'M19 18l4 4'],
    send: ['M22 2L2 10l8 4 4 8z', 'M10 14L22 2'],
    upload: ['M12 17V3m-5 5 5-5 5 5', 'M3 15v6h18v-6'],
    clock: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 6v6l4 3'],
    book: ['M12 5v16', 'M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-4-2-7-1-10 1z'],
    settings: ['M9 3h6l1 4 4 1 2 5-3 3v4l-5 2-3-3-4 1-4-4 1-4-2-3 3-4 4 1z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
    person: ['M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0', 'M3 22v-3a9 9 0 0 1 18 0v3'],
    key: ['M11 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0', 'M10 11l11 10m-4-4 3-3m-6 0 3-3'],
    home: ['M2 11L12 2l10 9', 'M5 9v13h5v-7h4v7h5V9'],
    menu: ['M3 5h18M3 12h18M3 19h18'],
    close: ['M5 5l14 14M19 5L5 19'],
    left: ['M20 12H4m7-7-7 7 7 7'],
    right: ['M9 5l7 7-7 7'],
    resume: ['M4 10a9 9 0 1 1 1 9', 'M4 3v7h7', 'M12 7v6l4 2'],
    tiles: ['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    list: ['M8 5h13 M8 12h13 M8 19h13 M3 5h.01 M3 12h.01 M3 19h.01'],
    split: ['M3 4h18v16H3z M12 4v16 M12 12h9'],
    filter: ['M3 4h18l-7 8v6l-4 2v-8z'],
    export: ['M12 3v12m-5-5 5 5 5-5', 'M3 15v6h18v-6'],
    print: ['M6 8V3h12v5 M6 17H3V8h18v9h-3', 'M6 14h12v7H6z M17 11h1'],
    reload: ['M20 10a8 8 0 1 0 0 6', 'M20 4v6h-6'],
    logout: ['M11 4H4v16h7', 'M9 12h12m-4-4 4 4-4 4']
  };
  function icon(name) {
    var svg = root.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    var attrs = { viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'icon' };
    Object.keys(attrs).forEach(function (key) { svg.setAttribute(key, attrs[key]); });
    (paths[name] || paths.right).forEach(function (part) {
      var path = root.document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', typeof part === 'string' ? part : part.d);
      if (part.fill) { path.setAttribute('fill', 'currentColor'); path.setAttribute('fill-rule', 'evenodd'); path.setAttribute('stroke', 'none'); }
      svg.appendChild(path);
    });
    return svg;
  }
  function decorate(node, name, chevron) { node.prepend(icon(name)); if (chevron) node.appendChild(icon('right')); return node; }
  function menu(entries, go) {
    var doc = root.document, trigger = doc.getElementById('menu-toggle'), panel = doc.getElementById('post-menu');
    if (!trigger || !panel) return;
    trigger.appendChild(icon('menu'));
    function close() { if (panel.hidden) return; panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); trigger.focus({ preventScroll: true }); }
    trigger.addEventListener('click', function () { if (!panel.hidden) { close(); return; } panel.hidden = false; trigger.setAttribute('aria-expanded', 'true'); var first = panel.querySelector('button,a'); if (first) first.focus(); });
    doc.addEventListener('click', function (event) { if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close(); });
    doc.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(); } });
    function update(items) {
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      items.forEach(function (item) {
        var node = doc.createElement('button'); node.type = 'button';
        var label = doc.createElement('span'); label.textContent = item.label; node.appendChild(label);
        if (item.id) label.id = item.id;
        decorate(node, item.icon); node.addEventListener('click', function () { close(); go(item.view); }); panel.appendChild(node);
      });
    }
    update(entries); return { close: close, update: update };
  }
  root.SPM.icons = { create: icon, decorate: decorate, menu: menu };
  // 使い方ページでも同じ帯とメニューを使う。通信は増やさない。
  root.document.addEventListener('DOMContentLoaded', function () {
    if (!root.document.body.classList.contains('help-page')) return;
    var authenticated = false, settings;
    try { settings = JSON.parse(root.localStorage.getItem('spm-post-settings')); authenticated = !!(settings && settings.disaster) && !!JSON.parse(root.localStorage.getItem('spm-code')) && root.localStorage.getItem('spm-code') === root.localStorage.getItem('spm-settings-code'); } catch (e) { /* 未入力として表示する。 */ }
    var params = new URLSearchParams(root.location.search), closed = params.get('closed') === '1';
    if (params.get('from') === 'login') authenticated = false;
    if (authenticated) {
      root.document.getElementById('disaster-card').hidden = false;
      root.document.getElementById('disaster-name').textContent = settings.disaster.name;
      var badge = root.document.getElementById('disaster-badge'), training = settings.disaster.kind === '訓練';
      badge.textContent = closed ? '受付停止中' : training ? '訓練モード' : '災害'; badge.className = 'disaster-badge' + (closed ? ' warning' : training ? ' training' : '');
      root.document.querySelectorAll('#steps li').forEach(function (node, index) { node.prepend(icon(['camera', 'pin', 'send'][index])); });
    }
    var entries = [];
    if (authenticated) entries.push({ label: 'ホーム', icon: 'home', view: 'home' });
    entries.push({ label: '送信待ち', icon: 'upload', view: 'queue', id: 'menu-queue-label' }, { label: '送った記録', icon: 'clock', view: 'history' }, { label: '使い方', icon: 'book', view: 'help' });
    if (authenticated) entries.push({ label: '名前・所属を変える', icon: 'person', view: 'profile' });
    entries.push({ label: '合言葉を入れ直す', icon: 'key', view: 'login' });
    menu(entries, function (view) { if (view !== 'help') root.location.assign('index.html?view=' + view); });
    root.document.querySelectorAll('.back').forEach(function (node) { decorate(node, 'left'); });
    if (root.SPM.outbox) root.SPM.outbox.all('outbox').then(function (records) { var label = root.document.getElementById('menu-queue-label'); if (label) label.textContent = '送信待ち ' + records.length + '件'; }).catch(function () {});
  });
})(typeof window !== 'undefined' ? window : globalThis);
