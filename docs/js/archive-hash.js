(function (root) {
  'use strict';
  var S = root.SPM = root.SPM || {};
  // 隠れたタブでも次の処理へ譲る。タイマーの間引きに依存しない。
  function yieldTask() {
    return new Promise(function (resolve) {
      var channel = new MessageChannel();
      channel.port1.onmessage = function () { channel.port1.close(); channel.port2.close(); resolve(); };
      channel.port2.postMessage(0);
    });
  }
  var shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  var constants = Array.from({ length: 64 }, function (_, i) { return Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0; });
  function Md5() { this.state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]; this.tail = new Uint8Array(0); this.length = 0; }
  Md5.prototype.block = function (bytes, offset) {
    var words = new Int32Array(16), i;
    for (i = 0; i < 16; i++) { var n = offset + i * 4; words[i] = bytes[n] | bytes[n + 1] << 8 | bytes[n + 2] << 16 | bytes[n + 3] << 24; }
    var a = this.state[0], b = this.state[1], c = this.state[2], d = this.state[3];
    for (i = 0; i < 64; i++) {
      var group = i >>> 4, f, index;
      if (group === 0) { f = b & c | ~b & d; index = i; }
      else if (group === 1) { f = d & b | ~d & c; index = (5 * i + 1) % 16; }
      else if (group === 2) { f = b ^ c ^ d; index = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); index = 7 * i % 16; }
      var sum = (a + f + constants[i] + words[index]) | 0, shift = shifts[group * 4 + i % 4], previous = d;
      d = c; c = b; b = (b + (sum << shift | sum >>> (32 - shift))) | 0; a = previous;
    }
    this.state[0] = (this.state[0] + a) | 0; this.state[1] = (this.state[1] + b) | 0;
    this.state[2] = (this.state[2] + c) | 0; this.state[3] = (this.state[3] + d) | 0;
  };
  Md5.prototype.update = function (bytes) {
    this.length += bytes.length;
    var data = bytes;
    if (this.tail.length) { data = new Uint8Array(this.tail.length + bytes.length); data.set(this.tail); data.set(bytes, this.tail.length); }
    var limit = data.length - data.length % 64;
    for (var i = 0; i < limit; i += 64) this.block(data, i);
    this.tail = data.slice(limit); return this;
  };
  Md5.prototype.finish = function () {
    var size = this.tail.length < 56 ? 64 : 128, end = new Uint8Array(size); end.set(this.tail); end[this.tail.length] = 128;
    var view = new DataView(end.buffer), bits = this.length * 8;
    view.setUint32(size - 8, bits >>> 0, true); view.setUint32(size - 4, Math.floor(bits / 4294967296), true);
    for (var i = 0; i < size; i += 64) this.block(end, i);
    return this.state.map(function (word) { return [0, 8, 16, 24].map(function (shift) { return ((word >>> shift) & 255).toString(16).padStart(2, '0'); }).join(''); }).join('');
  };
  async function digest(file, md5, stopped) {
    if (!md5) {
      if (stopped && stopped()) throw new Error('?????????');
      var result = await root.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      return Array.from(new Uint8Array(result), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    var hash = new Md5();
    for (var start = 0; start < file.size; start += 1024 * 1024) {
      if (stopped && stopped()) throw new Error('確認を止めました。');
      var part = new Uint8Array(await file.slice(start, start + 1024 * 1024).arrayBuffer());
      hash.update(part);
      await yieldTask();
    }
    return hash.finish();
  }
  S.archiveHash = { digest: digest, Md5: Md5, yieldTask: yieldTask };
})(typeof window !== 'undefined' ? window : globalThis);
