import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Source snapshot from alfredo1995/free-seach-hub. The upstream repository is
// private and an Actions token for this repository cannot clone it.
const revision = 'e073f5f5c3eb47db1cc04ffc99cf5a5a8f41de2f';
const checksum = '7c07c36cf5061da454a97f20041ecd7794d167ac138fa40d911209fc003572f4';
const scriptsDir = dirname(fileURLToPath(import.meta.url));
const vendorDir = join(scriptsDir, '..', 'vendor');
const hubDir = join(vendorDir, 'free-search-hub');
const archive = join(scriptsDir, 'free-search-hub.tar.gz');
const marker = '.source-sha';

if (existsSync(hubDir)) {
  if (
    existsSync(join(hubDir, 'dist', 'index.js')) &&
    existsSync(join(hubDir, marker)) &&
    readFileSync(join(hubDir, marker), 'utf8') === revision
  ) {
    console.log(`Free Search Hub ${revision} ready`);
    process.exit(0);
  }
  throw new Error(`Move the previous Hub checkout out of ${hubDir} and rerun setup.`);
}

if (createHash('sha256').update(readFileSync(archive)).digest('hex') !== checksum) {
  throw new Error('Free Search Hub source archive failed its SHA-256 check.');
}

mkdirSync(vendorDir, { recursive: true });
const stagingDir = mkdtempSync(join(vendorDir, 'hub-build-'));
try {
  execFileSync('tar', ['-xzf', archive, '-C', stagingDir], { stdio: 'inherit' });
  const npmOptions = { cwd: stagingDir, stdio: 'inherit', shell: process.platform === 'win32' };
  execFileSync('npm', ['ci', '--include=dev'], npmOptions);
  execFileSync('npm', ['run', 'build'], npmOptions);
  writeFileSync(join(stagingDir, marker), revision);
  renameSync(stagingDir, hubDir);
  console.log(`Free Search Hub ${revision} ready`);
} finally {
  if (existsSync(stagingDir)) rmSync(stagingDir, { recursive: true });
}
