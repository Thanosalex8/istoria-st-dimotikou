(() => {
'use strict';

const app = document.getElementById('app');
const pop = document.getElementById('pop');
const KEY = 'istoria6';
let BOOK = null;
const CH = new Map(); // αριθμός -> κεφάλαιο

/* ---------- βοηθητικά ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich = s => esc(s)
  .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '<button type="button" class="term" data-def="$2" aria-expanded="false">$1</button>')
  .replace(/==([^=]+)==/g, '<mark>$1</mark>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
const plain = s => s.replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1').replace(/==|\*\*/g, '');
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ');
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const yearOf = s => { const m = String(s).match(/\d{3,4}/); return m ? +m[0] : 0; };
const unitOf = n => BOOK.units.find(u => u.chapters.some(c => c.n === n));
const metaOf = n => unitOf(n)?.chapters.find(c => c.n === n);
const lab = n => metaOf(n)?.label || n;
const isGreen = n => !!unitOf(n)?.green;

/* ---------- πρόοδος ---------- */
function load() {
  try { const p = JSON.parse(localStorage.getItem(KEY)) || {}; return { read: p.read || {}, quiz: p.quiz || {}, picks: p.greenPicks || null }; }
  catch { return { read: {}, quiz: {}, picks: null }; }
}
const store = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify({ read: store.read, quiz: store.quiz, greenPicks: store.picks })); } catch { /* ιδιωτική περιήγηση */ } }
const passMark = total => Math.ceil(total * 0.7);

/* ---------- ανάγνωση αρχείων κεφαλαίων ---------- */
function parseChapter(text) {
  const c = { story: [], glance: [], points: [], keywords: [], dates: [], test: [], quiz: [], map: null };
  let sec = '', cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('@')) {
      const [tag, ...rest] = line.slice(1).split(' ');
      const arg = rest.join(' ');
      sec = tag; cur = null;
      if (tag === 'point') { const [icon, ...t] = rest; cur = { icon, title: t.join(' '), text: [], example: [] }; c.points.push(cur); }
      if (tag === 'map') c.map = { title: arg, places: [] };
      continue;
    }
    if (!line) continue;
    if (sec === 'meta') { const i = line.indexOf(':'); c[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
    else if (sec === 'story' || sec === 'glance' || sec === 'test') c[sec].push(line);
    else if (sec === 'point') (line.startsWith('>') ? cur.example : cur.text).push(line.replace(/^>\s*/, ''));
    else if (sec === 'keywords' || sec === 'dates') {
      const test = line.startsWith('!');
      const [a, ...b] = line.replace(/^!\s*/, '').split('::');
      c[sec].push({ a: a.trim(), b: b.join('::').trim(), test });
    } else if (sec === 'map') {
      const [name, lat, lon] = line.split('|').map(s => s.trim());
      c.map.places.push({ name, lat: +lat, lon: +lon });
    } else if (sec === 'quiz') {
      const body = line.slice(1).trim();
      if (line[0] === '?') { cur = { q: body, options: [], why: '' }; c.quiz.push(cur); }
      else if (line[0] === '*') cur.options.push({ text: body, ok: true });
      else if (line[0] === '-') cur.options.push({ text: body, ok: false });
      else if (line[0] === '!') cur.why = body;
    }
  }
  return c;
}

async function boot() {
  const get = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r; };
  BOOK = await (await get('content/book.json')).json();
  await Promise.all(BOOK.ready.map(async n => {
    const c = parseChapter(await (await get(`content/${String(n).padStart(2, '0')}.txt`)).text());
    c.n = n; Object.assign(c, { title: metaOf(n).title, unit: unitOf(n).id });
    CH.set(n, c);
  }));
}

/* ---------- κομμάτια σελίδας ---------- */
// πρώτα τα κεφάλαια του πράσινου βιβλίου
const readyList = () => [...CH.keys()].sort((a, b) => isGreen(b) - isGreen(a) || a - b);
const keywordsHtml = ks => `<dl class="words">${ks.map(k => `<div class="${k.test ? 't' : ''}"><dt>${k.test ? '⭐ ' : ''}${esc(k.a)}</dt><dd data-say>${rich(k.b)}</dd></div>`).join('')}</dl>`;
const datesHtml = ds => `<ul class="dates">${ds.map(d => `<li class="${d.test ? 't' : ''}" data-say><span class="y">${d.test ? '⭐ ' : ''}${esc(d.a)}</span><span>${rich(d.b)}</span></li>`).join('')}</ul>`;
const lineHtml = (ds, link) => `<ol class="line">${ds.map(d => `<li class="${d.test ? 't' : ''}${d.u ? ' u' + d.u : ''}"><span class="y">${d.test ? '⭐ ' : ''}${esc(d.a)}</span><br>${rich(d.b)}${link ? ` <a href="#/c/${d.n}">Κεφ. ${lab(d.n)} →</a>` : ''}</li>`).join('')}</ol>`;
const sortDates = ds => ds.slice().sort((x, y) => yearOf(x.a) - yearOf(y.a));

