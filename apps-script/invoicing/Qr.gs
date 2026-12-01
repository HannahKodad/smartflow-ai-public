/**
 * Qr.gs – QR kód a PNG přímo ve skriptu, bez online služby.
 * Data platby (účet, částka) tak nikam neodcházejí.
 * Kódování: byte mode, úroveň opravy chyb M, verze 1–40, výběr masky podle penalizace.
 */

var QR_ECC_PER_BLOCK_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
var QR_NUM_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

/** Vrátí matici QR kódu (pole řádků, true = tmavý modul). */
function qrMatrix(text) {
  var data = qrUtf8(text);
  var ver, cap;
  for (ver = 1; ver <= 40; ver++) {
    cap = qrNumDataCodewords(ver) * 8;
    var ccBits = ver < 10 ? 8 : 16;
    if (4 + ccBits + data.length * 8 <= cap) break;
  }
  if (ver > 40) throw new Error('Text je pro QR kód příliš dlouhý.');

  // bitový proud
  var bits = [];
  function push(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
  push(4, 4);
  push(data.length, ver < 10 ? 8 : 16);
  for (var i = 0; i < data.length; i++) push(data[i], 8);
  push(0, Math.min(4, cap - bits.length));
  push(0, (8 - bits.length % 8) % 8);
  for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) push(pad, 8);
  var codewords = [];
  for (i = 0; i < bits.length; i += 8) {
    var b = 0;
    for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }
  var all = qrAddEcc(codewords, ver);

  var size = ver * 4 + 17;
  var m = [], f = [];
  for (var y = 0; y < size; y++) {
    m.push([]); f.push([]);
    for (var x = 0; x < size; x++) { m[y].push(false); f[y].push(false); }
  }
  function setF(x, y, dark) { m[y][x] = dark; f[y][x] = true; }

  // funkční vzory
  for (i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var xx = c[0] + dx, yy = c[1] + dy;
      if (xx >= 0 && xx < size && yy >= 0 && yy < size) {
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        setF(xx, yy, d !== 2 && d !== 4);
      }
    }
  });
  var al = qrAlignPositions(ver, size);
  for (i = 0; i < al.length; i++) for (j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++)
      setF(al[i] + dx2, al[j] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
  }
  qrDrawFormat(m, f, size, 0, setF);
  if (ver >= 7) {
    var rem = ver;
    for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    var vb = (ver << 12) | rem;
    for (i = 0; i < 18; i++) {
      var bit = ((vb >>> i) & 1) === 1;
      var a = size - 11 + i % 3, bb = Math.floor(i / 3);
      setF(a, bb, bit); setF(bb, a, bit);
    }
  }

  // datové moduly
  var k = 0;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
      x = right - j;
      var up = ((right + 1) & 2) === 0;
      y = up ? size - 1 - vert : vert;
      if (!f[y][x] && k < all.length * 8) {
        m[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) === 1;
        k++;
      }
    }
  }

  // nejlepší maska
  var best = -1, bestPen = Infinity;
  for (var mask = 0; mask < 8; mask++) {
    qrApplyMask(m, f, size, mask);
    qrDrawFormat(m, f, size, mask, setF);
    var pen = qrPenalty(m, size);
    if (pen < bestPen) { bestPen = pen; best = mask; }
    qrApplyMask(m, f, size, mask);
  }
  qrApplyMask(m, f, size, best);
  qrDrawFormat(m, f, size, best, setF);
  return m;
}

function qrUtf8(s) {
  var out = [];
  var enc = unescape(encodeURIComponent(s));
  for (var i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i));
  return out;
}

function qrNumRawModules(ver) {
  var r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    var n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}

function qrNumDataCodewords(ver) {
  return Math.floor(qrNumRawModules(ver) / 8) - QR_ECC_PER_BLOCK_M[ver] * QR_NUM_BLOCKS_M[ver];
}

