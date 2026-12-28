// Verifies bespoke orange 3D O Oracle icons exist
import fs from 'node:fs';
import path from 'node:path';

const iconPng = path.resolve('build/icon.png');
const iconIco = path.resolve('build/icon.ico');
const appLogo = path.resolve('src/renderer/assets/oracle-o-orange.png');

if (fs.existsSync(iconPng) && fs.existsSync(iconIco) && fs.existsSync(appLogo)) {
  console.log('Verified Oracle orange 3D O icons (icon.png, icon.ico, oracle-o-orange.png).');
} else {
  console.warn('Warning: Oracle icons missing in build/ or src/renderer/assets/.');
}
