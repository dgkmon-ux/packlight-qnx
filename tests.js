'use strict';
const {parse,compare,sample}=require('./report');
const assert=require('node:assert/strict');
const test=require('node:test');
const [a,b]=sample().map(parse);
const head='Offset Size Name\r\n';
const {run} = require('./check');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
test('SDK check validates both budget boundaries with simulated tools', () => {
  const {verify} = require('./sdk-check');
  const host = {QNX_HOST:__dirname};
  let working, builds=0, reads=0;
  const report = verify(host,(exe,args,opts)=>{
    if (/mkifs(\.exe)?$/.test(exe)) {
      working=opts.cwd;
      assert.equal(args[0],'-nn');
      assert.equal(fs.readFileSync(args[1],'utf8'),'payload.bin=payload.bin\n');
      fs.copyFileSync(path.join(working,'payload.bin'),args[2]);
      builds++;
      return {status:0};
    }
    assert.match(exe,/dumpifs(\.exe)?$/);
    reads++;
    return {status:0,stdout:head+'30 '+fs.statSync(args[0]).size.toString(16)+' proc/boot/payload.bin\n'};
  });
  assert.equal(fs.existsSync(working),false);
  assert.deepEqual([builds,reads,report.extent,report.payloadDelta],[2,6,5168,4096]);
  assert.notEqual(...report.sha256);
  assert.throws(()=>verify(host,()=>({status:1,stderr:'SDK unavailable'})),/SDK unavailable/);
});
test('direct mode compares the default SDK output and preserves paths', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'packlight '));
  const files = ['one & two.ifs', '-draft.ifs'].map(name => path.join(folder, name));
  t.after(() => {
    for (const f of files) fs.rmSync(f, {force:true});
    fs.rmdirSync(folder);
  });
  files.forEach(f => fs.writeFileSync(f, 'fixture'));
  const calls = [];
  const result = run(['--ifs', ...files, '131072'], {QNX_HOST:folder}, (exe, args, opts) => {
    assert.equal(exe, path.join(folder,'usr','bin',process.platform === 'win32' ? 'dumpifs.exe' : 'dumpifs'));
    assert.equal(opts.shell, false);
    assert.equal(opts.timeout, 60000);
    assert.equal(opts.maxBuffer, 4194304);
    assert.deepEqual(args, [files[calls.length]]);
    calls.push(args);
    return {status:0, stdout:sample()[calls.length-1], stderr:''};
  });
  assert.equal(calls.length,2);
  assert.deepEqual(result,run(['--sample']));
});
test('direct mode stops on partial reports and tool failures', () => {
  const args = ['--ifs', __filename, __filename,'1024'];
  for (const failure of [{status:2}, {status:null,signal:'SIGTERM'},
      {error:{code:'ETIMEDOUT'}}, {error:{code:'ENOBUFS'}}, {status:0,stderr:'warning'}]) {
    let calls=0;
    assert.throws(() => run(args,{QNX_HOST:__dirname},() => {
      calls++;
      return {stdout:sample()[0],...failure};
    }), /dumpifs/);
    assert.equal(calls,1);
  }
  assert.throws(() => run(args,{}),/QNX_HOST/);
  assert.throws(() => run(args.slice(0,3).concat('0'),{}),/Usage/);
  assert.throws(() => run(['--ifs',__dirname,__filename,'50'],{QNX_HOST:__dirname}),/regular file/);
});
test('accounts for the extent in bytes',()=>{
  const r=compare(a,b,131072);
  assert.deepEqual([r.remaining,r.delta,r.gapDelta,r.occupiedDelta],[-18432,38912,20480,18432]);
  assert.equal(r.rows[0].name,'proc/boot/font.bin');
  assert.deepEqual(r.candidate.largestGap,{start:110592,end:131072,bytes:20480});
  assert.deepEqual(r.rows.slice(0,3).map(x=>x.kind),['Added','Resized','Removed']);
  assert.equal(r.rows.find(x=>x.name.endsWith('/chart')).kind,'Moved');
});
test('equality passes and smaller target improves',()=>{
  assert.equal(compare(b,a,a.extent).remaining,0);
  assert.equal(compare(b,a,a.extent).delta,-38912);
});
test('union handles alias, overlap, leading hole, arbitrary order and zero length',()=>{
  const x=parse(head+'10 0x10 aa\n8 c bb\n18 2 cc\n1000 0 dd');
  assert.deepEqual([x.occupied,x.extent,x.gaps,x.shared],[24,32,8,true]);
});
test('metadata and filenames with spaces stay visible',()=>{
  const s=head+'----- ---- Root-dirent\n0 20 Image-header mountpoint=/\n20 1a my file\nChecksums: image=0x01';
  const x=parse(s),y=parse(s.replace('=/','=/media'));
  assert.equal(x.entries.get('my file').size,26);
  assert.equal(compare(x,y,1).rows[0].kind,'Metadata');
});
test('rejects malformed, ambiguous, empty and unsafe reports',()=>{
  for (const s of ['','4 3 a',head,head+'0 ff a\n0 11 a',head+'0 2 a\nnote',head+'0 z a',head+'10000000000000000 1 a',head+'1 1 a\nChecksums:\n0 1 b'])
    assert.throws(()=>parse(s));
  for (const n of [0,Infinity,1.5,-2,NaN]) assert.throws(()=>compare(a,b,n));
});
test('random interval union matches bytewise oracle',()=>{
  let seed=7;
  function value(){ seed=seed*16807%2147483647; return seed%512; }
  for(let round=0;round<250;round++){
    const seen=new Set();let s=head;
    for(let i=0;i<32;i++){
      const x=value(),n=value()%25;
      s+=x.toString(16)+' '+n.toString(16)+' item'+i+'\n';
      for(let j=x;j<x+n;++j)seen.add(j);
    }
    const t=parse(s);
    assert.equal(t.occupied,seen.size);
    assert.equal(t.extent,Math.max(...seen)+1);
    assert.equal(t.gaps,t.holes.reduce((n,h)=>n+h.bytes,0));
  }
});
