import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const ANDROID_DIR = path.join(ROOT, 'android');
const BUILD_DIR = path.join(ANDROID_DIR, 'build');
const DIST_DIR = path.join(ROOT, 'dist');
const RES_DIR = path.join(ANDROID_DIR, 'res');
const ICON_PATH = path.join(RES_DIR, 'mipmap-xxxhdpi', 'ic_launcher.png');
const KEYSTORE_PATH = path.join(ANDROID_DIR, 'debug.keystore');
const OUT_APK = path.join(BUILD_DIR, 'gridatro-debug.apk');

const INSTALL_FLAG = process.argv.includes('--install');
const SKIP_WEB_BUILD = process.argv.includes('--skip-web');

function findFirstExisting(candidates) {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function resolveToolchain() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const userProfile = process.env.USERPROFILE || '';
  const sdkRoot =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    path.join(localAppData, 'Android', 'Sdk');

  const platformJar = findFirstExisting([
    path.join(sdkRoot, 'platforms', 'android-34', 'android.jar'),
    path.join(sdkRoot, 'platforms', 'android-35', 'android.jar'),
    path.join(sdkRoot, 'platforms', 'android-36', 'android.jar'),
  ]);

  const buildToolsDir = findFirstExisting([
    path.join(sdkRoot, 'build-tools', '36.1.0'),
    path.join(sdkRoot, 'build-tools', '37.0.0'),
    path.join(sdkRoot, 'build-tools', '34.0.0'),
  ]);

  const adb = path.join(sdkRoot, 'platform-tools', 'adb.exe');

  // Prefer JDK 21 or Android Studio JBR
  const jdkBinCandidates = [
    process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : null,
    path.join(userProfile, '.jdks', 'jdk-21.0.13.1+2', 'bin'),
    'C:\\Program Files\\Android\\Android Studio1\\jbr\\bin',
    'C:\\Program Files\\Android\\Android Studio\\jbr\\bin',
  ];

  let jdkBin = null;
  for (const dir of jdkBinCandidates) {
    if (dir && fs.existsSync(path.join(dir, 'javac.exe'))) {
      jdkBin = dir;
      break;
    }
  }

  if (!platformJar || !buildToolsDir || !jdkBin) {
    throw new Error(
      `Android toolchain incomplete.\nSDK: ${sdkRoot}\nplatformJar: ${platformJar}\nbuildToolsDir: ${buildToolsDir}\njdkBin: ${jdkBin}`
    );
  }

  return {
    sdkRoot,
    platformJar,
    buildToolsDir,
    adb,
    aapt2: path.join(buildToolsDir, 'aapt2.exe'),
    d8: path.join(buildToolsDir, 'd8.bat'),
    zipalign: path.join(buildToolsDir, 'zipalign.exe'),
    apksigner: path.join(buildToolsDir, 'apksigner.bat'),
    javac: path.join(jdkBin, 'javac.exe'),
    jar: path.join(jdkBin, 'jar.exe'),
    keytool: path.join(jdkBin, 'keytool.exe'),
    javaHome: path.dirname(jdkBin),
  };
}

/**
 * Generates a crisp 192x192 procedural PNG icon (emerald felt, gold frame,
 * glowing 2x2 Gridatro blocks & crimson mult sparkle) with zero external dependencies!
 */
