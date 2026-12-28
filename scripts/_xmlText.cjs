/**
 * The text inside XML or HTML, for the scripts that read the Word rulebooks and the rendered cards. One reader instead of a copy in each script:
 * the copies took the tags out with a replace and decoded the entities one after another, so "&amp;lt;" (the text "&lt;") came out as "<".
 */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', rsquo: '\u2019', minus: '\u2212', Prime: '\u2033' };

/** Entities to characters, in one pass: what comes out is never decoded again. */
const decodeEntities = s => s.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/gi, (all, hex, dec, name) => (
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NAMED[name] ?? all));

/** What stands between the tags, still with its entities. `between` is written where a tag was. */
const betweenTags = (s, between = '') => Array.from(`>${s}`.matchAll(/>([^<]*)/g), m => m[1]).join(between);

/** The text as a reader sees it. */
const textOf = s => decodeEntities(betweenTags(s));

module.exports = { decodeEntities, betweenTags, textOf };