function testBox() {
  const t = BOOK.test;
  const li = it => `<li>⭐ <a href="#/c/${it.ch}"><mark>${esc(it.label)}</mark></a> – ${esc(it.text)}</li>`;
  return `<section class="box star" aria-labelledby="th"><h2 id="th">⭐ Για το τεστ</h2>
    <h3>Λέξεις που πρέπει να ξέρω</h3><ul>${t.terms.map(li).join('')}</ul>
    <h3>Χρονολογίες που πρέπει να ξέρω</h3><ul>${t.dates.map(li).join('')}</ul></section>`;
}

/* ---------- κουίζ ---------- */
function mountQuiz(host, questions, onDone) {
  let answered = 0, right = 0;
  const qs = questions.map(q => ({ ...q, options: shuffle(q.options) }));
  host.innerHTML = qs.map((q, i) => `<div class="q" data-i="${i}"><fieldset><legend>${i + 1}. ${rich(q.q)}</legend>
    ${q.options.map((o, j) => `<button type="button" class="opt" data-j="${j}">${esc(o.text)}</button>`).join('')}</fieldset><div aria-live="polite"></div></div>`).join('')
    + '<div class="result-area" aria-live="polite"></div>';
  host.onclick = e => {
    if (e.target.closest('.again')) { mountQuiz(host, questions, onDone); host.scrollIntoView(); return; }
    const b = e.target.closest('.opt'); if (!b || b.disabled) return;
    const box = b.closest('.q'), q = qs[+box.dataset.i], pick = q.options[+b.dataset.j];
    box.querySelectorAll('.opt').forEach((x, j) => {
      x.disabled = true;
      if (q.options[j].ok) { x.classList.add('ok'); x.textContent = '✅ ' + q.options[j].text; }
    });
    if (!pick.ok) { b.classList.add('no'); b.textContent = '❌ ' + pick.text; } else right++;
    box.lastElementChild.innerHTML = `<p class="fb ${pick.ok ? 'ok' : 'no'}"><strong>${pick.ok ? 'Μπράβο!' : 'Όχι ακριβώς.'}</strong> ${rich(q.why)}</p>`;
    if (++answered === qs.length) {
      const passed = right >= passMark(qs.length);
      host.querySelector('.result-area').innerHTML = `<p class="score">${passed ? '🏆' : '💪'} Βρήκες ${right} από ${qs.length}. ${passed ? 'Το πέρασες!' : `Θέλεις ${passMark(qs.length)} για να το περάσεις. Δοκίμασε ξανά!`}</p><div class="row center"><button type="button" class="btn alt again">🔁 Ξανά από την αρχή</button></div>`;
      onDone && onDone(right, qs.length, passed);
    }
  };
}

