(function (root) {
  'use strict';
  var S = root.SPM = root.SPM || {};
  function formatSize(bytes) {
    return bytes > 0 && bytes < 100000 ? '0.1 MB 未満' : (bytes / 1000000).toFixed(1) + ' MB';
  }
  function normalize(item) {
    var result = Object.assign({}, item), sources = { '現在地(GPS)': 'gps', '写真の位置情報': 'exif', '地図で指定': 'map', 'Googleマップ': 'gmap', '目印': 'landmark', '位置なし': 'none', '管理者が修正': 'admin' };
    result.kind = item.kind === '動画' || item.kind === 'video' ? 'video' : 'photo';
    result.src = sources[item.src] || item.src || 'none';
    result.urgent = item.urgent === true || String(item.urgent).toUpperCase() === 'TRUE';
    result.hidden = item.hidden === true || String(item.hidden).toUpperCase() === 'TRUE';
    return result;
  }
  function groups(items) {
    var all = new Map(); items.forEach(function (item) { if (!all.has(item.pid)) all.set(item.pid, []); all.get(item.pid).push(item); });
    return Array.from(all.values(), function (photos) { photos.sort(function (a, b) { return a.n - b.n; }); return Object.assign({}, photos[0], { photos: photos }); });
  }
  function filename(item, mime) {
    var text = S.util.formatJst(new Date(String(item.shot || item.at).replace(/\//g, '-').replace(' ', 'T') + '+09:00'));
    var stamp = text.slice(0, 10).replace(/\//g, '') + '-' + text.slice(11, 16).replace(':', '');
    var extension = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'video/3gpp': '.3gp', 'video/x-m4v': '.m4v' }[mime] || '.jpg';
    return '写真/' + S.util.safeFileName('No' + String(item.no).padStart(4, '0') + '-' + item.n + '_' + stamp + '_' + item.cat, 76) + extension;
  }
  var manifestName = '控えの目録.json';
  function prints(files) {
    var seen = new Set();
    return files.map(function (file) {
      var sha = file.sha256 || '', md5 = file.md5 || '';
      if (!/^[a-z\d-]+$/i.test(file.id) || seen.has(file.id) || !Number.isSafeInteger(file.size) || file.size < 0 ||
          sha && !/^[a-f\d]{64}$/i.test(sha) || md5 && !/^[a-f\d]{32}$/i.test(md5)) throw new Error('写真・動画の一覧を確認できませんでした。');
      seen.add(file.id);
      return { id: file.id, size: file.size, sha256: sha.toLowerCase(), md5: md5.toLowerCase() };
    }).sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
  }
  async function confirmationCode(stamp, files) {
    var tuples = prints(files).map(function (file) { return [file.id, file.size, file.sha256, file.md5]; });
    var digest = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([stamp, tuples])));
    var digits = String(new DataView(digest).getBigUint64(0, false) % 100000000n).padStart(8, '0');
    return digits.slice(0, 4) + '-' + digits.slice(4);
  }
  function readCode(value) {
    var digits = S.util.normCode(value);
    return /^\d{8}$/.test(digits) ? digits.slice(0, 4) + '-' + digits.slice(4) : '';
  }
  function jsonBlob(value) { return new Blob([JSON.stringify(value)]); }
  function catalog(manifest, number) { return jsonBlob(Object.assign({}, manifest, { zipNumber: number })); }
  function zipNumber(number, total) {
    var width = Math.max(2, String(total).length);
    return String(number).padStart(width, '0') + '-' + String(total).padStart(width, '0');
  }
  function zipName(manifest, number) {
    return S.util.safeFileName(manifest.disaster.id + '_' + manifest.disaster.name, 150) + '_控え_' + zipNumber(number, manifest.zipCount) + '.zip';
  }
  function pieceName(path, index) { return path + '.' + String(index).padStart(3, '0'); }
  function partLists(manifest) {
    var batches = Array.from({ length: manifest.zipCount }, function () { return []; });
    manifest.files.forEach(function (file) {
      var offset = 0;
      file.parts.forEach(function (part) {
        batches[part.zip - 1].push({ name: part.path, size: part.size, offset: offset, file: file });
        offset += part.size;
      });
    });
    return batches;
  }
  function plan(metadata, files, limit) {
    var reserve = 0, entrySize = S.zip.entrySize;
    // 各ZIPの目録にも全切れ端を載せる。実測で足りない分だけ見出しの予約を増やす。
    for (var attempt = 0; attempt < 64; attempt++) {
      var count = 1, remaining = limit - 22 - entrySize(manifestName, reserve), capacity = remaining, entries = 1;
      function next() { count++; remaining = capacity; entries = 1; }
      function add(parts, path, size) {
        parts.push({ zip: count, path: path, size: size }); remaining -= entrySize(path, size); entries++;
      }
      var planned = files.map(function (file) {
        var parts = [], whole = entrySize(file.path, file.size);
        if (file.path === '記録.json' || file.path === '一覧.csv') {
          if (whole > remaining) throw new Error('記録.json と一覧.csv が1つ目のZIPに収まりません。1つのファイルの大きさを増やしてください。');
          add(parts, file.path, file.size);
        } else if (whole <= capacity) {
          if (whole > remaining || entries === 65535) next();
          add(parts, file.path, file.size);
        } else {
          var left = file.size;
          while (left > 0) {
            var path = pieceName(file.path, parts.length + 1), overhead = entrySize(path, 0);
            if (capacity <= overhead || count >= 65535) throw new Error('目録と切れ端がZIPに収まりません。1つのファイルの大きさを増やしてください。');
            if (remaining <= overhead || entries === 65535) next();
            var size = Math.min(left, remaining - overhead);
            add(parts, path, size); left -= size;
          }
        }
        return Object.assign({}, file, { parts: parts });
      });
      var manifest = Object.assign({}, metadata, { kind: 'spm-archive', schema: 1, zipCount: count, zipNumber: count, files: planned });
      if (count > 65535 || planned.some(function (file) { return !file.parts.length; })) throw new Error('ZIPの数が多すぎます。1つのファイルの大きさを増やしてください。');
      var size = jsonBlob(manifest).size;
      if (size <= reserve) {
        var batches = partLists(manifest).map(function (parts, index) {
          var size = catalog(manifest, index + 1).size;
          return { parts: parts, size: 22 + entrySize(manifestName, size) + parts.reduce(function (n, part) { return n + entrySize(part.name, part.size); }, 0) };
        });
        return { manifest: manifest, batches: batches };
      }
      reserve = size;
    }
    throw new Error('目録がZIPに収まりません。1つのファイルの大きさを増やしてください。');
  }
  function integer(value, min, max) { return Number.isSafeInteger(value) && value >= min && value <= max; }
  function component(name) {
    return typeof name === 'string' && !!name && name !== '.' && name !== '..' && !/[<>:"/\\|?*\u0000-\u001f]|[. ]$/u.test(name) && !/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name);
  }
  function validate(manifest) {
    var error = '控えの目録.json の内容を確認できませんでした。';
    if (!manifest || manifest.kind !== 'spm-archive' || manifest.schema !== 1 ||
        typeof manifest.id !== 'string' || !/^[a-f\d-]{36}$/i.test(manifest.id) ||
        typeof manifest.createdAt !== 'string' || !Number.isFinite(Date.parse(manifest.createdAt)) ||
        typeof manifest.pageVersion !== 'string' || typeof manifest.gasVersion !== 'string' ||
        !manifest.disaster || !component(manifest.disaster.id) || typeof manifest.disaster.name !== 'string' ||
        typeof manifest.stamp !== 'string' || !/^[a-f\d]{64}$/i.test(manifest.stamp) ||
        !integer(manifest.total, 0, Number.MAX_SAFE_INTEGER) || !integer(manifest.zipCount, 1, 65535) ||
        !integer(manifest.zipNumber, 1, manifest.zipCount) || !Array.isArray(manifest.files)) throw new Error(error);
    var paths = new Set(), pieces = new Set(), byZip = new Set(), media = [], thumbs = new Set();
    for (var file of manifest.files) {
      if (!file || typeof file.path !== 'string' || !integer(file.size, 0, Number.MAX_SAFE_INTEGER) ||
          typeof file.sha256 !== 'string' || typeof file.md5 !== 'string' ||
          file.sha256 && !/^[a-f\d]{64}$/i.test(file.sha256) || file.md5 && !/^[a-f\d]{32}$/i.test(file.md5) ||
          !Array.isArray(file.parts) || !file.parts.length || paths.has(file.path.toLowerCase())) throw new Error(error);
      paths.add(file.path.toLowerCase());
      var names = file.path.split('/'), fixed = ['記録.json', '一覧.csv'].includes(file.path);
      if (fixed) {
        if (file.id !== undefined || !file.sha256 || file.parts.length !== 1 || !file.parts[0] || file.parts[0].zip !== 1) throw new Error(error);
      } else if (names.length !== 2 || !component(names[1])) throw new Error(error);
      else if (names[0] === '写真') {
        if (typeof file.mime !== 'string' || !/^(?:image|video)\/[\w.+-]+$/.test(file.mime) ||
            typeof file.id !== 'string' || !file.sha256 && !file.md5 && !/^[a-f\d]{64}$/i.test(file.localSha256 || '')) throw new Error(error);
        media.push(file);
      } else if (names[0] === 'サムネ') {
        if (file.id !== undefined || !file.sha256 || !/^[a-z\d-]+\.jpg$/i.test(names[1])) throw new Error(error);
        thumbs.add(names[1].slice(0, -4));
      } else throw new Error(error);
      var last = 0, bytes = 0;
      file.parts.forEach(function (part, index) {
        var expected = file.parts.length === 1 ? file.path : pieceName(file.path, index + 1);
        if (!part || part.path !== expected || pieces.has(expected.toLowerCase()) ||
            !integer(part.zip, last + 1, manifest.zipCount) || !integer(part.size, file.parts.length > 1 ? 1 : 0, file.size)) throw new Error(error);
        pieces.add(expected.toLowerCase()); byZip.add(part.zip); last = part.zip; bytes += part.size;
      });
      if (bytes !== file.size) throw new Error(error);
    }
    if (!paths.has('記録.json') || !paths.has('一覧.csv') || byZip.size !== manifest.zipCount ||
        media.length !== manifest.total || thumbs.size !== manifest.total ||
        prints(media).some(function (file) { return !thumbs.has(file.id); })) throw new Error(error);
    return manifest;
  }
  function matchesSnapshot(record, manifest) {
    var cloud = record && record.cloud;
    if (!cloud || !record.disaster || record.disaster.id !== manifest.disaster.id || record.stamp !== manifest.stamp ||
        cloud.stamp !== manifest.stamp || cloud.total !== manifest.total || !Array.isArray(cloud.items) ||
        !Array.isArray(record.items) || cloud.items.length !== manifest.total || record.items.length !== manifest.total) return false;
    var media = prints(manifest.files.filter(function (file) { return file.id; }));
    var ids = media.map(function (file) { return file.id; }).join(',');
    return JSON.stringify(media) === JSON.stringify(prints(cloud.files)) &&
      cloud.items.map(function (item) { return item.id; }).sort().join(',') === ids &&
      record.items.map(function (item) { return item.id; }).sort().join(',') === ids;
  }
  S.archive = { formatSize: formatSize, normalize: normalize, groups: groups, filename: filename, prints: prints, confirmationCode: confirmationCode, readCode: readCode,
    plan: plan, partLists: partLists, validate: validate, matchesSnapshot: matchesSnapshot, jsonBlob: jsonBlob, catalog: catalog, manifestName: manifestName, zipName: zipName, zipNumber: zipNumber };
})(typeof window !== 'undefined' ? window : globalThis);
