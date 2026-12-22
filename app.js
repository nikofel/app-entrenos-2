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
    : [['home', 'Entreno', 'dumbbell'], ['history', 'Historial', 'plans'], ['ranks', 'Rangos', 'rank'], ['library', 'Biblioteca', 'book'], ['profile', 'Perfil', 'user']];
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
    if (b.dataset.nav === 'history') renderHistory();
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
const THUMB = {
  'Pecho': { back: false }, 'Espalda': { back: true }, 'Hombros': { back: false }, 'Bíceps': { back: false },
  'Tríceps': { back: true }, 'Antebrazo y agarre': { back: false }, 'Core': { back: false }, 'Cuádriceps': { back: false },
  'Isquiosurales': { back: true }, 'Glúteos': { back: true }, 'Aductores': { back: false }, 'Cadera': { back: false },
  'Gemelos y tobillo': { back: true }, 'Piernas (general)': { back: false }, 'Movilidad y control': { back: false, all: true, tone: '#2DD4A7' },
  'Cuerpo completo': { back: false, all: true },
};
// Ejercicios de "Espalda" que trabajan sobre todo los dorsales; el resto cuenta como espalda alta.
const DORSAL_IDS = new Set(['E030', 'E031', 'E032', 'E033', 'E034', 'E035', 'E042', 'E043', 'E049', 'E050', 'E051', 'E052', 'E053', 'E054', 'E061', 'E276', 'E277', 'E509', 'E510', 'E511', 'E512', 'E513', 'E518', 'E524', 'E526', 'E527', 'E528', 'E625', 'E626']);
// Encogimientos y trabajo específico de trapecio.
const TRAP_IDS = new Set(['E062', 'E063', 'E529', 'E530', 'E531']);
function rankGroupsOf(ex) {
  const g = ex.muscle_group;
  if (g === 'Espalda') return [TRAP_IDS.has(ex.source_id) ? 'Trapecios' : DORSAL_IDS.has(ex.source_id) ? 'Dorsales' : 'Espalda alta'];
  if (g === 'Piernas (general)') return ['Cuádriceps', 'Glúteos'];
  return [g];
}
function expandMuscle(name) {
  if (name === 'Espalda') return ['Espalda alta', 'Dorsales', 'Trapecios'];
  if (name === 'Piernas (general)') return ['Cuádriceps', 'Glúteos', 'Isquiosurales'];
  return [name];
}