/* ---------- «Διάβασέ μου» ---------- */
const synth = window.speechSynthesis;
let speech = null;
const greekVoice = () => synth?.getVoices().find(v => /^el/i.test(v.lang));
if (synth) { synth.getVoices(); synth.addEventListener?.('voiceschanged', () => synth.getVoices()); }
function stopSpeech() {
  if (!synth) return;
  if (speech) { speech.stopped = true; speech.el?.classList.remove('speaking'); speech.done(); speech = null; }
  synth.cancel();
}
function sayText(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll('.y').forEach(y => y.append('. '));
  return clone.textContent.replace(/[\p{Extended_Pictographic}️→]/gu, '').replace(/\s+/g, ' ').trim();
}
function startSpeech(btn, note) {
  if (!synth) { note.textContent = 'Αυτή η συσκευή δεν μπορεί να διαβάσει φωναχτά.'; return; }
  const items = [];
  app.querySelectorAll('[data-say]').forEach(el => {
    // μικρές φράσεις: αλλιώς μερικοί browsers σταματούν στη μέση
    (sayText(el).match(/[^.;!·]+[.;!·»]*\s*/g) || []).forEach(s => s.trim() && items.push({ el, s: s.trim() }));
  });
  if (synth.getVoices().length && !greekVoice()) note.textContent = 'Δεν βρήκα ελληνική φωνή στη συσκευή. Ζήτησε από έναν μεγάλο να προσθέσει ελληνική φωνή στις ρυθμίσεις.';
  stopSpeech();
  const run = speech = { stopped: false, el: null, done: () => { btn.textContent = '🔊 Διάβασέ μου'; } };
  btn.textContent = '⏹️ Σταμάτα';
  let i = 0;
  const next = () => {
    if (run.stopped) return;
    run.el?.classList.remove('speaking');
    if (i >= items.length) { run.done(); speech = null; return; }
    const { el, s } = items[i++];
    if (run.el !== el) el.scrollIntoView({ block: 'center' });
    run.el = el; el.classList.add('speaking');
    const u = new SpeechSynthesisUtterance(s);
    u.lang = 'el-GR'; u.rate = 0.92;
    const v = greekVoice(); if (v) u.voice = v;
    u.onend = next;
    u.onerror = ev => { if (!run.stopped && ev.error !== 'interrupted') { note.textContent = 'Η ανάγνωση σταμάτησε. Πάτα ξανά το κουμπί.'; stopSpeech(); } };
    run.u = u; // κρατάμε αναφορά για να μη χαθεί το onend
    synth.speak(u);
  };
  next();
}
window.addEventListener('pagehide', stopSpeech);

/* ---------- σελίδες ---------- */
function home() {
  const mine = readyList().filter(isGreen), total = mine.length;
  const read = mine.filter(n => store.read[n]).length;
  const passed = mine.filter(n => store.quiz[n]?.passed).length;
  const pct = x => Math.round(100 * x / total);
  app.innerHTML = `<div class="hero u1"><div class="big">🧭📜⚓</div><h1>Η Ιστορία σαν παραμύθι (αλλά αληθινό!)</h1><p>Διάλεξε μια ενότητα και ξεκίνα το ταξίδι.</p></div>
  ${testBox()}
  <div class="row center"><a class="btn" href="#/review">📝 Επανάληψη για το τεστ</a></div>
  <section class="box progress" aria-labelledby="ph"><h2 id="ph">🌟 Η πρόοδός μου</h2>
    <div>📖 Διάβασα <strong>${read}</strong> από ${total} κεφάλαια του τεστ<div class="bar"><i style="width:${pct(read)}%"></i></div></div>
    <div>🏆 Πέρασα <strong>${passed}</strong> από ${total} κουίζ<div class="bar q2"><i style="width:${pct(passed)}%"></i></div></div></section>
  <div class="units">${BOOK.units.map((u, k) => `${k === 1 ? '<h2>📘 Το άλλο βιβλίο (εκδ. Πεδίο)</h2>' : ''}<details class="unit u${u.id}" ${u.green ? 'open' : ''}>
    <summary><span class="big">${u.emoji}</span><div><h2>${esc(u.title)}</h2><span class="sub">${u.green ? '' : `Ενότητα ${u.id} · `}${u.chapters.filter(c => store.read[c.n]).length}/${u.chapters.length} διαβασμένα</span></div></summary>
    <ul class="chap">${u.chapters.map(c => CH.has(c.n)
      ? `<li><a href="#/c/${c.n}"><span class="n">${lab(c.n)}</span><span>${esc(c.title)}</span><span class="st">${store.read[c.n] ? '<span title="Το διάβασα">📖</span>' : ''}${store.quiz[c.n]?.passed ? '<span title="Πέρασα το κουίζ">🏆</span>' : ''}</span></a></li>`
      : `<li><span class="soon"><span class="n">${lab(c.n)}</span><span>${esc(c.title)}</span><span class="st">⏳ σύντομα</span></span></li>`).join('')}</ul></details>`).join('')}</div>`;
}

