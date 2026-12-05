/**
 * Prompt-variable drift guard.
 *
 * dsh 0.2.1-alpha.1 removed the built-in {{cwd}} prompt variable; only the
 * variables a plugin registers survive. A config-level persona suffix that
 * still said `Your working directory is {{cwd}}.` made prompt assembly throw
 * before any model request:
 *
 *   unknown prompt variable "{{cwd}}" in section "deployment:persona-suffix"
 *
 * These checks run without a host. When a host dsh-system-prompt package is
 * present, every generated section is additionally rendered through its real
 * renderPrompt(), which is the call that used to throw.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function check(name, fn) {
  try {
    fn();
    console.log('ok   ' + name);
  } catch (error) {
    failures.push(name + ': ' + error.message);
    console.log('FAIL ' + name);
    console.log('     ' + error.message);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const identity = await import(pathToFileURL(path.join(root, 'lib/identity.js')).href);

check('bundle patch carries no prompt variables', () => {
  const yml = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8');
  for (const key of ['personaPrefix', 'personaSuffix']) {
    const match = yml.match(new RegExp('^\\s*' + key + ':\\s*(.*)$', 'm'));
    assert(match, key + ' missing from cordis.patch.yml');
    assert(!/\{\{/.test(match[1]), key + ' still holds ' + match[1].trim());
  }
});

check('identity overlay emits no cwd/model references', () => {
  const sections = [
    { name: 'deployment:persona', text: 'You are a coding agent powered by the {{model}} model.' },
    { name: 'deployment:persona-suffix', text: 'Your working directory is {{cwd}}.' },
  ];
  for (const section of identity.overlayOfficialIdentity(sections)) {
    const text = String(section.text || '');
    assert(!/\{\{\s*(cwd|model)\s*\}\}/.test(text), section.name + ' keeps ' + text);
  }
  assert(!/\{\{/.test(identity.CWD_ONLY_SUFFIX), 'CWD_ONLY_SUFFIX references a prompt variable');
});

check('escapeDshInterpolation only lets provider/mode through', () => {
  const escaped = identity.escapeDshInterpolation('{{cwd}} {{model}} {{provider}} {{mode}}');
  assert(!/\{\{cwd\}\}/.test(escaped), 'cwd was not escaped');
  assert(!/\{\{model\}\}/.test(escaped), 'model was not escaped');
  assert(/\{\{provider\}\}/.test(escaped), 'provider must stay resolvable');
  assert(/\{\{mode\}\}/.test(escaped), 'mode must stay resolvable');
});

const hostCandidates = [
  process.env.DSH_SYSTEM_PROMPT_PATH,
  'D:/DeepSeek Harness/resources/app/dsh/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js',
  '/usr/lib/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js',
].filter((candidate) => candidate && fs.existsSync(candidate));

if (hostCandidates.length === 0) {
  console.log('skip host renderPrompt check (set DSH_SYSTEM_PROMPT_PATH to enable)');
} else {
  const host = await import(pathToFileURL(hostCandidates[0]).href);
  const sections = identity.overlayOfficialIdentity([
    { name: 'deployment:persona', text: 'You are a coding agent powered by the {{model}} model.' },
    { name: 'deployment:persona-suffix', text: 'Your working directory is {{cwd}}.' },
  ]);
  check('generated sections render through host renderPrompt()', () => {
    for (const section of sections) {
      host.renderPrompt({
        sections: [{ name: section.name, text: String(section.text || '') }],
        variables: { provider: 'test-provider', mode: 'test-mode' },
      });
    }
  });
}

if (failures.length > 0) {
  console.error('\n' + failures.length + ' check(s) failed');
  process.exit(1);
}
console.log('\nall checks passed');