const BODY = {"M":{"front":{"w":312,"h":768,"groups":{"Cuádriceps":["M82.8 412.2Q82 412 81.1 415.1Q80.2 418.2 80.2 422.8Q80.2 427.2 79.8 428.2Q79.2 429.2 79.2 439.4Q79.2 449.5 79.8 450.5Q80.2 451.5 80.2 454.5Q80.2 457.5 80.8 458.5Q81.2 459.5 81.8 464Q82.2 468.5 83.8 473Q85.2 477.5 85.2 482.5Q85.2 487.5 85.6 488.1Q86 488.8 85.6 490Q85.2 491.2 85.2 494.9Q85.2 498.5 86.2 503Q87.2 507.5 87.2 511.5Q87.2 515.5 88 516Q88.8 516.5 90.5 514.4Q92.2 512.2 94 508Q95.8 503.8 97.5 501Q99.2 498.2 100.9 492.4Q102.5 486.5 102.5 483.4Q102.5 480.2 101.4 475.9Q100.2 471.5 97.5 465.2Q94.8 459 94.1 455.6Q93.5 452.2 90.5 444.8Q87.5 437.2 87.5 435.8Q87.5 434.2 86.5 431.2Q85.5 428.2 85.5 425.8Q85.5 423.2 84.5 419.8Q83.5 416.2 83.5 414.4Q83.5 412.5 82.8 412.2Z","M235.6 422.6Q234.8 419 234.1 419Q233.5 419 232.9 420.1Q232.2 421.2 232.2 423.8Q232.2 426.2 230.2 432.2Q228.2 438.2 227.8 441.2Q227.2 444.2 226.2 446.2Q225.2 448.2 224.1 453.1Q223 458 221.8 459.8Q220.5 461.5 219 465Q217.5 468.5 215.9 475.4Q214.2 482.2 214.2 486.4Q214.2 490.5 215.8 494.5Q217.2 498.5 217.4 499.9Q217.5 501.2 221.8 508.5Q226 515.8 226.8 515.5Q227.5 515.2 227.5 512.9Q227.5 510.5 228 509.5Q228.5 508.5 229 497.5Q229.5 486.5 230 485.5Q230.5 484.5 230.5 481Q230.5 477.5 231 476.5Q231.5 475.5 232 468.5Q232.5 461.5 233.1 459.1Q233.8 456.8 235.1 454.6Q236.5 452.5 236.5 439.4Q236.5 426.2 235.6 422.6Z","M215.4 353.6Q215 352.8 213.1 353.8Q211.2 354.8 208.4 357.6Q205.5 360.5 205.8 362.6Q206 364.8 202.8 369.6Q199.5 374.5 196 382.5Q192.5 390.5 192.4 392.4Q192.2 394.2 190.8 399.8Q189.2 405.2 189.2 407.2Q189.2 409.2 188.8 410.2Q188.2 411.2 188.2 421.4Q188.2 431.5 188.8 432.5Q189.2 433.5 189.2 436Q189.2 438.5 191.2 444.5Q193.2 450.5 193.2 452.1Q193.2 453.8 200.4 469.2Q207.5 484.8 208.1 484.8Q208.8 484.8 209.5 484Q210.2 483.2 213.5 474Q216.8 464.8 218.1 463.1Q219.5 461.5 219.5 459.5Q219.5 457.5 221.1 452.6Q222.8 447.8 224 446.9Q225.2 446 225.9 444.8Q226.5 443.5 226.1 442.4Q225.8 441.2 226.4 440.5Q227 439.8 226.9 436.8Q226.8 433.8 228.6 431.6Q230.5 429.5 229.6 428.5Q228.8 427.5 229.1 424Q229.5 420.5 230 419.6Q230.5 418.8 230.5 411.5Q230.5 404.2 230 403.2Q229.5 402.2 229.5 398.8Q229.5 395.2 229 394.2Q228.5 393.2 228.5 390.2Q228.5 387.2 228 386.2Q227.5 385.2 227 381.2Q226.5 377.2 225.4 373.4Q224.2 369.5 222.5 366.2Q220.8 363 220.5 361.8Q220.2 360.5 219.2 358.5Q218.2 356.5 217 355.5Q215.8 354.5 215.4 353.6Z","M101.6 356.6Q100.8 356.5 99.6 357.5Q98.5 358.5 96.5 362.5Q94.5 366.5 91.9 374.4Q89.2 382.2 88.8 387.2Q88.2 392.2 87.8 393.2Q87.2 394.2 87.2 397.2Q87.2 400.2 86.8 401.2Q86.2 402.2 86.2 413.4Q86.2 424.5 86.6 425.1Q87 425.8 86.9 427Q86.8 428.2 87.4 429.1Q88 430 88.1 433.2Q88.2 436.5 91.1 443.6Q94 450.8 94.8 454.5Q95.5 458.2 98.2 464.5Q101 470.8 101.8 474.5Q102.5 478.2 104.5 481.1Q106.5 484 107.2 484.1Q108 484.2 108.6 483.8Q109.2 483.2 110.4 480.4Q111.5 477.5 112 477.1Q112.5 476.8 112.9 477.2Q113.2 477.8 111.8 483Q110.2 488.2 110.2 494.9Q110.2 501.5 110.8 502.5Q111.2 503.5 111.2 505Q111.2 506.5 114.9 515.6Q118.5 524.8 119.1 524.8Q119.8 524.8 122.6 516.6Q125.5 508.5 126.5 504.5Q127.5 500.5 127.5 498.5Q127.5 496.5 128 495.5Q128.5 494.5 128.5 491.5Q128.5 488.5 129 487.5Q129.5 486.5 129.5 473.9Q129.5 461.2 129 460.2Q128.5 459.2 128.5 455.2Q128.5 451.2 128.1 450.6Q127.8 450 126.6 450.2Q125.5 450.5 124.8 453.2Q124 456 121.6 460.5Q119.2 465 119.1 466Q119 467 118.1 467.8Q117.2 468.5 116.1 471Q115 473.5 114.4 473.4Q113.8 473.2 118.1 463.5Q122.5 453.8 123 451.1Q123.5 448.5 125 444.5Q126.5 440.5 126.5 438.5Q126.5 436.5 127.5 432.5Q128.5 428.5 128.5 420.4Q128.5 412.2 128 411.2Q127.5 410.2 127 404.8Q126.5 399.2 124.4 392.9Q122.2 386.5 117.8 378Q113.2 369.5 110.2 365.5Q107.2 361.5 104.9 359.1Q102.5 356.8 101.6 356.6Z","M189.8 449.2Q189 449 188.6 449.6Q188.2 450.2 188.2 453.2Q188.2 456.2 187.8 457.2Q187.2 458.2 187.2 462.2Q187.2 466.2 186.8 467.2Q186.2 468.2 186.2 475.9Q186.2 483.5 186.8 484.5Q187.2 485.5 187.2 489Q187.2 492.5 190.2 504Q193.2 515.5 194.8 519.9Q196.2 524.2 197 524.5Q197.8 524.8 201.1 516.1Q204.5 507.5 205 505.5Q205.5 503.5 205.5 500.5Q205.5 497.5 206 496.4Q206.5 495.2 206 494.2Q205.5 493.2 205.5 490.2Q205.5 487.2 204.4 483.4Q203.2 479.5 199 470.8Q194.8 462 192.6 455.8Q190.5 449.5 189.8 449.2Z","M236.4 463.2Q236.2 457 235.5 457.1Q234.8 457.2 234 459.8Q233.2 462.2 232.8 469.2Q232.2 476.2 231.8 477.2Q231.2 478.2 231.2 481.8Q231.2 485.2 230.8 486.2Q230.2 487.2 230.4 490.5Q230.5 493.8 231.1 493.8Q231.8 493.8 232.1 493.1Q232.5 492.5 232.5 490.5Q232.5 488.5 233.5 485.5Q234.5 482.5 234.5 480Q234.5 477.5 235.5 473.5Q236.5 469.5 236.4 463.2Z","M80.1 465Q79.5 465 79.4 469.8Q79.2 474.5 79.8 475.5Q80.2 476.5 80.8 481.5Q81.2 486.5 82 489Q82.8 491.5 83.5 491.6Q84.2 491.8 84.4 485Q84.5 478.2 83.5 475.8Q82.5 473.2 82 469.8Q81.5 466.2 81.1 465.6Q80.8 465 80.1 465Z","M108 507.5Q105.2 499 104.4 499.2Q103.5 499.5 100.2 506.2Q97 513 93.2 518.8Q89.5 524.5 87.9 528.9Q86.2 533.2 86.4 535.1Q86.5 537 88.2 538.4Q90 539.8 91.2 539.2Q92.5 538.8 93.5 540.9Q94.5 543 95.5 543.9Q96.5 544.8 97.1 544.8Q97.8 544.8 98.4 543.6Q99 542.5 98.4 541.4Q97.8 540.2 100.8 538.9Q103.8 537.5 104.8 537.6Q105.8 537.8 106.4 538.6Q107 539.5 110.2 539.1Q113.5 538.8 113.8 539.1Q114 539.5 112.8 540.6Q111.5 541.8 112.9 542.4Q114.2 543 115.2 542.1Q116.2 541.2 116.4 539.4Q116.5 537.5 117 536.5Q117.5 535.5 116.9 532Q116.2 528.5 113.5 522.2Q110.8 516 108 507.5Z","M215.8 507Q211.8 499 211 499.2Q210.2 499.5 208.1 506.8Q206 514 204.8 516.2Q203.5 518.5 202.2 522.2Q201 526 200.2 526.8Q199.5 527.5 198.9 529.9Q198.2 532.2 198.4 536.2Q198.5 540.2 199.4 540.9Q200.2 541.5 203.2 541Q206.2 540.5 206.6 540.9Q207 541.2 206.9 542.2Q206.8 543.2 208 543.9Q209.2 544.5 210.1 544.4Q211 544.2 212 543Q213 541.8 214.1 542.4Q215.2 543 217.1 541.9Q219 540.8 220.2 540.6Q221.5 540.5 223.8 539.1Q226 537.8 227.2 537.5Q228.5 537.2 228.5 534.8Q228.5 532.2 228 531.2Q227.5 530.2 227.4 528.4Q227.2 526.5 223.5 520.8Q219.8 515 215.8 507Z"],"Pecho":["M207.9 133.9Q206.8 133.2 202.5 133.2Q198.2 133.2 195.2 134.2Q192.2 135.2 189.8 135.2Q187.2 135.2 180.8 136.8Q174.2 138.2 170.8 140Q167.2 141.8 165.4 143.6Q163.5 145.5 162.4 149.4Q161.2 153.2 161.2 174.4Q161.2 195.5 161.9 197.4Q162.5 199.2 165.4 201.6Q168.2 204 171.2 205.2Q174.2 206.5 180.8 208Q187.2 209.5 192.9 209.5Q198.5 209.5 199.5 209Q200.5 208.5 202 208.5Q203.5 208.5 208 206.2Q212.5 204 217.4 199.6Q222.2 195.2 225.2 190.8Q228.2 186.2 231.5 180Q234.8 173.8 236.5 172.9Q238.2 172 238.2 171.4Q238.2 170.8 233.5 166.4Q228.8 162 224.8 157Q220.8 152 217 145.8Q213.2 139.5 211.1 137Q209 134.5 207.9 133.9Z","M112.8 134Q111.2 134.8 107.4 138.1Q103.5 141.5 98.8 148.8Q94 156 87.2 163.2Q80.5 170.5 80.5 171.4Q80.5 172.2 82.2 174Q84 175.8 86.8 181Q89.5 186.2 93 191.1Q96.5 196 98.2 197.4Q100 198.8 100.6 199.9Q101.2 201 106.8 204.2Q112.2 207.5 115.8 208.5Q119.2 209.5 125.4 209.5Q131.5 209.5 132.5 209Q133.5 208.5 137.5 208Q141.5 207.5 147 205.2Q152.5 203 154.4 201.1Q156.2 199.2 157.4 195.9Q158.5 192.5 158.5 185.9Q158.5 179.2 158 178.2Q157.5 177.2 157.5 164.2Q157.5 151.2 156.9 149.4Q156.2 147.5 153.9 144.6Q151.5 141.8 147.5 140Q143.5 138.2 140.5 137.8Q137.5 137.2 135 136.2Q132.5 135.2 130 135.2Q127.5 135.2 124.5 134.2Q121.5 133.2 117.9 133.2Q114.2 133.2 112.8 134Z"],"Hombros":["M106.2 130.1Q106 129.5 100.8 127.4Q95.5 125.2 89.4 125.2Q83.2 125.2 79.8 126.2Q76.2 127.2 73.8 128.5Q71.2 129.8 65.9 134.1Q60.5 138.5 58.5 141.5Q56.5 144.5 55 148Q53.5 151.5 51.9 158.9Q50.2 166.2 50.8 167.9Q51.2 169.5 51.2 174Q51.2 178.5 52.6 182.1Q54 185.8 54.9 185.8Q55.8 185.8 59.2 182.8Q62.8 179.8 64.6 178.9Q66.5 178 69.1 175.4Q71.8 172.8 75.1 170.4Q78.5 168 82.4 164.1Q86.2 160.2 93.2 150.8Q100.2 141.2 103.4 136Q106.5 130.8 106.2 130.1Z","M218 127.4Q212.8 129.5 212.5 130.6Q212.2 131.8 213.9 135Q215.5 138.2 219 143.8Q222.5 149.2 226 153.8Q229.5 158.2 237.9 166.1Q246.2 174 253.2 179.5Q260.2 185 262.2 185.9Q264.2 186.8 265.9 181.6Q267.5 176.5 267.5 168.9Q267.5 161.2 265.9 155.4Q264.2 149.5 261.8 145Q259.2 140.5 255.4 136.6Q251.5 132.8 247.5 130.2Q243.5 127.8 241.5 127Q239.5 126.2 238 126.2Q236.5 126.2 235.5 125.8Q234.5 125.2 228.9 125.2Q223.2 125.2 218 127.4Z","M250.1 178.5Q248.2 177.5 248.1 178.1Q248 178.8 254 186.8Q260 194.8 260.1 196.2Q260.2 197.8 261.6 197.5Q263 197.2 263.6 193Q264.2 188.8 263 188.4Q261.8 188 257.8 185Q253.8 182 252.9 180.8Q252 179.5 250.1 178.5Z"],"Antebrazo y agarre":["M42.4 261.6Q40.2 253 39.6 253Q39 253 38.2 253.8Q37.5 254.5 34 260Q30.5 265.5 27.4 272.9Q24.2 280.2 22.8 286.8Q21.2 293.2 21.2 295.2Q21.2 297.2 20.8 298.2Q20.2 299.2 20.2 302.8Q20.2 306.2 19.2 310.8Q18.2 315.2 18.2 319.8Q18.2 324.2 17.8 325.2Q17.2 326.2 16.8 331.2Q16.2 336.2 13.8 346.2Q11.2 356.2 11.8 357.4Q12.2 358.5 14.8 358.2Q17.2 358 18.9 354.2Q20.5 350.5 20.5 348.5Q20.5 346.5 24.4 336.9Q28.2 327.2 29 324Q29.8 320.8 31.2 317.8Q32.8 314.8 33.5 314Q34.2 313.2 36 309.5Q37.8 305.8 39.5 304Q41.2 302.2 45 296Q48.8 289.8 51.5 286.5Q54.2 283.2 58.2 277.2Q62.2 271.2 62.9 269.4Q63.5 267.5 63.5 265.5Q63.5 263.5 62.8 263.2Q62 263 60 265.5Q58 268 57.1 268.4Q56.2 268.8 50.9 273.6Q45.5 278.5 44.9 279.8Q44.2 281 43.9 280.5Q43.5 280 43.5 278.2Q43.5 276.5 44 275.5Q44.5 274.5 44.5 272.4Q44.5 270.2 42.4 261.6Z","M278.4 254.2Q277.5 254 276.9 255.1Q276.2 256.2 276.1 258.1Q276 260 274.6 262.6Q273.2 265.2 273.8 268.1Q274.2 271 274.2 276.8Q274.2 282.5 274.8 283.5Q275.2 284.5 275.8 290Q276.2 295.5 278.1 300.1Q280 304.8 279.8 306.5Q279.5 308.2 281.2 310.5Q283 312.8 283.8 316Q284.5 319.2 287.2 325.5Q290 331.8 291.6 339.1Q293.2 346.5 294.9 351.4Q296.5 356.2 297.4 357.6Q298.2 359 300.2 359.2Q302.2 359.5 302.6 359.1Q303 358.8 302.8 356Q302.5 353.2 302 352.2Q301.5 351.2 301.5 348.8Q301.5 346.2 301 345.2Q300.5 344.2 300 338.8Q299.5 333.2 299 332.2Q298.5 331.2 298.5 327.2Q298.5 323.2 298 322.2Q297.5 321.2 297.5 317.2Q297.5 313.2 297 312.2Q296.5 311.2 296.5 306.8Q296.5 302.2 296 301.2Q295.5 300.2 295.5 297.2Q295.5 294.2 295 293.2Q294.5 292.2 294 287.8Q293.5 283.2 292.4 279.4Q291.2 275.5 288.8 270.5Q286.2 265.5 283.5 261.8Q280.8 258 280 256.2Q279.2 254.5 278.4 254.2Z","M62.4 279.2Q62.2 275 61.6 275Q61 275 60.2 275.8Q59.5 276.5 57.2 280.2Q55 284 52.2 287.2Q49.5 290.5 45.8 296.8Q42 303 40.2 304.8Q38.5 306.5 36 311.5Q33.5 316.5 27.9 330.9Q22.2 345.2 20.8 352Q19.2 358.8 20.5 359.5Q21.8 360.2 23 359.8Q24.2 359.2 26 354Q27.8 348.8 30.8 343.2Q33.8 337.8 44 322.5Q54.2 307.2 56.2 303.2Q58.2 299.2 60.4 291.4Q62.5 283.5 62.4 279.2Z","M256.4 275.2Q255.5 275 255.4 281.2Q255.2 287.5 256.9 292.9Q258.5 298.2 261.5 304.2Q264.5 310.2 271.8 321.5Q279 332.8 283 341.2Q287 349.8 288.8 354.9Q290.5 360 291.5 360.2Q292.5 360.5 294 359.5Q295.5 358.5 295 357.4Q294.5 356.2 294.5 354.2Q294.5 352.2 290.5 340.8Q286.5 329.2 286.4 327.9Q286.2 326.5 283.2 319Q280.2 311.5 275.8 303.5Q271.2 295.5 267 290.2Q262.8 285 260 280.2Q257.2 275.5 256.4 275.2Z"],"Bíceps":["M255.4 263.2Q254.5 263 254.4 265.2Q254.2 267.5 255.4 270.4Q256.5 273.2 263 282.8Q269.5 292.2 270.8 293.5Q272 294.8 272.6 294.8Q273.2 294.8 273.4 292Q273.5 289.2 273 288.2Q272.5 287.2 272.5 284.8Q272.5 282.2 271.9 280.5Q271.2 278.8 268.5 276.9Q265.8 275 261.8 271Q257.8 267 257 265.2Q256.2 263.5 255.4 263.2Z","M79.8 176.1Q79.2 175.8 77.8 176.2Q76.2 176.8 72.4 180.6Q68.5 184.5 65.5 189Q62.5 193.5 60 198Q57.5 202.5 56.8 205.2Q56 208 55.1 209.5Q54.2 211 54.2 212.1Q54.2 213.2 53.2 215.6Q52.2 218 52.2 219.6Q52.2 221.2 51.4 223.1Q50.5 225 50 224.5Q49.5 224 49.5 222.2Q49.5 220.5 51 216.1Q52.5 211.8 53.5 205.6Q54.5 199.5 55 198.8Q55.5 198 57 197.4Q58.5 196.8 61 191.8Q63.5 186.8 63.6 185.6Q63.8 184.5 61.6 184.1Q59.5 183.8 56 186.8Q52.5 189.8 49.4 197Q46.2 204.2 44.8 210.8Q43.2 217.2 43.2 219.2Q43.2 221.2 42.8 222.2Q42.2 223.2 42.2 232.8Q42.2 242.2 41.8 243.4Q41.2 244.5 42.2 246Q43.2 247.5 43.2 249.5Q43.2 251.5 43.6 252.1Q44 252.8 44.6 252.8Q45.2 252.8 45.4 247.1Q45.5 241.5 46 240.5Q46.5 239.5 46.5 237.6Q46.5 235.8 47 235.2Q47.5 234.8 48.4 236.1Q49.2 237.5 49.2 243.5Q49.2 249.5 49.9 251.9Q50.5 254.2 51.5 256.2Q52.5 258.2 54.4 259.4Q56.2 260.5 58.4 259.8Q60.5 259 62.4 257.1Q64.2 255.2 69.2 247.8Q74.2 240.2 77.9 230.4Q81.5 220.5 82.5 216Q83.5 211.5 83.5 200.9Q83.5 190.2 83 189.2Q82.5 188.2 82 184.2Q81.5 180.2 80.9 178.4Q80.2 176.5 79.8 176.1Z","M239.4 176.2Q238.2 176.2 237.4 176.9Q236.5 177.5 235.9 179.4Q235.2 181.2 234.8 187.2Q234.2 193.2 233.8 194.2Q233.2 195.2 233.2 200.4Q233.2 205.5 233.8 206.5Q234.2 207.5 234.2 210Q234.2 212.5 235.2 217Q236.2 221.5 239.4 229.9Q242.5 238.2 246.5 245.2Q250.5 252.2 254.4 256.1Q258.2 260 260.9 260.2Q263.5 260.5 264.9 259.4Q266.2 258.2 267.4 254.9Q268.5 251.5 268.5 241.9Q268.5 232.2 266.5 223.8Q264.5 215.2 259.9 203.9Q255.2 192.5 253.2 189.5Q251.2 186.5 248.4 183.1Q245.5 179.8 243 178Q240.5 176.2 239.4 176.2Z","M265.8 191.1Q265 191 264.6 191.6Q264.2 192.2 264.5 199.9Q264.8 207.5 267.5 218Q270.2 228.5 271.2 236.5Q272.2 244.5 273 247Q273.8 249.5 274.5 249.6Q275.2 249.8 275.4 235.5Q275.5 221.2 275 220.2Q274.5 219.2 274.5 216.8Q274.5 214.2 271.9 205.4Q269.2 196.5 267.9 193.9Q266.5 191.2 265.8 191.1Z","M46.9 254.4Q45.2 253.8 44.8 254.1Q44.2 254.5 44.8 260Q45.2 265.5 46.1 266.6Q47 267.8 47.6 269.6Q48.2 271.5 49 271.6Q49.8 271.8 53.1 268Q56.5 264.2 54.1 263.1Q51.8 262 50.8 261Q49.8 260 49.1 257.5Q48.5 255 46.9 254.4Z","M271.1 258.6Q270.8 258 270.1 258Q269.5 258 268.2 259.5Q267 261 263.4 262.5Q259.8 264 262.6 268.1Q265.5 272.2 267.1 273.2Q268.8 274.2 269.6 273.9Q270.5 273.5 270.5 271.1Q270.5 268.8 271 267.1Q271.5 265.5 271.5 262.4Q271.5 259.2 271.1 258.6Z"],"Aductores":["M129.5 383.9Q125.8 380.2 125.2 380.2Q124.8 380.2 124.5 380.9Q124.2 381.5 125.6 384.6Q127 387.8 127.1 389.6Q127.2 391.5 128.2 394Q129.2 396.5 129.8 404Q130.2 411.5 130.8 412.5Q131.2 413.5 131.2 419.9Q131.2 426.2 130.8 427.2Q130.2 428.2 130.2 430.2Q130.2 432.2 129.2 436.2Q128.2 440.2 129.2 443.4Q130.2 446.5 130.2 449.9Q130.2 453.2 129.8 454.2Q129.2 455.2 129.2 456.9Q129.2 458.5 129.8 459.5Q130.2 460.5 130.2 473.9Q130.2 487.2 129.8 488.2Q129.2 489.2 129.2 492.2Q129.2 495.2 128.8 496.2Q128.2 497.2 128.2 499.2Q128.2 501.2 127.2 505.2Q126.2 509.2 123.2 517.6Q120.2 526 120.2 528.2Q120.2 530.5 120.6 531Q121 531.5 121.8 531.1Q122.5 530.8 123.4 529Q124.2 527.2 127.9 515.9Q131.5 504.5 131.5 502.5Q131.5 500.5 132.5 497.5Q133.5 494.5 133.5 492.5Q133.5 490.5 134.5 486.5Q135.5 482.5 135.5 479Q135.5 475.5 136 474.5Q136.5 473.5 136.5 471Q136.5 468.5 137 467.5Q137.5 466.5 137.5 464.5Q137.5 462.5 138 461.5Q138.5 460.5 138.5 458.5Q138.5 456.5 139 455.5Q139.5 454.5 141 443.5Q142.5 432.5 144 427Q145.5 421.5 145.5 419.5Q145.5 417.5 146.5 413.5Q147.5 409.5 147.4 408Q147.2 406.5 145.2 403Q143.2 399.5 138.5 394.2Q133.8 389 133.5 388.2Q133.2 387.5 129.5 383.9Z","M188.6 383Q188 383 181.8 389.8Q175.5 396.5 173 400Q170.5 403.5 169.9 404.9Q169.2 406.2 169.2 408.9Q169.2 411.5 169.8 412.5Q170.2 413.5 170.2 417Q170.2 420.5 170.8 421.5Q171.2 422.5 172.8 433.5Q174.2 444.5 175.8 451Q177.2 457.5 177.2 460.5Q177.2 463.5 177.8 464.5Q178.2 465.5 178.2 468.5Q178.2 471.5 179.2 475.5Q180.2 479.5 180.2 482Q180.2 484.5 180.8 485.5Q181.2 486.5 182.8 495.5Q184.2 504.5 186.4 512.9Q188.5 521.2 190.8 527Q193 532.8 193.6 532.8Q194.2 532.8 194.4 531.1Q194.5 529.5 195.2 527.9Q196 526.2 191.8 512.2Q187.5 498.2 187.5 496.8Q187.5 495.2 187 494.2Q186.5 493.2 186.5 489.8Q186.5 486.2 186 485.2Q185.5 484.2 185.5 478.2Q185.5 472.2 185 471.2Q184.5 470.2 184.5 468.4Q184.5 466.5 185.5 465.5Q186.5 464.5 186 461Q185.5 457.5 186.5 456.5Q187.5 455.5 187 452Q186.5 448.5 187 447.6Q187.5 446.8 187.5 442.5Q187.5 438.2 186.5 434.2Q185.5 430.2 185.5 422.8Q185.5 415.2 185 414.2Q184.5 413.2 184.5 409.9Q184.5 406.5 185 405.5Q185.5 404.5 186 399Q186.5 393.5 188 389Q189.5 384.5 189.4 383.8Q189.2 383 188.6 383Z"],"Gemelos y tobillo":["M115.4 559.1Q115.2 556 114.6 556Q114 556 112.2 558.2Q110.5 560.5 108 565Q105.5 569.5 103.4 576.4Q101.2 583.2 101.2 586.8Q101.2 590.2 100.8 591.2Q100.2 592.2 100.2 595.4Q100.2 598.5 100.8 599.5Q101.2 600.5 101.8 606Q102.2 611.5 103.9 616.4Q105.5 621.2 108 625.5Q110.5 629.8 111.4 629.5Q112.2 629.2 115.2 622.8Q118.2 616.2 119.4 611.4Q120.5 606.5 120.5 597.4Q120.5 588.2 120 587.2Q119.5 586.2 119.5 582.2Q119.5 578.2 117.5 570.2Q115.5 562.2 115.4 559.1Z","M201.4 559.2Q200.5 559 199.9 560.1Q199.2 561.2 199.2 564.2Q199.2 567.2 198.2 570.2Q197.2 573.2 196.8 577.8Q196.2 582.2 195.8 583.2Q195.2 584.2 195.2 586.8Q195.2 589.2 194.8 590.2Q194.2 591.2 194.2 600.4Q194.2 609.5 195.9 614.9Q197.5 620.2 200 625.1Q202.5 630 203.2 630.1Q204 630.2 207.8 623.4Q211.5 616.5 213 606.9Q214.5 597.2 214 596.2Q213.5 595.2 213.5 590.2Q213.5 585.2 212.4 580.9Q211.2 576.5 209.2 572Q207.2 567.5 205.5 565.2Q203.8 563 203 561.2Q202.2 559.5 201.4 559.2Z","M234 553.6Q232.8 552.8 232.5 553.8Q232.2 554.8 232.8 556.5Q233.2 558.2 231.2 564.2Q229.2 570.2 229.2 571.8Q229.2 573.2 228.8 574.2Q228.2 575.2 228.2 578.8Q228.2 582.2 227.8 583.2Q227.2 584.2 227.2 589.9Q227.2 595.5 227.8 596.5Q228.2 597.5 228.2 600.5Q228.2 603.5 228.8 604.5Q229.2 605.5 229.8 609.5Q230.2 613.5 231.9 617.9Q233.5 622.2 236 626.8Q238.5 631.2 240 633.2Q241.5 635.2 242.6 635.9Q243.8 636.5 244.5 635.9Q245.2 635.2 247.4 627.4Q249.5 619.5 249.5 617.5Q249.5 615.5 250 614.5Q250.5 613.5 250.5 606.4Q250.5 599.2 250 598.2Q249.5 597.2 249.5 594.8Q249.5 592.2 246.9 583.4Q244.2 574.5 239.8 564.5Q235.2 554.5 234 553.6Z","M81.6 558.8Q79.8 554.2 78.6 554.9Q77.5 555.5 76.2 559.8Q75 564 71.8 570.2Q68.5 576.5 66.4 584.9Q64.2 593.2 63.8 601.4Q63.2 609.5 63.8 610.5Q64.2 611.5 64.2 614.5Q64.2 617.5 64.8 618.5Q65.2 619.5 65.8 624Q66.2 628.5 67.9 632.6Q69.5 636.8 70.1 636.8Q70.8 636.8 73 634.5Q75.2 632.2 78.8 625.8Q82.2 619.2 83.9 613.9Q85.5 608.5 86 603Q86.5 597.5 87 596.5Q87.5 595.5 87.5 589.9Q87.5 584.2 87 583.2Q86.5 582.2 86.5 578.8Q86.5 575.2 85 569.2Q83.5 563.2 81.6 558.8Z","M211.2 559.5Q210.2 559.2 209.4 560.1Q208.5 561 211.2 566.4Q214 571.8 215.1 575.6Q216.2 579.5 216.2 581.5Q216.2 583.5 216.8 584.5Q217.2 585.5 217.2 591.9Q217.2 598.2 216.8 599.2Q216.2 600.2 216.2 603.8Q216.2 607.2 215.8 608.2Q215.2 609.2 215.2 610.8Q215.2 612.2 213.6 617.1Q212 622 210.5 625Q209 628 206.6 630.8Q204.2 633.5 206.8 640.5Q209.2 647.5 212.2 658Q215.2 668.5 215.2 670Q215.2 671.5 217.2 679Q219.2 686.5 219.2 689Q219.2 691.5 219.9 693.4Q220.5 695.2 221.8 695.8Q223 696.2 226.6 692.2Q230.2 688.2 232.8 682.8Q235.2 677.2 236.4 669.4Q237.5 661.5 240.2 651Q243 640.5 241.4 639.1Q239.8 637.8 236.8 633.9Q233.8 630 230.1 620.6Q226.5 611.2 226 606.8Q225.5 602.2 225 601.2Q224.5 600.2 224.5 594.8Q224.5 589.2 223.9 588Q223.2 586.8 221.9 585.5Q220.5 584.2 221 578.9Q221.5 573.5 223 567.5Q224.5 561.5 223.5 561.5Q222.5 561.5 221.4 564.2Q220.2 567 218.6 564.8Q217 562.5 216.4 562.5Q215.8 562.5 215 563.2Q214.2 564 213.2 561.9Q212.2 559.8 211.2 559.5Z","M95.1 566.8Q93 563.5 92.1 563.9Q91.2 564.2 92.2 570.8Q93.2 577.2 91.8 578.8Q90.2 580.2 90.8 581.4Q91.2 582.5 91.2 586.9Q91.2 591.2 90.8 592.2Q90.2 593.2 90.2 596.2Q90.2 599.2 89.8 600.2Q89.2 601.2 88.8 605.8Q88.2 610.2 87.1 614.1Q86 618 83.5 623.5Q81 629 79 632Q77 635 74.1 637.5Q71.2 640 71.2 642.2Q71.2 644.5 73.2 651.5Q75.2 658.5 76.2 666Q77.2 673.5 78.4 677.4Q79.5 681.2 82.5 686.8Q85.5 692.2 88.1 694.5Q90.8 696.8 91.5 696.8Q92.2 696.8 92.9 695.6Q93.5 694.5 93.5 692Q93.5 689.5 94 688.5Q94.5 687.5 95.5 681Q96.5 674.5 97.5 672Q98.5 669.5 99.5 664.5Q100.5 659.5 105 646.5Q109.5 633.5 109.4 632.5Q109.2 631.5 107 629.2Q104.8 627 102.8 622.5Q100.8 618 99.6 613.1Q98.5 608.2 98.5 605.8Q98.5 603.2 98 602.2Q97.5 601.2 97.5 591.9Q97.5 582.5 98 581.5Q98.5 580.5 98.5 578Q98.5 575.5 99 573.5Q99.5 571.5 100.9 568.4Q102.2 565.2 101 565.4Q99.8 565.5 98.5 567.8Q97.2 570 95.1 566.8Z"],"Trapecios":["M142.6 133.1Q143 132.8 141.9 130.9Q140.8 129 140.1 126.1Q139.5 123.2 137.5 118.2Q135.5 113.2 134.9 108.6Q134.2 104 133.6 104Q133 104 131 106Q129 108 118.6 113.4Q108.2 118.8 105.5 120.6Q102.8 122.5 103 123.2Q103.2 124 108.2 126.2Q113.2 128.5 117.2 129.5Q121.2 130.5 125.8 131Q130.2 131.5 131.2 132Q132.2 132.5 134.2 132.5Q136.2 132.5 137.2 133Q138.2 133.5 140.2 133.5Q142.2 133.5 142.6 133.1Z","M173.1 132.6Q172.8 133.8 173.6 134.1Q174.5 134.5 180.5 133Q186.5 131.5 189 131.5Q191.5 131.5 192.5 131Q193.5 130.5 197.5 130Q201.5 129.5 208 127Q214.5 124.5 215.2 123.5Q216 122.5 206.9 117.8Q197.8 113 192.8 110Q187.8 107 186.2 105.5Q184.8 104 184.1 104Q183.5 104 182.4 110.1Q181.2 116.2 179.6 121.1Q178 126 177 127.9Q176 129.8 174.8 130.6Q173.5 131.5 173.1 132.6Z"],"Core":["M227.8 196.6Q227 196 226 196Q225 196 219.9 201.5Q214.8 207 212.5 207.6Q210.2 208.2 206.5 210.4Q202.8 212.5 203.5 214Q204.2 215.5 204.2 222.4Q204.2 229.2 203.2 231.2Q202.2 233.2 202.2 237.2Q202.2 241.2 201.8 242.2Q201.2 243.2 201.4 244.2Q201.5 245.2 202.1 245.8Q202.8 246.2 208 244.1Q213.2 242 219.2 230.6Q225.2 219.2 226.9 214.9Q228.5 210.5 228.6 209Q228.8 207.5 228.6 202.4Q228.5 197.2 227.8 196.6Z","M94.4 198.1Q92.5 196.8 91.4 197.4Q90.2 198 90.2 202.6Q90.2 207.2 89.8 208.9Q89.2 210.5 90.9 215.4Q92.5 220.2 98 230.8Q103.5 241.2 104.8 242.2Q106 243.2 105.6 245.4Q105.2 247.5 106.2 250Q107.2 252.5 107.2 254.5Q107.2 256.5 108.2 260Q109.2 263.5 109.2 277.4Q109.2 291.2 108.8 292.2Q108.2 293.2 108.2 296.8Q108.2 300.2 107.8 301.2Q107.2 302.2 107.2 304.8Q107.2 307.2 106.2 311.4Q105.2 315.5 106.2 316.8Q107.2 318 110.8 319.8Q114.2 321.5 118.2 323Q122.2 324.5 123.4 324.5Q124.5 324.5 125 323.9Q125.5 323.2 124.5 319.8Q123.5 316.2 123 310.8Q122.5 305.2 121.5 301.2Q120.5 297.2 120.5 292.2Q120.5 287.2 119.5 282.8Q118.5 278.2 118.5 273.2Q118.5 268.2 117.5 265.8Q116.5 263.2 116.5 255.2Q116.5 247.2 116 246.2Q115.5 245.2 115 235.8Q114.5 226.2 113.5 224.2Q112.5 222.2 112.5 220.9Q112.5 219.5 113.4 217.9Q114.2 216.2 114.6 214.1Q115 212 113.6 211.4Q112.2 210.8 111 210.9Q109.8 211 108.2 210.5Q106.8 210 105.9 208.6Q105 207.2 104.1 207.1Q103.2 207 102.6 206.2Q102 205.5 100.4 204.8Q98.8 204 97.9 203.1Q97 202.2 96.6 200.9Q96.2 199.5 94.4 198.1Z","M211 246.9Q210.5 246.2 209.4 246.5Q208.2 246.8 204.9 249.6Q201.5 252.5 200.9 253.9Q200.2 255.2 200.2 258.2Q200.2 261.2 199.8 262.2Q199.2 263.2 199 267.2Q198.8 271.2 199 272.8Q199.2 274.2 198.8 275.2Q198.2 276.2 198.2 280.2Q198.2 284.2 197.8 285.2Q197.2 286.2 197.2 293.8Q197.2 301.2 196.8 302.2Q196.2 303.2 196.2 305.2Q196.2 307.2 195.2 309.8Q194.2 312.2 194.2 314.2Q194.2 316.2 193.4 317.4Q192.5 318.5 191.4 321.4Q190.2 324.2 190.8 324.9Q191.2 325.5 196.9 323.5Q202.5 321.5 206 319.8Q209.5 318 210 317.2Q210.5 316.5 210 309.9Q209.5 303.2 209 302.2Q208.5 301.2 208.5 297.2Q208.5 293.2 208 292.2Q207.5 291.2 207.5 277.9Q207.5 264.5 209.5 256Q211.5 247.5 211 246.9Z","M162.2 205.6Q161.5 205.8 161.6 216Q161.8 226.2 163.5 227.4Q165.2 228.5 168.8 228.5Q172.2 228.5 176.2 229.5Q180.2 230.5 186.8 233Q193.2 235.5 194.5 235.5Q195.8 235.5 196.5 234.9Q197.2 234.2 197.9 232.9Q198.5 231.5 199 226.9Q199.5 222.2 198.4 219.4Q197.2 216.5 195.9 215.1Q194.5 213.8 192 213.5Q189.5 213.2 188.5 212.8Q187.5 212.2 184.5 212.2Q181.5 212.2 175.6 210.6Q169.8 209 166.4 207.2Q163 205.5 162.2 205.6Z","M157.9 211.2Q157.2 206 147.2 209.1Q137.2 212.2 133.8 212.2Q130.2 212.2 129.2 212.8Q128.2 213.2 126.4 212.8Q124.5 212.2 123.4 212.5Q122.2 212.8 120.9 214.6Q119.5 216.5 118.9 218.9Q118.2 221.2 118.8 226.4Q119.2 231.5 119.9 232.9Q120.5 234.2 121.4 234.9Q122.2 235.5 123.9 235.5Q125.5 235.5 135.5 232Q145.5 228.5 151 227.8Q156.5 227 157 226.2Q157.5 225.5 157.5 222Q157.5 218.5 158 217.5Q158.5 216.5 157.9 211.2Z","M157.4 239.1Q157.2 230.8 153.8 230.5Q150.2 230.2 136 234.9Q121.8 239.5 121 240.9Q120.2 242.2 120.2 245.4Q120.2 248.5 121.4 252.9Q122.5 257.2 123.9 258.1Q125.2 259 130 256.9Q134.8 254.8 138.6 253.6Q142.5 252.5 145 252.5Q147.5 252.5 148.5 252Q149.5 251.5 152.5 251.2Q155.5 251 156.5 249.2Q157.5 247.5 157.4 239.1Z","M164.5 230.5Q161.5 230.8 161.4 238.6Q161.2 246.5 162.2 248.2Q163.2 250 164.8 250.8Q166.2 251.5 168.8 251.5Q171.2 251.5 173.2 252Q175.2 252.5 183.5 255.9Q191.8 259.2 193 258.8Q194.2 258.2 195.4 255.9Q196.5 253.5 196.5 250Q196.5 246.5 197 245.5Q197.5 244.5 196.9 242.5Q196.2 240.5 195.4 239.6Q194.5 238.8 181 234.5Q167.5 230.2 164.5 230.5Z","M157.4 265Q157.2 253.8 151.8 254.5Q146.2 255.2 143.8 256.2Q141.2 257.2 136.2 258.2Q131.2 259.2 128.2 260.5Q125.2 261.8 124.2 263Q123.2 264.2 123.2 270.9Q123.2 277.5 123.9 278.9Q124.5 280.2 125.4 281.1Q126.2 282 129.2 283.2Q132.2 284.5 142.9 284.5Q153.5 284.5 155 283.8Q156.5 283 157.5 281.2Q158.5 279.5 158 277.9Q157.5 276.2 157.4 265Z","M163.5 254.1Q161.5 254 161.4 259.2Q161.2 264.5 161.8 265.5Q162.2 266.5 162.2 268.4Q162.2 270.2 161.8 271.2Q161.2 272.2 161.2 276.4Q161.2 280.5 162 281.9Q162.8 283.2 164 283.9Q165.2 284.5 167.2 284.5Q169.2 284.5 170.2 285Q171.2 285.5 176.4 285.5Q181.5 285.5 182.5 285Q183.5 284.5 185.5 284.5Q187.5 284.5 189.9 282.9Q192.2 281.2 193.4 278.9Q194.5 276.5 194.5 270.9Q194.5 265.2 194 264.5Q193.5 263.8 185.5 260.5Q177.5 257.2 174 256.8Q170.5 256.2 168 255.2Q165.5 254.2 163.5 254.1Z","M129.6 286.4Q126.8 285.5 126 286.9Q125.2 288.2 125.2 292.9Q125.2 297.5 125.8 298.5Q126.2 299.5 126.2 302Q126.2 304.5 127.8 310Q129.2 315.5 131.4 320.9Q133.5 326.2 135.4 327.4Q137.2 328.5 138.8 328.5Q140.2 328.5 141.2 329Q142.2 329.5 144.8 329.5Q147.2 329.5 148.2 330Q149.2 330.5 153.1 330.4Q157 330.2 157.2 313.9Q157.5 297.5 158 296.5Q158.5 295.5 157.9 292.5Q157.2 289.5 155.9 288.4Q154.5 287.2 147.5 287.8Q140.5 288.2 139.5 287.8Q138.5 287.2 135.5 287.2Q132.5 287.2 129.6 286.4Z","M192 287.5Q191.5 286.8 190.4 286.5Q189.2 286.2 185.2 287.2Q181.2 288.2 176.4 288.2Q171.5 288.2 170.5 287.8Q169.5 287.2 166.9 287.2Q164.2 287.2 163.4 287.9Q162.5 288.5 161.9 289.9Q161.2 291.2 161.5 310.8Q161.8 330.2 165.6 330.4Q169.5 330.5 170.5 330Q171.5 329.5 174 329.5Q176.5 329.5 177.5 329Q178.5 328.5 180 328.5Q181.5 328.5 182.9 327.8Q184.2 327 185.9 323.8Q187.5 320.5 189.5 312.5Q191.5 304.5 191.5 302.5Q191.5 300.5 192 299.5Q192.5 298.5 192.5 293.4Q192.5 288.2 192 287.5Z","M105.5 322.5Q104.5 322.8 104.5 323.5Q104.5 324.2 106.9 326.6Q109.2 329 113.6 331.9Q118 334.8 118.6 334.6Q119.2 334.5 118.1 331Q117 327.5 111.8 324.9Q106.5 322.2 105.5 322.5Z","M212.1 324.2Q212 323.2 210.9 323.1Q209.8 323 205 325.4Q200.2 327.8 198.9 332.1Q197.5 336.5 198.1 336.6Q198.8 336.8 205.5 331Q212.2 325.2 212.1 324.2Z"],"_":["M158.4 7.2Q155.2 7.2 151.8 8.2Q148.2 9.2 145.2 11Q142.2 12.8 138.4 17.1Q134.5 21.5 133.5 23.5Q132.5 25.5 131.4 29.9Q130.2 34.2 130.2 39.4Q130.2 44.5 130.8 45.5Q131.2 46.5 131.2 48.4Q131.2 50.2 130.8 50.8Q130.2 51.2 128.9 51.1Q127.5 51 127.4 54.2Q127.2 57.5 128.9 61.8Q130.5 66 132.4 67.2Q134.2 68.5 134.9 71.9Q135.5 75.2 138 79.8Q140.5 84.2 144.9 88.1Q149.2 92 151.8 93.2Q154.2 94.5 157.1 94.9Q160 95.2 162.2 94.9Q164.5 94.5 167 93.2Q169.5 92 171.5 90.5Q173.5 89 175.9 86.1Q178.2 83.2 179.8 80.8Q181.2 78.2 182.5 73Q183.8 67.8 185.4 67Q187 66.2 187.6 65.2Q188.2 64.2 189.4 60.9Q190.5 57.5 190.5 54.5Q190.5 51.5 189 51.4Q187.5 51.2 187 50.8Q186.5 50.2 186.5 40.2Q186.5 30.2 185.4 26.9Q184.2 23.5 182.8 21Q181.2 18.5 178.4 15.6Q175.5 12.8 172.5 11Q169.5 9.2 165.5 8.2Q161.5 7.2 158.4 7.2Z","M137.1 89Q136.5 89 136.4 92.8Q136.2 96.5 137.2 97.5Q138.2 98.5 137.8 103Q137.2 107.5 140.4 119.4Q143.5 131.2 144.9 133.1Q146.2 135 149.4 136.1Q152.5 137.2 152.5 135.8Q152.5 134.2 151.6 132.6Q150.8 131 149.6 126.6Q148.5 122.2 145.5 114.2Q142.5 106.2 140.5 98.2Q138.5 90.2 138.1 89.6Q137.8 89 137.1 89Z","M141.2 91Q140.8 91 140.6 91.6Q140.5 92.2 145 105.2Q149.5 118.2 151.8 123.5Q154 128.8 155.2 133.5Q156.5 138.2 157.4 140Q158.2 141.8 159 142.1Q159.8 142.5 160.5 141.4Q161.2 140.2 163.4 133.9Q165.5 127.5 165.5 126.5Q165.5 125.5 169.4 115.4Q173.2 105.2 175.2 98.5Q177.2 91.8 176.2 91.8Q175.2 91.8 172.1 94.4Q169 97 163.9 98Q158.8 99 154.2 98Q149.8 97 147.2 95.5Q144.8 94 143.2 92.5Q141.8 91 141.2 91Z","M181.4 98.8Q181.2 93 180.6 93Q180 93 179.1 96.1Q178.2 99.2 177.4 100.9Q176.5 102.5 170.9 119.4Q165.2 136.2 165.5 136.8Q165.8 137.2 168 136.2Q170.2 135.2 172.2 132.2Q174.2 129.2 176.2 124.2Q178.2 119.2 178.4 117.4Q178.5 115.5 180 110Q181.5 104.5 181.4 98.8Z","M13.2 364.2Q11 364.2 10.6 364.8Q10.2 365.2 10.2 369.8Q10.2 374.2 9.2 378.2Q8.2 382.2 7.8 391.4Q7.2 400.5 9.4 407.9Q11.5 415.2 14.4 418.6Q17.2 422 19.8 424Q22.2 426 23.6 426.4Q25 426.8 25 426Q25 425.2 21.4 420.1Q17.8 415 16.6 411.1Q15.5 407.2 15.5 404.4Q15.5 401.5 17.1 397.1Q18.8 392.8 19.2 392.2Q19.8 391.8 21 391.6Q22.2 391.5 24.1 393.1Q26 394.8 27.5 399.8Q29 404.8 29.6 404.8Q30.2 404.8 29.9 396Q29.5 387.2 27.9 382.4Q26.2 377.5 24.5 374.2Q22.8 371 22.5 368.9Q22.2 366.8 18.9 365.5Q15.5 364.2 13.2 364.2Z","M302.5 365.2Q301.5 364.2 296.9 365.6Q292.2 367 291.6 369.5Q291 372 287.6 379.1Q284.2 386.2 283.9 394Q283.5 401.8 284.2 401.6Q285 401.5 286.4 397.6Q287.8 393.8 289.2 392.8Q290.8 391.8 291.5 391.6Q292.2 391.5 293.1 392.1Q294 392.8 295.1 395.1Q296.2 397.5 296.2 403.9Q296.2 410.2 294.1 415.1Q292 420 289.9 422.6Q287.8 425.2 287.8 426Q287.8 426.8 289.1 426.4Q290.5 426 294.9 421.6Q299.2 417.2 300.8 414.2Q302.2 411.2 303.9 405.9Q305.5 400.5 305.5 394.4Q305.5 388.2 305 387.2Q304.5 386.2 304 376.2Q303.5 366.2 302.5 365.2Z","M79.4 687.2Q78.5 687 78.4 693.6Q78.2 700.2 77.8 701.2Q77.2 702.2 77.2 704.2Q77.2 706.2 74.8 713.2Q72.2 720.2 72.2 721.8Q72.2 723.2 73.1 723.5Q74 723.8 75.2 723.1Q76.5 722.5 80.2 722.6Q84 722.8 85 723.2Q86 723.8 89 726.8Q92 729.8 92.5 730.8Q93 731.8 93.6 731.8Q94.2 731.8 95.4 729.1Q96.5 726.5 96.5 723.9Q96.5 721.2 95 715.2Q93.5 709.2 93.5 704.4Q93.5 699.5 91.5 699.4Q89.5 699.2 88.1 698.6Q86.8 698 84.8 695.5Q82.8 693 81.5 690.2Q80.2 687.5 79.4 687.2Z","M234.4 693.6Q234.2 688 233.4 688.2Q232.5 688.5 231.8 690.2Q231 692 228 696Q225 700 223.9 700Q222.8 700 221.8 699Q220.8 698 220 698.2Q219.2 698.5 219.2 704.9Q219.2 711.2 217.8 715.8Q216.2 720.2 216.2 723.9Q216.2 727.5 217.4 729.2Q218.5 731 219.1 730.9Q219.8 730.8 221.8 728.2Q223.8 725.8 226.6 724.1Q229.5 722.5 231.9 722.5Q234.2 722.5 236.6 723.6Q239 724.8 239.8 724.5Q240.5 724.2 240.5 722.8Q240.5 721.2 238 713.2Q235.5 705.2 235.5 703.2Q235.5 701.2 235 700.2Q234.5 699.2 234.4 693.6Z","M90 732.9Q88.2 729.5 86.9 728.1Q85.5 726.8 84 726Q82.5 725.2 80.4 725.2Q78.2 725.2 75.8 726.5Q73.2 727.8 71.4 729.6Q69.5 731.5 65.8 737.8Q62 744 55.8 749.8Q49.5 755.5 49.4 756.6Q49.2 757.8 50.8 758.6Q52.2 759.5 53.8 759.5Q55.2 759.5 56.2 760Q57.2 760.5 63.8 760.5Q70.2 760.5 71.2 761Q72.2 761.5 75.9 761.5Q79.5 761.5 84 759.8Q88.5 758 90 755.8Q91.5 753.5 91 751.4Q90.5 749.2 90.5 744.9Q90.5 740.5 91.1 738.4Q91.8 736.2 90 732.9Z","M224.9 729.1Q222.5 731.5 221.6 733.4Q220.8 735.2 221.5 737.4Q222.2 739.5 221.8 747.5Q221.2 755.5 222.8 757.2Q224.2 759 228.2 760.2Q232.2 761.5 237.9 761.5Q243.5 761.5 244.5 761Q245.5 760.5 249.5 760.5Q253.5 760.5 254.5 760Q255.5 759.5 257.5 759.5Q259.5 759.5 261.1 758.6Q262.8 757.8 262.5 756.1Q262.2 754.5 255.5 748.2Q248.8 742 246 737.2Q243.2 732.5 240.4 729.6Q237.5 726.8 236 726Q234.5 725.2 232.4 725.2Q230.2 725.2 228.8 726Q227.2 726.8 224.9 729.1Z"],"Cadera":["M121.4 329.8Q120.2 330.2 120.8 331.4Q121.2 332.5 121 335Q120.8 337.5 124.9 342.6Q129 347.8 136.2 361Q143.5 374.2 146.9 379.1Q150.2 384 153.8 385.8Q157.2 387.5 158.9 387.5Q160.5 387.5 163 386.2Q165.5 385 168.4 381.6Q171.2 378.2 178.5 365Q185.8 351.8 189 347Q192.2 342.2 194.9 336.9Q197.5 331.5 197.4 330.6Q197.2 329.8 196.2 329.5Q195.2 329.2 190.2 330.8Q185.2 332.2 180.8 332.8Q176.2 333.2 175.2 333.8Q174.2 334.2 159.9 334.2Q145.5 334.2 144.5 333.8Q143.5 333.2 141 333.2Q138.5 333.2 137.5 332.8Q136.5 332.2 132.5 331.8Q128.5 331.2 125.5 330.2Q122.5 329.2 121.4 329.8Z","M103.8 330.4Q102 330 101.1 332.6Q100.2 335.2 98.9 343.1Q97.5 351 98.5 351.2Q99.5 351.5 100.8 351.1Q102 350.8 103 351.2Q104 351.8 108 355.8Q112 359.8 113.2 362Q114.5 364.2 116.2 366Q118 367.8 119.5 370.2Q121 372.8 121.2 374Q121.5 375.2 127.8 381Q134 386.8 134.2 387.5Q134.5 388.2 139.9 394.1Q145.2 400 146.1 400.1Q147 400.2 147.8 397.9Q148.5 395.5 148.5 392.2Q148.5 389 145.6 385.5Q142.8 382 139 374.8Q135.2 367.5 129.2 357.5Q123.2 347.5 117.9 341.6Q112.5 335.8 109 333.2Q105.5 330.8 103.8 330.4Z","M216.9 340.1Q214.2 330 213.6 330Q213 330 206.6 334.9Q200.2 339.8 194.9 347.1Q189.5 354.5 182.2 367.8Q175 381 171.8 384.8Q168.5 388.5 168.4 392Q168.2 395.5 169 397.9Q169.8 400.2 170.6 400.1Q171.5 400 176.6 393.9Q181.8 387.8 187.5 382Q193.2 376.2 198 369Q202.8 361.8 208.6 355.9Q214.5 350 215.1 349.9Q215.8 349.8 216.9 350.8Q218 351.8 218.6 351.8Q219.2 351.8 219.4 351Q219.5 350.2 216.9 340.1Z"]},"knees":[[101,552.5,13.5,11.5],[217,553,14,12]]},"back":{"w":288,"h":767,"groups":{"Espalda alta":["M107.9 136.2Q105.2 134.8 104.4 135.1Q103.5 135.5 102.8 137.2Q102 139 100.8 140.2Q99.5 141.5 98.2 143.8Q97 146 94.1 148.4Q91.2 150.8 88.6 153.9Q86 157 77.4 163.5Q68.8 170 70.1 175.1Q71.5 180.2 74.5 186.2Q77.5 192.2 79 194.2Q80.5 196.2 84.4 199.6Q88.2 203 93.8 205.2Q99.2 207.5 104.4 207.5Q109.5 207.5 113.5 206Q117.5 204.5 120.5 202.8Q123.5 201 128 196.2Q132.5 191.5 129.5 178.9Q126.5 166.2 124.9 161.4Q123.2 156.5 120.8 151.5Q118.2 146.5 116.8 144.5Q115.2 142.5 112.9 140.1Q110.5 137.8 107.9 136.2Z","M182.6 135.1Q181.8 135 178.5 136.9Q175.2 138.8 173.4 140.6Q171.5 142.5 168 149Q164.5 155.5 161.9 165.4Q159.2 175.2 157.8 183.4Q156.2 191.5 160.8 196.2Q165.2 201 166.8 202Q168.2 203 173.8 205.2Q179.2 207.5 182.8 207.8Q186.2 208 188.4 207.8Q190.5 207.5 194.5 205.8Q198.5 204 203.9 199.1Q209.2 194.2 211.8 189.8Q214.2 185.2 216.6 177.8Q219 170.2 218.5 169.4Q218 168.5 216.4 167.8Q214.8 167 207.2 161Q199.8 155 195.2 150.5Q190.8 146 187.1 140.6Q183.5 135.2 182.6 135.1Z","M162.4 212.9Q160.2 209 153.8 209Q147.2 209 147.2 212.9Q147.2 216.8 147.8 217.6Q148.2 218.5 148.2 223.4Q148.2 228.2 147.8 229.1Q147.2 230 147.2 239.9Q147.2 249.8 147.8 250.6Q148.2 251.5 148.2 266.2Q148.2 281 146.9 281.5Q145.5 282 145.4 283.1Q145.2 284.2 146.8 285Q148.2 285.8 148.2 302.8Q148.2 319.8 148.8 320.6Q149.2 321.5 148.8 323.1Q148.2 324.8 148.8 325.6Q149.2 326.5 149.2 334.5Q149.2 342.5 150 342.9Q150.8 343.2 154.9 338.9Q159 334.5 160.9 333.1Q162.8 331.8 168.8 328.8Q174.8 325.8 177.8 325.2Q180.8 324.8 181.6 324.1Q182.5 323.5 182.1 322.4Q181.8 321.2 177.9 319.2Q174 317.2 168.8 312Q163.5 306.8 159.5 300Q155.5 293.2 157.1 287.9Q158.8 282.5 161.9 275.9Q165 269.2 174.8 254.9Q184.5 240.5 174.5 228.6Q164.5 216.8 162.4 212.9Z","M133.2 209Q129 209 128.1 210.9Q127.2 212.8 121.6 220.8Q116 228.8 113.2 231.6Q110.5 234.5 110.2 235.2Q110 236 107.8 237.8Q105.5 239.5 105.4 240.5Q105.2 241.5 115.5 255.9Q125.8 270.2 130 279.8Q134.2 289.2 134.2 292.8Q134.2 296.2 131.8 301Q129.2 305.8 126.5 308.9Q123.8 312 116.8 317.6Q109.8 323.2 110.5 323.9Q111.2 324.5 114.2 325.1Q117.2 325.8 123 328.6Q128.8 331.5 132.6 334.4Q136.5 337.2 139.2 340.2Q142 343.2 142.8 342.9Q143.5 342.5 143 286.4Q142.5 230.2 142 229.4Q141.5 228.5 141 223.1Q140.5 217.8 139 213.4Q137.5 209 133.2 209Z"],"Isquiosurales":["M210.8 391.2Q210 391 205.9 398.6Q201.8 406.2 202 409.9Q202.2 413.5 202.8 414.5Q203.2 415.5 203.2 440.4Q203.2 465.2 202.8 466.2Q202.2 467.2 202.2 473.2Q202.2 479.2 201.8 480.2Q201.2 481.2 201.2 486.2Q201.2 491.2 200.8 492.2Q200.2 493.2 200.2 497.2Q200.2 501.2 199.8 503.4Q199.2 505.5 200.4 508.9Q201.5 512.2 203.5 515.8Q205.5 519.2 207.2 521Q209 522.8 210.8 525.5Q212.5 528.2 213.4 528.5Q214.2 528.8 214.4 527.5Q214.5 526.2 213.5 522.2Q212.5 518.2 212.5 514.8Q212.5 511.2 212 510.2Q211.5 509.2 211 496.2Q210.5 483.2 210 482.2Q209.5 481.2 209.5 466.9Q209.5 452.5 210 451.5Q210.5 450.5 210.5 437.5Q210.5 424.5 211 423.5Q211.5 422.5 211.5 407Q211.5 391.5 210.8 391.2Z","M88.1 400.2Q83.8 393.2 83 393.2Q82.2 393.2 81.8 393.8Q81.2 394.2 81.2 402.9Q81.2 411.5 81.8 412.5Q82.2 413.5 82.2 422Q82.2 430.5 82.8 431.5Q83.2 432.5 83.2 442Q83.2 451.5 83.8 452.5Q84.2 453.5 83.8 454.9Q83.2 456.2 83.8 459.2Q84.2 462.2 84.2 467.2Q84.2 472.2 83.8 473.2Q83.2 474.2 83.2 486.8Q83.2 499.2 82.8 500.2Q82.2 501.2 82.2 506.9Q82.2 512.5 82.6 513.6Q83 514.8 82.1 516Q81.2 517.2 81.2 518.9Q81.2 520.5 81.8 521.5Q82.2 522.5 82 526.1Q81.8 529.8 83 529Q84.2 528.2 86.5 524.5Q88.8 520.8 90 519.5Q91.2 518.2 94.4 512.4Q97.5 506.5 97 501.9Q96.5 497.2 95.6 494.1Q94.8 491 93.6 478.1Q92.5 465.2 92 464.2Q91.5 463.2 91.5 452.8Q91.5 442.2 91 441.2Q90.5 440.2 90.5 434.4Q90.5 428.5 91 427.5Q91.5 426.5 91.5 418Q91.5 409.5 92 408.4Q92.5 407.2 88.1 400.2Z","M79.8 377.2Q79 377 75.1 390.6Q71.2 404.2 71.2 406.2Q71.2 408.2 69.8 414.8Q68.2 421.2 68.2 424.2Q68.2 427.2 67.8 428.2Q67.2 429.2 67.2 434.2Q67.2 439.2 66.8 440.2Q66.2 441.2 66.2 452.9Q66.2 464.5 66.8 465.5Q67.2 466.5 67.2 471Q67.2 475.5 67.8 476.5Q68.2 477.5 68.8 482Q69.2 486.5 70.8 491.5Q72.2 496.5 72.8 500Q73.2 503.5 74.8 507.5Q76.2 511.5 76.2 513Q76.2 514.5 77.2 517.5Q78.2 520.5 78.2 522.4Q78.2 524.2 79 524.5Q79.8 524.8 80.4 524Q81 523.2 80.8 519.9Q80.5 516.5 81 515.5Q81.5 514.5 81.5 507.5Q81.5 500.5 82 499.5Q82.5 498.5 82.5 486Q82.5 473.5 83 472.5Q83.5 471.5 83.5 467.4Q83.5 463.2 83 462.2Q82.5 461.2 82.5 447.2Q82.5 433.2 82 432.2Q81.5 431.2 81.5 422.8Q81.5 414.2 81 413.2Q80.5 412.2 80.5 394.9Q80.5 377.5 79.8 377.2Z","M213.1 378Q212.5 378 212.4 381.6Q212.2 385.2 211.8 386.2Q211.2 387.2 211.8 388.4Q212.2 389.5 212.2 406.4Q212.2 423.2 211.8 424.2Q211.2 425.2 211.2 438.2Q211.2 451.2 210.8 452.2Q210.2 453.2 210.2 466.9Q210.2 480.5 210.8 481.5Q211.2 482.5 211.8 495.5Q212.2 508.5 212.8 509.5Q213.2 510.5 213.2 514Q213.2 517.5 214.2 521.5Q215.2 525.5 214.9 528.5Q214.5 531.5 215.1 531.6Q215.8 531.8 216.6 530.6Q217.5 529.5 217.5 525.5Q217.5 521.5 218 520.5Q218.5 519.5 218.5 517.5Q218.5 515.5 221 506Q223.5 496.5 224 492Q224.5 487.5 225 486.5Q225.5 485.5 225.5 483Q225.5 480.5 226 479.5Q226.5 478.5 226.5 475.5Q226.5 472.5 227 471.5Q227.5 470.5 227.5 455.4Q227.5 440.2 227 439.2Q226.5 438.2 226.5 433.8Q226.5 429.2 226 428.2Q225.5 427.2 225.5 424.8Q225.5 422.2 224.5 419.2Q223.5 416.2 223 412.2Q222.5 408.2 221.5 405.8Q220.5 403.2 220.5 401.8Q220.5 400.2 217.1 389.1Q213.8 378 213.1 378Z","M200.6 408.6Q200.2 408.2 199.5 408.4Q198.8 408.5 192.6 418.5Q186.5 428.5 183.5 435Q180.5 441.5 178.4 448.9Q176.2 456.2 176.2 464.4Q176.2 472.5 176.8 473.5Q177.2 474.5 177.2 476.5Q177.2 478.5 177.8 479.5Q178.2 480.5 178.8 484.5Q179.2 488.5 182.8 497.5Q186.2 506.5 187.2 510.5Q188.2 514.5 188.2 518.5Q188.2 522.5 188.9 523.6Q189.5 524.8 190.1 524.8Q190.8 524.8 191.8 521.8Q192.8 518.8 194.5 515Q196.2 511.2 196.4 509.9Q196.5 508.5 197.5 507.5Q198.5 506.5 198.5 502.5Q198.5 498.5 199.5 494.5Q200.5 490.5 201 478.5Q201.5 466.5 202 465.5Q202.5 464.5 202.5 440.4Q202.5 416.2 201.5 413.8Q200.5 411.2 200.8 410.1Q201 409 200.6 408.6Z","M94.1 409.9Q93 409.2 92.6 409.8Q92.2 410.2 92.2 434.9Q92.2 459.5 92.8 460.5Q93.2 461.5 93.8 470.5Q94.2 479.5 95.2 484Q96.2 488.5 96.2 491.5Q96.2 494.5 97.8 501Q99.2 507.5 101.1 512.1Q103 516.8 105 523.2Q107 529.8 107.6 529.8Q108.2 529.8 107.9 523.1Q107.5 516.5 112 501.5Q116.5 486.5 117 480Q117.5 473.5 118 472.5Q118.5 471.5 118.5 466.9Q118.5 462.2 118 461.2Q117.5 460.2 117.5 458.2Q117.5 456.2 116.5 451.8Q115.5 447.2 113.4 441.4Q111.2 435.5 105.2 426Q99.2 416.5 98 415.2Q96.8 414 96 412.2Q95.2 410.5 94.1 409.9Z","M171.1 483.4Q169.8 483 170 485.8Q170.2 488.5 172.8 498Q175.2 507.5 175.2 510Q175.2 512.5 176.2 516.5Q177.2 520.5 177.2 523Q177.2 525.5 180.1 535.6Q183 545.8 183.6 545.8Q184.2 545.8 184.4 543.6Q184.5 541.5 185 540.5Q185.5 539.5 185.5 536Q185.5 532.5 186 531.5Q186.5 530.5 186.5 524.4Q186.5 518.2 186 517.2Q185.5 516.2 185.5 514.8Q185.5 513.2 180.4 499.9Q175.2 486.5 173.9 485.1Q172.5 483.8 171.1 483.4Z","M124.2 487.5Q124 485.5 121.9 486.5Q119.8 487.5 118.6 489.5Q117.5 491.5 117.4 492.9Q117.2 494.2 113.8 504.8Q110.2 515.2 110.2 519.2Q110.2 523.2 109.8 524.2Q109.2 525.2 109.2 526.9Q109.2 528.5 109.8 529.5Q110.2 530.5 110.2 533Q110.2 535.5 111.4 539.6Q112.5 543.8 113.1 543.8Q113.8 543.8 114.1 543.1Q114.5 542.5 114.5 541Q114.5 539.5 116 533.5Q117.5 527.5 117.5 525Q117.5 522.5 118.5 518.5Q119.5 514.5 119.5 512Q119.5 509.5 122 499.5Q124.5 489.5 124.2 487.5Z","M197.8 513.1Q197 513 195 519.5Q193 526 192.1 527.6Q191.2 529.2 191.2 530.8Q191.2 532.2 190.2 535.2Q189.2 538.2 189.2 540.8Q189.2 543.2 188.8 544.2Q188.2 545.2 188.2 549.8Q188.2 554.2 187.8 555.9Q187.2 557.5 188 558Q188.8 558.5 189.2 557.1Q189.8 555.8 190.8 554.8Q191.8 553.8 195.5 552.6Q199.2 551.5 203.1 553.1Q207 554.8 210.5 558.2Q214 561.8 214.6 561.8Q215.2 561.8 215.9 560.6Q216.5 559.5 215.9 551.5Q215.2 543.5 212.2 536.5Q209.2 529.5 203.9 521.4Q198.5 513.2 197.8 513.1Z","M99.2 514.6Q98.2 513.8 97.4 514.1Q96.5 514.5 96.2 515.8Q96 517 94.8 518.2Q93.5 519.5 90 525Q86.5 530.5 84.4 534.9Q82.2 539.2 81.8 543.4Q81.2 547.5 81.8 548.5Q82.2 549.5 82.2 555Q82.2 560.5 82.6 561.1Q83 561.8 83.6 561.8Q84.2 561.8 88 557.8Q91.8 553.8 94.1 552.6Q96.5 551.5 98.8 551.6Q101 551.8 104.5 554.8Q108 557.8 108.8 557.5Q109.5 557.2 109.5 553.8Q109.5 550.2 107.5 541.2Q105.5 532.2 103 525.2Q100.5 518.2 100.4 516.9Q100.2 515.5 99.2 514.6Z"],"Trapecios":["M136.2 89.2Q134 89.2 130.9 90.1Q127.8 91 126.1 92.2Q124.5 93.5 122.8 98.2Q121 103 118.9 105.1Q116.8 107.2 112.4 109.9Q108 112.5 103.9 114.2Q99.8 116 97.1 117.9Q94.5 119.8 91.9 120.8Q89.2 121.8 89 122.2Q88.8 122.8 97.8 127Q106.8 131.2 111.1 134.8Q115.5 138.2 118.2 142.5Q121 146.8 124.1 153.5Q127.2 160.2 130.9 175Q134.5 189.8 134.9 193.5Q135.2 197.2 132.2 203Q129.2 208.8 133.2 208.8Q137.2 208.8 136.4 206.1Q135.5 203.5 135.9 202.2Q136.2 201 137.2 202.8Q138.2 204.5 138.2 206.4Q138.2 208.2 139.9 208.5Q141.5 208.8 141.5 190Q141.5 171.2 141 170.4Q140.5 169.5 140.5 156.2Q140.5 143 138.5 136.2Q136.5 129.5 136.5 128.1Q136.5 126.8 136.9 126.2Q137.2 125.8 137.6 126Q138 126.2 139 130.2Q140 134.2 142 137Q144 139.8 144.6 139.8Q145.2 139.8 145.9 138.8Q146.5 137.8 147.5 133.4Q148.5 129 149.1 128.5Q149.8 128 150 128.5Q150.2 129 149.2 131.6Q148.2 134.2 148.2 136.8Q148.2 139.2 147.8 140.1Q147.2 141 147.2 174.9Q147.2 208.8 153.6 208.8Q160 208.8 158.4 205.9Q156.8 203 156.1 200.1Q155.5 197.2 154.5 196.2Q153.5 195.2 154 190.8Q154.5 186.2 155.5 183.5Q156.5 180.8 156.5 178.5Q156.5 176.2 159.5 164.8Q162.5 153.2 166 146.6Q169.5 140 171.8 137.8Q174 135.5 178.1 132.8Q182.2 130 187.5 127.4Q192.8 124.8 194.1 124.6Q195.5 124.5 196.4 123.5Q197.2 122.5 183.6 115.4Q170 108.2 166.9 105.1Q163.8 102 162 97.8Q160.2 93.5 159.4 92.6Q158.5 91.8 154.6 90.5Q150.8 89.2 148.5 89.2Q146.2 89.2 145.8 89.8Q145.2 90.2 145.2 95.6Q145.2 101 143.8 101.8Q142.2 102.5 142.2 105.8Q142.2 109 141.8 109.5Q141.2 110 140.9 109.5Q140.5 109 140.4 100.2Q140.2 91.5 139.4 90.4Q138.5 89.2 136.2 89.2Z"],"Hombros":["M102.9 133.6Q102.8 133 99.6 131.1Q96.5 129.2 89 126.8Q81.5 124.2 75.9 124.8Q70.2 125.2 66.2 126.8Q62.2 128.2 58.8 130.5Q55.2 132.8 51.4 137.1Q47.5 141.5 44.4 148.4Q41.2 155.2 40.8 159.2Q40.2 163.2 39.8 164.2Q39.2 165.2 39.9 174.2Q40.5 183.2 41.6 183.5Q42.8 183.8 46.8 180.2Q50.8 176.8 52.1 176.6Q53.5 176.5 55.8 175.4Q58 174.2 60.4 171.5Q62.8 168.8 69.4 166Q76 163.2 79.8 160.1Q83.5 157 89.4 151.1Q95.2 145.2 95.5 144.5Q95.8 143.8 98.5 141Q101.2 138.2 102.1 136.2Q103 134.2 102.9 133.6Z","M193.4 128Q186.5 130.8 186.1 131.5Q185.8 132.2 186.1 135.2Q186.5 138.2 188.2 140.1Q190 142 190.8 143.6Q191.5 145.2 193 146Q194.5 146.8 195 148Q195.5 149.2 197.9 151.6Q200.2 154 207.6 159.9Q215 165.8 216.6 165.6Q218.2 165.5 219.1 165.9Q220 166.2 220.9 167.2Q221.8 168.2 226.4 170.5Q231 172.8 238 178.2Q245 183.8 245.6 183.8Q246.2 183.8 246.9 182.1Q247.5 180.5 247.5 177.5Q247.5 174.5 248 173.5Q248.5 172.5 248 165.9Q247.5 159.2 245.9 154.4Q244.2 149.5 242.8 146.5Q241.2 143.5 239.2 140.5Q237.2 137.5 235.4 135.6Q233.5 133.8 228 130.5Q222.5 127.2 219 126.2Q215.5 125.2 207.9 125.2Q200.2 125.2 193.4 128Z"],"Antebrazo y agarre":["M46.2 254.6Q43.8 246.2 43.1 246.4Q42.5 246.5 36.5 252.5Q30.5 258.5 30 259.8Q29.5 261 28.9 260.5Q28.2 260 27.4 260.2Q26.5 260.5 23.5 265.5Q20.5 270.5 18.4 277.4Q16.2 284.2 16.2 285.8Q16.2 287.2 15.8 288.2Q15.2 289.2 15.2 293.2Q15.2 297.2 14.8 298.2Q14.2 299.2 14.2 306.8Q14.2 314.2 13.8 315.2Q13.2 316.2 13.2 320.8Q13.2 325.2 12.8 326.2Q12.2 327.2 12.2 333.2Q12.2 339.2 11.8 340.2Q11.2 341.2 11.2 345.2Q11.2 349.2 10.2 353.2Q9.2 357.2 9.4 358Q9.5 358.8 10.5 358.8Q11.5 358.8 12.1 359.5Q12.8 360.2 13.4 360.2Q14 360.2 14.8 358.9Q15.5 357.5 17 348.5Q18.5 339.5 20.5 332Q22.5 324.5 25 318.5Q27.5 312.5 27.6 310.4Q27.8 308.2 29.1 307.5Q30.5 306.8 33.1 302.2Q35.8 297.8 37 296.5Q38.2 295.2 39 293.5Q39.8 291.8 41.5 290Q43.2 288.2 43.4 286.4Q43.5 284.5 44.1 283.2Q44.8 282 46.6 281.4Q48.5 280.8 52 275.1Q55.5 269.5 55.4 267.2Q55.2 265 52.9 265.1Q50.5 265.2 49.6 264.1Q48.8 263 46.2 254.6Z","M248.2 247.5Q247 247.2 245.8 248.9Q244.5 250.5 243.2 255.2Q242 260 240.6 262.6Q239.2 265.2 238.5 265.6Q237.8 266 235.8 265.2Q233.8 264.5 233.5 265.5Q233.2 266.5 235.4 270.9Q237.5 275.2 241.5 280.8Q245.5 286.2 247.2 288Q249 289.8 255.5 300.2Q262 310.8 262.8 313.5Q263.5 316.2 265.2 320Q267 323.8 268.6 329.6Q270.2 335.5 270.2 337Q270.2 338.5 271.2 341.5Q272.2 344.5 272.8 349Q273.2 353.5 273.8 354.5Q274.2 355.5 274.2 358Q274.2 360.5 275.4 361Q276.5 361.5 278 360.5Q279.5 359.5 279.5 357.4Q279.5 355.2 279 354.2Q278.5 353.2 278.5 349.8Q278.5 346.2 278 345.2Q277.5 344.2 277.5 341.2Q277.5 338.2 277 337.2Q276.5 336.2 276.5 330.2Q276.5 324.2 276 323.2Q275.5 322.2 275.5 313.8Q275.5 305.2 275 304.2Q274.5 303.2 274.5 298.8Q274.5 294.2 274 293.2Q273.5 292.2 273.5 289.8Q273.5 287.2 272.5 283.2Q271.5 279.2 266.9 269.4Q262.2 259.5 261.8 259.1Q261.2 258.8 260.2 258.9Q259.2 259 254.4 253.4Q249.5 247.8 248.2 247.5Z","M234.1 277Q233.5 277 233.9 282.8Q234.2 288.5 236.4 295.9Q238.5 303.2 241 308.2Q243.5 313.2 249.2 322.5Q255 331.8 259 339.8Q263 347.8 265.2 354.5Q267.5 361.2 268 361.6Q268.5 362 270 361.8Q271.5 361.5 272 361Q272.5 360.5 272.5 358.9Q272.5 357.2 272 356.2Q271.5 355.2 271 351.2Q270.5 347.2 269 341.2Q267.5 335.2 263.4 323.9Q259.2 312.5 254.2 304Q249.2 295.5 245.5 291.2Q241.8 287 238.2 282Q234.8 277 234.1 277Z","M55.4 282.2Q55.2 278 54.4 278.2Q53.5 278.5 51.2 282.2Q49 286 44.2 291.8Q39.5 297.5 36 303Q32.5 308.5 30 314Q27.5 319.5 25.4 325.4Q23.2 331.2 21.2 339.2Q19.2 347.2 19.2 348.8Q19.2 350.2 17.8 355.2Q16.2 360.2 17.8 361.4Q19.2 362.5 20.4 362Q21.5 361.5 24.1 353.6Q26.8 345.8 30.2 338.8Q33.8 331.8 39.5 323Q45.2 314.2 47.8 309.2Q50.2 304.2 51.9 299.9Q53.5 295.5 54.5 291Q55.5 286.5 55.4 282.2Z"],"Gemelos y tobillo":["M200 554.1Q198.5 554 196.9 554.4Q195.2 554.8 193.4 556.6Q191.5 558.5 190 561Q188.5 563.5 187.9 565.9Q187.2 568.2 187.2 571.8Q187.2 575.2 185.2 582.2Q183.2 589.2 182.8 594.2Q182.2 599.2 181.8 600.2Q181.2 601.2 181.2 604.9Q181.2 608.5 181.8 609.5Q182.2 610.5 182.2 613Q182.2 615.5 182.8 617.5Q183.2 619.5 186.8 628.1Q190.2 636.8 191.9 637.4Q193.5 638 194.9 637.1Q196.2 636.2 198.8 632.2Q201.2 628.2 204.8 620.2Q208.2 612.2 209.9 607.4Q211.5 602.5 211.5 600.5Q211.5 598.5 212.5 594.5Q213.5 590.5 213.5 588Q213.5 585.5 214 584.5Q214.5 583.5 214.5 576.4Q214.5 569.2 213.4 565.9Q212.2 562.5 209.4 559.6Q206.5 556.8 204 555.5Q201.5 554.2 200 554.1Z","M98.4 554.2Q96.2 554.2 94.2 555.5Q92.2 556.8 87.9 561.6Q83.5 566.5 83.4 574Q83.2 581.5 84.8 587Q86.2 592.5 86.2 595Q86.2 597.5 89.9 607.9Q93.5 618.2 97 625.2Q100.5 632.2 102.4 634.6Q104.2 637 105.1 637.1Q106 637.2 107.6 636.2Q109.2 635.2 110.8 632.2Q112.2 629.2 114.4 622.4Q116.5 615.5 116.5 606.4Q116.5 597.2 113 583.8Q109.5 570.2 109.5 568.2Q109.5 566.2 108.4 563.4Q107.2 560.5 105.4 558.1Q103.5 555.8 102 555Q100.5 554.2 98.4 554.2Z","M78.8 549.2Q78 549 76.1 556.8Q74.2 564.5 75.6 566.1Q77 567.8 76.4 569.1Q75.8 570.5 75.9 572.4Q76 574.2 78 574.8Q80 575.2 80.2 567.8Q80.5 560.2 80 559.2Q79.5 558.2 79.5 553.9Q79.5 549.5 78.8 549.2Z","M219.1 557Q218.5 557 218.4 561.6Q218.2 566.2 217.8 567.2Q217.2 568.2 217.2 577.8Q217.2 587.2 216.8 588.2Q216.2 589.2 216.2 592.8Q216.2 596.2 215.8 597.2Q215.2 598.2 215.2 600.8Q215.2 603.2 214.2 607.2Q213.2 611.2 213.2 614.8Q213.2 618.2 212.8 619.2Q212.2 620.2 212.2 627.4Q212.2 634.5 213.9 640.4Q215.5 646.2 217.1 648.2Q218.8 650.2 221.6 651.4Q224.5 652.5 225.4 651.9Q226.2 651.2 227.2 649.2Q228.2 647.2 231.4 636.4Q234.5 625.5 234.5 624Q234.5 622.5 235 621.5Q235.5 620.5 235.5 612.4Q235.5 604.2 232.9 593.9Q230.2 583.5 228.5 579.8Q226.8 576 223.2 566.5Q219.8 557 219.1 557Z","M81.1 577.8Q80.8 577.2 80 577.2Q79.2 577.2 78.8 577.8Q78.2 578.2 78.1 581.9Q78 585.5 76.8 585.8Q75.5 586 75.5 587.5Q75.5 589 74.5 588.1Q73.5 587.2 73.9 585.9Q74.2 584.5 73.6 583.1Q73 581.8 71.9 582.1Q70.8 582.5 70.6 583.8Q70.5 585 69.5 584.9Q68.5 584.8 67.5 585.2Q66.5 585.8 64.9 591.5Q63.2 597.2 63.2 601.8Q63.2 606.2 62.8 607.2Q62.2 608.2 62.8 609.9Q63.2 611.5 63.2 616Q63.2 620.5 64.2 625Q65.2 629.5 68.4 638.9Q71.5 648.2 72.4 649.6Q73.2 651 74.9 651.5Q76.5 652 78.5 651Q80.5 650 81.9 648.6Q83.2 647.2 84.9 643.4Q86.5 639.5 86.5 636.8Q86.5 634 87 632.2Q87.5 630.5 87.5 625.4Q87.5 620.2 87 619.2Q86.5 618.2 86.5 615.2Q86.5 612.2 86 611.2Q85.5 610.2 85 605.8Q84.5 601.2 83.6 599.6Q82.8 598 83.1 596.6Q83.5 595.2 82.5 591.2Q81.5 587.2 81.5 582.8Q81.5 578.2 81.1 577.8Z","M209.9 626.1Q210.2 618 209.4 618.2Q208.5 618.5 206.8 623.2Q205 628 202.5 632Q200 636 198 638Q196 640 194.2 640.1Q192.5 640.2 195.9 653.4Q199.2 666.5 199.2 668.5Q199.2 670.5 200.2 674.5Q201.2 678.5 201.2 681Q201.2 683.5 201.8 684.5Q202.2 685.5 202.2 688Q202.2 690.5 202.8 691.5Q203.2 692.5 203.2 695.5Q203.2 698.5 204.2 699.5Q205.2 700.5 206.4 700.2Q207.5 700 209.4 698.1Q211.2 696.2 213.2 692.8Q215.2 689.2 216.9 685.4Q218.5 681.5 221.8 668.5Q225 655.5 224.6 654.9Q224.2 654.2 221.5 654.1Q218.8 654 215.8 650.5Q212.8 647 211.1 640.6Q209.5 634.2 209.9 626.1Z","M91.4 622.2Q90.5 622 90.4 628.1Q90.2 634.2 89.8 635.2Q89.2 636.2 89.2 638.2Q89.2 640.2 87.1 645.1Q85 650 83 652Q81 654 78.2 654.1Q75.5 654.2 75.1 654.9Q74.8 655.5 78.6 669.9Q82.5 684.2 85.5 689.8Q88.5 695.2 90.9 697.6Q93.2 700 94.1 700.1Q95 700.2 96.8 698.4Q98.5 696.5 98.5 692Q98.5 687.5 99 686.5Q99.5 685.5 99.5 683Q99.5 680.5 100.5 676.5Q101.5 672.5 101.5 670Q101.5 667.5 104.5 653.9Q107.5 640.2 107 639.8Q106.5 639.2 104.6 639.1Q102.8 639 100.8 637Q98.8 635 95.5 628.8Q92.2 622.5 91.4 622.2Z"],"Tríceps":["M63 173.2Q62.8 172.2 57.5 175.5Q52.2 178.8 48.1 182.9Q44 187 42.8 187.8Q41.5 188.5 38.5 195.5Q35.5 202.5 33.9 207.4Q32.2 212.2 32.2 214.2Q32.2 216.2 31.8 217.2Q31.2 218.2 31.4 235Q31.5 251.8 32.1 251.8Q32.8 251.8 35.8 248.8Q38.8 245.8 41.1 244.6Q43.5 243.5 43.5 239Q43.5 234.5 45.5 225.5Q47.5 216.5 50.6 206.1Q53.8 195.8 56.8 188.2Q59.8 180.8 61.5 177.5Q63.2 174.2 63 173.2Z","M229 175.2Q225.5 173.8 224.5 175.4Q223.5 177 222.5 177Q221.5 177 220.9 178.6Q220.2 180.2 219.8 186.8Q219.2 193.2 218.2 196.8Q217.2 200.2 217.2 202.2Q217.2 204.2 216.2 207.2Q215.2 210.2 215.2 213.4Q215.2 216.5 216.2 221Q217.2 225.5 219.4 231.4Q221.5 237.2 226.5 246.8Q231.5 256.2 233.5 259.2Q235.5 262.2 236.4 262.6Q237.2 263 238.2 261.6Q239.2 260.2 241.4 252.9Q243.5 245.5 243.5 241.4Q243.5 237.2 241.5 228.6Q239.5 220 235.9 209.2Q232.2 198.5 230 193.8Q227.8 189 226.8 185.9Q225.8 182.8 226 182.2Q226.2 181.8 227.2 182.5Q228.2 183.2 230.1 187Q232 190.8 235 198.8Q238 206.8 239.1 211.8Q240.2 216.8 242.8 224.1Q245.2 231.5 245.9 236.4Q246.5 241.2 247 242.2Q247.5 243.2 248.8 244Q250 244.8 253 248.2Q256 251.8 256.6 251.8Q257.2 251.8 257.4 239Q257.5 226.2 257 225.2Q256.5 224.2 256.5 220.8Q256.5 217.2 255.5 213.2Q254.5 209.2 250.9 199.4Q247.2 189.5 242.9 185.1Q238.5 180.8 235.5 178.8Q232.5 176.8 229 175.2Z","M65.8 178.1Q65.2 177.8 64.6 177.9Q64 178 63.2 179.2Q62.5 180.5 56.9 196.4Q51.2 212.2 49.8 218.2Q48.2 224.2 48.2 225.8Q48.2 227.2 47.2 230.2Q46.2 233.2 46.2 239.9Q46.2 246.5 49.1 254.1Q52 261.8 52.6 261.8Q53.2 261.8 54.8 260Q56.2 258.2 59.2 252.8Q62.2 247.2 65.2 240.2Q68.2 233.2 70.4 225.4Q72.5 217.5 72.5 212.9Q72.5 208.2 70 197.8Q67.5 187.2 67.5 184.8Q67.5 182.2 66.9 180.4Q66.2 178.5 65.8 178.1Z"],"Dorsales":["M187.4 243.5Q186.8 243.5 177.1 257Q167.5 270.5 165 275.5Q162.5 280.5 160.9 285.4Q159.2 290.2 159.2 291.9Q159.2 293.5 160.9 296.9Q162.5 300.2 165 303.8Q167.5 307.2 173.4 312.1Q179.2 317 182.1 318.4Q185 319.8 186.6 321.1Q188.2 322.5 193.6 322.6Q199 322.8 197.8 315.5Q196.5 308.2 196 307.2Q195.5 306.2 195.5 304.2Q195.5 302.2 195 301.2Q194.5 300.2 194.5 296.8Q194.5 293.2 194 292.2Q193.5 291.2 193.5 278.9Q193.5 266.5 194 265.5Q194.5 264.5 195 257.8Q195.5 251 191.8 247.2Q188 243.5 187.4 243.5Z","M112 256.4Q102.8 244.2 102.1 244.4Q101.5 244.5 100.1 246.2Q98.8 248 97.5 248.1Q96.2 248.2 95.2 249.2Q94.2 250.2 95.2 253.9Q96.2 257.5 96.8 263Q97.2 268.5 97.8 269.5Q98.2 270.5 98.2 281.9Q98.2 293.2 97.8 294.2Q97.2 295.2 97.2 297.8Q97.2 300.2 96.2 304.2Q95.2 308.2 95.2 310.8Q95.2 313.2 94.2 316.2Q93.2 319.2 93.2 320.4Q93.2 321.5 93.8 322Q94.2 322.5 99.4 322.5Q104.5 322.5 112 317.2Q119.5 312 123.9 307.1Q128.2 302.2 130.4 297.9Q132.5 293.5 129.9 286Q127.2 278.5 124.2 273.5Q121.2 268.5 112 256.4Z","M214.9 195.2Q215.2 190 213.9 190.4Q212.5 190.8 211.2 193.9Q210 197 206.9 200Q203.8 203 201.4 204.5Q199 206 195.1 207.1Q191.2 208.2 189.8 208.2Q188.2 208.2 187.2 208.8Q186.2 209.2 182.4 209.2Q178.5 209.2 174.6 208.1Q170.8 207 165.8 204Q160.8 201 160.1 201.1Q159.5 201.2 160.5 203.8Q161.5 206.2 166.5 213.8Q171.5 221.2 176.8 227Q182 232.8 182.2 233.5Q182.5 234.2 189.2 240.5Q196 246.8 196.6 246.8Q197.2 246.8 197.8 246Q198.2 245.2 200 240Q201.8 234.8 206.5 224Q211.2 213.2 212.9 206.9Q214.5 200.5 214.9 195.2Z","M89.2 238.2Q92.5 245.8 95 244.9Q97.5 244 102.9 238.6Q108.2 233.2 116.2 222.8Q124.2 212.2 127.2 206.8Q130.2 201.2 130.1 200.6Q130 200 124 203.5Q118 207 114.1 208.1Q110.2 209.2 106.9 209.2Q103.5 209.2 100.4 208.5Q97.2 207.8 95.9 208Q94.5 208.2 92.6 207.4Q90.8 206.5 83.8 200.8Q76.8 195 76.1 195Q75.5 195 75.1 197.4Q74.8 199.8 75.5 201Q76.2 202.2 75.8 203.4Q75.2 204.5 76.1 205.4Q77 206.2 76.6 207.9Q76.2 209.5 78.9 216.4Q81.5 223.2 83.8 227Q86 230.8 89.2 238.2Z","M89.2 338.8Q87.2 348.2 88 348.5Q88.8 348.8 93.8 343.2Q98.8 337.8 101.2 336.2Q103.8 334.8 107.1 333.6Q110.5 332.5 114.9 332.5Q119.2 332.5 120.2 333Q121.2 333.5 122.2 333.1Q123.2 332.8 120.4 331Q117.5 329.2 112.5 327.8Q107.5 326.2 102.4 326.2Q97.2 326.2 95.8 326.8Q94.2 327.2 92.8 328.2Q91.2 329.2 89.2 338.8Z","M174.5 329.8Q171.8 331.2 172 331.9Q172.2 332.5 175.8 332.5Q179.2 332.5 180.2 333Q181.2 333.5 182.8 333.5Q184.2 333.5 188.1 335.1Q192 336.8 194 338.2Q196 339.8 200 344.2Q204 348.8 204.6 348.8Q205.2 348.8 205.4 347Q205.5 345.2 204 339.2Q202.5 333.2 201.5 331Q200.5 328.8 197.5 327.5Q194.5 326.2 189.9 326.2Q185.2 326.2 181.2 327.2Q177.2 328.2 174.5 329.8Z"],"_":["M135.2 8.2Q131.2 9.2 127.2 11.5Q123.2 13.8 121.4 15.6Q119.5 17.5 118 20Q116.5 22.5 114.9 28.9Q113.2 35.2 113.8 43.2Q114.2 51.2 113.9 51.6Q113.5 52 112.2 51.6Q111 51.2 110.6 51.8Q110.2 52.2 111.4 57.8Q112.5 63.2 113.9 65.6Q115.2 68 117.1 68.4Q119 68.8 119.5 69.2Q120 69.8 121.6 74.6Q123.2 79.5 123.2 82.5Q123.2 85.5 123.9 87.1Q124.5 88.8 129 87.1Q133.5 85.5 142.4 85.5Q151.2 85.5 155.8 87.1Q160.2 88.8 160.9 83.1Q161.5 77.5 162.6 74.1Q163.8 70.8 164.6 69.4Q165.5 68 166.9 67.6Q168.2 67.2 169.2 66.2Q170.2 65.2 171.4 61.9Q172.5 58.5 172.8 55.5Q173 52.5 170.8 51.4Q168.5 50.2 169 48.9Q169.5 47.5 169.5 38.9Q169.5 30.2 168.9 28.4Q168.2 26.5 165.2 21.5Q162.2 16.5 157.9 13.4Q153.5 10.2 148.5 8.8Q143.5 7.2 141.4 7.2Q139.2 7.2 135.2 8.2Z","M15.2 367.5Q10.2 366.2 9.8 366.8Q9.2 367.2 9.2 371.8Q9.2 376.2 8.8 377.2Q8.2 378.2 7.8 389.4Q7.2 400.5 8.9 406.4Q10.5 412.2 12 414.8Q13.5 417.2 17.4 421.1Q21.2 425 23.4 426.1Q25.5 427.2 25.6 426.6Q25.8 426 22.8 422Q19.8 418 17.6 413.1Q15.5 408.2 15.5 404.9Q15.5 401.5 16.6 398.1Q17.8 394.8 18.8 393.8Q19.8 392.8 20.5 392.6Q21.2 392.5 23.1 393.6Q25 394.8 26.5 399.8Q28 404.8 28.6 404.8Q29.2 404.8 29.4 403.5Q29.5 402.2 28.5 399.2Q27.5 396.2 27.5 391.2Q27.5 386.2 25.9 381.9Q24.2 377.5 23 375.8Q21.8 374 21 371.4Q20.2 368.8 15.2 367.5Z","M279 367.8Q278.5 367.2 274.4 367.2Q270.2 367.2 269.4 367.9Q268.5 368.5 268.2 370.8Q268 373 266.8 374.8Q265.5 376.5 263.4 381.4Q261.2 386.2 260.9 393Q260.5 399.8 261.2 399.6Q262 399.5 262.9 397.1Q263.8 394.8 264.8 393.8Q265.8 392.8 267 392.6Q268.2 392.5 269.6 393.6Q271 394.8 272.1 398.1Q273.2 401.5 273.2 404.4Q273.2 407.2 272.8 408.2Q272.2 409.2 272.1 411.1Q272 413 270.5 416Q269 419 266.2 422.2Q263.5 425.5 263.6 426.4Q263.8 427.2 264.6 427.1Q265.5 427 267.5 425.5Q269.5 424 273.4 419.1Q277.2 414.2 278.9 409.4Q280.5 404.5 280.5 403Q280.5 401.5 281 400.5Q281.5 399.5 281.5 395.4Q281.5 391.2 281 390.2Q280.5 389.2 280.5 381.2Q280.5 373.2 280 372.2Q279.5 371.2 279.5 369.8Q279.5 368.2 279 367.8Z","M218.8 689.2Q218 689 215.5 694Q213 699 210.6 701.4Q208.2 703.8 207.6 703.9Q207 704 205.9 703Q204.8 702 204 702.2Q203.2 702.5 203.2 707.9Q203.2 713.2 202.8 714.2Q202.2 715.2 202.2 718.4Q202.2 721.5 203.9 726.1Q205.5 730.8 207 730.1Q208.5 729.5 210.9 729.5Q213.2 729.5 215.6 730.6Q218 731.8 219.6 733.4Q221.2 735 222.1 735.1Q223 735.2 223.2 728.2Q223.5 721.2 221.5 713.2Q219.5 705.2 219.5 697.4Q219.5 689.5 218.8 689.2Z","M84.2 693.5Q82.8 690 82 690.2Q81.2 690.5 81.2 699.9Q81.2 709.2 79.8 715.2Q78.2 721.2 78.2 727.9Q78.2 734.5 78.6 735Q79 735.5 83.8 732.5Q88.5 729.5 90.9 729.5Q93.2 729.5 94.4 730.2Q95.5 731 96.1 730.9Q96.8 730.8 98.1 725.6Q99.5 720.5 99 719.4Q98.5 718.2 98.5 712.8Q98.5 707.2 98 706.2Q97.5 705.2 97.8 703.5Q98 701.8 97.5 701.5Q97 701.2 95.6 702.2Q94.2 703.2 92.5 702.6Q90.8 702 88.2 699.5Q85.8 697 84.2 693.5Z","M99 757.2Q100.5 755.5 100.5 753.9Q100.5 752.2 98.4 744.4Q96.2 736.5 95.4 735.1Q94.5 733.8 93 733Q91.5 732.2 88.4 733.5Q85.2 734.8 82.2 737.5Q79.2 740.2 78.5 740Q77.8 739.8 76.8 737.9Q75.8 736 74.9 736Q74 736 68.5 741.5Q63 747 59.6 748.9Q56.2 750.8 55.8 751.5Q55.2 752.2 55.8 753.1Q56.2 754 57.8 754.8Q59.2 755.5 65.2 756Q71.2 756.5 76.2 758.5Q81.2 760.5 87.4 760.5Q93.5 760.5 95.5 759.8Q97.5 759 99 757.2Z","M201.2 753.9Q201.2 755.5 202.8 757.2Q204.2 759 206.2 759.8Q208.2 760.5 213.9 760.5Q219.5 760.5 227 758Q234.5 755.5 237.5 755.5Q240.5 755.5 242.5 754.8Q244.5 754 245 753Q245.5 752 244.5 750.9Q243.5 749.8 238.6 746.4Q233.8 743 230.8 739.5Q227.8 736 226.9 736Q226 736 225.5 737.5Q225 739 223.9 739.5Q222.8 740 218.1 736.4Q213.5 732.8 211.9 732.5Q210.2 732.2 208.5 733.4Q206.8 734.5 206.1 735.5Q205.5 736.5 204.9 739.9Q204.2 743.2 202.8 747.8Q201.2 752.2 201.2 753.9Z"],"Glúteos":["M116.9 335.2Q113.2 335.2 109.8 336.2Q106.2 337.2 103.8 338.5Q101.2 339.8 97.9 342.6Q94.5 345.5 91 351.5Q87.5 357.5 86.4 361.4Q85.2 365.2 85.2 368.8Q85.2 372.2 84.8 373.9Q84.2 375.5 84.8 376.5Q85.2 377.5 85.2 380Q85.2 382.5 85.8 384.5Q86.2 386.5 88.9 391.9Q91.5 397.2 94.9 400.6Q98.2 404 101.2 405.8Q104.2 407.5 107.2 408.5Q110.2 409.5 114.4 410Q118.5 410.5 123 409.5Q127.5 408.5 131.5 406.2Q135.5 404 137.4 402.1Q139.2 400.2 141.2 396.8Q143.2 393.2 143.9 390.9Q144.5 388.5 144.5 373.4Q144.5 358.2 141.9 352.9Q139.2 347.5 135.9 344.1Q132.5 340.8 129.5 339Q126.5 337.2 123.5 336.2Q120.5 335.2 116.9 335.2Z","M175.9 335.2Q171.2 335.2 168.2 336.2Q165.2 337.2 162.2 339Q159.2 340.8 156.9 343.1Q154.5 345.5 152.5 349Q150.5 352.5 149.4 355.9Q148.2 359.2 148.2 373.4Q148.2 387.5 149.9 392.4Q151.5 397.2 152.5 398.8Q153.5 400.2 156.4 402.6Q159.2 405 164.2 407.2Q169.2 409.5 174.4 410Q179.5 410.5 183 409.5Q186.5 408.5 190.5 406.2Q194.5 404 198.9 399.1Q203.2 394.2 205.4 387.9Q207.5 381.5 207.5 373.4Q207.5 365.2 204.9 358.4Q202.2 351.5 199.4 347.6Q196.5 343.8 194 341.8Q191.5 339.8 188 338Q184.5 336.2 182.5 335.8Q180.5 335.2 175.9 335.2Z"],"Aductores":["M98.2 409Q94.8 407 94.8 407.8Q94.8 408.5 102.4 418.6Q110 428.8 112.5 433.8Q115 438.8 117.6 448.1Q120.2 457.5 120.2 468.4Q120.2 479.2 119.8 480.9Q119.2 482.5 121.1 483.4Q123 484.2 124.6 483.2Q126.2 482.2 130.4 465.9Q134.5 449.5 135 444Q135.5 438.5 136 437.5Q136.5 436.5 137 422.5Q137.5 408.5 136.8 408.2Q136 408 130.6 410.6Q125.2 413.2 119.9 413.8Q114.5 414.2 108.1 412.6Q101.8 411 98.2 409Z","M197.1 408.5Q197 408 194 409.5Q191 411 185.1 412.6Q179.2 414.2 173.9 413.8Q168.5 413.2 166.1 412.6Q163.8 412 160.9 410.5Q158 409 157.1 409.2Q156.2 409.5 156.2 419Q156.2 428.5 156.8 429.5Q157.2 430.5 157.2 433.5Q157.2 436.5 157.8 437.5Q158.2 438.5 158.2 441Q158.2 443.5 158.8 444.5Q159.2 445.5 159.8 450Q160.2 454.5 163.9 466.9Q167.5 479.2 168.1 480.2Q168.8 481.2 171.4 482.5Q174 483.8 174.8 483.5Q175.5 483.2 175.5 481.8Q175.5 480.2 175 479.2Q174.5 478.2 174.5 466.9Q174.5 455.5 175.5 451Q176.5 446.5 180.1 437.6Q183.8 428.8 190.5 418.9Q197.2 409 197.1 408.5Z"]},"knees":[]}},"F":{"front":{"w":270,"h":764,"groups":{"Pecho":["M97.1 146.4Q95.8 146.5 92.4 152.8Q89 159 87.6 160.6Q86.2 162.2 86.4 163.2Q86.5 164.2 88.2 166.5Q90 168.8 90.2 170Q90.5 171.2 95 177.8Q99.5 184.2 104.9 189.1Q110.2 194 115.8 197.5Q121.2 201 126.8 203.8Q132.2 206.5 133 206.5Q133.8 206.5 134.1 206Q134.5 205.5 134.5 187.4Q134.5 169.2 132.9 164.9Q131.2 160.5 129.9 158.6Q128.5 156.8 126.5 155.5Q124.5 154.2 117 152.2Q109.5 150.2 104 148.2Q98.5 146.2 97.1 146.4Z","M181.2 153.9Q177 146.5 175.6 146.4Q174.2 146.2 166.8 148.8Q159.2 151.2 156.2 151.8Q153.2 152.2 149.2 154Q145.2 155.8 144.4 156.6Q143.5 157.5 142 160.5Q140.5 163.5 139.9 165.9Q139.2 168.2 139.5 187.2Q139.8 206.2 146.6 203.1Q153.5 200 160.5 195Q167.5 190 170.4 187.1Q173.2 184.2 176.8 179.2Q180.2 174.2 181.5 171.5Q182.8 168.8 183.5 168Q184.2 167.2 184.9 164.2Q185.5 161.2 181.2 153.9Z","M215.8 194Q215.5 193 202.6 180.5Q189.8 168 189 166.5Q188.2 165 187.6 165Q187 165 183.5 172Q180 179 176 184Q172 189 168.5 192Q165 195 160.5 198Q156 201 147.9 205.2Q139.8 209.5 139.5 213Q139.2 216.5 139.9 217.9Q140.5 219.2 142.9 221.6Q145.2 224 151.2 227.2Q157.2 230.5 160.8 231.5Q164.2 232.5 168.9 232.5Q173.5 232.5 175.5 232Q177.5 231.5 180 230.2Q182.5 229 185.9 225.6Q189.2 222.2 190.8 219.8Q192.2 217.2 193.4 213.9Q194.5 210.5 194.5 205.4Q194.5 200.2 194 199.2Q193.5 198.2 193.5 195.4Q193.5 192.5 195.5 186.5Q197.5 180.5 198.2 180.1Q199 179.8 200 180.2Q201 180.8 205 184.8Q209 188.8 210.2 190.9Q211.5 193 213.2 194.2Q215 195.5 215.5 195.2Q216 195 215.8 194Z","M75.9 174.6Q70.8 179.2 70.8 180Q70.8 180.8 72.2 180.2Q73.8 179.8 74.9 180.2Q76 180.8 77.6 186.1Q79.2 191.5 79.2 196.4Q79.2 201.2 78.8 202.2Q78.2 203.2 78.8 207.9Q79.2 212.5 80.9 216.4Q82.5 220.2 85.9 224.1Q89.2 228 94.2 230.2Q99.2 232.5 104.9 232.5Q110.5 232.5 115 231Q119.5 229.5 125.4 225.9Q131.2 222.2 132.9 219.4Q134.5 216.5 134.4 213.5Q134.2 210.5 133.4 209.6Q132.5 208.8 123.1 203.9Q113.8 199 110.2 196.5Q106.8 194 101.8 189Q96.8 184 94.2 180.5Q91.8 177 88.8 171.5Q85.8 166 84.9 166Q84 166 82.5 168Q81 170 75.9 174.6Z"],"Cuádriceps":["M74.1 356Q73.5 356 71.9 360.1Q70.2 364.2 70.2 376.4Q70.2 388.5 70.8 389.5Q71.2 390.5 71.8 396.5Q72.2 402.5 74.8 413Q77.2 423.5 85.8 448.5Q94.2 473.5 94.4 474.9Q94.5 476.2 99.8 482Q105 487.8 105.2 488.5Q105.5 489.2 106.8 489.8Q108 490.2 108.9 487.5Q109.8 484.8 112 483Q114.2 481.2 116.4 474.4Q118.5 467.5 121.5 454Q124.5 440.5 125 434.5Q125.5 428.5 126 427.5Q126.5 426.5 126.5 423.5Q126.5 420.5 127 418.9Q127.5 417.2 124.4 410.4Q121.2 403.5 116.8 397.5Q112.2 391.5 100.9 380.1Q89.5 368.8 88.6 368.4Q87.8 368 83.6 363.9Q79.5 359.8 77.1 357.9Q74.8 356 74.1 356Z","M202.6 361.1Q200.8 356 200.1 356Q199.5 356 197.8 358Q196 360 191.1 363.9Q186.2 367.8 173.9 380.1Q161.5 392.5 157.5 398Q153.5 403.5 150.4 409.9Q147.2 416.2 147.8 417.9Q148.2 419.5 148.2 425Q148.2 430.5 149.2 434.5Q150.2 438.5 150.8 444Q151.2 449.5 153.8 459.5Q156.2 469.5 159.4 475.9Q162.5 482.2 165.5 486Q168.5 489.8 170.4 488.9Q172.2 488 176.2 481.6Q180.2 475.2 182 469Q183.8 462.8 185.5 459Q187.2 455.2 190.9 444.9Q194.5 434.5 197.5 424Q200.5 413.5 200.5 412Q200.5 410.5 202 405Q203.5 399.5 203.5 396Q203.5 392.5 204 391.5Q204.5 390.5 204.5 378.4Q204.5 366.2 202.6 361.1Z","M68.8 368.2Q68 368 66.6 372.6Q65.2 377.2 65.2 378.8Q65.2 380.2 63.8 386.2Q62.2 392.2 61.8 397.8Q61.2 403.2 60.8 404.2Q60.2 405.2 60.2 410.2Q60.2 415.2 59.8 416.2Q59.2 417.2 59.2 428.4Q59.2 439.5 59.8 440.5Q60.2 441.5 60.8 450.5Q61.2 459.5 62.8 466Q64.2 472.5 64.2 474.5Q64.2 476.5 68.2 493.5Q72.2 510.5 72.8 516.5Q73.2 522.5 73.9 524.6Q74.5 526.8 75.1 526.8Q75.8 526.8 80 521.5Q84.2 516.2 87.8 509.2Q91.2 502.2 91.4 500.4Q91.5 498.5 92 497.5Q92.5 496.5 92.5 487.4Q92.5 478.2 90.5 470.8Q88.5 463.2 85.1 454.6Q81.8 446 77.6 432.1Q73.5 418.2 73.5 416.8Q73.5 415.2 72.5 412.2Q71.5 409.2 71.5 406.8Q71.5 404.2 70.5 400.8Q69.5 397.2 69.5 394.8Q69.5 392.2 69 391.2Q68.5 390.2 69 379.4Q69.5 368.5 68.8 368.2Z","M207.6 371.1Q206.8 369 206 369.2Q205.2 369.5 205.2 384.4Q205.2 399.2 204.8 400.2Q204.2 401.2 203.8 406.2Q203.2 411.2 200.2 422.8Q197.2 434.2 194.1 443.1Q191 452 189.6 454.6Q188.2 457.2 184.8 470.2Q181.2 483.2 181.2 489.4Q181.2 495.5 182.9 500.9Q184.5 506.2 188 512.8Q191.5 519.2 194.6 523.2Q197.8 527.2 198.6 526.9Q199.5 526.5 199.5 524Q199.5 521.5 200 520.5Q200.5 519.5 201 514.5Q201.5 509.5 202.5 507Q203.5 504.5 204 500.5Q204.5 496.5 205.5 493.5Q206.5 490.5 207 486.5Q207.5 482.5 209.5 474.5Q211.5 466.5 211.5 464.5Q211.5 462.5 212.5 458.5Q213.5 454.5 213.5 450.5Q213.5 446.5 214 445.5Q214.5 444.5 214.5 439.5Q214.5 434.5 215 433.5Q215.5 432.5 215.5 429.9Q215.5 427.2 215 426.2Q214.5 425.2 214.5 417.2Q214.5 409.2 214 408.2Q213.5 407.2 213.5 403.2Q213.5 399.2 213 398.2Q212.5 397.2 212.5 395.2Q212.5 393.2 212 392.2Q211.5 391.2 211.5 389.2Q211.5 387.2 210 381.8Q208.5 376.2 208.5 374.8Q208.5 373.2 207.6 371.1Z","M180.1 503.4Q179 502.2 176 511.6Q173 521 171.1 525.1Q169.2 529.2 168.8 531.2Q168.2 533.2 168.2 538.9Q168.2 544.5 169.4 548.4Q170.5 552.2 172 554.8Q173.5 557.2 177.2 561Q181 564.8 182.9 567.5Q184.8 570.2 186.6 570.4Q188.5 570.5 190.2 569.9Q192 569.2 192.6 568.2Q193.2 567.2 195.5 560Q197.8 552.8 198.6 551.1Q199.5 549.5 199.5 541.9Q199.5 534.2 198.9 532.9Q198.2 531.5 195.5 528.8Q192.8 526 190.5 522.2Q188.2 518.5 187 517.2Q185.8 516 183.5 510.2Q181.2 504.5 180.1 503.4Z","M95.5 504.4Q94.8 503.2 94 503.6Q93.2 504 90.1 510.5Q87 517 85 520Q83 523 79.8 526.2Q76.5 529.5 74.9 532.9Q73.2 536.2 73.8 542.2Q74.2 548.2 73.4 549Q72.5 549.8 71 553.1Q69.5 556.5 69.4 557.9Q69.2 559.2 67.9 562.4Q66.5 565.5 63.4 575.4Q60.2 585.2 59.8 589.8Q59.2 594.2 58.8 595.2Q58.2 596.2 58.2 606.4Q58.2 616.5 59.4 621.1Q60.5 625.8 61.1 625.8Q61.8 625.8 66 622Q70.2 618.2 71 616.4Q71.8 614.5 71.6 612.5Q71.5 610.5 73 607Q74.5 603.5 74.5 601.5Q74.5 599.5 75 598.5Q75.5 597.5 75.1 595.8Q74.8 594 75 592Q75.2 590 74.5 589.1Q73.8 588.2 74.5 587.5Q75.2 586.8 75 586Q74.8 585.2 76.1 584.8Q77.5 584.2 77.5 580.8Q77.5 577.2 77 576.2Q76.5 575.2 76.8 572.4Q77 569.5 75.2 566.9Q73.5 564.2 73 559.9Q72.5 555.5 73.4 555Q74.2 554.5 75.1 555.1Q76 555.8 77.6 560.1Q79.2 564.5 79.4 565.9Q79.5 567.2 81.4 568.4Q83.2 569.5 85.1 569.9Q87 570.2 93.6 562.8Q100.2 555.2 101.9 551.9Q103.5 548.5 104 544.5Q104.5 540.5 105 539.5Q105.5 538.5 105.5 535.9Q105.5 533.2 104.4 529.4Q103.2 525.5 101 520.2Q98.8 515 97.5 510.2Q96.2 505.5 95.5 504.4Z"],"Hombros":["M92.9 145Q92.5 143.8 88 142Q83.5 140.2 75.4 141.2Q67.2 142.2 64.8 143.5Q62.2 144.8 58.4 148.6Q54.5 152.5 51.9 158.4Q49.2 164.2 49.2 167.2Q49.2 170.2 48.8 171.2Q48.2 172.2 48.2 177.4Q48.2 182.5 48.8 183.5Q49.2 184.5 49.2 187Q49.2 189.5 50 192.9Q50.8 196.2 51.6 196.1Q52.5 196 54.1 193.9Q55.8 191.8 57.6 190.4Q59.5 189 61.9 186.6Q64.2 184.2 64.5 183.5Q64.8 182.8 68 180Q71.2 177.2 71.5 176.5Q71.8 175.8 77.5 169.5Q83.2 163.2 86.2 158.8Q89.2 154.2 91.2 150.2Q93.2 146.2 92.9 145Z","M183.2 142.5Q180.2 143.8 180 144.6Q179.8 145.5 180.1 146.9Q180.5 148.2 185 155.8Q189.5 163.2 194.8 169Q200 174.8 200.2 175.5Q200.5 176.2 204.8 180Q209 183.8 209.2 184.5Q209.5 185.2 214.5 190.6Q219.5 196 220.5 196Q221.5 196 222 195.2Q222.5 194.5 222.5 192.5Q222.5 190.5 223 189.5Q223.5 188.5 223.5 177.9Q223.5 167.2 223 166.2Q222.5 165.2 222.4 163.4Q222.2 161.5 219.2 156Q216.2 150.5 213.9 148.1Q211.5 145.8 209 144.5Q206.5 143.2 203 142.2Q199.5 141.2 192.9 141.2Q186.2 141.2 183.2 142.5Z"],"Antebrazo y agarre":["M233.1 259.9Q232 259.2 231.6 259.8Q231.2 260.2 231.2 264.2Q231.2 268.2 230.2 271.8Q229.2 275.2 229.6 277.1Q230 279 229.6 279.6Q229.2 280.2 227 279.1Q224.8 278 221.8 275Q218.8 272 217.2 269.5Q215.8 267 215 267.2Q214.2 267.5 214.2 270.5Q214.2 273.5 214.9 275.4Q215.5 277.2 216.8 278.5Q218 279.8 218.6 281.1Q219.2 282.5 220.6 282.9Q222 283.2 221.8 284.8Q221.5 286.2 222.8 287.4Q224 288.5 225.4 288.6Q226.8 288.8 228.4 290.2Q230 291.8 231.2 291.8Q232.5 291.8 232.9 292.1Q233.2 292.5 233.2 295Q233.2 297.5 234.1 298.6Q235 299.8 235.8 303.5Q236.5 307.2 237.8 309Q239 310.8 241.5 316.2Q244 321.8 249.2 340Q254.5 358.2 255.4 358.9Q256.2 359.5 257.4 359.5Q258.5 359.5 259 358.9Q259.5 358.2 258.5 355.2Q257.5 352.2 257 347.8Q256.5 343.2 255.5 340.8Q254.5 338.2 254.5 335.8Q254.5 333.2 254 332.2Q253.5 331.2 253.5 329.2Q253.5 327.2 252.5 323.8Q251.5 320.2 251.5 317.2Q251.5 314.2 250.5 310.2Q249.5 306.2 249.5 303.2Q249.5 300.2 249 299.2Q248.5 298.2 248.5 296.2Q248.5 294.2 247.5 290.2Q246.5 286.2 243.4 278.9Q240.2 271.5 239.5 270.8Q238.8 270 236.5 265.2Q234.2 260.5 233.1 259.9Z","M41.4 262.1Q41.2 260 40.6 260Q40 260 38.8 261.2Q37.5 262.5 32.5 272.5Q27.5 282.5 26.4 285.9Q25.2 289.2 25.2 290.8Q25.2 292.2 24.2 295.8Q23.2 299.2 22.8 304.8Q22.2 310.2 21.8 311.2Q21.2 312.2 21.2 314.8Q21.2 317.2 20.2 321.2Q19.2 325.2 19.2 327.2Q19.2 329.2 15.8 342.8Q12.2 356.2 13.2 357.4Q14.2 358.5 15.4 358Q16.5 357.5 21.1 343.1Q25.8 328.8 27 326.5Q28.2 324.2 29.5 320.5Q30.8 316.8 34.2 310.2Q37.8 303.8 39.5 302.2Q41.2 300.8 40.9 300Q40.5 299.2 40.6 297.6Q40.8 296 41.8 295.4Q42.8 294.8 44 294.9Q45.2 295 46.2 294.1Q47.2 293.2 51.8 286.8Q56.2 280.2 57.4 277.9Q58.5 275.5 58.5 274Q58.5 272.5 59 271.4Q59.5 270.2 59.1 269.6Q58.8 269 58.1 269Q57.5 269 56.1 271Q54.8 273 50.1 276.8Q45.5 280.5 45.2 281.8Q45 283 44.1 283.5Q43.2 284 42.9 283.6Q42.5 283.2 42.5 274.8Q42.5 266.2 42 265.2Q41.5 264.2 41.4 262.1Z","M57.9 285.8Q58.2 281 57.6 281Q57 281 56.2 281.8Q55.5 282.5 54.2 284.8Q53 287 45.8 296.8Q38.5 306.5 35.5 312.5Q32.5 318.5 32.2 319.8Q32 321 30.8 322.8Q29.5 324.5 23.9 340.9Q18.2 357.2 19.2 358.4Q20.2 359.5 21.2 359.2Q22.2 359 23.5 355.4Q24.8 351.8 28.8 343.8Q32.8 335.8 36 331Q39.2 326.2 40 324.5Q40.8 322.8 42 321.5Q43.2 320.2 44 318.5Q44.8 316.8 46 315.5Q47.2 314.2 50.2 308.8Q53.2 303.2 55.4 296.9Q57.5 290.5 57.9 285.8Z","M216.1 282Q215.5 282 215.4 285.2Q215.2 288.5 217.4 295.4Q219.5 302.2 224 310.8Q228.5 319.2 233.2 326.5Q238 333.8 241.5 340.8Q245 347.8 247.2 353.5Q249.5 359.2 251 359.9Q252.5 360.5 253 360.1Q253.5 359.8 253.5 358.5Q253.5 357.2 251.5 349.8Q249.5 342.2 243.4 327.4Q237.2 312.5 233.2 306Q229.2 299.5 225.5 294.8Q221.8 290 221 287.8Q220.2 285.5 218.5 283.8Q216.8 282 216.1 282Z"],"Aductores":["M179.9 482.2Q180.2 479 179.4 479.2Q178.5 479.5 175.8 484.1Q173 488.8 171.1 490Q169.2 491.2 168.6 491.1Q168 491 165.9 488.5Q163.8 486 162 482.8Q160.2 479.5 159.2 479.5Q158.2 479.5 158.2 481.5Q158.2 483.5 159.8 489Q161.2 494.5 161.2 496.5Q161.2 498.5 161.8 499.5Q162.2 500.5 162.2 502.5Q162.2 504.5 162.8 505.5Q163.2 506.5 163.2 508.5Q163.2 510.5 163.8 511.5Q164.2 512.5 164.8 518.5Q165.2 524.5 165.6 525.1Q166 525.8 166.8 525.6Q167.5 525.5 169.4 521.4Q171.2 517.2 174.4 507.9Q177.5 498.5 177.5 496Q177.5 493.5 178 492.5Q178.5 491.5 178.5 489.5Q178.5 487.5 179 486.5Q179.5 485.5 179.9 482.2Z","M96.4 480.5Q95.8 480.5 95.5 486.5Q95.2 492.5 96.2 497Q97.2 501.5 101.6 513.6Q106 525.8 106.6 525.8Q107.2 525.8 108.4 519.1Q109.5 512.5 110 511.5Q110.5 510.5 110.5 508Q110.5 505.5 111 504.5Q111.5 503.5 111.5 501.5Q111.5 499.5 112 498.5Q112.5 497.5 113 493.4Q113.5 489.2 113 488.8Q112.5 488.2 111.2 488.2Q110 488.2 110.1 489.8Q110.2 491.2 109.8 491.8Q109.2 492.2 108.5 492.1Q107.8 492 106.2 491Q104.8 490 104.5 489.2Q104.2 488.5 100.6 484.5Q97 480.5 96.4 480.5Z"],"Gemelos y tobillo":["M101.1 560.8Q100.8 560.2 99.6 560.9Q98.5 561.5 95.5 565.5Q92.5 569.5 91 572.5Q89.5 575.5 88.4 579.4Q87.2 583.2 87.2 591.9Q87.2 600.5 88.2 605Q89.2 609.5 91.4 614.9Q93.5 620.2 96.1 623.8Q98.8 627.2 99.5 627.1Q100.2 627 101.2 625.1Q102.2 623.2 103.9 617.9Q105.5 612.5 105.5 601.9Q105.5 591.2 104 585.8Q102.5 580.2 102.5 577.8Q102.5 575.2 102 574.2Q101.5 573.2 101.5 567.2Q101.5 561.2 101.1 560.8Z","M172.1 561Q171.5 561 171.4 566.1Q171.2 571.2 170.8 572.2Q170.2 573.2 170.2 575.2Q170.2 577.2 169.8 578.2Q169.2 579.2 169.2 581.2Q169.2 583.2 168.2 587.2Q167.2 591.2 167.2 593.8Q167.2 596.2 166.8 597.2Q166.2 598.2 166.2 604.9Q166.2 611.5 168.4 618.4Q170.5 625.2 171.2 626.5Q172 627.8 172.6 627.8Q173.2 627.8 176.8 623Q180.2 618.2 182.9 611.4Q185.5 604.5 185.5 602Q185.5 599.5 186 598.5Q186.5 597.5 186.5 591.4Q186.5 585.2 185.4 580.9Q184.2 576.5 182.8 573.5Q181.2 570.5 177 565.8Q172.8 561 172.1 561Z","M191.9 581.6Q192.2 572 190.8 572.1Q189.2 572.2 187.8 573.2Q186.2 574.2 187.2 577.4Q188.2 580.5 188.2 584.5Q188.2 588.5 188.8 589.5Q189.2 590.5 188.8 595.9Q188.2 601.2 187.2 605.8Q186.2 610.2 183.6 616.1Q181 622 180 623.5Q179 625 176.1 627.6Q173.2 630.2 175.8 637.9Q178.2 645.5 178.2 647Q178.2 648.5 179.2 651.5Q180.2 654.5 180.2 656.5Q180.2 658.5 181.2 662.5Q182.2 666.5 182.2 670.5Q182.2 674.5 182.8 675.5Q183.2 676.5 183.2 680.5Q183.2 684.5 183.8 685.5Q184.2 686.5 184.2 688.5Q184.2 690.5 186.2 692.5Q188.2 694.5 189.4 694.2Q190.5 694 192.9 691.6Q195.2 689.2 196.9 685.4Q198.5 681.5 198.5 679.5Q198.5 677.5 199 676.5Q199.5 675.5 199.5 673.5Q199.5 671.5 200 670.5Q200.5 669.5 201 665.5Q201.5 661.5 205.2 646.5Q209 631.5 208.8 630.6Q208.5 629.8 207.1 629.4Q205.8 629 204.8 628Q203.8 627 201.2 623Q198.8 619 196.6 613.1Q194.5 607.2 193.5 603.2Q192.5 599.2 192.5 596.2Q192.5 593.2 192 592.2Q191.5 591.2 191.9 581.6Z","M85.5 573.2Q84.5 572.2 83.4 572.2Q82.2 572.2 81.8 572.8Q81.2 573.2 81.2 582.8Q81.2 592.2 80.8 593.2Q80.2 594.2 79.8 598.2Q79.2 602.2 77.6 607.1Q76 612 73.5 617Q71 622 69.5 624Q68 626 64.6 628.6Q61.2 631.2 64.2 643.4Q67.2 655.5 67.2 657.5Q67.2 659.5 68.8 665.5Q70.2 671.5 70.2 674Q70.2 676.5 70.8 677.5Q71.2 678.5 71.8 683Q72.2 687.5 73.4 689.4Q74.5 691.2 76.4 692.9Q78.2 694.5 80.4 693.8Q82.5 693 84.5 689.8Q86.5 686.5 87 681Q87.5 675.5 88.5 672Q89.5 668.5 90 664Q90.5 659.5 92.5 653Q94.5 646.5 95 643.5Q95.5 640.5 97.5 635Q99.5 629.5 99.2 629Q99 628.5 97.9 628.2Q96.8 628 94.8 626Q92.8 624 90.8 620Q88.8 616 87.6 612.6Q86.5 609.2 86 605.2Q85.5 601.2 85 600.2Q84.5 599.2 84.5 590.9Q84.5 582.5 85.5 578.4Q86.5 574.2 85.5 573.2Z","M207.6 580.9Q206.8 580.5 206.1 581.8Q205.5 583 204.4 583Q203.2 583 201.6 586.4Q200 589.8 198.9 590.5Q197.8 591.2 198.5 592.6Q199.2 594 198.9 594.5Q198.5 595 197.9 594.5Q197.2 594 196.5 594.2Q195.8 594.5 195.9 595.8Q196 597 195.6 597.8Q195.2 598.5 195.8 599.5Q196.2 600.5 196.4 602.4Q196.5 604.2 197.4 605.4Q198.2 606.5 198.2 608.5Q198.2 610.5 198.8 612Q199.2 613.5 200.6 614.8Q202 616 202.1 617.9Q202.2 619.8 205.2 623.2Q208.2 626.8 209 627.1Q209.8 627.5 210.6 626.5Q211.5 625.5 211.5 623.5Q211.5 621.5 212.5 618Q213.5 614.5 213.5 604.9Q213.5 595.2 212.6 593.6Q211.8 592 211.9 591Q212 590 210.9 588.5Q209.8 587 209.1 584.1Q208.5 581.2 207.6 580.9Z"],"Bíceps":["M74.9 188.6Q73.2 184 72.6 184Q72 184 68.8 187.2Q65.5 190.5 64 193Q62.5 195.5 59.4 202.2Q56.2 209 53.4 217.5Q50.5 226 50 225.2Q49.5 224.5 50 223.9Q50.5 223.2 51 219.9Q51.5 216.5 54.1 209.6Q56.8 202.8 58.6 199.2Q60.5 195.8 60.9 193.8Q61.2 191.8 59.4 191.6Q57.5 191.5 56.8 192.8Q56 194 53.2 196.2Q50.5 198.5 49.4 201.4Q48.2 204.2 46.8 210.2Q45.2 216.2 45.2 218.2Q45.2 220.2 44.2 224.2Q43.2 228.2 43.2 231.8Q43.2 235.2 42.8 236.2Q42.2 237.2 42.2 244.2Q42.2 251.2 43.1 251.4Q44 251.5 44.4 249.6Q44.8 247.8 45.6 246.8Q46.5 245.8 46.9 246.2Q47.2 246.8 47.2 250.1Q47.2 253.5 48.6 258.9Q50 264.2 49.5 264.5Q49 264.8 47.4 262.5Q45.8 260.2 45 260.2Q44.2 260.2 43.8 260.8Q43.2 261.2 43.8 263Q44.2 264.8 44.2 268.1Q44.2 271.5 45.1 273Q46 274.5 47.2 274.5Q48.5 274.5 50 273.8Q51.5 273 52.9 271.1Q54.2 269.2 54.5 267.5Q54.8 265.8 57 263.5Q59.2 261.2 62.2 255.2Q65.2 249.2 68.9 238.9Q72.5 228.5 73 224.5Q73.5 220.5 74.5 217Q75.5 213.5 75.5 206.5Q75.5 199.5 76 198.5Q76.5 197.5 76.5 195.4Q76.5 193.2 74.9 188.6Z","M201.4 184.8Q199.5 183.8 199 184.1Q198.5 184.5 197.9 186.4Q197.2 188.2 197.2 190.8Q197.2 193.2 196.8 194.4Q196.2 195.5 196.8 196.5Q197.2 197.5 197.2 201.5Q197.2 205.5 197.8 206.5Q198.2 207.5 198.2 212Q198.2 216.5 199.2 219.5Q200.2 222.5 200.2 224Q200.2 225.5 202.4 232.4Q204.5 239.2 207.5 246.2Q210.5 253.2 213 257.8Q215.5 262.2 216.9 263.6Q218.2 265 219.1 265.1Q220 265.2 221.6 264.2Q223.2 263.2 224.4 260.4Q225.5 257.5 225.5 251.5Q225.5 245.5 225.9 245.1Q226.2 244.8 227.1 245.2Q228 245.8 228.4 248.1Q228.8 250.5 229.6 250.4Q230.5 250.2 230.5 246.2Q230.5 242.2 230 241.2Q229.5 240.2 229 232.2Q228.5 224.2 226.5 215.2Q224.5 206.2 223 202Q221.5 197.8 218.4 197.9Q215.2 198 214.5 197.4Q213.8 196.8 212.6 196.8Q211.5 196.8 207.4 191.2Q203.2 185.8 201.4 184.8Z","M228.2 269.1Q228.2 265 226.8 265.1Q225.2 265.2 221.9 266.5Q218.5 267.8 219 269.5Q219.5 271.2 220.9 272.6Q222.2 274 224.4 274.2Q226.5 274.5 227.4 273.9Q228.2 273.2 228.2 269.1Z"],"Core":["M97.1 235.5Q90.8 234 92.5 241.8Q94.2 249.5 94.8 254.5Q95.2 259.5 95.8 260.5Q96.2 261.5 96.2 266Q96.2 270.5 96.8 271.5Q97.2 272.5 97.2 273.9Q97.2 275.2 96.8 276.2Q96.2 277.2 96.2 280.8Q96.2 284.2 95.8 285.2Q95.2 286.2 95.2 287.8Q95.2 289.2 90.9 300.4Q86.5 311.5 86.4 313Q86.2 314.5 89.8 317.8Q93.2 321 96.1 322.4Q99 323.8 101.6 325.9Q104.2 328 110.1 330.6Q116 333.2 116.1 332.4Q116.2 331.5 113.9 327.4Q111.5 323.2 109.5 315.2Q107.5 307.2 107.5 301.8Q107.5 296.2 106.5 291.8Q105.5 287.2 105 277.8Q104.5 268.2 104 267.2Q103.5 266.2 103.5 259.8Q103.5 253.2 103 252.2Q102.5 251.2 103 244.1Q103.5 237 97.1 235.5Z","M182.2 237Q182 234.5 179.1 235.4Q176.2 236.2 174.8 236.2Q173.2 236.2 172 237.1Q170.8 238 171 248.6Q171.2 259.2 170.8 260.2Q170.2 261.2 170.2 265.2Q170.2 269.2 169.8 270.2Q169.2 271.2 169.2 274.2Q169.2 277.2 168.8 278.2Q168.2 279.2 168.2 284.2Q168.2 289.2 167.2 293.2Q166.2 297.2 166.2 300.2Q166.2 303.2 165.2 306.8Q164.2 310.2 164.2 312.2Q164.2 314.2 163.1 318.6Q162 323 161.1 324.1Q160.2 325.2 160.2 326.8Q160.2 328.2 159.5 330.2Q158.8 332.2 159.1 332.9Q159.5 333.5 165 330.8Q170.5 328 176 324.5Q181.5 321 185 317.2Q188.5 313.5 184 301.4Q179.5 289.2 179 285.2Q178.5 281.2 177.5 279.2Q176.5 277.2 177 275.4Q177.5 273.5 177.5 268.5Q177.5 263.5 178 262.5Q178.5 261.5 179.5 253.5Q180.5 245.5 181.5 242.5Q182.5 239.5 182.2 237Z","M134.8 226.9Q134 225.5 133.1 225.6Q132.2 225.8 130.6 227.4Q129 229 126.5 230.5Q124 232 121.1 233.1Q118.2 234.2 115.2 234.8Q112.2 235.2 110.4 236.9Q108.5 238.5 107.9 239.9Q107.2 241.2 107.2 243.8Q107.2 246.2 106.8 247.4Q106.2 248.5 106.8 249.5Q107.2 250.5 107.2 253Q107.2 255.5 108 256.9Q108.8 258.2 113.8 256Q118.8 253.8 123.1 252.6Q127.5 251.5 131.4 249.9Q135.2 248.2 135.4 238.2Q135.5 228.2 134.8 226.9Z","M141 226.4Q139.5 226 139.5 237.5Q139.5 249 141.9 249.2Q144.2 249.5 147.6 250.6Q151 251.8 158 255Q165 258.2 166.2 254.9Q167.5 251.5 167.5 246.4Q167.5 241.2 166.4 239.4Q165.2 237.5 164.4 236.9Q163.5 236.2 158.1 234.6Q152.8 233 149.8 231.5Q146.8 230 144.6 228.4Q142.5 226.8 141 226.4Z","M135 253.5Q134.5 252.8 132.4 253Q130.2 253.2 119.9 257.5Q109.5 261.8 108.8 264Q108 266.2 108.1 270.9Q108.2 275.5 108.9 277.9Q109.5 280.2 110.4 281.1Q111.2 282 112.8 282.8Q114.2 283.5 118.4 283.5Q122.5 283.5 123.5 283Q124.5 282.5 127 282.5Q129.5 282.5 131.5 282Q133.5 281.5 134.4 280.9Q135.2 280.2 135.4 267.2Q135.5 254.2 135 253.5Z","M145.6 254.4Q139.8 252.5 139.6 266.9Q139.5 281.2 140.4 281.9Q141.2 282.5 146.8 282.5Q152.2 282.5 153.2 283Q154.2 283.5 157.9 283.2Q161.5 283 162.9 281.6Q164.2 280.2 164.9 278.9Q165.5 277.5 165.4 270.5Q165.2 263.5 164.4 262.6Q163.5 261.8 157.5 259Q151.5 256.2 145.6 254.4Z","M116.9 286Q112.5 285.8 111.4 287.5Q110.2 289.2 110.2 293.9Q110.2 298.5 110.8 299.5Q111.2 300.5 111.2 302.5Q111.2 304.5 114.8 317.1Q118.2 329.8 119.1 330.8Q120 331.8 121.1 334.4Q122.2 337 125.8 338.2Q129.2 339.5 131.9 339.5Q134.5 339.5 135 339Q135.5 338.5 135.4 312Q135.2 285.5 134 285Q132.8 284.5 132 284.9Q131.2 285.2 127.2 285.2Q123.2 285.2 122.2 285.8Q121.2 286.2 116.9 286Z","M163 286.8Q162.5 286.2 157 286.2Q151.5 286.2 150.5 285.8Q149.5 285.2 146 285.2Q142.5 285.2 141.8 284.9Q141 284.5 140.1 284.9Q139.2 285.2 139.2 292.2Q139.2 299.2 138.8 300.2Q138.2 301.2 138.2 314.4Q138.2 327.5 138.8 328.5Q139.2 329.5 139.2 334Q139.2 338.5 139.8 339Q140.2 339.5 144.4 339Q148.5 338.5 150 337.8Q151.5 337 152.5 335.9Q153.5 334.8 157.5 322.6Q161.5 310.5 162 304.5Q162.5 298.5 163 297.5Q163.5 296.5 163.5 291.9Q163.5 287.2 163 286.8Z"],"_":["M126.5 9.5Q124.5 8.2 122.5 7.8Q120.5 7.2 116.4 7.8Q112.2 8.2 108.2 10.5Q104.2 12.8 102.4 14.6Q100.5 16.5 97.9 21.9Q95.2 27.2 94.2 31.8Q93.2 36.2 93.2 40.2Q93.2 44.2 92.8 45.2Q92.2 46.2 92.2 47.8Q92.2 49.2 91.2 53.2Q90.2 57.2 88.1 62.6Q86 68 84 71Q82 74 77.5 78.5Q73 83 70.9 84.5Q68.8 86 70.5 87.2Q72.2 88.5 74.4 88.5Q76.5 88.5 79 87.5Q81.5 86.5 82.2 86.9Q83 87.2 81.5 90.1Q80 93 77.5 95.5Q75 98 71.4 99.5Q67.8 101 69.6 104.6Q71.5 108.2 73.9 110.6Q76.2 113 78.2 114.2Q80.2 115.5 81.8 116Q83.2 116.5 87.4 116.5Q91.5 116.5 94 115.2Q96.5 114 99.4 111.6Q102.2 109.2 104.8 105.2Q107.2 101.2 108.4 98Q109.5 94.8 109.5 93Q109.5 91.2 108.4 87.9Q107.2 84.5 105 82.2Q102.8 80 101.1 74.6Q99.5 69.2 99.5 66.4Q99.5 63.5 101 61.5Q102.5 59.5 102 58.4Q101.5 57.2 101.5 49.4Q101.5 41.5 102.6 37.6Q103.8 33.8 106.2 29.2Q108.8 24.8 112.8 21.2Q116.8 17.8 119.8 16.2Q122.8 14.8 126.2 14Q129.8 13.2 129.9 12.9Q130 12.5 129.2 11.6Q128.5 10.8 126.5 9.5Z","M135.4 15.2Q133.2 15.2 129.2 16.2Q125.2 17.2 122.8 18.5Q120.2 19.8 117.2 21.8Q114.2 23.8 111.4 27.6Q108.5 31.5 106.4 37.4Q104.2 43.2 104.2 49.4Q104.2 55.5 104.8 56.5Q105.2 57.5 105.2 60Q105.2 62.5 105.8 64.4Q106.2 66.2 104.9 66.6Q103.5 67 103.4 68.8Q103.2 70.5 104.4 73.9Q105.5 77.2 107.8 79.1Q110 81 110.8 84.1Q111.5 87.2 114 91.8Q116.5 96.2 121.9 101.1Q127.2 106 129.8 107.2Q132.2 108.5 134.9 109Q137.5 109.5 142 107.2Q146.5 105 150.4 101.1Q154.2 97.2 157.2 91.8Q160.2 86.2 161 83.5Q161.8 80.8 163.5 79.5Q165.2 78.2 166.4 75.4Q167.5 72.5 168 69.5Q168.5 66.5 167 65.9Q165.5 65.2 166 58.9Q166.5 52.5 167 51.5Q167.5 50.5 167 45.9Q166.5 41.2 165.4 37.9Q164.2 34.5 162.2 31Q160.2 27.5 157.9 25.1Q155.5 22.8 152 20.5Q148.5 18.2 143 16.8Q137.5 15.2 135.4 15.2Z","M120.1 106Q119.5 106 119.4 107.2Q119.2 108.5 124.2 123Q129.2 137.5 129.4 138.9Q129.5 140.2 131.4 144.9Q133.2 149.5 133.9 152.9Q134.5 156.2 135.2 157.5Q136 158.8 136.6 158.8Q137.2 158.8 138.4 156.1Q139.5 153.5 141.5 144.5Q143.5 135.5 146 128.5Q148.5 121.5 149 118.5Q149.5 115.5 150.5 113Q151.5 110.5 151.5 109Q151.5 107.5 150.8 107.2Q150 107 146 109.5Q142 112 138.8 112.6Q135.5 113.2 133.1 112.6Q130.8 112 125.8 109Q120.8 106 120.1 106Z","M14.2 364.2Q12 364.2 11.1 367.2Q10.2 370.2 10.2 372.8Q10.2 375.2 9.8 376.2Q9.2 377.2 9.2 380.8Q9.2 384.2 8.2 388.2Q7.2 392.2 7.2 395.4Q7.2 398.5 8.8 404.5Q10.2 410.5 11.4 412.9Q12.5 415.2 15.9 419.1Q19.2 423 20.1 423.1Q21 423.2 21.1 422.4Q21.2 421.5 19 417.8Q16.8 414 15.6 410.6Q14.5 407.2 14.5 402.9Q14.5 398.5 15.6 395.6Q16.8 392.8 18.1 391.6Q19.5 390.5 20.2 390.6Q21 390.8 22 391.8Q23 392.8 23.5 394.2Q24 395.8 24.6 395.8Q25.2 395.8 25.4 390Q25.5 384.2 23 376.8Q20.5 369.2 20.4 367.5Q20.2 365.8 18.4 365Q16.5 364.2 14.2 364.2Z","M259.5 366.8Q258.5 365.2 257.4 365.2Q256.2 365.2 253.9 366.4Q251.5 367.5 248.4 376.4Q245.2 385.2 245.4 391.5Q245.5 397.8 246.2 397.6Q247 397.5 247.4 396.1Q247.8 394.8 248.8 393.8Q249.8 392.8 251 392.6Q252.2 392.5 253.1 393.6Q254 394.8 255.1 397.6Q256.2 400.5 256.2 404.4Q256.2 408.2 255.1 412.1Q254 416 251.2 420.8Q248.5 425.5 248.6 426.1Q248.8 426.8 249.2 426.8Q249.8 426.8 253 423Q256.2 419.2 258.2 415.2Q260.2 411.2 261.9 404.9Q263.5 398.5 263 397.4Q262.5 396.2 262.5 390.2Q262.5 384.2 262 383.2Q261.5 382.2 261 375.2Q260.5 368.2 259.5 366.8Z","M196.4 702.6Q196.2 695 195.6 695Q195 695 192.6 696.6Q190.2 698.2 188.1 697.6Q186 697 185.1 697.2Q184.2 697.5 184.2 702.4Q184.2 707.2 183.2 710.8Q182.2 714.2 182.4 718.5Q182.5 722.8 183.1 722.8Q183.8 722.8 185.6 721.1Q187.5 719.5 190.9 719.5Q194.2 719.5 195.5 720.1Q196.8 720.8 197.6 720.5Q198.5 720.2 198 718.8Q197.5 717.2 197.5 714.8Q197.5 712.2 197 711.2Q196.5 710.2 196.4 702.6Z","M76 697.1Q73.5 696 73.4 701.1Q73.2 706.2 72.2 709.8Q71.2 713.2 71 716.8Q70.8 720.2 71.6 720.4Q72.5 720.5 74.5 719.5Q76.5 718.5 77.9 718.5Q79.2 718.5 81.6 719.6Q84 720.8 85 721.8Q86 722.8 86.6 722.8Q87.2 722.8 87.4 719.5Q87.5 716.2 86.5 712.8Q85.5 709.2 85.4 702.6Q85.2 696 82.8 697.1Q80.2 698.2 79.4 698.2Q78.5 698.2 76 697.1Z","M82.9 723.1Q81.5 721.8 78.9 721.5Q76.2 721.2 74.8 722Q73.2 722.8 71.9 724.1Q70.5 725.5 67.2 732.8Q64 740 59.2 745.2Q54.5 750.5 54.1 751.4Q53.8 752.2 54 753.1Q54.2 754 58.2 755.2Q62.2 756.5 70.4 757Q78.5 757.5 79.5 757Q80.5 756.5 82 756.5Q83.5 756.5 85.9 754.9Q88.2 753.2 88.9 751.2Q89.5 749.2 88 743.8Q86.5 738.2 86.5 733.8Q86.5 729.2 85.4 726.9Q84.2 724.5 82.9 723.1Z","M188.8 722Q187.2 722.8 185.9 724.1Q184.5 725.5 183.9 726.9Q183.2 728.2 183.2 730.8Q183.2 733.2 181.8 739.8Q180.2 746.2 180.4 749.8Q180.5 753.2 182.9 754.9Q185.2 756.5 186.8 756.5Q188.2 756.5 189.2 757Q190.2 757.5 192.4 757.5Q194.5 757.5 195.5 757Q196.5 756.5 201.5 756.5Q206.5 756.5 209.5 755.8Q212.5 755 213.4 754.1Q214.2 753.2 214.2 752.4Q214.2 751.5 210 746.8Q205.8 742 202 733.8Q198.2 725.5 196.9 724.1Q195.5 722.8 194 722Q192.5 721.2 191.4 721.2Q190.2 721.2 188.8 722Z"],"Trapecios":["M179.2 139.6Q179.5 139 174.1 136.5Q168.8 134 163.8 130.5Q158.8 127 156.8 124Q154.8 121 154 118.4Q153.2 115.8 152.6 115.5Q152 115.2 147.1 133.2Q142.2 151.2 143.1 151.5Q144 151.8 147.8 150.1Q151.5 148.5 160 146.5Q168.5 144.5 171.5 143.5Q174.5 142.5 176.8 141.4Q179 140.2 179.2 139.6Z","M98.2 136.5Q92.5 139 95.4 140.8Q98.2 142.5 109.8 145.5Q121.2 148.5 125.6 150.6Q130 152.8 130.6 152.6Q131.2 152.5 125.5 134.4Q119.8 116.2 119.1 116.5Q118.5 116.8 117.8 119.4Q117 122 116 123.5Q115 125 112.5 127.5Q110 130 107 132Q104 134 98.2 136.5Z"],"Cadera":["M88.8 323Q84 320.2 80.1 330.8Q76.2 341.2 75.4 345.2Q74.5 349.2 77.9 353.1Q81.2 357 86.1 360.9Q91 364.8 97.6 371.4Q104.2 378 106.1 379.4Q108 380.8 108.2 381.5Q108.5 382.2 113.8 388Q119 393.8 122.2 399Q125.5 404.2 126.4 404.5Q127.2 404.8 128.1 399.6Q129 394.5 126.9 391.2Q124.8 388 117 368.8Q109.2 349.5 105.2 341.5Q101.2 333.5 97.4 329.6Q93.5 325.8 88.8 323Z","M191.5 321.4Q190.8 320.2 189.5 320.5Q188.2 320.8 182.8 324.8Q177.2 328.8 174.4 332.1Q171.5 335.5 169.5 339.5Q167.5 343.5 160.5 361Q153.5 378.5 152.8 381.2Q152 384 149.2 388.8Q146.5 393.5 147 399.1Q147.5 404.8 148.4 404.5Q149.2 404.2 152 399.5Q154.8 394.8 160 389Q165.2 383.2 165.5 382.5Q165.8 381.8 175.2 372.8Q184.8 363.8 185.6 363.4Q186.5 363 192.4 357.1Q198.2 351.2 198.9 350.1Q199.5 349 199.5 346.6Q199.5 344.2 195.9 333.4Q192.2 322.5 191.5 321.4Z","M112.2 337.5Q106.8 335 106.6 335.6Q106.5 336.2 110.8 345.5Q115 354.8 115.8 357.5Q116.5 360.2 122 373.2Q127.5 386.2 129.9 389.1Q132.2 392 133.8 392.8Q135.2 393.5 137.4 393.5Q139.5 393.5 141 392.8Q142.5 392 144.4 390.1Q146.2 388.2 149.2 382.2Q152.2 376.2 156 365.5Q159.8 354.8 164 345Q168.2 335.2 167.5 335.1Q166.8 335 158.5 338.6Q150.2 342.2 146.2 342.8Q142.2 343.2 141.2 343.8Q140.2 344.2 136.9 344.2Q133.5 344.2 132.5 343.8Q131.5 343.2 129.5 343.2Q127.5 343.2 122.6 341.6Q117.8 340 112.2 337.5Z"]},"knees":[[76,570,13,12],[198,570,13,12]]},"back":{"w":266,"h":766,"groups":{"Espalda alta":["M90.9 159.6Q88.2 158.5 88.1 159.5Q88 160.5 87.1 161.2Q86.2 162 86.1 162.8Q86 163.5 84.2 165Q82.5 166.5 82.1 167.9Q81.8 169.2 79.5 171.1Q77.2 173 77 174.1Q76.8 175.2 76 176Q75.2 176.8 73.9 177.1Q72.5 177.5 72.2 178.5Q72 179.5 68.8 182Q65.5 184.5 65.4 185.6Q65.2 186.8 68.9 198.5Q72.5 210.2 76 215.8Q79.5 221.2 83.9 224.4Q88.2 227.5 89.8 228Q91.2 228.5 95.4 228.5Q99.5 228.5 102.5 227.2Q105.5 226 108.5 224Q111.5 222 113.9 219.6Q116.2 217.2 117.8 215.2Q119.2 213.2 119.4 210.8Q119.5 208.2 117.9 201.9Q116.2 195.5 113.2 187.5Q110.2 179.5 108.8 177Q107.2 174.5 103.4 169.6Q99.5 164.8 96.5 162.8Q93.5 160.8 90.9 159.6Z","M173 162.4Q170.2 158.8 168.8 159.2Q167.2 159.8 164.2 161.8Q161.2 163.8 156.9 168.6Q152.5 173.5 150 178.5Q147.5 183.5 146.4 186.9Q145.2 190.2 142.8 200.8Q140.2 211.2 144.8 216.6Q149.2 222 154.2 225.2Q159.2 228.5 163.9 228.5Q168.5 228.5 170.5 228Q172.5 227.5 176.9 223.4Q181.2 219.2 183.8 215.2Q186.2 211.2 187.4 206.4Q188.5 201.5 189.5 199.5Q190.5 197.5 191 194.5Q191.5 191.5 193 188.5Q194.5 185.5 185.1 175.8Q175.8 166 173 162.4Z","M135.4 208.8Q132.2 208.8 132.2 218.8Q132.2 228.8 132.8 229.6Q133.2 230.5 133.2 277.6Q133.2 324.8 133.8 325.6Q134.2 326.5 134.2 333.5Q134.2 340.5 135.1 340.9Q136 341.2 140 337.4Q144 333.5 152.5 329.1Q161 324.8 160.1 323.6Q159.2 322.5 156.2 320.9Q153.2 319.2 149.5 315.6Q145.8 312 143.1 306.8Q140.5 301.5 140.5 292.4Q140.5 283.2 142.1 278.1Q143.8 273 146.6 268.5Q149.5 264 156 255.9Q162.5 247.8 162.4 247.1Q162.2 246.5 158.4 242.1Q154.5 237.8 152.5 234.2Q150.5 230.8 149.1 229.4Q147.8 228 146.5 225.2Q145.2 222.5 144 221.2Q142.8 220 142 216.9Q141.2 213.8 140.4 213.5Q139.5 213.2 139 212.4Q138.5 211.5 138.5 210.1Q138.5 208.8 135.4 208.8Z","M124.5 208.8Q121.8 208.8 122 210.8Q122.2 212.8 123.1 214.2Q124 215.8 124.1 217.8Q124.2 219.8 124.8 220.6Q125.2 221.5 124.9 223.6Q124.5 225.8 125.9 226.2Q127.2 226.8 127.2 217.8Q127.2 208.8 124.5 208.8Z","M120.6 216Q120 216 115.5 223Q111 230 108.8 232.8Q106.5 235.5 105.8 237.2Q105 239 102.2 242.2Q99.5 245.5 98.9 247.5Q98.2 249.5 104.6 256.6Q111 263.8 114.5 269.2Q118 274.8 119.6 278.1Q121.2 281.5 121.2 283.5Q121.2 285.5 121.8 286.5Q122.2 287.5 122.2 293.4Q122.2 299.2 121.1 303.1Q120 307 118.4 309.8Q116.8 312.5 117.5 313.5Q118.2 314.5 118.6 316.6Q119 318.8 118.6 322.5Q118.2 326.2 117.8 327.2Q117.2 328.2 117.2 330.9Q117.2 333.5 122.1 337.6Q127 341.8 127.6 341.8Q128.2 341.8 128.4 336Q128.5 330.2 128 329.2Q127.5 328.2 127.5 323.4Q127.5 318.5 128 317.5Q128.5 316.5 128.5 298.4Q128.5 280.2 128 277.9Q127.5 275.5 127.5 256.4Q127.5 237.2 127 236.2Q126.5 235.2 127 231.9Q127.5 228.5 126.1 228Q124.8 227.5 125 226.8Q125.2 226 124.4 225.1Q123.5 224.2 122.9 220.9Q122.2 217.5 121.8 216.8Q121.2 216 120.6 216Z"],"Antebrazo y agarre":["M220.1 294.4Q217 294.5 217.8 296.4Q218.5 298.2 221.8 302Q225 305.8 225.2 307Q225.5 308.2 227.2 310.5Q229 312.8 229.6 312.8Q230.2 312.8 229.9 306.5Q229.5 300.2 228.4 296.1Q227.2 292 226.6 292Q226 292 224.6 293.1Q223.2 294.2 220.1 294.4Z","M41.8 265.9Q41 264.5 40.1 264.6Q39.2 264.8 36.4 267.9Q33.5 271 32.9 270.5Q32.2 270 31.4 270.2Q30.5 270.5 27 278Q23.5 285.5 21.9 290.4Q20.2 295.2 20.2 297.2Q20.2 299.2 19.2 303.2Q18.2 307.2 18.2 310.2Q18.2 313.2 17.8 314.2Q17.2 315.2 17.2 317.8Q17.2 320.2 16.8 321.2Q16.2 322.2 16.2 324.8Q16.2 327.2 15.8 328.2Q15.2 329.2 14.2 340.2Q13.2 351.2 11.8 357.8Q10.2 364.2 11.2 365.4Q12.2 366.5 13.4 366.5Q14.5 366.5 15 366Q15.5 365.5 16.5 362Q17.5 358.5 17.5 357Q17.5 355.5 20 348Q22.5 340.5 23 337.5Q23.5 334.5 28 324.5Q32.5 314.5 33.2 311Q34 307.5 33.8 302Q33.5 296.5 34 296.1Q34.5 295.8 35.4 296.4Q36.2 297 37.5 296.4Q38.8 295.8 42.5 295.5Q46.2 295.2 50.4 288.9Q54.5 282.5 54.4 278.6Q54.2 274.8 53.5 274.6Q52.8 274.5 51 276.2Q49.2 278 46.5 275.5Q43.8 273 43.1 270.1Q42.5 267.2 41.8 265.9Z","M208.6 275.6Q207.8 275.5 207.4 276.4Q207 277.2 207.2 279.8Q207.5 282.2 209.5 285.8Q211.5 289.2 212.8 290.2Q214 291.2 213.9 292.2Q213.8 293.2 214.1 293.6Q214.5 294 217.8 293.6Q221 293.2 221.5 292.5Q222 291.8 223.8 290.9Q225.5 290 226 289.4Q226.5 288.8 226.6 287.5Q226.8 286.2 227.4 286.2Q228 286.2 228.1 289.9Q228.2 293.5 229.2 296.5Q230.2 299.5 230.2 302.5Q230.2 305.5 230.8 306.5Q231.2 307.5 231.8 312.5Q232.2 317.5 234.1 320.6Q236 323.8 236.2 325Q236.5 326.2 237.2 327Q238 327.8 238.2 329.5Q238.5 331.2 240.8 336Q243 340.8 246.6 352.6Q250.2 364.5 250.8 365Q251.2 365.5 252.6 365.4Q254 365.2 254.2 362.8Q254.5 360.2 251.5 348.2Q248.5 336.2 248.5 334.2Q248.5 332.2 247.5 328.8Q246.5 325.2 246.5 323.2Q246.5 321.2 245.5 317.8Q244.5 314.2 243.5 306.8Q242.5 299.2 240.9 293.9Q239.2 288.5 236.8 283Q234.2 277.5 232.2 274.2Q230.2 271 229.5 271Q228.8 271 228 271.6Q227.2 272.2 227.2 275.6Q227.2 279 226.9 279.5Q226.5 280 226 279.5Q225.5 279 225.5 276Q225.5 273 224.8 272.2Q224 271.5 223.1 271.6Q222.2 271.8 219.6 274.9Q217 278 215.6 278.6Q214.2 279.2 213.5 279.1Q212.8 279 211.1 277.4Q209.5 275.8 208.6 275.6Z","M209.2 290.2Q208.2 290 208.2 293.2Q208.2 296.5 210.4 302.9Q212.5 309.2 215.5 315.2Q218.5 321.2 227.2 333.5Q236 345.8 239 351.8Q242 357.8 243.2 361.5Q244.5 365.2 245.4 365.9Q246.2 366.5 247.6 366.4Q249 366.2 249.2 365.2Q249.5 364.2 243.4 347.9Q237.2 331.5 231.2 321.5Q225.2 311.5 219 303.8Q212.8 296 211.5 293.2Q210.2 290.5 209.2 290.2Z","M53.4 294.2Q53.2 292 52.6 292Q52 292 51.2 292.8Q50.5 293.5 49.2 295.8Q48 298 43.8 303.2Q39.5 308.5 34 318.5Q28.5 328.5 23.4 344.4Q18.2 360.2 17.8 362.9Q17.2 365.5 18 366.4Q18.8 367.2 20 366.8Q21.2 366.2 22 363Q22.8 359.8 26.8 350.8Q30.8 341.8 37.5 331.5Q44.2 321.2 46.8 316.2Q49.2 311.2 50.9 306.4Q52.5 301.5 52.5 300Q52.5 298.5 53 297.5Q53.5 296.5 53.4 294.2Z"],"Isquiosurales":["M196.4 398.2Q196.2 396 195.6 396Q195 396 194.2 396.8Q193.5 397.5 192.2 399.8Q191 402 188.5 404.5Q186 407 182.5 409Q179 411 173.6 412.6Q168.2 414.2 161.2 414.2Q154.2 414.2 152.8 415Q151.2 415.8 148.9 418.1Q146.5 420.5 144.4 425.4Q142.2 430.2 142.2 436.4Q142.2 442.5 142.8 443.5Q143.2 444.5 143.8 449.5Q144.2 454.5 147.2 466.5Q150.2 478.5 151.4 481.4Q152.5 484.2 157 489.6Q161.5 495 162.1 494.9Q162.8 494.8 164.5 492.5Q166.2 490.2 167.5 488Q168.8 485.8 170 484.5Q171.2 483.2 172.8 480.2Q174.2 477.2 174.4 475.4Q174.5 473.5 175.5 471Q176.5 468.5 177 465.5Q177.5 462.5 181.9 450.9Q186.2 439.2 186.9 436.4Q187.5 433.5 190.5 425Q193.5 416.5 194 412.5Q194.5 408.5 195 407.5Q195.5 406.5 195.5 404.5Q195.5 402.5 196 401.5Q196.5 400.5 196.4 398.2Z","M68.2 398Q67.8 398 68 401.2Q68.2 404.5 70.8 415Q73.2 425.5 75.9 432.9Q78.5 440.2 83.8 452.5Q89 464.8 90.1 468.1Q91.2 471.5 92.2 477Q93.2 482.5 94.6 483.2Q96 484 98.2 487.1Q100.5 490.2 102.9 492.6Q105.2 495 107.1 495.6Q109 496.2 112.2 486.4Q115.5 476.5 115.5 475Q115.5 473.5 117.5 467Q119.5 460.5 120 455Q120.5 449.5 121 448.5Q121.5 447.5 121.5 443.5Q121.5 439.5 122 438.5Q122.5 437.5 122.5 434.9Q122.5 432.2 119.9 426.4Q117.2 420.5 114.9 418.1Q112.5 415.8 111 415Q109.5 414.2 101.5 414.2Q93.5 414.2 91.1 413.6Q88.8 413 85.2 411.5Q81.8 410 78.8 408Q75.8 406 72.2 402Q68.8 398 68.2 398Z","M202.6 390.6Q199.8 380 199 380.2Q198.2 380.5 198.2 386.9Q198.2 393.2 197.8 394.2Q197.2 395.2 197.2 398.2Q197.2 401.2 196.8 402.2Q196.2 403.2 196.2 405.2Q196.2 407.2 195.8 408.2Q195.2 409.2 195.2 411.2Q195.2 413.2 194.2 416.2Q193.2 419.2 193.2 420.8Q193.2 422.2 192.2 426.2Q191.2 430.2 185.2 447.2Q179.2 464.2 177.2 473.2Q175.2 482.2 175.2 491.4Q175.2 500.5 177.4 507.9Q179.5 515.2 181.5 519.2Q183.5 523.2 187.8 529Q192 534.8 193.5 537.8Q195 540.8 195.8 540.5Q196.5 540.2 196.5 536.9Q196.5 533.5 197 532.5Q197.5 531.5 198 524.5Q198.5 517.5 202 502.5Q205.5 487.5 206 481Q206.5 474.5 207 473.5Q207.5 472.5 207.5 469.5Q207.5 466.5 208 465.5Q208.5 464.5 208.5 460.5Q208.5 456.5 209 455.5Q209.5 454.5 209.5 441.4Q209.5 428.2 209 427.2Q208.5 426.2 208.5 423.2Q208.5 420.2 208 419.2Q207.5 418.2 207.5 415.8Q207.5 413.2 207 412.2Q206.5 411.2 206 406.2Q205.5 401.2 202.6 390.6Z","M63.6 381.9Q62.8 381.5 62.5 383.9Q62.2 386.2 59.2 397.8Q56.2 409.2 56.2 413.2Q56.2 417.2 55.8 418.2Q55.2 419.2 55.2 425.2Q55.2 431.2 54.8 432.2Q54.2 433.2 54.2 437.4Q54.2 441.5 54.8 442.5Q55.2 443.5 55.2 451.5Q55.2 459.5 55.8 460.5Q56.2 461.5 56.8 468.5Q57.2 475.5 59.8 486.5Q62.2 497.5 62.2 499.5Q62.2 501.5 64.8 510Q67.2 518.5 68.8 529.5Q70.2 540.5 71.1 540.9Q72 541.2 73.4 538.5Q74.8 535.8 79 530Q83.2 524.2 86.2 517.2Q89.2 510.2 90.4 506Q91.5 501.8 91.5 493.5Q91.5 485.2 91 484.2Q90.5 483.2 90 478.8Q89.5 474.2 88.5 472.2Q87.5 470.2 86.4 465.4Q85.2 460.5 84 458.2Q82.8 456 77.1 441.1Q71.5 426.2 69.5 418.2Q67.5 410.2 67 405Q66.5 399.8 66 399Q65.5 398.2 65.6 395.2Q65.8 392.2 65.1 390.2Q64.5 388.2 64.5 385.2Q64.5 382.2 63.6 381.9Z","M174.1 508Q173.5 508 172.9 514.1Q172.2 520.2 168.8 532.2Q165.2 544.2 165.2 548.4Q165.2 552.5 167.1 557.6Q169 562.8 169.9 562.8Q170.8 562.8 172.2 561.2Q173.8 559.8 175.1 559.1Q176.5 558.5 177.8 558.6Q179 558.8 181 560.8Q183 562.8 185.1 568.6Q187.2 574.5 187.2 576.5Q187.2 578.5 187.6 579.1Q188 579.8 188.6 579.8Q189.2 579.8 189.4 573.1Q189.5 566.5 192 556.4Q194.5 546.2 193.9 544.4Q193.2 542.5 187 533.2Q180.8 524 178.2 518Q175.8 512 175.6 510.6Q175.5 509.2 175.1 508.6Q174.8 508 174.1 508Z","M93.9 511.6Q93.2 510 92.6 510Q92 510 90.5 514.5Q89 519 87 523Q85 527 80.8 532.8Q76.5 538.5 74.6 542.4Q72.8 546.2 75 554.4Q77.2 562.5 77.2 565Q77.2 567.5 77.8 568.5Q78.2 569.5 78.2 572.4Q78.2 575.2 77.8 576.2Q77.2 577.2 77.6 579Q78 580.8 78.6 580.8Q79.2 580.8 79.9 579.1Q80.5 577.5 80.5 575Q80.5 572.5 82.1 567.6Q83.8 562.8 85.2 561.2Q86.8 559.8 88.1 559.1Q89.5 558.5 91.2 558.6Q93 558.8 95 560.8Q97 562.8 97.6 562.8Q98.2 562.8 100.4 556.1Q102.5 549.5 102.5 546.4Q102.5 543.2 98.5 530.8Q94.5 518.2 94.5 515.8Q94.5 513.2 93.9 511.6Z"],"Trapecios":["M72.8 149.5Q66 149.8 66 166.1Q66 182.5 75.1 172.9Q84.2 163.2 85.4 161Q86.5 158.8 86.5 157.9Q86.5 157 85.5 155.6Q84.5 154.2 85.2 153.5Q86 152.8 92.9 157.1Q99.8 161.5 102.5 164.2Q105.2 167 108 171.1Q110.8 175.2 115 186.2Q119.2 197.2 119.2 199Q119.2 200.8 120.5 204.6Q121.8 208.5 124.5 208.5Q127.2 208.5 127.4 192.4Q127.5 176.2 127 175.4Q126.5 174.5 126.5 170.2Q126.5 166 126 165.1Q125.5 164.2 125.9 162.5Q126.2 160.8 126.8 161.2Q127.2 161.8 128.4 165.8Q129.5 169.8 130.9 170.2Q132.2 170.8 132.2 189.6Q132.2 208.5 135.4 208.5Q138.5 208.5 139 207.6Q139.5 206.8 139.5 204.9Q139.5 203 140.9 197.5Q142.2 192 146.2 182Q150.2 172 153.8 167.6Q157.2 163.2 160.1 160.9Q163 158.5 167 156.2Q171 154 171.5 154.4Q172 154.8 173.2 158Q174.5 161.2 180 167.1Q185.5 173 186.5 174.6Q187.5 176.2 189.5 177.8Q191.5 179.2 191.5 164.2Q191.5 149.2 187.9 149.2Q184.2 149.2 181.1 151.1Q178 153 176.9 153.1Q175.8 153.2 175.4 152.4Q175 151.5 176.1 150.9Q177.2 150.2 177.6 149.4Q178 148.5 173.9 147Q169.8 145.5 162.4 141.4Q155 137.2 151.8 134Q148.5 130.8 147 128.1Q145.5 125.5 145 123.2Q144.5 121 143.6 120.1Q142.8 119.2 141.9 119.8Q141 120.2 139.1 124Q137.2 127.8 135.8 129.8Q134.2 131.8 132.8 132.9Q131.2 134 130 136Q128.8 138 128.5 141Q128.2 144 127.9 144.5Q127.5 145 127 144.5Q126.5 144 126.4 140.5Q126.2 137 123.5 137.6Q120.8 138.2 117.8 137.6Q114.8 137 114.1 136.1Q113.5 135.2 113.6 134.5Q113.8 133.8 116.5 131.5Q119.2 129.2 119.9 128Q120.5 126.8 121 123.5Q121.5 120.2 120.9 119Q120.2 117.8 119.5 117.6Q118.8 117.5 117.4 118.8Q116 120 114.2 120.8Q112.5 121.5 110.8 126.2Q109 131 105 135Q101 139 90.2 144.1Q79.5 149.2 72.8 149.5Z"],"Hombros":["M65.8 166.2Q65.8 149.8 59.6 152.5Q53.5 155.2 51.6 156.9Q49.8 158.5 47.9 161Q46 163.5 43.6 169.2Q41.2 175 41.2 176.6Q41.2 178.2 40.8 179.1Q40.2 180 40.2 188.9Q40.2 197.8 40.9 199.2Q41.5 200.8 42.1 200.8Q42.8 200.8 47.8 195.8Q52.8 190.8 54.6 189.9Q56.5 189 58.6 186.9Q60.8 184.8 63.2 183.8Q65.8 182.8 65.8 166.2Z","M195.2 150.2Q191.8 149.2 191.8 164.4Q191.8 179.5 197 184.2Q202.2 189 203.6 189.4Q205 189.8 207.2 191.5Q209.5 193.2 213 197.6Q216.5 202 217.5 201.2Q218.5 200.5 218.5 195.4Q218.5 190.2 219 189.4Q219.5 188.5 219.5 186.1Q219.5 183.8 217.1 174.6Q214.8 165.5 212 161.6Q209.2 157.8 207.2 156.1Q205.2 154.5 202 152.9Q198.8 151.2 195.2 150.2Z"],"Aductores":["M94.5 484.6Q93.8 484.5 93.5 487.5Q93.2 490.5 93.8 491.5Q94.2 492.5 94.2 494.9Q94.2 497.2 93.2 500.4Q92.2 503.5 93.8 505Q95.2 506.5 96.2 513.5Q97.2 520.5 98.2 522.5Q99.2 524.5 101.2 532.4Q103.2 540.2 104 540.5Q104.8 540.8 105.6 537.1Q106.5 533.5 106.5 531Q106.5 528.5 107 527.5Q107.5 526.5 108 517.5Q108.5 508.5 109.5 505Q110.5 501.5 110.5 499.9Q110.5 498.2 110 497.8Q109.5 497.2 107.1 496.6Q104.8 496 102.2 493.5Q99.8 491 97.5 487.9Q95.2 484.8 94.5 484.6Z","M172.9 488.8Q172.2 485 171.6 485Q171 485 170.2 485.8Q169.5 486.5 168.2 488.8Q167 491 164.6 493.6Q162.2 496.2 161.5 496.1Q160.8 496 157.8 492.5Q154.8 489 154 489.2Q153.2 489.5 154.8 496Q156.2 502.5 156.2 504.5Q156.2 506.5 156.8 507.5Q157.2 508.5 157.2 511.5Q157.2 514.5 157.8 515.5Q158.2 516.5 158.8 523Q159.2 529.5 159.8 530.5Q160.2 531.5 160.8 535.5Q161.2 539.5 161.9 540.2Q162.5 541 163.4 540.6Q164.2 540.2 164.4 538.4Q164.5 536.5 167.5 527Q170.5 517.5 171 511Q171.5 504.5 172 503.5Q172.5 502.5 172.5 498.5Q172.5 494.5 173 493.5Q173.5 492.5 172.9 488.8Z"],"Gemelos y tobillo":["M74.1 561.1Q71.8 552 71.1 552Q70.5 552 70 552.8Q69.5 553.5 67.8 559.8Q66 566 62.6 574.6Q59.2 583.2 56.8 592.2Q54.2 601.2 54.2 603.8Q54.2 606.2 53.8 607.2Q53.2 608.2 53.8 616.4Q54.2 624.5 56.4 632.1Q58.5 639.8 60 639.4Q61.5 639 63.9 636.6Q66.2 634.2 68.2 631.2Q70.2 628.2 72.9 620.9Q75.5 613.5 76 609Q76.5 604.5 77 603.5Q77.5 602.5 77.5 592.4Q77.5 582.2 77 581.2Q76.5 580.2 76.5 575.2Q76.5 570.2 74.1 561.1Z","M196.4 553.1Q195.5 552.8 194.9 553.5Q194.2 554.2 193.2 558.2Q192.2 562.2 192.2 564.2Q192.2 566.2 191.8 567.2Q191.2 568.2 191.2 582.9Q191.2 597.5 191.8 598.5Q192.2 599.5 192.2 603Q192.2 606.5 193.8 613Q195.2 619.5 197.4 624.4Q199.5 629.2 201.5 632.2Q203.5 635.2 205.4 637.1Q207.2 639 208.5 639.2Q209.8 639.5 212.1 630.5Q214.5 621.5 214.5 613.4Q214.5 605.2 214 604.2Q213.5 603.2 213.5 600.8Q213.5 598.2 211.9 593.4Q210.2 588.5 209 586.2Q207.8 584 207 580.8Q206.2 577.5 204 573.2Q201.8 569 199.5 561.2Q197.2 553.5 196.4 553.1Z","M91.4 560.5Q90.2 560.2 87.9 562.4Q85.5 564.5 83.9 569.4Q82.2 574.2 82.2 576.2Q82.2 578.2 81.8 579.2Q81.2 580.2 81.2 592.4Q81.2 604.5 81.8 605.5Q82.2 606.5 82.2 609Q82.2 611.5 83.2 615.5Q84.2 619.5 85.9 623.9Q87.5 628.2 89.5 631.8Q91.5 635.2 93.4 637.1Q95.2 639 96.1 639.1Q97 639.2 97.6 638.8Q98.2 638.2 100.9 632.4Q103.5 626.5 103.5 623Q103.5 619.5 104 618.5Q104.5 617.5 104.5 610.9Q104.5 604.2 104 603.2Q103.5 602.2 103.5 600.2Q103.5 598.2 102 591.8Q100.5 585.2 99.5 583.2Q98.5 581.2 98 575.8Q97.5 570.2 95.9 566.4Q94.2 562.5 93.4 561.6Q92.5 560.8 91.4 560.5Z","M178.8 561.8Q177.2 560.8 176.6 560.9Q176 561 174.2 562.8Q172.5 564.5 171.4 566.4Q170.2 568.2 170.2 573.2Q170.2 578.2 167.2 591.2Q164.2 604.2 164.2 612.4Q164.2 620.5 164.8 621.5Q165.2 622.5 165.2 625Q165.2 627.5 166.4 630.9Q167.5 634.2 168.2 635Q169 635.8 169.8 637.8Q170.5 639.8 171.1 639.8Q171.8 639.8 174.5 637Q177.2 634.2 179.2 630.8Q181.2 627.2 182.9 622.4Q184.5 617.5 185 613.5Q185.5 609.5 186 608.5Q186.5 607.5 186.5 595.9Q186.5 584.2 186 583.2Q185.5 582.2 185.5 579.8Q185.5 577.2 184.4 572.9Q183.2 568.5 181.8 565.6Q180.2 562.8 178.8 561.8Z","M189.1 582Q188.5 582 188.4 595.6Q188.2 609.2 187.8 610.2Q187.2 611.2 187.2 613.2Q187.2 615.2 186.2 619.2Q185.2 623.2 183.1 628.1Q181 633 178.5 636Q176 639 174 640Q172 641 171.9 641.8Q171.8 642.5 175 654Q178.2 665.5 178.2 667Q178.2 668.5 180.2 677Q182.2 685.5 182.8 691.5Q183.2 697.5 184.8 699.8Q186.2 702 188.1 702.6Q190 703.2 192.1 701.8Q194.2 700.2 195.8 698.2Q197.2 696.2 197.9 694.4Q198.5 692.5 199 686Q199.5 679.5 201.5 671.5Q203.5 663.5 203.5 662Q203.5 660.5 206 651.4Q208.5 642.2 206.6 641.1Q204.8 640 202.8 638Q200.8 636 197.1 629.1Q193.5 622.2 192 615.8Q190.5 609.2 190.5 606.9Q190.5 604.5 191 603.5Q191.5 602.5 191 600.4Q190.5 598.2 190.5 590.8Q190.5 583.2 190.1 582.6Q189.8 582 189.1 582Z","M79.1 608Q78.5 608 77.9 609.5Q77.2 611 76.8 615.1Q76.2 619.2 74.1 624.6Q72 630 68.5 634.5Q65 639 62.4 640.2Q59.8 641.5 59.5 642Q59.2 642.5 62.8 655.5Q66.2 668.5 66.2 670.5Q66.2 672.5 67.8 677.5Q69.2 682.5 69.2 684.5Q69.2 686.5 69.8 687.5Q70.2 688.5 70.2 690.5Q70.2 692.5 70.9 694.9Q71.5 697.2 73.9 699.6Q76.2 702 78.4 702.8Q80.5 703.5 82.4 701.9Q84.2 700.2 85.4 696.9Q86.5 693.5 86.5 690Q86.5 686.5 88 680Q89.5 673.5 89.5 671.5Q89.5 669.5 93 655.4Q96.5 641.2 94.1 640.1Q91.8 639 89.8 636.5Q87.8 634 85.1 628.1Q82.5 622.2 81.5 617.8Q80.5 613.2 80.5 611.2Q80.5 609.2 80.1 608.6Q79.8 608 79.1 608Z"],"Tríceps":["M59.6 191.1Q60 189 58.1 189.9Q56.2 190.8 51.4 195.6Q46.5 200.5 44 204Q41.5 207.5 38.4 221.4Q35.2 235.2 35.2 241.2Q35.2 247.2 34.8 248.2Q34.2 249.2 34.8 250.4Q35.2 251.5 35.2 252.9Q35.2 254.2 34.8 255.2Q34.2 256.2 34.4 260.5Q34.5 264.8 35.4 264.5Q36.2 264.2 38.8 260.2Q41.2 256.2 41.4 254.4Q41.5 252.5 45.5 236.5Q49.5 220.5 52.1 212.1Q54.8 203.8 57 198.5Q59.2 193.2 59.6 191.1Z","M200.1 188.9Q199.5 188.8 197 190.6Q194.5 192.5 193.4 195.9Q192.2 199.2 192.2 200.8Q192.2 202.2 191.2 205.8Q190.2 209.2 190.2 215.9Q190.2 222.5 190.8 223.5Q191.2 224.5 191.2 226.5Q191.2 228.5 192.8 235Q194.2 241.5 197.4 249.9Q200.5 258.2 204 264.8Q207.5 271.2 208.9 272.6Q210.2 274 212.1 274.6Q214 275.2 215.6 273.8Q217.2 272.2 217.9 270.4Q218.5 268.5 218.5 261.1Q218.5 253.8 218.9 253.2Q219.2 252.8 220.1 253.8Q221 254.8 222 257.8Q223 260.8 222.1 262.5Q221.2 264.2 221.2 266.9Q221.2 269.5 221.8 270Q222.2 270.5 223.4 270.5Q224.5 270.5 225 270Q225.5 269.5 226 264.9Q226.5 260.2 226 259.2Q225.5 258.2 225.5 254.2Q225.5 250.2 225 249.2Q224.5 248.2 224 241.8Q223.5 235.2 223 234.2Q222.5 233.2 222.5 231.8Q222.5 230.2 221.5 226.8Q220.5 223.2 220.5 221.2Q220.5 219.2 218.9 212.9Q217.2 206.5 215 204.2Q212.8 202 212.5 201.2Q212.2 200.5 206.5 194.8Q200.8 189 200.1 188.9Z","M65.1 196.1Q63.8 192 63.1 192Q62.5 192 60 197.8Q57.5 203.5 52.4 219.9Q47.2 236.2 46.8 239.8Q46.2 243.2 45.2 245.6Q44.2 248 44.2 250.1Q44.2 252.2 43.8 253.2Q43.2 254.2 43.8 261.9Q44.2 269.5 44.8 271.1Q45.2 272.8 46.9 273.4Q48.5 274 50 273.5Q51.5 273 52.9 271.6Q54.2 270.2 56.8 264.8Q59.2 259.2 62.4 249.9Q65.5 240.5 66.5 234.5Q67.5 228.5 68 227.5Q68.5 226.5 68.5 219.4Q68.5 212.2 68 211.2Q67.5 210.2 67 205.2Q66.5 200.2 65.1 196.1Z"],"Dorsales":["M174.5 248Q173.8 248 167.5 251.4Q161.2 254.8 153.4 265.1Q145.5 275.5 144.4 278.4Q143.2 281.2 143.2 283.2Q143.2 285.2 142.8 286.2Q142.2 287.2 142.2 292.4Q142.2 297.5 142.8 298.5Q143.2 299.5 143.2 301Q143.2 302.5 144.4 304.9Q145.5 307.2 149.4 311.6Q153.2 316 160.2 319.8Q167.2 323.5 171.6 323.9Q176 324.2 176.2 323.1Q176.5 322 173.6 317Q170.8 312 168.6 305.6Q166.5 299.2 166.5 289.4Q166.5 279.5 168.5 271Q170.5 262.5 173 256Q175.5 249.5 175.4 248.8Q175.2 248 174.5 248Z","M86.6 248.6Q85.8 248.5 85.5 249Q85.2 249.5 87.8 256Q90.2 262.5 90.2 263.5Q90.2 264.5 92.2 270Q94.2 275.5 94.2 277.5Q94.2 279.5 94.8 280.5Q95.2 281.5 95.2 290.9Q95.2 300.2 93.6 306.1Q92 312 89.4 317.4Q86.8 322.8 87.1 323.1Q87.5 323.5 91.5 323.5Q95.5 323.5 99.5 321.8Q103.5 320 106.5 318Q109.5 316 112.4 312.6Q115.2 309.2 117.4 304.9Q119.5 300.5 119.5 292.9Q119.5 285.2 116.4 278.4Q113.2 271.5 110.2 267.5Q107.2 263.5 101.9 258.1Q96.5 252.8 94.6 252.4Q92.8 252 90.1 250.4Q87.5 248.8 86.6 248.6Z","M117.4 320.1Q117.2 314.8 115.8 314.8Q114.2 314.8 111.1 317.9Q108 321 104.6 322.9Q101.2 324.8 101.1 325.5Q101 326.2 102.5 326.5Q104 326.8 109 329.1Q114 331.5 115 331.4Q116 331.2 116.8 328.4Q117.5 325.5 117.4 320.1Z","M74.1 217Q73.5 217 73.4 217.8Q73.2 218.5 75.4 224.9Q77.5 231.2 80 237.2Q82.5 243.2 83.9 244.4Q85.2 245.5 90.1 247.4Q95 249.2 97.6 246.2Q100.2 243.2 105.2 235.8Q110.2 228.2 108.8 228.2Q107.2 228.2 105.6 229.1Q104 230 102.1 230.1Q100.2 230.2 99.2 230.8Q98.2 231.2 93.9 230.2Q89.5 229.2 84.6 226.1Q79.8 223 77.2 220Q74.8 217 74.1 217Z","M185.4 217.8Q185.2 217 184.6 217Q184 217 179 222.5Q174 228 170.1 229.6Q166.2 231.2 163.9 231.2Q161.5 231.2 157.2 229.4Q153 227.5 152.2 227.6Q151.5 227.8 151.5 228.5Q151.5 229.2 152.8 230Q154 230.8 158 235.2Q162 239.8 163 241.4Q164 243 163.8 245.1Q163.5 247.2 164.4 248.1Q165.2 249 166.1 249.1Q167 249.2 172.1 246.2Q177.2 243.2 179.9 235.9Q182.5 228.5 182.5 227.5Q182.5 226.5 184 222.5Q185.5 218.5 185.4 217.8Z","M154.5 332.9Q151.8 334.5 152.1 335Q152.5 335.5 159.9 335.5Q167.2 335.5 169.6 336.1Q172 336.8 176.5 339.2Q181 341.8 184 344.8Q187 347.8 187.6 347.6Q188.2 347.5 187.2 344Q186.2 340.5 183.8 335.5Q181.2 330.5 179.4 329.4Q177.5 328.2 171.9 328.2Q166.2 328.2 161.8 329.8Q157.2 331.2 154.5 332.9Z","M77 342Q74.5 348.5 75.1 348.6Q75.8 348.8 77.2 346.8Q78.8 344.8 81.2 342.8Q83.8 340.8 88.8 338.2Q93.8 335.8 95.6 335.6Q97.5 335.5 98.5 335Q99.5 334.5 101.9 334.5Q104.2 334.5 105.2 335Q106.2 335.5 107.9 335.5Q109.5 335.5 109.9 335.1Q110.2 334.8 108.4 333.5Q106.5 332.2 101 330.2Q95.5 328.2 89.9 328.2Q84.2 328.2 81.9 331.9Q79.5 335.5 77 342Z"],"_":["M129.8 9.4Q125.5 7.2 122.9 7.8Q120.2 8.2 118.8 9Q117.2 9.8 114.4 12.6Q111.5 15.5 109.4 20.4Q107.2 25.2 106.8 29.2Q106.2 33.2 105.8 34.2Q105.2 35.2 105.2 47.4Q105.2 59.5 105.8 60.5Q106.2 61.5 106.8 66Q107.2 70.5 110.4 80.9Q113.5 91.2 117.8 101Q122 110.8 123.1 115.1Q124.2 119.5 123.8 123.4Q123.2 127.2 122.1 129.6Q121 132 119.9 133.2Q118.8 134.5 119.1 135Q119.5 135.5 122.5 135Q125.5 134.5 127.5 133.2Q129.5 132 131.9 129.6Q134.2 127.2 136.8 122.8Q139.2 118.2 140.4 114.9Q141.5 111.5 141.5 110Q141.5 108.5 142.5 106.1Q143.5 103.8 143.5 101.1Q143.5 98.5 144 97.6Q144.5 96.8 144.6 83.5Q144.8 70.2 145.1 70Q145.5 69.8 145.9 70.2Q146.2 70.8 146.2 84.5Q146.2 98.2 145.8 99.1Q145.2 100 145.5 102.6Q145.8 105.2 146.6 105.1Q147.5 105 148.9 103.1Q150.2 101.2 150.8 99.8Q151.2 98.2 150.2 98.1Q149.2 98 149 97.5Q148.8 97 150.5 95.5Q152.2 94 153 91.4Q153.8 88.8 155.5 87.9Q157.2 87 158.8 84.1Q160.2 81.2 160.9 78.9Q161.5 76.5 161.4 74.2Q161.2 72 160.6 72Q160 72 159.2 73Q158.5 74 158 73.5Q157.5 73 159 66.2Q160.5 59.5 160.5 55.9Q160.5 52.2 160 51.2Q159.5 50.2 159.5 48.8Q159.5 47.2 157.4 41.9Q155.2 36.5 151.9 32.6Q148.5 28.8 146.4 27.6Q144.2 26.5 144.2 32.2Q144.2 38 143.8 38.5Q143.2 39 142.9 38.5Q142.5 38 142.5 33.5Q142.5 29 141.5 26.6Q140.5 24.2 140.4 22.9Q140.2 21.5 138.8 18.5Q137.2 15.5 135.6 13.5Q134 11.5 129.8 9.4Z","M102.8 32.2Q102 32 99.2 35.2Q96.5 38.5 94.9 42.9Q93.2 47.2 93.2 54.9Q93.2 62.5 94.8 68.2Q96.2 74 95.8 74.5Q95.2 75 94.5 74Q93.8 73 93.1 73Q92.5 73 92.4 74.2Q92.2 75.5 93.9 80.4Q95.5 85.2 98.2 87Q101 88.8 102.2 93.5Q103.5 98.2 105.5 101.8Q107.5 105.2 109.8 107Q112 108.8 112.6 110.6Q113.2 112.5 113.2 114.4Q113.2 116.2 114 116.5Q114.8 116.8 116.8 115.2Q118.8 113.8 118.9 113Q119 112.2 114.4 100.6Q109.8 89 107.1 79.6Q104.5 70.2 104.5 68.2Q104.5 66.2 103.5 62.2Q102.5 58.2 102.5 47.4Q102.5 36.5 103 34.5Q103.5 32.5 102.8 32.2Z","M15.2 372.5Q11.2 371.2 10.8 371.8Q10.2 372.2 9.8 380.8Q9.2 389.2 8.8 390.2Q8.2 391.2 8.2 399.9Q8.2 408.5 9.9 413.4Q11.5 418.2 13.5 421.2Q15.5 424.2 17.9 426.6Q20.2 429 21.1 429.1Q22 429.2 22.1 428.4Q22.2 427.5 19.5 423.2Q16.8 419 15.6 415.1Q14.5 411.2 14.5 409.4Q14.5 407.5 15 406.5Q15.5 405.5 15.6 403.6Q15.8 401.8 17.2 399.8Q18.8 397.8 19.9 397.8Q21 397.8 22.5 399.2Q24 400.8 24.6 400.8Q25.2 400.8 25.4 395.5Q25.5 390.2 23.6 386.1Q21.8 382 20.5 377.9Q19.2 373.8 15.2 372.5Z","M255.5 372.8Q254.5 371.2 251 372.5Q247.5 373.8 246.8 376.9Q246 380 244.8 382.2Q243.5 384.5 242.4 387.9Q241.2 391.2 241.4 397Q241.5 402.8 242.2 402.6Q243 402.5 243.9 400.1Q244.8 397.8 246 397.1Q247.2 396.5 248.6 397.6Q250 398.8 251.1 401.1Q252.2 403.5 252.2 409.4Q252.2 415.2 249.4 421.4Q246.5 427.5 246.6 428.1Q246.8 428.8 247.2 428.8Q247.8 428.8 251 425Q254.2 421.2 255.8 417.8Q257.2 414.2 258.4 409.9Q259.5 405.5 259.5 401.9Q259.5 398.2 259 397.2Q258.5 396.2 257.5 385.2Q256.5 374.2 255.5 372.8Z","M196.9 716.6Q196.2 704 195.6 704Q195 704 192.6 705.6Q190.2 707.2 188.1 706.6Q186 706 185.1 706.2Q184.2 706.5 184.2 710.9Q184.2 715.2 183.2 718.8Q182.2 722.2 182.2 724.9Q182.2 727.5 182.9 728.6Q183.5 729.8 184.1 729.8Q184.8 729.8 186.1 728.6Q187.5 727.5 189.9 727.5Q192.2 727.5 194.1 728.6Q196 729.8 196.8 729.5Q197.5 729.2 196.9 716.6Z","M77.4 706.1Q73.5 705 73.4 710.6Q73.2 716.2 72.2 720.8Q71.2 725.2 71.4 728Q71.5 730.8 75 729.1Q78.5 727.5 79.8 727.6Q81 727.8 83.2 728.9Q85.5 730 86.1 729.9Q86.8 729.8 87.1 729.1Q87.5 728.5 87.5 726.4Q87.5 724.2 86.5 720.2Q85.5 716.2 85.4 710.6Q85.2 705 84.6 705Q84 705 82.6 706.1Q81.2 707.2 77.4 706.1Z","M85.4 735.9Q84.2 733.5 82.4 731.9Q80.5 730.2 79.4 730.2Q78.2 730.2 76.8 731Q75.2 731.8 72.4 734.6Q69.5 737.5 69.2 738.8Q69 740 67.5 742.5Q66 745 61.8 749.2Q57.5 753.5 57.5 754.2Q57.5 755 58.9 755.8Q60.2 756.5 64.8 757Q69.2 757.5 70.2 758Q71.2 758.5 77.9 758.5Q84.5 758.5 86.2 757.9Q88 757.2 88.8 755.9Q89.5 754.5 89.5 751.9Q89.5 749.2 88 743.8Q86.5 738.2 85.4 735.9Z","M186.4 731.9Q184.5 733.5 181.9 742.9Q179.2 752.2 180.2 754.6Q181.2 757 182.8 757.8Q184.2 758.5 190.4 758.5Q196.5 758.5 200 757.5Q203.5 756.5 205.5 756.5Q207.5 756.5 209.6 755.6Q211.8 754.8 211.8 753.9Q211.8 753 207.8 749Q203.8 745 201.5 740.8Q199.2 736.5 196.4 733.6Q193.5 730.8 190.9 730.5Q188.2 730.2 186.4 731.9Z"],"Glúteos":["M101.9 337.2Q97.2 337.2 94.2 338.2Q91.2 339.2 87.2 341.5Q83.2 343.8 78.9 348.6Q74.5 353.5 72.5 357.5Q70.5 361.5 69.4 365.4Q68.2 369.2 68.2 376.9Q68.2 384.5 70.4 389.9Q72.5 395.2 75.9 399.1Q79.2 403 84.2 405.8Q89.2 408.5 92.2 409.5Q95.2 410.5 100.9 410.5Q106.5 410.5 108.5 410Q110.5 409.5 115 407.2Q119.5 405 122.9 401.6Q126.2 398.2 127.9 394.4Q129.5 390.5 129.5 374.9Q129.5 359.2 127.9 354.9Q126.2 350.5 122.4 346.1Q118.5 341.8 116 340.5Q113.5 339.2 110 338.2Q106.5 337.2 101.9 337.2Z","M160.4 337.2Q156.2 337.2 150.2 339.5Q144.2 341.8 141.4 344.6Q138.5 347.5 136.5 351Q134.5 354.5 133.9 356.4Q133.2 358.2 133.2 373.4Q133.2 388.5 134.9 392.9Q136.5 397.2 138 399.2Q139.5 401.2 141.9 403.1Q144.2 405 148.8 407.2Q153.2 409.5 155.2 410Q157.2 410.5 162.4 410.5Q167.5 410.5 171 409.5Q174.5 408.5 179 405.8Q183.5 403 186.9 399.1Q190.2 395.2 192.4 389.4Q194.5 383.5 194.5 375.9Q194.5 368.2 192.9 363.4Q191.2 358.5 188.2 354Q185.2 349.5 182.9 347.1Q180.5 344.8 178.5 343.2Q176.5 341.8 172.5 340Q168.5 338.2 166.5 337.8Q164.5 337.2 160.4 337.2Z","M142.2 409Q141.5 409 141.4 416.6Q141.2 424.2 142 424.5Q142.8 424.8 144.2 421.8Q145.8 418.8 148.5 415.9Q151.2 413 147.1 411Q143 409 142.2 409Z","M120.5 409.6Q119.8 409.5 116.1 411.6Q112.5 413.8 115.2 416.2Q118 418.8 119.2 421Q120.5 423.2 121.4 423.5Q122.2 423.8 122.4 419Q122.5 414.2 121.9 412Q121.2 409.8 120.5 409.6Z"]},"knees":[]}}};

