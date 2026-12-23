const JSZip = require('./frontend/node_modules/jszip');
const fs = require('fs');
const b = fs.readFileSync('frontend/public/export/export_detaille.xlsx');
JSZip.loadAsync(b).then(z => z.file('xl/worksheets/sheet1.xml').async('string')).then(s => {
  const m = s.match(/<row r="1"[^>]*>([\s\S]*?)<\/row>/);
  console.log(m ? m[1].substring(0, 1500) : 'NO ROW 1');
});