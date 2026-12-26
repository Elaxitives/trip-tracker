'use strict';
const CATS = { food: ['Food', '🍜'], activity: ['Activity', '🚶'], dayTrip: ['Day trip', '🚌'], sight: ['Sight', '🏛️'], nightlife: ['Nightlife', '🍸'], shopping: ['Shopping', '🛍️'], other: ['Other', '📍'] };
const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
// This file is public, so it names no trip: the title, dates and stops come from the places file.
const FRESH = () => ({ trip: null, dests: [], places: [], dishes: [] });
let db, S, urls = {}, filter = null, hideDone = false, reorder = false;
let compact = false; try { compact = localStorage.compact === '1'; } catch {}

// ---- storage: everything is in IndexedDB on this device
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('triptracker', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const get = (store, key) => new Promise((ok, no) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const write = fn => new Promise((ok, no) => {
  const t = db.transaction(['kv', 'photos'], 'readwrite');
  t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); fn(t.objectStore('kv'), t.objectStore('photos'));
});
async function save(photoFn) {
  try { await write((kv, ph) => { photoFn && photoFn(ph); kv.put(S, 'data'); }); return true; }
  catch (e) { console.error(e); S = await get('kv', 'data') || S; toast('That could not be saved. Your phone may be out of space.'); render(); return false; }
}
async function photoURL(id) {
  if (!id) return null;
  if (!urls[id]) { const p = await get('photos', id); if (!p) return null; urls[id] = URL.createObjectURL(new Blob([p.data], { type: p.type })); }
  return urls[id];
}
function paint(root) {
  root.querySelectorAll('[data-photo]').forEach(async el => {
    const u = await photoURL(el.dataset.photo); if (u) { el.style.backgroundImage = `url("${u}")`; el.textContent = ''; }
  });
}
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3500); }
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = u; await img.decode();
    const k = Math.min(1, 900 / img.naturalWidth), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .8)); if (!b) throw Error('no image');
    return { type: 'image/jpeg', data: await b.arrayBuffer() };
  } finally { URL.revokeObjectURL(u); }
}

// ---- helpers
const inDest = id => S.places.filter(p => p.dest === id).sort((a, b) => a.priority - b.priority);
const renumber = id => inDest(id).forEach((p, i) => p.priority = i + 1);
const ph = (id, icon) => `<div class="ph" ${id ? `data-photo="${esc(id)}"` : ''}>${icon}</div>`;
const bar = (n, t) => `<div class="bar"><i style="width:${t ? n / t * 100 : 0}%"></i></div>`;
const done = l => l.filter(x => x.done).length;
const toggle = x => { x.done = !x.done; x.doneAt = x.done ? Date.now() : null; };
const cat = p => CATS[p.cat] || CATS.other;
const web = u => /^https:\/\//i.test(u || '') ? u : null;
const mapLink = p => p.gid ? 'https://maps.google.com/?cid=' + encodeURIComponent(p.gid) : web(p.url) ||
  'https://www.google.com/maps/search/?api=1&query=' + (p.lat != null ? p.lat + ',' + p.lng : encodeURIComponent(p.name));
const dirLink = p => p.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : mapLink(p);
const back = to => `<div class="nav"><div><a class="round" style="text-decoration:none;color:inherit" href="#${to}" aria-label="Back">‹</a>`;

