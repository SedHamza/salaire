// Reads a photo on this device. The photo is never stored or sent anywhere.
(function () {
  let lib;
  const load = () => lib || (lib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('ocr')); }; document.head.append(s); }));

  async function toGrey(file) {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = 2000 / Math.max(img.width, img.height);
    const w = Math.round(img.width * k), h = Math.round(img.height * k), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h); img.close();
    const p = g.getImageData(0, 0, w, h).data, a = new Float32Array(w * h);
    for (let n = 0; n < a.length; n++) a[n] = p[n * 4] * .3 + p[n * 4 + 1] * .59 + p[n * 4 + 2] * .11;
    return { a, w, h };
  }
  function blur({ a, w, h }) { // removes the grain of phone photos
    const o = new Float32Array(a);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = (a[i] * 4 + 2 * (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) + a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) / 16; }
    return { a: o, w, h };
  }
  function level({ a, w, h }) { // divides by the local brightness: removes shadows
    const s = new Float64Array((w + 1) * (h + 1)), R = Math.round(w / 25), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += a[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + r; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      const mean = (s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)) || 1;
      o[y * w + x] = Math.max(0, Math.min(255, 255 * (1 + (a[y * w + x] / mean - .95) * 1.6)));
    }
    return { a: o, w, h };
  }
  function toCanvas({ a, w, h }) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), d = g.createImageData(w, h);
    for (let n = 0; n < a.length; n++) { d.data[n * 4] = d.data[n * 4 + 1] = d.data[n * 4 + 2] = a[n]; d.data[n * 4 + 3] = 255; }
    g.putImageData(d, 0, 0); return c;
  }

  window.Scan = {
    usable: location.protocol !== 'file:',
    async read(file, progress) {
      await load();
      // The library reports a failed download only through errorHandler, so turn it (and a stall) into a normal error.
      let fail, worker, step = 0, over = false; const broken = new Promise((_, no) => { fail = e => no(new Error(String(e && e.message || e))); }), limit = setTimeout(() => fail('timeout'), 90000);
      broken.catch(() => {});
      const at = f => new URL('ocr/' + f, document.baseURI).href;
      const starting = Tesseract.createWorker('fra', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', gzip: true, errorHandler: e => fail(e), logger: m => { if (m.status === 'recognizing text' && progress) progress(Math.min(1, (step + m.progress) / Math.max(2, step + 1))); } });
      starting.then(w => { if (over) w.terminate(); }, () => {});
      try {
        worker = await Promise.race([starting, broken]);
        // The photo is read in different ways; the total is trusted only when two readings agree.
        const soft = blur(await toGrey(file)), flat = level(blur(soft)), reads = [];
        for (const [img, mode] of [[flat, '4'], [soft, '6'], [flat, '6']]) {
          step = reads.length;
          await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' });
          reads.push(Receipt.parse((await Promise.race([worker.recognize(toCanvas(img), { rotateAuto: true }), broken])).data.text));
          if (Receipt.agree(reads)) break;
        }
        return Receipt.merge(reads);
      } finally { over = true; clearTimeout(limit); if (worker) worker.terminate(); }
    }
  };
})();