function ensureProceduralLauncherIcon(outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const size = 192;
  const rgba = Buffer.alloc(size * size * 4);

  function setPx(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    if (a === 255) {
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    } else {
      const alpha = a / 255;
      rgba[idx] = Math.round(r * alpha + rgba[idx] * (1 - alpha));
      rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * (1 - alpha));
      rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * (1 - alpha));
      rgba[idx + 3] = 255;
    }
  }

  function fillRoundRect(x0, y0, w, h, radius, color) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        let inside = true;
        const dxL = x0 + radius - x;
        const dxR = x - (x0 + w - radius - 1);
        const dyT = y0 + radius - y;
        const dyB = y - (y0 + h - radius - 1);
        if (dxL > 0 && dyT > 0 && dxL * dxL + dyT * dyT > radius * radius) inside = false;
        if (dxR > 0 && dyT > 0 && dxR * dxR + dyT * dyT > radius * radius) inside = false;
        if (dxL > 0 && dyB > 0 && dxL * dxL + dyB * dyB > radius * radius) inside = false;
        if (dxR > 0 && dyB > 0 && dxR * dxR + dyB * dyB > radius * radius) inside = false;
        if (inside) setPx(x, y, color[0], color[1], color[2], color[3] ?? 255);
      }
    }
  }

  // Deep emerald casino background with subtle radial sheen
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - size / 2, y - size / 2) / (size * 0.72);
      const t = Math.max(0, 1 - dist);
      const r = Math.round(14 + t * 24);
      const g = Math.round(44 + t * 62);
      const b = Math.round(38 + t * 48);
      setPx(x, y, r, g, b, 255);
    }
  }

  // Gold outer bezel + dark charcoal board well
  fillRoundRect(14, 14, 164, 164, 28, [13, 16, 23]);
  fillRoundRect(20, 20, 152, 152, 23, [245, 166, 35]);
  fillRoundRect(27, 27, 138, 138, 18, [21, 26, 35]);

  // 2x2 vibrant beveled Gridatro polyomino tiles (Blue, Red, Gold, Emerald)
  const tiles = [
    { x: 38, y: 38, main: [0, 147, 255], hi: [108, 200, 255], sh: [0, 88, 168] },
    { x: 98, y: 38, main: [254, 76, 64], hi: [255, 152, 145], sh: [166, 34, 28] },
    { x: 38, y: 98, main: [245, 166, 35], hi: [255, 220, 118], sh: [158, 97, 8] },
    { x: 98, y: 98, main: [40, 194, 116], hi: [118, 238, 178], sh: [20, 122, 70] },
  ];

  for (const t of tiles) {
    fillRoundRect(t.x, t.y, 56, 56, 11, [11, 14, 20]);
    fillRoundRect(t.x + 3, t.y + 3, 50, 50, 8, t.sh);
    fillRoundRect(t.x + 3, t.y + 3, 50, 44, 8, t.main);
    fillRoundRect(t.x + 7, t.y + 7, 42, 10, 4, t.hi);
  }

  // Crisp center golden diamond sparkle ("×" multiplier glint)
  for (let dy = -16; dy <= 16; dy++) {
    for (let dx = -16; dx <= 16; dx++) {
      const m = Math.abs(dx) + Math.abs(dy);
      if (m <= 15) {
        setPx(96 + dx, 96 + dy, 13, 16, 23);
      }
      if (m <= 11) {
        setPx(96 + dx, 96 + dy, 255, 213, 90);
      }
      if (m <= 5) {
        setPx(96 + dx, 96 + dy, 255, 255, 255);
      }
    }
  }

  // Encode valid PNG
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(outFile, png);
}

function run(bin, args, opts = {}) {
  execFileSync(bin, args, {
    stdio: 'inherit',
    ...opts,
  });
}

function runBat(batFile, args, opts = {}) {
  const quoted = [batFile, ...args].map((a) => `"${a}"`).join(' ');
  execSync(`cmd.exe /c "${quoted}"`, {
    stdio: 'inherit',
    ...opts,
  });
}

