/** Every file in .github/workflows must be valid YAML with a `jobs` map whose steps each do something.
 *  A step name such as "Sheet lint (warning only: ...)" has a colon followed by a space, which is a YAML syntax error: GitHub then refuses the whole
 *  workflow ("likely failed because of a workflow file issue") and not a single job runs, while every local check stays green.
 *  And they all run the ONE Node version in .nvmrc, the one the checks are run with before a push. Each workflow used to write its own (20 in some, 22 in
 *  others), so a check that passed here failed on GitHub after the push (2026-12-27).
 *    node scripts/check_workflows_parse.cjs */
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const dir = path.join(__dirname, '..', '.github', 'workflows');
let failures = 0;
for (const f of fs.readdirSync(dir).filter(n => /\.ya?ml$/.test(n))) {
  const doc = YAML.parseDocument(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (doc.errors.length) { failures++; for (const e of doc.errors) console.log(`  FAIL ${f}: ${e.message.split('\n')[0]}`); continue; }
  const j = doc.toJS();
  // `on` is parsed as the boolean key true by YAML 1.1 readers, as the string "on" by 1.2: accept both
  if (!j || typeof j.jobs !== 'object' || !Object.keys(j.jobs).length) { failures++; console.log(`  FAIL ${f}: no jobs`); continue; }
  for (const [name, job] of Object.entries(j.jobs)) {
    const steps = job.steps ?? [];
    const bad = steps.filter(s => !s.run && !s.uses);
    if (job.uses) continue; // a reusable workflow call has no steps
    if (!steps.length) { failures++; console.log(`  FAIL ${f}: job "${name}" has no steps`); }
    for (const s of steps.filter(s => /^actions\/setup-node@/.test(s.uses ?? '') && s.with?.['node-version-file'] !== '.nvmrc')) {
      failures++; console.log(`  FAIL ${f}: "${name}" picks its own Node (${s.with?.['node-version'] ?? 'the default'}); use node-version-file: .nvmrc`);
    }
    for (const s of bad) { failures++; console.log(`  FAIL ${f}: a step of "${name}" has neither run nor uses (${JSON.stringify(s.name ?? '')})`); }
  }
  console.log(`  ok   ${f}`);
}
const node = fs.readFileSync(path.join(__dirname, '..', '.nvmrc'), 'utf8').trim(), mine = process.versions.node.split('.')[0];
if (mine !== node) { failures++; console.log(`  FAIL this computer runs Node ${mine} and GitHub Node ${node}: a check can pass here and fail there. Install Node ${node}, or change .nvmrc`); }
console.log(failures ? `\n${failures} FAILURE(S)` : '\nOK  every workflow parses');
process.exit(failures ? 1 : 0);