function chapter(n) {
  const c = CH.get(n);
  if (!c) return notFound();
  const list = readyList().filter(m => isGreen(m) === isGreen(n)), i = list.indexOf(n), prev = list[i - 1], next = list[i + 1];
  const nav = (m, cls, label) => m ? `<a class="${cls}" href="#/c/${m}"><small>${label}</small>${lab(m)}. ${esc(metaOf(m).title)}</a>` : '';
  app.innerHTML = `<article class="u${c.unit}">
    <div class="hero"><div class="big" aria-hidden="true">${c.emoji}</div><a class="tag" href="#/">${isGreen(n) ? '📗 Ενότητα Β' : `Ενότητα ${c.unit}`} · Κεφάλαιο ${lab(n)}</a>
      <h1 data-say>${esc(c.title)}</h1><p class="note">⏱️ 5 λεπτά διάβασμα · ${isGreen(n) ? 'πράσινο βιβλίο' : `βιβλίο Πεδίου σελ. ${esc(c.pages)}`}</p></div>
    <p class="row center" style="margin-top:18px"><button type="button" class="btn" id="read-me">🔊 Διάβασέ μου</button></p>
    <p class="note" id="say-note" role="status" style="text-align:center">Πάτα τις λέξεις με τις τελίτσες για να δεις τι σημαίνουν.</p>
    <section class="box story">${c.story.map(p => `<p data-say>${rich(p)}</p>`).join('')}</section>
    <section class="box glance"><h2>👀 Με μια ματιά</h2>${c.glance.map(p => `<p data-say>${rich(p)}</p>`).join('')}</section>
    ${c.test.length ? `<section class="box star"><h2>⭐ Για το τεστ</h2><ul>${c.test.map(t => `<li data-say>${rich(t)}</li>`).join('')}</ul></section>` : ''}
    <h2>🗺️ Τα κύρια σημεία</h2>
    ${c.points.map(p => `<section class="point"><h3 data-say><span class="ico" aria-hidden="true">${p.icon}</span>${esc(p.title)}</h3>${p.text.map(t => `<p data-say>${rich(t)}</p>`).join('')}${p.example.length ? `<p class="example" data-say>${rich(p.example.join(' '))}</p>` : ''}</section>`).join('')}
    ${c.map ? window.drawMap(c.map, esc) : ''}
    <section class="box"><h2>🕰️ Χρονογραμμή</h2>${lineHtml(c.dates)}</section>
    <section class="box"><h2>🔑 Λέξεις-κλειδιά</h2>${keywordsHtml(c.keywords)}</section>
    <section class="box"><h2>📅 Χρονολογίες να θυμάμαι</h2>${datesHtml(c.dates)}</section>
    <p class="row center"><button type="button" class="btn alt" id="mark"></button></p>
    <section class="box"><h2>🎯 Κουίζ</h2><div id="quiz"></div></section>
    <nav class="pager" aria-label="Άλλα κεφάλαια">${nav(prev, 'prev', '← Προηγούμενο κεφάλαιο')}${nav(next, 'next', 'Επόμενο κεφάλαιο →')}</nav>
  </article>`;
  const mark = document.getElementById('mark');
  const paint = () => { mark.textContent = store.read[n] ? '✅ Το διάβασα! (πάτα για αναίρεση)' : '📖 Το διάβασα!'; };
  mark.onclick = () => { if (store.read[n]) delete store.read[n]; else store.read[n] = true; save(); paint(); };
  paint();
  const btn = document.getElementById('read-me');
  btn.onclick = () => speech ? stopSpeech() : startSpeech(btn, document.getElementById('say-note'));
  mountQuiz(document.getElementById('quiz'), c.quiz, (right, total, passed) => {
    const old = store.quiz[n] || { best: 0, passed: false };
    store.quiz[n] = { best: Math.max(old.best, right), total, passed: old.passed || passed };
    store.read[n] = true; save(); paint();
  });
}