function qrAlignPositions(ver, size) {
  if (ver === 1) return [];
  var n = Math.floor(ver / 7) + 2;
  var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  var res = [6];
  for (var pos = size - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
  return res;
}

function qrGfMul(x, y) {
  var z = 0;
  for (var i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11D);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xFF;
}

function qrRsDivisor(deg) {
  var r = [];
  for (var i = 0; i < deg - 1; i++) r.push(0);
  r.push(1);
  var root = 1;
  for (i = 0; i < deg; i++) {
    for (var j = 0; j < r.length; j++) {
      r[j] = qrGfMul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = qrGfMul(root, 0x02);
  }
  return r;
}

function qrRsRemainder(data, div) {
  var r = div.map(function () { return 0; });
  data.forEach(function (b) {
    var factor = b ^ r.shift();
    r.push(0);
    for (var i = 0; i < r.length; i++) r[i] ^= qrGfMul(div[i], factor);
  });
  return r;
}

function qrAddEcc(data, ver) {
  var nb = QR_NUM_BLOCKS_M[ver], ecLen = QR_ECC_PER_BLOCK_M[ver];
  var raw = Math.floor(qrNumRawModules(ver) / 8);
  var nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
  var blocks = [], div = qrRsDivisor(ecLen), k = 0;
  for (var i = 0; i < nb; i++) {
    var dat = data.slice(k, k + shortLen - ecLen + (i < nShort ? 0 : 1));
    k += dat.length;
    var ecc = qrRsRemainder(dat, div);
    if (i < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  var res = [];
  for (i = 0; i < blocks[0].length; i++) for (var j = 0; j < blocks.length; j++)
    if (i !== shortLen - ecLen || j >= nShort) res.push(blocks[j][i]);
  return res;
}

function qrDrawFormat(m, f, size, mask, setF) {
  var data = (0 << 3) | mask; // ECC M = 00
  var rem = data;
  for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  var bits = ((data << 10) | rem) ^ 0x5412;
  function g(i) { return ((bits >>> i) & 1) === 1; }
  for (i = 0; i <= 5; i++) setF(8, i, g(i));
  setF(8, 7, g(6)); setF(8, 8, g(7)); setF(7, 8, g(8));
  for (i = 9; i < 15; i++) setF(14 - i, 8, g(i));
  for (i = 0; i < 8; i++) setF(size - 1 - i, 8, g(i));
  for (i = 8; i < 15; i++) setF(8, size - 15 + i, g(i));
  setF(8, size - 8, true);
}

function qrApplyMask(m, f, size, mask) {
  for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
    if (f[y][x]) continue;
    var inv;
    switch (mask) {
      case 0: inv = (x + y) % 2 === 0; break;
      case 1: inv = y % 2 === 0; break;
      case 2: inv = x % 3 === 0; break;
      case 3: inv = (x + y) % 3 === 0; break;
      case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
      case 5: inv = x * y % 2 + x * y % 3 === 0; break;
      case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break;
      default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
    }
    if (inv) m[y][x] = !m[y][x];
  }
}

function qrPenalty(m, size) {
  var p = 0, dark = 0, x, y;
  function line(get) {
    var run = 1, s = 0, seq = [];
    for (var i = 0; i < size; i++) {
      var v = get(i);
      seq.push(v ? 1 : 0);
      if (i > 0) {
        if (v === get(i - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s += 1; }
        else run = 1;
      }
    }
    var str = '0000' + seq.join('') + '0000';
    var pats = ['10111010000', '00001011101'];
    pats.forEach(function (pt) {
      var idx = str.indexOf(pt);
      while (idx !== -1) { s += 40; idx = str.indexOf(pt, idx + 1); }
    });
    return s;
  }
  for (y = 0; y < size; y++) p += line(function (i) { return m[y][i]; });
  for (x = 0; x < size; x++) p += line(function (i) { return m[i][x]; });
  for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) {
    var c = m[y][x];
    if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
  }
  for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (m[y][x]) dark++;
  var total = size * size;
  p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return p;
}

/** QR matice → bajty PNG (šedotónový, nekomprimovaný deflate). */
function qrPngBytes(matrix, scale, border) {
  scale = scale || 8; border = border === undefined ? 4 : border;
  var n = matrix.length, px = (n + border * 2) * scale;
  var raw = [];
  for (var y = 0; y < px; y++) {
    raw.push(0);
    var my = Math.floor(y / scale) - border;
    for (var x = 0; x < px; x++) {
      var mx = Math.floor(x / scale) - border;
      var d = my >= 0 && my < n && mx >= 0 && mx < n && matrix[my][mx];
      raw.push(d ? 0 : 255);
    }
  }
  // zlib se "stored" bloky
  var z = [0x78, 0x01];
  for (var i = 0; i < raw.length; i += 65535) {
    var len = Math.min(65535, raw.length - i);
    z.push(i + len >= raw.length ? 1 : 0, len & 0xFF, len >>> 8, (~len) & 0xFF, ((~len) >>> 8) & 0xFF);
    for (var j = 0; j < len; j++) z.push(raw[i + j]);
  }
  var a = 1, b = 0;
  for (i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
  var ad = ((b << 16) | a) >>> 0;
  z.push((ad >>> 24) & 0xFF, (ad >>> 16) & 0xFF, (ad >>> 8) & 0xFF, ad & 0xFF);

  function u32(v) { return [(v >>> 24) & 0xFF, (v >>> 16) & 0xFF, (v >>> 8) & 0xFF, v & 0xFF]; }
  function chunk(type, data) {
    var t = [type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)];
    var td = t.concat(data);
    return u32(data.length).concat(td, u32(qrCrc32(td)));
  }
  var ihdr = u32(px).concat(u32(px), [8, 0, 0, 0, 0]);
  return [137, 80, 78, 71, 13, 10, 26, 10].concat(chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', []));
}

var QR_CRC_TABLE = null;
function qrCrc32(bytes) {
  if (!QR_CRC_TABLE) {
    QR_CRC_TABLE = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      QR_CRC_TABLE.push(c >>> 0);
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = QR_CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

