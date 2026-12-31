// Il circuito: il chip è il compito, il granchietto è il worker. Funzione pura (piano, larghezza,
// secondo) -> stringa SVG, ridisegnata una volta al secondo come fa il pannello di Claude Code.
// Il ruolo è solo un'etichetta del compito: non decide né chi lo fa né come.
const ROLES = { Analista: '#6cb8ff', Architetto: '#b69cff', Sviluppatore: '#ff8f66', Tester: '#ffd05c', Revisore: '#ff7fae', Redattore: '#63dba0' }
const PLAIN = '#b9c4d2'
const LEVEL = { explore: 'Explore', heavy: 'Heavy', careful: 'Careful', medium: 'Medium', light: 'Light', 'codex-sol': 'Codex Sol', other: 'Agente tuo' }
// Modello e sforzo, con le stesse scritte del pannello di oggi.
const MODEL = { explore: 'Haiku', heavy: 'Opus · xhigh', careful: 'Opus · high', medium: 'Sonnet · medium', light: 'Sonnet · low', 'codex-sol': 'Codex · Sol', other: 'Opus' }
const P = {
  map: ['leggo le rotte', 'cerco i chiamanti', 'segno i punti'], plan: ['leggo le tabelle', 'confronto due strade', 'scrivo la scelta', 'provo la migrazione'],
  code: ['studio il servizio', 'scrivo i test', 'scrivo il codice', 'lancio i test'], test: ['avvio il server', 'provo un ordine', 'provo un rimborso', 'scrivo i passi'],
  fix: ['rifaccio l’errore', 'correggo il calcolo', 'lancio i test'], text: ['rileggo i testi', 'correggo le voci', 'scrivo la guida'], review: ['leggo le modifiche', 'controllo i casi', 'scrivo il verdetto'], safe: ['leggo i permessi', 'cerco falle', 'scrivo il rapporto'],
}
// t titolo, w worker, after dipendenze, s/e inizio e fine, r ruolo (facoltativo)
const K = (t, w, after, s, e, p, give, r = '', more) => ({ t, w, after, s, e, p: P[p], give, r, ...more })
const PLANS = {
  piccolo: {
    end: 110, workers: { A: 'explore', B: 'heavy', C: 'careful', D: 'careful', E: 'medium', F: 'light', G: 'codex-sol' }, tasks: [
      K('Mappare il codice', 'A', [], 3, 13, 'map', 'mappa dei file', 'Analista'),
      K('Schema del database', 'B', [1], 16, 30, 'plan', 'schema scelto', 'Architetto'),
      K('API degli ordini', 'C', [2], 33, 47, 'code', 'API pronte', 'Sviluppatore'),
      K('Pagina ordini', 'D', [2], 33, 49, 'code', 'pagina pronta', 'Sviluppatore'),
      K('Esportare gli ordini', 'C', [3], 52, 62, 'code', 'esportazione pronta'),
      K('Prove complete', 'E', [4, 5], 65, 92, 'test', 'prove superate', 'Tester', { fail: [71, 84] }),
      K('Testi e guida', 'F', [4], 52, 60, 'text', 'testi pronti', 'Redattore'),
      K('Correggere il rimborso', 'C', [6], 76, 82, 'fix', 'rimborso corretto', '', { extra: true }),
      K('Revisione finale', 'G', [6, 7], 95, 105, 'review', 'promosso', 'Revisore'),
    ], talk: [[71, 6, 0, 'rimborso pagato due volte'], [84, 0, 6, 'corretto, riprova']],
    uses: [['build', 2, 25, 25, 29], ['build', 3, 39, 39, 44], ['build', 4, 39, 44, 48], ['build', 0, 53, 53, 58], ['build', 5, 54, 58, 61], ['server', 6, 65, 65, 92], ['browser', 6, 67, 67, 71], ['build', 8, 78, 78, 82], ['browser', 6, 84, 84, 90], ['build', 9, 98, 98, 103]],
    notes: [[28, 2, 'importi sempre in centesimi', [[34, 3], [35, 4]]], [45, 3, 'i rimborsi passano da /refund', [[53, 5], [66, 6]]], [47, 4, 'le date sono in UTC', [[54, 7], [67, 6]]], [72, 6, 'rimborso pagato due volte', [[77, 8]]], [81, 8, 'ora controlla l’id del rimborso', [[86, 6], [96, 9]]]],
  },
  grande: {
    end: 104, workers: { A: 'explore', B: 'explore', C: 'heavy', D: 'careful', E: 'careful', F: 'careful', G: 'other', H: 'medium', I: 'light', J: 'codex-sol', K: 'careful' }, tasks: [
      K('Mappare il codice', 'A', [], 3, 11, 'map', 'mappa dei file', 'Analista'), K('Mappare i pagamenti', 'B', [], 3, 13, 'map', 'mappa pagamenti', 'Analista'),
      K('Schema ordini', 'C', [1], 14, 24, 'plan', 'schema ordini', 'Architetto'), K('Schema pagamenti', 'C', [2], 29, 39, 'plan', 'schema pagamenti', 'Architetto'),
      K('API ordini', 'D', [3], 27, 39, 'code', 'API ordini', 'Sviluppatore'), K('API pagamenti', 'E', [4], 42, 54, 'code', 'API pagamenti', 'Sviluppatore'),
      K('API rimborsi', 'E', [4], 59, 68, 'code', 'API rimborsi', 'Sviluppatore'), K('Notifiche', 'D', [3], 44, 52, 'code', 'notifiche'),
      K('Pagina ordini', 'F', [5], 42, 55, 'code', 'pagina ordini', 'Sviluppatore'), K('Pagina pagamenti', 'K', [6], 58, 69, 'code', 'pagina pagamenti', 'Sviluppatore', { from: 'F' }),
      K('Controllo sicurezza', 'G', [6, 7], 71, 80, 'safe', 'nessuna falla'), K('Prove ordini', 'H', [9], 58, 68, 'test', 'ordini a posto', 'Tester'),
      K('Prove pagamenti', 'H', [10], 73, 83, 'test', 'pagamenti a posto', 'Tester'), K('Guida utente', 'I', [9], 58, 66, 'text', 'guida pronta', 'Redattore'),
      K('Changelog', 'I', [12], 73, 79, 'text', 'changelog', 'Redattore'), K('Revisione finale', 'J', [11, 12, 13], 86, 98, 'review', 'promosso', 'Revisore'),
    ], talk: [],
    uses: [['build', 5, 33, 33, 38], ['build', 6, 47, 47, 51], ['build', 9, 48, 51, 54], ['server', 12, 58, 58, 68], ['browser', 12, 60, 60, 67], ['build', 7, 61, 61, 65], ['build', 10, 62, 65, 68], ['server', 13, 73, 73, 83], ['build', 11, 74, 74, 79], ['browser', 13, 75, 75, 82], ['build', 16, 90, 90, 96]],
    notes: [[22, 3, 'importi sempre in centesimi', [[28, 5], [45, 8]]], [37, 4, 'una ricevuta per pagamento', [[43, 6], [60, 7]]], [53, 9, 'le date sono in UTC', [[59, 12], [59, 14]]], [66, 7, 'i rimborsi passano da /refund', [[72, 11], [74, 13]]], [78, 11, 'permessi controllati', [[87, 16]]]],
  },
}
let plan = PLANS.piccolo, dress = 'classic'
const TOOLS = [['build', 'Build e test'], ['browser', 'Browser'], ['server', 'Server']]
const queued = (i, t) => plan.uses.find(u => u[1] === i && t >= u[2] && t < u[3])
const holder = (tool, t) => plan.uses.find(u => u[0] === tool && t >= u[3] && t < u[4])
const who = i => i ? plan.tasks[i - 1].w : 'un’altra sessione'
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const inside = (r, t) => !!r && t >= r[0] && t < r[1]
const roleColor = k => ROLES[k.r] || PLAIN
const jobsOf = w => plan.tasks.map((k, i) => ({ ...k, i: i + 1 })).filter(k => k.w === w).sort((a, b) => a.s - b.s)
const prevJob = k => jobsOf(k.w).filter(j => j.s < k.s).pop()
const stateOf = (k, t) => {
  const n = k.p.length
  if (t < k.s) return { st: 'plan', k: 0, n, note: 'aspetta ' + (k.after.join(' e ') || 'il via') }
  if (t >= k.e) return { st: 'done', k: n, n, note: k.give }
  let a = 0, all = 0
  for (let i = k.s; i < k.e; i++) if (!queued(k.i, i) && !inside(k.fail, i)) { all++; if (i < t) a++ }
  const d = Math.min(n - 1, Math.floor(a / all * n)), st = inside(k.fail, t) ? 'fail' : queued(k.i, t) ? 'wait' : 'run'
  return { st, k: d, n, note: st === 'fail' ? 'trovato un errore' : st === 'wait' ? 'in coda' : k.p[d] }
}
const tasksAt = t => plan.tasks.map((k, i) => ({ ...k, i: i + 1, now: stateOf({ ...k, i: i + 1 }, t) })).filter(a => !a.extra || t >= a.s - 4)
// Gli scambi che savvy fa già: incarichi, consegne e correzioni, sempre passando dal direttore.
const messages = () => [
  ...plan.tasks.map((k, i) => { const p = prevJob(k), t = k.t.toLowerCase(); return p ? { at: k.s - 4, a: 0, b: p.i, w: k.w, x: 'ora fai: ' + t } : { at: k.s - 2, a: 0, b: i + 1, w: k.w, walk: true, x: k.from ? `riparti dagli appunti di ${k.from}` : 'nuovo, per: ' + t } }),
  ...plan.tasks.map((k, i) => ({ at: k.e, a: i + 1, b: 0, w: k.w, x: k.give })),
  ...plan.talk.map(([at, a, b, x]) => ({ at, a, b, x, w: plan.tasks[(a || b) - 1].w, show: true })),
].sort((p, q) => p.at - q.at)

