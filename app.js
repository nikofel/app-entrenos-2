// App de entrenos · prealpha 0.3 · acceso, biblioteca y planes del entrenador

const SUPABASE_URL = 'https://mxzldwqtorpnwhokkurw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_su7cRiw62-gmGp-bNhYuHA_xyo8iSKJ'; // clave pública, pensada para ir en la app

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const root = document.getElementById('root');

let me = null;       // perfil de la persona con sesión
let draft = null;    // plan que el entrenador está montando

// ---------- utilidades ----------

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] || '').join('').toUpperCase() || '?';
}

function friendlyError(error) {
  const text = (error && error.message) || String(error || '');
  if (/Invalid login credentials/i.test(text)) return 'Correo o contraseña incorrectos.';
  if (/already registered|already been registered/i.test(text)) return 'Ya existe una cuenta con ese correo. Prueba a iniciar sesión.';
  if (/Password should be at least/i.test(text)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/Unable to validate email|invalid format|invalid email/i.test(text)) return 'El correo no parece válido.';
  if (/rate limit/i.test(text)) return 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.';
  if (/violates foreign key/i.test(text)) return 'Ese código de entrenador no existe. Revísalo con tu entrenador.';
  if (/invalid input syntax for type uuid/i.test(text)) return 'El código de entrenador no tiene el formato correcto.';
  if (/row-level security|permission denied/i.test(text)) return 'No tienes permiso para hacer eso. (' + text + ')';
  return 'Ha ocurrido un error: ' + text;
}

function showMessage(id, text, kind) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = text;
  box.className = 'msg ' + (kind || 'error');
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  if (label) button.textContent = label;
}

function toInt(value, fallback) {
  const n = parseInt(String(value).replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

// ---------- navegación inferior ----------

const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>',
  dumbbell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  plans: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5M9 8h6"/></svg>',
  rank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><path d="M8 10h8l-1.5 5h-5zM9.5 15l-1 6M14.5 15l1 6"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

function hideNav() {
  closeSheet();
  document.body.classList.remove('has-bar');
  const nav = document.getElementById('nav');
  nav.classList.add('hidden');
  document.body.classList.remove('has-nav');
}

function showNav(active) {
  closeSheet();
  document.body.classList.remove('has-bar');
  const nav = document.getElementById('nav');
  const isCoach = me && me.role === 'coach';
  const items = isCoach
    ? [['home', 'Inicio', 'home'], ['plans', 'Planes', 'plans'], ['library', 'Biblioteca', 'book']]
    : [['home', 'Entreno', 'dumbbell'], ['ranks', 'Rangos', 'rank'], ['library', 'Biblioteca', 'book'], ['profile', 'Perfil', 'user']];
  nav.innerHTML = '<div class="nav-in">' + items.map(([id, label, icon]) =>
    `<button type="button" data-nav="${id}" class="${id === active ? 'on' : ''}" ${id === active ? 'aria-current="page"' : ''}>${ICONS[icon]}<span>${label}</span></button>`
  ).join('') + '</div>';
  nav.classList.remove('hidden');
  document.body.classList.add('has-nav');
  nav.onclick = (event) => {
    const b = event.target.closest('[data-nav]');
    if (!b || b.dataset.nav === active) return;
    if (b.dataset.nav === 'home') start();
    if (b.dataset.nav === 'plans') renderPlans();
    if (b.dataset.nav === 'library') renderLibrary();
    if (b.dataset.nav === 'ranks') renderRanks();
    if (b.dataset.nav === 'profile') renderProfile();
  };
}

// ---------- pantalla de acceso ----------

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
}

function renderAuth(mode) {
  hideNav();
  const registering = mode === 'register';
  root.innerHTML = `
    <div class="auth-hero">
      <div class="logo">${ICONS.dumbbell}</div>
      <h1>App de entrenos</h1>
      <p class="muted">Tu plan, tus marcas y tu progreso, siempre contigo.</p>
    </div>
    <div class="tabs" role="group" aria-label="Modo de acceso">
      <button type="button" class="${registering ? 'secondary' : 'on'}" data-mode="login">Entrar</button>
      <button type="button" class="${registering ? 'on' : 'secondary'}" data-mode="register">Crear cuenta</button>
    </div>
    <form class="card" id="auth-form" novalidate>
      ${registering ? `
        <label>Nombre
          <input type="text" id="name" autocomplete="name" required>
        </label>` : ''}
      <label>Correo
        <input type="email" id="email" autocomplete="email" inputmode="email" required>
      </label>
      <label>Contraseña
        <input type="password" id="password" autocomplete="${registering ? 'new-password' : 'current-password'}" minlength="6" required>
      </label>
      ${registering ? `
        <fieldset style="border:none;padding:0;margin:0">
          <legend class="muted" style="font-size:13px;margin-bottom:6px">Soy…</legend>
          <div class="roles">
            <label><input type="radio" name="role" value="student" checked> Alumno</label>
            <label><input type="radio" name="role" value="coach"> Entrenador</label>
          </div>
        </fieldset>
        <label id="code-wrap">Código de tu entrenador (opcional)
          <input type="text" id="coach-code" autocomplete="off" placeholder="Te lo da tu entrenador">
        </label>` : ''}
      <div id="msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="submit">${registering ? 'Crear cuenta' : 'Entrar'}</button>
    </form>
  `;

  root.querySelectorAll('[data-mode]').forEach((b) => {
    b.addEventListener('click', () => renderAuth(b.dataset.mode));
  });

  if (registering) {
    const wrap = document.getElementById('code-wrap');
    root.querySelectorAll('input[name=role]').forEach((r) => {
      r.addEventListener('change', () => {
        wrap.classList.toggle('hidden', r.value === 'coach' && r.checked);
      });
    });
  }

  document.getElementById('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = document.getElementById('submit');
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) return showMessage('msg', 'Escribe tu correo y tu contraseña.');
    setBusy(submit, true, 'Un momento…');
    try {
      if (registering) await handleRegister(email, password);
      else await handleLogin(email, password);
    } catch (error) {
      showMessage('msg', friendlyError(error));
      setBusy(submit, false, registering ? 'Crear cuenta' : 'Entrar');
    }
  });
}

async function handleLogin(email, password) {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await start();
}

async function handleRegister(email, password) {
  const name = document.getElementById('name').value.trim();
  const role = document.querySelector('input[name=role]:checked').value;
  const code = (document.getElementById('coach-code').value || '').trim();
  if (!name) throw new Error('Escribe tu nombre.');

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { data: { name, role } },
  });
  if (error) throw error;

  // Si Supabase pide confirmar el correo, todavía no hay sesión.
  if (!data.session) {
    renderAuth('login');
    showMessage('msg', 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.', 'ok');
    return;
  }

  // Alumno con código: lo vinculamos a su entrenador.
  if (role === 'student' && code) {
    const { error: linkError } = await db.from('profiles').update({ coach_id: code }).eq('id', data.user.id);
    if (linkError) {
      await start();
      showMessage('home-msg', friendlyError(linkError));
      return;
    }
  }
  await start();
}

// ---------- pantalla de inicio ----------

async function loadProfile(user) {
  // El perfil lo crea la base de datos al registrarse; reintentamos un instante por si tarda.
  for (let i = 0; i < 4; i++) {
    const { data } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (data) return data;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

async function renderHome(user) {
  const profile = await loadProfile(user);
  if (!profile) {
    hideNav();
    root.innerHTML = `
      <h1>Algo ha fallado</h1>
      <p class="muted">No he encontrado tu perfil. Cierra sesión y vuelve a probar.</p>
      <button type="button" class="secondary" id="logout">Cerrar sesión</button>`;
    document.getElementById('logout').addEventListener('click', logout);
    return;
  }
  me = profile;
  showNav('home');

  const isCoach = profile.role === 'coach';
  root.innerHTML = `
    <header class="hello">
      <div class="avatar big" aria-hidden="true">${esc(initials(profile.name))}</div>
      <div>
        <p class="muted">${greeting()} 👋</p>
        <h1>${esc((profile.name || 'bienvenido').split(' ')[0])}</h1>
      </div>
    </header>
    <div id="home-msg" class="msg hidden"></div>
    <div id="body" class="stack"></div>
    <button type="button" class="link" id="logout">Cerrar sesión (${esc(user.email)})</button>
  `;
  document.getElementById('logout').addEventListener('click', logout);

  if (isCoach) await renderCoach(profile);
  else renderStudent(profile);
}

async function renderCoach(profile) {
  const body = document.getElementById('body');
  body.innerHTML = `
    <div class="stats">
      <div class="stat"><b id="st-students">–</b><span>Alumnos</span></div>
      <div class="stat"><b id="st-plans">–</b><span>Planes</span></div>
    </div>
    <button type="button" class="primary big" id="new-plan">${ICONS.plus}Nuevo plan</button>
    <section>
      <h2 class="sec">Mis alumnos</h2>
      <div id="students" class="list"><p class="muted">Cargando…</p></div>
    </section>
    <details class="card invite">
      <summary>Invitar a un alumno</summary>
      <p class="muted">Pásale este código. Lo escribirá al crear su cuenta.</p>
      <div class="code" id="coach-code">${esc(profile.id)}</div>
      <button type="button" class="secondary" id="copy">Copiar código</button>
    </details>
  `;

  document.getElementById('new-plan').addEventListener('click', () => { draft = null; renderPlanEditor(); });

  document.getElementById('copy').addEventListener('click', async (event) => {
    try {
      await navigator.clipboard.writeText(profile.id);
      event.target.textContent = 'Copiado ✓';
    } catch (e) {
      event.target.textContent = 'Selecciona el código y cópialo a mano';
    }
  });

  db.from('plans').select('id').eq('coach_id', profile.id).then(({ data }) => {
    const el = document.getElementById('st-plans');
    if (el && data) el.textContent = data.length;
  });

  const { data, error } = await db
    .from('profiles')
    .select('id, name')
    .eq('coach_id', profile.id)
    .order('name');
  const box = document.getElementById('students');
  if (!box) return;
  if (error) {
    box.innerHTML = '<p class="muted">No he podido cargar tus alumnos.</p>';
    return;
  }
  document.getElementById('st-students').textContent = data.length;
  if (!data.length) {
    box.innerHTML = `<div class="empty"><strong>Aún no tienes alumnos</strong><p class="muted">Abre “Invitar a un alumno”, copia tu código y pásaselo. Cuando se registre, aparecerá aquí.</p></div>`;
    return;
  }
  box.innerHTML = data.map((s) => `
    <div class="list-row student-row" data-id="${esc(s.id)}" data-name="${esc(s.name || 'Sin nombre')}" role="button" tabindex="0">
      <div class="avatar" aria-hidden="true">${esc(initials(s.name))}</div>
      <div class="grow"><strong>${esc(s.name || 'Sin nombre')}</strong><span class="muted">Ver resultados</span></div>
      <span class="chev">${ICONS.chevron}</span>
    </div>`).join('');
  const open = (el) => { const r = el && el.closest('.student-row'); if (r) renderResults(r.dataset.id, r.dataset.name); };
  box.addEventListener('click', (e) => open(e.target));
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e.target); });
}

function renderStudent(profile) {
  const body = document.getElementById('body');
  if (profile.coach_id) {
    body.innerHTML = '<div id="my-plans"><p class="muted">Cargando…</p></div>';
    loadMyPlans();
    return;
  }
  body.innerHTML = `
    <form class="card" id="link-form">
      <h2 class="sec">Vincúlate a tu entrenador</h2>
      <p class="muted">Escribe el código que te ha dado tu entrenador para recibir tus planes.</p>
      <label>Código
        <input type="text" id="link-code" autocomplete="off" required>
      </label>
      <button type="submit" class="primary" id="link-submit">Vincular</button>
    </form>
    `;
  document.getElementById('link-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = document.getElementById('link-code').value.trim();
    if (!code) return;
    const submit = document.getElementById('link-submit');
    setBusy(submit, true, 'Un momento…');
    const { error } = await db.from('profiles').update({ coach_id: code }).eq('id', profile.id);
    if (error) {
      showMessage('home-msg', friendlyError(error));
      setBusy(submit, false, 'Vincular');
      return;
    }
    await start();
  });
}

// ---------- biblioteca de ejercicios ----------

const RECORD_LABELS = {
  kg_reps: 'Kilos y repeticiones',
  reps: 'Repeticiones',
  tiempo: 'Tiempo',
  distancia: 'Distancia',
  altura: 'Altura',
  otro: 'Nota',
};
const PAGE_SIZE = 40;
let libraryCache = null;