const BODY_NEUTRAL = '#4B5361';

function thumbSvg(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  const prim = cfg.all ? null : new Set(ex.muscle_group === 'Cadera' ? ['Cadera'] : rankGroupsOf(ex));
  const sec = new Set();
  if (!cfg.all) (ex.other_muscles || []).forEach((n) => expandMuscle(n).forEach((m) => { if (!prim.has(m)) sec.add(m); }));
  let back = cfg.back;
  if (ex.muscle_group === 'Espalda') back = true;
  const V = BODY.M[back ? 'back' : 'front'];
  const color = cfg.tone || '#C6F135';
  let bb = null;
  let paths = '';
  const bbox = (d) => {
    const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
    for (let k = 0; k < n.length; k += 2) {
      if (!bb) bb = [n[k], n[k + 1], n[k], n[k + 1]];
      bb = [Math.min(bb[0], n[k]), Math.min(bb[1], n[k + 1]), Math.max(bb[2], n[k]), Math.max(bb[3], n[k + 1])];
    }
  };
  Object.keys(V.groups).forEach((g) => {
    const isP = cfg.all ? g !== '_' : prim.has(g);
    const isS = !isP && sec.has(g);
    const fill = isP ? color : isS ? color : '#38414F';
    const op = isP ? 1 : isS ? 0.38 : 1;
    if (isP && !cfg.all) V.groups[g].forEach(bbox);
    paths += `<g fill="${fill}" fill-opacity="${op}">${V.groups[g].map((d) => `<path d="${d}"/>`).join('')}</g>`;
  });
  const knees = V.knees.map((k) => `<ellipse cx="${k[0]}" cy="${k[1]}" rx="${k[2]}" ry="${k[3]}" fill="#38414F"/>`).join('');
  let vb;
  if (cfg.all || !bb) {
    const sz = Math.max(V.w, V.h) * 1.02;
    vb = `${(V.w - sz) / 2} ${(V.h - sz) / 2} ${sz} ${sz}`;
  } else {
    const w = bb[2] - bb[0], h = bb[3] - bb[1];
    const sz = Math.max(Math.max(w, h) * 1.9, 260);
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    vb = `${cx - sz / 2} ${cy - sz / 2} ${sz} ${sz}`;
  }
  return `<svg class="tsvg" viewBox="${vb}" aria-hidden="true">${paths}${knees}</svg>`;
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
  if (type === 'distancia') return `<input type="text" inputmode="decimal" data-k="weight" placeholder="${ph(p.weight) || 'metros'}" aria-label="Metros de la serie ${i}">
            <input type="text" inputmode="decimal" data-k="seconds" placeholder="${ph(p.seconds) || 'segundos'}" aria-label="Segundos de la serie ${i}">`;
  if (type === 'altura') return `<input type="text" inputmode="decimal" data-k="weight" placeholder="${ph(p.weight) || 'cm'}" aria-label="Altura de la serie ${i}">`;
  return `<input type="text" inputmode="numeric" data-k="reps" placeholder="${ph(p.reps) || 'reps'}" aria-label="Repeticiones de la serie ${i}">`;
}