// ---- screens
function home() {
  const n = S.places.length, lists = S.dests.filter(d => inDest(d.id).length).length;
  return `<div class="home"><div class="top"><div>${S.dests.length ? `<div class="kick">${S.trip?.start ? esc(S.trip.start) + ' · ' : ''}${S.dests.length} STOPS</div>` : ''}<h1>${esc(S.trip?.title || 'Trip Tracker')}</h1></div>
  <button class="round" data-a="menu" aria-label="Backup and restore">⋯</button></div>
  <div class="m s">${n ? `${n} places saved across ${lists} lists` : S.dests.length ? 'No places yet' : 'Load your places file to get started'}</div>
  ${standalone ? '' : `<div class="tip"><b>Add this to your Home Screen first.</b> In Safari, tap Share, then Add to Home Screen, and open it from there. The Home Screen app keeps its own data, so load your places there and not here.</div>`}
  ${S.dests.length || !standalone ? '' : `<button class="btn" data-a="restore">Load my places file</button>`}
  ${[...S.dests].sort((a, b) => a.order - b.order).map(d => { const l = inDest(d.id); return l.length ?
    `<button class="card" data-go="d/${esc(d.id)}">${ph(d.cover, '🗺️')}<div class="in"><div><div class="m" style="font-size:12px">${d.order} · ${esc(d.country)}</div><h2>${esc(d.name)}</h2></div><div class="m s">${done(l)} of ${l.length} done${bar(done(l), l.length)}</div></div></button>` :
    `<button class="empty" data-go="d/${esc(d.id)}"><h2 style="font-size:17px">${esc(d.name)}</h2><span class="m s">${esc(d.country)} · no places yet</span></button>`; }).join('')}
  <button class="card" data-go="dishes"><div class="in"><div><h2>🍜 Dishes</h2><div class="m s">${S.dishes.length ? `${done(S.dishes)} of ${S.dishes.length} eaten` : 'Add the food you want to try'}</div></div><span class="m">›</span></div></button></div>`;
}
const tick = (x, a, word) => `<button class="tick ${x.done ? 'on' : ''}" data-a="${a}" data-id="${esc(x.id)}" aria-pressed="${!!x.done}" aria-label="${esc(x.name)}: ${word}"><i></i></button>`;
function dest(d) {
  const all = inDest(d.id), used = Object.keys(CATS).filter(c => all.some(p => p.cat === c));
  if (filter && !used.includes(filter)) filter = null;
  const l = all.filter(p => (!filter || p.cat === filter) && !(hideDone && p.done));
  return `${back('')}<button class="round" data-a="destmenu" data-id="${esc(d.id)}" aria-label="More">⋯</button></div></div>
  <div class="hero">${ph(d.cover, '🗺️')}<div class="txt"><div class="s">Stop ${d.order} · ${esc(d.country)}</div><h1>${esc(d.name)}</h1></div></div>
  ${all.length ? `<div class="pad"><div><div class="top s"><span class="m">${done(all)} of ${all.length} done</span><button class="g" style="padding:8px 0" data-a="reorder">${reorder ? 'Finish' : 'Reorder'}</button></div>${bar(done(all), all.length)}</div></div>
  <div class="chips"><button class="chip ${filter ? '' : 'on'}" data-a="filter" data-id="">All ${all.length}</button>${used.map(c => `<button class="chip ${filter === c ? 'on' : ''}" data-a="filter" data-id="${c}">${CATS[c][0]}</button>`).join('')}</div>`
    : `<div class="pad m" style="text-align:center;padding:40px 20px">No places yet. Add them one by one below.</div>`}
  <div class="rows ${compact ? 'compact' : ''}" id="rows">${l.map(p => `<div class="row ${p.done ? 'done' : ''}" data-row="${esc(p.id)}"><div class="r"><button class="open" data-go="p/${esc(p.id)}">${ph(p.photo, cat(p)[1])}<span><span class="g s">${p.priority}</span> <b>${esc(p.name)}</b><br><span class="m s">${p.must ? '<span class="star">★ Must do</span> · ' : ''}${cat(p)[0]}${p.rating ? ' · ★ ' + p.rating.toFixed(1) : ''}</span></span></button>
  ${reorder ? `<div class="grip" aria-hidden="true">≡</div>` : tick(p, 'tickp', 'done')}</div>${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}</div>`).join('')}</div>
  <div class="foot"><button class="btn" data-a="addplace" data-id="${esc(d.id)}">+ Add a place</button><button class="round" style="width:52px;height:52px" data-a="size" aria-label="${compact ? 'Show large photos' : 'Show small photos'}">${compact ? '▦' : '☰'}</button></div>`;
}
function place(p) {
  const d = S.dests.find(d => d.id === p.dest), n = inDest(p.dest).length;
  const sum = [p.type, p.rating ? `★ ${p.rating.toFixed(1)}${p.reviews ? ` (${p.reviews.toLocaleString()} reviews)` : ''}` : ''].filter(Boolean).join(' · ');
  return `${back('d/' + esc(p.dest))}<button class="round" data-a="delp" data-id="${esc(p.id)}" aria-label="Delete place">🗑</button></div></div>
  <div class="hero" style="height:calc(260px + var(--t))">${ph(p.photo, cat(p)[1])}</div><div class="pad" style="gap:18px"><div><div class="g s">#${p.priority} in ${esc(d.name)}</div><h1 style="font-size:26px">${esc(p.name)}</h1><div class="m s">${esc(sum)}</div><div class="m s">${esc(p.address)}</div></div>
  <button class="btn ${p.done ? 'l' : ''}" data-a="tickp" data-id="${esc(p.id)}">${p.done ? 'Done · tap to undo' : '✓ Mark as done'}</button>
  <div class="box"><label>Category<select data-c="cat" data-id="${esc(p.id)}">${Object.keys(CATS).map(c => `<option value="${c}" ${c === p.cat ? 'selected' : ''}>${CATS[c][0]}</option>`).join('')}</select></label><label>Must do<input type="checkbox" data-c="must" data-id="${esc(p.id)}" ${p.must ? 'checked' : ''}></label><label>Priority<span class="m">${p.priority} of ${n}</span></label></div>
  <label class="lab">Your note<textarea class="f" data-c="note" data-id="${esc(p.id)}" placeholder="Add a note, e.g. best time to go">${esc(p.note)}</textarea></label>
  <div class="two"><a class="btn o" target="_blank" rel="noopener" href="${esc(dirLink(p))}">Directions</a><a class="btn o" target="_blank" rel="noopener" href="${esc(mapLink(p))}">Open in Maps</a></div>
  ${p.doneAt ? `<div class="m s">Done on ${new Date(p.doneAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>` : ''}</div>`;
}
function dishes() {
  const l = [...S.dishes].sort((a, b) => a.added - b.added);
  return `${back('')}</div></div><div class="pad" style="padding-top:calc(66px + var(--t))"><h1 style="font-size:34px">Dishes</h1>${l.length ? `<div class="m s">${done(l)} of ${l.length} eaten${bar(done(l), l.length)}</div>` : `<div class="m">Add the food you want to try, then tick each one off once you've eaten it.</div>`}</div>
  <div class="rows">${l.map(x => `<div class="row ${x.done ? 'done' : ''}"><div class="r"><button class="open" data-a="editdish" data-id="${esc(x.id)}">${ph(x.photo, '🍜')}<span><b>${esc(x.name)}</b>${x.location ? `<br><span class="m s">📍 ${esc(x.location)}</span>` : ''}${x.note ? `<br><span class="s">${esc(x.note)}</span>` : ''}</span></button>${tick(x, 'tickd', 'eaten')}</div></div>`).join('')}</div>
  <div class="foot"><button class="btn" data-a="adddish">+ Add a dish</button></div>`;
}
let last = null;
function render() {
  const [k, id] = location.hash.slice(1).split('/'); let h;
  const d = k === 'd' && S.dests.find(x => x.id === id), p = k === 'p' && S.places.find(x => x.id === id);
  if (k !== 'd') reorder = false;
  h = d ? dest(d) : p ? place(p) : k === 'dishes' ? dishes() : home();
  app.innerHTML = h; paint(app);
  if (last !== location.hash) { scrollTo(0, pos[location.hash] || 0); last = location.hash; }
}
const pos = {}; addEventListener('scroll', () => { if (last === location.hash) pos[last] = scrollY; }, { passive: true });
addEventListener('hashchange', () => { if (!/^#[dp]\//.test(location.hash)) { filter = null; hideDone = false; } render(); });

// ---- sheets
function show(html) { sheet.innerHTML = html; paint(sheet); if (!sheet.open) sheet.showModal(); document.activeElement?.blur(); sheet.scrollTop = 0; }
const close = () => { sheet.close(); sheet.innerHTML = ''; };
const ask = (msg, yes) => new Promise(r => {
  show(`<div class="c"><h2>${esc(msg)}</h2><button class="btn d" id="y">${esc(yes)}</button><button class="btn o" id="n">Cancel</button></div>`);
  // Not the dialog's 'close' event: it fires late, so closing an earlier sheet could answer this one.
  const end = v => { sheet.oncancel = null; close(); r(v); };
  $('#y').onclick = () => end(true); $('#n').onclick = () => end(false); sheet.oncancel = e => { e.preventDefault(); end(false); };
});
function placeForm(destId) {
  show(`<form><h2>Add a place</h2><label class="lab">Name<input class="f" name="name" required autocomplete="off" autocorrect="off"></label><div class="box"><label>Category<select name="cat">${Object.keys(CATS).map(c => `<option value="${c}">${CATS[c][0]}</option>`).join('')}</select></label><label>Must do<input type="checkbox" name="must"></label></div>
  <label class="lab">Note<textarea class="f" name="note"></textarea></label><label class="lab">Google Maps link (optional)<input class="f" name="url" type="url" autocapitalize="off" autocomplete="off"></label><button class="btn">Add</button><button type="button" class="btn o" data-a="close">Cancel</button></form>`);
  sheet.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const f = e.target.elements, name = f.name.value.trim(); if (!name) return;
    S.places.push({ id: uid(), dest: destId, name, cat: f.cat.value, must: f.must.checked, note: f.note.value.trim(), url: f.url.value.trim() || null, priority: inDest(destId).length + 1, done: false, doneAt: null, photo: null });
    if (await save()) { close(); render(); toast('Added'); }
  };
}
function dishForm(x) {
  let photo = null, removed = false, busy = false;
  show(`<form><h2>${x ? 'Edit dish' : 'Add a dish'}</h2><div id="pv">${ph(x && x.photo, '🍜')}</div>
  <label class="btn l">Choose or take a photo<input type="file" accept="image/*" hidden id="file"></label><button type="button" class="btn d" id="rm" ${x && x.photo ? '' : 'hidden'}>Remove photo</button>
  <label class="lab">Name<input class="f" name="name" required autocomplete="off" autocorrect="off" value="${esc(x && x.name)}"></label><label class="lab">Location, e.g. restaurant or city<input class="f" name="loc" autocomplete="off" autocorrect="off" value="${esc(x && x.location)}"></label><label class="lab">Note<textarea class="f" name="note">${esc(x && x.note)}</textarea></label>
  <button class="btn" id="ok">${x ? 'Save' : 'Add'}</button><button type="button" class="btn o" data-a="close">Cancel</button>${x ? `<button type="button" class="btn d" data-a="deld" data-id="${esc(x.id)}">Delete dish</button>` : ''}</form>`);
  const pv = $('#pv'), rm = $('#rm'), ok = $('#ok');
  $('#file').onchange = async e => {
    const file = e.target.files[0]; if (!file) return; busy = ok.disabled = true;
    try { photo = await shrink(file); removed = false; pv.innerHTML = ph(null, ''); pv.firstChild.style.backgroundImage = `url("${URL.createObjectURL(new Blob([photo.data], { type: photo.type }))}")`; rm.hidden = false; }
    catch { toast("Couldn't load that photo"); } finally { busy = ok.disabled = false; e.target.value = ''; }
  };
  rm.onclick = () => { photo = null; removed = true; pv.innerHTML = ph(null, '🍜'); rm.hidden = true; };
  sheet.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const f = e.target.elements, name = f.name.value.trim(); if (!name || busy) return; ok.disabled = true;
    const t = x || { id: uid(), done: false, doneAt: null, added: Date.now(), photo: null }, old = t.photo;
    Object.assign(t, { name, location: f.loc.value.trim(), note: f.note.value.trim() });
    if (photo) t.photo = uid(); else if (removed) t.photo = null;
    if (!x) S.dishes.push(t);
    if (await save(s => { if (photo) s.put(photo, t.photo); if (old && old !== t.photo) s.delete(old); })) { close(); render(); }
  };
}

// ---- backup file: the same format is used to load places the first time
const b64 = buf => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(new Blob([buf])); });
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const used = d => [...new Set([...d.dests.map(x => x.cover), ...d.places.map(x => x.photo), ...d.dishes.map(x => x.photo)].filter(Boolean))];
async function backup() {
  toast('Preparing backup…'); const photos = {};
  for (const id of used(S)) { const p = await get('photos', id); if (p) photos[id] = { type: p.type, data: await b64(p.data) }; }
  const file = new File([JSON.stringify({ app: 'triptracker', version: 1, data: S, photos })], `trip-tracker-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  show(`<div class="c"><h2>Backup ready</h2><p class="m" style="margin:0">Save it to Files. It holds all your places, dishes and photos.</p><button class="btn" id="sv">Save backup</button><button class="btn o" data-a="close">Close</button></div>`);
  $('#sv').onclick = async () => {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); close(); } catch (e) { if (e.name !== 'AbortError') toast('Could not share the backup'); } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); close(); }
  };
}
async function restore(file) {
  let j, photos;
  toast('Loading…');
  try {
    j = JSON.parse(await file.text());
    if (j.app !== 'triptracker' || j.version !== 1 || !['dests', 'places', 'dishes'].every(k => Array.isArray(j.data[k]))) throw 0;
    if (!j.data.places.every(p => p.id && p.name && j.data.dests.some(d => d.id === p.dest))) throw 0;
    photos = Object.entries(j.photos).map(([id, p]) => [id, { type: p.type, data: unb64(p.data) }]);
  } catch { return toast("That isn't a Trip Tracker file. Nothing was changed."); }
  if ((S.places.length || S.dishes.length) && !await ask(`Replace everything here with the ${j.data.places.length} places and ${j.data.dishes.length} dishes in this file?`, 'Replace')) return;
  const old = S; S = j.data;
  try { await write((kv, s) => { s.clear(); for (const [id, p] of photos) s.put(p, id); kv.put(S, 'data'); }); }
  catch { S = old; return toast('That could not be saved. Nothing was changed.'); }
  Object.values(urls).forEach(URL.revokeObjectURL); urls = {}; location.hash = ''; render(); toast(`Loaded ${S.places.length} places and ${S.dishes.length} dishes`);
}
function pickRestore() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.hidden = true; document.body.append(i); i.onchange = () => { if (i.files[0]) restore(i.files[0]); i.remove(); }; i.click(); }

