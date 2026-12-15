/* 四季存档 2026 — 界面、Canvas 海报与平台 API 适配。
   容器约束：ES2017 / Chrome 61；无网络请求；无内联脚本；事件全部 addEventListener。 */
(function () {
  'use strict';

  var C = window.AnnualCore;
  if (!C) return;

  var COLORS = {
    paper: '#F7F2E9',
    paperDeep: '#EFE6D6',
    ink: '#1E1A15',
    muted: '#7A6E5F',
    line: '#DCCFB9',
    accent: '#C8402F',
    accentSoft: '#F3D9D2',
    white: '#FFFFFF'
  };
  var FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
  var SEASON_COLOR = { spring: '#7BA05B', summer: '#3F8FC4', autumn: '#C97B3A', winter: '#8A92A8' };
  var MAX_PHOTOS = 12;
  var MIN_CLIENT_SAVE = 9420;   // saveImageToPhotosAlbum / postNote 基线
  var MIN_CLIENT_STORAGE = 9460; // setStorage 基线
  var MIN_CLIENT_REWARD = 9533;  // rewardAuthor / setCloseRetentionEnabled 基线
  var STORAGE_KEY = 'annual2026.config.v1';

  var state = {
    mode: 'season',
    cert: { name: '我', awards: ['', '', ''] },
    photos: [],
    title: '我的 2026',
    mood: '',
    posterUrl: '',
    busy: false
  };

  var el = {};
  var rewardState = { shown: false, disabled: false, busy: false, retentionDone: false };

  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    window.clearTimeout(toast._t);
    toast._t = window.setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  // ---------- 客户端版本（按官方 §3.6 逐级判空，失败即“版本未知”，不回退） ----------
  function readBuildVersion(launchOptions) {
    var miniToolEnv = launchOptions && launchOptions.miniToolEnv;
    var value = miniToolEnv && miniToolEnv.buildVersion;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
    var version = Number(value);
    return Number.isSafeInteger(version) ? version : null;
  }

  function getBuildVersion() {
    var xhs = window.xhs;
    var sync = readBuildVersion(xhs && xhs.launchOptions);
    if (sync !== null) return Promise.resolve(sync);
    var miniTool = xhs && xhs.miniTool;
    if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') return Promise.resolve(null);
    return miniTool.getLaunchOptions().then(function (opts) {
      return readBuildVersion(opts);
    }).catch(function () { return null; });
  }

  function clientVersion(buildVersion) {
    return Number.isSafeInteger(buildVersion) && buildVersion > 0 ? Math.floor(buildVersion / 1000) : null;
  }

  function getMiniTool(minClientVersion, methods) {
    return getBuildVersion().then(function (build) {
      var cv = clientVersion(build);
      if (cv === null || cv < minClientVersion) return null;
      var mt = window.xhs && window.xhs.miniTool;
      if (!mt) return null;
      for (var i = 0; i < methods.length; i++) {
        if (typeof mt[methods[i]] !== 'function') return null;
      }
      return mt;
    });
  }

  // ---------- 读取照片 ----------
  function monthOfFile(file) {
    return new Date(file.lastModified || Date.now()).getMonth() + 1;
  }

  function arrayBufferOf(file) {
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { resolve(null); };
      reader.readAsArrayBuffer(file);
    });
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('decode-failed')); };
      img.src = url;
    });
  }

  // 统一缩到长边 ≤ 1024，控制内存；海报按 1080 宽绘制足够清晰
  function downscale(img, maxSide) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, maxSide / Math.max(w, h));
    if (scale >= 1) return { source: img, w: w, h: h };
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { source: canvas, w: canvas.width, h: canvas.height };
  }

  // 缩略图用 canvas 生成 dataURL，避免把原图 objectURL 留在页面里（12 张原图解码在手机上会吃内存）
  function makeThumb(source, maxSide) {
    var w = source.width || source.naturalWidth;
    var h = source.height || source.naturalHeight;
    var scale = Math.min(1, maxSide / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var ctx = c.getContext('2d');
    ctx.drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.78);
  }

  function addFiles(fileList) {
    var files = [];
    for (var i = 0; i < fileList.length; i++) files.push(fileList[i]);
    files = files.slice(0, Math.max(0, MAX_PHOTOS - state.photos.length));
    if (!files.length) { toast('最多 ' + MAX_PHOTOS + ' 张照片'); return; }

    var total = files.length;
    var added = [];
    var failed = 0;
    var heicFails = 0;
    if (el.count) el.count.textContent = '处理中 0 / ' + total;

    // 串行处理：一次只解码一张原图，避免 12 张 12MP 同时解码把手机内存打爆
    var chain = Promise.resolve();
    files.forEach(function (file, index) {
      chain = chain.then(function () {
        return loadOne(file, index, function (isHeic) { if (isHeic) heicFails++; }).then(function (photo) {
          if (photo) added.push(photo); else failed++;
          if (el.count) el.count.textContent = '处理中 ' + (index + 1) + ' / ' + total;
        });
      });
    });

    chain.then(function () {
      state.photos = state.photos.concat(added);
      renderPhotos();
      if (added.length) {
        resetPoster();
        toast('已加入 ' + added.length + ' 张' + (failed ? '，' + failed + ' 张无法读取' + (heicFails ? '（HEIC 请先转 JPG）' : '') : ''));
      } else {
        toast(heicFails ? '这是 HEIC 照片，当前环境解不了；请在相册里转成 JPG 再试' : '照片读取失败，请换一张试试');
      }
    }).catch(function () {
      toast('照片处理出错，请重试');
      renderPhotos();
    });
  }

  // 当浏览器不按 EXIF 方向解码时（老 Android WebView / Chrome 61 基线），手动把方向烘进像素
  function orientCanvas(img, orientation) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var swap = orientation >= 5 && orientation <= 8;
    var c = document.createElement('canvas');
    c.width = swap ? h : w;
    c.height = swap ? w : h;
    var ctx = c.getContext('2d');
    var m = {
      2: [-1, 0, 0, 1, w, 0],
      3: [-1, 0, 0, -1, w, h],
      4: [1, 0, 0, -1, 0, h],
      5: [0, 1, 1, 0, 0, 0],
      6: [0, 1, -1, 0, h, 0],
      7: [0, -1, -1, 0, h, w],
      8: [0, -1, 1, 0, 0, w]
    }[orientation] || [1, 0, 0, 1, 0, 0];
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(img, 0, 0);
    return c;
  }

  function looksHeic(file) {
    return /\.(heic|heif)$/i.test(file.name || '') || /^image\/(heic|heif)$/i.test(file.type || '');
  }

  function loadOne(file, index, onFail) {
    var isJpeg = /\.jpe?g$/i.test(file.name || '') || file.type === 'image/jpeg';
    var bufferJob = isJpeg ? arrayBufferOf(file) : Promise.resolve(null);
    return bufferJob.then(function (buffer) {
      var info = buffer ? C.parseJpegInfo(buffer) : null;
      var exifMonth = info && info.month ? info.month : null;
      var month = exifMonth || monthOfFile(file);
      var orientation = info && info.orientation ? info.orientation : 1;
      var url = URL.createObjectURL(file);
      return loadImage(url).then(function (img) {
        var source = img;
        if (orientation >= 5 && orientation <= 8 && info && info.rawWidth && info.rawHeight) {
          // 现代浏览器已按 EXIF 交换宽高（说明方向已应用）；老内核不会交换 → 需要自己转
          var appliedByBrowser = img.naturalWidth === info.rawHeight && img.naturalHeight === info.rawWidth;
          if (!appliedByBrowser) source = orientCanvas(img, orientation);
        }
        var scaled = downscale(source, 960);
        var thumb = '';
        try { thumb = makeThumb(scaled.source, 160); } catch (e) { thumb = url; }
        if (thumb !== url) URL.revokeObjectURL(url);
        return {
          id: 'p' + Date.now() + '-' + index,
          name: file.name || 'photo',
          thumb: thumb,
          source: scaled.source,
          w: scaled.w,
          h: scaled.h,
          month: month,
          monthSource: exifMonth ? 'exif' : 'mtime',
          season: C.seasonOfMonth(month)
        };
      }).catch(function () {
        URL.revokeObjectURL(url);
        if (onFail) onFail(looksHeic(file));
        return null;
      });
    });
  }

  function cycleSeason(photo) {
    var order = ['spring', 'summer', 'autumn', 'winter'];
    var idx = order.indexOf(photo.season);
    photo.season = order[(idx + 1) % order.length];
    renderPhotos();
    resetPoster();
  }

  function removePhoto(photo) {
    state.photos = state.photos.filter(function (p) { return p.id !== photo.id; });
    if (photo.url) URL.revokeObjectURL(photo.url); // 兼容旧数据；新数据只有 thumb
    renderPhotos();
    resetPoster();
  }

  // ---------- 海报渲染 ----------
  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawCover(ctx, img, x, y, w, h) {
    var iw = img.width || img.naturalWidth;
    var ih = img.height || img.naturalHeight;
    var scale = Math.max(w / iw, h / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  function setFont(ctx, size, weight) {
    ctx.font = (weight || 600) + ' ' + size + 'px ' + FONT;
  }

  function letterSpacingText(ctx, text, x, y, spacing) {
    var cx = x;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + spacing;
    }
    return cx - spacing;
  }

  function measureIn(ctx, str) { return ctx.measureText(str).width; }

  function renderPoster() {
    var W = C.POSTER.width;
    var H = C.POSTER.height;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    // 纸面与细框
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);

    // 极淡的点阵（纸面质感），只在帧内
    ctx.fillStyle = 'rgba(30,26,21,0.045)';
    for (var gy = 48; gy < H - 44; gy += 54) {
      for (var gx = 48; gx < W - 44; gx += 54) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    // 顶部标签
    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 21, 600);
    letterSpacingText(ctx, 'ANNUAL ARCHIVE', C.POSTER.padX, C.POSTER.labelY, 6);
    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 19, 400);
    ctx.textAlign = 'right';
    ctx.fillText('四季存档 · 2026', W - C.POSTER.padX, C.POSTER.labelY);
    ctx.textAlign = 'left';

    // 年份
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 132, 700);
    ctx.fillText('2026', C.POSTER.padX - 6, C.POSTER.topYearY);
    ctx.fillStyle = COLORS.accent;
    ctx.fillRect(C.POSTER.padX, C.POSTER.topYearY + 22, 96, 8);

    // 标题与心情（最多两行，超长自动截断并加省略号）
    var title = (state.title || '').trim() || '我的 2026';
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 46, 700);
    var titleMax = W - C.POSTER.padX * 2;
    var titleLines = C.wrapByMeasure(title, titleMax, function (s) { return measureIn(ctx, s); }, 1);
    var titleLine = titleLines.length ? titleLines[0] : title;
    if (measureIn(ctx, title) > titleMax && titleLine.length) {
      titleLine = titleLine.slice(0, Math.max(1, titleLine.length - 1)) + '…';
    }
    ctx.fillText(titleLine, C.POSTER.padX, C.POSTER.titleY);

    var mood = (state.mood || '').trim();
    if (mood) {
      ctx.fillStyle = COLORS.muted;
      setFont(ctx, 27, 400);
      var lines = C.wrapByMeasure(mood, titleMax, function (s) { return measureIn(ctx, s); }, 2);
      for (var li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], C.POSTER.padX, C.POSTER.quoteY + li * 40);
      }
    }

    // 季节行
    var bySeason = C.groupBySeason(state.photos);
    var counts = {};
    C.SEASONS.forEach(function (s) { counts[s] = bySeason[s].length; });
    var layout = C.posterLayout(counts);

    for (var r = 0; r < layout.rows.length; r++) {
      var row = layout.rows[r];
      var seasonKey = row.season;
      var photos = bySeason[seasonKey];

      // 标签区：季节色条 + 季节字 + 月份范围
      ctx.textAlign = 'left';
      ctx.fillStyle = SEASON_COLOR[seasonKey] || COLORS.accent;
      roundRect(ctx, C.POSTER.padX, row.y + 16, 44, 6, 3);
      ctx.fill();
      ctx.fillStyle = COLORS.ink;
      setFont(ctx, 54, 700);
      ctx.fillText(C.SEASON_LABEL[seasonKey], C.POSTER.padX, row.y + 70);
      ctx.fillStyle = COLORS.muted;
      setFont(ctx, 19, 400);
      ctx.fillText(C.SEASON_RANGE[seasonKey], C.POSTER.padX, row.y + 104);

      // 照片槽位（空槽画虚线，保持版式完整）
      for (var s = 0; s < row.slots.length; s++) {
        var slot = row.slots[s];
        var photo = slot.filled ? photos[s] : null;
        if (photo && photo.source) {
          ctx.save();
          roundRect(ctx, slot.x, slot.y, slot.w, slot.h, 14);
          ctx.clip();
          drawCover(ctx, photo.source, slot.x, slot.y, slot.w, slot.h);
          ctx.restore();
          ctx.strokeStyle = 'rgba(30,26,21,0.10)';
          ctx.lineWidth = 1;
          roundRect(ctx, slot.x + 0.5, slot.y + 0.5, slot.w - 1, slot.h - 1, 14);
          ctx.stroke();
          ctx.fillStyle = COLORS.muted;
          setFont(ctx, 15, 400);
          ctx.fillText(photo.month + ' 月', slot.x + 2, slot.y + slot.h + C.POSTER.slotCaption);
        } else {
          ctx.save();
          ctx.setLineDash([8, 7]);
          ctx.strokeStyle = COLORS.line;
          ctx.lineWidth = 2;
          roundRect(ctx, slot.x + 1, slot.y + 1, slot.w - 2, slot.h - 2, 14);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = COLORS.muted;
          setFont(ctx, 19, 400);
          ctx.textAlign = 'center';
          ctx.fillText(row.count === 0 ? '留白待填' : '收进这里', slot.x + slot.w / 2, slot.y + slot.h / 2 + 7);
          ctx.textAlign = 'left';
          ctx.restore();
        }
      }

      // 多余照片只提示数量，不进海报（照片过多会挤掉版式）
      if (photos.length > 3) {
        ctx.fillStyle = COLORS.muted;
        setFont(ctx, 17, 400);
        ctx.textAlign = 'right';
        ctx.fillText('另有 ' + (photos.length - 3) + ' 张未入图', C.POSTER.width - C.POSTER.padX, row.y + 92);
        ctx.textAlign = 'left';
      }

      // 分隔线
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(C.POSTER.padX, row.y + row.h - 6);
      ctx.lineTo(C.POSTER.width - C.POSTER.padX, row.y + row.h - 6);
      ctx.stroke();
    }

    // 统计行
    var stats = C.buildStats(state.photos);
    var statsText = stats.count === 0
      ? '还没有照片 · 选几张，四季会自动归位'
      : stats.count + ' 张照片 · 覆盖 ' + stats.monthsCovered + ' 个月' +
        (stats.busiestMonth && stats.busiestCount > 1 ? ' · 最常在 ' + stats.busiestMonth + ' 月（' + stats.busiestCount + ' 张）' : '');
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 24, 600);
    ctx.fillText(statsText, C.POSTER.padX, C.POSTER.statsY);

    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 18, 400);
    ctx.textAlign = 'right';
    ctx.fillText('四季存档 2026 · 照片不上传', W - C.POSTER.padX, C.POSTER.statsY);
    ctx.textAlign = 'left';

    return canvas;
  }

  function renderGridPoster() {
    var W = C.GRID.width;
    var H = C.GRID.height;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(30,26,21,0.045)';
    for (var gy = 48; gy < H - 44; gy += 54) {
      for (var gx = 48; gx < W - 44; gx += 54) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 21, 600);
    letterSpacingText(ctx, 'NINE MOMENTS', C.POSTER.padX, C.POSTER.labelY, 6);
    setFont(ctx, 19, 400);
    ctx.textAlign = 'right';
    ctx.fillText('四季存档 · 2026', W - C.POSTER.padX, C.POSTER.labelY);
    ctx.textAlign = 'left';

    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 96, 700);
    ctx.fillText('2026', C.POSTER.padX - 4, 196);
    ctx.fillStyle = COLORS.accent;
    ctx.fillRect(C.POSTER.padX, 208, 80, 7);

    var title = (state.title || '').trim() || '我的 2026';
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 40, 700);
    var maxW = W - C.POSTER.padX * 2;
    var titleLines = C.wrapByMeasure(title, maxW, function (s) { return measureIn(ctx, s); }, 1);
    var titleLine = titleLines.length ? titleLines[0] : title;
    if (measureIn(ctx, title) > maxW && titleLine.length) {
      titleLine = titleLine.slice(0, Math.max(1, titleLine.length - 1)) + '…';
    }
    ctx.fillText(titleLine, C.POSTER.padX, 262);

    var mood = (state.mood || '').trim();
    if (mood) {
      ctx.fillStyle = COLORS.muted;
      setFont(ctx, 24, 400);
      var lines = C.wrapByMeasure(mood, maxW, function (s) { return measureIn(ctx, s); }, 2);
      for (var li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], C.POSTER.padX, 300 + li * 30);
      }
    }

    var picked = C.pickGridPhotos(state.photos, 9);
    var layout = C.gridLayout(picked.length);
    for (var i = 0; i < layout.cells.length; i++) {
      var cell = layout.cells[i];
      var photo = cell.filled ? picked[i] : null;
      if (photo && photo.source) {
        ctx.save();
        roundRect(ctx, cell.x, cell.y, cell.w, cell.h, 14);
        ctx.clip();
        drawCover(ctx, photo.source, cell.x, cell.y, cell.w, cell.h);
        ctx.restore();
        ctx.strokeStyle = 'rgba(30,26,21,0.10)';
        ctx.lineWidth = 1;
        roundRect(ctx, cell.x + 0.5, cell.y + 0.5, cell.w - 1, cell.h - 1, 14);
        ctx.stroke();

        var label = photo.month + ' 月';
        setFont(ctx, 15, 600);
        var pillW = Math.max(56, measureIn(ctx, label) + 22);
        ctx.fillStyle = 'rgba(30,26,21,0.62)';
        roundRect(ctx, cell.x + 12, cell.y + cell.h - 40, pillW, 28, 8);
        ctx.fill();
        ctx.fillStyle = COLORS.white;
        ctx.fillText(label, cell.x + 23, cell.y + cell.h - 20);
      } else {
        ctx.save();
        ctx.setLineDash([8, 7]);
        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = 2;
        roundRect(ctx, cell.x + 1, cell.y + 1, cell.w - 2, cell.h - 2, 14);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COLORS.muted;
        setFont(ctx, 18, 400);
        ctx.textAlign = 'center';
        ctx.fillText('留白', cell.x + cell.w / 2, cell.y + cell.h / 2 + 6);
        ctx.textAlign = 'left';
        ctx.restore();
      }
    }

    var stats = C.buildStats(state.photos);
    var statsText = stats.count === 0
      ? '还没有照片 · 选几张，自动挑 9 张铺满'
      : stats.count + ' 张照片 · 铺 ' + picked.length + ' 格' +
        (stats.count > 9 ? '（从 ' + stats.count + ' 张里挑）' : '') +
        (stats.busiestMonth && stats.busiestCount > 1 ? ' · 最常在 ' + stats.busiestMonth + ' 月' : '');
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 22, 600);
    ctx.fillText(statsText, C.POSTER.padX, C.GRID.statsY);
    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 16, 400);
    ctx.textAlign = 'right';
    ctx.fillText('四季存档 2026 · 照片不上传', W - C.POSTER.padX, C.GRID.statsY);
    ctx.textAlign = 'left';

    return canvas;
  }

  // ---------- 奖状版式 ----------
  function centerSpaced(ctx, text, y, spacing) {
    var total = 0;
    for (var i = 0; i < text.length; i++) total += measureIn(ctx, text.charAt(i)) + (i ? spacing : 0);
    var x = (C.CERT.width - total) / 2;
    for (var k = 0; k < text.length; k++) {
      ctx.fillText(text.charAt(k), x, y);
      x += measureIn(ctx, text.charAt(k)) + spacing;
    }
  }

  function fitLine(ctx, text, maxWidth) {
    if (measureIn(ctx, text) <= maxWidth) return text;
    var out = text;
    while (out.length && measureIn(ctx, out + '…') > maxWidth) out = out.slice(0, out.length - 1);
    return out + '…';
  }

  function renderCertPoster() {
    var W = C.CERT.width;
    var H = C.CERT.height;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(30,26,21,0.045)';
    for (var gy = 48; gy < H - 44; gy += 54) {
      for (var gx = 48; gx < W - 44; gx += 54) {
        ctx.beginPath(); ctx.arc(gx, gy, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 双线边框（外粗内细）
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(C.CERT.frameOuter, C.CERT.frameOuter, W - C.CERT.frameOuter * 2, H - C.CERT.frameOuter * 2);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(C.CERT.frameInner, C.CERT.frameInner, W - C.CERT.frameInner * 2, H - C.CERT.frameInner * 2);

    // 背景水印：巨大的 2026，填补中段空白（透明度很低）
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'center';
    setFont(ctx, 420, 700);
    ctx.fillText('2026', W / 2, 1010);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 21, 600);
    centerSpaced(ctx, 'ANNUAL AWARD', C.CERT.labelY, 7);

    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 82, 700);
    ctx.fillText('年度奖状', W / 2, C.CERT.titleY);
    ctx.fillStyle = COLORS.accent;
    ctx.fillRect(W / 2 - 60, C.CERT.titleY + 26, 120, 7);

    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 24, 400);
    ctx.fillText('授予', W / 2, C.CERT.grantY);

    var name = (state.cert.name || '').trim() || '我';
    name = fitLine(ctx, name.slice(0, 16), 700);
    ctx.fillStyle = COLORS.ink;
    setFont(ctx, 66, 700);
    ctx.fillText(name, W / 2, C.CERT.nameY);

    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 210, C.CERT.ruleY);
    ctx.lineTo(W / 2 + 210, C.CERT.ruleY);
    ctx.stroke();

    var awards = state.cert.awards || [];
    var hasAward = false;
    for (var i = 0; i < C.CERT.achMax; i++) {
      var text = (awards[i] || '').trim();
      if (!text) continue;
      hasAward = true;
      ctx.fillStyle = COLORS.ink;
      setFont(ctx, 30, 500);
      var line = fitLine(ctx, text.slice(0, 28), 820);
      ctx.fillText('· ' + line + ' ·', W / 2, C.CERT.achTop + i * C.CERT.achLineH);
    }
    if (!hasAward) {
      ctx.fillStyle = COLORS.muted;
      setFont(ctx, 26, 400);
      ctx.fillText('写下今年最想被记住的三件事', W / 2, C.CERT.achTop + 10);
    }

    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 24, 400);
    ctx.fillText('2026 年 12 月', W / 2, C.CERT.dateY);

    // 印章
    var sx = C.CERT.sealX;
    var sy = C.CERT.sealY;
    var r = C.CERT.sealR;
    ctx.save();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(sx, sy, r - 8, 0, Math.PI * 2); ctx.stroke();
    ctx.translate(sx, sy);
    ctx.rotate(-0.18);
    ctx.fillStyle = COLORS.accent;
    setFont(ctx, 20, 700);
    ctx.fillText('四季存档', 0, -6);
    setFont(ctx, 22, 700);
    ctx.fillText('2026', 0, 26);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.muted;
    setFont(ctx, 18, 400);
    ctx.fillText('本机生成 · 不上传', C.CERT.frameInner + 12, C.CERT.footerY);
    ctx.textAlign = 'right';
    ctx.fillText('四季存档 2026', W - C.CERT.frameInner - 12, C.CERT.footerY);
    ctx.textAlign = 'left';
    return canvas;
  }

  function generate() {
    if (state.busy) return;
    state.busy = true;
    el.generate.disabled = true;
    el.status.textContent = '正在排版…';
    window.setTimeout(function () {
      try {
        var canvas = state.mode === 'grid' ? renderGridPoster() : (state.mode === 'cert' ? renderCertPoster() : renderPoster());
        state.posterUrl = canvas.toDataURL('image/png');
        el.preview.src = state.posterUrl;
        el.previewWrap.classList.add('ready');
        el.save.disabled = false;
        el.post.disabled = false;
        el.status.textContent = state.photos.length ? '海报已生成，可以保存或发笔记' : '空白模板已生成，先加照片更好看';
        if (state.photos.length) maybeShowReward();
      } catch (err) {
        el.status.textContent = '生成失败：' + (err && err.message ? err.message : '未知错误');
      }
      state.busy = false;
      el.generate.disabled = false;
    }, 30);
  }

  function resetPoster() {
    state.posterUrl = '';
    el.preview.removeAttribute('src');
    el.previewWrap.classList.remove('ready');
    el.save.disabled = true;
    el.post.disabled = true;
    el.status.textContent = '';
  }

  // ---------- 保存 / 发笔记 ----------
  function base64Only(dataUrl) {
    var idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  }

  function savePoster() {
    if (!state.posterUrl) { toast('先生成海报'); return; }
    var dataUrl = state.posterUrl;
    if (!window.xhs) { downloadFallback(dataUrl); return; }
    getMiniTool(MIN_CLIENT_SAVE, ['writeTempFile', 'saveImageToPhotosAlbum']).then(function (mt) {
      if (!mt) { toast('当前小红书版本不支持保存到相册，请升级 App 后重试'); return; }
      return mt.writeTempFile({ data: dataUrl }).then(function (res) {
        var filePath = res && res.filePath;
        if (!filePath) throw new Error('临时文件写入失败');
        return mt.saveImageToPhotosAlbum({ filePath: filePath });
      }).then(function () {
        toast('已保存到相册');
      }).catch(function (err) {
        toast('保存失败：' + (err && err.message ? err.message : '请重试'));
      });
    });
  }

  function downloadFallback(dataUrl) {
    var a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'annual-2026.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast('当前不在小红书内，已按图片下载');
  }

  function noteContent() {
    var title = (state.title || '').trim() || '我的 2026';
    var mood = (state.mood || '').trim();
    var lines = [];
    lines.push(title);
    if (mood) lines.push(mood);
    if (state.mode === 'cert') {
      lines.push('给自己发一张 2026 年度奖状：名字和三件小事，都值得被记住。');
      lines.push('#年度存档小工具大赏 #2026值得奖奖 #2026年度回忆');
    } else if (state.mode === 'grid') {
      lines.push('从一年的照片里挑 9 张，铺成一张年度九宫格。');
      lines.push('#年度存档小工具大赏 #我的年度瞬间 #2026年度回忆');
    } else {
      lines.push('把 2026 的照片摊开，四季自己归位。');
      lines.push('#年度存档小工具大赏 #存档我的春夏秋冬 #2026年度回忆');
    }
    return lines.join('\n').slice(0, 1000);
  }

  function postNote() {
    if (!state.posterUrl) { toast('先生成海报'); return; }
    if (!window.xhs) { toast('发笔记需在小红书 App 内打开本工具'); return; }
    getMiniTool(MIN_CLIENT_SAVE, ['writeTempFile', 'postNote']).then(function (mt) {
      if (!mt) { toast('当前小红书版本不支持发笔记，请升级 App 后重试'); return; }
      return mt.writeTempFile({ data: state.posterUrl }).then(function (res) {
        var filePath = res && res.filePath;
        if (!filePath) throw new Error('图片写入失败');
        return mt.postNote({
          title: (state.title || '我的 2026').slice(0, 20),
          content: noteContent(),
          pageType: 'photo_publish',
          mediaInfo: { image_resources: [{ url: filePath }] }
        });
      }).then(function () {
        toast('已打开发布页，记得带上话题');
      }).catch(function (err) {
        toast('发笔记失败：' + (err && err.message ? err.message : '请重试'));
      });
    });
  }

  // ---------- 本地缓存（容器 Storage；失败不设浏览器回退） ----------
  function loadConfig() {
    getMiniTool(MIN_CLIENT_STORAGE, ['getStorage']).then(function (mt) {
      if (!mt) return null;
      return mt.getStorage({ key: STORAGE_KEY }).then(function (res) {
        var raw = res && res.data;
        if (raw === null || raw === undefined || raw === '') return null;
        var cfg = JSON.parse(raw);
        return cfg && typeof cfg === 'object' ? cfg : null;
      });
    }).then(function (cfg) {
      if (!cfg) return;
      if (typeof cfg.title === 'string' && cfg.title.trim()) { state.title = cfg.title; el.title.value = cfg.title; }
      if (typeof cfg.mood === 'string') { state.mood = cfg.mood; el.mood.value = cfg.mood; }
      if (cfg.cert && typeof cfg.cert === 'object') {
        state.cert = { name: String(cfg.cert.name || '我').slice(0, 16), awards: [0, 1, 2].map(function (i) { return String((cfg.cert.awards || [])[i] || '').slice(0, 28); }) };
        if (el.certName) el.certName.value = state.cert.name;
        for (var ai = 0; ai < 3; ai++) { if (el.awards && el.awards[ai]) el.awards[ai].value = state.cert.awards[ai]; }
      }
      if (cfg.mode === 'grid' || cfg.mode === 'season' || cfg.mode === 'cert') setMode(cfg.mode, true);
    }).catch(function () {
      // 读取失败不代表没有历史数据：保留当前状态，不覆盖、不改读浏览器存储
    });
  }

  function saveConfig() {
    getMiniTool(MIN_CLIENT_STORAGE, ['setStorage']).then(function (mt) {
      if (!mt) return false;
      var data = JSON.stringify({ title: state.title, mood: state.mood, mode: state.mode, cert: state.cert });
      return mt.setStorage({ key: STORAGE_KEY, data: data }).then(function (res) {
        return !!res && res.errMsg === 'setStorage:ok';
      });
    }).catch(function () { return false; });
  }

  // ---------- 赞赏（平台内测能力，入口只在确认可用后展示） ----------
  function maybeShowReward() {
    if (rewardState.shown || rewardState.disabled || !el.reward) return;
    if (!window.xhs) return; // 浏览器演示环境：不展示，也不禁用，等真客户端再判断
    getMiniTool(MIN_CLIENT_REWARD, ['rewardAuthor']).then(function (mt) {
      if (!mt) { rewardState.disabled = true; return; }
      rewardState.shown = true;
      el.reward.hidden = false;
    });
  }

  function enableCloseRetention() {
    if (rewardState.retentionDone) return;
    rewardState.retentionDone = true;
    getMiniTool(MIN_CLIENT_REWARD, ['setCloseRetentionEnabled']).then(function (mt) {
      if (!mt) return;
      return mt.setCloseRetentionEnabled({ enabled: true });
    }).catch(function () {
      // 赞赏挽留只是机会点，失败不影响核心功能
    });
  }

  function onReward() {
    if (rewardState.busy || !window.xhs) return;
    rewardState.busy = true;
    getMiniTool(MIN_CLIENT_REWARD, ['rewardAuthor']).then(function (mt) {
      if (!mt) {
        rewardState.disabled = true;
        el.reward.hidden = true;
        toast('当前环境暂不支持赞赏');
        return null;
      }
      return mt.rewardAuthor().then(function () {
        toast('谢谢支持 ♥');
        enableCloseRetention();
      }).catch(function () {
        // 方法存在不代表已开通：失败即隐藏入口，避免反复打扰
        rewardState.disabled = true;
        el.reward.hidden = true;
        toast('当前小工具暂未开通赞赏');
      });
    }).catch(function () {}).then(function () {
      rewardState.busy = false;
    });
  }

  // ---------- 版式切换 ----------
  function setMode(mode, silent) {
    state.mode = mode === 'grid' ? 'grid' : (mode === 'cert' ? 'cert' : 'season');
    var btns = [['season', el.modeSeason], ['grid', el.modeGrid], ['cert', el.modeCert]];
    btns.forEach(function (pair) {
      if (!pair[1]) return;
      var on = state.mode === pair[0];
      pair[1].classList.toggle('active', on);
      pair[1].setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (el.modeHint) {
      el.modeHint.textContent = state.mode === 'grid'
        ? '九宫格：从照片里自动挑 9 张，按月份顺序铺满'
        : (state.mode === 'cert'
          ? '年度奖状：写下名字与三件成就，生成一张给自己的奖状'
          : '四季档：按拍摄月份自动归到春 / 夏 / 秋 / 冬');
    }
    if (el.certCard) el.certCard.hidden = state.mode !== 'cert';
    if (el.textCard) el.textCard.hidden = state.mode === 'cert';
    if (!silent) {
      resetPoster();
      saveConfig();
    }
  }

  // ---------- 渲染 ----------
  function renderPhotos() {
    el.count.textContent = state.photos.length ? state.photos.length + ' / ' + MAX_PHOTOS : '还没选照片';
    el.strip.innerHTML = '';
    state.photos.forEach(function (photo) {
      var item = document.createElement('li');
      item.className = 'photo';

      var img = document.createElement('img');
      img.src = photo.thumb;
      img.alt = photo.name;
      item.appendChild(img);

      var badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'badge';
      badge.textContent = C.SEASON_LABEL[photo.season];
      badge.setAttribute('aria-label', '切换季节，当前' + C.SEASON_LABEL[photo.season]);
      badge.addEventListener('click', function () { cycleSeason(photo); });
      item.appendChild(badge);

      var month = document.createElement('span');
      month.className = 'month';
      month.textContent = photo.month + ' 月';
      item.appendChild(month);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '×';
      del.setAttribute('aria-label', '移除这张照片');
      del.addEventListener('click', function () { removePhoto(photo); });
      item.appendChild(del);

      el.strip.appendChild(item);
    });
  }

  function init() {
    el = {
      pick: $('pick'), file: $('file'), strip: $('strip'), count: $('count'),
      title: $('title'), mood: $('mood'), generate: $('generate'),
      preview: $('preview'), previewWrap: $('previewWrap'),
      save: $('save'), post: $('post'), status: $('status'), toast: $('toast'),
      modeSeason: $('modeSeason'), modeGrid: $('modeGrid'), modeCert: $('modeCert'), modeHint: $('modeHint'), reward: $('reward'),
      certCard: $('certCard'), textCard: $('textCard'), certName: $('certName'),
      awards: [$('award0'), $('award1'), $('award2')]
    };
    if (!el.file || !el.generate) return;

    el.pick.addEventListener('click', function () { el.file.click(); });
    el.file.addEventListener('change', function () {
      if (el.file.files && el.file.files.length) addFiles(el.file.files);
      el.file.value = '';
    });
    el.title.addEventListener('input', function () {
      state.title = el.title.value.slice(0, 20);
      if (state.posterUrl) resetPoster();
    });
    el.mood.addEventListener('input', function () {
      state.mood = el.mood.value.slice(0, 60);
      if (state.posterUrl) resetPoster();
    });
    el.generate.addEventListener('click', generate);
    if (el.modeSeason) el.modeSeason.addEventListener('click', function () { setMode('season'); });
    if (el.modeGrid) el.modeGrid.addEventListener('click', function () { setMode('grid'); });
    if (el.modeCert) el.modeCert.addEventListener('click', function () { setMode('cert'); });
    if (el.certName) el.certName.addEventListener('input', function () {
      state.cert.name = el.certName.value.slice(0, 16);
      if (state.posterUrl) resetPoster();
    });
    (el.awards || []).forEach(function (input, i) {
      if (!input) return;
      input.addEventListener('input', function () {
        state.cert.awards[i] = input.value.slice(0, 28);
        if (state.posterUrl) resetPoster();
      });
    });
    el.save.addEventListener('click', savePoster);
    el.post.addEventListener('click', postNote);
    if (el.reward) el.reward.addEventListener('click', onReward);

    el.save.disabled = true;
    el.post.disabled = true;
    setMode(state.mode, true);
    renderPhotos();
    loadConfig();
    saveConfig();

    // 拖拽图片（桌面浏览器方便调试）
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();