function formatSet(type, s) {
  if (type === 'kg_reps') return (s.weight ?? '–') + ' kg × ' + (s.reps ?? '–');
  if (type === 'tiempo') return (s.seconds ?? '–') + ' s';
  if (type === 'distancia') return (s.weight ?? '–') + ' m' + (s.seconds ? ' en ' + s.seconds + ' s' : '');
  if (type === 'altura') return (s.weight ?? '–') + ' cm';
  return String(s.reps ?? '–');
}

// ---------- récords e historial ----------
async function fetchAllLogs(studentId) {
  const { data, error } = await db
    .from('set_logs')
    .select('performed_on, set_number, weight, reps, seconds, plan_exercises(exercise_id, exercises(id, name, record_type))')
    .eq('student_id', studentId)
    .order('performed_on', { ascending: false });
  if (error) throw error;
  return (data || []).filter((l) => l.plan_exercises && l.plan_exercises.exercises);
}
const nz = (v) => v !== null && v !== undefined && Number(v) > 0;
function bestMark(type, sets) {
  let best = null, pick = (cond, better) => sets.forEach((x) => { if (cond(x) && (!best || better(x, best))) best = x; });
  const fmtN = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
  if (type === 'kg_reps') {
    pick((x) => nz(x.weight), (x, b) => x.weight > b.weight || (x.weight === b.weight && (x.reps || 0) > (b.reps || 0)));
    return best && { text: fmtN(best.weight) + ' kg' + (best.reps ? ' × ' + best.reps : ''), date: best.performed_on };
  }
  if (type === 'tiempo') { pick((x) => nz(x.seconds), (x, b) => x.seconds > b.seconds); return best && { text: best.seconds + ' s', date: best.performed_on }; }
  if (type === 'distancia') {
    pick((x) => nz(x.weight), (x, b) => x.weight > b.weight);
    const far = best; best = null;
    pick((x) => nz(x.weight) && nz(x.seconds), (x, b) => x.weight / x.seconds > b.weight / b.seconds);
    const fast = best;
    if (!far) return null;
    return { text: 'más lejos ' + fmtN(far.weight) + ' m' + (fast ? ' · más rápido ' + fmtN(fast.weight) + ' m en ' + fmtN(fast.seconds) + ' s' : ''), date: far.performed_on };
  }
  if (type === 'altura') { pick((x) => nz(x.weight), (x, b) => x.weight > b.weight); return best && { text: fmtN(best.weight) + ' cm', date: best.performed_on }; }
  pick((x) => nz(x.reps), (x, b) => x.reps > b.reps);
  return best && { text: best.reps + ' reps', date: best.performed_on };
}
function durText(sec) {
  const m = Math.round(sec / 60);
  if (m < 1) return sec + ' s';
  return m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min';
}
function groupByExercise(all) {
  const map = {};
  all.forEach((l) => {
    const ex = l.plan_exercises.exercises;
    const g = map[ex.id] || (map[ex.id] = { id: ex.id, name: ex.name, type: ex.record_type, sets: [] });
    g.sets.push(l);
  });
  return Object.values(map).map((g) => ({ ...g, best: bestMark(g.type, g.sets), last: g.sets.reduce((m, x) => (x.performed_on > m ? x.performed_on : m), ''), days: new Set(g.sets.map((x) => x.performed_on)).size }))
    .sort((a, b) => b.last.localeCompare(a.last));
}
function setsByDay(sets, type) {
  const d = {};
  sets.forEach((x) => { (d[x.performed_on] = d[x.performed_on] || []).push(x); });
  return Object.keys(d).sort().reverse().map((date) => ({ date, text: d[date].sort((a, b) => (a.set_number || 0) - (b.set_number || 0)).map((x) => formatSet(type, x)).join(' · ') }));
}
async function renderHistory() {
  showNav('history');
  root.innerHTML = `<div class="top"><h1>Historial</h1></div>
    <div class="seg"><button type="button" class="on" data-v="ex">Por ejercicio</button><button type="button" data-v="day">Por fecha</button></div>
    <input type="search" id="h-q" placeholder="Buscar ejercicio…" aria-label="Buscar ejercicio">
    <div id="h-list" class="stack"><p class="muted">Cargando…</p></div>`;
  let all;
  try { all = await fetchAllLogs(me.id); } catch (error) {
    document.getElementById('h-list').innerHTML = `<div class="msg error">No he podido cargar tu historial. ${esc(friendlyError(error))}</div>`; return;
  }
  const groups = groupByExercise(all);
  let sessions = [];
  try {
    const sr = await db.from('workout_sessions').select('performed_on, duration_seconds, started_at, plan_days(position, title)').eq('student_id', me.id).order('started_at', { ascending: false });
    if (!sr.error) sessions = sr.data || [];
  } catch (e) { sessions = []; }
  const sessByDay = {};
  sessions.forEach((x) => { (sessByDay[x.performed_on] = sessByDay[x.performed_on] || []).push(x); });
  let view = 'ex';
  const draw = () => {
    const q = document.getElementById('h-q').value.trim().toLowerCase();
    const box = document.getElementById('h-list');
    if (!all.length && !sessions.length) { box.innerHTML = '<div class="empty"><strong>Aún no hay entrenos</strong><p class="muted">Cuando guardes series, aquí verás tu mejor marca de cada ejercicio.</p></div>'; return; }
    if (view === 'ex') {
      const list = groups.filter((g) => !q || g.name.toLowerCase().includes(q));
      box.innerHTML = list.map((g) => `
        <details class="card hx"><summary>
          <div><strong>${esc(g.name)}</strong><p class="muted">${g.days} ${g.days === 1 ? 'sesión' : 'sesiones'} · última ${esc(shortDate(g.last))}</p></div>
          <div class="rec">${g.best ? '🏆 ' + esc(g.best.text) : '—'}</div></summary>
          ${g.best ? `<p class="muted">Récord del ${esc(shortDate(g.best.date))}</p>` : ''}
          <ul class="hx-list">${setsByDay(g.sets, g.type).map((d) => `<li><span class="muted">${esc(shortDate(d.date))}</span> ${esc(d.text)}</li>`).join('')}</ul>
        </details>`).join('') || '<p class="muted">Sin resultados.</p>';
    } else {
      const days = {};
      all.forEach((l) => { (days[l.performed_on] = days[l.performed_on] || []).push(l); });
      Object.keys(sessByDay).forEach((d) => { if (!days[d]) days[d] = []; });
      box.innerHTML = Object.keys(days).sort().reverse().filter((d) => !q || days[d].some((l) => l.plan_exercises.exercises.name.toLowerCase().includes(q))).map((d) => {
        const by = groupByExercise(days[d]);
        const ss = sessByDay[d] || [];
        const dur = ss.length ? '<p class="dur">⏱ ' + ss.map((x) => esc(durText(x.duration_seconds)) + (x.plan_days ? ' · Día ' + esc(x.plan_days.position) + ' ' + esc(x.plan_days.title) : '')).join('<br>⏱ ') + '</p>' : '';
        return `<div class="card"><strong>${esc(shortDate(d))}</strong> <span class="muted">· ${by.length} ${by.length === 1 ? 'ejercicio' : 'ejercicios'}</span>${dur}
          <ul class="hx-list">${by.map((g) => `<li><strong>${esc(g.name)}</strong><br><span class="muted">${esc(setsByDay(g.sets, g.type)[0].text)}</span></li>`).join('')}</ul></div>`;
      }).join('') || '<p class="muted">Sin resultados.</p>';
    }
  };
  document.getElementById('h-q').addEventListener('input', draw);
  root.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    view = b.dataset.v; root.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); draw();
  });
  draw();
}

