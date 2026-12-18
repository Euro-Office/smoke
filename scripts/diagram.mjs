// SPDX-FileCopyrightText: 2026 Euro-Office contributors
// SPDX-License-Identifier: AGPL-3.0-only
// Renders docs/structure.svg from docs/structure.json and distros.json.
// Usage: node scripts/diagram.mjs [--check]   (npm run diagram)
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'))
const s = read('docs/structure.json')
const distros = read('distros.json')

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const W = 900
const out = []
const problems = []

// Conservative per-char width estimate (em); the build fails instead of overflowing a box
const EM = { sans: 0.53, mono: 0.62 }
const width = (str, size, mono) => [...str].length * size * (mono ? EM.mono : EM.sans)
const SIZE = { b: 13.5, m: 12.5, h2: 17, h3: 13.5, bandh: 17, bandc: 15, bands: 12.5, col: 11.5, pt: 11.5, chip: 12, tier: 12.5 }
const MONO = new Set(['h2', 'bandc'])

function t(x, y, str, cls = 'b', anchor = 'start', max = Infinity) {
  const w = width(str, SIZE[cls.split(' ')[0]] ?? 13.5, MONO.has(cls)) + (cls === 'col' ? str.length * 0.9 : 0)
  if (w > max) problems.push(`text too wide (${Math.ceil(w)} > ${max}): ${str}`)
  out.push(`<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(str)}</text>`)
}
const rect = (x, y, w, h, cls = 'card', r = 10) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" class="${cls}"/>`)
const arrow = (x1, y1, x2, y2) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="arr" marker-end="url(#ah)"/>`)
function pill(x, y, label, st) {
  const w = width(label, SIZE.pt) + 18
  rect(x - w, y, w, 20, `pill-${st}`, 10)
  t(x - w / 2, y + 14, label, `pt pt-${st}`, 'middle')
}

// callers
const cw = 164
s.callers.forEach((c, i) => {
  const x = 20 + i * (cw + 10)
  rect(x, 10, cw, 58)
  out.push(`<circle cx="${x + 16}" cy="30" r="5" class="dot-${c.status}"/>`)
  t(x + 28, 35, c.name, 'h3', 'start', cw - 28)
  t(x + 14, 56, c.sub, 'm', 'start', cw - 24)
  arrow(x + cw / 2, 68, x + cw / 2, 96)
})

// smoke band
rect(20, 100, 860, 62, 'band', 12)
t(40, 127, s.band.title, 'bandh')
t(222, 127, s.band.command, 'bandc', 'start', 640)
t(40, 150, s.band.sub, 'bands', 'start', 820)
for (const [x, label] of [[20, 'TARGET · WHAT IT BRINGS UP'], [300, 'SHARED CHECKS'], [660, 'RUNS ON · TIME PER RUN']]) t(x, 194, label, 'col')

// target rows
const y0 = 204, gap = 14, rowH = (n) => 36 + Math.max(n.brings.length * 19, n.checks.length * 22, n.runs.length * 24) + 10
let y = y0
for (const n of s.targets) {
  const rh = Math.max(112, rowH(n))
  rect(20, y, 250, rh, `card edge-${n.status}`)
  t(36, y + 26, n.name, 'h2')
  pill(258, y + 10, n.label, n.status)
  n.brings.forEach((l, j) => t(36, y + 50 + j * 19, l, 'b', 'start', 222))
  arrow(270, y + rh / 2, 296, y + rh / 2)
  rect(300, y, 330, rh)
  n.checks.forEach((l, j) => {
    out.push(`<path d="M314 ${y + 22 + j * 22} l4 4 l8 -9" class="tick"/>`)
    t(334, y + 27 + j * 22, l, 'b', 'start', 286)
  })
  arrow(630, y + rh / 2, 656, y + rh / 2)
  rect(660, y, 220, rh, 'card soft')
  n.runs.forEach((l, j) => t(676, y + 30 + j * 24, l, 'b', 'start', 192))
  y += rh + gap
}

// distro matrix from distros.json
const label = (d) => {
  const [img, ver] = d.split(':')
  const name = { ubuntu: 'Ubuntu', debian: 'Debian', fedora: 'Fedora', 'rockylinux/rockylinux': 'Rocky', almalinux: 'Alma', 'opensuse/leap': 'openSUSE Leap', 'registry.suse.com/bci/bci-base': 'SLES' }[img] ?? img
  return `${name} ${ver.replace(/\.0$/, '')}`
}
const tiers = Object.entries(s.matrix.tiers).map(([name, v]) => ({
  name, ...v, items: [...new Set(distros.filter((d) => d.tier === name).map((d) => label(d.distro)))],
}))
const unknown = distros.filter((d) => !s.matrix.tiers[d.tier])
if (unknown.length) throw new Error(`tier missing in docs/structure.json: ${unknown[0].tier}`)
const rows = [...tiers, ...s.matrix.extraTiers]
y += 6
const mh = 46 + rows.length * 26 + 38
rect(20, y, 860, mh)
t(36, y + 26, s.matrix.title, 'h2')
t(864, y + 26, s.matrix.subtitle, 'm', 'end')
rows.forEach((tier, k) => {
  const yy = y + 44 + k * 26
  t(36, yy + 14, tier.name, `tier tier-${tier.status}`)
  let x = 150
  for (const d of tier.items) {
    const w = width(d, SIZE.chip) + 18
    if (x + w > 880 - 16) throw new Error(`chips overflow in tier ${tier.name}`)
    rect(x, yy, w, 20, `chip-${tier.status}`, 6)
    t(x + w / 2, yy + 14, d, 'chip', 'middle')
    x += w + 8
  }
})
t(36, y + mh - 14, s.matrix.footer.replace(/\d+ legs/, `${distros.length} legs`), 'm', 'start', 828)

// legend
const ly = y + mh + 22
s.legend.items.forEach((it, k) => {
  const x = 20 + k * 100
  out.push(`<circle cx="${x + 6}" cy="${ly}" r="5" class="dot-${it.status}"/>`)
  t(x + 18, ly + 5, it.label, 'm')
})
t(880, ly + 5, s.legend.note, 'm', 'end', 560)
const H = ly + 16
if (problems.length) throw new Error(problems.join("\n"))

const light = { card: '#fff', border: '#d0d7de', secondary: '#f6f8fa', primary: '#1f2937', primaryF: '#fff', foreground: '#1f2328', muted: '#59636e', success: '#1a7f37', warning: '#9a6700' }
const dark = { card: '#161b22', border: '#3d444d', secondary: '#0d1117', primary: '#30363d', primaryF: '#f0f6fc', foreground: '#e6edf3', muted: '#9198a1', success: '#3fb950', warning: '#d29922' }
// plain colours instead of CSS variables: rsvg and some previewers ignore var()
const rules = (c) => `
.card{fill:${c.card};stroke:${c.border};stroke-width:1.2}
.soft{fill:${c.secondary}}
.band{fill:${c.primary}}
.bandh{fill:${c.primaryF};font-size:17px;font-weight:700}
.bandc{fill:${c.primaryF};font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:15px}
.bands{fill:${c.primaryF};opacity:.85;font-size:12.5px}
.h2{fill:${c.foreground};font-size:17px;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.h3{fill:${c.foreground};font-size:13.5px;font-weight:650}
.b{fill:${c.foreground};font-size:13.5px}
.m{fill:${c.muted};font-size:12.5px}
.col{fill:${c.muted};font-size:11.5px;font-weight:700;letter-spacing:.08em}
.arr{stroke:${c.muted};stroke-width:1.6}
#ah path{fill:${c.muted}}
.tick{fill:none;stroke:${c.success};stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pt{font-size:11.5px;font-weight:650}
.pill-done{fill:${c.success};fill-opacity:.16}.pt-done{fill:${c.success}}
.pill-prog{fill:${c.warning};fill-opacity:.18}.pt-prog{fill:${c.warning}}
.pill-plan{fill:${c.muted};fill-opacity:.14}.pt-plan{fill:${c.muted}}
.edge-done{stroke:${c.success};stroke-width:1.6}.edge-prog{stroke:${c.warning};stroke-width:1.6}.edge-plan{stroke:${c.border};stroke-dasharray:5 4}
.dot-done{fill:${c.success}}.dot-prog{fill:${c.warning}}.dot-plan{fill:${c.muted}}
.chip{fill:${c.foreground};font-size:12px}
.chip-done{fill:${c.success};fill-opacity:.14;stroke:${c.success};stroke-width:1}
.chip-prog{fill:${c.warning};fill-opacity:.12;stroke:${c.warning};stroke-width:1}
.chip-plan{fill:none;stroke:${c.muted};stroke-width:1;stroke-dasharray:4 3}
.tier{font-size:12.5px;font-weight:700}.tier-done{fill:${c.success}}.tier-prog{fill:${c.warning}}.tier-plan{fill:${c.muted}}
`
const css = (rules(light) + '@media (prefers-color-scheme:dark){' + rules(dark) + '}').replace(/\n/g, '')
const fontCss = 'svg{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Euro-Office smoke test structure"><style>${fontCss}${css}</style><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>${out.join('\n')}\n</svg>\n`
writeFileSync(new URL('docs/structure.svg', root), svg)