function review() {
  const list = readyList();
  let picks = (store.picks || BOOK.test.chapters).filter(n => CH.has(n));
  app.innerHTML = `<div class="hero u3"><div class="big">📝</div><h1>Επανάληψη για το τεστ</h1><p>Διάλεξε κεφάλαια. Θα βγουν όλα μαζί, και στο τέλος έχει κουίζ.</p></div>
    <section class="box u3"><div class="row"><button type="button" class="btn alt" data-set="test">⭐ Τα κεφάλαια του τεστ</button><button type="button" class="btn alt" data-set="none">Κανένα</button></div>
    <div class="picks">${list.map(n => `<label><input type="checkbox" value="${n}" ${picks.includes(n) ? 'checked' : ''}> <span>${isGreen(n) ? '📗' : '📘'} <strong>${lab(n)}.</strong> ${esc(CH.get(n).title)}</span></label>`).join('')}</div></section>
    <div id="out"></div>`;
  const boxes = [...app.querySelectorAll('.picks input')];
  const render = () => {
    picks = boxes.filter(b => b.checked).map(b => +b.value);
    store.picks = picks; save();
    const out = document.getElementById('out');
    if (!picks.length) { out.innerHTML = '<p class="box">Διάλεξε τουλάχιστον ένα κεφάλαιο. 🙂</p>'; return; }
    const cs = picks.map(n => CH.get(n));
    const hasTest = picks.some(n => BOOK.test.chapters.includes(n));
    out.innerHTML = `${hasTest ? testBox() : ''}
      <h2>👀 Η σύνοψη</h2>${cs.map(c => `<section class="box u${c.unit}"><h3><a href="#/c/${c.n}">${c.emoji} ${lab(c.n)}. ${esc(c.title)}</a></h3>${c.glance.map(p => `<p>${rich(p)}</p>`).join('')}<ul>${c.points.map(p => `<li>${p.icon} ${esc(p.title)}</li>`).join('')}</ul></section>`).join('')}
      <h2>🔑 Λέξεις-κλειδιά</h2>${cs.map(c => `<section class="box u${c.unit}"><h3>Κεφάλαιο ${lab(c.n)}</h3>${keywordsHtml(c.keywords)}</section>`).join('')}
      <h2>📅 Χρονολογίες με τη σειρά</h2><section class="box u3">${lineHtml(sortDates(cs.flatMap(c => c.dates.map(d => ({ ...d, n: c.n, u: c.unit })))), true)}</section>
      <h2>🎯 Κουίζ επανάληψης</h2><section class="box u3"><div id="rquiz"></div></section>
      <p class="row center"><button type="button" class="btn" id="newq">🎲 Νέες ερωτήσεις</button><button type="button" class="btn alt" id="print">🖨️ Εκτύπωση</button></p>`;
    const makeQuiz = () => {
      const per = Math.max(1, Math.min(3, Math.floor(18 / cs.length)));
      mountQuiz(document.getElementById('rquiz'), shuffle(cs.flatMap(c => shuffle(c.quiz).slice(0, per))));
    };
    makeQuiz();
    document.getElementById('newq').onclick = () => { makeQuiz(); document.getElementById('rquiz').scrollIntoView(); };
    document.getElementById('print').onclick = () => window.print();
  };
  boxes.forEach(b => b.onchange = render);
  app.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
    boxes.forEach(x => { x.checked = b.dataset.set === 'test' && BOOK.test.chapters.includes(+x.value); });
    render();
  });
  render();
}

function glossary() {
  const map = new Map();
  readyList().forEach(n => CH.get(n).keywords.forEach(k => {
    const key = norm(k.a);
    if (!map.has(key)) map.set(key, { ...k, chs: [] });
    const e = map.get(key); e.chs.push(n); e.test = e.test || k.test;
  }));
  const items = [...map.values()].sort((a, b) => a.a.localeCompare(b.a, 'el'));
  const letter = w => norm(w).replace(/[^\p{L}\p{N}]/gu, '')[0].toUpperCase();
  const groups = {};
  items.forEach(i => (groups[letter(i.a)] ||= []).push(i));
  const keys = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'el'));
  app.innerHTML = `<div class="hero u4"><div class="big">🔤</div><h1>Λεξικό από το Α ως το Ω</h1><p>${items.length} λέξεις. Με ⭐ είναι οι λέξεις του τεστ.</p></div>
    <div class="letters u4">${keys.map(k => `<button type="button" data-l="${k}">${k}</button>`).join('')}</div>
    ${keys.map(k => `<section class="box u4" id="l-${k}"><h2>${k}</h2><dl class="words">${groups[k].map(e => `<div class="${e.test ? 't' : ''}"><dt>${e.test ? '⭐ ' : ''}${esc(e.a)}</dt><dd>${rich(e.b)}<br>${e.chs.map(n => `<a href="#/c/${n}">Κεφάλαιο ${lab(n)} →</a>`).join(' ')}</dd></div>`).join('')}</dl></section>`).join('')}`;
  app.querySelector('.letters').onclick = e => { const l = e.target.dataset.l; if (l) { const t = document.getElementById('l-' + l); window.scrollTo(0, t.getBoundingClientRect().top + scrollY - 90); } };
}