function plain(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

async function loadLibrary() {
  if (libraryCache) return libraryCache;
  const { data, error } = await db
    .from('exercises')
    .select('id, source_id, name, block, muscle_group, other_muscles, quality, material, record_type, alt_record_type, per_side, extra_load, variant, tip, warning')
    .is('coach_id', null)
    .eq('include_beta', true)
    .order('name');
  if (error) throw error;
  libraryCache = data;
  return data;
}

// Vista previa de cada ejercicio: figura del cuerpo con el músculo principal (y los secundarios) iluminados.
const EXTRA_ZONES = {
  Aductores: ['M99,240 C92,256 90,282 88,304 L99,300 Z'],
  Cadera: ['M62,214 C70,208 90,206 99,214 L99,238 C84,234 70,230 62,226 Z'],
};
const THUMB = {
  'Pecho': { back: false, zones: ['Pecho'], crop: [100, 125, 230] },
  'Espalda': { back: true, zones: ['Espalda'], crop: [100, 125, 250] },
  'Hombros': { back: false, zones: ['Hombros'], crop: [100, 110, 250] },
  'Bíceps': { back: false, zones: ['Bíceps'], crop: [100, 160, 260] },
  'Tríceps': { back: true, zones: ['Tríceps'], crop: [100, 160, 260] },
  'Antebrazo y agarre': { back: false, zones: ['Antebrazo y agarre'], crop: [100, 200, 270] },
  'Core': { back: false, zones: ['Core'], crop: [100, 175, 230] },
  'Cuádriceps': { back: false, zones: ['Cuádriceps'], crop: [100, 290, 260] },
  'Isquiosurales': { back: true, zones: ['Isquiosurales'], crop: [100, 290, 260] },
  'Glúteos': { back: true, zones: ['Glúteos'], crop: [100, 240, 240] },
  'Aductores': { back: false, zones: ['Aductores'], crop: [100, 275, 240] },
  'Cadera': { back: false, zones: ['Cadera'], crop: [100, 235, 240] },
  'Gemelos y tobillo': { back: true, zones: ['Gemelos y tobillo'], crop: [100, 370, 260] },
  'Piernas (general)': { back: false, zones: ['Cuádriceps', 'Gemelos y tobillo'], crop: [100, 320, 300] },
  'Movilidad y control': { back: false, zones: 'all', crop: [100, 231, 470], tone: '#2DD4A7' },
  'Cuerpo completo': { back: false, zones: 'all', crop: [100, 231, 470] },
};

function mirrorP(d, attrs, t) {
  return `<path d="${d}" ${t ? 'transform="' + t + '"' : ''} ${attrs || ''}/><path d="${d}" transform="translate(200 0) scale(-1 1) ${t || ''}" ${attrs || ''}/>`;
}
function silhouetteInner(F) {
  return [HEAD, NECK, F.torso, F.arm, F.leg].map((d) => mirrorP(d)).join('') + mirrorP(HAND, '', F.hand) + mirrorP(FOOT, '', F.foot);
}
function ensureThumbDefs() {
  if (document.getElementById('thumb-defs')) return;
  const el = document.createElement('div');
  el.id = 'thumb-defs';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  el.innerHTML = `<svg width="0" height="0"><defs><g id="silh">${silhouetteInner(FIG_M)}</g><clipPath id="tclip">${silhouetteInner(FIG_M)}</clipPath></defs></svg>`;
  document.body.appendChild(el);
}

function thumbSvg(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  const zones = cfg.back ? BACK : FRONT;
  const get = (name) => zones[name] || (cfg.back ? [] : EXTRA_ZONES[name] || []);
  const color = cfg.tone || '#C6F135';
  const [cx, cy, sz] = cfg.crop;
  const draw = (list, attrs) => list.map((d) => mirrorP(d, attrs)).join('');
  const all = cfg.zones === 'all';
  const prim = all ? Object.keys(zones).flatMap((n) => zones[n]) : cfg.zones.flatMap(get);
  const sec = [];
  if (!all) (ex.other_muscles || []).forEach((n) => { if (!cfg.zones.includes(n)) sec.push(...get(n)); });
  return `<svg class="tsvg" viewBox="${cx - sz / 2} ${cy - sz / 2} ${sz} ${sz}" aria-hidden="true"><use href="#silh" fill="#38414F"/><g clip-path="url(#tclip)"><g fill="${color}" fill-opacity=".38">${draw(sec)}</g><g fill="${color}" fill-opacity="${all ? 0.6 : 1}" stroke="#0C0F14" stroke-opacity=".45" stroke-width=".8">${draw(prim)}</g>${detailLayer(cfg.back)}</g></svg>`;
}

function viewInfo(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  if (cfg.zones === 'all') return { cls: '', label: 'Cuerpo entero' };
  return cfg.back ? { cls: 'back', label: 'Vista trasera' } : { cls: 'front', label: 'Vista frontal' };
}

function cardHtml(ex, picking, count) {
  const vi = viewInfo(ex);
  const mat = ex.material && ex.material.length ? ' · ' + ex.material[0] : '';
  return `
    <article class="xcard" data-id="${esc(ex.id)}" role="button" tabindex="0" aria-label="${esc(ex.name)}">
      <div class="thumb ${vi.cls}">${thumbSvg(ex)}<span class="tview">${vi.label}</span>${moveOf(ex) ? '<span class="tdraw">▶ Técnica</span>' : ''}${ex.material && ex.material.length ? `<span class="tmat">${esc(ex.material[0])}</span>` : ''}${picking ? `<button type="button" class="xadd ${count ? 'added' : ''}" aria-label="Añadir ${esc(ex.name)}">${count ? '✓' + (count > 1 ? count : '') : '+'}</button>` : ''}</div>
      <div class="xinfo"><strong>${esc(ex.name)}</strong><span>${esc(ex.muscle_group)}${esc(mat)}</span></div>
    </article>`;
}

// ===== Dibujos de movimiento (muñeco de palos, vista lateral) =====
const MV = { T: 40, L1: 34, L2: 34, U: 25, F: 24 };

function ik(a, b, l1, l2, s) {
  let dx = b[0] - a[0], dy = b[1] - a[1];
  let d = Math.hypot(dx, dy) || 0.001;
  const max = l1 + l2 - 0.02;
  if (d > max) { b = [a[0] + dx / d * max, a[1] + dy / d * max]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = max; }
  const t = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - t * t));
  const mx = a[0] + dx * t / d, my = a[1] + dy * t / d;
  return { mid: [mx + (-dy / d) * h * s, my + (dx / d) * h * s], end: b };
}

const mP = (...pts) => pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
const mPlate = (c, r) => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r || 8}" fill="#C6F135" fill-opacity=".22" stroke="#C6F135" stroke-width="3"/><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="1.6" fill="#C6F135"/>`;
const mDb = (c) => mPlate(c, 4.6);
const mLine = (a, b, w, col) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${col || '#667085'}" stroke-width="${w || 3}" stroke-linecap="round"/>`;
const mBench = (x1, x2, y) => mLine([x1, y], [x2, y], 6, '#667085') + mLine([x1 + 4, y], [x1 + 4, 150], 3) + mLine([x2 - 4, y], [x2 - 4, 150], 3);
const mOff = (p, dx, dy) => [p[0] + dx, p[1] + dy];

function moveFigure(p) {
  const a = p.tor * Math.PI / 180;
  const hip = p.hip;
  const sh = [hip[0] + MV.T * Math.sin(a), hip[1] - MV.T * Math.cos(a)];
  const hd = p.ha ? p.ha : [sh[0] + p.hr[0], sh[1] + p.hr[1]];
  const arm = ik(sh, hd, MV.U, MV.F, p.es == null ? 1 : p.es);
  const leg = ik(hip, p.foot, MV.L1, MV.L2, p.ks == null ? -1 : p.ks);
  const ha = a + (p.head || 0) * Math.PI / 180;
  const head = [sh[0] + 15 * Math.sin(ha), sh[1] - 15 * Math.cos(ha)];
  const J = { hip, sh, head, knee: leg.mid, foot: leg.end, elb: arm.mid, hand: arm.end };
  const ft = p.ft || [10, 3];
  let leg2 = '';
  if (p.foot2) {
    const l2 = ik(hip, p.foot2, MV.L1, MV.L2, p.ks2 == null ? -1 : p.ks2);
    J.foot2 = l2.end;
    leg2 = `<polyline opacity=".6" points="${mP(hip, l2.mid, l2.end, [l2.end[0] + ft[0], l2.end[1] + ft[1]])}"/>`;
  }
  const ground = p.hang ? '' : mLine([8, 150], [192, 150], 2, '#3A424F');
  return `<svg class="mv" viewBox="${p.vb || '0 -22 200 182'}" aria-hidden="true">${ground}${p.eq ? p.eq(J) : ''}`
    + `<g fill="none" stroke="#E8ECF2" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round">${leg2}`
    + `<polyline points="${mP(hip, J.knee, J.foot, [J.foot[0] + ft[0], J.foot[1] + ft[1]])}"/>`
    + `<polyline points="${mP(hip, sh)}"/>`
    + `<polyline points="${mP(sh, J.elb, J.hand)}"/>`
    + `<circle cx="${head[0].toFixed(1)}" cy="${head[1].toFixed(1)}" r="7.5" fill="#12171F"/></g>`
    + `${p.wt ? p.wt(J) : ''}</svg>`;
}

const HANG = '0 0 200 172';
const mStep = () => mLine([92, 145], [124, 145], 10);
const barOver = (J) => mPlate(J.hand, 8);
const dbs = (J) => mDb(J.hand);

