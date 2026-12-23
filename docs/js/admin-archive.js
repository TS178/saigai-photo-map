(function (root) {
  'use strict';
  var S = root.SPM, A = S.archive, hash = S.archiveHash, el = S.dom.el, pending = new Map();
  var changed = '確認番号が合いません。PC版に出た番号か、ダウンロードの後に投稿や修正が入っていないかを確かめてください。投稿や修正が入っていれば、もう一度ダウンロードしてください。';
  function retryKey(id) { return 'spm-purge-retry:' + id; }
  function previous(id) {
    if (pending.has(id)) return pending.get(id);
    var value = null;
    try { value = JSON.parse(root.sessionStorage.getItem(retryKey(id))); } catch (e) { /* 続きから消す情報は未取得。 */ }
    pending.set(id, value);
    return value;
  }
  function remember(id, value) {
    pending.set(id, value);
    try {
      if (value) root.sessionStorage.setItem(retryKey(id), JSON.stringify(value));
      else root.sessionStorage.removeItem(retryKey(id));
    } catch (e) { /* 開いているタブのメモリから再試行できる。 */ }
  }
  function checkStop(stopped) { if (stopped()) throw new Error('ダウンロードを止めました。'); }
  async function snapshot(id, stopped) {
    var result, cursor = '', seen = new Set();
    do {
      checkStop(stopped);
      var page = await S.admin.request('archive', { d: id, cursor: cursor }, { timeoutMs: 120000 });
      if (!page.ok) throw page;
      if (!result) result = Object.assign({}, page, { items: [], rows: [], files: [], thumbs: {} });
      if (result.stamp !== page.stamp || result.total !== page.total || seen.has(page.cursor)) {
        throw { error: 'changed', message: '投稿や修正が入りました。もう一度ダウンロードしてください。' };
      }
      result.items.push.apply(result.items, page.items); result.rows.push.apply(result.rows, page.rows);
      result.files.push.apply(result.files, page.files); Object.assign(result.thumbs, page.thumbs);
      cursor = page.cursor; seen.add(cursor);
    } while (cursor);
    checkStop(stopped);
    if (result.items.length !== result.total || A.prints(result.files).length !== result.total ||
        result.items.map(function (p) { return p.id; }).sort().join(',') !== result.files.map(function (f) { return f.id; }).sort().join(',')) throw new Error('投稿の件数を確認できませんでした。');
    result.cursor = null;
    return result;
  }
  async function fetchMedia(id, file, stopped, report) {
    var parts = [], block = 1024 * 1024;
    for (var offset = 0; offset < file.size; offset += block) {
      checkStop(stopped);
      var length = Math.min(block, file.size - offset);
      var response = await S.admin.request('media', { d: id, id: file.id, start: offset, length: length }, { timeoutMs: 120000 });
      if (!response.ok) throw response;
      var bytes = S.share.mediaBytes(response.b64);
      if (response.total !== file.size || response.mime !== file.mime || bytes.length !== length) throw new Error('写真・動画の大きさが変わりました。');
      parts.push(bytes);
      if (report) report(offset + length, file.size);
      await hash.yieldTask();
    }
    return new Blob(parts, { type: file.mime });
  }
  async function media(id, file, stopped, report) {
    var expected = file.sha256 || file.md5 || file.localSha256;
    for (var attempt = 0; attempt < 2; attempt++) {
      checkStop(stopped);
      try {
        var cached = expected && !attempt && S.mediaCache.peek(id, file.id);
        var blob = cached || await fetchMedia(id, file, stopped, report);
        if (blob.size === file.size && (!expected || await hash.digest(blob, !file.sha256 && !!file.md5, stopped) === expected.toLowerCase())) return blob;
      } catch (e) {
        if (stopped() || attempt || ['auth', 'stale', 'purged', 'busy'].includes(e.error)) throw e;
      }
    }
    throw new Error(file.path + ' の指紋・大きさが一致しません。もう一度ダウンロードしてください。');
  }
  async function prepare(id, limit, stopped, report) {
    var cloud = await snapshot(id, stopped), data = new Map(), files = [], config = S.admin.state.settings;
    var items = cloud.items.map(A.normalize), createdAt = new Date().toISOString();
    var record = { schema: 1, version: cloud.version, disaster: cloud.disaster, settings: { categories: config.categories || [], map: config.map || root.SPM_CONFIG.defaultMap },
      stamp: cloud.stamp, importedAt: createdAt, cloud: cloud, items: items, localEdits: {}, conflicts: [] };
    async function add(path, blob) {
      checkStop(stopped);
      files.push({ path: path, size: blob.size, sha256: await hash.digest(blob, false, stopped), md5: '' });
      data.set(path, blob);
    }
    await add('記録.json', A.jsonBlob(record));
    await add('一覧.csv', new Blob([S.exporter.toCsv(A.groups(items))]));
    var listed = new Map(cloud.files.map(function (file) { return [file.id, file]; }));
    for (var item of cloud.items) {
      var file = listed.get(item.id), thumb = cloud.thumbs[item.id];
      if (!thumb) throw new Error('サムネがありません。No.' + item.no + ' を確認してください。');
      await add('サムネ/' + item.id + '.jpg', new Blob([S.share.mediaBytes(thumb)]));
      var entry = Object.assign({}, A.prints([file])[0], { mime: file.mime, path: A.filename(item, file.mime) });
      if (!entry.sha256 && !entry.md5) {
        report('Googleの指紋がない写真・動画を確認中（No.' + item.no + '）');
        entry.localSha256 = await hash.digest(await media(id, entry, stopped), false, stopped);
      }
      files.push(entry);
    }
    var result = A.plan({ id: S.util.uuid(), createdAt: createdAt, pageVersion: root.SPM_CONFIG.pageVersion, gasVersion: cloud.version,
      disaster: cloud.disaster, stamp: cloud.stamp, total: cloud.total }, files, limit);
    A.validate(result.manifest);
    result.data = data;
    return result;
  }
  async function buildZip(plan, index, state, stopped, report) {
    var batch = plan.batches[index], manifest = plan.manifest, date = manifest.createdAt;
    var entries = [{ name: A.manifestName, data: A.catalog(manifest, index + 1), date: date }];
    var caption = (index + 1) + ' / ' + plan.batches.length + ' 個目を作っています（写真・動画 ';
    function update(extra) { report(caption + state.done.size + ' / ' + manifest.total + '）' + (extra || '')); }
    update();
    for (var part of batch.parts) {
      checkStop(stopped);
      var blob = plan.data.get(part.file.path);
      if (!blob) {
        if (state.path !== part.file.path) {
          state.blob = null;
          state.blob = await media(manifest.disaster.id, part.file, stopped, function (loaded, total) {
            update(' ' + A.formatSize(loaded) + ' / ' + A.formatSize(total));
          });
          state.path = part.file.path;
        }
        blob = state.blob;
        if (part.offset + part.size === part.file.size) {
          state.done.add(part.file.id); state.path = ''; state.blob = null; update();
        }
      }
      entries.push({ name: part.name, data: blob.slice(part.offset, part.offset + part.size), date: date });
    }
    var zip = await S.zip.makeZipAsync(entries, hash.yieldTask, stopped);
    checkStop(stopped);
    if (zip.size !== batch.size) throw new Error('ZIPの大きさを確認できませんでした。');
    S.share.download(zip, A.zipName(manifest, index + 1), 1000);
  }
  function sizeLimit(mb) {
    var limit = mb * 1000000;
    if (['localhost', '127.0.0.1'].includes(root.location.hostname)) {
      var bytes = Number(new URLSearchParams(root.location.search).get('archiveZipBytes'));
      if (Number.isSafeInteger(bytes) && bytes >= 1024) return Math.min(bytes, limit);
    }
    return limit;
  }
  function action(text, id, handler, className) {
    var node = el('button', { text: text, id: id, class: className || 'secondary', type: 'button' });
    node.addEventListener('click', handler);
    return node;
  }
  function open() {
    var d = S.admin.currentDisaster();
    if (!d || d.state === '削除済み') return;
    var id = d.id, plan, work = '', cancelled = false, sent = new Set(), startMb = 100;
    try { startMb = Number(root.localStorage.getItem('spm-archive-mb')) || 100; } catch (e) { /* 既定値を使う。 */ }
    var box = S.adminViews.modal('PC版の控えと削除', function () { if (work === 'download') cancelled = true; });
    var title = el('p', { class: 'archive-disaster', text: d.name });
    var status = el('p', { id: 'archive-acceptance' }), warning = el('p', { class: 'warning' });
    var mb = el('input', { id: 'archive-mb', type: 'number', min: 10, max: 2000, step: 1, value: startMb >= 10 && startMb <= 2000 ? startMb : 100 });
    var name = el('input', { id: 'archive-name', type: 'text', autocomplete: 'off' });
    var code = el('input', { id: 'archive-code', type: 'text', autocomplete: 'off', spellcheck: 'false' });
    var reason = el('p', { id: 'archive-purge-reason', role: 'status' }), output = el('p', { id: 'archive-progress', role: 'status' }), list = el('ul', { id: 'archive-downloads' });
    var result = el('p', { id: 'archive-purge-result', role: 'alert' }), confirmHost = el('div', { class: 'stack', id: 'archive-confirm', hidden: true });
    var download = action('PC版の控えをダウンロード', 'archive-download', function () { runDownload(); }, 'primary');
    var cancel = action('ダウンロードを止める', 'archive-cancel', function () { cancelled = true; });
    var stop = action('受付を止める', 'archive-stop', stopPrompt, 'danger');
    var remove = action('クラウドから完全に消す', 'archive-purge', purgePrompt, 'danger');
    function accepting() {
      var selected = S.admin.currentDisaster();
      return selected && selected.id === id && (selected.state === '受付中' || S.admin.isCurrent() && S.admin.state.settings.accepting);
    }
    function validMb() { return mb.value !== '' && Number.isInteger(Number(mb.value)) && mb.validity.valid; }
    function draw() {
      var selected = S.admin.currentDisaster();
      if (selected && selected.id === id) { d = selected; title.textContent = d.name; }
      var active = accepting();
      status.textContent = active ? '受付中は消せません。' : '受付は止まっています。';
      stop.hidden = warning.hidden = !active; stop.disabled = !!work || !confirmHost.hidden;
      cancel.hidden = work !== 'download';
      download.disabled = !!work || !validMb() || !confirmHost.hidden; mb.disabled = !!work;
      name.disabled = code.disabled = work === 'purge';
      reason.textContent = active ? '先に受付を止めてください。' : name.value !== d.name ? '災害名をそのまま入れてください。' : !A.readCode(code.value) ? 'PC版に出た確認番号を8けたで入れてください。' : '';
      remove.textContent = previous(id) ? '続きから消す' : 'クラウドから完全に消す';
      remove.disabled = !!work || !!reason.textContent || !confirmHost.hidden;
      list.querySelectorAll('button').forEach(function (button) { button.disabled = !!work || !confirmHost.hidden; });
    }
    function saveSize() {
      if (validMb()) {
        try { root.localStorage.setItem('spm-archive-mb', mb.value); } catch (e) { /* この画面だけで使う。 */ }
      }
    }
    function displayList() {
      S.dom.clear(list);
      if (!plan) return;
      plan.batches.forEach(function (batch, index) {
        var retry = action('もう一度ダウンロード', 'archive-retry-' + (index + 1), function () { runDownload(index); });
        retry.setAttribute('aria-label', A.zipName(plan.manifest, index + 1) + ' をもう一度ダウンロード');
        list.appendChild(el('li', { class: 'row' }, [el('span', { text: A.zipName(plan.manifest, index + 1) + '（' + A.formatSize(batch.size) + '）' }), retry]));
      });
    }
    async function runDownload(only) {
      if (work || only === undefined && !validMb()) return;
      work = 'download'; cancelled = false; draw();
      function report(text) { output.textContent = text; }
      function stopped() { return cancelled || box.closed || S.admin.state.d !== id; }
      try {
        if (only === undefined) {
          var value = Number(mb.value);
          saveSize();
          plan = null; sent.clear(); displayList(); report('控えに入れる記録を確認中…');
          plan = await prepare(id, sizeLimit(value), stopped, report);
        }
        var state = { path: '', blob: null, done: new Set() }, indexes = only === undefined ? plan.batches.map(function (_, i) { return i; }) : [only];
        for (var index of indexes) { await buildZip(plan, index, state, stopped, report); sent.add(index); }
        var total = Array.from(sent).reduce(function (n, i) { return n + plan.batches[i].size; }, 0);
        report(sent.size + ' 個のファイル（合計 ' + A.formatSize(total) + '）をダウンロードしました。社内の PC版へ移して取り込んでください。');
      } catch (e) { report(S.util.userMessage(e, '控えをダウンロードできませんでした。')); }
      finally { work = ''; displayList(); draw(); }
    }
    function confirmation(message, label, handler) {
      S.dom.clear(confirmHost); confirmHost.hidden = false; draw();
      var yes = action(label, 'archive-confirm-submit', async function () {
        if (work) return;
        yes.disabled = no.disabled = true;
        try { await handler(); }
        catch (e) { result.textContent = S.util.userMessage(e, '操作できませんでした。'); }
        finally { confirmHost.hidden = true; draw(); }
      }, 'danger');
      var no = action('やめる', null, function () { confirmHost.hidden = true; draw(); });
      confirmHost.append(el('p', { text: message }), el('div', { class: 'row' }, [yes, no])); yes.focus();
    }
    function stopPrompt() {
      confirmation('受付を止め、合言葉と投稿用リンク・QRを新しくします。よろしいですか？', '受付を止める', async function () {
        work = 'stop'; draw();
        try {
          if (await S.admin.refreshState() && S.admin.state.d === id && S.admin.isCurrent() && accepting()) await S.admin.configure({ op: 'stop', changeCode: true });
        } finally { work = ''; }
      });
    }
    function purgePrompt() { confirmation('元に戻せません。PC版の控えは残ります。', 'この災害を完全に消す', purge); }
    async function purge() {
      var entered = A.readCode(code.value);
      if (work || accepting() || name.value !== d.name || !entered || box.closed) return;
      work = 'purge'; result.textContent = 'クラウドの記録と確認番号を照合しています…'; draw();
      try {
        var payload;
        try {
          var current = await snapshot(id, function () { return box.closed; });
          if (current.disaster.state === '受付中') throw { message: '先に投稿の受付を止めてください。' };
          if (name.value !== current.disaster.name) throw { message: '確認の文字に災害名をそのまま入れてください。' };
          payload = { d: id, stamp: current.stamp, files: A.prints(current.files), confirm: name.value };
        } catch (e) {
          if (e.error === 'changed') throw new Error(changed);
          var prior = previous(id);
          if (!['busy', 'purged'].includes(e.error) || !prior || prior.confirm !== name.value) throw e;
          payload = prior;
        }
        if (entered !== await A.confirmationCode(payload.stamp, payload.files)) throw new Error(changed);
        if (box.closed) return;
        remember(id, payload);
        var reply = await S.admin.request('purge', payload, { timeoutMs: 120000 });
        if (!reply.ok) {
          if (!['partial', 'busy', 'network', 'server', 'stale', 'auth'].includes(reply.error)) remember(id, null);
          if (reply.error === 'changed') throw new Error(changed);
          if (reply.error === 'purged') await S.admin.refreshState();
          throw new Error(reply.message + (reply.failed ? ' 消せなかったもの：' + reply.failed.join('、') : ''));
        }
        remember(id, null);
        await S.admin.purged(id, reply);
      } catch (e) { result.textContent = S.util.userMessage(e, '完全に消せませんでした。'); }
      finally { work = ''; }
    }
    function step(title, children) { return el('section', { class: 'stack archive-step' }, [el('h3', { text: title })].concat(children)); }
    warning.textContent = '受付中です。この後の投稿は入りません。消すには受付を止めてから、もう一度ダウンロードしてください。';
    box.body.append(title,
      step('1 受付の状態', [status, stop]),
      step('2 ダウンロード', [warning, el('div', { class: 'row' }, [el('label', { for: mb.id, text: '1つのファイルの大きさ（MB）' }), mb]), el('small', { text: '10〜2000 の整数。1 MB = 1,000,000 バイト。' }), download, cancel, output, list]),
      step('3 PC版で取り込み', [el('p', { text: 'ZIP を原本のまま社内へ移し、PC版の「ファイルから取り込む」でまとめて開いてください。確認が済んだら、確認番号をこの画面で使います。' })]),
      step('4 消す', [el('label', { for: name.id, text: '災害名' }), name, el('label', { for: code.id, text: '確認番号' }), code, remove, reason, confirmHost, result]));
    [name, code, mb].forEach(function (input) { input.addEventListener('input', draw); });
    mb.addEventListener('change', saveSize);
    S.adminArchive.refresh = function () { if (!box.closed) draw(); };
    S.adminArchive.isRetryOpen = function (disaster) { return !box.closed && disaster === id && !!previous(id); };
    draw();
  }
  S.adminArchive = { open: open, refresh: function () {}, isRetryOpen: function () { return false; } };
})(typeof window !== 'undefined' ? window : globalThis);
