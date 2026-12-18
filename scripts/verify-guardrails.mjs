#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const failures = [];

function walkFiles(dir, predicate) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.git' ||
      entry.name === '.playwright-cli' ||
      entry.name === '.aistudio'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (!predicate || predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

const srcFiles = walkFiles(
  path.join(ROOT, 'src'),
  (f) => /\.(ts|tsx|css)$/.test(f)
);

// 1. UI Typography Guardrail: Zero middot ('·') characters anywhere in src/
for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes('\u00B7')) {
    failures.push(`Middot character (·) found in ${path.relative(ROOT, file)}`);
  }
}

// 2. Dual-Runtime Guardrail: Never statically import @tauri-apps/api in src/
const staticTauriImportRe = /^\s*import\s+.*from\s+['"]@tauri-apps\/api/m;
for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (staticTauriImportRe.test(content)) {
    failures.push(`Static @tauri-apps/api import found in ${path.relative(ROOT, file)}`);
  }
}

// 3. Secret Boundary Guardrail: No hardcoded keys or VITE_/PUBLIC_ server secret prefixes
const docAndConfigFiles = [
  ...walkFiles(path.join(ROOT, 'docs'), (f) => /\.(md|json|svg)$/i.test(f)),
  ...walkFiles(path.join(ROOT, 'public'), (f) => /\.(svg|html|json|txt)$/i.test(f)),
  path.join(ROOT, 'server.ts'),
  path.join(ROOT, 'vite.config.ts'),
  path.join(ROOT, 'index.html'),
  path.join(ROOT, '.env.example'),
  path.join(ROOT, 'README.md'),
  path.join(ROOT, 'SECURITY.md'),
  path.join(ROOT, 'CONTRIBUTING.md'),
  path.join(ROOT, 'CHANGELOG.md'),
].filter((f) => fs.existsSync(f));

const secretScanTargets = [
  ...srcFiles.filter((f) => !f.endsWith('.test.ts')),
  ...docAndConfigFiles,
];

const secretLeakRe =
  /AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|ch_saas_[0-9a-f]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:VITE|PUBLIC|NEXT_PUBLIC|REACT_APP)_(?:GEMINI|POLAR|ED25519|PRIVATE|SECRET)/;

for (const file of secretScanTargets) {
  const content = fs.readFileSync(file, 'utf8');
  if (secretLeakRe.test(content)) {
    failures.push(
      `Potential secret leak or client-prefixed secret in ${path.relative(ROOT, file)}`
    );
  }
}

// 4. Environment & Context PDF Hygiene Guardrail: .gitignore blocks .env, context PDFs & basis files
const gitignorePath = path.join(ROOT, '.gitignore');
if (!fs.existsSync(gitignorePath)) {
  failures.push('Missing .gitignore at repository root.');
} else {
  const gitignore = fs.readFileSync(gitignorePath, 'utf8');
  for (const requiredRule of [
    '.env',
    '.env.*',
    '!.env.example',
    '*.pem',
    'public/assets/aistudio/',
    '*ai-studio-context*',
    '*.pdf',
  ]) {
    if (!gitignore.includes(requiredRule)) {
      failures.push(
        `.gitignore must contain "${requiredRule}" to prevent leaking secrets or AI Studio context PDFs.`
      );
    }
  }
  if (gitignore.includes('!public/**')) {
    failures.push(
      '.gitignore must not contain blanket "!public/**" negation, which can override secret and PDF ignore rules inside public/.'
    );
  }
}

const packageLockPath = path.join(ROOT, 'package-lock.json');
if (!fs.existsSync(packageLockPath)) {
  failures.push(
    'Missing package-lock.json at repository root (required by actions/setup-node@v4 cache: npm and npm ci).'
  );
}

const envExamplePath = path.join(ROOT, '.env.example');
if (!fs.existsSync(envExamplePath)) {
  failures.push('Missing .env.example template at repository root.');
} else {
  const envExampleLines = fs.readFileSync(envExamplePath, 'utf8').split(/\r?\n/);
  const mustRemainEmpty = new Set([
    'GEMINI_API_KEY',
    'POLAR_WEBHOOK_SECRET',
    'ED25519_PRIVATE_KEY_PEM',
    'CROAGHUNT_SAAS_UPSTREAM_URL',
  ]);
  for (const line of envExampleLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (mustRemainEmpty.has(key) && val.length > 0) {
      failures.push(`.env.example must keep "${key}=" empty so credentials are never committed.`);
    }
  }
}

