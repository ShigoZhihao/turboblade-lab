// Writes docs/REFERENCES.md from the source data of the course (web/course_refs.js): run `node scripts/build_references.js`.
// With --check it writes nothing and fails when the document is not up to date.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), web = path.join(root, 'web');
for (const f of ['presets', 'geometry', 'hydraulics', 'metrics', 'course_refs', 'course', 'course_design']) require(path.join(web, f + '.js'));
for (const f of fs.readdirSync(path.join(web, 'course')).filter(f => /^ch.*\.js$/.test(f)).sort()) require(path.join(web, 'course', f));
const {WORKS, TOPICS, TOOL} = globalThis.TBCourseRefs, chapters = globalThis.TBCourse.CHAPTERS;

const cell = s => s.replace(/\|/g, '\\|');
const short = k => { const w = WORKS[k], a = w.authors.replace(/\s*\(editors?\)|, Jr\./g, ''), names = a.split(/;| and |(?<=\.),/).filter(x => x.trim()), last = x => x.split(',')[0].trim(); return (names.length > 2 ? last(names[0]) + ' et al.' : names.map(last).join(' and ')) + (w.year === 'online' ? '' : ' ' + w.year); };
const link = k => `[${short(k)}](#${k.replace(/_/g, '-')})`;
const out = [`# References

This document lists the literature behind TurboBlade Lab: the geometry, the CAD surfaces, the 1-D design point and the course "Learn the basics".

- **Read** means: the passage in the column "Place" was read and compared with the statement.
- **Further reading** means: only the catalogue record was checked, not the passage.

A source supports the method. It does not prove that a blade made with this tool performs well. See [Known limitations](KNOWN_LIMITATIONS.md). The equations are in [Engineering model](ENGINEERING_MODEL.md).

\`scripts/build_references.js\` writes this file from \`web/course_refs.js\`. Change the data there, not here.

## Where the tool uses them

| Part of the tool | Code | Source and place | What the tool takes from it |
|---|---|---|---|`];
for (const r of TOOL) for (const [i, x] of r.sources.entries()) out.push(`| ${i ? '' : r.part} | ${i ? '' : '`' + r.file + '`'} | ${link(x.work)}${x.where ? ', ' + cell(x.where) : ''}${x.read ? '' : ' (further reading)'} | ${cell(x.why)} |`);
out.push('', '## Where the course uses them');
chapters.forEach((c, i) => {
  out.push('', `### Chapter ${i + 1}: ${c.title}`, '', '| Step | Source and place | What it supports |', '|---|---|---|');
  c.steps.forEach((s, j) => s.refs.flatMap(r => TOPICS[r]).forEach((x, n) => out.push(`| ${n ? '' : `${i + 1}.${j + 1} ${cell(s.title)}`} | ${link(x.work)}${x.where ? ', ' + cell(x.where) : ''}${x.read ? '' : ' (further reading)'} | ${cell(x.why)} |`)));
});
out.push('', '## Full list', '');
const read = new Set([...Object.values(TOPICS).flat(), ...TOOL.flatMap(r => r.sources)].filter(x => x.read).map(x => x.work));
for (const [title, list] of [['Read', Object.keys(WORKS).filter(k => read.has(k))], ['Further reading', Object.keys(WORKS).filter(k => !read.has(k))]]) {
  out.push(`### ${title}`, '');
  for (const k of list.sort((a, b) => short(a).localeCompare(short(b)))) { const w = WORKS[k]; out.push(`- <a id="${k.replace(/_/g, '-')}"></a>${w.authors}${w.year === 'online' ? '' : ` (${w.year})`}${w.year === 'online' || !w.authors.endsWith('.') ? '.' : ''} [${w.title}](${w.url}). ${w.source}.`); }
  out.push('');
}
const text = out.join('\n').replace(/\n+$/, '\n'), file = path.join(root, 'docs', 'REFERENCES.md');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === text;
  console.log(same ? 'docs/REFERENCES.md is up to date' : 'docs/REFERENCES.md is old: run node scripts/build_references.js'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(file, text); console.log('Wrote docs/REFERENCES.md: ' + Object.keys(WORKS).length + ' works');