const MOVES = {
  pressBanca: { ids: ['E001', 'E002', 'E003', 'E016', 'E017', 'E018'], cue: 'Baja la barra al pecho con control y empuja hasta estirar los brazos.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: barOver },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [3, -15], eq: () => mBench(66, 152, 118), wt: barOver } },
  pressManc: { ids: ['E004', 'E021'], cue: 'Baja las mancuernas a los lados del pecho y sube juntándolas arriba.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: dbs },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [5, -6], eq: () => mBench(66, 152, 118), wt: dbs } },
  flexiones: { ids: ['E010', 'E011', 'E012', 'E013', 'E110'], cue: 'Cuerpo recto como una tabla. Baja el pecho hacia el suelo y empuja.',
    a: { hip: [102, 108], tor: -82, foot: [160, 144], ft: [5, 6], ha: [62, 146], es: -1 },
    b: { hip: [93, 134], tor: -88, foot: [160, 144], ft: [5, 6], ha: [62, 146], es: -1 } },
  aperturas: { ids: ['E006'], cue: 'Brazos casi estirados, ábrelos en arco hasta notar el pecho y ciérralos arriba.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [8, 34], eq: () => mBench(66, 152, 118), wt: dbs },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [0, -46], eq: () => mBench(66, 152, 118), wt: dbs } },
  dominadas: { ids: ['E030', 'E031', 'E032'], cue: 'Desde colgado, sube llevando el pecho a la barra y baja controlando.',
    a: { vb: HANG, hang: 1, hip: [95, 100], tor: 0, foot: [92, 166], ha: [95, 11], eq: () => mLine([55, 11], [135, 11], 4) },
    b: { vb: HANG, hang: 1, hip: [95, 72], tor: -6, foot: [88, 138], ha: [95, 11], es: -1, eq: () => mLine([55, 11], [135, 11], 4) } },
  jalon: { ids: ['E033', 'E034'], cue: 'Tira de la barra hacia la parte alta del pecho llevando los codos abajo.',
    a: { hip: [95, 118], tor: -12, foot: [138, 147], ha: [100, 30], eq: (J) => mLine([70, 124], [112, 124], 6) + mLine([100, 2], J.hand, 2) + mLine([92, 30], [112, 30], 4, '#C6F135') },
    b: { hip: [95, 118], tor: -12, foot: [138, 147], ha: [112, 76], eq: (J) => mLine([70, 124], [112, 124], 6) + mLine([100, 2], J.hand, 2) + mLine([104, 76], [124, 76], 4, '#C6F135') } },
  remoBarra: { ids: ['E036', 'E037'], cue: 'Espalda recta e inclinada. Lleva la barra al abdomen sin balancear el cuerpo.',
    a: { hip: [92, 92], tor: 58, foot: [88, 147], ha: [128, 112], wt: barOver },
    b: { hip: [92, 92], tor: 58, foot: [88, 147], ha: [112, 92], wt: barOver } },
  remoSentado: { ids: ['E039'], cue: 'Pecho alto. Lleva las manos al abdomen juntando los omóplatos.',
    a: { hip: [90, 118], tor: 0, foot: [138, 147], ha: [128, 84], eq: (J) => mLine([66, 124], [108, 124], 6) + mLine(J.hand, [182, 96], 2) },
    b: { hip: [90, 118], tor: 0, foot: [138, 147], ha: [96, 100], eq: (J) => mLine([66, 124], [108, 124], 6) + mLine(J.hand, [182, 96], 2) } },
  pesoMuerto: { ids: ['E044'], cue: 'Empuja el suelo con las piernas, espalda neutra y extiende la cadera arriba.',
    a: { hip: [88, 108], tor: 70, foot: [82, 147], ha: [112, 141], wt: (J) => mPlate([112, 141], 9) },
    b: { hip: [92, 82], tor: 3, foot: [88, 147], ha: [96, 86], wt: (J) => mPlate(J.hand, 9) } },
  facePull: { ids: ['E047'], cue: 'Tira de la cuerda hacia la cara abriendo los codos hacia fuera y arriba.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [146, 42], eq: (J) => mLine(J.hand, [178, 34], 2) },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [112, 32], es: -1, eq: (J) => mLine(J.hand, [178, 34], 2) } },
  pressMilitar: { ids: ['E064'], cue: 'Aprieta glúteos y abdomen. Empuja la barra por encima de la cabeza.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [105, 36], wt: barOver },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [101, -6], wt: barOver } },
  extTrasNuca: { ids: ['E108'], cue: 'Codos fijos apuntando arriba. Estira los brazos subiendo la mancuerna.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [93, 30], es: 1, wt: dbs },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [101, -6], wt: dbs } },
  curlBarra: { ids: ['E094'], cue: 'Codos pegados al cuerpo. Sube la barra hacia los hombros sin balancearte.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [103, 88], wt: barOver },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [120, 36], wt: barOver } },
  curlMancuerna: { ids: ['E095', 'E096'], cue: 'Codos pegados al cuerpo. Sube la mancuerna controlando también la bajada.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [103, 88], wt: dbs },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [120, 36], wt: dbs } },
  pressFrances: { ids: ['E106'], cue: 'Codos quietos apuntando arriba. Baja la barra hacia la frente y estira.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: barOver },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [78, 70], eq: () => mBench(66, 152, 118), wt: barOver } },
  tricepsPolea: { ids: ['E107'], cue: 'Codos pegados a las costillas. Estira los brazos hacia abajo.',
    a: { hip: [100, 80], tor: 6, foot: [100, 147], ha: [122, 64], eq: (J) => mLine(J.hand, [128, -10], 2) },
    b: { hip: [100, 80], tor: 6, foot: [100, 147], ha: [106, 88], eq: (J) => mLine(J.hand, [128, -10], 2) } },
  fondosBanco: { ids: ['E109'], cue: 'Manos en el banco, codos hacia atrás. Baja la cadera y empuja arriba.',
    a: { hip: [100, 103], tor: -8, foot: [150, 147], ha: [80, 110], eq: () => mBench(60, 92, 112) },
    b: { hip: [100, 128], tor: -8, foot: [150, 147], ha: [80, 110], eq: () => mBench(60, 92, 112) } },
  sentadilla: { ids: ['E125', 'E126', 'E141'], cue: 'Rodillas hacia fuera, espalda firme. Baja controlado y empuja el suelo.',
    a: { hip: [100, 82], tor: 4, foot: [100, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) },
    b: { hip: [84, 126], tor: 40, foot: [100, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) } },
  goblet: { ids: ['E127'], cue: 'Mancuerna pegada al pecho, torso erguido. Baja entre las rodillas.',
    a: { hip: [100, 82], tor: 2, foot: [100, 147], hr: [14, 4], wt: dbs },
    b: { hip: [86, 124], tor: 22, foot: [100, 147], hr: [14, 2], wt: dbs } },
  prensa: { ids: ['E129'], cue: 'Espalda pegada al respaldo. Baja hasta unos 90° y empuja sin bloquear las rodillas.',
    a: { hip: [70, 118], tor: -45, foot: [125, 78], ha: [84, 104], eq: (J) => mLine(mOff(J.hip, -22, 22), mOff(J.sh, -8, -8), 5) + mLine(mOff(J.foot, 4, 22), mOff(J.foot, 14, -2), 6) },
    b: { hip: [70, 118], tor: -45, foot: [100, 100], ha: [84, 104], eq: (J) => mLine(mOff(J.hip, -22, 22), mOff(J.sh, -8, -8), 5) + mLine(mOff(J.foot, 3, 16), mOff(J.foot, 13, -6), 6) } },
  bulgara: { ids: ['E131'], cue: 'Pie de atrás en el banco. Baja en vertical con el torso firme.',
    a: { hip: [92, 84], tor: 4, foot: [120, 147], foot2: [64, 111], ks2: -1, hr: [2, 46], eq: () => mBench(40, 76, 116), wt: dbs },
    b: { hip: [98, 112], tor: 8, foot: [122, 147], foot2: [64, 111], ks2: -1, hr: [2, 46], eq: () => mBench(40, 76, 116), wt: dbs } },
  zancada: { ids: ['E132', 'E133'], cue: 'Da un paso largo y baja la rodilla de atrás hacia el suelo.',
    a: { hip: [100, 82], tor: 0, foot: [100, 147], hr: [2, 46], wt: dbs },
    b: { hip: [98, 114], tor: 0, foot: [128, 147], foot2: [68, 147], ft: [5, 6], ks2: -1, hr: [2, 46], wt: dbs } },
  rumano: { ids: ['E156', 'E157'], cue: 'Empuja la cadera hacia atrás con la espalda recta. La barra roza las piernas.',
    a: { hip: [100, 82], tor: 0, foot: [98, 147], ha: [104, 86], wt: barOver },
    b: { hip: [78, 86], tor: 75, foot: [98, 147], ha: [112, 118], wt: barOver } },
  curlFemoral: { ids: ['E158'], cue: 'Cadera pegada al banco. Lleva los talones hacia los glúteos.',
    a: { hip: [120, 114], tor: -90, foot: [186, 112], ft: [3, 6], ha: [62, 116], eq: () => mBench(60, 152, 121) },
    b: { hip: [120, 114], tor: -90, foot: [150, 78], ft: [3, 6], ks: 1, ha: [62, 116], eq: () => mBench(60, 152, 121) } },
  hipThrust: { ids: ['E174', 'E190'], cue: 'Sube la cadera apretando glúteos hasta alinear rodillas, cadera y hombros.',
    a: { hip: [100, 138], tor: -50, foot: [135, 147], ha: [100, 128], eq: () => mBench(34, 76, 114), wt: (J) => mPlate(mOff(J.hip, 0, -7), 8) },
    b: { hip: [100, 112], tor: -90, foot: [135, 147], ha: [100, 106], eq: () => mBench(34, 76, 114), wt: (J) => mPlate(mOff(J.hip, 0, -7), 8) } },
  gemelos: { ids: ['E205'], cue: 'Sube todo lo que puedas sobre las puntas y baja despacio hasta estirar.',
    a: { hip: [100, 76], tor: 0, foot: [100, 143], ft: [10, -3], hr: [2, 46], eq: mStep, wt: dbs },
    b: { hip: [100, 62], tor: 0, foot: [100, 129], ft: [7, 11], hr: [2, 46], eq: mStep, wt: dbs } },
  plancha: { ids: ['E229'], single: true, cue: 'Mantén el cuerpo recto de cabeza a talones, abdomen y glúteos apretados.',
    a: { hip: [104, 122], tor: -86, foot: [165, 144], ft: [5, 6], ha: [88, 146], es: 1 } },
  elevPiernas: { ids: ['E239'], cue: 'Colgado de la barra, sube las piernas sin balancearte y baja despacio.',
    a: { vb: HANG, hang: 1, hip: [95, 100], tor: 2, foot: [95, 167], ha: [95, 11], eq: () => mLine([55, 11], [135, 11], 4) },
    b: { vb: HANG, hang: 1, hip: [95, 100], tor: -6, foot: [160, 98], ks: -1, ha: [95, 11], eq: () => mLine([55, 11], [135, 11], 4) } },
  crunchInverso: { ids: ['E237'], cue: 'Lleva las rodillas al pecho elevando la pelvis. Sin impulso.',
    a: { hip: [110, 142], tor: -90, foot: [140, 110], ha: [55, 146] },
    b: { hip: [108, 128], tor: -110, foot: [128, 92], ha: [55, 146] } },
  buenosDias: { ids: ['E163'], cue: 'Barra en la espalda. Lleva la cadera atrás con la espalda recta y vuelve.',
    a: { hip: [100, 82], tor: 4, foot: [100, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) },
    b: { hip: [76, 86], tor: 80, foot: [98, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) } },
};

const MOVE_BY_ID = {};
Object.keys(MOVES).forEach((k) => MOVES[k].ids.forEach((id) => { MOVE_BY_ID[id] = MOVES[k]; }));
const moveOf = (ex) => (ex && MOVE_BY_ID[ex.source_id || ex.id]) || null;

function moveHtml(ex) {
  const m = moveOf(ex);
  if (!m) return '';
  const panel = (p, label) => `<div class="mpanel">${moveFigure(p)}<span>${label}</span></div>`;
  return `<div class="moves${m.single ? ' single' : ''}">${panel(m.a, m.single ? 'Posición' : '1 · Inicio')}${m.single ? '' : panel(m.b, '2 · Final')}</div><p class="mcue">${esc(m.cue)}</p>`;
}

function closeSheet() {
  const old = document.getElementById('sheet');
  if (old) old.remove();
  document.body.classList.remove('sheet-open');
}

function openSheet(ex, picking, onAdd) {
  closeSheet();
  const record = RECORD_LABELS[ex.record_type] || ex.record_type;
  const redundant = ex.record_type === 'kg_reps' && ex.alt_record_type === 'reps';
  const alt = ex.alt_record_type && !redundant ? ' o ' + (RECORD_LABELS[ex.alt_record_type] || ex.alt_record_type).toLowerCase() : '';
  const tags = [`<span class="tag main">${esc(ex.muscle_group)}</span>`]
    .concat((ex.material || []).map((m) => `<span class="tag">${esc(m)}</span>`)).join('');
  const lines = [];
  lines.push(`<p><strong>Se registra:</strong> ${esc(record)}${esc(alt)}${ex.per_side ? ' · por cada lado' : ''}${ex.extra_load ? ' · con carga extra' : ''}</p>`);
  if (ex.other_muscles && ex.other_muscles.length) lines.push(`<p><strong>También trabaja:</strong> ${esc(ex.other_muscles.join(', '))}</p>`);
  if (ex.quality && ex.quality.length) lines.push(`<p><strong>Cualidad:</strong> ${esc(ex.quality.join(', '))}</p>`);
  if (ex.variant) lines.push(`<p><strong>Variante:</strong> ${esc(ex.variant)}</p>`);
  if (ex.tip) lines.push(`<p><strong>Clave técnica:</strong> ${esc(ex.tip)}</p>`);
  if (ex.warning) lines.push(`<p class="ex-warn">${esc(ex.warning)}</p>`);
  const bg = document.createElement('div');
  bg.id = 'sheet';
  bg.className = 'sheet-bg';
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(ex.name)}">
      <button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
      ${moveHtml(ex)}
      <div class="sheet-thumb ${viewInfo(ex).cls}">${thumbSvg(ex)}<span class="tview">${viewInfo(ex).label}</span></div>
      <h2 class="sheet-title">${esc(ex.name)}</h2>
      <div class="tags">${tags}</div>
      <div class="sheet-lines">${lines.join('')}</div>
      ${picking ? '<button type="button" class="primary big" id="sheet-add">Añadir al día</button>' : ''}
    </div>`;
  document.body.appendChild(bg);
  document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  const add = bg.querySelector('#sheet-add');
  if (add) add.addEventListener('click', () => { onAdd(); add.textContent = 'Añadido ✓'; setTimeout(closeSheet, 450); });
}

// options.pick(ex): modo selección para el plan. options.onDone(): volver al plan.
async function renderLibrary(options) {
  const opts = options || {};
  const picking = typeof opts.pick === 'function';
  if (picking) hideNav(); else showNav('library');
  document.body.classList.toggle('has-bar', picking);
  ensureThumbDefs();
  root.innerHTML = `
    <div class="top"><h1>${picking ? 'Añadir ejercicios' : 'Biblioteca'}</h1></div>
    <div class="lib-head">
      <input type="search" id="q" placeholder="Busca un ejercicio…" autocomplete="off" aria-label="Buscar ejercicio">
      <div class="chips" id="chips" role="group" aria-label="Filtrar por músculo"></div>
      <div class="lib-row">
        <select id="f-material" aria-label="Material"><option value="">Todo el material</option></select>
        <p class="muted" id="count" aria-live="polite">Cargando…</p>
      </div>
    </div>
    <div class="xgrid" id="list"></div>
    <button type="button" class="secondary hidden" id="more">Mostrar más</button>
    ${picking ? '<div class="pickbar"><button type="button" class="primary big" id="back">Listo</button></div>' : ''}
  `;
  if (picking) {
    document.getElementById('back').addEventListener('click', () => { document.body.classList.remove('has-bar'); closeSheet(); opts.onDone(); });
  }

  let all;
  try {
    all = await loadLibrary();
  } catch (error) {
    document.getElementById('count').textContent = 'No he podido cargar la biblioteca. ' + friendlyError(error);
    return;
  }

  const materialSelect = document.getElementById('f-material');
  const groups = [...new Set(all.map((e) => e.muscle_group))].sort((a, b) => a.localeCompare(b, 'es'));
  const materials = [...new Set(all.flatMap((e) => e.material || []))].sort((a, b) => a.localeCompare(b, 'es'));
  materialSelect.innerHTML += materials.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');

  let group = '';
  const chips = document.getElementById('chips');
  function drawChips() {
    chips.innerHTML = ['', ...groups].map((g) => `<button type="button" class="chip ${g === group ? 'on' : ''}" data-g="${esc(g)}">${g ? esc(g) : 'Todos'}</button>`).join('');
  }
  drawChips();

  const searchable = all.map((e) => ({ e, text: plain(e.name + ' ' + (e.other_muscles || []).join(' ')) }));
  const byId = new Map(all.map((e) => [e.id, e]));
  const counts = {};
  let shown = PAGE_SIZE;
  let filtered = [];
  let added = 0;

  function counterText() {
    const base = filtered.length === 1 ? '1 ejercicio' : filtered.length + ' ejercicios';
    return base;
  }
  function updateBar() {
    const btn = document.getElementById('back');
    if (btn) btn.textContent = added ? 'Listo · ' + added + (added === 1 ? ' añadido' : ' añadidos') : 'Listo';
  }

  function apply(reset) {
    if (reset) shown = PAGE_SIZE;
    const words = plain(document.getElementById('q').value).split(/\s+/).filter(Boolean);
    const material = materialSelect.value;
    filtered = searchable
      .filter(({ e, text }) => (
        (!group || e.muscle_group === group) &&
        (!material || (e.material || []).includes(material)) &&
        words.every((w) => text.includes(w))
      ))
      .map(({ e }) => e);
    document.getElementById('count').textContent = counterText();
    document.getElementById('list').innerHTML = filtered.length
      ? filtered.slice(0, shown).map((e) => cardHtml(e, picking, counts[e.id])).join('')
      : '<p class="muted" style="grid-column:1/-1">No hay ejercicios con esos filtros.</p>';
    document.getElementById('more').classList.toggle('hidden', filtered.length <= shown);
  }

  function doAdd(ex, button) {
    opts.pick(ex);
    added += 1;
    counts[ex.id] = (counts[ex.id] || 0) + 1;
    if (button) { button.classList.add('added'); button.textContent = '✓' + (counts[ex.id] > 1 ? counts[ex.id] : ''); }
    updateBar();
  }

  document.getElementById('q').addEventListener('input', () => apply(true));
  materialSelect.addEventListener('change', () => apply(true));
  chips.addEventListener('click', (event) => {
    const b = event.target.closest('.chip');
    if (!b) return;
    group = b.dataset.g;
    drawChips();
    apply(true);
  });
  document.getElementById('more').addEventListener('click', () => { shown += PAGE_SIZE; apply(false); });

  const list = document.getElementById('list');
  const activate = (event) => {
    const card = event.target.closest('.xcard');
    if (!card) return;
    const ex = byId.get(card.dataset.id);
    if (!ex) return;
    const addBtn = event.target.closest('.xadd');
    if (addBtn) { doAdd(ex, addBtn); return; }
    openSheet(ex, picking, () => { doAdd(ex, card.querySelector('.xadd')); });
  };
  list.addEventListener('click', activate);
  list.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.target.closest('.xadd')) activate(event); });
  apply(true);
}

// ---------- planes ----------

const METHODS = ['Normal', '21', '3-3-7', 'Isométrico', 'Drop set', 'Superserie', 'Al fallo', 'Otro'];

function defaultReps(ex) {
  if (ex.record_type === 'tiempo') return '30 s';
  if (ex.record_type === 'distancia') return '20 m';
  return '10';
}

function newDraft() {
  return { name: '', studentId: '', students: null, active: 0, days: [{ title: '', items: [] }] };
}

function itemHtml(item, i, last) {
  return `
    <div class="item" data-i="${i}">
      <div class="item-head">
        <strong>${esc(item.ex.name)}</strong>
        <div class="item-tools">
          <button type="button" class="icon" data-act="view" aria-label="Ver cómo se hace">👁</button>
          <button type="button" class="icon" data-act="up" aria-label="Subir ejercicio" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon" data-act="down" aria-label="Bajar ejercicio" ${last ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon" data-act="del" aria-label="Quitar ejercicio">✕</button>
        </div>
      </div>
      <label>Método
        <select data-f="method">${METHODS.map((m) => `<option value="${esc(m)}" ${m === item.method ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      </label>
      <div class="grid3">
        <label>Series<input type="text" inputmode="numeric" data-f="sets" value="${esc(item.sets)}"></label>
        <label>Reps / objetivo<input type="text" data-f="reps" value="${esc(item.reps)}"></label>
        <label>Pausa (s)<input type="text" inputmode="numeric" data-f="rest" value="${esc(item.rest)}"></label>
      </div>
      <label>Nota (opcional)<input type="text" data-f="note" value="${esc(item.note)}" placeholder="Ej.: baja en 3 segundos"></label>
    </div>`;
}

async function renderPlanEditor() {
  hideNav();
  if (!draft) draft = newDraft();
  if (!draft.students) {
    const { data } = await db.from('profiles').select('id, name').eq('coach_id', me.id).order('name');
    draft.students = data || [];
  }
  const day = draft.days[draft.active];

  root.innerHTML = `
    <div class="top">
      <h1>Nuevo plan</h1>
      <button type="button" class="secondary" id="cancel" style="min-height:44px;padding:0 16px;font-size:14px">Cancelar</button>
    </div>
    <div id="plan-msg" class="msg hidden"></div>
    <div class="card">
      <label>Nombre del plan
        <input type="text" id="plan-name" value="${esc(draft.name)}" placeholder="Ej.: Hipertrofia 4 días">
      </label>
      <label>Alumno
        <select id="plan-student">
          <option value="">${draft.students.length ? 'Elige un alumno' : 'Aún no tienes alumnos'}</option>
          ${draft.students.map((s) => `<option value="${esc(s.id)}" ${s.id === draft.studentId ? 'selected' : ''}>${esc(s.name || 'Sin nombre')}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="tabs days" role="group" aria-label="Días del plan">
      ${draft.days.map((d, i) => `<button type="button" class="${i === draft.active ? 'on' : 'secondary'}" data-day="${i}">Día ${i + 1}</button>`).join('')}
      <button type="button" class="secondary" id="add-day" aria-label="Añadir día">+</button>
    </div>
    <div class="card">
      <label>Título del día
        <input type="text" id="day-title" value="${esc(day.title)}" placeholder="Ej.: Pecho, hombro y tríceps">
      </label>
      <div id="items"></div>
      <button type="button" class="secondary" id="add-ex">+ Añadir ejercicios</button>
      ${draft.days.length > 1 ? '<button type="button" class="secondary" id="remove-day">Eliminar este día</button>' : ''}
    </div>
    <button type="button" class="primary" id="save-plan">Guardar plan</button>
  `;

  const itemsBox = document.getElementById('items');
  function drawItems() {
    const items = draft.days[draft.active].items;
    itemsBox.innerHTML = items.length
      ? items.map((it, i) => itemHtml(it, i, i === items.length - 1)).join('')
      : '<p class="muted">Este día no tiene ejercicios todavía.</p>';
  }
  drawItems();

  document.getElementById('cancel').addEventListener('click', () => {
    if (!window.confirm('¿Descartar este plan?')) return;
    draft = null;
    start();
  });
  document.getElementById('plan-name').addEventListener('input', (e) => { draft.name = e.target.value; });
  document.getElementById('plan-student').addEventListener('change', (e) => { draft.studentId = e.target.value; });
  document.getElementById('day-title').addEventListener('input', (e) => { draft.days[draft.active].title = e.target.value; });

  root.querySelectorAll('[data-day]').forEach((b) => {
    b.addEventListener('click', () => { draft.active = Number(b.dataset.day); renderPlanEditor(); });
  });
  document.getElementById('add-day').addEventListener('click', () => {
    draft.days.push({ title: '', items: [] });
    draft.active = draft.days.length - 1;
    renderPlanEditor();
  });
  const removeDay = document.getElementById('remove-day');
  if (removeDay) {
    removeDay.addEventListener('click', () => {
      if (!window.confirm('¿Eliminar el Día ' + (draft.active + 1) + ' con todos sus ejercicios?')) return;
      draft.days.splice(draft.active, 1);
      draft.active = Math.max(0, draft.active - 1);
      renderPlanEditor();
    });
  }

  document.getElementById('add-ex').addEventListener('click', () => {
    const target = draft.active;
    renderLibrary({
      pick: (ex) => {
        draft.days[target].items.push({ ex, method: 'Normal', sets: '3', reps: defaultReps(ex), rest: '', note: '' });
      },
      onDone: () => renderPlanEditor(),
    });
  });

  itemsBox.addEventListener('input', (event) => {
    const card = event.target.closest('.item');
    const field = event.target.dataset.f;
    if (!card || !field) return;
    draft.days[draft.active].items[Number(card.dataset.i)][field] = event.target.value;
  });
  itemsBox.addEventListener('change', (event) => {
    const card = event.target.closest('.item');
    const field = event.target.dataset.f;
    if (!card || !field) return;
    draft.days[draft.active].items[Number(card.dataset.i)][field] = event.target.value;
  });
  itemsBox.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const items = draft.days[draft.active].items;
    const i = Number(button.closest('.item').dataset.i);
    if (button.dataset.act === 'view') return openSheet(items[i].ex, false);
    if (button.dataset.act === 'del') items.splice(i, 1);
    if (button.dataset.act === 'up' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
    if (button.dataset.act === 'down' && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
    drawItems();
  });

  document.getElementById('save-plan').addEventListener('click', savePlan);
}

async function savePlan() {
  const button = document.getElementById('save-plan');
  const name = draft.name.trim();
  if (!name) return showMessage('plan-msg', 'Ponle un nombre al plan.');
  if (!draft.studentId) return showMessage('plan-msg', 'Elige a qué alumno va dirigido el plan.');
  for (let i = 0; i < draft.days.length; i++) {
    if (!draft.days[i].items.length) {
      return showMessage('plan-msg', 'El Día ' + (i + 1) + ' no tiene ejercicios. Añade alguno o elimina el día.');
    }
  }

  setBusy(button, true, 'Guardando…');
  let planId = null;
  try {
    const { data: plan, error: planError } = await db
      .from('plans')
      .insert({ coach_id: me.id, student_id: draft.studentId, name })
      .select('id')
      .single();
    if (planError) throw planError;
    planId = plan.id;

    const dayRows = draft.days.map((d, i) => ({ plan_id: planId, position: i + 1, title: d.title.trim() || 'Día ' + (i + 1) }));
    const { data: savedDays, error: dayError } = await db.from('plan_days').insert(dayRows).select('id, position');
    if (dayError) throw dayError;
    const dayIds = new Map(savedDays.map((d) => [d.position, d.id]));

    const exerciseRows = [];
    draft.days.forEach((d, i) => {
      d.items.forEach((it, j) => {
        const rest = toInt(it.rest, null);
        exerciseRows.push({
          day_id: dayIds.get(i + 1),
          exercise_id: it.ex.id,
          position: j + 1,
          method: it.method,
          sets: toInt(it.sets, 3),
          reps: String(it.reps || '').trim() || '10',
          rest_seconds: rest,
          note: String(it.note || '').trim() || null,
        });
      });
    });
    const { error: exError } = await db.from('plan_exercises').insert(exerciseRows);
    if (exError) throw exError;

    draft = null;
    await renderPlans('Plan guardado.');
  } catch (error) {
    if (planId) await db.from('plans').delete().eq('id', planId); // no dejamos planes a medias
    showMessage('plan-msg', friendlyError(error));
    setBusy(button, false, 'Guardar plan');
  }
}

function planLines(day) {
  const items = [...(day.plan_exercises || [])].sort((a, b) => a.position - b.position);
  return items.map((it) => {
    const parts = [`${esc(it.exercises ? it.exercises.name : 'Ejercicio')} — ${esc(it.sets)} × ${esc(it.reps)}`];
    if (it.method && it.method !== 'Normal') parts.push(esc(it.method));
    if (it.rest_seconds) parts.push(esc(it.rest_seconds) + ' s');
    return `<p>• ${parts.join(' · ')}${it.note ? `<br><span class="muted">${esc(it.note)}</span>` : ''}</p>`;
  }).join('');
}

async function copyPlanTo(plan, studentId) {
  let planId = null;
  try {
    const { data: np, error: e1 } = await db.from('plans').insert({ coach_id: me.id, student_id: studentId, name: plan.name }).select('id').single();
    if (e1) throw e1;
    planId = np.id;
    const days = [...(plan.plan_days || [])].sort((a, b) => a.position - b.position);
    const { data: saved, error: e2 } = await db.from('plan_days')
      .insert(days.map((d) => ({ plan_id: planId, position: d.position, title: d.title }))).select('id, position');
    if (e2) throw e2;
    const ids = new Map(saved.map((d) => [d.position, d.id]));
    const rows = [];
    days.forEach((d) => [...(d.plan_exercises || [])].sort((a, b) => a.position - b.position).forEach((it) => rows.push({
      day_id: ids.get(d.position), exercise_id: it.exercise_id, position: it.position, method: it.method,
      sets: it.sets, reps: it.reps, rest_seconds: it.rest_seconds, note: it.note,
    })));
    const { error: e3 } = await db.from('plan_exercises').insert(rows);
    if (e3) throw e3;
    return null;
  } catch (error) {
    if (planId) await db.from('plans').delete().eq('id', planId);
    return error;
  }
}

async function openCopySheet(plan) {
  closeSheet();
  const bg = document.createElement('div');
  bg.id = 'sheet';
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
    <h2 class="sheet-title">Copiar «${esc(plan.name)}»</h2>
    <p class="muted">Elige a quién quieres darle una copia. Después puedes cambiar lo que quieras en cada una.</p>
    <div id="copy-msg" class="msg hidden"></div>
    <div class="copy-list" id="copy-list"><p class="muted">Cargando alumnos…</p></div>
    <button type="button" class="primary big" id="copy-go" disabled>Copiar</button></div>`;
  document.body.appendChild(bg);
  document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  const { data: studs } = await db.from('profiles').select('id, name').eq('coach_id', me.id).order('name');
  const list = (studs || []).filter((s) => s.id !== plan.student_id);
  const box = bg.querySelector('#copy-list');
  const go = bg.querySelector('#copy-go');
  if (!list.length) { box.innerHTML = '<p class="muted">No tienes más alumnos vinculados todavía.</p>'; return; }
  box.innerHTML = list.map((s) => `<label class="copy-row"><input type="checkbox" value="${esc(s.id)}">${esc(s.name || 'Alumno')}</label>`).join('');
  const refresh = () => { go.disabled = !box.querySelector('input:checked'); };
  box.addEventListener('change', refresh);
  go.addEventListener('click', async () => {
    const chosen = [...box.querySelectorAll('input:checked')].map((i) => i.value);
    setBusy(go, true, 'Copiando…');
    for (const id of chosen) {
      const err = await copyPlanTo(plan, id);
      if (err) { showMessage('copy-msg', 'No he podido copiarlo. ' + friendlyError(err)); setBusy(go, false, 'Copiar'); return; }
    }
    closeSheet();
    await renderPlans('Plan copiado a ' + chosen.length + (chosen.length === 1 ? ' alumno.' : ' alumnos.'));
  });
}

async function renderPlans(notice) {
  showNav('plans');
  root.innerHTML = `
    <div class="top">
      <h1>Mis planes</h1>
    </div>
    <div id="plans-msg" class="msg hidden"></div>
    <button type="button" class="primary big" id="new-plan">${ICONS.plus}Nuevo plan</button>
    <div id="plans"><p class="muted">Cargando…</p></div>
  `;
  document.getElementById('new-plan').addEventListener('click', () => { draft = null; renderPlanEditor(); });
  if (notice) showMessage('plans-msg', notice, 'ok');

  const { data, error } = await db
    .from('plans')
    .select('id, name, student_id, created_at, student:profiles!plans_student_id_fkey(name), plan_days(id, position, title, plan_exercises(id, position, exercise_id, method, sets, reps, rest_seconds, note, exercises(name)))')
    .order('created_at', { ascending: false });
  const box = document.getElementById('plans');
  if (error) {
    box.innerHTML = '';
    showMessage('plans-msg', 'No he podido cargar tus planes. ' + friendlyError(error));
    return;
  }
  if (!data.length) {
    box.innerHTML = '<p class="muted">Todavía no has creado ningún plan.</p>';
    return;
  }
  box.innerHTML = data.map((p) => {
    const days = [...(p.plan_days || [])].sort((a, b) => a.position - b.position);
    return `
      <details class="ex">
        <summary><span class="ex-name">${esc(p.name)}</span><span class="pill">${esc(p.student ? p.student.name : 'Alumno')}</span></summary>
        <div class="ex-body">
          ${days.map((d) => `<div><strong>Día ${esc(d.position)} · ${esc(d.title)}</strong>${planLines(d)}</div>`).join('')}
          <button type="button" class="primary copy-plan" data-id="${esc(p.id)}">Copiar a otros alumnos</button>
          <button type="button" class="secondary del-plan" data-id="${esc(p.id)}">Borrar plan</button>
        </div>
      </details>`;
  }).join('');

  box.addEventListener('click', async (event) => {
    const copyBtn = event.target.closest('.copy-plan');
    if (copyBtn) return openCopySheet(data.find((x) => x.id === copyBtn.dataset.id));
    const button = event.target.closest('.del-plan');
    if (!button) return;
    if (!window.confirm('¿Borrar este plan? No se puede deshacer.')) return;
    setBusy(button, true, 'Borrando…');
    const { error: delError } = await db.from('plans').delete().eq('id', button.dataset.id);
    if (delError) {
      showMessage('plans-msg', friendlyError(delError));
      setBusy(button, false, 'Borrar plan');
      return;
    }
    await renderPlans('Plan borrado.');
  });
}

// ---------- entreno del alumno ----------

function localDate() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function shortDate(iso) {
  const [, m, d] = iso.split('-');
  return d + '/' + m;
}

function numOrNull(text) {
  const n = parseFloat(String(text).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

async function loadMyPlans() {
  const box = document.getElementById('my-plans');
  const [plansRes, lastRes] = await Promise.all([
    db.from('plans').select('id, name, created_at, plan_days(id, position, title, plan_exercises(id))').eq('student_id', me.id).order('created_at', { ascending: false }),
    db.from('set_logs').select('plan_exercise_id, performed_on').eq('student_id', me.id).order('performed_on', { ascending: false }).limit(1),
  ]);
  if (!box) return;
  if (plansRes.error) {
    box.innerHTML = '';
    showMessage('home-msg', 'No he podido cargar tus planes. ' + friendlyError(plansRes.error));
    return;
  }
  const data = plansRes.data;
  if (!data.length) {
    box.innerHTML = `<div class="empty"><strong>Todavía no tienes plan</strong><p class="muted">Cuando tu entrenador te asigne uno, aparecerá aquí.</p></div>`;
    return;
  }
  const current = data[0];
  const days = [...(current.plan_days || [])].sort((a, b) => a.position - b.position);
  const last = lastRes.data && lastRes.data[0];
  let next = days[0];
  let label = 'Hoy te toca';
  if (last) {
    const idx = days.findIndex((d) => d.plan_exercises.some((e) => e.id === last.plan_exercise_id));
    if (idx >= 0) {
      if (last.performed_on === localDate()) { next = days[idx]; label = 'Entreno de hoy'; }
      else next = days[(idx + 1) % days.length];
    }
  }
  const dayRow = (d) => `
    <div class="list-row day-btn" data-day="${esc(d.id)}" role="button" tabindex="0">
      <div class="num">${esc(d.position)}</div>
      <div class="grow"><strong>${esc(d.title)}</strong><span class="muted">${d.plan_exercises.length === 1 ? '1 ejercicio' : d.plan_exercises.length + ' ejercicios'}</span></div>
      <span class="chev">${ICONS.chevron}</span>
    </div>`;
  box.innerHTML = `
    ${next ? `<div class="hero">
      <p class="eyebrow">${label}</p>
      <h2 class="hero-title">Día ${esc(next.position)} · ${esc(next.title)}</h2>
      <p class="muted">${next.plan_exercises.length === 1 ? '1 ejercicio' : next.plan_exercises.length + ' ejercicios'} · ${esc(current.name)}</p>
      <button type="button" class="primary big day-btn" data-day="${esc(next.id)}">Empezar entreno</button>
    </div>` : ''}
    <section>
      <h2 class="sec">${esc(current.name)}</h2>
      <div class="list">${days.map(dayRow).join('')}</div>
    </section>
    ${data.length > 1 ? `<section><h2 class="sec">Planes anteriores</h2><div class="list">${data.slice(1).map((p) => `<div class="list-row"><div class="grow"><strong>${esc(p.name)}</strong><span class="muted">${(p.plan_days || []).length} días</span></div></div>`).join('')}</div></section>` : ''}`;
  const open = (el) => { const b = el && el.closest('.day-btn'); if (b) renderWorkout(b.dataset.day); };
  box.addEventListener('click', (event) => open(event.target));
  box.addEventListener('keydown', (event) => { if (event.key === 'Enter') open(event.target); });
}

function recordInputs(type, i, prev) {
  const ph = (v) => (v === null || v === undefined ? '' : esc(v));
  const p = prev || {};
  if (type === 'kg_reps') {
    return `<input type="text" inputmode="decimal" data-k="weight" placeholder="${ph(p.weight) || 'kg'}" aria-label="Kilos de la serie ${i}">
            <input type="text" inputmode="numeric" data-k="reps" placeholder="${ph(p.reps) || 'reps'}" aria-label="Repeticiones de la serie ${i}">`;
  }
  if (type === 'tiempo') return `<input type="text" inputmode="numeric" data-k="seconds" placeholder="${ph(p.seconds) || 'segundos'}" aria-label="Segundos de la serie ${i}">`;
  if (type === 'distancia') return `<input type="text" inputmode="decimal" data-k="weight" placeholder="${ph(p.weight) || 'metros'}" aria-label="Metros de la serie ${i}">`;
  if (type === 'altura') return `<input type="text" inputmode="decimal" data-k="weight" placeholder="${ph(p.weight) || 'cm'}" aria-label="Altura de la serie ${i}">`;
  return `<input type="text" inputmode="numeric" data-k="reps" placeholder="${ph(p.reps) || 'reps'}" aria-label="Repeticiones de la serie ${i}">`;
}

function formatSet(type, s) {
  if (type === 'kg_reps') return (s.weight ?? '–') + ' kg × ' + (s.reps ?? '–');
  if (type === 'tiempo') return (s.seconds ?? '–') + ' s';
  if (type === 'distancia') return (s.weight ?? '–') + ' m';
  if (type === 'altura') return (s.weight ?? '–') + ' cm';
  return String(s.reps ?? '–');
}

async function renderWorkout(dayId) {
  hideNav();
  root.innerHTML = `
    <div class="top">
      <h1 id="w-title">Entreno</h1>
      <button type="button" class="back" id="back" aria-label="Volver">←</button>
    </div>
    <div class="progress-wrap"><div class="progress"><div id="bar"></div></div><p class="muted" id="prog"></p></div>
    <div id="w-msg" class="msg hidden"></div>
    <div id="w-list" class="stack"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', start);

  const { data: day, error } = await db
    .from('plan_days')
    .select('id, position, title, plans(name), plan_exercises(id, position, method, sets, reps, rest_seconds, note, exercises(*))')
    .eq('id', dayId)
    .single();
  if (error || !day) {
    document.getElementById('w-list').innerHTML = '';
    return showMessage('w-msg', 'No he podido cargar el entreno. ' + friendlyError(error));
  }
  const { data: coachNotes } = await db
    .from('coach_notes')
    .select('plan_exercise_id, body, created_at')
    .in('plan_exercise_id', day.plan_exercises.map((e) => e.id))
    .eq('student_id', me.id)
    .order('created_at', { ascending: false });
  const notesFor = {};
  (coachNotes || []).forEach((n) => { if (!notesFor[n.plan_exercise_id]) notesFor[n.plan_exercise_id] = n; });
  document.getElementById('w-title').textContent = 'Día ' + day.position + ' · ' + day.title;
  const items = [...day.plan_exercises].sort((a, b) => a.position - b.position);
  const ids = items.map((it) => it.id);
  const today = localDate();

  const { data: logs, error: logError } = await db
    .from('set_logs')
    .select('plan_exercise_id, performed_on, set_number, weight, reps, seconds')
    .in('plan_exercise_id', ids)
    .eq('student_id', me.id)
    .order('performed_on', { ascending: false });
  if (logError) showMessage('w-msg', 'No he podido cargar tus registros anteriores. ' + friendlyError(logError));

  // Para cada ejercicio: lo de hoy (si ya lo anotó) y la sesión anterior más reciente.
  const todayLogs = {};
  const previous = {};
  (logs || []).forEach((l) => {
    if (l.performed_on === today) {
      (todayLogs[l.plan_exercise_id] = todayLogs[l.plan_exercise_id] || []).push(l);
    } else {
      const cur = previous[l.plan_exercise_id];
      if (!cur) previous[l.plan_exercise_id] = { date: l.performed_on, sets: [l] };
      else if (cur.date === l.performed_on) cur.sets.push(l);
    }
  });

  document.getElementById('w-list').innerHTML = items.map((it) => {
    const type = it.exercises.record_type;
    const prev = previous[it.id];
    const prevSets = prev ? [...prev.sets].sort((a, b) => a.set_number - b.set_number) : [];
    const mine = todayLogs[it.id] || [];
    const meta = [it.sets + ' × ' + it.reps];
    if (it.method && it.method !== 'Normal') meta.push('Método: ' + it.method);
    if (it.rest_seconds) meta.push('Pausa ' + it.rest_seconds + ' s');
    if (it.exercises.per_side) meta.push('por cada lado');
    let rows = '';
    for (let n = 1; n <= it.sets; n++) {
      const done = mine.find((m) => m.set_number === n) || {};
      const pv = prevSets.find((m) => m.set_number === n);
      rows += `<div class="setrow ${type === 'kg_reps' ? '' : 'one'}" data-n="${n}"><span class="muted">Serie ${n}</span>${recordInputs(type, n, pv)}</div>`;
      void done;
    }
    return `
      <div class="card w-ex ${mine.length ? 'done' : ''}" data-id="${esc(it.id)}" data-type="${esc(type)}">
        <div class="item-head"><div class="ex-title"><span class="num sm">${items.indexOf(it) + 1}</span><strong>${esc(it.exercises.name)}</strong></div><span class="doneflag" aria-label="Hecho">${ICONS.check}</span></div>
        <p class="muted">${esc(meta.join(' · '))}</p>
        <button type="button" class="how" data-ex="${esc(it.id)}">▶ Ver cómo se hace</button>
        ${it.note ? `<p>${esc(it.note)}</p>` : ''}
        ${notesFor[it.id] ? `<p class="coach-note"><strong>Tu entrenador:</strong> ${esc(notesFor[it.id].body)}</p>` : ''}
        ${it.exercises.warning ? `<p class="ex-warn">${esc(it.exercises.warning)}</p>` : ''}
        <p class="muted">${prev ? 'Última vez (' + esc(shortDate(prev.date)) + '): ' + esc(prevSets.map((s) => formatSet(type, s)).join(' · ')) : 'Primera vez con este ejercicio.'}</p>
        ${rows}
        <button type="button" class="primary save-ex">Guardar ejercicio</button>
        <p class="muted w-status" aria-live="polite">${mine.length ? 'Ya guardado hoy. Si lo vuelves a guardar, se sustituye.' : ''}</p>
      </div>`;
  }).join('');

  function updateProgress() {
    const total = document.querySelectorAll('.w-ex').length;
    const done = document.querySelectorAll('.w-ex.done').length;
    document.getElementById('bar').style.width = (total ? (done / total) * 100 : 0) + '%';
    document.getElementById('prog').textContent = done === total && total ? '¡Entreno completo! 💪' : done + ' de ' + total + ' ejercicios guardados';
  }
  updateProgress();

  // Rellenamos lo ya guardado hoy.
  document.querySelectorAll('.w-ex').forEach((card) => {
    (todayLogs[card.dataset.id] || []).forEach((l) => {
      const row = card.querySelector('.setrow[data-n="' + l.set_number + '"]');
      if (!row) return;
      row.querySelectorAll('input').forEach((inp) => {
        const v = l[inp.dataset.k];
        if (v !== null && v !== undefined) inp.value = v;
      });
    });
  });

  document.getElementById('w-list').addEventListener('click', async (event) => {
    const how = event.target.closest('.how');
    if (how) {
      const found = items.find((x) => x.id === how.dataset.ex);
      if (found) openSheet(found.exercises, false);
      return;
    }
    const button = event.target.closest('.save-ex');
    if (!button) return;
    const card = button.closest('.w-ex');
    const status = card.querySelector('.w-status');
    const rows = [];
    card.querySelectorAll('.setrow').forEach((row) => {
      const rec = { student_id: me.id, plan_exercise_id: card.dataset.id, performed_on: today, set_number: Number(row.dataset.n), weight: null, reps: null, seconds: null };
      let any = false;
      row.querySelectorAll('input').forEach((inp) => {
        if (inp.value.trim() === '') return;
        const v = numOrNull(inp.value);
        if (v === null) return;
        rec[inp.dataset.k] = inp.dataset.k === 'weight' ? v : Math.round(v);
        any = true;
      });
      if (any) rows.push(rec);
    });
    if (!rows.length) { status.textContent = 'Anota al menos una serie.'; return; }
    setBusy(button, true, 'Guardando…');
    const del = await db.from('set_logs').delete().eq('plan_exercise_id', card.dataset.id).eq('student_id', me.id).eq('performed_on', today);
    const ins = del.error ? del : await db.from('set_logs').insert(rows);
    setBusy(button, false, 'Guardar ejercicio');
    status.textContent = ins.error ? friendlyError(ins.error) : 'Guardado ✓ (' + rows.length + (rows.length === 1 ? ' serie)' : ' series)');
    if (!ins.error) { card.classList.add('done'); updateProgress(); }
  });
}

// ---------- rangos y figura del cuerpo ----------

// 9 niveles, cada uno con 3 subniveles (3 es el más bajo y 1 el más alto, como en los juegos).
const TIERS = [
  { name: 'Hierro', color: '#6E7A8C' },
  { name: 'Bronce', color: '#CD7F32' },
  { name: 'Plata', color: '#C3CBD6' },
  { name: 'Oro', color: '#FFC83D' },
  { name: 'Platino', color: '#4FD8E0' },
  { name: 'Esmeralda', color: '#2ECC71' },
  { name: 'Diamante', color: '#5AA9FF' },
  { name: 'Maestro', color: '#A855F7' },
  { name: 'Titán', color: '#FF4D5E' },
];
const NO_DATA = '#9AA1AD';
// Fracción de la referencia "élite" de cada músculo a la que empieza cada nivel.
const TIER_START = [0, 0.10, 0.22, 0.36, 0.50, 0.64, 0.78, 0.92, 1.10];
const TITAN_WIDTH = 0.45;
// 1RM estimado / peso corporal de referencia "élite" por músculo (hombre).
// Son referencias aproximadas pensadas para el ejercicio principal de cada grupo; se afinarán con datos reales.
const ELITE = {
  'Pecho': 1.7,
  'Espalda': 1.5,
  'Hombros': 1.0,
  'Bíceps': 0.8,
  'Tríceps': 0.95,
  'Antebrazo y agarre': 1.4,
  'Core': 1.0,
  'Cuádriceps': 2.0,
  'Isquiosurales': 2.0,
  'Glúteos': 2.4,
  'Gemelos y tobillo': 2.0,
};
const FEMALE_FACTOR = 0.65;

function mixColor(hex, amount) {
  // amount > 0 aclara, amount < 0 oscurece.
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount)));
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

// Nivel 0..26 → { tier 0..8, sub 0..2 (0 = subnivel 3, 2 = subnivel 1) }
function levelParts(level) { return { tier: Math.floor(level / 3), sub: level % 3 }; }
function levelName(level) { const p = levelParts(level); return TIERS[p.tier].name + ' ' + (3 - p.sub); }
function levelColor(level) {
  const p = levelParts(level);
  return mixColor(TIERS[p.tier].color, [-0.14, 0, 0.16][p.sub]);
}
function levelFromFraction(f) {
  let tier = 0;
  TIER_START.forEach((st, i) => { if (f >= st) tier = i; });
  const width = tier < 8 ? TIER_START[tier + 1] - TIER_START[tier] : TITAN_WIDTH;
  const sub = Math.min(2, Math.floor((f - TIER_START[tier]) / (width / 3)));
  return tier * 3 + sub;
}
function fractionForLevel(level) {
  const { tier, sub } = levelParts(level);
  const width = tier < 8 ? TIER_START[tier + 1] - TIER_START[tier] : TITAN_WIDTH;
  return TIER_START[tier] + sub * (width / 3);
}

function computeRanks(logs, bw, sex) {
  const factor = sex === 'mujer' ? FEMALE_FACTOR : 1;
  const best = {};
  (logs || []).forEach((l) => {
    const pe = l.plan_exercises;
    if (!pe || pe.method !== 'Normal' || !pe.exercises) return;
    const ex = pe.exercises;
    if (ex.record_type !== 'kg_reps' || !l.reps) return;
    const load = (l.weight || 0) + (ex.extra_load ? bw : 0);
    if (load <= 0) return;
    const e1rm = load * (1 + Math.min(l.reps, 12) / 30);
    const groups = ex.muscle_group === 'Piernas (general)' ? ['Cuádriceps', 'Glúteos'] : [ex.muscle_group];
    groups.forEach((g) => { if (ELITE[g] && (!best[g] || e1rm > best[g])) best[g] = e1rm; });
  });
  const out = {};
  Object.keys(ELITE).forEach((g) => {
    const e = best[g];
    if (!e) { out[g] = { level: -1, frac: null, e1rm: null, next: null, toNext: null }; return; }
    const refKg = ELITE[g] * bw * factor;
    const frac = e / refKg;
    const level = levelFromFraction(frac);
    let next = null;
    let progress = 1;
    if (level < 26) {
      const lo = fractionForLevel(level);
      const hi = fractionForLevel(level + 1);
      next = hi * refKg;
      progress = Math.max(0, Math.min(1, (frac - lo) / (hi - lo)));
    }
    out[g] = { level, frac, e1rm: e, next, progress };
  });
  return out;
}

function overallLevel(ranks) {
  const withData = Object.values(ranks).filter((r) => r.level >= 0);
  if (!withData.length) return { level: -1, count: 0 };
  const mean = withData.reduce((a, r) => a + r.frac, 0) / withData.length;
  return { level: levelFromFraction(mean), count: withData.length };
}

// Insignia (escudo) de cada nivel, dibujada con formas sencillas. lit = cuántas marcas se iluminan (1..3).
function badgeSvg(tier, lit, size) {
  const col = TIERS[tier].color;
  const light = mixColor(col, 0.45);
  const dark = mixColor(col, -0.35);
  const id = 'bg' + tier + '_' + Math.random().toString(36).slice(2, 7);
  const SH = 'M24,3 L42,9 V24 C42,35 34,43 24,46 C14,43 6,35 6,24 V9 Z';
  const star = (cx, cy, r) => {
    let p = '';
    for (let i = 0; i < 10; i++) {
      const rad = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      p += (i ? 'L' : 'M') + (cx + rr * Math.cos(rad)).toFixed(1) + ',' + (cy + rr * Math.sin(rad)).toFixed(1);
    }
    return p + 'Z';
  };
  const deco = [
    `<path d="M24,5 L43,40 H5 Z" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M24,17 L33,34 H15 Z" fill="${dark}" fill-opacity=".45"/>`,
    `<path d="${SH}" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M24,10 L36,14 V24 C36,31 31,37 24,40 C17,37 12,31 12,24 V14 Z" fill="none" stroke="${light}" stroke-width="2"/>`,
    `<path d="${SH}" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M10,18 L24,26 L38,18 V25 L24,33 L10,25 Z" fill="${light}" fill-opacity=".85"/>`,
    `<path d="${SH}" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="${star(24, 25, 11)}" fill="${light}" stroke="${dark}" stroke-width="1"/>`,
    `<path d="${SH}" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M24,12 L35,25 L24,38 L13,25 Z" fill="${light}" stroke="${dark}" stroke-width="1.2"/>`,
    `<path d="M24,3 L42,13 V33 L24,45 L6,33 V13 Z" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M24,10 L35,16 V30 L24,38 L13,30 V16 Z" fill="${light}" fill-opacity=".8"/><path d="M13,16 L24,23 L35,16 M24,23 V38" fill="none" stroke="${dark}" stroke-width="1"/>`,
    `<path d="M12,9 H36 L45,20 L24,45 L3,20 Z" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M3,20 H45 M12,9 L18,20 L24,45 L30,20 L36,9 M18,20 L24,9 L30,20" fill="none" stroke="${light}" stroke-width="1.2"/>`,
    `<path d="M6,12 C-3,13 -3,27 7,31 L11,22 Z M42,12 C51,13 51,27 41,31 L37,22 Z" fill="${dark}"/><path d="${SH}" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="${star(24, 25, 11)}" fill="${light}" stroke="${dark}" stroke-width="1"/>`,
    `<path d="M10,13 L15,4 L24,11 L33,4 L38,13 Z" fill="${light}" stroke="${dark}" stroke-width="1.5" stroke-linejoin="round"/><path d="M24,10 L41,15 V26 C41,35 33,42 24,45 C15,42 7,35 7,26 V15 Z" fill="url(#${id})" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/><path d="M24,18 C31,24 30,33 24,37 C18,33 17,24 24,18 Z" fill="${light}" stroke="${dark}" stroke-width="1"/>`,
  ][tier];
  const pips = [0, 1, 2].map((i) => `<circle cx="${17 + i * 7}" cy="52" r="2.4" fill="${i < lit ? '#fff' : 'rgba(255,255,255,.22)'}"/>`).join('');
  const h = Math.round(size * 56 / 48);
  return `<svg class="badge" width="${size}" height="${h}" viewBox="-6 0 60 56" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${col}"/></linearGradient></defs>${deco}${pips}</svg>`;
}
function levelBadge(level, size) {
  const p = levelParts(level);
  return badgeSvg(p.tier, p.sub + 1, size);
}

// Figura sencilla: silueta gris clara con los músculos como zonas de color separadas por líneas blancas.
// Cada forma está dibujada solo para el lado izquierdo y se refleja para el derecho.
const HAND = 'M-6,-9 L6,-9 L6,0 L-6,0 Z M-6,0 C-7,8 -7.5,18 -7,26 C-6.8,31 -5.5,33 -4.5,32 C-3.8,34 -2.5,35 -2,33 C-1.5,36 0.2,37 0.8,34 C1.5,36.5 3.2,36 3.4,33 C4.4,34 6,32 6,28 C6.8,20 7,8 6,0 Z M6,5 C9.5,9 11.5,15 11,20 C10.5,23 8.5,22.5 8,19 C7.5,15 6.5,11 5.5,9 Z';
const FOOT = 'M-8,0 L8,0 C9,8 11,15 11,21 C11.5,24 11,26 9.5,27 C9,30 6.5,30 6,27.5 C5.5,30.5 3,30.5 2.5,28 C2,30.5 -0.5,30.5 -1,28 C-1.5,30.5 -4,30 -4.5,27.5 C-5.5,29.5 -8,28.5 -8.5,26 C-10.5,25 -11,23 -11,20 C-11,14 -9,8 -8,0 Z';
const HEAD = 'M100,7 C111,7 117,15 117,27 C117,35 115,41 112,46 C109,53 105,57 100,58 Z M116.5,26 C120.5,25 121,34 117.5,36 Z';
const NECK = 'M100,50 L90,49 C90,60 88,68 84,74 L100,80 Z';
const FIG_M = {
  torso: 'M100,66 L86,68 C66,72 46,80 38,94 C36,108 44,122 54,134 C62,150 70,162 71,178 C71,194 66,208 62,224 L100,232 Z',
  arm: 'M42,88 C30,88 22,98 20,114 C18,136 18,156 18,176 C16,192 12,206 13,222 C14,234 16,240 18,246 L29,248 C32,232 40,210 43,192 C44,176 48,156 53,138 C55,122 52,102 42,88 Z',
  leg: 'M100,224 L64,218 C57,236 50,262 51,290 C52,310 57,326 59,338 C57,352 53,366 55,380 C57,394 60,404 63,418 L80,418 C83,404 88,392 89,378 C90,362 88,348 87,338 C89,322 93,302 96,278 L100,250 Z',
  hand: 'translate(23.5 246) rotate(6) scale(1.25)',
  foot: 'translate(71.5 418)',
};
const FIG_F = {
  torso: 'M100,68 L88,70 C72,74 54,80 47,90 C45,104 51,116 58,128 C64,140 73,152 74,166 C74,180 67,194 61,208 C57,218 57,228 59,238 L100,240 Z',
  arm: 'M47,90 C39,90 33,98 31,112 C29,134 29,154 29,174 C28,194 25,214 26,230 C26,238 27,242 28,246 L38,248 C41,232 46,210 48,192 C50,176 52,156 55,140 C56,124 53,104 47,90 Z',
  leg: 'M100,236 L60,232 C54,248 51,272 52,296 C53,312 57,326 59,338 C58,352 55,366 57,380 C59,394 62,404 64,418 L80,418 C82,404 87,392 88,378 C89,362 88,348 87,338 C89,322 93,302 96,278 L100,254 Z',
  hand: 'translate(33 247) rotate(5) scale(1.15)',
  foot: 'translate(72 418) scale(.95)',
};
// Zonas de color (se recortan con la silueta, por eso pueden ser generosas).
const SHOULDER = 'M46,82 C30,80 16,94 16,112 C16,128 26,138 42,136 C54,132 56,114 56,100 C56,90 52,84 46,82 Z';
const ARM_UP = 'M32,128 C46,126 54,146 50,164 C46,182 26,184 21,166 C17,148 22,130 32,128 Z';
const ARM_LOW = 'M26,186 C38,186 42,200 40,220 C37,238 31,250 23,254 C13,250 15,230 17,212 C19,196 21,186 26,186 Z';
const CALF_FRONT = 'M68,342 C85,342 90,372 83,394 C80,410 62,412 58,396 C54,378 55,348 68,342 Z';
function absBlocks() {
  const rows = [[130, 15, 82], [148, 15, 82], [166, 15, 83], [184, 14, 86]];
  return rows.map(([y, h, xl]) => `M98.5,${y} L${xl + 5},${y} Q${xl},${y} ${xl},${y + 5} L${xl},${y + h - 5} Q${xl},${y + h} ${xl + 5},${y + h} L98.5,${y + h} Z`);
}
const FRONT = {
  Hombros: [SHOULDER],
  Pecho: ['M99,82 C88,76 68,78 52,86 C44,96 46,112 54,122 C68,134 88,134 99,128 Z'],
  Core: [...absBlocks(), 'M78,130 C70,136 66,152 67,172 C67,188 65,200 63,210 L78,200 C76,180 76,150 78,130 Z'],
  'Bíceps': [ARM_UP],
  'Antebrazo y agarre': [ARM_LOW],
  'Cuádriceps': ['M98,236 C86,240 74,252 68,272 C64,290 62,314 66,334 C74,338 86,338 92,332 C97,312 99,290 99,262 Z', 'M62,242 C52,262 48,288 50,314 C51,324 56,330 62,334 C61,312 62,290 68,268 C68,256 66,246 62,242 Z'],
  'Gemelos y tobillo': [CALF_FRONT],
};
const FRONT_DETAIL = 'M99,80 C92,78 84,78 74,83 M99.5,166 L99.5,171';
const BACK_DETAIL = 'M100,64 L100,204 M62,96 C72,92 82,100 85,114 C76,124 66,120 62,96';
const FACE = 'M91,28 L96,28 M95,43 L100,44 M100,31 L100,37';
const HAIR_FRONT = 'M100,6 C112,6 118,14 118,23 C112,17 106,15 100,16 Z';
const HAIR_BACK = 'M100,6 C113,6 119,15 118,28 C118,33 117,36 115,39 C112,31 106,27 100,27 Z';
function detailLayer(back) {
  const detail = back ? BACK_DETAIL : FRONT_DETAIL;
  return `<g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.1" stroke-linecap="round" pointer-events="none">${mirrorP(detail)}</g>`
    + `<g fill="#232A34" stroke="none" pointer-events="none">${mirrorP(back ? HAIR_BACK : HAIR_FRONT)}</g>`
    + (back ? '' : `<g fill="none" stroke="#2A323E" stroke-width="1.4" stroke-linecap="round" pointer-events="none">${mirrorP(FACE)}</g>`);
}
const ARM_ZONES = ['Hombros', 'Bíceps', 'Tríceps', 'Antebrazo y agarre'];
const FRONT_BASE = ['M98,62 L86,68 C66,72 48,80 42,90 C62,88 86,80 98,76 Z'];
const BACK = {
  Hombros: [SHOULDER],
  Espalda: ['M50,100 C46,120 52,138 62,156 C70,170 80,182 90,188 L99,188 L99,152 C82,138 62,122 50,100 Z', 'M54,92 C48,100 50,110 56,116 C66,114 74,108 80,100 C72,94 62,90 54,92 Z', 'M99,58 L86,64 C66,70 46,80 40,92 C52,108 80,126 99,152 Z'],
  'Tríceps': [ARM_UP],
  'Antebrazo y agarre': [ARM_LOW],
  'Glúteos': ['M99,198 C86,192 60,196 52,214 C50,234 68,252 88,252 C96,252 99,246 99,240 Z'],
  Isquiosurales: ['M99,252 C86,254 70,264 62,286 C58,306 60,326 64,340 L96,340 L99,292 Z'],
  'Gemelos y tobillo': ['M84,344 C92,354 92,380 85,398 C78,402 72,398 72,384 C72,366 76,352 84,344 Z', 'M62,344 C54,358 54,380 61,398 C66,404 72,398 72,384 C72,366 68,352 62,344 Z'],
};
const BACK_BASE = ['M99,152 L90,154 C84,168 84,182 90,196 L99,198 Z'];

function figureSvg(ranks, sex) {
  const F = sex === 'mujer' ? FIG_F : FIG_M;
  const color = (g) => (ranks[g] && ranks[g].level >= 0 ? levelColor(ranks[g].level) : NO_DATA);
  const mirror = (d, attrs, t) => `<path d="${d}" ${t ? 'transform="' + t + '"' : ''} ${attrs || ''}/><path d="${d}" transform="translate(200 0) scale(-1 1) ${t || ''}" ${attrs || ''}/>`;
  const mirrorAll = (list, attrs, t) => list.map((d) => mirror(d, attrs, t)).join('');
  const shapes = (attrs) => mirrorAll([HEAD, NECK, F.torso, F.arm, F.leg], attrs) + mirror(HAND, attrs, F.hand) + mirror(FOOT, attrs, F.foot);
  const view = (zones, base, dx) => `
    <g transform="translate(${dx} 0)">
      <g fill="${NO_DATA}" stroke="none">${shapes()}</g>
      <g clip-path="url(#fclip)">
        <g class="base" fill="${NO_DATA}">${mirrorAll(base)}</g>
        ${zones === BACK ? '<g fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.1" stroke-linecap="round">' + mirrorAll([BACK_DETAIL]) + '</g>' : '<g fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.1" stroke-linecap="round">' + mirrorAll([FRONT_DETAIL]) + '</g>'}
        ${Object.keys(zones).map((g) => { const t = sex === 'mujer' && ARM_ZONES.includes(g) ? 'translate(15.9 0) scale(.72 1)' : ''; return `<g class="mz" data-g="${esc(g)}" fill="${color(g)}">${mirrorAll(zones[g], '', t)}${mirrorAll(zones[g], 'class="sh" fill="url(#fshine)"', t)}</g>`; }).join('')}
        ${zones === BACK ? '<g fill="#232A34">' + mirrorAll([HAIR_BACK]) + '</g>' : '<g fill="#232A34">' + mirrorAll([HAIR_FRONT]) + '</g><g fill="none" stroke="#3A424F" stroke-width="1.4" stroke-linecap="round">' + mirrorAll([FACE]) + '</g>'}
      </g>
    </g>`;
  return `<svg class="figure" viewBox="0 0 420 462" role="img" aria-label="Figura del cuerpo coloreada por nivel">
    <defs>
      <linearGradient id="fshine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
      <clipPath id="fclip">${shapes()}</clipPath>
    </defs>
    ${view(FRONT, FRONT_BASE, 0)}
    ${view(BACK, BACK_BASE, 220)}
  </svg>
  <div class="fig-labels"><span>Delante</span><span>Detrás</span></div>`;
}

function ranksHtml(ranks, sex) {
  const groups = Object.keys(ELITE);
  const ov = overallLevel(ranks);
  const hero = ov.level >= 0
    ? `<div class="hero rank-hero"><div class="hero-badge">${levelBadge(ov.level, 76)}</div><div><p class="eyebrow">Nivel general</p><h2 class="hero-title">${esc(levelName(ov.level))}</h2><p class="muted">Media de ${ov.count} ${ov.count === 1 ? 'músculo' : 'músculos'} con datos</p></div></div>`
    : `<div class="empty"><strong>Aún no tienes nivel</strong><p class="muted">Registra series con kilos y repeticiones y aquí aparecerá tu rango.</p></div>`;
  const legend = TIERS.map((t, i) => `<div class="leg-item">${badgeSvg(i, 3, 36)}<span>${esc(t.name)}</span></div>`).join('');
  const list = groups.map((g) => {
    const rk = ranks[g];
    if (rk.level < 0) {
      return `<div class="rank-row" data-g="${esc(g)}"><div class="rank-badge rb-empty"></div><div class="rank-main"><div class="rank-top"><strong>${esc(g)}</strong><span class="muted">Sin datos</span></div><div class="progress"><div style="width:0"></div></div></div></div>`;
    }
    const color = levelColor(rk.level);
    return `<div class="rank-row" data-g="${esc(g)}"><div class="rank-badge">${levelBadge(rk.level, 40)}</div><div class="rank-main"><div class="rank-top"><strong>${esc(g)}</strong><span style="color:${color}">${esc(levelName(rk.level))}</span></div>
      <div class="progress"><div style="width:${Math.round(rk.progress * 100)}%;background:${color}"></div></div></div></div>`;
  }).join('');
  return `${hero}
    <div class="card fig-card">${figureSvg(ranks, sex)}
      <p class="muted" id="rank-info">Toca un músculo para ver su detalle.</p></div>
    <section><h2 class="sec">Por músculo</h2><div class="list">${list}</div></section>
    <section><h2 class="sec">Todos los niveles</h2><div class="card"><div class="legend-grid">${legend}</div>
      <p class="muted">Cada nivel tiene 3 subniveles: el 3 es el más bajo y el 1 el más alto. Por ejemplo, Plata 3 → Plata 2 → Plata 1 → Oro 3.</p></div></section>
    <p class="muted">Nivel estimado con tu mejor serie de cada músculo (método Normal), tu peso corporal y tu sexo. Es una referencia aproximada de la beta.</p>`;
}

function bindRankInfo(container, ranks) {
  const show = (g) => {
    const rk = ranks[g];
    const info = container.querySelector('#rank-info');
    if (!rk || !info) return;
    if (rk.level < 0) { info.textContent = g + ': todavía sin datos. Registra series con kilos y repeticiones en ejercicios de este músculo.'; return; }
    let text = g + ': ' + levelName(rk.level) + ' · 1RM estimado ' + Math.round(rk.e1rm) + ' kg.';
    if (rk.next) text += ' Para ' + levelName(rk.level + 1) + ': ' + Math.round(rk.next) + ' kg.';
    else text += ' ¡Es el nivel máximo!';
    info.textContent = text;
  };
  container.addEventListener('click', (event) => {
    const t = event.target.closest('[data-g]');
    if (!t) return;
    container.querySelectorAll('.mz.sel').forEach((el) => el.classList.remove('sel'));
    container.querySelectorAll('.mz[data-g="' + t.dataset.g + '"]').forEach((el) => el.classList.add('sel'));
    show(t.dataset.g);
  });
}

async function fetchRanks(studentId, bw, sex) {
  const { data, error } = await db
    .from('set_logs')
    .select('weight, reps, plan_exercises(method, exercises(muscle_group, record_type, extra_load))')
    .eq('student_id', studentId)
    .limit(5000);
  if (error) throw error;
  return computeRanks(data, bw, sex);
}

async function renderRanks() {
  showNav('ranks');
  root.innerHTML = `<div class="top"><h1>Mis rangos</h1></div><div id="rk" class="stack"><p class="muted">Cargando…</p></div>`;
  const box = document.getElementById('rk');
  if (!me.body_weight || !me.sex) {
    box.innerHTML = `<div class="empty"><strong>Falta completar tu perfil</strong><p class="muted">Para calcular tu nivel necesito tu peso corporal y tu sexo.</p><button type="button" class="primary" id="go-profile">Completar perfil</button></div>`;
    document.getElementById('go-profile').addEventListener('click', renderProfile);
    return;
  }
  try {
    const ranks = await fetchRanks(me.id, Number(me.body_weight), me.sex);
    box.innerHTML = ranksHtml(ranks, me.sex);
    bindRankInfo(box, ranks);
  } catch (error) {
    box.innerHTML = '';
    box.insertAdjacentHTML('beforebegin', `<div class="msg error">No he podido calcular tus rangos. ${esc(friendlyError(error))}</div>`);
  }
}

async function renderProfile() {
  showNav('profile');
  root.innerHTML = `
    <div class="top"><h1>Mi perfil</h1></div>
    <form class="card" id="profile-form" novalidate>
      <label>Nombre<input type="text" id="p-name" value="${esc(me.name || '')}" autocomplete="name"></label>
      <label>Sexo
        <select id="p-sex">
          <option value="">Elige una opción</option>
          <option value="hombre" ${me.sex === 'hombre' ? 'selected' : ''}>Hombre</option>
          <option value="mujer" ${me.sex === 'mujer' ? 'selected' : ''}>Mujer</option>
        </select>
      </label>
      <label>Peso corporal (kg)<input type="text" id="p-weight" inputmode="decimal" value="${esc(me.body_weight ?? '')}" placeholder="Ej.: 72,5"></label>
      <p class="muted">Se usan solo para calcular tus rangos de fuerza. Tu entrenador también puede verlos.</p>
      <div id="p-msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="p-save">Guardar</button>
    </form>
    <button type="button" class="link" id="logout">Cerrar sesión</button>`;
  document.getElementById('logout').addEventListener('click', logout);
  document.getElementById('profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.getElementById('p-name').value.trim();
    const sex = document.getElementById('p-sex').value;
    const weight = numOrNull(document.getElementById('p-weight').value);
    if (!name) return showMessage('p-msg', 'Escribe tu nombre.');
    if (!sex) return showMessage('p-msg', 'Elige tu sexo.');
    if (weight === null || weight < 30 || weight > 300) return showMessage('p-msg', 'Escribe un peso corporal entre 30 y 300 kg.');
    const button = document.getElementById('p-save');
    setBusy(button, true, 'Guardando…');
    const { error } = await db.from('profiles').update({ name, sex, body_weight: weight }).eq('id', me.id);
    setBusy(button, false, 'Guardar');
    if (error) return showMessage('p-msg', friendlyError(error) + ' (¿has ejecutado el archivo perfil-rangos.sql en Supabase?)');
    me = { ...me, name, sex, body_weight: weight };
    showMessage('p-msg', 'Perfil guardado ✓', 'ok');
  });
}

// ---------- resultados (entrenador) ----------

function sessionScore(type, sets) {
  // Un número por sesión para comparar: mejor 1RM estimado, mejor tiempo, mejor marca o mejores repeticiones.
  const vals = sets.map((l) => {
    if (type === 'kg_reps') return l.weight && l.reps ? l.weight * (1 + l.reps / 30) : (l.reps || 0);
    if (type === 'tiempo') return l.seconds || 0;
    if (type === 'distancia' || type === 'altura') return l.weight || 0;
    return l.reps || 0;
  });
  return vals.length ? Math.max(...vals) : 0;
}

function trendOf(type, sessions) {
  if (!sessions.length) return { cls: '', text: 'Sin datos' };
  if (sessions.length === 1) return { cls: '', text: 'Primera sesión' };
  const last = sessionScore(type, sessions[0].sets);
  const before = sessionScore(type, sessions[1].sets);
  if (!before) return { cls: '', text: 'Sin comparación' };
  const pct = Math.round(((last - before) / before) * 100);
  if (pct > 0) return { cls: 'up', text: '▲ +' + pct + '%' };
  if (pct < 0) return { cls: 'down', text: '▼ ' + pct + '%' };
  return { cls: '', text: '= Igual' };
}

async function renderResults(studentId, studentName) {
  hideNav();
  root.innerHTML = `
    <div class="top">
      <h1>${esc(studentName)}</h1>
      <button type="button" class="back" id="back" aria-label="Volver">←</button>
    </div>
    <div id="r-msg" class="msg hidden"></div>
    <section><h2 class="sec">Rangos</h2><div id="r-ranks" class="stack"><p class="muted">Cargando…</p></div></section>
    <h2 class="sec" style="margin:0">Resultados por ejercicio</h2>
    <div id="r-list"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', start);

  (async () => {
    const box = document.getElementById('r-ranks');
    const { data: sp } = await db.from('profiles').select('id, name, body_weight, sex').eq('id', studentId).maybeSingle();
    if (!sp || !sp.body_weight || !sp.sex) {
      box.innerHTML = '<p class="muted">Este alumno aún no ha completado su peso y sexo en su perfil, así que no puedo calcular rangos.</p>';
      return;
    }
    try {
      const ranks = await fetchRanks(studentId, Number(sp.body_weight), sp.sex);
      box.innerHTML = ranksHtml(ranks, sp.sex);
      bindRankInfo(box, ranks);
    } catch (error) {
      box.innerHTML = '<p class="muted">No he podido calcular los rangos. ' + esc(friendlyError(error)) + '</p>';
    }
  })();

  const { data: plans, error } = await db
    .from('plans')
    .select('id, name, created_at, plan_days(id, position, title, plan_exercises(id, position, method, sets, reps, exercises(name, record_type)))')
    .eq('student_id', studentId)
    .eq('coach_id', me.id)
    .order('created_at', { ascending: false });
  const list = document.getElementById('r-list');
  if (error) { list.innerHTML = ''; return showMessage('r-msg', 'No he podido cargar los planes. ' + friendlyError(error)); }
  if (!plans.length) { list.innerHTML = '<p class="muted">Este alumno todavía no tiene planes. Crea uno desde el inicio con Nuevo plan.</p>'; return; }

  const ids = plans.flatMap((p) => p.plan_days.flatMap((d) => d.plan_exercises.map((e) => e.id)));
  const [logRes, noteRes] = await Promise.all([
    db.from('set_logs').select('plan_exercise_id, performed_on, set_number, weight, reps, seconds').in('plan_exercise_id', ids).eq('student_id', studentId).order('performed_on', { ascending: false }),
    db.from('coach_notes').select('id, plan_exercise_id, body, created_at').eq('student_id', studentId).eq('coach_id', me.id).order('created_at', { ascending: false }),
  ]);
  if (logRes.error) showMessage('r-msg', 'No he podido cargar los registros. ' + friendlyError(logRes.error));
  if (noteRes.error) showMessage('r-msg', 'No he podido cargar las observaciones. ' + friendlyError(noteRes.error));

  const sessionsBy = {};
  (logRes.data || []).forEach((l) => {
    const arr = (sessionsBy[l.plan_exercise_id] = sessionsBy[l.plan_exercise_id] || []);
    let s = arr.find((x) => x.date === l.performed_on);
    if (!s) { s = { date: l.performed_on, sets: [] }; arr.push(s); }
    s.sets.push(l);
  });
  const notesBy = {};
  (noteRes.data || []).forEach((n) => { (notesBy[n.plan_exercise_id] = notesBy[n.plan_exercise_id] || []).push(n); });

  function noteHtml(n) {
    return `<p class="note-line"><span class="muted">${esc(shortDate(String(n.created_at).slice(0, 10)))}</span> ${esc(n.body)}</p>`;
  }

  list.innerHTML = plans.map((p) => {
    const days = [...p.plan_days].sort((a, b) => a.position - b.position);
    return `<h2 style="margin:16px 0 8px">${esc(p.name)}</h2>` + days.map((d) => {
      const exs = [...d.plan_exercises].sort((a, b) => a.position - b.position);
      return `<div class="card" style="margin-bottom:12px"><strong>Día ${esc(d.position)} · ${esc(d.title)}</strong>` + exs.map((e) => {
        const type = e.exercises.record_type;
        const sess = sessionsBy[e.id] || [];
        const t = trendOf(type, sess);
        const fmt = (s) => [...s.sets].sort((a, b) => a.set_number - b.set_number).map((x) => formatSet(type, x)).join(' · ');
        return `
          <div class="item r-ex" data-id="${esc(e.id)}">
            <div class="item-head"><strong>${esc(e.exercises.name)}</strong><span class="pill trend ${t.cls}">${esc(t.text)}</span></div>
            <p class="muted">Objetivo: ${esc(e.sets)} × ${esc(e.reps)}${e.method && e.method !== 'Normal' ? ' · ' + esc(e.method) : ''}</p>
            ${sess[0] ? `<p>${esc(shortDate(sess[0].date))}: ${esc(fmt(sess[0]))}</p>` : '<p class="muted">Aún no hay registros.</p>'}
            ${sess[1] ? `<p class="muted">${esc(shortDate(sess[1].date))}: ${esc(fmt(sess[1]))}</p>` : ''}
            <div class="notes">${(notesBy[e.id] || []).slice(0, 3).map(noteHtml).join('')}</div>
            <label>Observación<input type="text" class="note-in" placeholder="Ej.: sube peso la próxima semana"></label>
            <button type="button" class="secondary add-note">Guardar observación</button>
          </div>`;
      }).join('') + '</div>';
    }).join('');
  }).join('');

  list.addEventListener('click', async (event) => {
    const button = event.target.closest('.add-note');
    if (!button) return;
    const card = button.closest('.r-ex');
    const input = card.querySelector('.note-in');
    const body = input.value.trim();
    if (!body) return;
    setBusy(button, true, 'Guardando…');
    const { error: noteError } = await db.from('coach_notes').insert({ coach_id: me.id, student_id: studentId, plan_exercise_id: card.dataset.id, body });
    setBusy(button, false, 'Guardar observación');
    if (noteError) return showMessage('r-msg', friendlyError(noteError));
    card.querySelector('.notes').insertAdjacentHTML('afterbegin', noteHtml({ created_at: localDate(), body }));
    input.value = '';
  });
}

async function logout() {
  draft = null;
  me = null;
  await db.auth.signOut();
  renderAuth('login');
}

// ---------- arranque ----------

async function start() {
  const { data } = await db.auth.getSession();
  if (data.session) await renderHome(data.session.user);
  else renderAuth('login');
}

start();
