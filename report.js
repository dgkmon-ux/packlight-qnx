'use strict';
// Shared by the desktop browser and Node. All addresses are half-open intervals.
const Packlight = (() => {
  const maximum = 4194304;
  function parse(text) {
    if (typeof text !== 'string' || text.length > maximum)
      throw Error('Use a plain text report up to 4 MiB.');
    let header = false, done = false;
    const entries = new Map(), intervals = [];
    const reject = (i, message) => { throw Error('Line ' + (i + 1) + ' · ' + message); };
    for (const [i, raw] of text.split(/\r?\n/).entries()) {
      const s = raw.trim();
      if (!s) continue;
      if (!header && /^(?:\$\s*)?dumpifs(?:\.exe)?\s/i.test(s)) continue;
      if (!header && /^Offset\s+Size\s+Name$/i.test(s)) { header = true; continue; }
      if (!header) reject(i, 'Expected the default dumpifs heading: Offset Size Name.');
      if (done) reject(i, 'Use one report per input.');
      if (/^Checksums:/.test(s)) { done = true; continue; }
      if (/^-+\s+-+\s+.+$/.test(s)) continue; // directory or metadata only
      const match = s.match(/^((?:0x)?[\da-f]+)\s+((?:0x)?[\da-f]+)\s+(.+)$/i);
      if (!match) reject(i, 'Expected a hexadecimal offset, size and name.');
      const start = parseInt(match[1],16), size = parseInt(match[2],16), end = start + size;
      if (!Number.isSafeInteger(end)) reject(i, 'Address exceeds exact integer range.');
      const label = match[3];
      const name = label.replace(/^(Startup-header|Image-header)\s+.*/, '$1');
      if (entries.has(name)) reject(i, 'Repeated item ' + name + '. Resolve the ambiguity first.');
      entries.set(name, {start, size, end, label});
      if (size) intervals.push({start,end});
    }
    if (!intervals.length) throw Error('No sized entries in this report.');
    let extent = 0, occupied = 0, shared = false;
    const holes = [];
    for (const {start, end} of intervals.sort((a,b) => a.start - b.start)) {
      if (start > extent) holes.push({start:extent, end:start, bytes:start-extent});
      if (start < extent) shared = true;
      occupied += Math.max(0, end - Math.max(start, extent));
      extent = Math.max(extent,end);
    }
    return {entries, occupied, extent, shared, holes, gaps:extent-occupied};
  }
  function compare(base, next, budget) {
    if (!Number.isSafeInteger(budget) || budget <= 0)
      throw Error('Enter a positive budget in whole bytes.');
    const rows = [];
    for (const name of new Set([...base.entries.keys(), ...next.entries.keys()])) {
      const a = base.entries.get(name), b = next.entries.get(name);
      const delta = (b?.size || 0) - (a?.size || 0);
      const kind = !a ? 'Added' : !b ? 'Removed' : delta ? 'Resized' :
        a.label !== b.label ? 'Metadata' : a.start !== b.start ? 'Moved' : 'Same';
      rows.push({name, kind, delta, before:a ?? null, after:b ?? null});
    }
    rows.sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta) || (a.name < b.name ? -1 : 1));
    const summarize = ({extent, gaps, occupied, shared, holes}) =>
      ({extent, gaps, occupied, shared, largestGap:holes.reduce((best,h)=>!best || best.bytes<h.bytes?h:best,null)});
    return {baseline:summarize(base), candidate:summarize(next), budget, remaining:budget-next.extent,
      delta:next.extent-base.extent, occupiedDelta:next.occupied-base.occupied, gapDelta:next.gaps-base.gaps, rows};
  }
  function sample() {
    const head = 'Offset  Size  Name\n0 100 *.boot\n100 100 Startup-header flags1=0x1 paddr_bias=0\n200 2a00 startup.*\n2c00 60 Image-header mountpoint=/\n2c60 3a0 Image-directory\n---- ---- Root-dirent\n3000 12000 proc/boot/procnto\n';
    return [head+'15000 3000 proc/boot/dashboard\n18000 2000 proc/boot/chart\n1a000 1000 proc/boot/legacy\n',
      head+'15000 4000 proc/boot/dashboard\n19000 2000 proc/boot/chart\n20000 4800 proc/boot/font.bin\n'];
  }
  return {parse, compare, sample, maximum};
})();
if (typeof module !== 'undefined') module.exports = Packlight;