// 5. Public Repository Cleanliness: Ensure internal basis specs & AI Studio context PDFs are absent
const bannedRepoArtifacts = [
  'public/assets/aistudio',
  'src/assets/aistudio',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'CODING_STANDARDS.md',
  'SPEC.md',
  'ADRs.md',
  'GLOSSARY.md',
  'PRD.md',
  'PLAN.md',
  'IMPLEMENTATION_PLAN.md',
  'docs/basis',
  'docs/internal',
  'docs/specs',
  'docs/drafts',
];

for (const relPath of bannedRepoArtifacts) {
  const fullPath = path.join(ROOT, relPath);
  if (fs.existsSync(fullPath)) {
    failures.push(
      `Excluded development/basis artifact "${relPath}" is present in the workspace; remove it before committing.`
    );
  }
}

const strayContextOrPdfFiles = walkFiles(
  ROOT,
  (f) => /\.pdf$/i.test(f) || /ai-studio-context|aistudio-context/i.test(path.basename(f))
);
for (const file of strayContextOrPdfFiles) {
  failures.push(
    `Context PDF or basis attachment "${path.relative(ROOT, file)}" found in workspace; remove it before committing.`
  );
}

// If running inside a Git working tree, ensure zero .env, keys, or context PDFs are tracked in the index
if (fs.existsSync(path.join(ROOT, '.git'))) {
  try {
    const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);
    for (const file of tracked) {
      if (/(^|\/)\.env($|\.(?!example$))|\.(pem|key|p12|pfx|keystore)$/i.test(file)) {
        failures.push(`Secret or key file "${file}" is tracked in Git index (run: git rm --cached "${file}").`);
      }
      if (
        /\.pdf$/i.test(file) ||
        /ai-studio-context|aistudio-context/i.test(file) ||
        /^(public|src)\/assets\/aistudio\//.test(file) ||
        /^(AGENTS|CLAUDE|GEMINI|CODING_STANDARDS|SPEC|ADRs|GLOSSARY|PRD|PLAN|IMPLEMENTATION_PLAN)\.md$/i.test(
          path.basename(file)
        )
      ) {
        failures.push(
          `Internal basis or AI Studio context file "${file}" is tracked in Git index (run: git rm --cached "${file}").`
        );
      }
    }
  } catch {
    // Ignore if git binary is unavailable in minimal container runtime
  }
}

// 6. Whole-Window Startup Architecture Guardrail: SplashScreen renders before DesktopShell
const appTsx = fs.readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8');
const splashIdx = appTsx.indexOf('<SplashScreen');
const shellIdx = appTsx.indexOf('<DesktopShell');
if (splashIdx === -1 || shellIdx === -1 || splashIdx > shellIdx) {
  failures.push(
    'src/App.tsx must return <SplashScreen /> exclusively before mounting <DesktopShell /> (whole-window desktop startup).'
  );
}

// 7. Canonical Domain Vocabulary Guardrail
const domainTs = fs.readFileSync(path.join(ROOT, 'src', 'types', 'domain.ts'), 'utf8');
for (const symbol of [
  'ProvenanceTier',
  'TallyOutcome',
  'AttributionBadge',
  'ExpectedManifest',
  'VerificationCertificate',
  'MediaPipelinePort',
]) {
  if (!domainTs.includes(symbol)) {
    failures.push(`Missing canonical Croaghunt domain symbol "${symbol}" in src/types/domain.ts`);
  }
}

// 8. In-Memory Auth Token Guardrail: authClient.ts must never access localStorage or sessionStorage
const authClientPath = path.join(ROOT, 'src', 'utils', 'authClient.ts');
if (fs.existsSync(authClientPath)) {
  const authClientCode = fs.readFileSync(authClientPath, 'utf8');
  if (
    /\b(?:localStorage|sessionStorage)\b(?![^\n]*never)/i.test(
      authClientCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    )
  ) {
    failures.push(
      'src/utils/authClient.ts must hold Bearer session tokens strictly in JS memory (never localStorage or sessionStorage).'
    );
  }
}

if (failures.length > 0) {
  console.error('Croaghunt guardrail verification failed:');
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

console.log(
  `Croaghunt guardrails passed (${srcFiles.length} source files & repository hygiene verified).`
);
