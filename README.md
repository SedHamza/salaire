# Salaire

A private monthly budget that runs entirely in the browser. Data is encrypted on the device. If the optional sync is turned on, only the encrypted copy is sent to the sync server (`supabase.sql`).

Tests: `node --test test.js`

Receipt reading uses [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), in `ocr/`.