// ---- actions
const A = {
  close, restore() { if (sheet.open) close(); pickRestore(); }, backup,
  async menu() { const kept = await navigator.storage?.persisted?.().catch(() => false); show(`<div class="c"><h2>Backup and restore</h2><p class="m" style="margin:0">Everything is stored only on this device. Deleting the app deletes it all, so save a backup to Files now and then.</p><p class="m s" style="margin:0">${kept ? '✓ Protected from automatic clean-up' : 'Not yet protected from automatic clean-up'}</p><button class="btn" data-a="backup">Make a backup</button><button class="btn o" data-a="restore">Load a file</button><button class="btn o" data-a="close">Close</button></div>`); },
  async tickp(id) { toggle(S.places.find(p => p.id === id)); render(); await save(); },
  async tickd(id) { toggle(S.dishes.find(p => p.id === id)); render(); await save(); },
  filter(id) { filter = id || null; render(); }, reorder() { reorder = !reorder; render(); },
  size() { compact = !compact; try { localStorage.compact = compact ? '1' : '0'; } catch {} render(); },
  addplace: placeForm, adddish() { dishForm(null); }, editdish(id) { dishForm(S.dishes.find(x => x.id === id)); },
  destmenu(id) { const l = inDest(id).filter(p => p.photo); show(`<div class="c"><h2>Options</h2><button class="btn o" data-a="hide">${hideDone ? 'Show done places' : 'Hide done places'}</button>${l.length ? `<div class="m s">Tap a photo to use it as the cover</div><div class="covers">${l.map(p => `<button data-a="cover" data-id="${esc(p.id)}" aria-label="Use photo of ${esc(p.name)}">${ph(p.photo, '')}</button>`).join('')}</div>` : ''}<button class="btn o" data-a="close">Close</button></div>`); },
  hide() { hideDone = !hideDone; close(); render(); },
  async cover(id) {
    const p = S.places.find(x => x.id === id), d = S.dests.find(x => x.id === p.dest), old = d.cover, copy = await get('photos', p.photo), nid = uid();
    d.cover = nid; if (await save(s => { s.put(copy, nid); if (old) s.delete(old); })) { close(); render(); }
  },
  async delp(id) {
    const p = S.places.find(x => x.id === id); if (!await ask(`Delete ${p.name}?`, 'Delete')) return;
    S.places = S.places.filter(x => x !== p); renumber(p.dest); await save(s => { if (p.photo) s.delete(p.photo); }); location.hash = 'd/' + p.dest;
  },
  async deld(id) {
    const x = S.dishes.find(x => x.id === id); close(); if (!await ask(`Delete ${x.name}?`, 'Delete')) return;
    S.dishes = S.dishes.filter(y => y !== x); await save(s => { if (x.photo) s.delete(x.photo); }); render();
  }
};
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'), a = e.target.closest('[data-a]');
  if (a) A[a.dataset.a](a.dataset.id); else if (g && !reorder) location.hash = g.dataset.go;
});
app.addEventListener('change', async e => { const c = e.target.dataset.c; if (c !== 'cat' && c !== 'must') return; const p = S.places.find(x => x.id === e.target.dataset.id); p[c] = c === 'must' ? e.target.checked : e.target.value; await save(); });
// Saved on every keystroke, so closing the app mid-note loses nothing.
app.addEventListener('input', e => { if (e.target.dataset.c === 'note') { S.places.find(x => x.id === e.target.dataset.id).note = e.target.value; save(); } });
app.addEventListener('pointerdown', e => {
  const grip = e.target.closest('.grip'); if (!grip) return; e.preventDefault();
  const row = grip.closest('.row'), rows = $('#rows'), id = e.pointerId; row.classList.add('drag'); let y = e.clientY, raf;
  const place = () => { for (const o of rows.children) { if (o === row) continue; const r = o.getBoundingClientRect(), m = r.top + r.height / 2; const before = row.compareDocumentPosition(o) & 2; if (before && y < m) { rows.insertBefore(row, o); break; } if (!before && y > m) { rows.insertBefore(row, o.nextSibling); } } };
  const loop = () => { if (y < 120) scrollBy(0, -10); else if (y > innerHeight - 140) scrollBy(0, 10); place(); raf = requestAnimationFrame(loop); }; loop();
  const mv = ev => { if (ev.pointerId === id) y = ev.clientY; };
  const end = async ev => {
    if (ev.pointerId !== id) return; cancelAnimationFrame(raf); removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    const list = [...rows.children].map(r => S.places.find(p => p.id === r.dataset.row)), slots = list.map(p => p.priority).sort((a, b) => a - b);
    list.forEach((p, i) => p.priority = slots[i]); renumber(list[0].dest); render(); await save();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  try {
    db = await openDB(); S = await get('kv', 'data') || FRESH(); render();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) { console.error(e); app.innerHTML = '<div class="home"><h1>Trip Tracker</h1><p>Storage on this device could not be opened. Close the app and open it again.</p></div>'; }
})();
