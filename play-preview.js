'use strict';

const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');

const publicDir = path.join(__dirname, 'public');
const read = (file) => readFileSync(path.join(__dirname, file), 'utf8');
const readPublic = (file) => readFileSync(path.join(publicDir, file), 'utf8');
const scriptTag = (source) => '<script>' + source + '</script>';
const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

function makePreview() {
  const mock = read('preview-socket.js');
  function embed(page) {
    return readPublic(page)
      .replace(/<link rel="stylesheet" href="\/([^"]+)">/g, (_, file) => '<style>' + readPublic(file) + '</style>')
      .replace('<script src="/socket.io/socket.io.js"></script>', scriptTag(mock))
      .replace(/<script src="\/(js\/[^"]+)"><\/script>/g, (_, file) => scriptTag(readPublic(file)
        .replace(/\blocalStorage\b/g, 'demoStorage')
        .replace("img.src = '/qr?t=' + encodeURIComponent(joinUrl)", "img.closest('.qr-card').hidden = true")))
      .replace(/<img src="\/img\/logo\.svg"[^>]*>/g, '')
      .replace(/<a class="trial-link"[^>]*>[^<]*<\/a>/, '')
      .replace('id="cJoin"', 'id="cJoin" style="display:none"');
  }

  const pages = { phone: embed('index.html'), screen: embed('screen.html') };
  const img = path.join(publicDir, 'img');
  const art = Object.fromEntries(readdirSync(img)
    .filter((file) => /^(hero-|gorilla-|palm-|pov-|island-depth\.webp$|coconut\.webp$)/.test(file))
    .map((file) => [file, 'data:image/webp;base64,' + readFileSync(path.join(img, file)).toString('base64')]));
  const html = Buffer.from(read('preview.html')
    .replace('__CHILD_SOURCE__', () => json(pages))
    .replace('__CHILD_ART__', () => json(art)));
  return { html, zip: gzipSync(html) };
}

let preview;
module.exports = (req, res) => {
  preview ||= makePreview();
  const compressed = req.acceptsEncodings('gzip', 'identity') === 'gzip';
  res.vary('Accept-Encoding').type('html');
  if (compressed) res.set('Content-Encoding', 'gzip');
  res.send(compressed ? preview.zip : preview.html);
};
