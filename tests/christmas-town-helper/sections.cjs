'use strict';
// The installable file is the single source. Exercise its own modules.
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../../christmas-town-helper.user.js'), 'utf8');
function section(begin, end) {
  const start = source.indexOf(begin);
  const finish = source.indexOf(end, start + 1);
  if (start < 0 || finish <= start) throw new Error('Cannot locate section ' + begin);
  return source.slice(start, finish);
}
module.exports = {
  puzzles: section('const CTPuzzles =', '/* Passive observation only'),
  network: section('const CTNetwork =', '// Word list and guide destinations'),
  boards: section('// Best-effort readers for visible', '// Word tools never write')
};