function timeline() {
  const seen = new Set();
  const all = sortDates(readyList().flatMap(n => CH.get(n).dates.map(d => ({ ...d, n, u: CH.get(n).unit }))))
    .filter(d => { const k = norm(d.a + d.b); if (seen.has(k)) return false; seen.add(k); return true; });
  const centuries = new Map();
  all.forEach(d => { const c = Math.floor((yearOf(d.a) - 1) / 100) + 1; if (!centuries.has(c)) centuries.set(c, []); centuries.get(c).push(d); });
  app.innerHTML = `<div class="hero u2"><div class="big">🕰️</div><h1>Το μεγάλο χρονολόγιο</h1><p>Από το παλιότερο στο πιο καινούργιο. Με ⭐ είναι οι χρονολογίες του τεστ.</p></div>
    ${[...centuries].map(([c, ds]) => `<section class="box u2"><h2>${c}ος αιώνας</h2>${lineHtml(ds, true)}</section>`).join('')}`;
}

function search(q = '') {
  app.innerHTML = `<div class="hero u5"><div class="big">🔎</div><h1>Ψάξε στο βιβλίο</h1></div>
    <p class="u5" style="margin-top:20px"><input class="search" type="search" aria-label="Αναζήτηση" placeholder="π.χ. Ρήγας, 1770, κλέφτες" value="${esc(q)}"></p><div id="res" aria-live="polite"></div>`;
  const docs = readyList().flatMap(n => {
    const c = CH.get(n);
    return [
      ['Η ιστορία', c.story.join(' ')], ['Με μια ματιά', c.glance.join(' ')], ['Για το τεστ', c.test.join(' ')],
      ...c.points.map(p => [p.title, [p.title, ...p.text, ...p.example].join(' ')]),
      ...c.keywords.map(k => ['Λέξη: ' + k.a, `${k.a}: ${k.b}`]),
      ...c.dates.map(d => ['Χρονολογία ' + d.a, `${d.a}: ${d.b}`])
    ].map(([where, text]) => ({ c, where, text: plain(text) })).concat([{ c, where: 'Τίτλος', text: c.title }]);
  });
  const input = app.querySelector('input'), res = document.getElementById('res');
  const run = () => {
    const words = norm(input.value).split(/\s+/).filter(Boolean);
    history.replaceState(null, '', '#/search/' + encodeURIComponent(input.value));
    if (!words.length || words.join('').length < 2) { res.innerHTML = '<p class="note">Γράψε τουλάχιστον 2 γράμματα.</p>'; return; }
    const hits = docs.filter(d => { const t = norm(d.text); return words.every(w => t.includes(w)); });
    res.innerHTML = `<p class="note">${hits.length ? `Βρήκα ${hits.length} αποτελέσματα.` : 'Δεν βρήκα κάτι. Δοκίμασε άλλη λέξη.'}</p>` + hits.slice(0, 60).map(d => {
      // το norm κρατά το ίδιο μήκος για τα ελληνικά, άρα η θέση ταιριάζει
      const at = Math.max(0, norm(d.text.normalize('NFC')).indexOf(words[0]) - 60);
      const snip = (at ? '…' : '') + d.text.slice(at, at + 170) + (at + 170 < d.text.length ? '…' : '');
      return `<a class="result u${d.c.unit}" href="#/c/${d.c.n}"><b>${d.c.emoji} Κεφάλαιο ${lab(d.c.n)} · ${esc(d.where)}</b><br>${esc(snip)}</a>`;
    }).join('');
  };
  input.oninput = run; run();
  if (!q) input.focus();
}

