// Entrypoint for SKYWARD: Alpine Approach (make.fun program/v1, Node 22 stdlib only).
// Copies game/ and screenshots/ to /output (or MAKEFUN_OUTPUT_DIR) and generates dossier.json.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSrc = join(repoRoot, 'game');
const shotsSrc = join(repoRoot, 'screenshots');

mkdirSync(outputDir, { recursive: true });
cpSync(gameSrc, join(outputDir, 'game'), { recursive: true });

const shotsDst = join(outputDir, 'screenshots');
mkdirSync(shotsDst, { recursive: true });
if (existsSync(shotsSrc)) {
  cpSync(shotsSrc, shotsDst, { recursive: true });
}

const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierJson = buildDossier(outputDir, dossierCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossierJson);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier generation refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
