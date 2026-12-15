'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {sample, parse, compare, maximum} = require('./report');
function read(file) {
  if (!fs.statSync(file).isFile() || fs.statSync(file).size>maximum) throw Error('Expected a file up to 4 MiB.');
  return fs.readFileSync(file, 'utf8');
}
function run(args, env = process.env, spawn = spawnSync) {
  if (args[0] === '--sample' && args.length === 1) {
    return compare(...sample().map(parse), 131072);
  }
  const direct = args[0] === '--ifs';
  const files = direct ? args.slice(1) : args;
  const limit = Number(files[2]);
  if (files.length !== 3 || !/^\d+$/.test(files[2]) || !Number.isSafeInteger(limit) || limit <= 0)
    throw Error('Usage: node check.js [--ifs] baseline candidate limit-in-bytes');
  const inputs = files.slice(0, 2);
  if (!direct) return compare(...inputs.map(file => parse(read(file))), limit);
  if (!env.QNX_HOST || !path.isAbsolute(env.QNX_HOST))
    throw Error('Set QNX_HOST in a QNX SDP 8.0 command prompt.');
  const binary = path.join(env.QNX_HOST, 'usr', 'bin', process.platform === 'win32' ? 'dumpifs.exe' : 'dumpifs');
  const images = inputs.map(file => {
    const name = path.resolve(file);
    if (!fs.statSync(name).isFile()) throw Error('Each IFS input must be a regular file.');
    return name;
  });
  const reports = images.map(image => {
    const result = spawn(binary, [image], {
      encoding: 'utf8', shell: false, windowsHide: true, timeout: 60000, maxBuffer: maximum, env
    });
    if (result.error || result.status !== 0)
      throw Error('dumpifs failed for ' + path.basename(image) + ' (' +
        (result.error?.code || result.signal || 'exit ' + result.status) + '). Check the SDK and image.');
    if (result.stderr?.trim()) throw Error('dumpifs produced diagnostics. Review the image separately.');
    return parse(result.stdout);
  });
  return compare(...reports, limit);
}
module.exports = {run};
if (require.main === module) {
  try {
    const result = run(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if (result.remaining < 0) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
