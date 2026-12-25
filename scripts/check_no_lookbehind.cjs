// Safari learned regex lookbehind ("(?<=x)", "(?<!x)") in iOS 16.4. On an older iPad it is an error that leaves a white page, so the app must not use it.
//   node scripts/check_no_lookbehind.cjs
const fs = require('fs'), path = require('path');
const bad = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.tsx?$/.test(f) && !/(known-issues|changelog)\.ts$/.test(f)) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (/\(\?<[=!]/.test(l) && !/^\s*(\/\/|\*)/.test(l)) bad.push(`${f.replace(/\\/g, '/')}:${i + 1}  ${l.trim().slice(0, 120)}`);
    });
  }
})(path.join(__dirname, '..', 'src'));
bad.forEach(b => console.log('  WRONG ' + b));
if (!bad.length) console.log('OK  no regex lookbehind in the app');
process.exit(bad.length ? 1 : 0);