const R = (x, y, w, h, c, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" ${more}/>`
const T = (x, y, s, c = '#e8edf4', size = 12, more = '') => `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" ${more}>${s}</text>`
const B = 'font-weight="700"', RGT = 'text-anchor="end"', OK = '#4fd69c', KO = '#ff6a5e', HOLD = '#ffb84d', USE = '#59d3e6', WAITING = '#5f8a80', TRIP = 2
const wrap2 = (s, w) => { const m = Math.floor(w / 5.7), i = s.length <= m ? s.length : Math.max(s.lastIndexOf(' ', m), 1); return [s.slice(0, i), s.slice(i + 1)] }
const fit = (s, w, em = 5.8) => { const m = Math.max(2, Math.floor(w / em)); return esc(s.length > m ? s.slice(0, m - 1) + '…' : s) }
const tone = a => ({ plan: WAITING, run: roleColor(a), wait: HOLD, fail: KO, done: OK })[a.now.st]
const sprite = (fig, run, x, y, s) => `<g transform="translate(${x - 16 * s},${y - 16 * s}) scale(${s})">${SPR.f[dress][fig][run ? 0 : 1]}</g>`

// Carico del PC, inventato ma coerente con quello che gira in quel momento.
const load = t => {
  const run = tasksAt(t).filter(a => a.now.st === 'run').length, on = n => holder(n, t) ? 1 : 0, j = Math.sin(t * 1.7) * 3 + Math.sin(t * .6) * 3
  return { CPU: Math.round(Math.max(4, Math.min(99, 11 + run * 4 + on('build') * 58 + on('browser') * 9 + on('server') * 5 + j))), RAM: Math.round(41 + plan.tasks.filter(k => t >= k.s - 2).length * .9 + on('build') * 17 + on('browser') * 8 + on('server') * 5 + j / 4) }
}
// Disposizione: una fascia per livello di dipendenza, divisa in righe da `cols` chip.
const TOP = 158, FULL = 98, SLIM = 34, LEFT = 24, RIGHT = 20, GAP = 24
const layout = (W, t) => {
  const crew = tasksAt(t), cols = Math.max(1, Math.min(4, Math.floor((W - LEFT - RIGHT + GAP) / (170 + GAP)))), cw = (W - LEFT - RIGHT - GAP * (cols - 1)) / cols
  const lvl = {}, col = {}, rows = [], big = plan.tasks.length > 10
  const depth = a => lvl[a.i] ??= a.after.length ? 1 + Math.max(...a.after.map(d => depth(crew.find(c => c.i === d)))) : 0
  crew.forEach(depth)
  for (let l = 0; l <= Math.max(...Object.values(lvl)); l++) {
    const list = crew.filter(a => lvl[a.i] === l).map(a => ({ a, w: a.after.length ? a.after.reduce((s, d) => s + col[d], 0) / a.after.length : 0 })).sort((p, q) => p.w - q.w || p.a.i - q.a.i)
    for (let j = 0; j < list.length; j += cols) {
      const part = list.slice(j, j + cols), used = new Set()
      part.forEach(({ a, w }) => { let c = Math.round(w); while (used.has(c)) c = (c + 1) % cols; used.add(c); col[a.i] = c })
      rows.push(part.map(p => p.a))
    }
  }
  // Con tanti compiti, le righe dove non succede niente si stringono.
  const busy = a => ['run', 'wait', 'fail'].includes(a.now.st) || (a.now.st === 'done' && t - a.e < 3) || (a.now.st === 'plan' && a.s - t <= 3)
  const pos = {}, rowOf = {}, gy = []; let y = TOP + 14
  const gut = rows.map((r, i) => { const src = new Set(); crew.forEach(a => a.after.forEach(d => { if (rows[i - 1]?.some(b => b.i === d) || r.includes(a)) src.add(d) })); return 26 + Math.min(4, src.size) * 7 })
  rows.forEach((r, i) => { gy.push(y); y += gut[i]; const h = !big || r.some(busy) ? FULL : SLIM; r.forEach(a => { rowOf[a.i] = i; pos[a.i] = { x: LEFT + col[a.i] * (cw + GAP), y, w: cw, h } }); y += h })
  gy.push(y)
  return { crew, pos, rowOf, col, cols, gy, H: y + 12 }
}
// Le piste: sempre orizzontali o verticali, nei canali tra i chip.
const route = (L, a, b, x0, x1) => {
  const p = L.pos[a], q = L.pos[b], ra = L.rowOf[a], rb = L.rowOf[b], lane = 14 + (a % 4) * 7
  x0 ??= p.x + p.w * .55; x1 ??= q.x + q.w * (.38 + (a % 4) * .11)
  if (ra === rb) { const y = L.gy[ra] + 8; return [[x0, p.y], [x0, y], [x1, y], [x1, q.y]] }
  const y0 = L.gy[ra + 1] + lane, y1 = L.gy[rb] + lane
  if (rb === ra + 1) return [[x0, p.y + p.h], [x0, y0], [x1, y0], [x1, q.y]]
  const cx = q.x + q.w + 5 + (a % (L.col[b] < L.cols - 1 ? 4 : 3)) * 5
  return [[x0, p.y + p.h], [x0, y0], [cx, y0], [cx, y1], [x1, y1], [x1, q.y]]
}
const bus = (L, b) => { const q = L.pos[b], y = L.gy[L.rowOf[b]] + 6; return [[10, 62], [10, y], [q.x + 20, y], [q.x + 20, q.y]] }
// Gli strumenti stanno sotto il direttore; il cavo scende a sinistra e arriva al chip.
const station = (W, n) => { const w = (W - 36) / 3; return { x: 22 + n * (w + 5), y: 102, w, h: 46 } }
const cable = (L, W, n, i) => { const z = station(W, n), q = L.pos[i], y = L.gy[L.rowOf[i]] + 11, c = z.x + z.w / 2; return [[c, z.y + z.h], [c, TOP - 5 + n * 4], [17, TOP - 5 + n * 4], [17, y], [q.x + 34, y], [q.x + 34, q.y]] }
// Il posto del worker sul chip e la strada per arrivarci.
const seat = q => q.h === SLIM ? { x: q.x + 21, y: q.y + 16, s: .9 } : { x: q.x + 25, y: q.y + 46, s: 1.3 }
const walk = (L, a, b) => {
  const z = seat(L.pos[b]), end = [z.x, z.y]
  if (!a) return [[32, 36], [18, 62], ...bus(L, b).slice(1).map(([x, y]) => [Math.max(18, x), y]), end]
  const o = seat(L.pos[a]), up = L.rowOf[a] > L.rowOf[b], mid = up ? route(L, b, a, z.x, o.x).reverse() : route(L, a, b, o.x, z.x)
  return [[o.x, o.y], ...mid, end]
}
const line = pts => 'M' + pts.map(p => p.map(v => v.toFixed(1))).join('L')
const along = (pts, f) => {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])); let d = seg.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, f))
  for (let i = 0; i < seg.length; i++) { if (d <= seg[i]) { const r = seg[i] ? d / seg[i] : 0; return [0, 1].map(k => pts[i][k] + (pts[i + 1][k] - pts[i][k]) * r) } d -= seg[i] }
  return pts[pts.length - 1]
}
// Nove punti lungo la pista per ogni secondo di viaggio.
const travel = (pts, f0, body) => `<g class="env" style="${[...Array(9)].map((_, i) => { const p = along(pts, f0 + i / 8 / TRIP); return `--p${i}:${p[0].toFixed(1)}px,${p[1].toFixed(1)}px` }).join(';')}">${body}</g>`
const letter = c => `<circle r="13" fill="${c}" opacity=".3"/>${R(-9, -6, 18, 12, '#fff', 2, `stroke="${c}" stroke-width="2"`)}<path d="M-8-5L0 1L8-5" fill="none" stroke="${c}" stroke-width="1.6"/>`
const crab = (w, run, s) => sprite(plan.workers[w], run, 0, 0, s) + `<circle cx="${11 * s}" cy="${13 * s}" r="8" fill="#f2f4f8" stroke="#121b24" stroke-width="1.500"/>` + T(11 * s, 13 * s + 4, w, '#121b24', 11, B + ' text-anchor="middle"')