function main() {
  const tc = resolveToolchain();
  const javaEnv = {
    ...process.env,
    JAVA_HOME: tc.javaHome,
    PATH: `${path.dirname(tc.javac)};${process.env.PATH || ''}`,
  };

  if (!SKIP_WEB_BUILD) {
    console.log('[1/7] Building Vite production bundle...');
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  }

  console.log('[2/7] Generating Gridatro launcher icon & staging web assets...');
  ensureProceduralLauncherIcon(ICON_PATH);

  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  const assetsRoot = path.join(BUILD_DIR, 'assets');
  const wwwDir = path.join(assetsRoot, 'www');
  const genDir = path.join(BUILD_DIR, 'gen');
  const objDir = path.join(BUILD_DIR, 'obj');
  const dexDir = path.join(BUILD_DIR, 'dex');
  const resFlatZip = path.join(BUILD_DIR, 'res.zip');
  const unalignedApk = path.join(BUILD_DIR, 'unaligned.apk');
  const alignedApk = path.join(BUILD_DIR, 'aligned.apk');

  fs.mkdirSync(wwwDir, { recursive: true });
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(objDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });

  fs.cpSync(DIST_DIR, wwwDir, { recursive: true });

  console.log('[3/7] Compiling & linking Android resources (aapt2)...');
  run(tc.aapt2, ['compile', '--dir', RES_DIR, '-o', resFlatZip]);
  run(tc.aapt2, [
    'link',
    '-o',
    unalignedApk,
    '-I',
    tc.platformJar,
    '--manifest',
    path.join(ANDROID_DIR, 'AndroidManifest.xml'),
    '--java',
    genDir,
    '--min-sdk-version',
    '24',
    '--target-sdk-version',
    '34',
    resFlatZip,
  ]);

  console.log('[4/7] Compiling Java sources & converting to DEX (javac + d8)...');
  const javaFiles = [
    path.join(ANDROID_DIR, 'src', 'com', 'gridatro', 'game', 'MainActivity.java'),
    path.join(genDir, 'com', 'gridatro', 'game', 'R.java'),
  ];
  run(
    tc.javac,
    [
      '--release',
      '8',
      '-cp',
      tc.platformJar,
      '-d',
      objDir,
      ...javaFiles,
    ],
    { env: javaEnv }
  );

  // Collect all .class files (including inner anonymous classes)
  const classFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.class')) classFiles.push(full);
    }
  }
  walk(objDir);

  runBat(
    tc.d8,
    ['--min-api', '24', '--lib', tc.platformJar, '--output', dexDir, ...classFiles],
    { env: javaEnv }
  );

  console.log('[5/7] Packaging classes.dex & web assets (POSIX paths) + aligning APK...');
  run(tc.jar, ['uf', unalignedApk, '-C', dexDir, 'classes.dex'], { env: javaEnv });
  run(tc.jar, ['uf', unalignedApk, '-C', BUILD_DIR, 'assets'], { env: javaEnv });
  run(tc.zipalign, ['-f', '-p', '4', unalignedApk, alignedApk]);

  console.log('[6/7] Signing APK with debug keystore...');
  if (!fs.existsSync(KEYSTORE_PATH)) {
    run(
      tc.keytool,
      [
        '-genkeypair',
        '-keystore',
        KEYSTORE_PATH,
        '-storepass',
        'android',
        '-keypass',
        'android',
        '-alias',
        'androiddebugkey',
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-dname',
        'CN=Gridatro Debug,O=Gridatro,C=TR',
      ],
      { env: javaEnv }
    );
  }

  runBat(
    tc.apksigner,
    [
      'sign',
      '--ks',
      KEYSTORE_PATH,
      '--ks-pass',
      'pass:android',
      '--key-pass',
      'pass:android',
      '--out',
      OUT_APK,
      alignedApk,
    ],
    { env: javaEnv }
  );

  const kb = (fs.statSync(OUT_APK).size / 1024).toFixed(1);
  console.log(`[7/7] Built native Android APK: ${OUT_APK} (${kb} KB)`);

  if (INSTALL_FLAG) {
    console.log('Installing & launching on connected Android device...');
    run(tc.adb, ['install', '-r', '--no-streaming', OUT_APK]);
    run(tc.adb, [
      'shell',
      'am',
      'start',
      '-n',
      'com.gridatro.game/.MainActivity',
    ]);
    console.log('Gridatro launched on phone!');
  }
}

main();
