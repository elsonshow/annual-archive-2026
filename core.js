/* 四季存档 2026 — 纯逻辑（无 DOM、无网络），供 app.js 与 Node 测试共用。
   兼容基线：ES2017 / Chrome 61。禁止可选链、空值合并、对象展开等更新语法。 */
var AnnualCore = (function () {
  'use strict';

  var SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  var SEASON_LABEL = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
  var SEASON_RANGE = { spring: '3–5 月', summer: '6–8 月', autumn: '9–11 月', winter: '12–2 月' };

  // 月份 → 季节。1/2/12 归冬。
  function seasonOfMonth(month) {
    var m = Number(month);
    if (!isFinite(m) || m < 1 || m > 12) return 'winter';
    if (m >= 3 && m <= 5) return 'spring';
    if (m >= 6 && m <= 8) return 'summer';
    if (m >= 9 && m <= 11) return 'autumn';
    return 'winter';
  }

  function emptySeasons() {
    return { spring: [], summer: [], autumn: [], winter: [] };
  }

  // photos: [{ month, id }] → { season: [photo,...] }，保持输入顺序
  function groupBySeason(photos) {
    var out = emptySeasons();
    var list = photos || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var s = p && p.season ? p.season : seasonOfMonth(p && p.month);
      if (!out[s]) s = 'winter';
      out[s].push(p);
    }
    return out;
  }

  // [3,4,5,9] → '3–5 · 9 月'
  function monthsLabel(months) {
    var uniq = [];
    var seen = {};
    (months || []).forEach(function (m) {
      var v = Number(m);
      if (!(v >= 1 && v <= 12)) return;
      if (seen[v]) return;
      seen[v] = true;
      uniq.push(v);
    });
    uniq.sort(function (a, b) { return a - b; });
    if (!uniq.length) return '';
    var parts = [];
    var start = uniq[0];
    var prev = uniq[0];
    for (var i = 1; i < uniq.length; i++) {
      if (uniq[i] === prev + 1) { prev = uniq[i]; continue; }
      parts.push(start === prev ? String(start) : start + '–' + prev);
      start = prev = uniq[i];
    }
    parts.push(start === prev ? String(start) : start + '–' + prev);
    return parts.join(' · ') + ' 月';
  }

  function buildStats(photos) {
    var list = photos || [];
    var monthSet = {};
    var monthCount = {};
    var seasons = emptySeasons();
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var m = Number(p && p.month);
      if (m >= 1 && m <= 12) {
        monthSet[m] = true;
        monthCount[m] = (monthCount[m] || 0) + 1;
      }
      var s = p && p.season ? p.season : seasonOfMonth(m);
      if (seasons[s]) seasons[s].push(p);
    }
    var months = Object.keys(monthSet).map(Number).sort(function (a, b) { return a - b; });
    var busiest = null;
    var busiestCount = 0;
    for (var k in monthCount) {
      if (!Object.prototype.hasOwnProperty.call(monthCount, k)) continue;
      if (monthCount[k] > busiestCount) { busiest = Number(k); busiestCount = monthCount[k]; }
    }
    var seasonsUsed = SEASONS.filter(function (s) { return seasons[s].length > 0; }).length;
    return {
      count: list.length,
      months: months,
      monthsCovered: months.length,
      busiestMonth: busiest,
      busiestCount: busiestCount,
      seasonsUsed: seasonsUsed
    };
  }

  var POSTER = {
    width: 1080,
    height: 1440,
    padX: 72,
    labelY: 78,
    topYearY: 200,
    titleY: 284,
    quoteY: 336,
    bandsTop: 404,
    bandGap: 26,
    bandH: 214,
    labelW: 168,
    slotY: 12,
    slotH: 168,
    slotCaption: 17,
    statsY: 1382
  };

  // 每个季节一行；照片最多 3 张一行（更多则取前 3 张），空季节留白。
  function posterLayout(photoCountBySeason) {
    var counts = photoCountBySeason || {};
    var rows = [];
    var y = POSTER.bandsTop;
    for (var i = 0; i < SEASONS.length; i++) {
      var season = SEASONS[i];
      var count = Math.max(0, Number(counts[season]) || 0);
      // 空季节也留 1 个虚线槽，让空白模板看起来完整
      var n = count === 0 ? 1 : Math.min(3, count);
      var slots = [];
      var innerX = POSTER.padX + POSTER.labelW;
      var innerW = POSTER.width - POSTER.padX - innerX;
      var gap = 18;
      var slotW = Math.floor((innerW - gap * 2) / 3);
      for (var j = 0; j < n; j++) {
        slots.push({ x: innerX + j * (slotW + gap), y: y + POSTER.slotY, w: slotW, h: POSTER.slotH, filled: j < count });
      }
      rows.push({ season: season, y: y, h: POSTER.bandH, slots: slots, empty: count === 0, count: count });
      y += POSTER.bandH + POSTER.bandGap;
    }
    return { width: POSTER.width, height: POSTER.height, rows: rows, bottom: y - POSTER.bandGap };
  }

  // 九宫格版式：3×3、等宽方格；不足 9 张时其余画虚线槽
  var GRID = {
    width: 1080,
    height: 1440,
    padX: 72,
    top: 356,
    cell: 300,
    gap: 18,
    cols: 3,
    rows: 3,
    statsY: 1330
  };

  function gridLayout(count) {
    var n = Math.max(0, Math.min(9, Number(count) || 0));
    var cells = [];
    for (var i = 0; i < 9; i++) {
      var col = i % GRID.cols;
      var row = Math.floor(i / GRID.cols);
      cells.push({
        x: GRID.padX + col * (GRID.cell + GRID.gap),
        y: GRID.top + row * (GRID.cell + GRID.gap),
        w: GRID.cell,
        h: GRID.cell,
        filled: i < n
      });
    }
    return {
      width: GRID.width,
      height: GRID.height,
      cells: cells,
      bottom: GRID.top + GRID.rows * GRID.cell + (GRID.rows - 1) * GRID.gap
    };
  }

  // 从照片里挑最多 max 张铺九宫格：先按月均匀取样覆盖全年，再按间隔补齐；展示按月份排序。
  // 规则（可复现）：月份数 ≥ limit 时，从升序月份里等距取 limit 个；月份数 < limit 时，每月先取一张，剩下的空位从剩余照片里等距补。
  function pickGridPhotos(photos, max) {
    var limit = Math.max(0, Math.min(9, Number(max) || 9));
    var indexed = (photos || []).map(function (p, i) { return { p: p, i: i }; });
    indexed.sort(function (a, b) {
      var ma = Number(a.p && a.p.month) || 0;
      var mb = Number(b.p && b.p.month) || 0;
      return ma !== mb ? ma - mb : a.i - b.i;
    });
    if (indexed.length <= limit) return indexed.map(function (x) { return x.p; });
    if (limit === 0) return [];

    // 每个月的第一张候选
    var firstByMonth = [];
    var seenMonth = {};
    for (var k = 0; k < indexed.length; k++) {
      var m = Number(indexed[k].p && indexed[k].p.month) || 0;
      if (seenMonth[m]) continue;
      seenMonth[m] = true;
      firstByMonth.push(indexed[k]);
    }

    var chosen = [];
    if (firstByMonth.length >= limit) {
      // 月份够多 → 在月份轴上等距取 limit 个，保证首尾覆盖
      for (var j = 0; j < limit; j++) {
        var idx = Math.round(j * (firstByMonth.length - 1) / (limit - 1));
        chosen.push(firstByMonth[idx]);
      }
    } else {
      chosen = firstByMonth.slice();
      var used = {};
      chosen.forEach(function (x) { used[x.i] = true; });
      var rest = indexed.filter(function (x) { return !used[x.i]; });
      var need = limit - chosen.length;
      for (var q = 0; q < need && rest.length; q++) {
        var ri = Math.floor((q + 1) * rest.length / (need + 1));
        if (ri >= rest.length) ri = rest.length - 1;
        chosen.push(rest[ri]);
        rest.splice(ri, 1);
      }
    }
    chosen.sort(function (a, b) {
      var ma = Number(a.p && a.p.month) || 0;
      var mb = Number(b.p && b.p.month) || 0;
      return ma !== mb ? ma - mb : a.i - b.i;
    });
    return chosen.map(function (x) { return x.p; });
  }

  // 奖状版式：静态坐标，单独列出以便测试边界
  var CERT = {
    width: 1080,
    height: 1440,
    frameOuter: 40,
    frameInner: 64,
    labelY: 120,
    titleY: 252,
    grantY: 336,
    nameY: 424,
    ruleY: 458,
    achTop: 600,
    achLineH: 88,
    achMax: 3,
    dateY: 1120,
    sealX: 848,
    sealY: 1150,
    sealR: 70,
    footerY: 1328
  };

  function certLayout(names) {
    var lines = [];
    var list = names || [];
    for (var i = 0; i < CERT.achMax; i++) {
      lines.push({ index: i, y: CERT.achTop + i * CERT.achLineH, text: list[i] || '' });
    }
    return {
      width: CERT.width,
      height: CERT.height,
      name: { x: CERT.width / 2, y: CERT.nameY },
      achievements: lines,
      date: { x: CERT.width / 2, y: CERT.dateY },
      seal: { x: CERT.sealX, y: CERT.sealY, r: CERT.sealR }
    };
  }

  // 逐字测量换行（中文无空格，按字宽切开），measure(str) 由调用方提供
  function wrapByMeasure(text, maxWidth, measure, maxLines) {
    var s = String(text == null ? '' : text);
    var lines = [];
    var line = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      var next = line + ch;
      if (measure(next) > maxWidth && line) {
        lines.push(line);
        line = ch;
        if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) return lines.slice(0, maxLines);
    return lines;
  }

  // JPEG APP1 EXIF 里的 DateTimeOriginal → { y, m, d }；解析不出返回 null（不猜）
  function parseExifDate(buffer) {
    try {
      if (!buffer || buffer.byteLength < 20) return null;
      var view = new DataView(buffer);
      if (view.getUint16(0, false) !== 0xFFD8) return null; // SOI
      var offset = 2;
      var length = view.byteLength;
      while (offset + 4 < length) {
        if (view.getUint8(offset) !== 0xFF) { offset++; continue; }
        var marker = view.getUint8(offset + 1);
        if (marker === 0xD8 || marker === 0x01) { offset += 2; continue; }
        var size = view.getUint16(offset + 2, false);
        if (marker === 0xE1) {
          // APP1: "Exif\0\0"
          var p = offset + 4;
          if (!(view.getUint32(p) === 0x45786966 && view.getUint16(p + 4, false) === 0)) { offset += 2 + size; continue; }
          return readTiffDate(view, p + 6, p - 6);
        }
        if (marker === 0xDA) return null; // SOS：元数据区结束
        offset += 2 + size;
      }
      return null;
    } catch (e) { return null; }
  }

  function readTiffDate(view, tiffStart, _base) {
    var little = view.getUint16(tiffStart, false) === 0x4949;
    function u16(o) { return view.getUint16(tiffStart + o, little); }
    function u32(o) { return view.getUint32(tiffStart + o, little); }
    if (u16(2) !== 42) return null;
    var ifd0 = u32(4);
    var exifIfd = null;
    var n = u16(ifd0);
    for (var i = 0; i < n; i++) {
      var entry = ifd0 + 2 + i * 12;
      var tag = u16(entry);
      if (tag === 0x8769) { exifIfd = u32(entry + 8); break; }
    }
    if (!exifIfd) return null;
    var m = u16(exifIfd);
    for (var j = 0; j < m; j++) {
      var e = exifIfd + 2 + j * 12;
      if (u16(e) !== 0x9003) continue; // DateTimeOriginal
      var count = u32(e + 4);
      var valueOff = u32(e + 8);
      if (count < 19) return null;
      var chars = [];
      for (var k = 0; k < 19; k++) chars.push(String.fromCharCode(view.getUint8(tiffStart + valueOff + k)));
      var text = chars.join(''); // "YYYY:MM:DD HH:MM:SS"
      var mm = /^(\d{4}):(\d{2}):(\d{2})/.exec(text);
      if (!mm) return null;
      return { year: Number(mm[1]), month: Number(mm[2]), day: Number(mm[3]) };
    }
    return null;
  }

  return {
    SEASONS: SEASONS,
    SEASON_LABEL: SEASON_LABEL,
    SEASON_RANGE: SEASON_RANGE,
    POSTER: POSTER,
    seasonOfMonth: seasonOfMonth,
    groupBySeason: groupBySeason,
    monthsLabel: monthsLabel,
    buildStats: buildStats,
    GRID: GRID,
    gridLayout: gridLayout,
    pickGridPhotos: pickGridPhotos,
    CERT: CERT,
    certLayout: certLayout,
    posterLayout: posterLayout,
    wrapByMeasure: wrapByMeasure,
    parseExifDate: parseExifDate
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = AnnualCore; }