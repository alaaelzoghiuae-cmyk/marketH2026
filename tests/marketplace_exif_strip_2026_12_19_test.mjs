import assert from 'node:assert';
import { inspectImage, stripImageMetadata } from '../api/_lib/marketplaceValidate.js';
import { readFileSync } from 'node:fs';

// JPEG fixture bearing EXIF (APP1) + XMP (APP1) + comment, SOF0 1280x591 like Ala's screenshot
function seg(marker, payload) {
  const len = payload.length + 2;
  return Buffer.concat([Buffer.from([0xff, marker, len >> 8, len & 0xff]), payload]);
}
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
  seg(0xe1, Buffer.from('Exif\0\0MM\0*\0\0\0\x08GPSDATA-SECRET', 'latin1')),
  seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>', 'latin1')),
  seg(0xfe, Buffer.from('secret comment', 'latin1')),
  seg(0xc0, Buffer.from([8, 591 >> 8, 591 & 0xff, 1280 >> 8, 1280 & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])),
  seg(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])),
  Buffer.from([0x11, 0x22, 0xff, 0x00, 0x33, 0xff, 0xd9]),
]);
const info = inspectImage(jpeg);
assert.equal(info.ok, true, 'EXIF JPEG must be accepted, not rejected');
assert.equal(info.width, 1280); assert.equal(info.height, 591);
assert.ok(!info.buffer.includes(Buffer.from('Exif')), 'EXIF stripped');
assert.ok(!info.buffer.includes(Buffer.from('GPSDATA')), 'GPS stripped');
assert.ok(!info.buffer.includes(Buffer.from('xmpmeta')), 'XMP stripped');
assert.ok(!info.buffer.includes(Buffer.from('secret comment')), 'comment stripped');
assert.ok(info.buffer.includes(Buffer.from('JFIF')), 'JFIF kept');
assert.ok(info.buffer.slice(-2).equals(Buffer.from([0xff, 0xd9])), 'EOI kept');

// PNG with eXIf + tEXt chunks
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
}
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(800, 0); ihdr.writeUInt32BE(600, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('eXIf', Buffer.from('GPSDATA')), chunk('tEXt', Buffer.from('k\0v')),
  chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0)),
]);
const pinfo = inspectImage(png);
assert.equal(pinfo.ok, true); assert.ok(!pinfo.buffer.includes(Buffer.from('GPSDATA')));

// WebP VP8X with EXIF/XMP chunks
function wchunk(type, data) {
  const head = Buffer.alloc(8); head.write(type, 0, 'latin1'); head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
const vp8x = Buffer.alloc(10); vp8x[0] = 0x0c; vp8x.writeUIntLE(799, 4, 3); vp8x.writeUIntLE(599, 7, 3);
const webpBody = Buffer.concat([Buffer.from('WEBP'), wchunk('VP8X', vp8x), wchunk('EXIF', Buffer.from('GPSDATA')), wchunk('XMP ', Buffer.from('<x/>'))]);
const riff = Buffer.alloc(8); riff.write('RIFF'); riff.writeUInt32LE(webpBody.length, 4);
const webp = Buffer.concat([riff, webpBody]);
const winfo = inspectImage(webp);
assert.equal(winfo.ok, true); assert.equal(winfo.width, 800);
assert.ok(!winfo.buffer.includes(Buffer.from('GPSDATA')));
assert.equal(winfo.buffer.readUInt32LE(4), winfo.buffer.length - 8, 'RIFF size fixed');

// No customer-facing EXIF jargon remains; API forwards cleaned image; client strips too
const validateSrc = readFileSync(new URL('../api/_lib/marketplaceValidate.js', import.meta.url), 'utf8');
assert.ok(!validateSrc.includes('أعد تحميلها من صفحة الرفع'));
const apiSrc = readFileSync(new URL('../api/marketplace.js', import.meta.url), 'utf8');
assert.ok(apiSrc.includes('p_image_data_url: img.dataUrl'));
assert.ok(apiSrc.includes('p_image_data_url: cleanImage'));
const clientSrc = readFileSync(new URL('../src/lib/imageCompress.js', import.meta.url), 'utf8');
assert.ok(clientSrc.includes('stripJpegMetadata'));

console.log('marketplace_exif_strip_2026_12_19_test: OK');