function bookPage() {
  app.innerHTML = `<div class="hero u1"><div class="big">📖</div><h1>Τα σχολικά βιβλία</h1><p>Ιστορία ΣΤ΄ Δημοτικού</p></div>
    <section class="box u6"><h2>📗 Το πράσινο βιβλίο</h2><p><em>«Ιστορία του νεότερου και σύγχρονου κόσμου»</em> των Ι. Κολιόπουλου, Ι. Μιχαηλίδη, Α. Καλλιανιώτη, Χ. Μηνάογλου. Σε αυτό βασίζονται τα κεφάλαια Β1, Β3, Β5, Β6, Β8, Β9.</p>
    <p class="row center"><a class="btn" href="http://ebooks.edu.gr/ebooks/v/html/8547/2188/Istoria_ST-Dimotikou_html-empl/index.html" target="_blank" rel="noopener">📗 Άνοιξέ το στο ebooks.edu.gr</a></p></section>
    <h2>📘 Το άλλο βιβλίο</h2>
    <section class="box u1"><p class="row center"><a class="btn" href="book/istoria-st-dimotikou.pdf" target="_blank" rel="noopener">📄 Άνοιξε το βιβλίο (PDF, 14 MB)</a></p>
    <p><strong>Συγγραφική ομάδα:</strong> Νικόλαος Αναστασόπουλος, Δημήτριος Παπασταματίου, Μαρία Ευάγ. Γιαννακού, Ελένη Καραγιάννη, Μαρία Μπίμπα.</p>
    <p><strong>Εκδότης:</strong> Εκδόσεις Πεδίο. Υπουργείο Παιδείας, Θρησκευμάτων και Αθλητισμού – Ινστιτούτο Εκπαιδευτικής Πολιτικής.</p>
    <p><strong>Πηγή:</strong> <a href="https://ebooksdl.cti.gr/handle/20.500.14040/37954" target="_blank" rel="noopener">Ψηφιακή Βιβλιοθήκη Διδακτικών Βιβλίων «Μελίσπη»</a>. Το αρχείο δεν έχει αλλαχθεί.</p>
    <p><strong>Άδεια:</strong> <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.el" target="_blank" rel="noopener">Creative Commons Αναφορά Δημιουργού – Μη Εμπορική Χρήση – Παρόμοια Διανομή 4.0</a>.</p></section>
    <section class="box u1"><h2>Για αυτή τη σελίδα</h2><p>Τα κείμενα εδώ είναι διασκευή του βιβλίου με πιο απλά λόγια, για να διαβάζονται εύκολα. Προστέθηκαν ιστορίες, παραδείγματα, κουίζ, απλοί χάρτες και λίγες επιπλέον πληροφορίες. Διατίθενται με την ίδια άδεια (CC BY-NC-SA 4.0).</p><p>Οι ιστορίες που ξεκινούν με «Φαντάσου…» είναι φανταστικές. Μας βοηθούν να μπούμε στην εποχή.</p><p>Η πρόοδός σου αποθηκεύεται μόνο σε αυτή τη συσκευή.</p></section>`;
}

function notFound() {
  app.innerHTML = '<div class="hero"><div class="big">🧭</div><h1>Χαθήκαμε!</h1><p><a href="#/">Γύρνα στην αρχική σελίδα</a></p></div>';
}

/* ---------- μικρό πλαίσιο για δύσκολες λέξεις ---------- */
let openTerm = null;
function closePop() { pop.hidden = true; openTerm?.setAttribute('aria-expanded', 'false'); openTerm = null; }
document.addEventListener('click', e => {
  const t = e.target.closest('.term');
  if (!t) { if (!e.target.closest('#pop')) closePop(); return; }
  if (t === openTerm) return closePop();
  closePop(); openTerm = t; t.setAttribute('aria-expanded', 'true');
  pop.textContent = t.dataset.def; pop.hidden = false;
  pop.style.left = '0px';
  const r = t.getBoundingClientRect();
  const w = pop.offsetWidth, vw = document.documentElement.clientWidth;
  pop.style.left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), vw - w - 12) + 'px';
  pop.style.top = (r.bottom + scrollY + 8) + 'px';
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
window.addEventListener('resize', closePop);

/* ---------- πλοήγηση ---------- */
function route() {
  stopSpeech(); closePop();
  const [, page = '', arg = ''] = location.hash.split('/');
  const pages = { '': home, c: () => chapter(+arg), review, glossary, timeline, search: () => search(decodeURIComponent(arg)), book: bookPage };
  document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === page));
  (pages[page] || notFound)();
  window.scrollTo({ top: 0, behavior: 'instant' });
  const h = app.querySelector('h1');
  document.title = (page && h ? h.textContent + ' · ' : '') + 'Ιστορία ΣΤ΄';
}

boot().then(() => { window.addEventListener('hashchange', route); route(); })
  .catch(err => { console.error(err); app.innerHTML = '<p class="box">Κάτι πήγε στραβά και το βιβλίο δεν άνοιξε. Δοκίμασε να ανανεώσεις τη σελίδα.</p>'; });
})();
