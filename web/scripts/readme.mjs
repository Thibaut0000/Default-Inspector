// Writes the tables of the README from metrics.json, so that no figure is typed by hand.
// With --check, changes nothing and fails when the README is out of date.
import { readFileSync, writeFileSync } from 'node:fs'

const readme = new URL('../../README.md', import.meta.url)
const { categories, comparisons = [], failures = [], fewShot } = JSON.parse(readFileSync(new URL('../public/metrics.json', import.meta.url), 'utf8'))

const auroc = (x) => (x == null ? '' : x.toFixed(3))
const percent = (x) => (x == null ? '' : `${(100 * x).toFixed(0)} %`)
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const row = (cells) => `| ${cells.join(' | ')} |`
const table = (head, rows) => [row(head), row(head.map((_, i) => (i ? '--:' : '---'))), ...rows.map(row)].join('\n')
const pending = 'Evaluation in progress.'

const names = new Map(categories.map((c) => [c.id, c.name.en]))

function results() {
  const columns = [['imageAuroc', auroc], ['pixelAuroc', auroc], ['aupro', auroc], ['precision', percent], ['recall', percent], ['falseAlarmRate', percent]]
  const sorted = [...categories].sort((a, b) => b.imageAuroc - a.imageAuroc)
  const rows = sorted.map((c) => [c.name.en + (c.inDemo ? ' *' : ''), ...columns.map(([key, format]) => format(c[key]))])
  const average = columns.map(([key, format]) => `**${format(mean(categories.map((c) => c[key])))}**`)
  return table(['Object', 'Image AUROC', 'Pixel AUROC', 'AUPRO', 'Precision', 'Recall', 'False alarms'], [...rows, ['**Mean**', ...average]])
}

function few() {
  if (!fewShot?.length) return pending
  const counts = [...new Set(fewShot.map((f) => f.shots))].sort((a, b) => a - b)
  const average = (shots, key) => mean(fewShot.filter((f) => f.shots === shots).map((f) => f[key]))
  return table(['Healthy photos', 'Image AUROC', 'Recall', 'False alarms'], counts.map((n) => [n, auroc(average(n, 'imageAurocMean')), percent(average(n, 'recallMean')), percent(average(n, 'falseAlarmRateMean'))]))
}

function comparison() {
  const all = [['resnet18', 'ResNet18, 6,000 patches (site)'], ['resnet18_full', 'ResNet18, every patch'], ['wide_resnet50', 'WideResNet50, 6,000 patches']]
  // A mean over some of the objects would not compare with the others.
  const variants = all.filter(([v]) => comparisons.length && comparisons.every((c) => c[v]))
  if (variants.length < 2) return pending
  const rows = comparisons.map((c) => [names.get(c.id), ...variants.map(([v]) => auroc(c[v].imageAuroc))])
  const average = variants.map(([v]) => `**${auroc(mean(comparisons.map((c) => c[v].imageAuroc)))}**`)
  const missing = all.filter((v) => !variants.includes(v)).map(([, name]) => `\n\n${name}: evaluation in progress.`)
  // Computed apart, on the scores in ml/results: the 95 % interval of the mean difference is -0.015 to 0.005.
  const networks = variants.some(([v]) => v === 'wide_resnet50') ? '\n\nNo clear difference on average between the two networks: the larger one does better on some objects and\nworse on others.' : ''
  const aupro = (v) => auroc(mean(comparisons.map((c) => c[v].aupro)))
  const banks = variants.some(([v]) => v === 'resnet18_full') ? `\n\nOn these twelve objects, keeping 6,000 patches costs nothing measurable in detection, and makes heatmaps\nslightly less precise (AUPRO ${aupro('resnet18')} against ${aupro('resnet18_full')}).` : ''
  return table(['Object', ...variants.map(([, name]) => name)], [...rows, ['**Mean**', ...average]]) + networks + banks + missing.join('')
}

function errors() {
  if (!failures.length) return pending
  const cell = (f) => `<td><img src="web/public/${f.file}" width="190" alt="${names.get(f.id)}, ${f.label === 'anomaly' ? 'defect missed' : 'false alarm'}"><br>${names.get(f.id)}<br><b>${f.label === 'anomaly' ? 'Defect missed' : 'False alarm'}</b><br>Score ${f.score.toFixed(2)}, threshold ${f.threshold.toFixed(2)}</td>`
  const rows = []
  for (let i = 0; i < failures.length; i += 4) rows.push(`<tr>${failures.slice(i, i + 4).map(cell).join('')}</tr>`)
  return `<table>\n${rows.join('\n')}\n</table>`
}

const before = readFileSync(readme, 'utf8')
let after = before
for (const [name, content] of Object.entries({ results: results(), 'few-shot': few(), comparison: comparison(), failures: errors() })) {
  const [start, end] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`]
  const [from, to] = [after.indexOf(start), after.indexOf(end)]
  if (from < 0 || to < from) throw new Error(`README.md has no "${name}" section`)
  after = `${after.slice(0, from + start.length)}\n${content}\n${after.slice(to)}`
}

if (after === before) console.log('README.md is up to date')
else if (process.argv.includes('--check')) {
  console.error('README.md does not match metrics.json. Run: npm run readme')
  process.exitCode = 1
} else writeFileSync(readme, after)
