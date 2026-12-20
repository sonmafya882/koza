import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const mainActivityPath = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'java',
  'com',
  'kora',
  'sohbet',
  'MainActivity.java',
);
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const colorsPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
const iconSource = path.join(rootDir, 'public', 'pwa-512x512.png');
const maskableSource = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');

if (!fs.existsSync(manifestPath)) {
  throw new Error(`AndroidManifest.xml not found at ${manifestPath}`);
}

// 1. Ensure Android permissions & optional hardware features for voice chat, notifications, and file uploads
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.CAMERA',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
];

const features = [
  'android.hardware.microphone',
  'android.hardware.camera',
];

const additions = [];
for (const perm of permissions) {
  if (!manifest.includes(`android:name="${perm}"`)) {
    additions.push(`    <uses-permission android:name="${perm}" />`);
  }
}
for (const feat of features) {
  if (!manifest.includes(`android:name="${feat}"`)) {
    additions.push(`    <uses-feature android:name="${feat}" android:required="false" />`);
  }
}

if (additions.length > 0) {
  const marker = '</manifest>';
  if (!manifest.includes(marker)) {
    throw new Error('Could not find closing </manifest> tag in AndroidManifest.xml');
  }
  manifest = manifest.replace(marker, `${additions.join('\n')}\n${marker}`);
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`Added ${additions.length} Android manifest entries.`);
}

// 2. Request runtime audio + notification permissions on first launch cleanly inside MainActivity
if (fs.existsSync(path.dirname(mainActivityPath))) {
  const mainActivityJava = `package com.kora.sohbet;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 4201;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestEssentialPermissions();
    }

    private void requestEssentialPermissions() {
        List<String> missing = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(
                    this,
                    missing.toArray(new String[0]),
                    PERMISSION_REQUEST_CODE
            );
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf8');
  console.log('Updated MainActivity.java with runtime audio & notification permissions.');
}

// 3. Match adaptive icon background color to Kora obsidian dark theme (#090B10)
if (fs.existsSync(colorsPath)) {
  let colors = fs.readFileSync(colorsPath, 'utf8');
  if (colors.includes('ic_launcher_background')) {
    colors = colors.replace(
      /<color name="ic_launcher_background">.*?<\/color>/,
      '<color name="ic_launcher_background">#090B10</color>',
    );
  } else {
    colors = colors.replace(
      '</resources>',
      '    <color name="ic_launcher_background">#090B10</color>\n</resources>',
    );
  }
  fs.writeFileSync(colorsPath, colors, 'utf8');
} else {
  fs.mkdirSync(path.dirname(colorsPath), { recursive: true });
  fs.writeFileSync(
    colorsPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#090B10</color>\n</resources>\n`,
    'utf8',
  );
}

// 4. Replace default launcher icons with crisp Kora K logo icons when ImageMagick is available
function hasConvert() {
  try {
    execSync('command -v convert', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (hasConvert() && fs.existsSync(iconSource)) {
  const densities = [
    { dir: 'mipmap-mdpi', icon: 48, fg: 108 },
    { dir: 'mipmap-hdpi', icon: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', icon: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', icon: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', icon: 192, fg: 432 },
  ];
  const fgSrc = fs.existsSync(maskableSource) ? maskableSource : iconSource;

  for (const d of densities) {
    const outDir = path.join(resDir, d.dir);
    fs.mkdirSync(outDir, { recursive: true });
    execSync(
      `convert "${iconSource}" -filter Lanczos -resize ${d.icon}x${d.icon} "${path.join(outDir, 'ic_launcher.png')}"`,
    );
    execSync(
      `convert "${iconSource}" -filter Lanczos -resize ${d.icon}x${d.icon} \\( +clone -alpha extract -draw "fill black polygon 0,0 0,${d.icon} ${d.icon},${d.icon} ${d.icon},0 fill white circle ${d.icon / 2},${d.icon / 2} ${d.icon / 2},0" \\) -alpha off -compose CopyOpacity -composite "${path.join(outDir, 'ic_launcher_round.png')}"`,
    );
    execSync(
      `convert -size ${d.fg}x${d.fg} "xc:#090B10" \\( "${fgSrc}" -filter Lanczos -resize ${Math.round(d.fg * 0.72)}x${Math.round(d.fg * 0.72)} \\) -gravity center -composite "${path.join(outDir, 'ic_launcher_foreground.png')}"`,
    );
  }
  console.log('Generated Kora K launcher icons for all Android mipmap densities.');
} else {
  console.log('Skipping launcher icon generation (ImageMagick or icon source missing).');
}
