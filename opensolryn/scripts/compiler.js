'use strict';
// Compile les installeurs en affichant le temps estimé (GitHub Actions).
const { spawn } = require('node:child_process');

const STEP = 'Compiler les installeurs';
const DEFAULT_SECONDS = 120; // tant qu'aucune compilation précédente n'est disponible

const fmt = (seconds) => {
  const s = Math.round(seconds);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};

const median = (values) => {
  const v = [...values].sort((a, b) => a - b), m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Durées (s) de cette étape lors des dernières compilations réussies pour la même architecture. */
async function pastDurations(arch) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  if (!GITHUB_REPOSITORY || !GH_TOKEN) return [];
  const get = async (path) => {
    const r = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`,
      { headers: { Authorization: `Bearer ${GH_TOKEN}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const durations = [];
  const { workflow_runs: runs } = await get('/actions/workflows/build.yml/runs?status=completed&per_page=10');
  for (const run of runs) {
    const { jobs } = await get(`/actions/runs/${run.id}/jobs`);
    const step = jobs.find((j) => j.name.includes(arch))?.steps.find((s) => s.name === STEP && s.conclusion === 'success');
    const seconds = step && (Date.parse(step.completed_at) - Date.parse(step.started_at)) / 1000;
    if (seconds > 0) durations.push(seconds);
    if (durations.length === 5) break;
  }
  return durations;
}

function progressLine(elapsed, estimate) {
  if (elapsed >= estimate) return `⏳ ${fmt(elapsed)} écoulées, plus long que prévu (estimation : ${fmt(estimate)})`;
  const percent = Math.floor(elapsed / estimate * 100);
  return `⏳ ${percent} % · écoulé ${fmt(elapsed)} · reste environ ${fmt(estimate - elapsed)}`;
}

async function main() {
  const arch = process.argv[2];
  if (!['x64', 'arm64'].includes(arch)) throw new Error('Usage : node scripts/compiler.js x64|arm64');
  let past = [];
  try { past = await pastDurations(arch); } catch (e) { console.log('Historique indisponible :', e.message); }
  const estimate = past.length ? median(past) : DEFAULT_SECONDS;
  console.log(`⏱️  Temps estimé pour les installeurs ${arch} : environ ${fmt(estimate)} `
    + (past.length ? `(d'après ${past.length} compilation(s) précédente(s))` : '(valeur par défaut)'));

  const start = Date.now(), elapsed = () => (Date.now() - start) / 1000;
  const timer = setInterval(() => console.log(progressLine(elapsed(), estimate)), 15000);
  const child = spawn(`npm run dist -- --${arch}`, { shell: true, stdio: 'inherit' });
  child.on('close', (code) => {
    clearInterval(timer);
    console.log(`${code === 0 ? '✅ Terminé' : '❌ Échec'} en ${fmt(elapsed())} (estimation : ${fmt(estimate)})`);
    process.exitCode = code === 0 ? 0 : 1;
  });
}

module.exports = { fmt, median, progressLine, pastDurations };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
