'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const {run} = require('./check');

// Generate data images, never extract or execute their contents.
function verify(env = process.env, spawn = spawnSync) {
  if (!env.QNX_HOST || !path.isAbsolute(env.QNX_HOST))
    throw Error('Open a QNX SDP 8.0 command prompt and run node sdk-check.js.');
  const tool = path.join(env.QNX_HOST, 'usr', 'bin', process.platform === 'win32' ? 'mkifs.exe' : 'mkifs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packlight-sdk-'));
  const paths = ['payload.bin', 'fixture.build', 'base.ifs', 'next.ifs'].map(f=>path.join(dir,f));
  const [payload, build, ...images] = paths;
  try {
    fs.writeFileSync(build, 'payload.bin=payload.bin\n');
    for (const [index,image] of images.entries()) {
      fs.writeFileSync(payload, Buffer.alloc(1024 + 4096 * index, 65));
      const result = spawn(tool, ['-nn', build, image], {
        cwd:dir, env, timeout:60000, windowsHide:true, shell:false, encoding:'utf8'
      });
      if (result.error || result.status !== 0)
        throw Error('mkifs failed: ' + (result.error?.code || result.stderr?.trim() || result.status));
      assert.ok(fs.statSync(image).size > 0);
    }
    const compareAt = limit => run(['--ifs', ...images, String(limit)], env, spawn);
    const first = compareAt(1048576);
    const changes = first.rows.filter(row=>row.name.split('/').pop() === 'payload.bin');
    assert.equal(changes.length, 1);
    const item = changes[0];
    assert.equal(item.before.size,1024);
    assert.equal(item.after.size,5120);
    assert.equal(item.delta,4096);
    const boundary = first.candidate.extent;
    assert.equal(compareAt(boundary).remaining, 0);
    assert.equal(compareAt(boundary-1).remaining, -1);
    return {
      payloadDelta:item.delta, extent:boundary, boundaryChecked:true,
      sha256:images.map(image=>createHash('sha256').update(fs.readFileSync(image)).digest('hex'))
    };
  } finally {
    for (const p of paths) fs.rmSync(p,{force:true});
    fs.rmdirSync(dir);
  }
}
if (require.main === module) {
  try { console.log(JSON.stringify(verify(), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode=2; }
}
module.exports = {verify};