// ---------- cronómetro del entreno y descanso entre series ----------
let clockTimer = null;
let restState = null;
function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), r = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
}
function stopWorkoutClocks() {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null; restState = null;
}
function beep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.2, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.18);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch (e) { /* sin sonido */ }
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* nada */ }
}
function setupWorkoutClocks(dayId) {
  stopWorkoutClocks();
  const key = 'wstart_' + dayId + '_' + localDate();
  let t0 = null;
  try { t0 = Number(sessionStorage.getItem(key)) || null; } catch (e) { /* nada */ }
  const top = root.querySelector('.top');
  const bar = document.createElement('div');
  bar.className = 'wclock';
  top.insertAdjacentElement('afterend', bar);
  const rest = document.createElement('div');
  rest.id = 'restbar'; rest.className = 'restbar hidden';
  rest.innerHTML = '<div class="rb-main"><span class="rb-label" id="rb-label">Descanso</span><strong id="rb-time">0:00</strong></div>' +
    '<div class="rb-btns"><button type="button" data-d="-15">−15 s</button><button type="button" data-d="15">+15 s</button><button type="button" id="rb-skip" class="skip">Saltar</button></div>';
  root.appendChild(rest);
  function hideRest() { restState = null; rest.classList.add('hidden'); }
  function paint(finishedText) {
    root.classList.toggle('w-started', !!t0);
    if (!t0) {
      bar.className = 'wclock idle';
      bar.innerHTML = (finishedText ? '<p class="muted">' + finishedText + '</p>' : '') +
        '<button type="button" id="wc-start" class="primary">▶ Empezar entreno</button>';
    } else {
      bar.className = 'wclock';
      bar.innerHTML = '<span>⏱ Llevas <strong id="wc-time">0:00</strong></span><button type="button" id="wc-end" class="ghost">Terminar</button>';
    }
  }
  const tick = () => {
    if (!document.body.contains(bar)) { stopWorkoutClocks(); return; }
    const el = document.getElementById('wc-time');
    if (el && t0) el.textContent = fmtClock((Date.now() - t0) / 1000);
    if (restState) {
      const left = (restState.end - Date.now()) / 1000;
      const rt = document.getElementById('rb-time');
      if (left <= 0) {
        rt.textContent = '¡Ya!'; rest.classList.add('done');
        if (!restState.fired) { restState.fired = true; beep(); }
        if (left < -8) hideRest();
      } else { rt.textContent = fmtClock(Math.ceil(left)); rest.classList.remove('done'); }
    }
  };
  paint();
  clockTimer = setInterval(tick, 250);
  tick();
  bar.addEventListener('click', (e) => {
    if (e.target.closest('#wc-start')) {
      t0 = Date.now(); try { sessionStorage.setItem(key, String(t0)); } catch (err) { /* nada */ }
      paint(); tick();
    } else if (e.target.closest('#wc-end')) {
      const secs = Math.round((Date.now() - t0) / 1000);
      const total = fmtClock(secs);
      const startedAt = new Date(t0).toISOString();
      t0 = null; try { sessionStorage.removeItem(key); } catch (err) { /* nada */ }
      hideRest(); paint('Entreno terminado: ' + total + ' · guardando…');
      db.from('workout_sessions').insert({ student_id: me.id, plan_day_id: dayId, performed_on: localDate(), started_at: startedAt, duration_seconds: secs })
        .then((res) => {
          const p = bar.querySelector('p.muted');
          if (p) p.textContent = res.error ? 'Entreno terminado: ' + total + ' (no he podido guardar la duración: ' + friendlyError(res.error) + ')' : 'Entreno terminado: ' + total + ' ✓ guardado en tu historial';
        }); root.querySelectorAll('.setrow.ticked').forEach((r) => r.classList.remove('ticked'));
    }
  });
  rest.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !restState) return;
    if (b.id === 'rb-skip') { hideRest(); return; }
    const d = Number(b.dataset.d);
    restState.end += d * 1000; restState.fired = false; restState.total = Math.max(5, restState.total + d);
    try { localStorage.setItem('rest_' + restState.id, String(restState.total)); } catch (err) { /* nada */ }
    rest.classList.remove('done'); tick();
  });
}
function startRest(it, name, setNo) {
  const rest = document.getElementById('restbar');
  if (!rest) return;
  let secs = Number(it.rest_seconds) || 90;
  try { const mine = Number(localStorage.getItem('rest_' + it.id)); if (mine) secs = mine; } catch (e) { /* nada */ }
  restState = { id: it.id, total: secs, end: Date.now() + secs * 1000, fired: false };
  document.getElementById('rb-label').textContent = 'Descanso · ' + name + ' (serie ' + setNo + ')';
  rest.classList.remove('hidden', 'done');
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
  document.getElementById('back').addEventListener('click', () => { stopWorkoutClocks(); start(); });
  setupWorkoutClocks(dayId);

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

  let recBy = {};
  try { const gs = groupByExercise(await fetchAllLogs(me.id)); gs.forEach((g) => { recBy[g.id] = g.best; }); } catch (e) { recBy = {}; }
  document.getElementById('w-list').innerHTML = items.map((it) => {
    const type = it.exercises.record_type;
    const rec = recBy[it.exercises.id];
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
      const nIn = (type === 'kg_reps' || type === 'distancia') ? 2 : 1;
      rows += `<div class="setrow" style="--n:${nIn}" data-n="${n}"><span class="muted">Serie ${n}</span>${recordInputs(type, n, pv)}<button type="button" class="setok" aria-label="Serie ${n} hecha: empezar descanso">✓</button></div>`;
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
        ${rec ? `<p class="rec-line">🏆 Tu récord: <strong>${esc(rec.text)}</strong> <span class="muted">(${esc(shortDate(rec.date))})</span></p>` : ''}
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
    const ok = event.target.closest('.setok');
    if (ok) {
      const card = ok.closest('.w-ex');
      const it = items.find((x) => x.id === card.dataset.id);
      ok.closest('.setrow').classList.add('ticked');
      startRest(it, card.querySelector('strong').textContent, ok.closest('.setrow').dataset.n);
      return;
    }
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
        rec[inp.dataset.k] = (inp.dataset.k === 'weight' || (inp.dataset.k === 'seconds' && card.dataset.type === 'distancia')) ? v : Math.round(v);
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
  'Trapecios': 2.0,
  'Espalda alta': 1.3,
  'Dorsales': 1.5,
  'Hombros': 1.0,
  'Bíceps': 0.8,
  'Tríceps': 0.95,
  'Antebrazo y agarre': 1.4,
  'Core': 1.0,
  'Cuádriceps': 2.0,
  'Aductores': 1.2,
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
    const groups = rankGroupsOf(ex);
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

// Figura del cuerpo (hombre / mujer, delante y detrás) con cada músculo coloreado por nivel.
function figureSvg(ranks, sex) {
  const B = BODY[sex === 'mujer' ? 'F' : 'M'];
  const color = (g) => (ranks[g] && ranks[g].level >= 0 ? levelColor(ranks[g].level) : ELITE[g] ? NO_DATA : BODY_NEUTRAL);
  const gap = 24;
  const view = (V, dx) => {
    const groups = Object.keys(V.groups).map((g) => {
      const ps = V.groups[g].map((d) => `<path d="${d}"/>`).join('');
      if (g === '_' || !ELITE[g]) return `<g fill="${BODY_NEUTRAL}">${ps}</g>`;
      return `<g class="mz" data-g="${esc(g)}" fill="${color(g)}">${ps}</g>`;
    }).join('');
    const knees = V.knees.map((k) => `<ellipse cx="${k[0]}" cy="${k[1]}" rx="${k[2]}" ry="${k[3]}" fill="#6B7382" stroke="#08090B" stroke-width="1.6"/>`).join('');
    return `<g transform="translate(${dx} 0)">${groups}${knees}</g>`;
  };
  const W = B.front.w + gap + B.back.w;
  const H = Math.max(B.front.h, B.back.h);
  return `<svg class="figure" viewBox="0 0 ${W} ${H}" role="img" aria-label="Figura del cuerpo coloreada por nivel">
    ${view(B.front, 0)}
    ${view(B.back, B.front.w + gap)}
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
    .select('weight, reps, plan_exercises(method, exercises(source_id, muscle_group, record_type, extra_load))')
    .eq('student_id', studentId)
    .limit(5000);
  if (error) throw error;
  return computeRanks(data, bw, sex);
}


// ===== Evolución del alumno (resumen + minigráficas por ejercicio) =====
function sparkSvg(values) {
  const w = 96, h = 30, pad = 3;
  if (values.length < 2) return '<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><circle cx="48" cy="15" r="3" fill="#C6F135"/></svg>';
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => [pad + (i * (w - 2 * pad)) / (values.length - 1), h - pad - ((v - min) / span) * (h - 2 * pad)]);
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><polyline points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="#C6F135" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2" fill="#C6F135"/></svg>`;
}

function scoreLabel(type, v) {
  if (type === 'kg_reps') return Math.round(v) + ' kg';
  if (type === 'tiempo') return Math.round(v) + ' s';
  if (type === 'distancia' || type === 'altura') return String(Math.round(v * 10) / 10);
  return Math.round(v) + ' reps';
}

function buildProgress(logs) {
  const byEx = {};
  (logs || []).forEach((l) => {
    const ex = l.plan_exercises && l.plan_exercises.exercises;
    if (!ex) return;
    const key = ex.name;
    const g = byEx[key] || (byEx[key] = { name: ex.name, type: ex.record_type, days: {} });
    (g.days[l.performed_on] = g.days[l.performed_on] || []).push(l);
  });
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const dates = new Set();
  (logs || []).forEach((l) => { if (l.performed_on >= weekAgo) dates.add(l.performed_on); });
  const rows = Object.values(byEx).map((g) => {
    const days = Object.keys(g.days).sort();
    const scores = days.map((d) => sessionScore(g.type, g.days[d]));
    const last = scores[scores.length - 1];
    const prev = scores.length > 1 ? scores[scores.length - 2] : null;
    return { name: g.name, type: g.type, lastDate: days[days.length - 1], scores: scores.slice(-10), last, prev, sessions: days.length };
  }).filter((r) => r.last > 0 || r.scores.length > 1);
  rows.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : a.name.localeCompare(b.name)));
  const comparable = rows.filter((r) => r.prev);
  const improved = comparable.filter((r) => r.last > r.prev).length;
  return { rows, trainingDays: dates.size, improved, comparable: comparable.length };
}

function progressHtml(p) {
  if (!p.rows.length) return '<div class="empty"><strong>Aún no hay datos</strong><p class="muted">Cuando registres tus primeros entrenos verás aquí cómo evolucionas.</p></div>';
  const summary = p.comparable
    ? `Has mejorado en <strong>${p.improved} de ${p.comparable}</strong> ejercicios respecto a tu sesión anterior.`
    : 'Cuando repitas ejercicios podré compararlos con tus sesiones anteriores.';
  const items = p.rows.slice(0, 15).map((r) => {
    let tr = '<span class="pg-tr">Primera vez</span>';
    if (r.prev) {
      const pct = Math.round(((r.last - r.prev) / r.prev) * 100);
      tr = pct > 0 ? `<span class="pg-tr up">▲ +${pct}%</span>` : pct < 0 ? `<span class="pg-tr down">▼ ${pct}%</span>` : '<span class="pg-tr">= Igual</span>';
    }
    return `<div class="pg-row"><div class="pg-name"><strong>${esc(r.name)}</strong><span class="muted">${esc(scoreLabel(r.type, r.last))} · ${r.sessions} ${r.sessions === 1 ? 'sesión' : 'sesiones'}</span></div>${sparkSvg(r.scores)}${tr}</div>`;
  }).join('');
  return `<div class="pg-tiles"><div class="pg-tile"><b>${p.trainingDays}</b><span>días entrenados esta semana</span></div><div class="pg-tile"><b>${p.improved}</b><span>ejercicios que han subido</span></div><div class="pg-tile"><b>${p.rows.length}</b><span>ejercicios con datos</span></div></div><p class="pg-sum">${summary}</p><div class="pg-list">${items}</div>`;
}

async function fillProgress(box, studentId) {
  try {
    const { data, error } = await db
      .from('set_logs')
      .select('performed_on, weight, reps, seconds, plan_exercises(exercises(name, record_type))')
      .eq('student_id', studentId)
      .limit(5000);
    if (error) throw error;
    box.innerHTML = progressHtml(buildProgress(data));
  } catch (error) {
    box.innerHTML = '<p class="muted">No he podido cargar la evolución. ' + esc(friendlyError(error)) + '</p>';
  }
}

async function renderRanks() {
  showNav('ranks');
  root.innerHTML = `<div class="top"><h1>Mis rangos</h1></div><div id="rk" class="stack"><p class="muted">Cargando…</p></div><section><h2 class="sec">Tu evolución</h2><div id="pg"><p class="muted">Cargando…</p></div></section>`;
  fillProgress(document.getElementById('pg'), me.id);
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
    <section><h2 class="sec">Evolución</h2><div id="r-prog"><p class="muted">Cargando…</p></div></section>
    <section><h2 class="sec">Entrenos y duración</h2><div id="r-sess"><p class="muted">Cargando…</p></div></section>
    <h2 class="sec" style="margin:0">Resultados por ejercicio</h2>
    <div id="r-list"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', start);
  fillProgress(document.getElementById('r-prog'), studentId);
  (async () => {
    const box = document.getElementById('r-sess');
    const sr = await db.from('workout_sessions').select('performed_on, duration_seconds, plan_days(position, title)').eq('student_id', studentId).order('started_at', { ascending: false }).limit(15);
    if (sr.error || !(sr.data || []).length) { box.innerHTML = '<p class="muted">Todavía no hay entrenos con tiempo guardado.</p>'; return; }
    const avg = sr.data.reduce((a, x) => a + x.duration_seconds, 0) / sr.data.length;
    box.innerHTML = '<div class="card"><p class="muted">Media de los últimos ' + sr.data.length + ': <strong>' + esc(durText(avg)) + '</strong></p><ul class="hx-list">' +
      sr.data.map((x) => '<li><span class="muted">' + esc(shortDate(x.performed_on)) + '</span> ' + esc(durText(x.duration_seconds)) + (x.plan_days ? ' · Día ' + esc(x.plan_days.position) + ' ' + esc(x.plan_days.title) : '') + '</li>').join('') + '</ul></div>';
  })();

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