const circuito = (W, t) => {
  const L = layout(W, t), O = layout(W, Math.max(0, t - 1)), all = messages(), DIR = '#f2f4f8'
  const color = m => m.a ? roleColor(plan.tasks[m.a - 1]) : DIR, live = all.filter(m => !m.walk && t >= m.at && t < m.at + TRIP)
  const done = L.crew.filter(a => a.now.st === 'done').length, started = plan.tasks.filter(k => t >= k.s - 2), team = new Set(started.map(k => k.w)).size, again = started.length - team
  const LOG = 4, BOARD = 104, H = L.H + BOARD + LOG * 19 + 36, LY = L.H + BOARD
  // Dove sta ogni worker: in cammino verso un compito, oppure fermo sull'ultimo.
  const where = Object.keys(plan.workers).flatMap(w => { const job = jobsOf(w).filter(k => t >= k.s - 2).pop(); return job ? [{ w, job, walking: t < job.s, from: prevJob(job)?.i || 0 }] : [] })
  const seated = new Set(where.filter(c => !c.walking).map(c => c.job.i))
  let b = R(0, 0, W, H, '#07201d')
  for (let i = 0; i < H / 7; i++) b += `<circle cx="${(i * 73 + 9) % W}" cy="${(i * 47 + 11) % L.H}" r="1.5" fill="#164840"/>`
  let w = L.crew.map(a => `<path d="${line(bus(L, a.i))}" fill="none" stroke="#1d4f46" stroke-width="1.5"/>`).join('')
  L.crew.forEach(a => a.after.forEach(d => {
    const src = L.crew.find(c => c.i === d), e = route(L, d, a.i), p = line(e), ready = src.now.st === 'done' || a.extra, on = ready && ['run', 'wait', 'fail'].includes(a.now.st)
    w += `<path d="${p}" fill="none" stroke="#07201d" stroke-width="7"/><path d="${p}" fill="none" stroke="${ready ? roleColor(src) : '#2b6c5f'}" stroke-width="3" stroke-linejoin="round" opacity="${ready ? (on ? .55 : .75) : 1}" ${ready ? '' : 'stroke-dasharray="5 5"'}/>` + (on ? `<path d="${p}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 18" stroke-linecap="round" class="flow"/>` : '')
    for (const q of [e[0], e[e.length - 1]]) w += `<circle cx="${q[0]}" cy="${q[1]}" r="4" fill="#d6b25e"/>`
  }))
  live.forEach(m => { w += `<path d="${line(bus(L, m.a || m.b))}" fill="none" stroke="${color(m)}" stroke-width="2.500"/>` })
  // Cavi: azzurro chi sta usando lo strumento, ambra tratteggiata chi è in coda.
  TOOLS.forEach(([id], n) => plan.uses.filter(u => u[0] === id && u[1] && t >= u[2] && t < u[4] && L.pos[u[1]]).forEach(u => {
    const p = line(cable(L, W, n, u[1])), wait = t < u[3]
    w += `<path d="${p}" fill="none" stroke="${wait ? HOLD : USE}" stroke-width="${wait ? 2 : 2.500}" ${wait ? 'stroke-dasharray="3 5" class="tw"' : 'opacity=".6"'}/>` + (wait ? '' : `<path d="${p}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 20" class="flow"/>`)
  }))
  b += `<g class="${L.H !== O.H ? 'fade' : ''}">${w}</g>`
  // Il direttore.
  const near = all.filter(m => t >= m.at && t < m.at + 3).pop()
  const says = done === plan.tasks.length ? 'tutto consegnato' : near ? (near.a ? `${near.w} dice: ${near.x}` : `a ${near.w}: ${near.x}`) : 'seguo i lavori'
  const count = `${team} worker${again ? `, ${again} riusi` : ''}`.replace(' 1 riusi', ' 1 riuso')
  b += R(4, 8, W - 8, 54, '#18222d', 7, `stroke="${DIR}" stroke-width="${near ? 2 : 1.2}"`) + sprite('other', !!near, 38, 36, 1.5) + T(70, 30, 'Direttore', '#fff', 13, B) + (W < 400 ? '' : T(134, 30, 'Opus · high', '#a9d3f5')) + T(70, 48, fit((W < 400 ? 'Opus · ' : '') + says, W - 86), '#c3ccd8') + T(W - 16, 30, W < 300 ? `${done}/${L.crew.length}` : `${done}/${L.crew.length} · ${count}`, '#fff', 12, B + ' ' + RGT)
  // Il PC: percentuale adesso e andamento degli ultimi 30 secondi.
  const now = load(t), past = [...Array(31)].map((_, i) => load(Math.max(0, t - 30 + i))), half = (W - 31) / 2
  ;['CPU', 'RAM'].forEach((n, i) => {
    const x = 22 + i * (half + 5), v = now[n], hot = v >= 85, c = hot ? KO : v >= 65 ? HOLD : OK, gx = x + 74, gw = half - 82
    b += R(x, 67, half, 30, '#101a22', 5) + T(x + 8, 86, n, '#c3ccd8', 12, B) + T(x + 68, 86, v + '%', c, 12, B + ' ' + RGT)
    b += `<path d="M${gx} 92L${past.map((p, j) => `${(gx + gw * j / 30).toFixed(1)} ${(92 - p[n] * .2).toFixed(1)}`).join('L')}L${gx + gw} 92Z" fill="${c}" opacity=".3"/><path d="M${past.map((p, j) => `${(gx + gw * j / 30).toFixed(1)} ${(92 - p[n] * .2).toFixed(1)}`).join('L')}" fill="none" stroke="${c}" stroke-width="1.500"/>`
  })
  // Gli strumenti: chi li usa, da quanto, e chi è in coda.
  const badge = (x, y, l, c) => `<circle cx="${x}" cy="${y}" r="8" fill="${c}"/>` + T(x, y + 4, l, '#121b24', 11, B + ' text-anchor="middle"')
  TOOLS.forEach(([id, name], n) => {
    const z = station(W, n), u = holder(id, t), line_ = plan.uses.filter(q => q[0] === id && t >= q[2] && t < q[3])
    b += R(z.x, z.y, z.w, z.h, '#121b24', 6, `stroke="${line_.length ? HOLD : u ? USE : '#35505a'}" stroke-width="${u ? 1.8 : 1}"`) + T(z.x + 8, z.y + 17, fit(name, z.w - 14, 6), u ? '#fff' : '#9db4ae', 12, B)
    if (!u) b += T(z.x + 8, z.y + 36, 'libero', '#8fa9a2')
    else b += (u[1] ? badge(z.x + 16, z.y + 32, who(u[1]), USE) : '') + T(z.x + (u[1] ? 29 : 8), z.y + 36, u[1] ? `${t - u[3]} s` : fit('altra sessione', line_.length ? z.w - 34 : z.w - 12), '#c3ccd8')
    line_.forEach((q, j) => { b += badge(z.x + z.w - 14 - j * 18, z.y + 32, who(q[1]), HOLD) })
    if (line_.length && u?.[1] && z.w > 120) b += T(z.x + z.w - 8 - line_.length * 18, z.y + 36, 'in coda', HOLD, 12, RGT)
  })
  // I compiti.
  L.crew.forEach(a => {
    const q = L.pos[a.i], o = O.pos[a.i], { st, k, n, note } = a.now, on = st !== 'plan', col = tone(a), slim = q.h === SLIM, here = seated.has(a.i)
    const mail = all.filter(m => m.show && m.b === a.i && t >= m.at + TRIP && t < m.at + TRIP + 3).pop()
    let g = ''
    if (!slim) for (let j = 0; j < 6; j++) g += R(-4, 9 + j * 11.5, q.w + 8, 4, '#b89a55')
    if (st === 'run' || st === 'fail') g += R(-5, -5, q.w + 10, q.h + 10, col, 10, 'class="pulse" opacity=".3"')
    g += R(0, 0, q.w, q.h, on ? '#121b24' : '#0f2624', 6, `stroke="${col}" stroke-width="${on ? 1.7 : 1}" ${on ? '' : 'stroke-dasharray="4 3"'}`)
    if (slim) g += T(42, 14, fit(`${a.i}. ${a.t}`, q.w - 62), on ? '#dfe8f0' : '#a5bcb6') + T(42, 28, fit(MODEL[plan.workers[a.w]], q.w - 62), '#8fb6d9', 11) + (st === 'done' ? `<path d="M${q.w - 18} 17l4 4 7-8" fill="none" stroke="${OK}" stroke-width="2.400"/>` : '') + (here || st === 'done' ? '' : `<circle cx="21" cy="17" r="8" fill="none" stroke="${WAITING}" stroke-dasharray="3 3"/>`)
    else {
      const x = 52, room = q.w - x - 6, level = LEVEL[plan.workers[a.w]], label = a.r || level
      // Posto vuoto finché il worker non arriva; spunta quando ha consegnato ed è passato ad altro.
      if (!here) g += st === 'done' ? `<circle cx="25" cy="46" r="13" fill="#173a2f"/><path d="M18 46l5 5 9-10" fill="none" stroke="${OK}" stroke-width="3"/>` : `<circle cx="25" cy="46" r="13" fill="none" stroke="${WAITING}" stroke-dasharray="4 4"/>`
      const model = MODEL[plan.workers[a.w]]
      g += T(8, 17, fit(`${a.i} · ${label}`, q.w - 16, 6.3), on ? (a.r ? roleColor(a) : PLAIN) : '#9db4ae', 12, B) + T(x, 91, fit(model, room - 26), on ? '#a9d3f5' : '#86a9bf')
      g += T(x, 35, fit(a.t, room, on ? 6.3 : 5.8), on ? '#fff' : '#b5cac4', 12, on ? B : '')
      if (mail) { const [l1, l2] = wrap2(`dal direttore: ${mail.x}`, room - 2); g += R(x - 4, 41, room + 6, 35, DIR, 5) + T(x, 55, esc(l1), '#101820') + T(x, 70, fit(l2, room), '#101820') }
      else if (st === 'wait') {
        const u = queued(a.i, t), h = holder(u[0], t), name = TOOLS.find(z => z[0] === u[0])[1]
        g += R(x - 4, 41, room + 6, 35, HOLD, 5) + T(x, 55, fit(`aspetta: ${name}`, room), '#101820', 12, B) + T(x, 70, fit(h ? (h[1] ? `lo usa ${who(h[1])} da ${t - h[3]} s` : 'lo usa un’altra sessione') : 'tocca a lui', room), '#101820')
      } else {
        g += T(x, 54, fit(note, room), st === 'fail' ? '#ffa79f' : on ? '#b4c1cf' : '#8fa9a2')
        const bw = room / n
        g += T(q.w - 8, 91, `${k}/${n}`, on ? '#fff' : '#9db4ae', 12, RGT)
        for (let j = 0; j < n; j++) g += R(x + j * bw, 66, bw - 3, 5, j < k ? col : '#29353f', 1, j === k && st === 'run' ? `class="tw" style="fill:${col}"` : '')
      }
    }
    const f = o || q
    b += `<g class="mv" style="--a:${f.x}px,${f.y}px;--b:${q.x}px,${q.y}px"><g class="${o ? '' : 'born'}">${g}</g></g>`
  })
  // I worker, sopra a tutto.
  where.forEach(({ w, job, walking, from }) => {
    if (walking) { b += travel(walk(L, from, job.i).map(([x, y]) => [Math.min(W - 24, x), y]), (t - job.s + TRIP) / TRIP, crab(w, true, 1.2)); return }
    const z = seat(L.pos[job.i]), y = O.pos[job.i] ? seat(O.pos[job.i]) : z, st = stateOf(job, t).st
    b += `<g class="mv" style="--a:${y.x}px,${y.y}px;--b:${z.x}px,${z.y}px">${crab(w, st === 'run', z.s)}${st === 'fail' ? T(8, -10, '!', KO, 22, B + ' class="tw"') : st === 'wait' ? `<g class="tw" transform="translate(14,-16)"><circle r="9" fill="${HOLD}"/><path d="M0-5V0L4 2" fill="none" stroke="#121b24" stroke-width="2"/></g>` : ''}</g>`
  })
  live.forEach(m => { if (L.pos[m.a || m.b]) b += travel(m.a ? bus(L, m.a).reverse() : bus(L, m.b), (t - m.at) / TRIP, letter(color(m))) })
  // La lavagna: un appunto scritto una volta, letto da chi inizia un compito che ne ha bisogno.
  const cards = W < 400 ? 2 : 3, cw = (W - 24 - (cards - 1) * 8) / cards, mine = plan.notes.filter(n => n[0] + TRIP <= t).slice(-cards)
  b += R(0, L.H, W, BOARD, '#7a5534') + R(5, L.H + 5, W - 10, BOARD - 10, '#1f3d36', 3) + T(13, L.H + 22, 'Lavagna', '#f4f1e4', 13, B) + (mine.length ? '' : T(13, L.H + 48, 'ancora vuota', '#a9c2b8'))
  mine.forEach((n, k) => {
    const x = 12 + k * (cw + 8), y = L.H + 30, [l1, l2] = wrap2(n[2], cw - 12), read = n[3].filter(r => t >= r[0]).map(r => who(r[1])), fresh = t - n[0] - TRIP < 1
    b += `<g class="${fresh ? 'fade' : ''}">` + R(x, y, cw, 62, '#f6efc8', 3) + T(x + 6, y + 15, esc(l1), '#23301f') + T(x + 6, y + 30, fit(l2, cw - 10), '#23301f') + badge(x + 14, y + 49, who(n[1]), '#d99a4e') + T(x + 27, y + 53, fit(read.length ? 'letto da ' + [...new Set(read)].join(', ') : 'scritto ora', cw - 30), '#4c5a45') + '</g>'
  })
  plan.notes.filter(n => t >= n[0] && t < n[0] + TRIP && L.pos[n[1]]).forEach(n => { const p = bus(L, n[1]).reverse(); b += travel([p[0], p[1], [12, p[1][1]], [12, L.H + 60], [W / 2, L.H + 60]], (t - n[0]) / TRIP, R(-9, -8, 18, 16, '#f6efc8', 2, 'stroke="#d99a4e" stroke-width="2"') + '<path d="M-5-3h10M-5 2h7" stroke="#23301f" stroke-width="1.500"/>') })
  plan.notes.forEach(n => n[3].filter(r => t >= r[0] && t < r[0] + TRIP && L.pos[r[1]]).forEach(r => { const p = bus(L, r[1]).reverse(); b += `<path d="${line([p[0], p[1], [12, p[1][1]], [12, L.H + 6]])}" fill="none" stroke="#f6efc8" stroke-width="2" stroke-dasharray="2 5" class="flow"/>` }))
  // Il registro dei messaggi.
  b += R(0, LY, W, H - LY, '#0a0e14') + T(12, LY + 20, 'Messaggi', '#fff', 12, B)
  all.filter(m => m.at <= t).slice(-LOG).reverse().forEach((m, i) => { const N = n => `<tspan fill="${n ? '#ffb08f' : DIR}" font-weight="700">${n || 'Direttore'}</tspan>`; b += `<g opacity="${1 - i * .13}"><text x="12" y="${LY + 40 + i * 19}" font-size="12">${m.a ? N(m.w) : N()}<tspan fill="#8797a8"> → </tspan>${m.a ? N() : N(m.w)}<tspan fill="#c3ccd8">  ${fit(m.x, W - 130)}</tspan></text></g>` })
  return { H, svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Circuito con un chip per compito e un granchietto per worker">${b}</svg>` }
}
