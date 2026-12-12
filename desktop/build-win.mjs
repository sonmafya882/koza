import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const desktopDir = path.resolve(process.cwd(), process.cwd().endsWith('desktop') ? '.' : 'desktop');
const buildDir = path.join(desktopDir, 'build');
const releaseDir = path.join(desktopDir, 'release');
const nsisDir = path.join(desktopDir, 'nsis');

const makensisPath =
  process.env.MAKENSIS_PATH ||
  '/root/.cache/electron-builder/nsis/nsis-3.0.4.1/linux/makensis';
const nsisRoot =
  process.env.NSISDIR ||
  '/root/.cache/electron-builder/nsis/nsis-3.0.4.1';

fs.mkdirSync(releaseDir, { recursive: true });

const launcherOut = path.join(buildDir, 'KoraSohbet.exe');
const setupOut = path.join(releaseDir, 'Kora-Sohbet-Kurulum-1.0.0.exe');

const env = { ...process.env, NSISDIR: nsisRoot };

execFileSync(
  makensisPath,
  [
    `-DBUILD_DIR=${buildDir}`,
    `-DOUT_EXE=${launcherOut}`,
    path.join(nsisDir, 'KoraSohbet.nsi'),
  ],
  { stdio: 'inherit', env },
);

execFileSync(
  makensisPath,
  [
    `-DBUILD_DIR=${buildDir}`,
    `-DLAUNCHER_EXE=${launcherOut}`,
    `-DOUT_SETUP=${setupOut}`,
    path.join(nsisDir, 'KoraSetup.nsi'),
  ],
  { stdio: 'inherit', env },
);

const stat = fs.statSync(setupOut);
console.log(`Built ${setupOut} (${Math.round(stat.size / 1024)} KB)`);
