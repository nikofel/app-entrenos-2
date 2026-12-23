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
// Vista lateral (de perfil) para los músculos que se ven mejor así.
const SIDE_VIEW = new Set(['Bíceps', 'Tríceps', 'Antebrazo y agarre', 'Gemelos y tobillo']);
function thumbViewOf(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  if (cfg.all) return 'front';
  if (SIDE_VIEW.has(ex.muscle_group)) return 'side';
  if (ex.muscle_group === 'Espalda' || cfg.back) return 'back';
  return 'front';
}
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

const BODY = {"M":{"front":{"w":209,"h":460,"groups":{"_":["M103.9 6Q101 6 97.5 7.2Q94 8.5 91 11.6Q88 14.8 87 17.4Q86 20 86 26.8Q86 33.5 85.8 33.9Q85.5 34.2 84.9 33.8Q84.2 33.2 83.6 33.5Q83 33.8 83 35.8Q83 37.8 83.9 39.2Q84.8 40.8 85.8 40.9Q86.8 41 87.2 41.5Q87.8 42 88.4 44.9Q89 47.8 90.2 49.8Q91.5 51.8 94.2 54.5Q97 57.2 98.5 58Q100 58.8 102.4 59.2Q104.8 59.8 106.8 59Q108.8 58.2 112 55.5Q115.2 52.8 116.5 50.8Q117.8 48.8 118.8 45.2Q119.8 41.8 121.1 41.5Q122.5 41.2 123.1 40Q123.8 38.8 123.8 36.8Q123.8 34.8 122.8 33.9Q121.8 33 121.8 27Q121.8 21 120 17Q118.2 13 115.5 10.5Q112.8 8 109.8 7Q106.8 6 103.9 6Z","M97.6 60.6Q92.8 58.2 92.4 58.6Q92 59 92 59.9Q92 60.8 97 72.9Q102 85 103 86.2Q104 87.5 104.9 86.1Q105.8 84.8 106.2 82.6Q106.8 80.5 110.8 70.2Q114.8 60 114.1 59.6Q113.5 59.2 110.9 60.6Q108.2 62 105.4 62.5Q102.5 63 97.6 60.6Z","M118.2 61.6Q118 61 116.8 61.5Q115.5 62 111.9 71.8Q108.2 81.5 108.9 82.5Q109.5 83.5 111 82.4Q112.5 81.2 114.1 77Q115.8 72.8 115.8 71.8Q115.8 70.8 116.8 69.8Q117.8 68.8 117.8 66.1Q117.8 63.5 118.1 62.9Q118.5 62.2 118.2 61.6Z","M10.8 223.6Q8.8 223.2 8.4 223.6Q8 224 8 230.1Q8 236.2 7.5 237.1Q7 238 7 240.6Q7 243.2 6.5 245Q6 246.8 8 252.9Q10 259 12.5 261.6Q15 264.2 16 264.5Q17 264.8 17.2 264.1Q17.5 263.5 15.1 258.9Q12.8 254.2 12.8 250.4Q12.8 246.5 14.2 243.6Q15.8 240.8 17.2 241.9Q18.8 243 19 244.1Q19.2 245.2 19.8 245.4Q20.2 245.5 21 241.8Q21.8 238 20.8 235.4Q19.8 232.8 17.5 229.4Q15.2 226 14 225Q12.8 224 10.8 223.6Z","M201.2 224.5Q200.8 224 199.4 224Q198 224 196.2 224.6Q194.5 225.2 191.2 230.6Q188 236 188 241.6Q188 247.2 187.5 248.1Q187 249 187.1 250.6Q187.2 252.2 187.9 252.2Q188.5 252.2 189.6 247.9Q190.8 243.5 191.6 242.6Q192.5 241.8 193.6 242Q194.8 242.2 195.9 245.4Q197 248.5 197 250.9Q197 253.2 194 258.6Q191 264 191.2 264.8Q191.5 265.5 192.1 265.4Q192.8 265.2 196 262Q199.2 258.8 201 253.8Q202.8 248.8 202.8 244.9Q202.8 241 202.2 240.1Q201.8 239.2 201.8 232.1Q201.8 225 201.2 224.5Z","M51.9 422.2Q51.2 422.2 49.6 423.5Q48 424.8 47 426.9Q46 429 46 430.9Q46 432.8 46.6 433.1Q47.2 433.5 48.4 432.6Q49.5 431.8 51.4 431.8Q53.2 431.8 54.5 432.9Q55.8 434 56.4 435.6Q57 437.2 57.5 437.5Q58 437.8 59.4 434.8Q60.8 431.8 60.2 429.4Q59.8 427 59.2 426.2Q58.8 425.5 57 424.4Q55.2 423.2 54.8 423.2Q54.2 423.2 53.8 424.2Q53.2 425.2 52.9 423.8Q52.5 422.2 51.9 422.2Z","M153.4 423.6Q153 423.2 150.5 425.6Q148 428 148 430.9Q148 433.8 148.4 434.2Q148.8 434.8 149.6 434.6Q150.5 434.5 152.1 432.1Q153.8 429.8 153.8 426.9Q153.8 424 153.4 423.6Z","M157 422.9Q155.2 422.2 155.1 426.2Q155 430.2 157.5 431.5Q160 432.8 161 432.8Q162 432.8 162.4 432.2Q162.8 431.8 162.8 430.4Q162.8 429 162.2 427.9Q161.8 426.8 160.2 425.1Q158.8 423.5 157 422.9Z","M58.2 438.8Q57.8 437.5 55.2 435.8Q52.8 434 51.4 434Q50 434 48.5 434.8Q47 435.5 45.8 436.8Q44.5 438 42.6 441.4Q40.8 444.8 38.2 447.2Q35.8 449.8 34.9 450.1Q34 450.5 33.1 451.9Q32.2 453.2 38.5 453.5Q44.8 453.8 46 453.2Q47.2 452.8 49.1 453.8Q51 454.8 53.9 454.8Q56.8 454.8 58.2 454Q59.8 453.2 60.2 452.5Q60.8 451.8 60.8 449.9Q60.8 448 59.8 445.6Q58.8 443.2 58.8 441.6Q58.8 440 58.2 438.8Z","M157.8 433.2Q154.8 432 152.9 434.9Q151 437.8 149 443.4Q147 449 147.6 451.1Q148.2 453.2 150.6 454Q153 454.8 156.4 454.8Q159.8 454.8 160.6 454.2Q161.5 453.8 163.4 453.8Q165.2 453.8 166.1 454.2Q167 454.8 171.1 454.6Q175.2 454.5 175.2 453.2Q175.2 452 171.1 448.4Q167 444.8 164.6 440.4Q162.2 436 161.5 435.2Q160.8 434.5 157.8 433.2Z","M89.9 57.5Q89.2 57.5 88.9 57.9Q88.5 58.2 88.2 60.9Q88 63.5 88.6 64.9Q89.2 66.2 89.6 69.1Q90 72 90.8 72.5Q91.5 73 92.1 74.2Q92.8 75.5 94.2 76.8Q95.8 78 96.4 79.6Q97 81.2 97.8 81.6Q98.5 82 98.9 81.6Q99.2 81.2 99.2 80.4Q99.2 79.5 98.2 77.8Q97.2 76 96.6 74Q96 72 94.8 71Q93.5 70 93.9 68.8Q94.2 67.5 92.8 64.2Q91.2 61 91.4 59.8Q91.5 58.5 91 58Q90.5 57.5 89.9 57.5Z","M58.5 115.6Q57.8 115.8 57.8 118.9Q57.8 122 58.4 122.2Q59 122.5 60.2 122Q61.5 121.5 62.2 122.2Q63 123 63.8 122.9Q64.5 122.8 64.5 122.1Q64.5 121.5 62.5 120Q60.5 118.5 60.2 117.2Q60 116 59.6 115.8Q59.2 115.5 58.5 115.6Z","M135 196.2Q135 195.8 133.9 195.6Q132.8 195.5 131.4 196.1Q130 196.8 129.8 197.1Q129.5 197.5 129.6 199Q129.8 200.5 130.8 200.6Q131.8 200.8 133.4 198.8Q135 196.8 135 196.2Z"],"Trapecios":["M96.2 82.2Q96.8 81.8 96 79.9Q95.2 78 93.4 76.5Q91.5 75 90.2 73.4Q89 71.8 88.9 68.9Q88.8 66 88.4 65.5Q88 65 87.1 65.1Q86.2 65.2 82 68.5Q77.8 71.8 75.1 72.5Q72.5 73.2 72.1 74Q71.8 74.8 70.5 75.6Q69.2 76.5 69.6 77.4Q70 78.2 73.5 79.5Q77 80.8 84.6 81.2Q92.2 81.8 93.1 82.2Q94 82.8 94.9 82.8Q95.8 82.8 96.2 82.2Z","M114.5 77.5Q113 81.8 113.5 82.2Q114 82.8 114.9 82.8Q115.8 82.8 116.6 82.2Q117.5 81.8 120.1 81.8Q122.8 81.8 123.6 81.2Q124.5 80.8 127.6 80.8Q130.8 80.8 132.5 80.1Q134.2 79.5 134.4 79Q134.5 78.5 130.8 76.1Q127 73.8 125.5 72.2Q124 70.8 123.2 68.1Q122.5 65.5 121.1 64.9Q119.8 64.2 119.4 64.6Q119 65 118.9 66.9Q118.8 68.8 117.4 69.9Q116 71 116 72.1Q116 73.2 114.5 77.5Z","M124.6 67.6Q124 68 124.2 69.4Q124.5 70.8 125.8 72Q127 73.2 131.5 76Q136 78.8 139.9 78.8Q143.8 78.8 144.2 78.4Q144.8 78 144.6 77.1Q144.5 76.2 142.6 75.1Q140.8 74 133 70.6Q125.2 67.2 124.6 67.6Z","M72.1 72.4Q72 72 71 71.9Q70 71.8 66 73.8Q62 75.8 61.8 76.1Q61.5 76.5 61.6 77.1Q61.8 77.8 63.2 78.5Q64.8 79.2 66.8 79.1Q68.8 79 69 78.6Q69.2 78.2 69.1 77.4Q69 76.5 70.2 75.4Q71.5 74.2 71.9 73.5Q72.2 72.8 72.1 72.4Z"],"Hombros":["M67.4 81.9Q67.2 80.2 65.4 80.1Q63.5 80 62.6 79.5Q61.8 79 56.4 79Q51 79 47 80.8Q43 82.5 39.8 85.2Q36.5 88 35.2 89.9Q34 91.8 33 94.4Q32 97 32 103.9Q32 110.8 32.8 113.1Q33.5 115.5 35.6 114.4Q37.8 113.2 38.9 111.6Q40 110 42.4 108.6Q44.8 107.2 45.9 106.1Q47 105 48 104.9Q49 104.8 50 103.4Q51 102 51.9 101.6Q52.8 101.2 57 97Q61.2 92.8 64.4 88.1Q67.5 83.5 67.4 81.9Z","M143 79.9Q140 80.8 140.2 82.2Q140.5 83.8 144 88.8Q147.5 93.8 151.2 97.5Q155 101.2 159.9 104.1Q164.8 107 166.8 108.5Q168.8 110 169.9 111.4Q171 112.8 171.6 112.8Q172.2 112.8 173 111.8Q173.8 110.8 174.6 110.5Q175.5 110.2 175.6 104.6Q175.8 99 175.2 98.1Q174.8 97.2 174.8 96.1Q174.8 95 173.8 92.9Q172.8 90.8 170.2 87.6Q167.8 84.5 164.8 82.8Q161.8 81 158.8 80Q155.8 79 150.9 79Q146 79 143 79.9Z"],"Pecho":["M55.5 100Q54 101 54 102.4Q54 103.8 55 106.2Q56 108.8 57.4 110.4Q58.8 112 59.6 113.9Q60.5 115.8 63.2 118.5Q66 121.2 69 123Q72 124.8 73.5 125.2Q75 125.8 82.9 125.8Q90.8 125.8 94.8 124Q98.8 122.2 100.8 120Q102.8 117.8 102.8 104.4Q102.8 91 102 89.5Q101.2 88 99 86.5Q96.8 85 93.1 84.5Q89.5 84 88.6 83.5Q87.8 83 85.1 83Q82.5 83 81.6 82.5Q80.8 82 76.4 82Q72 82 71.2 82.5Q70.5 83 69.6 84.9Q68.8 86.8 67.1 88.4Q65.5 90 64.6 91.9Q63.8 93.8 61.2 96.2Q58.8 98.8 57.9 98.9Q57 99 55.5 100Z","M139.1 84.5Q138.2 82.2 137.2 81.8Q136.2 81.2 135.2 81.6Q134.2 82 130.6 82Q127 82 124.1 83Q121.2 84 116.1 84.5Q111 85 109.6 85.8Q108.2 86.5 106.9 88.2Q105.5 90 104.8 92Q104 94 104 104.4Q104 114.8 105.2 117.6Q106.5 120.5 109.8 122.6Q113 124.8 114.6 124.8Q116.2 124.8 117.1 125.2Q118 125.8 124.9 125.8Q131.8 125.8 132.6 125.2Q133.5 124.8 134.6 124.8Q135.8 124.8 139.8 122.5Q143.8 120.2 144.4 119.1Q145 118 147.6 115.4Q150.2 112.8 151.5 110.8Q152.8 108.8 153.6 106.1Q154.5 103.5 153.8 103Q153 102.5 152.6 100.8Q152.2 99 150.9 97.6Q149.5 96.2 148.2 96Q147 95.8 146.5 95.2Q146 94.8 145.1 92.9Q144.2 91 142.1 88.9Q140 86.8 139.1 84.5Z"],"Core":["M148.4 123.5Q148.5 119.5 147.6 119.6Q146.8 119.8 146 121.2Q145.2 122.8 143.4 123.8Q141.5 124.8 140 124.5Q138.5 124.2 138.4 125.8Q138.2 127.2 140.2 128.9Q142.2 130.5 145.8 130Q149.2 129.5 149.4 129Q149.5 128.5 148.9 128Q148.2 127.5 148.4 123.5Z","M102.4 128.9Q102.5 122.2 101 122.8Q99.5 123.2 99 124Q98.5 124.8 97 125Q95.5 125.2 94.8 126.1Q94 127 92.9 126.5Q91.8 126 90.4 126Q89 126 88.1 126.5Q87.2 127 84.9 127.1Q82.5 127.2 81.2 129.6Q80 132 80 134.4Q80 136.8 81.1 139Q82.2 141.2 83 141.5Q83.8 141.8 93 138.6Q102.2 135.5 102.4 128.9Z","M105.8 122.4Q105.2 122.5 105.1 128.6Q105 134.8 105.5 135.5Q106 136.2 109.6 137Q113.2 137.8 117.6 139.2Q122 140.8 124.2 140.5Q126.5 140.2 127.1 139Q127.8 137.8 127.8 135.4Q127.8 133 126 130.1Q124.2 127.2 118.4 126.6Q112.5 126 109.4 124.1Q106.2 122.2 105.8 122.4Z","M102.6 145.1Q102.5 138.5 101.2 138.2Q100 138 96.1 139.5Q92.2 141 91.1 141Q90 141 86.2 142.6Q82.5 144.2 82.2 148.5Q82 152.8 82.8 154.2Q83.5 155.8 84.2 156.2Q85 156.8 86.9 156.8Q88.8 156.8 89.6 156.2Q90.5 155.8 96.1 154.5Q101.8 153.2 102.2 152.5Q102.8 151.8 102.6 145.1Z","M106.5 138.2Q105.2 138.5 105.1 145.1Q105 151.8 105.5 152.5Q106 153.2 109.5 154.5Q113 155.8 115.1 155.8Q117.2 155.8 118.1 156.2Q119 156.8 121.8 156.5Q124.5 156.2 125.1 155Q125.8 153.8 125.8 149.4Q125.8 145 125.2 144.2Q124.8 143.5 116.2 140.8Q107.8 138 106.5 138.2Z","M59.8 123Q57.8 123 57.2 124.2Q56.8 125.5 57.4 128.1Q58 130.8 61 136.9Q64 143 65.5 144.8Q67 146.5 68 149.5Q69 152.5 69 153.6Q69 154.8 70.5 158.6Q72 162.5 72 168.9Q72 175.2 71 178.6Q70 182 70 185.4Q70 188.8 71.5 191Q73 193.2 78.5 196Q84 198.8 85 198.8Q86 198.8 86.4 197.9Q86.8 197 84.8 191.6Q82.8 186.2 82.8 183.1Q82.8 180 82.2 179.1Q81.8 178.2 81.8 171.6Q81.8 165 81.2 164.1Q80.8 163.2 80.8 157.6Q80.8 152 80.2 151.1Q79.8 150.2 79.8 146.1Q79.8 142 78.8 139.1Q77.8 136.2 77.8 132.9Q77.8 129.5 78.6 128Q79.5 126.5 76 126.2Q72.5 126 71.6 125.5Q70.8 125 68.4 125.4Q66 125.8 64.6 125.2Q63.2 124.8 62.5 123.9Q61.8 123 59.8 123Z","M137.4 126.2Q136.8 125 132 125.8Q127.2 126.5 128.1 128.5Q129 130.5 129 135.4Q129 140.2 128.5 141.1Q128 142 128 148.6Q128 155.2 127 158.6Q126 162 125.5 172.6Q125 183.2 124.5 184.1Q124 185 123.5 188.6Q123 192.2 122 194.6Q121 197 121.5 197.9Q122 198.8 122.9 198.8Q123.8 198.8 129.2 196Q134.8 193.2 136 192Q137.2 190.8 138 188.8Q138.8 186.8 138.2 183.4Q137.8 180 136.8 177.1Q135.8 174.2 135.8 168.9Q135.8 163.5 137.2 160.1Q138.8 156.8 139.8 151.6Q140.8 146.5 143.2 143.2Q145.8 140 147.6 135.2Q149.5 130.5 147.8 130.2Q146 130 144.1 130.8Q142.2 131.5 140.1 129.5Q138 127.5 137.4 126.2Z","M102.6 163.1Q102.5 155.5 101.8 155.2Q101 155 100.1 155.5Q99.2 156 93 157.4Q86.8 158.8 85.1 158.5Q83.5 158.2 83.2 161.5Q83 164.8 83.5 165.6Q84 166.5 84.2 169.1Q84.5 171.8 86.2 172.8Q88 173.8 93.4 173.8Q98.8 173.8 100.2 173Q101.8 172.2 102.2 171.5Q102.8 170.8 102.6 163.1Z","M106 155.2Q105.2 155.5 105.4 164Q105.5 172.5 106.8 173.1Q108 173.8 111.9 174.2Q115.8 174.8 116.6 174.2Q117.5 173.8 118.6 173.8Q119.8 173.8 121.5 172.8Q123.2 171.8 123.5 169.6Q123.8 167.5 124.2 166.6Q124.8 165.8 124.6 162.5Q124.5 159.2 123 159.1Q121.5 159 120.6 158.5Q119.8 158 118.1 158Q116.5 158 111.6 156.5Q106.8 155 106 155.2Z","M84.8 174.4Q84.2 174.5 84.1 176.6Q84 178.8 84.5 179.6Q85 180.5 85 183.1Q85 185.8 87 191.9Q89 198 90 199.1Q91 200.2 92.5 201Q94 201.8 98.1 202.1Q102.2 202.5 102.4 189Q102.5 175.5 101.2 175.2Q100 175 99.1 175.5Q98.2 176 93.9 176Q89.5 176 87.4 175.1Q85.2 174.2 84.8 174.4Z","M123.6 176.1Q123.5 174.5 123 174.4Q122.5 174.2 120.9 175.1Q119.2 176 114.4 176Q109.5 176 108.6 175.5Q107.8 175 106.5 175.2Q105.2 175.5 105.4 189Q105.5 202.5 109.6 202.1Q113.8 201.8 115.6 201Q117.5 200.2 118.6 198Q119.8 195.8 120.8 192.2Q121.8 188.8 122.2 184.1Q122.8 179.5 123.2 178.6Q123.8 177.8 123.6 176.1Z"],"Tríceps":["M41.4 112Q41 111.2 37.9 113.5Q34.8 115.8 33.5 116Q32.2 116.2 31.1 117.5Q30 118.8 29 120.9Q28 123 26.5 128Q25 133 25 137.6Q25 142.2 24.5 143.1Q24 144 24 148.4Q24 152.8 24.4 153.2Q24.8 153.8 25.2 153.5Q25.8 153.2 25.8 152.4Q25.8 151.5 27.2 149.1Q28.8 146.8 29.2 143.1Q29.8 139.5 32.2 132Q34.8 124.5 38.2 118.6Q41.8 112.8 41.4 112Z","M29.5 159.4Q29 159.2 28.6 159.6Q28.2 160 27.9 161.6Q27.5 163.2 27.5 164.8Q27.5 166.2 28.2 167.1Q29 168 29.8 168Q30.5 168 31.6 167Q32.8 166 33.5 164.8Q34.2 163.5 33.2 162.9Q32.2 162.2 31.1 160.9Q30 159.5 29.5 159.4Z"],"Bíceps":["M54.2 106Q52.8 103 51.9 103.2Q51 103.5 48.8 105.2Q46.5 107 46.1 108.4Q45.8 109.8 43.4 112.8Q41 115.8 37.5 123.4Q34 131 32 138Q30 145 30 146.6Q30 148.2 29.5 149.1Q29 150 29 153.4Q29 156.8 30.2 158.8Q31.5 160.8 32.2 161.2Q33 161.8 34.9 161Q36.8 160.2 38 159Q39.2 157.8 42 153.4Q44.8 149 48.8 138.4Q52.8 127.8 52.8 126.1Q52.8 124.5 53.2 123.1Q53.8 121.8 54.8 120.8Q55.8 119.8 55.8 114.4Q55.8 109 54.2 106Z","M159 106.5Q155.8 105 154.9 107Q154 109 154 115.9Q154 122.8 154.5 123.6Q155 124.5 155 126.1Q155 127.8 156 130.1Q157 132.5 157 133.6Q157 134.8 160.8 142.8Q164.5 150.8 169.5 157.2Q174.5 163.8 176.4 165.6Q178.2 167.5 179.1 167.6Q180 167.8 180.8 164.6Q181.5 161.5 181 160.4Q180.5 159.2 179.6 158.5Q178.8 157.8 178.9 156.2Q179 154.8 179.4 154.8Q179.8 154.8 179.9 156Q180 157.2 180.6 157.4Q181.2 157.5 181.5 155.1Q181.8 152.8 183 151.8Q184.2 150.8 184.5 149.9Q184.8 149 184.2 148.1Q183.8 147.2 183.2 140.6Q182.8 134 181.2 129Q179.8 124 177.5 119.6Q175.2 115.2 172 113.6Q168.8 112 167.9 112.2Q167 112.5 167 113.2Q167 114 167.9 115Q168.8 116 171.4 121.8Q174 127.5 176.4 135.9Q178.8 144.2 178.5 146.2Q178.2 148.2 177 142.4Q175.8 136.5 172.2 127.5Q168.8 118.5 165.9 114.6Q163 110.8 162.6 109.4Q162.2 108 159 106.5Z"],"Antebrazo y agarre":["M170.6 162.1Q169.8 162 169.4 162.5Q169 163 169 164.9Q169 166.8 169.5 167.6Q170 168.5 170 170.6Q170 172.8 172.4 174.9Q174.8 177 175.9 178.6Q177 180.2 177.8 180.4Q178.5 180.5 178.6 178.5Q178.8 176.5 179.8 175.1Q180.8 173.8 180.2 171.8Q179.8 169.8 177.2 167.1Q174.8 164.5 173.1 163.4Q171.5 162.2 170.6 162.1Z","M24.8 155.8Q23.2 155.2 22.4 155.6Q21.5 156 19.2 159.4Q17 162.8 15 166.9Q13 171 12 174.5Q11 178 11 180.6Q11 183.2 10.5 184.1Q10 185 10 196.1Q10 207.2 9.5 208.1Q9 209 9 212.6Q9 216.2 8.5 217.1Q8 218 8 219.4Q8 220.8 8.5 221.2Q9 221.8 10.9 221.8Q12.8 221.8 13.2 221.2Q13.8 220.8 13.8 219.1Q13.8 217.5 14.2 216.6Q14.8 215.8 16.2 208.6Q17.8 201.5 18.8 199.6Q19.8 197.8 19.8 196.1Q19.8 194.5 22.9 186.8Q26 179 26.8 178.4Q27.5 177.8 29.1 177.8Q30.8 177.8 31.4 177.4Q32 177 33.1 177.2Q34.2 177.5 36.5 174.6Q38.8 171.8 38.8 170.1Q38.8 168.5 39.2 167.6Q39.8 166.8 39.6 164.1Q39.5 161.5 38.4 161.4Q37.2 161.2 34 165Q30.8 168.8 29.1 168.8Q27.5 168.8 27.1 168.4Q26.8 168 26.8 165.8Q26.8 163.5 27.2 162.6Q27.8 161.8 27.8 160.4Q27.8 159 27 157.6Q26.2 156.2 24.8 155.8Z","M182 174.6Q181.2 174.2 180.8 174.9Q180.2 175.5 180.4 176.5Q180.5 177.5 179.8 178.1Q179 178.8 179.5 181.2Q180 183.8 182.2 186.8Q184.5 189.8 185.5 190.1Q186.5 190.5 186.6 189.2Q186.8 188 184.8 183.1Q182.8 178.2 182.8 176.6Q182.8 175 182 174.6Z","M185 155.4Q184.2 155.2 183.6 156.1Q183 157 182 160.5Q181 164 181 167.4Q181 170.8 182 172.6Q183 174.5 183 176.1Q183 177.8 187 188.6Q191 199.5 191 201.1Q191 202.8 193.5 209.6Q196 216.5 196 217.6Q196 218.8 196.8 220.1Q197.5 221.5 199.1 221.6Q200.8 221.8 201.1 221.1Q201.5 220.5 201.1 219.9Q200.8 219.2 200.8 217.1Q200.8 215 200.2 214.1Q199.8 213.2 199.8 209.6Q199.8 206 199.2 205.1Q198.8 204.2 198.8 195.6Q198.8 187 198.2 186.1Q197.8 185.2 197.8 182.1Q197.8 179 195.8 173.4Q193.8 167.8 190.5 162.4Q187.2 157 186.5 156.2Q185.8 155.5 185 155.4Z","M37.5 177.4Q37.2 175 36.4 175.5Q35.5 176 32 180.5Q28.5 185 23.8 192.4Q19 199.8 17 206.9Q15 214 15 215.1Q15 216.2 14.5 217.1Q14 218 14 219.9Q14 221.8 14.5 222.2Q15 222.8 16.1 222.2Q17.2 221.8 19 216.1Q20.8 210.5 28.2 197.8Q35.8 185 36.8 182.4Q37.8 179.8 37.5 177.4Z","M172 175.4Q171.2 175.2 171.1 177Q171 178.8 172.8 183.2Q174.5 187.8 180.1 196.4Q185.8 205 189.5 213.6Q193.2 222.2 194.5 222.2Q195.8 222.2 196.1 221.8Q196.5 221.2 196.1 219.1Q195.8 217 191.8 206.4Q187.8 195.8 180.2 185.6Q172.8 175.5 172 175.4Z","M30.9 179.1Q30.8 178.5 29.5 178.4Q28.2 178.2 27.2 178.9Q26.2 179.5 24.2 184.4Q22.2 189.2 22.1 190.5Q22 191.8 22.5 191.9Q23 192 23.5 191.6Q24 191.2 25.6 188.8Q27.2 186.2 27.4 185.5Q27.5 184.8 28.8 183.6Q30 182.5 30.5 181.1Q31 179.8 30.9 179.1Z"],"Cadera":["M70 196.5Q69.2 196.2 68.6 197.1Q68 198 68.2 199.2Q68.5 200.5 67.9 200.9Q67.2 201.2 67.4 202.4Q67.5 203.5 66.9 203.9Q66.2 204.2 65.6 205.6Q65 207 65.1 208.1Q65.2 209.2 66.8 209.6Q68.2 210 69.8 209.5Q71.2 209 71.9 209.2Q72.5 209.5 72.4 210.5Q72.2 211.5 74 213.2Q75.8 215 76.1 215.9Q76.5 216.8 78.1 218Q79.8 219.2 79.4 220.5Q79 221.8 80 224.4Q81 227 81.6 227.8Q82.2 228.5 83.5 228.8Q84.8 229 85.8 230Q86.8 231 89.9 237.5Q93 244 94.2 245.9Q95.5 247.8 96.5 248.1Q97.5 248.5 97.6 247Q97.8 245.5 98.2 244.6Q98.8 243.8 98.8 241.9Q98.8 240 96.9 237.9Q95 235.8 93.4 233Q91.8 230.2 90.2 225Q88.8 219.8 87.4 218.6Q86 217.5 85.6 215.8Q85.2 214 81.8 208.5Q78.2 203 76 200.8Q73.8 198.5 72.6 198.5Q71.5 198.5 71.1 197.6Q70.8 196.8 70 196.5Z","M80.5 199.5Q79.8 199.8 79.5 200.5Q79.2 201.2 85 210.6Q90.8 220 93.6 226.4Q96.5 232.8 97.6 233.8Q98.8 234.8 100 234.8Q101.2 234.8 103.5 235.8Q105.8 236.8 106.8 236.5Q107.8 236.2 109.5 234.5Q111.2 232.8 113.1 227.1Q115 221.5 116.6 220.1Q118.2 218.8 119.1 216.1Q120 213.5 121.1 212.6Q122.2 211.8 123.9 209Q125.5 206.2 125.1 205Q124.8 203.8 124 203Q123.2 202.2 121.1 202.9Q119 203.5 117 203.2Q115 203 113.8 204Q112.5 205 111.6 204.5Q110.8 204 103.1 204Q95.5 204 88.4 201.6Q81.2 199.2 80.5 199.5Z","M139.5 197.6Q138.2 195.2 137.8 195.2Q137.2 195.2 134.6 198.4Q132 201.5 130.6 201.5Q129.2 201.5 129.4 203.4Q129.5 205.2 128.2 206Q127 206.8 126 208.4Q125 210 124.9 211.4Q124.8 212.8 124.2 213.6Q123.8 214.5 122.9 215Q122 215.5 121.9 216.6Q121.8 217.8 119.9 220.9Q118 224 116.4 228.9Q114.8 233.8 113.8 235.2Q112.8 236.8 111.1 237.9Q109.5 239 109.2 241.9Q109 244.8 109.5 245.6Q110 246.5 110.1 248Q110.2 249.5 111.4 249.4Q112.5 249.2 114.2 245.8Q116 242.2 117.1 241.5Q118.2 240.8 119.1 238.4Q120 236 121.8 233.8Q123.5 231.5 123.8 230.5Q124 229.5 125.2 229.4Q126.5 229.2 127.6 225.4Q128.8 221.5 130.8 218.8Q132.8 216 133.4 214.5Q134 213 136.8 210.9Q139.5 208.8 140.8 209.2Q142 209.8 142.8 209.5Q143.5 209.2 142.1 204.6Q140.8 200 139.5 197.6Z"],"Cuádriceps":["M143.2 211.8Q142.2 211.2 140.6 211.9Q139 212.5 137.2 214.2Q135.5 216 133.2 220.5Q131 225 129 232Q127 239 127 241.9Q127 244.8 127.9 246.8Q128.8 248.8 131 248.2Q133.2 247.8 135.6 248.8Q138 249.8 139 249.8Q140 249.8 140.5 247.9Q141 246 142.5 243.5Q144 241 145 240Q146 239 148.2 238.8Q150.5 238.5 150.1 236.5Q149.8 234.5 150.2 233.6Q150.8 232.8 150.8 230.9Q150.8 229 150.2 228.1Q149.8 227.2 149.8 226.1Q149.8 225 147.6 219.6Q145.5 214.2 144.9 213.2Q144.2 212.2 143.2 211.8Z","M69.8 213.1Q67.2 211.2 65.9 211.8Q64.5 212.2 63.8 213.5Q63 214.8 60.5 221.9Q58 229 58 230.1Q58 231.2 57.1 232.9Q56.2 234.5 57.1 236.5Q58 238.5 58.5 247.1Q59 255.8 59.9 258.6Q60.8 261.5 62.1 259.6Q63.5 257.8 66 256Q68.5 254.2 69.8 251.1Q71 248 72.4 246.5Q73.8 245 74.4 243.4Q75 241.8 77.9 240.9Q80.8 240 80.8 238.5Q80.8 237 78.8 230.4Q76.8 223.8 74.5 219.4Q72.2 215 69.8 213.1Z","M57 238.6Q56.2 238.2 55.6 239.1Q55 240 55 241.6Q55 243.2 54.5 244.1Q54 245 54 247.6Q54 250.2 53.5 251.1Q53 252 52.5 261.9Q52 271.8 52.5 272.6Q53 273.5 53 277.6Q53 281.8 53.5 282.6Q54 283.5 54 286.1Q54 288.8 54.5 289.6Q55 290.5 56 297.1Q57 303.8 57.6 305.5Q58.2 307.2 59.1 307.5Q60 307.8 62.9 303.4Q65.8 299 66.8 296.4Q67.8 293.8 68.9 293.2Q70 292.8 70.9 291.2Q71.8 289.8 75.8 277.6Q79.8 265.5 81.2 262.1Q82.8 258.8 82.8 254.9Q82.8 251 82.2 250.1Q81.8 249.2 81.6 245.8Q81.5 242.2 80.5 242.1Q79.5 242 79 242.8Q78.5 243.5 76.9 243.4Q75.2 243.2 73.1 246Q71 248.8 69.9 251.6Q68.8 254.5 66 256.5Q63.2 258.5 62.1 260.8Q61 263 60.4 262.1Q59.8 261.2 59.8 259.6Q59.8 258 59.2 257.1Q58.8 256.2 58.2 247.6Q57.8 239 57 238.6Z","M152.1 235.1Q151.5 234.2 150.8 234.6Q150 235 150.5 236.2Q151 237.5 150.8 242.4Q150.5 247.2 150.2 243.9Q150 240.5 149.2 239.9Q148.5 239.2 146.9 239.8Q145.2 240.2 143.6 243Q142 245.8 141.5 248.2Q141 250.8 138 250.2Q135 249.8 133.5 248.9Q132 248 129.4 249Q126.8 250 126.4 250.5Q126 251 126 255.4Q126 259.8 128.5 266.8Q131 273.8 133.5 279.1Q136 284.5 136.5 286.6Q137 288.8 138.1 290.6Q139.2 292.5 139.8 292.5Q140.2 292.5 140.6 291.6Q141 290.8 141.4 290.8Q141.8 290.8 141.9 293.8Q142 296.8 143.5 299.9Q145 303 146.9 305.2Q148.8 307.5 149.8 306.6Q150.8 305.8 150.8 304.6Q150.8 303.5 151.8 300.6Q152.8 297.8 152.8 296.1Q152.8 294.5 153.8 291.1Q154.8 287.8 154.8 285.6Q154.8 283.5 155.2 282.6Q155.8 281.8 155.8 278.6Q155.8 275.5 156.2 274.6Q156.8 273.8 156.2 262.4Q155.8 251 155.2 250.1Q154.8 249.2 154.8 247.1Q154.8 245 154.2 244.1Q153.8 243.2 153.2 239.6Q152.8 236 152.1 235.1Z","M90.9 282Q91 280 83.6 280Q76.2 280 73.1 287.4Q70 294.8 70.1 297.8Q70.2 300.8 72.1 305.8Q74 310.8 75.4 312.6Q76.8 314.5 78.1 313.5Q79.5 312.5 81.8 308.9Q84 305.2 84.4 304.1Q84.8 303 84.8 301.2Q84.8 299.5 85.2 298.6Q85.8 297.8 85.8 296Q85.8 294.2 88.2 289.1Q90.8 284 90.9 282Z","M125 280Q116.8 280 117.4 281.6Q118 283.2 118 284.5Q118 285.8 119 287.6Q120 289.5 120 290.6Q120 291.8 121.1 293.5Q122.2 295.2 123.1 300Q124 304.8 125.6 307.6Q127.2 310.5 129.8 312Q132.2 313.5 133 312.8Q133.8 312 135.8 307.5Q137.8 303 138.4 299.4Q139 295.8 136.1 287.9Q133.2 280 125 280Z","M69.1 300.1Q68.5 299.2 67.8 299.5Q67 299.8 62.5 306.4Q58 313 58 314.1Q58 315.2 57.5 316.1Q57 317 57 319.6Q57 322.2 56.5 323.1Q56 324 56 327.1Q56 330.2 55 332Q54 333.8 54.6 334.2Q55.2 334.8 63.6 334.8Q72 334.8 72.9 333.9Q73.8 333 76.8 327Q79.8 321 80.8 316.9Q81.8 312.8 81.1 312.5Q80.5 312.2 78.6 314Q76.8 315.8 75.8 315.5Q74.8 315.2 72.8 311.2Q70.8 307.2 70.2 304.1Q69.8 301 69.1 300.1Z","M140.8 299.4Q139.8 299 138.9 302.8Q138 306.5 136 310.8Q134 315 133 315.4Q132 315.8 130.9 314.2Q129.8 312.8 128.8 312.4Q127.8 312 127.2 312.8Q126.8 313.5 126.9 315.2Q127 317 128.2 320.4Q129.5 323.8 132.5 329.2Q135.5 334.8 145 334.8Q154.5 334.8 154.6 334.4Q154.8 334 153.9 332.9Q153 331.8 152.4 330.1Q151.8 328.5 151.2 320.8Q150.8 313 147.6 309.2Q144.5 305.5 143.1 302.6Q141.8 299.8 140.8 299.4Z"],"Aductores":["M83 230.5Q82.2 230.2 82.1 231.5Q82 232.8 82.5 233.6Q83 234.5 83 236.1Q83 237.8 83.5 238.6Q84 239.5 84 242.6Q84 245.8 84.5 246.6Q85 247.5 84.5 249.1Q84 250.8 84 255.2Q84 259.8 84.5 260.6Q85 261.5 84.9 264.1Q84.8 266.8 84.4 266.8Q84 266.8 83.9 265.1Q83.8 263.5 83.1 263.4Q82.5 263.2 80.2 268Q78 272.8 77.1 276.2Q76.2 279.8 83.8 279.8Q91.2 279.8 91.5 278Q91.8 276.2 92.8 273.6Q93.8 271 93.8 269.1Q93.8 267.2 94.8 264.6Q95.8 262 95.8 257Q95.8 252 94.9 250.9Q94 249.8 90.4 242.2Q86.8 234.8 85.2 232.8Q83.8 230.8 83 230.5Z","M125.1 231.5Q124.5 231.2 121.9 234.8Q119.2 238.2 116.5 245Q113.8 251.8 112.4 253.9Q111 256 111 257.4Q111 258.8 111.6 260.2Q112.2 261.8 112.6 265.4Q113 269 114.9 274.4Q116.8 279.8 124.9 279.8Q133 279.8 131.2 276.2Q129.5 272.8 128.8 269.6Q128 266.5 126.9 264.4Q125.8 262.2 125.8 261Q125.8 259.8 124.8 258.9Q123.8 258 124.2 256.5Q124.8 255 124.8 253Q124.8 251 124.2 250.1Q123.8 249.2 123.8 245.8Q123.8 242.2 124.8 239.1Q125.8 236 125.8 233.9Q125.8 231.8 125.1 231.5Z"],"Gemelos y tobillo":["M53.8 335.6Q53.2 335.2 52.8 335.4Q52.2 335.5 51.1 337.1Q50 338.8 48 342.9Q46 347 44 354Q42 361 42 367.4Q42 373.8 42.5 374.6Q43 375.5 43 378.1Q43 380.8 44 382.8Q45 384.8 45.9 384.5Q46.8 384.2 47.8 383.1Q48.8 382 52.2 372.9Q55.8 363.8 55.8 360.6Q55.8 357.5 56.2 356.6Q56.8 355.8 56.8 351.4Q56.8 347 56.2 346.1Q55.8 345.2 55.8 342.6Q55.8 340 55 338Q54.2 336 53.8 335.6Z","M69.8 337.1Q71.8 335 63.6 335Q55.5 335 56.2 336.6Q57 338.2 57 341.5Q57 344.8 57.5 345.6Q58 346.5 57.5 354.4Q57 362.2 56.5 363.1Q56 364 56 365.1Q56 366.2 54.5 369.1Q53 372 52.9 373.8Q52.8 375.5 51.8 376.5Q50.8 377.5 49.8 380.6Q48.8 383.8 47.6 384.8Q46.5 385.8 45.6 385.5Q44.8 385.2 44.4 385.6Q44 386 44.5 387.1Q45 388.2 45.4 394.1Q45.8 400 46.4 401.8Q47 403.5 47 406.1Q47 408.8 47.5 409.6Q48 410.5 48 415.1Q48 419.8 48.9 420.2Q49.8 420.8 51.2 419.4Q52.8 418 53.4 416.8Q54 415.5 54.2 413.6Q54.5 411.8 54.8 415.2Q55 418.8 56.4 420.8Q57.8 422.8 58.4 422.8Q59 422.8 59.4 422.2Q59.8 421.8 59.8 417.5Q59.8 413.2 63.2 402.1Q66.8 391 66.8 389.5Q66.8 388 65.2 385.1Q63.8 382.2 63.4 379.1Q63 376 62.4 374.6Q61.8 373.2 61.8 370.4Q61.8 367.5 62.2 366.6Q62.8 365.8 62.6 364.5Q62.5 363.2 61.6 362.6Q60.8 362 61.2 361Q61.8 360 61.8 357.6Q61.8 355.2 63.6 349.1Q65.5 343 66.6 341.1Q67.8 339.2 69.8 337.1Z","M74 337.1Q73.2 336.2 72.4 336.6Q71.5 337 68.8 341.5Q66 346 65 349Q64 352 64 353.6Q64 355.2 63.5 356.1Q63 357 63 364.9Q63 372.8 63.5 373.6Q64 374.5 64.5 378.1Q65 381.8 65.8 383.8Q66.5 385.8 67 386.1Q67.5 386.5 68 386.4Q68.5 386.2 69.6 384.6Q70.8 383 72.8 378.4Q74.8 373.8 75.8 370.2Q76.8 366.8 76.8 358.4Q76.8 350 76.2 349.1Q75.8 348.2 75.2 343.1Q74.8 338 74 337.1Z","M135 337.4Q134.2 337.2 133.6 338.1Q133 339 132.5 344.6Q132 350.2 131.5 351.1Q131 352 131 357.9Q131 363.8 133 370.4Q135 377 137 381Q139 385 140.1 385.8Q141.2 386.5 142 385.6Q142.8 384.8 143.8 380.1Q144.8 375.5 145.2 374.6Q145.8 373.8 145.8 365.9Q145.8 358 145.2 357.1Q144.8 356.2 144.2 353.1Q143.8 350 142.2 346.9Q140.8 343.8 138.2 340.6Q135.8 337.5 135 337.4Z","M145.1 335Q135.8 335 138.8 339Q141.8 343 141.9 344.4Q142 345.8 143.1 346.9Q144.2 348 145.1 350.6Q146 353.2 146 355.1Q146 357 146.5 357.8Q147 358.5 147 364.9Q147 371.2 146.4 372.6Q145.8 374 145.4 377.2Q145 380.5 143.9 383.5Q142.8 386.5 141.9 387.2Q141 388 141 389Q141 390 144.5 401.1Q148 412.2 148.5 417.5Q149 422.8 149.6 423.1Q150.2 423.5 152 420.8Q153.8 418 154 416.6Q154.2 415.2 154.9 417Q155.5 418.8 157 420.1Q158.5 421.5 159.1 421.1Q159.8 420.8 159.8 417.1Q159.8 413.5 160.2 412.6Q160.8 411.8 161.2 404.6Q161.8 397.5 162.4 396.1Q163 394.8 163.4 391.4Q163.8 388 160.8 384.2Q157.8 380.5 156.8 378.5Q155.8 376.5 155.2 373.1Q154.8 369.8 153.2 366.1Q151.8 362.5 152.1 360.9Q152.5 359.2 151.6 356.9Q150.8 354.5 150.8 347.4Q150.8 340.2 151.4 338.8Q152 337.2 153 336.6Q154 336 154.2 335.5Q154.5 335 145.1 335Z","M155.8 336.4Q154.8 336 153.9 337.5Q153 339 153 340.1Q153 341.2 152.5 342.1Q152 343 152 350.4Q152 357.8 152.5 358.6Q153 359.5 153 361.6Q153 363.8 153.5 364.6Q154 365.5 155 370.1Q156 374.8 157 376.1Q158 377.5 158.5 379.2Q159 381 160.2 382.9Q161.5 384.8 162.5 385.1Q163.5 385.5 164.1 384.6Q164.8 383.8 164.8 381.6Q164.8 379.5 165.2 378.6Q165.8 377.8 165.8 368.9Q165.8 360 163.2 352.4Q160.8 344.8 158.8 340.8Q156.8 336.8 155.8 336.4Z"]},"knees":[]},"back":{"w":218,"h":460,"groups":{"_":["M102 7.2Q99 8.5 96.8 10.8Q94.5 13 92.8 16.5Q91 20 91 27Q91 34 89.5 34.4Q88 34.8 88 36.2Q88 37.8 88.6 39.5Q89.2 41.2 91 41.8Q92.8 42.2 93.4 43.4Q94 44.5 94 45.6Q94 46.8 94.9 48.2Q95.8 49.8 99.1 48.2Q102.5 46.8 108.9 46.8Q115.2 46.8 117 47.4Q118.8 48 119.9 48.9Q121 49.8 122 49.8Q123 49.8 124 46.4Q125 43 126.8 42.1Q128.5 41.2 129.1 39.5Q129.8 37.8 129.6 36Q129.5 34.2 128.1 33.6Q126.8 33 127.2 31.9Q127.8 30.8 127.8 26.4Q127.8 22 126.5 18.5Q125.2 15 123 12.2Q120.8 9.5 116.8 7.8Q112.8 6 108.9 6Q105 6 102 7.2Z","M10.9 225Q10 225 9.5 225.5Q9 226 9 228.1Q9 230.2 8.5 231.1Q8 232 8 235.6Q8 239.2 7.5 240.1Q7 241 7 243.1Q7 245.2 6.5 246.5Q6 247.8 8.2 254.8Q10.5 261.8 12.2 263.5Q14 265.2 16.1 266.5Q18.2 267.8 18.4 266.5Q18.5 265.2 16.1 261.2Q13.8 257.2 13.2 254.4Q12.8 251.5 13.2 250.6Q13.8 249.8 13.8 248.6Q13.8 247.5 15.2 245.1Q16.8 242.8 18.2 243.9Q19.8 245 20 247.1Q20.2 249.2 21 249.1Q21.8 249 21.8 243.5Q21.8 238 21 236Q20.2 234 19.1 232.9Q18 231.8 17.2 229.6Q16.5 227.5 15.2 227.1Q14 226.8 12.9 225.9Q11.8 225 10.9 225Z","M209.4 225.6Q209 225.2 205.8 226.2Q202.5 227.2 202.1 228.5Q201.8 229.8 199.4 233.4Q197 237 197 243Q197 249 197.8 249.1Q198.5 249.2 198.6 247.9Q198.8 246.5 199.4 245.2Q200 244 201 243.4Q202 242.8 203.5 245.1Q205 247.5 205 248.6Q205 249.8 205.5 250.6Q206 251.5 206 253.4Q206 255.2 203.1 260.9Q200.2 266.5 200.5 267.1Q200.8 267.8 201.8 267.5Q202.8 267.2 205.8 264.1Q208.8 261 210.6 254.6Q212.5 248.2 212.1 247.2Q211.8 246.2 211.8 244.1Q211.8 242 211.2 241.1Q210.8 240.2 210.8 237.6Q210.8 235 210.2 234.1Q209.8 233.2 209.8 229.6Q209.8 226 209.4 225.6Z","M52.6 428Q52.5 426.2 50.4 426.9Q48.2 427.5 47.6 428.8Q47 430 47.1 433.2Q47.2 436.5 48 436.4Q48.8 436.2 50 435Q51.2 433.8 52 431.8Q52.8 429.8 52.6 428Z","M170.8 425.2Q169.8 425 169.4 425.4Q169 425.8 169 427.8Q169 429.8 169.8 431.2Q170.5 432.8 171.9 434.5Q173.2 436.2 173.8 436.4Q174.2 436.5 174.5 433.8Q174.8 431 174.2 429.5Q173.8 428 172.8 426.8Q171.8 425.5 170.8 425.2Z","M59.9 426.9Q57 422.8 56.4 422.5Q55.8 422.2 55.4 422.6Q55 423 55 425.6Q55 428.2 53.9 431.5Q52.8 434.8 50.8 436.8Q48.8 438.8 47.1 439.4Q45.5 440 43.1 443.4Q40.8 446.8 38.1 448.9Q35.5 451 35.5 451.8Q35.5 452.5 41.4 452.6Q47.2 452.8 50.1 453.8Q53 454.8 55.9 454.8Q58.8 454.8 60.8 454Q62.8 453.2 63.5 452.5Q64.2 451.8 64.5 450.9Q64.8 450 62.8 444.6Q60.8 439.2 60.8 437.4Q60.8 435.5 61.8 433.2Q62.8 431 59.9 426.9Z","M163 425.2Q161.5 426.2 160.8 427.6Q160 429 160 430.9Q160 432.8 160.6 433.6Q161.2 434.5 162.5 434Q163.8 433.5 164 433.9Q164.2 434.2 161.6 440.6Q159 447 158.8 449.4Q158.5 451.8 159.2 452.5Q160 453.2 162 454Q164 454.8 166.9 454.8Q169.8 454.8 172.6 453.8Q175.5 452.8 180.9 452.6Q186.2 452.5 186.2 451.8Q186.2 451 183.1 448.9Q180 446.8 177.6 443.4Q175.2 440 172.6 437.4Q170 434.8 168.1 429.9Q166.2 425 165.4 424.6Q164.5 424.2 163 425.2Z","M158.9 129.1Q158.5 128.8 157.6 129.2Q156.8 129.8 156.1 131.5Q155.5 133.2 155.8 134.1Q156 135 156.5 135.1Q157 135.2 157.6 134.8Q158.2 134.2 158.2 133.5Q158.2 132.8 158.8 132Q159.2 131.2 159.2 130.4Q159.2 129.5 158.9 129.1Z"],"Trapecios":["M112.6 48.1Q110.5 48.2 110.4 53.9Q110.2 59.5 111 59.4Q111.8 59.2 112.9 58.1Q114 57 115.4 57Q116.8 57 118.5 57.5Q120.2 58 120.9 59.9Q121.5 61.8 122.9 62.2Q124.2 62.8 124.5 62.2Q124.8 61.8 123.8 59.5Q122.8 57.2 122.8 56Q122.8 54.8 121.9 54Q121 53.2 120.9 52.5Q120.8 51.8 120.4 51.4Q120 51 118.6 50.9Q117.2 50.8 116 49.4Q114.8 48 112.6 48.1Z","M104.9 48Q103 48 100.5 49.2Q98 50.5 96.8 51.8Q95.5 53 95.2 55.6Q95 58.2 94.4 59.5Q93.8 60.8 92.2 62.2Q90.8 63.8 86.9 65.6Q83 67.5 82.2 68.5Q81.5 69.5 80.5 69.4Q79.5 69.2 78.5 69.8Q77.5 70.2 77.1 71.2Q76.8 72.2 77 72.9Q77.2 73.5 77.9 73.5Q78.5 73.5 82.5 72.1Q86.5 70.8 87.8 71.2Q89 71.8 95.9 71.9Q102.8 72 104.9 76.2Q107 80.5 107 86.1Q107 91.8 107.6 92.1Q108.2 92.5 108.5 87.6Q108.8 82.8 110.2 81.2Q111.8 79.8 112.2 76.4Q112.8 73 112 71Q111.2 69 110 68Q108.8 67 108.8 58.5Q108.8 50 107.8 49Q106.8 48 104.9 48Z","M82.8 72.4Q79 73.5 78.5 74.1Q78 74.8 78.2 77.1Q78.5 79.5 80.9 79.6Q83.2 79.8 85.6 80.8Q88 81.8 89.9 81.9Q91.8 82 92.9 82.9Q94 83.8 95.4 84Q96.8 84.2 97.9 85.9Q99 87.5 100 90.5Q101 93.5 101.5 97.1Q102 100.8 102.8 101.1Q103.5 101.5 103.8 100.2Q104 99 105 97.6Q106 96.2 106.8 95.9Q107.5 95.5 107.6 94.8Q107.8 94 107.2 93.1Q106.8 92.2 106.8 86.6Q106.8 81 105 77Q103.2 73 102.5 72.5Q101.8 72 95.1 72Q88.5 72 87.5 71.6Q86.5 71.2 82.8 72.4Z","M119.1 58.6Q117.8 58 116.9 58.2Q116 58.5 115.8 59.5Q115.5 60.5 113.6 60.2Q111.8 60 111.4 60.5Q111 61 111 64.4Q111 67.8 112 70.1Q113 72.5 113 74.4Q113 76.2 112 79.1Q111 82 111 103.4Q111 124.8 111.8 126.2Q112.5 127.8 113 127.5Q113.5 127.2 113.6 125.9Q113.8 124.5 114.8 123.1Q115.8 121.8 115.8 113.1Q115.8 104.5 117.2 99.6Q118.8 94.8 118.9 91.9Q119 89 119.5 88Q120 87 122 85Q124 83 125.2 82.4Q126.5 81.8 130.1 81.2Q133.8 80.8 134.6 80.2Q135.5 79.8 142.6 79.2Q149.8 78.8 150.6 78Q151.5 77.2 151.4 76.8Q151.2 76.2 148 74.4Q144.8 72.5 142.6 71.8Q140.5 71 138.1 69.5Q135.8 68 134.6 68Q133.5 68 131.5 67Q129.5 66 128.6 65Q127.8 64 126.1 64Q124.5 64 123.2 63.4Q122 62.8 121.4 62Q120.8 61.2 120.6 60.2Q120.5 59.2 119.1 58.6Z","M104.9 102.1Q104.5 101.8 103.9 102.1Q103.2 102.5 103.2 110Q103.2 117.5 103 118.5Q102.8 119.5 103.1 119.9Q103.5 120.2 104.2 120.1Q105 120 105.5 119.1Q106 118.2 107 118.1Q108 118 108.1 116.4Q108.2 114.8 108.8 114Q109.2 113.2 109 112.5Q108.8 111.8 107.8 111.8Q106.8 111.8 106 110.9Q105.2 110 105.2 106.2Q105.2 102.5 104.9 102.1Z","M37.1 106.9Q36.5 106.8 36 107.2Q35.5 107.8 35.5 109.6Q35.5 111.5 36.4 111.9Q37.2 112.2 38.5 111.6Q39.8 111 40 110.2Q40.2 109.5 39 108.2Q37.8 107 37.1 106.9Z","M77.5 77.1Q77.8 76.2 77 75.1Q76.2 74 75.9 72.5Q75.5 71 74.8 70.9Q74 70.8 72.8 71.8Q71.5 72.8 70.8 72.8Q70 72.8 67.1 74.6Q64.2 76.5 64.2 77.1Q64.2 77.8 66 78.5Q67.8 79.2 68.6 79.2Q69.5 79.2 70.5 78.2Q71.5 77.2 72.6 77.8Q73.8 78.2 75.5 78.1Q77.2 78 77.5 77.1Z","M106.9 98Q105.8 97.8 105.4 98Q105 98.2 104.5 99.8Q104 101.2 104.2 101.9Q104.5 102.5 104.5 106.4Q104.5 110.2 105.1 111.1Q105.8 112 106.9 112.1Q108 112.2 108.6 111.8Q109.2 111.2 109.2 105.2Q109.2 99.2 108.6 98.8Q108 98.2 106.9 98Z","M106.4 117.8Q105.8 117.5 105.1 118Q104.5 118.5 104.5 120.6Q104.5 122.8 105.2 123.5Q106 124.2 106.4 126.5Q106.8 128.8 107.6 129Q108.5 129.2 108.9 128.9Q109.2 128.5 109.2 124.9Q109.2 121.2 108.4 120.6Q107.5 120 107.2 119Q107 118 106.4 117.8Z"],"Hombros":["M148.2 81.6Q147 83 147 84.4Q147 85.8 148.8 88.8Q150.5 91.8 152.2 93.2Q154 94.8 154.6 94.8Q155.2 94.8 155.5 94.2Q155.8 93.8 154.4 92.2Q153 90.8 152.6 89.5Q152.2 88.2 154.9 86.5Q157.5 84.8 158.8 84.8Q160 84.8 161 86Q162 87.2 164 88Q166 88.8 168.4 88.8Q170.8 88.8 172.2 87.8Q173.8 86.8 173.8 85.8Q173.8 84.8 172.2 83.6Q170.8 82.5 165.8 80.8Q160.8 79 156.9 79Q153 79 151.2 79.6Q149.5 80.2 148.2 81.6Z","M71.5 83.9Q71.5 82.2 70.1 81.1Q68.8 80 67.1 80Q65.5 80 64.6 79.5Q63.8 79 59.9 79Q56 79 51 80.8Q46 82.5 42.8 85.8Q39.5 89 37.2 94Q35 99 35.1 102.8Q35.2 106.5 36.4 106.2Q37.5 106 38.6 107.2Q39.8 108.5 41.5 108.5Q43.2 108.5 43.8 107.4Q44.2 106.2 45.2 106.4Q46.2 106.5 47.6 104.8Q49 103 50.4 102.1Q51.8 101.2 53 101.4Q54.2 101.5 57 99.9Q59.8 98.2 64 94.5Q68.2 90.8 69.9 88.1Q71.5 85.5 71.5 83.9Z","M154.9 87.6Q153.2 88.5 153.4 89.6Q153.5 90.8 160.8 98.5Q168 106.2 169.9 107.1Q171.8 108 173.4 109.4Q175 110.8 178.2 111.6Q181.5 112.5 181.6 108Q181.8 103.5 182.1 102.5Q182.5 101.5 181.6 100.4Q180.8 99.2 180.8 98.1Q180.8 97 180 95Q179.2 93 177.4 90.6Q175.5 88.2 174.2 88.1Q173 88 170.5 88.9Q168 89.8 165.2 88.9Q162.5 88 161.4 86.6Q160.2 85.2 159.1 85.1Q158 85 157.2 85.9Q156.5 86.8 154.9 87.6Z"],"Espalda alta":["M79.4 80.5Q73 80 72.6 80.6Q72.2 81.2 73.1 83.2Q74 85.2 73 87.2Q72 89.2 68.4 92.5Q64.8 95.8 60.9 98.1Q57 100.5 56.5 101.8Q56 103 57 104.8Q58 106.5 59.5 111.8Q61 117 63.8 121.4Q66.5 125.8 69.8 129Q73 132.2 75.5 133.5Q78 134.8 82.4 134.8Q86.8 134.8 90.2 133Q93.8 131.2 95.8 129.8Q97.8 128.2 99.8 125Q101.8 121.8 101.8 120.6Q101.8 119.5 102.2 118.6Q102.8 117.8 102.8 110.4Q102.8 103 102.2 102.1Q101.8 101.2 101.2 97.6Q100.8 94 99.8 91.4Q98.8 88.8 96.8 86.6Q94.8 84.5 90.2 82.8Q85.8 81 79.4 80.5Z","M145.2 80.8Q143.8 80 142.4 80Q141 80 140.1 80.5Q139.2 81 136.1 81Q133 81 132.1 81.5Q131.2 82 130.1 82Q129 82 126.5 83.2Q124 84.5 122 86.8Q120 89 119.5 90.5Q119 92 119 93.6Q119 95.2 117.5 100.1Q116 105 116 110.9Q116 116.8 117 119.9Q118 123 119.2 124.9Q120.5 126.8 123.2 129.5Q126 132.2 131 134Q136 135.8 138.4 135.2Q140.8 134.8 144.6 132.5Q148.5 130.2 152.6 125.1Q156.8 120 157.8 116.2Q158.8 112.5 160.2 109.1Q161.8 105.8 161.5 103.9Q161.2 102 159.5 100.2Q157.8 98.5 154.9 96.6Q152 94.8 150 92.2Q148 89.8 146.9 87.5Q145.8 85.2 146.2 83.4Q146.8 81.5 145.2 80.8Z"],"Tríceps":["M45.5 110.9Q45.2 110 43.1 110.8Q41 111.5 37 115.1Q33 118.8 32 120.9Q31 123 29 129.5Q27 136 27 140.6Q27 145.2 26.5 146.1Q26 147 26.1 150.8Q26.2 154.5 27.2 154.1Q28.2 153.8 30.5 149.8Q32.8 145.8 32.8 144.1Q32.8 142.5 35.2 134.5Q37.8 126.5 41.8 119.1Q45.8 111.8 45.5 110.9Z","M55.8 104.9Q54.8 104 53 104.8Q51.2 105.5 51 106.6Q50.8 107.8 49.1 109.4Q47.5 111 46.1 113.9Q44.8 116.8 43.9 117.8Q43 118.8 40.5 124.4Q38 130 36.5 134.5Q35 139 34.5 142.6Q34 146.2 33.5 147.1Q33 148 33 151.6Q33 155.2 32.5 157Q32 158.8 32.8 160.8Q33.5 162.8 34.5 163.6Q35.5 164.5 36 164.5Q36.5 164.5 36.8 163.8Q37 163 39.1 161.4Q41.2 159.8 45 153.9Q48.8 148 51.2 142.4Q53.8 136.8 55.2 131.1Q56.8 125.5 57.8 124.1Q58.8 122.8 58.8 116.4Q58.8 110 57.8 107.9Q56.8 105.8 55.8 104.9Z","M166.5 105.9Q163.5 104.2 162.8 105Q162 105.8 161 108.4Q160 111 160 114.9Q160 118.8 160.5 119.6Q161 120.5 161 122.1Q161 123.8 161.5 124.6Q162 125.5 162.5 129.1Q163 132.8 167 141.9Q171 151 173.4 154Q175.8 157 176.6 158.9Q177.5 160.8 179.5 162.1Q181.5 163.5 183 162.9Q184.5 162.2 184.9 162.9Q185.2 163.5 186 163.6Q186.8 163.8 187.8 162.8Q188.8 161.8 188.8 160.4Q188.8 159 187.8 158Q186.8 157 187.1 155.2Q187.5 153.5 186.1 151.9Q184.8 150.2 184.2 146.6Q183.8 143 181.8 137Q179.8 131 176.8 123.9Q173.8 116.8 171.4 113.1Q169 109.5 169.2 108.5Q169.5 107.5 166.5 105.9Z","M176.6 112.2Q172.5 110 172.2 110.9Q172 111.8 175.5 118.1Q179 124.5 182 133.5Q185 142.5 185 144.1Q185 145.8 185.5 147.2Q186 148.8 188 152.5Q190 156.2 190.5 156.5Q191 156.8 191.5 155.5Q192 154.2 191.9 150.6Q191.8 147 191.2 146.1Q190.8 145.2 190.8 142.1Q190.8 139 190.2 138.1Q189.8 137.2 189.8 135.6Q189.8 134 188.2 129Q186.8 124 185.2 120.9Q183.8 117.8 182.2 116.1Q180.8 114.5 176.6 112.2Z","M40.5 163Q39.8 162.5 38.2 163.8Q36.8 165 36.6 165.5Q36.5 166 38.5 167Q40.5 168 40.9 167.6Q41.2 167.2 41.2 165.4Q41.2 163.5 40.5 163Z"],"Dorsales":["M61.8 121.8Q61 122 60.5 125.5Q60 129 61 129.9Q62 130.8 64.5 137.4Q67 144 69 146.6Q71 149.2 73.5 150.5Q76 151.8 77.4 151.5Q78.8 151.2 80.5 149.1Q82.2 147 84.5 146.1Q86.8 145.2 91.1 139.2Q95.5 133.2 95.4 132.8Q95.2 132.2 94.6 132.1Q94 132 90.6 133.5Q87.2 135 83.6 135Q80 135 78.9 135.5Q77.8 136 77 135.1Q76.2 134.2 72.1 132Q68 129.8 65.2 125.6Q62.5 121.5 61.8 121.8Z","M156.8 126.8Q156.8 124.8 155.9 124.6Q155 124.5 154.4 125.6Q153.8 126.8 151.2 129.2Q148.8 131.8 146.5 132.9Q144.2 134 141.2 135Q138.2 136 136.9 136Q135.5 136 131 134.6Q126.5 133.2 125.8 134.5Q125 135.8 128.6 140.5Q132.2 145.2 134.1 146.8Q136 148.2 138.5 149.5Q141 150.8 142.9 150.8Q144.8 150.8 145.9 149.4Q147 148 148.2 147.8Q149.5 147.5 151.1 145.1Q152.8 142.8 153.6 140.5Q154.5 138.2 154.2 137.1Q154 136 155.4 132.4Q156.8 128.8 156.8 126.8Z","M75.5 152.5Q72.8 152 72.4 152.9Q72 153.8 74 160.1Q76 166.5 76 172.4Q76 178.2 75.5 179.1Q75 180 75 182.1Q75 184.2 74.5 185.1Q74 186 74 189.9Q74 193.8 74.5 194.2Q75 194.8 76.8 194.2Q78.5 193.8 84.1 194.2Q89.8 194.8 94.2 190.2Q98.8 185.8 98.8 181.9Q98.8 178 98.2 175.5Q97.8 173 94.8 167.4Q91.8 161.8 89.4 158.8Q87 155.8 86.8 154.6Q86.5 153.5 85.8 153.1Q85 152.8 84.1 151.5Q83.2 150.2 82.1 150.4Q81 150.5 79.6 151.8Q78.2 153 75.5 152.5Z","M148.4 150.9Q148 150 147.1 150.1Q146.2 150.2 145.2 151.1Q144.2 152 142.4 152Q140.5 152 139.6 151.5Q138.8 151 137.4 151.2Q136 151.5 133.2 154.8Q130.5 158 128.6 161.4Q126.8 164.8 125 167Q123.2 169.2 123 171Q122.8 172.8 121.5 175.6Q120.2 178.5 120.6 179.5Q121 180.5 121 182.6Q121 184.8 122.2 186.8Q123.5 188.8 125.8 191Q128 193.2 129.5 194Q131 194.8 132.4 194.8Q133.8 194.8 134.6 194.2Q135.5 193.8 138.9 193.8Q142.2 193.8 144 194.2Q145.8 194.8 146.2 194.2Q146.8 193.8 146.8 190.9Q146.8 188 146.2 187.1Q145.8 186.2 145.8 184.6Q145.8 183 144.8 179.6Q143.8 176.2 143.8 171.9Q143.8 167.5 144.8 164.6Q145.8 161.8 145.8 160.1Q145.8 158.5 147.2 155.1Q148.8 151.8 148.4 150.9Z"],"Core":["M103.8 123.4Q102.8 123 101.9 123.9Q101 124.8 98.4 130.2Q95.8 135.8 92.2 140.2Q88.8 144.8 86.5 146.5Q84.2 148.2 84.1 149.1Q84 150 88.4 155.5Q92.8 161 94.9 165.2Q97 169.5 98.5 174.5Q100 179.5 100 181.9Q100 184.2 99.4 185.5Q98.8 186.8 96.2 189.2Q93.8 191.8 92.6 192.4Q91.5 193 91.2 194.5Q91 196 93.4 197Q95.8 198 98.8 200Q101.8 202 103.8 204Q105.8 206 106.1 206.9Q106.5 207.8 107.2 208.1Q108 208.5 108.4 208.1Q108.8 207.8 108.8 169.8Q108.8 131.8 107.4 130.2Q106 128.8 105.4 126.2Q104.8 123.8 103.8 123.4Z","M117 124Q116.2 123.2 115.4 123.6Q114.5 124 113.8 127.1Q113 130.2 112.4 131.4Q111.8 132.5 110.9 133.1Q110 133.8 110 170.2Q110 206.8 110.4 207.2Q110.8 207.8 111.6 207.6Q112.5 207.5 115.8 204.2Q119 201 122.8 198.9Q126.5 196.8 127.6 196.5Q128.8 196.2 129.1 195.4Q129.5 194.5 126.2 191.6Q123 188.8 121.4 186Q119.8 183.2 119.8 180.9Q119.8 178.5 120.8 175Q121.8 171.5 124.4 166.2Q127 161 131.2 155.6Q135.5 150.2 135.4 149.6Q135.2 149 130.6 144.4Q126 139.8 124 136.8Q122 133.8 119.9 129.2Q117.8 124.8 117 124Z"],"Antebrazo y agarre":["M39 168.1Q38.2 167.2 37.5 167.5Q36.8 167.8 34.2 170.2Q31.8 172.8 30.8 173.2Q29.8 173.8 28 173Q26.2 172.2 26.1 175.2Q26 178.2 24 185.1Q22 192 22.2 193.9Q22.5 195.8 26.4 190.8Q30.2 185.8 32.1 182.4Q34 179 36.6 175.9Q39.2 172.8 39.5 170.9Q39.8 169 39 168.1Z","M180.4 167Q179.8 167 179.4 167.5Q179 168 179 169.4Q179 170.8 179.5 171.9Q180 173 182.4 176Q184.8 179 186.1 181.9Q187.5 184.8 189.1 186.4Q190.8 188 194 193.1Q197.2 198.2 197.8 198.4Q198.2 198.5 198.5 197.2Q198.8 196 196.2 188.1Q193.8 180.2 193.2 176Q192.8 171.8 192.1 171.5Q191.5 171.2 190.5 172.5Q189.5 173.8 187.6 172.9Q185.8 172 184.8 172Q183.8 172 183.2 171.5Q182.8 171 182.6 169.6Q182.5 168.2 181.8 167.6Q181 167 180.4 167Z","M31.9 159.1Q31 156 28 156.5Q25 157 23.8 158Q22.5 159 20.2 162.4Q18 165.8 15.5 171.4Q13 177 13 178.1Q13 179.2 12.5 180.1Q12 181 12 184.6Q12 188.2 11.5 189.1Q11 190 11 200.1Q11 210.2 10.5 211.1Q10 212 10 214.6Q10 217.2 9.5 218.1Q9 219 9 220.4Q9 221.8 9.5 222.2Q10 222.8 11.8 222.6Q13.5 222.5 14.1 221.1Q14.8 219.8 14.8 218.6Q14.8 217.5 16.8 211.6Q18.8 205.8 18.8 204.1Q18.8 202.5 19.8 200.1Q20.8 197.8 20.8 196.6Q20.8 195.5 23.2 186.6Q25.8 177.8 25.8 174.5Q25.8 171.2 26 170.9Q26.2 170.5 26.9 171Q27.5 171.5 29.1 170.9Q30.8 170.2 32 170.4Q33.2 170.5 34.5 169.2Q35.8 168 35.8 167Q35.8 166 34.2 164.1Q32.8 162.2 31.9 159.1Z","M193 158.4Q192.2 158.2 192 161.1Q191.8 164 191.4 164Q191 164 190.9 161.9Q190.8 159.8 190.1 159.5Q189.5 159.2 189.1 161Q188.8 162.8 187.1 163.9Q185.5 165 184.4 168.1Q183.2 171.2 185.6 171.9Q188 172.5 188.6 171.8Q189.2 171 190.1 170.9Q191 170.8 191.6 170.1Q192.2 169.5 192.6 169.9Q193 170.2 193.5 175Q194 179.8 196.5 187.6Q199 195.5 199 197.1Q199 198.8 199.9 201.4Q200.8 204 200.5 205.1Q200.2 206.2 201.6 209.4Q203 212.5 203 213.6Q203 214.8 204 217.1Q205 219.5 205 221.1Q205 222.8 205.6 223.1Q206.2 223.5 207.5 221.6Q208.8 219.8 208.8 216.4Q208.8 213 208.2 212.1Q207.8 211.2 207.8 207.6Q207.8 204 207.2 203.1Q206.8 202.2 206.8 194.6Q206.8 187 206.2 186.1Q205.8 185.2 205.8 182.6Q205.8 180 203.8 174.4Q201.8 168.8 199.5 165.4Q197.2 162 195.5 160.2Q193.8 158.5 193 158.4Z","M39.5 177Q39.2 176.2 38.6 176.4Q38 176.5 35.8 179.2Q33.5 182 27.8 190.4Q22 198.8 19.5 204.9Q17 211 17 212.1Q17 213.2 15.6 217.4Q14.2 221.5 14.6 222.4Q15 223.2 16.2 223.2Q17.5 223.2 20.2 216.6Q23 210 27.9 202.5Q32.8 195 35.2 189.9Q37.8 184.8 38.8 181.2Q39.8 177.8 39.5 177Z","M179.8 176.4Q179.2 176.5 179.1 177.6Q179 178.8 180 181.8Q181 184.8 183 188.9Q185 193 189.4 199.5Q193.8 206 196.9 212.2Q200 218.5 200.6 220.9Q201.2 223.2 202.8 223.4Q204.2 223.5 204.5 221.8Q204.8 220 203.8 217.6Q202.8 215.2 202.8 214.1Q202.8 213 199.8 205.9Q196.8 198.8 194 194.4Q191.2 190 186.8 184Q182.2 178 181.2 177.1Q180.2 176.2 179.8 176.4Z"],"Glúteos":["M68.5 211Q65 222 65 224.5Q65 227 66 227.9Q67 228.8 67.5 232.8Q68 236.8 69.2 238.8Q70.5 240.8 72.2 242.5Q74 244.2 77.5 246Q81 247.8 82.6 247.8Q84.2 247.8 85.1 248.2Q86 248.8 87.9 248.8Q89.8 248.8 93.2 247.8Q96.8 246.8 98.8 245.5Q100.8 244.2 103.5 241.5Q106.2 238.8 106.9 237.5Q107.5 236.2 107.1 234Q106.8 231.8 107.8 230.9Q108.8 230 109 225.1Q109.2 220.2 110.1 220.9Q111 221.5 111 226.1Q111 230.8 113 235.4Q115 240 116.1 240.5Q117.2 241 117.6 242Q118 243 119.5 244.1Q121 245.2 124 246.5Q127 247.8 128.1 247.8Q129.2 247.8 130.1 248.2Q131 248.8 134.4 248.8Q137.8 248.8 141.8 247Q145.8 245.2 147.6 243.4Q149.5 241.5 150.8 238.4Q152 235.2 152.8 234.9Q153.5 234.5 153.4 233.8Q153.2 233 152.2 232.4Q151.2 231.8 151 231.1Q150.8 230.5 152.2 226.6Q153.8 222.8 153.2 221.5Q152.8 220.2 153.2 218.1Q153.8 216 153 215.2Q152.2 214.5 152.4 213.5Q152.5 212.5 151.9 212Q151.2 211.5 151.4 210.5Q151.5 209.5 150 205.4Q148.5 201.2 147.9 200.9Q147.2 200.5 147.4 199.5Q147.5 198.5 145.6 197.2Q143.8 196 138.4 196Q133 196 129.5 197.2Q126 198.5 121.1 202.4Q116.2 206.2 116 208.1Q115.8 210 114.5 210.2Q113.2 210.5 112.1 212.8Q111 215 111 216Q111 217 110.5 217.5Q110 218 109.4 217.5Q108.8 217 108.8 216Q108.8 215 108 213.6Q107.2 212.2 104.8 211.8Q102.2 211.2 102.2 209.8Q102.2 208.2 103 207.5Q103.8 206.8 102.4 206.2Q101 205.8 100.1 204.4Q99.2 203 96 200.6Q92.8 198.2 92.1 199Q91.5 199.8 91 199.8Q90.5 199.8 88.6 197.9Q86.8 196 81.9 196Q77 196 75.5 196.8Q74 197.5 73 198.8Q72 200 68.5 211Z"],"Isquiosurales":["M68.5 242.6Q66.8 242 66 245.1Q65.2 248.2 65.6 248.9Q66 249.5 66 251.6Q66 253.8 66.5 254.6Q67 255.5 67.5 260.9Q68 266.2 68.5 266.5Q69 266.8 69.9 265.2Q70.8 263.8 71.8 259.1Q72.8 254.5 73.2 253.6Q73.8 252.8 73.8 249.8Q73.8 246.8 72 245Q70.2 243.2 68.5 242.6Z","M155.5 244.5Q155.2 238.2 154.8 238.4Q154.2 238.5 151.6 242.1Q149 245.8 149 249.2Q149 252.8 150 255.6Q151 258.5 151 262.6Q151 266.8 151.8 268.6Q152.5 270.5 153.1 270.1Q153.8 269.8 153.8 264.6Q153.8 259.5 154.2 258.6Q154.8 257.8 154.8 255.1Q154.8 252.5 155.2 251.6Q155.8 250.8 155.5 244.5Z","M64 234Q63.2 232 62.8 232.2Q62.2 232.5 61.6 234.2Q61 236 61 237.6Q61 239.2 60 242.1Q59 245 59 247.1Q59 249.2 58 252.1Q57 255 57 257.1Q57 259.2 56 262.6Q55 266 55 278.4Q55 290.8 55.5 291.6Q56 292.5 56 294.1Q56 295.8 57.5 300.6Q59 305.5 59.8 311.5Q60.5 317.5 61.1 317.1Q61.8 316.8 61.8 314.6Q61.8 312.5 62.8 309.1Q63.8 305.8 63.8 302.6Q63.8 299.5 64.2 298.6Q64.8 297.8 64.8 294.6Q64.8 291.5 65.2 290.6Q65.8 289.8 65.8 284.6Q65.8 279.5 66.2 278.6Q66.8 277.8 66.2 268.4Q65.8 259 65.2 258.1Q64.8 257.2 64.8 253.6Q64.8 250 64.2 249.1Q63.8 248.2 63.8 244.9Q63.8 241.5 64.2 240.6Q64.8 239.8 64.8 237.9Q64.8 236 64 234Z","M89.2 251.5Q88.8 251 85.1 251Q81.5 251 79.8 250.4Q78 249.8 76.9 248.9Q75.8 248 74.9 248.5Q74 249 74 251.1Q74 253.2 73.5 254.1Q73 255 72 259.6Q71 264.2 70.4 265.5Q69.8 266.8 68.4 267.6Q67 268.5 66.5 279.4Q66 290.2 65.5 291.1Q65 292 65 295.1Q65 298.2 64.5 299.1Q64 300 64 303.1Q64 306.2 63.5 307.1Q63 308 62.5 312.6Q62 317.2 61.5 318.1Q61 319 61.2 319.8Q61.5 320.5 62.1 320.4Q62.8 320.2 64.5 318.5Q66.2 316.8 68 314.4Q69.8 312 70.8 309.2Q71.8 306.5 73.8 303.2Q75.8 300 76 298.8Q76.2 297.5 77.1 300Q78 302.5 78 304.2Q78 306 78.6 306.2Q79.2 306.5 79.5 306.1Q79.8 305.8 79.8 303.6Q79.8 301.5 84.2 291.6Q88.8 281.8 88.5 280.5Q88.2 279.2 89 278.5Q89.8 277.8 89.8 275.6Q89.8 273.5 90.8 271.1Q91.8 268.8 91.8 263.9Q91.8 259 90.8 256.6Q89.8 254.2 89.8 253.1Q89.8 252 89.2 251.5Z","M136.1 251Q132 251 131.2 251.5Q130.5 252 129.8 253.5Q129 255 129 262.4Q129 269.8 130 271.1Q131 272.5 131 273.6Q131 274.8 132 276.6Q133 278.5 133 279.6Q133 280.8 136 287.1Q139 293.5 139.5 295.2Q140 297 141.4 298.5Q142.8 300 142.9 300.6Q143 301.2 143.5 301.5Q144 301.8 144.6 300.9Q145.2 300 146 300.1Q146.8 300.2 148.4 303.6Q150 307 153.2 311.9Q156.5 316.8 158.8 319.5Q161 322.2 161.8 322.4Q162.5 322.5 162.6 320.8Q162.8 319 161.2 315.6Q159.8 312.2 159.8 311.1Q159.8 310 158.8 307.1Q157.8 304.2 157.8 302.6Q157.8 301 156.8 298.1Q155.8 295.2 155.8 293.1Q155.8 291 155.2 290.1Q154.8 289.2 154.8 286.1Q154.8 283 154.2 282.1Q153.8 281.2 153.8 278.5Q153.8 275.8 152.8 274.9Q151.8 274 151.8 271.5Q151.8 269 151.2 268.1Q150.8 267.2 150.8 263.1Q150.8 259 149.8 256.1Q148.8 253.2 148.8 250.6Q148.8 248 147.9 247.5Q147 247 145.8 248.4Q144.5 249.8 142.4 250.4Q140.2 251 136.1 251Z","M158.6 238.1Q157.8 238 157.4 238.4Q157 238.8 157 245.5Q157 252.2 156.5 253.1Q156 254 156 256.6Q156 259.2 155.5 260.1Q155 261 155 265.6Q155 270.2 154.5 271.1Q154 272 154 276.4Q154 280.8 154.5 281.6Q155 282.5 155 285.6Q155 288.8 155.5 289.6Q156 290.5 156 292.6Q156 294.8 157 297.6Q158 300.5 158 302.1Q158 303.8 158.5 304.6Q159 305.5 159.5 308.6Q160 311.8 160.6 312.6Q161.2 313.5 161.8 313.5Q162.2 313.5 162.5 311.5Q162.8 309.5 163.2 308.6Q163.8 307.8 163.8 306.1Q163.8 304.5 164.2 303.6Q164.8 302.8 165.2 296.6Q165.8 290.5 166.2 289.6Q166.8 288.8 166.8 280.4Q166.8 272 166.2 271.1Q165.8 270.2 165.8 267.6Q165.8 265 165.2 264.1Q164.8 263.2 164.2 258.1Q163.8 253 163.2 252.1Q162.8 251.2 161.8 246.1Q160.8 241 160.1 239.6Q159.5 238.2 158.6 238.1Z","M100.4 265.5Q100 265 99.1 265.1Q98.2 265.2 95.6 268.5Q93 271.8 91.5 275.8Q90 279.8 90 281.5Q90 283.2 89 284.6Q88 286 87.9 287.9Q87.8 289.8 85.2 294.1Q82.8 298.5 81.9 301.1Q81 303.8 81 305.6Q81 307.5 79.9 309.9Q78.8 312.2 79.2 314.1Q79.8 316 79.8 318.4Q79.8 320.8 79.5 320.9Q79.2 321 79 320.4Q78.8 319.8 78.4 315.9Q78 312 77.4 310.6Q76.8 309.2 76.8 307.1Q76.8 305 76.4 304.5Q76 304 75.4 304Q74.8 304 72.6 308.6Q70.5 313.2 68.8 315.9Q67 318.5 63.1 323.1Q59.2 327.8 71 327.8Q82.8 327.8 84.8 321.9Q86.8 316 86.8 313.8Q86.8 311.5 87.2 310.6Q87.8 309.8 87.8 308.5Q87.8 307.2 91.1 297.1Q94.5 287 95.6 284.9Q96.8 282.8 96.8 281.1Q96.8 279.5 97.8 277.6Q98.8 275.8 98.8 274.1Q98.8 272.5 99.8 270.6Q100.8 268.8 100.8 267.4Q100.8 266 100.4 265.5Z","M121 263.4Q120.2 263.2 120.1 265.1Q120 267 127.5 288.6Q135 310.2 135.1 312.6Q135.2 315 136.5 319.2Q137.8 323.5 138.8 325.5Q139.8 327.5 151.2 327.6Q162.8 327.8 162.8 326.9Q162.8 326 158.9 321.4Q155 316.8 154.4 315.2Q153.8 313.8 152.2 312.1Q150.8 310.5 149 307.4Q147.2 304.2 146.4 304.6Q145.5 305 144.8 306.9Q144 308.8 143.9 314.2Q143.8 319.8 143.4 319.8Q143 319.8 143 317.1Q143 314.5 142.4 313.4Q141.8 312.2 141.2 308Q140.8 303.8 139.2 300.6Q137.8 297.5 136.9 294Q136 290.5 134.4 287.9Q132.8 285.2 131.4 279.9Q130 274.5 127.2 270.4Q124.5 266.2 123.1 264.9Q121.8 263.5 121 263.4Z"],"Aductores":["M102.4 248.5Q102 248 98.1 249.5Q94.2 251 92.6 251Q91 251 90.5 251.5Q90 252 90.1 252.8Q90.2 253.5 91.6 254.5Q93 255.5 93 256.9Q93 258.2 92.5 259.1Q92 260 92.1 265.2Q92.2 270.5 93.2 270.1Q94.2 269.8 98 264.8Q101.8 259.8 101.8 258.6Q101.8 257.5 102.2 256.6Q102.8 255.8 102.8 252.4Q102.8 249 102.4 248.5Z","M123.6 249.6Q119.5 248.2 118.8 249.1Q118 250 118.5 254.9Q119 259.8 121.9 262.9Q124.8 266 126 268.1Q127.2 270.2 127.8 270.4Q128.2 270.5 128.5 265.2Q128.8 260 128.2 259.1Q127.8 258.2 127.8 256.9Q127.8 255.5 128.6 254Q129.5 252.5 128.6 251.8Q127.8 251 123.6 249.6Z"],"Gemelos y tobillo":["M80.2 331.8Q82.5 328 70.9 328Q59.2 328 59.2 328.2Q59.2 328.5 60.6 329.1Q62 329.8 62.5 331.5Q63 333.2 63 344.9Q63 356.5 60.5 363.1Q58 369.8 58 371Q58 372.2 56.4 375.5Q54.8 378.8 52.2 381.8Q49.8 384.8 48.4 384.9Q47 385 46.5 385.5Q46 386 46 388.9Q46 391.8 46.5 392.6Q47 393.5 47 396.1Q47 398.8 47.5 399.6Q48 400.5 48 404.1Q48 407.8 48.5 408.6Q49 409.5 49 416.6Q49 423.8 49.5 424.2Q50 424.8 50.9 424.5Q51.8 424.2 52.5 423.1Q53.2 422 54.6 417.4Q56 412.8 56.2 412.9Q56.5 413 56.9 416.6Q57.2 420.2 58.8 422.2Q60.2 424.2 61 424Q61.8 423.8 62.2 418.5Q62.8 413.2 66.8 401.1Q70.8 389 70.8 388Q70.8 387 69.9 385.9Q69 384.8 68 382.4Q67 380 67.2 378.6Q67.5 377.2 66.6 374.9Q65.8 372.5 65.8 361.5Q65.8 350.5 66.2 349.6Q66.8 348.8 66.8 346Q66.8 343.2 68.1 339.1Q69.5 335 70.9 332.5Q72.2 330 73.5 330Q74.8 330 75.8 331Q76.8 332 76.9 333.4Q77 334.8 77.5 335.1Q78 335.5 80.2 331.8Z","M156.2 328Q149.8 328 152.8 334.9Q155.8 341.8 155.9 344.4Q156 347 157 349.1Q158 351.2 158 360.4Q158 369.5 157.1 372.4Q156.2 375.2 156.5 376.5Q156.8 377.8 156.4 378.4Q156 379 156 380.6Q156 382.2 154 385.6Q152 389 154 394.1Q156 399.2 156.5 402.6Q157 406 158 408.1Q159 410.2 159 412Q159 413.8 159.6 415.1Q160.2 416.5 160.6 419.6Q161 422.8 161.4 423.1Q161.8 423.5 162.4 423.2Q163 423 164.4 420.5Q165.8 418 165.2 416.8Q164.8 415.5 165.1 412.1Q165.5 408.8 166.2 413.4Q167 418 167.6 419.2Q168.2 420.5 170.1 422Q172 423.5 172.4 423.1Q172.8 422.8 172.8 415.6Q172.8 408.5 173.2 407.6Q173.8 406.8 173.8 404.1Q173.8 401.5 174.2 400.6Q174.8 399.8 174.8 396.1Q174.8 392.5 175.2 391.6Q175.8 390.8 175.8 388.9Q175.8 387 173.1 384.6Q170.5 382.2 169.4 380.8Q168.2 379.2 166 374.4Q163.8 369.5 163.8 367.6Q163.8 365.8 162.8 362.6Q161.8 359.5 161.8 356.2Q161.8 353 161.2 352.1Q160.8 351.2 160.8 346.1Q160.8 341 160.2 340.1Q159.8 339.2 159.8 338Q159.8 336.8 160.8 335.9Q161.8 335 161.2 332.4Q160.8 329.8 161.8 328.9Q162.8 328 156.2 328Z","M144.5 328.1Q140.2 328.2 142.1 331.5Q144 334.8 144.8 334.5Q145.5 334.2 146.2 332.1Q147 330 147.9 329Q148.8 328 144.5 328.1Z","M61.4 331.6Q61 331.2 59.6 331.9Q58.2 332.5 54.6 338.1Q51 343.8 48 350.9Q45 358 45 359.6Q45 361.2 44.5 362.1Q44 363 44 370.9Q44 378.8 44.5 379.6Q45 380.5 45 382.1Q45 383.8 45.5 384.2Q46 384.8 47.9 384.5Q49.8 384.2 51.8 381.6Q53.8 379 55.8 374.9Q57.8 370.8 58.8 367.1Q59.8 363.5 60.8 361.6Q61.8 359.8 61.8 358.6Q61.8 357.5 62.2 356.6Q62.8 355.8 62.8 348.9Q62.8 342 62.2 341.1Q61.8 340.2 61.8 336.1Q61.8 332 61.4 331.6Z","M74.8 332Q73.8 331 73 331.2Q72.2 331.5 71.1 334.2Q70 337 68 344Q66 351 66 361.4Q66 371.8 66.5 372.6Q67 373.5 68 378.6Q69 383.8 70 384.8Q71 385.8 71.8 385.5Q72.5 385.2 74.6 381.1Q76.8 377 78.8 370.9Q80.8 364.8 80.8 359.4Q80.8 354 79.8 350.6Q78.8 347.2 78.8 344.6Q78.8 342 77.2 337.5Q75.8 333 74.8 332Z","M150.2 333.1Q148.8 331.2 147.4 333.1Q146 335 145 338.5Q144 342 144 343.6Q144 345.2 143 348.6Q142 352 142 357.9Q142 363.8 142.5 364.6Q143 365.5 143 367.1Q143 368.8 145 374.2Q147 379.8 148.8 382.8Q150.5 385.8 151.4 386.1Q152.2 386.5 153.5 384.6Q154.8 382.8 155.2 379.1Q155.8 375.5 156.2 374.6Q156.8 373.8 156.8 372.1Q156.8 370.5 157.2 369.6Q157.8 368.8 157.8 360.4Q157.8 352 154.8 343.5Q151.8 335 150.2 333.1Z","M163 331.2Q162.5 331.2 162.2 334.2Q162 337.2 161.5 338.1Q161 339 161 344.9Q161 350.8 161.5 351.6Q162 352.5 162 355.6Q162 358.8 162.5 359.6Q163 360.5 163 362.1Q163 363.8 166.2 371.8Q169.5 379.8 171.8 382.5Q174 385.2 174.9 385.5Q175.8 385.8 176.2 385.2Q176.8 384.8 176.8 382.6Q176.8 380.5 177.2 379.6Q177.8 378.8 177.8 370.9Q177.8 363 175.2 355.4Q172.8 347.8 168.8 340.2Q164.8 332.8 164.1 332Q163.5 331.2 163 331.2Z"]},"knees":[]},"side":{"w":107,"h":466,"groups":{"Pecho":["M53.5 82.1Q51.2 82.2 51.6 83.4Q52 84.5 52 89.9Q52 95.2 51 96.5Q50 97.8 49.5 99.8Q49 101.8 49.9 102.9Q50.8 104 51.6 106.4Q52.5 108.8 55 112.2Q57.5 115.8 60.8 118.5Q64 121.2 67.5 123Q71 124.8 74.9 124.5Q78.8 124.2 79.8 123.1Q80.8 122 81.8 119.4Q82.8 116.8 82.8 114.4Q82.8 112 82.2 111.1Q81.8 110.2 81.8 109.1Q81.8 108 79.8 104.4Q77.8 100.8 75.5 97.9Q73.2 95 68.5 90.8Q63.8 86.5 59.8 84.2Q55.8 82 53.5 82.1Z"],"Cuádriceps":["M58.1 216.8Q56.8 216 55.9 216.5Q55 217 55 218.9Q55 220.8 56 223.6Q57 226.5 57 240.9Q57 255.2 56.5 256.1Q56 257 56 261.1Q56 265.2 55.5 266.1Q55 267 55 272.6Q55 278.2 54.5 279.1Q54 280 54 284.1Q54 288.2 53.5 289.1Q53 290 53 293.6Q53 297.2 52.5 298.1Q52 299 52.2 300.9Q52.5 302.8 53.4 302.2Q54.2 301.8 55.6 299.4Q57 297 59.6 293.9Q62.2 290.8 64 287.2Q65.8 283.8 65.8 282.6Q65.8 281.5 66.8 279.6Q67.8 277.8 67.8 275.6Q67.8 273.5 68.8 270.6Q69.8 267.8 69.8 265.1Q69.8 262.5 70.2 261.6Q70.8 260.8 70.8 258.6Q70.8 256.5 71.2 255.6Q71.8 254.8 69.8 250.5Q67.8 246.2 67.8 245.1Q67.8 244 66.2 241.6Q64.8 239.2 64.8 237.6Q64.8 236 63.9 235.2Q63 234.5 62.9 231.8Q62.8 229 62.2 228.1Q61.8 227.2 61.8 224.6Q61.8 222 60.6 219.8Q59.5 217.5 58.1 216.8Z","M55.6 223.6Q54.5 220.2 53.8 220.4Q53 220.5 52.2 221.2Q51.5 222 49.2 226.5Q47 231 45.5 236Q44 241 44 243.1Q44 245.2 43.5 246.1Q43 247 43 249.1Q43 251.2 42.5 252.1Q42 253 42 256.6Q42 260.2 41.5 261.1Q41 262 41 266.6Q41 271.2 40.5 272.1Q40 273 40 288.4Q40 303.8 40.5 304.6Q41 305.5 41 307.1Q41 308.8 42.1 310.1Q43.2 311.5 44 311.4Q44.8 311.2 47.5 308.5Q50.2 305.8 51.5 301.2Q52.8 296.8 53.2 288.1Q53.8 279.5 54.2 278.6Q54.8 277.8 54.8 272.1Q54.8 266.5 55.2 265.6Q55.8 264.8 55.8 260.6Q55.8 256.5 56.2 255.6Q56.8 254.8 56.8 240.9Q56.8 227 55.6 223.6Z","M52.2 215.5Q51.8 215 49.9 215.8Q48 216.5 44.8 219.8Q41.5 223 40.2 224.9Q39 226.8 35.5 233.9Q32 241 31.5 243.1Q31 245.2 30.1 246.4Q29.2 247.5 29.9 248.4Q30.5 249.2 30.2 250.5Q30 251.8 31 252.8Q32 253.8 31.6 254.6Q31.2 255.5 31.6 256.4Q32 257.2 31.6 257.8Q31.2 258.2 31.6 260.6Q32 263 33 263.9Q34 264.8 34 266.2Q34 267.8 34.5 268.6Q35 269.5 35 272.6Q35 275.8 35.5 276.6Q36 277.5 36 283.1Q36 288.8 37 291.6Q38 294.5 38.2 298Q38.5 301.5 39.1 301.2Q39.8 301 39.8 286.8Q39.8 272.5 40.2 271.6Q40.8 270.8 40.8 266.1Q40.8 261.5 41.2 260.6Q41.8 259.8 42.2 251.6Q42.8 243.5 43.8 241.1Q44.8 238.8 44.8 237.6Q44.8 236.5 45.8 233.5Q46.8 230.5 48.9 226.2Q51 222 51.9 221Q52.8 220 52.8 218Q52.8 216 52.2 215.5Z","M33.1 281.6Q32.5 281.2 32.1 283Q31.8 284.8 29.9 286.9Q28 289 28 291.4Q28 293.8 29 296.1Q30 298.5 30 301.6Q30 304.8 30.9 306.8Q31.8 308.8 31.4 309.4Q31 310 31 313.1Q31 316.2 30.5 317.1Q30 318 30 320.1Q30 322.2 29 325.8Q28 329.2 26.5 332.1Q25 335 25 336.1Q25 337.2 25.9 337.5Q26.8 337.8 28.5 337.2Q30.2 336.8 31.6 337.6Q33 338.5 35 342.5Q37 346.5 37 347.6Q37 348.8 37.5 349.6Q38 350.5 37.6 352.9Q37.2 355.2 37.9 356.4Q38.5 357.5 39.2 357.6Q40 357.8 40.1 356.5Q40.2 355.2 40.9 354.8Q41.5 354.2 41.2 353.1Q41 352 41.4 350.2Q41.8 348.5 42.8 346.1Q43.8 343.8 44.4 343.2Q45 342.8 45.6 343.5Q46.2 344.2 46.9 344.2Q47.5 344.2 48.6 341.5Q49.8 338.8 49.8 337.6Q49.8 336.5 52.8 330.6Q55.8 324.8 55.8 323.6Q55.8 322.5 56.2 321.6Q56.8 320.8 56.8 317.6Q56.8 314.5 58.8 310.1Q60.8 305.8 61.8 300.8Q62.8 295.8 61.9 295.6Q61 295.5 59.4 298.1Q57.8 300.8 50.6 307.9Q43.5 315 42.2 316.8Q41 318.5 40.4 321Q39.8 323.5 38.8 325.5Q37.8 327.5 36 329Q34.2 330.5 34.1 329.9Q34 329.2 35.2 328.5Q36.5 327.8 36.8 326.4Q37 325 37.9 324.1Q38.8 323.2 39.8 320.1Q40.8 317 40.9 314.6Q41 312.2 39.5 308.5Q38 304.8 38.2 303.6Q38.5 302.5 37.8 301.6Q37 300.8 35.9 298Q34.8 295.2 34.8 293.1Q34.8 291 34.2 290.1Q33.8 289.2 33.8 285.6Q33.8 282 33.1 281.6Z"],"Trapecios":["M46.5 47Q46.2 46.2 45.6 46.4Q45 46.5 43.5 48.4Q42 50.2 39.1 52.1Q36.2 54 34.2 54.2Q32.2 54.5 32.1 57.4Q32 60.2 31 63.8Q30 67.2 28.9 69Q27.8 70.8 26.5 71.6Q25.2 72.5 24.6 73.6Q24 74.8 24.2 75.2Q24.5 75.8 29.6 74.8Q34.8 73.8 37.5 71.2Q40.2 68.8 41.5 65.8Q42.8 62.8 42.8 60.8Q42.8 58.8 43.6 58.1Q44.5 57.5 45 56.4Q45.5 55.2 45.1 53.4Q44.8 51.5 45.8 49.6Q46.8 47.8 46.5 47Z"],"Hombros":["M33.5 75.8Q31.8 75 27.6 76.5Q23.5 78 21.9 79.1Q20.2 80.2 19.1 83.1Q18 86 18 86.9Q18 87.8 19 90.1Q20 92.5 20 94.1Q20 95.8 20.5 97.2Q21 98.8 23.2 102.1Q25.5 105.5 27.1 106.2Q28.8 107 32.4 110.2Q36 113.5 38 110.8Q40 108 43.2 105.1Q46.5 102.2 49.1 98Q51.8 93.8 51.8 89.9Q51.8 86 48.2 81.8Q44.8 77.5 41.8 76.2Q38.8 75 37 75.8Q35.2 76.5 33.5 75.8Z","M17.5 90.9Q17.2 90 17.1 91.4Q17 92.8 16.5 93Q16 93.2 16 96.5Q16 99.8 15.5 100Q15 100.2 15 100.9Q15 101.5 15.5 101.8Q16 102 16 105.8Q16 109.5 16.5 109.8Q17 110 17.2 110.9Q17.5 111.8 17.6 110.9Q17.8 110 18.2 109.8Q18.8 109.5 18.8 107.8Q18.8 106 19.2 105.8Q19.8 105.5 19.8 103.8Q19.8 102 20.2 101.8Q20.8 101.5 20.8 100.9Q20.8 100.2 20.2 100Q19.8 99.8 19.2 96Q18.8 92.2 18.2 92Q17.8 91.8 17.5 90.9Z"],"Antebrazo y agarre":["M41 147.4Q40.2 147.2 39.6 148.1Q39 149 39.1 156Q39.2 163 37.6 161.9Q36 160.8 34.2 158.6Q32.5 156.5 31.8 156.8Q31 157 31 161.4Q31 165.8 32 168.8Q33 171.8 37.2 178.8Q41.5 185.8 43.8 188Q46 190.2 48 191.5Q50 192.8 50.6 192.8Q51.2 192.8 51.5 191.8Q51.8 190.8 49.9 187.1Q48 183.5 48 182.6Q48 181.8 48.4 181.8Q48.8 181.8 51.4 186.6Q54 191.5 54.4 192.8Q54.8 194 54.6 195.4Q54.5 196.8 58.6 201.9Q62.8 207 64 210.2Q65.2 213.5 66 213.6Q66.8 213.8 67.5 213.2Q68.2 212.8 68.5 211.9Q68.8 211 67.8 207.5Q66.8 204 65.8 202.1Q64.8 200.2 64.8 199.1Q64.8 198 63.2 193.1Q61.8 188.2 61.2 182.6Q60.8 177 60.2 176.1Q59.8 175.2 59.8 173.1Q59.8 171 58 166.5Q56.2 162 54.2 159Q52.2 156 50 153.8Q47.8 151.5 44.8 149.5Q41.8 147.5 41 147.4Z","M35.8 182.4Q34.8 182 33.4 186.5Q32 191 32.1 192.1Q32.2 193.2 37.2 193.4Q42.2 193.5 42.2 192.2Q42.2 191 40.1 188.4Q38 185.8 37.4 184.2Q36.8 182.8 35.8 182.4Z","M49.6 193.2Q48.5 193 48.2 193.9Q48 194.8 49.2 196.8Q50.5 198.8 53.1 201.9Q55.8 205 59 210.1Q62.2 215.2 63.1 215.1Q64 215 64.4 213.5Q64.8 212 62.5 208Q60.2 204 55.5 198.8Q50.8 193.5 49.6 193.2Z"],"Isquiosurales":["M25.6 261.1Q24.8 261 24.4 261.5Q24 262 24 270.4Q24 278.8 24.5 279.6Q25 280.5 25 282.6Q25 284.8 25.2 285.1Q25.5 285.5 27.9 285.2Q30.2 285 31 284.4Q31.8 283.8 31.9 281.5Q32 279.2 32.9 278.8Q33.8 278.2 33.6 277.2Q33.5 276.2 32.6 275.6Q31.8 275 31.8 273.9Q31.8 272.8 32.6 272Q33.5 271.2 33.6 270.1Q33.8 269 33.1 267.6Q32.5 266.2 30.5 265.1Q28.5 264 27.5 262.6Q26.5 261.2 25.6 261.1Z","M28.6 249.2Q27.8 249 26.9 250.5Q26 252 25.5 254.9Q25 257.8 26.6 260.5Q28.2 263.2 29.9 263.9Q31.5 264.5 31.1 262.2Q30.8 260 30.8 257.8Q30.8 255.5 31.1 254.5Q31.5 253.5 30.8 253Q30 252.5 29.8 251Q29.5 249.5 28.6 249.2Z"],"Gemelos y tobillo":["M33.2 340.5Q31.8 338 30.4 338Q29 338 25.2 340.5Q21.5 343 19.2 346.4Q17 349.8 15 355.4Q13 361 13 367.9Q13 374.8 14.8 378.8Q16.5 382.8 19.2 384.2Q22 385.8 23.9 385Q25.8 384.2 28 381.5Q30.2 378.8 33.5 371.2Q36.8 363.8 36.8 362.1Q36.8 360.5 37.2 359.6Q37.8 358.8 37.2 357Q36.8 355.2 36.8 353.1Q36.8 351 36.2 350.1Q35.8 349.2 35.8 347.6Q35.8 346 35.2 344.5Q34.8 343 33.2 340.5Z","M47.4 346.4Q47 346 46 346.2Q45 346.5 43.5 349.2Q42 352 42 353.1Q42 354.2 41 357.1Q40 360 39.5 372Q39 384 40.2 384.1Q41.5 384.2 42.5 385.9Q43.5 387.5 44.1 387.1Q44.8 386.8 45.2 382.1Q45.8 377.5 46.8 374.1Q47.8 370.8 47.8 365.1Q47.8 359.5 48.2 358.6Q48.8 357.8 48.8 355.4Q48.8 353 48.2 352.1Q47.8 351.2 47.8 349Q47.8 346.8 47.4 346.4Z","M38.4 360.6Q38 360.2 37.5 360.6Q37 361 37 362.6Q37 364.2 35 368.6Q33 373 33 374.1Q33 375.2 31.4 378.5Q29.8 381.8 27.8 383.8Q25.8 385.8 24.5 386.4Q23.2 387 21.8 386.4Q20.2 385.8 19.1 386.2Q18 386.8 18.5 388.1Q19 389.5 19.5 394.1Q20 398.8 21 401.6Q22 404.5 22.5 409.6Q23 414.8 23.5 415.6Q24 416.5 24 421.1Q24 425.8 24.6 427Q25.2 428.2 27.1 429.5Q29 430.8 29.9 430.5Q30.8 430.2 31.2 429.6Q31.8 429 33.8 424.4Q35.8 419.8 35.8 413.6Q35.8 407.5 36.2 406.6Q36.8 405.8 36.8 398.6Q36.8 391.5 37.2 390.6Q37.8 389.8 37.8 383.6Q37.8 377.5 38.2 376.6Q38.8 375.8 38.8 373.6Q38.8 371.5 39.2 370.6Q39.8 369.8 39.2 368Q38.8 366.2 38.8 363.6Q38.8 361 38.4 360.6Z","M42.1 386.5Q41.5 385.2 40.9 385.4Q40.2 385.5 39.6 386.8Q39 388 39 389.6Q39 391.2 38.5 392.1Q38 393 38 399.6Q38 406.2 37.5 407.1Q37 408 37 414Q37 420 38.5 420.9Q40 421.8 40.9 421.2Q41.8 420.8 41.8 419.4Q41.8 418 41.2 417.1Q40.8 416.2 41.2 414.1Q41.8 412 40.9 410.5Q40 409 40.9 407.4Q41.8 405.8 41.8 403.6Q41.8 401.5 42.2 400.6Q42.8 399.8 42.8 393.8Q42.8 387.8 42.1 386.5Z"],"_":["M47.1 49.5Q46.5 49.2 45.8 50.6Q45 52 45.5 53.6Q46 55.2 45.4 56.9Q44.8 58.5 43.9 59.1Q43 59.8 43 61.5Q43 63.2 42 65.1Q41 67 40.5 69.4Q40 71.8 40.5 72.5Q41 73.2 46.2 75.6Q51.5 78 52.4 77.8Q53.2 77.5 53.4 77Q53.5 76.5 52.8 75.6Q52 74.8 50.4 71Q48.8 67.2 48.8 65.1Q48.8 63 48.2 62.1Q47.8 61.2 47.8 58.4Q47.8 55.5 48.1 54.5Q48.5 53.5 48.1 51.6Q47.8 49.8 47.1 49.5Z","M36.5 8.8Q33 10.5 30.2 14.2Q27.5 18 26.8 20Q26 22 26 28.4Q26 34.8 28.5 40.1Q31 45.5 31.8 48.6Q32.5 51.8 33.2 52.2Q34 52.8 35.9 52.2Q37.8 51.8 39.2 51Q40.8 50.2 42.2 48.6Q43.8 47 44.2 45Q44.8 43 43.2 40.6Q41.8 38.2 41.8 35.4Q41.8 32.5 42.9 31.2Q44 30 44.6 29.9Q45.2 29.8 45.9 30.5Q46.5 31.2 44.9 32.2Q43.2 33.2 43 34.2Q42.8 35.2 44 37.9Q45.2 40.5 47 41.4Q48.8 42.2 48.9 43.5Q49 44.8 50.2 47.8Q51.5 50.8 52.8 52Q54 53.2 57 55Q60 56.8 61.5 57.2Q63 57.8 65.4 57.5Q67.8 57.2 68.8 54.5Q69.8 51.8 70.2 47.8Q70.8 43.8 72 42.8Q73.2 41.8 73.4 41.1Q73.5 40.5 71.6 36.4Q69.8 32.2 70.2 30.5Q70.8 28.8 70.2 25.4Q69.8 22 68 18.5Q66.2 15 63 12.2Q59.8 9.5 56.8 8.2Q53.8 7 52.1 7Q50.5 7 49.6 6.5Q48.8 6 46.4 6Q44 6 43.1 6.5Q42.2 7 41.1 7Q40 7 36.5 8.8Z","M51.5 55.4Q49.2 54.2 48.6 56.1Q48 58 48 59.4Q48 60.8 48.5 61.6Q49 62.5 49.6 65.9Q50.2 69.2 50.9 69.6Q51.5 70 52.2 69.9Q53 69.8 53.9 68.2Q54.8 66.8 54.8 65.6Q54.8 64.5 55.8 62.2Q56.8 60 55.2 58.2Q53.8 56.5 51.5 55.4Z","M69.2 215.2Q68 215 66.1 216.2Q64.2 217.5 63.6 219.2Q63 221 63.1 221.8Q63.2 222.5 64.1 223.1Q65 223.8 65 226.8Q65 229.8 66 232.8Q67 235.8 68.8 239.1Q70.5 242.5 71.8 241.9Q73 241.2 73.6 242.8Q74.2 244.2 74.8 244.5Q75.2 244.8 75.6 243Q76 241.2 76.9 241.2Q77.8 241.2 77.9 243Q78 244.8 78.5 245.6Q79 246.5 79 249.8Q79 253 79.6 253.2Q80.2 253.5 80.5 249.2Q80.8 245 80.2 244.1Q79.8 243.2 79.8 239.1Q79.8 235 75.1 225.2Q70.5 215.5 69.2 215.2Z","M24.9 431.5Q24 432 24 434.6Q24 437.2 23.5 438.1Q23 439 23 440.1Q23 441.2 22 443.1Q21 445 21 448.4Q21 451.8 22 452.8Q23 453.8 24.5 454.2Q26 454.8 30.4 454.8Q34.8 454.8 35.6 454.2Q36.5 453.8 44.4 453.8Q52.2 453.8 53.1 454.2Q54 454.8 63.4 454.8Q72.8 454.8 73.6 454.2Q74.5 453.8 77.6 453.8Q80.8 453.8 81.6 453Q82.5 452.2 82.4 451.8Q82.2 451.2 81 450.6Q79.8 450 78.1 450Q76.5 450 73 449Q69.5 448 57.2 441.4Q45 434.8 43.9 433.5Q42.8 432.2 42 429.6Q41.2 427 39.5 425Q37.8 423 37 423.2Q36.2 423.5 36.1 424.4Q36 425.2 34 428.6Q32 432 32.1 436.4Q32.2 440.8 31.6 440.8Q31 440.8 30.5 440.2Q30 439.8 29.9 437.9Q29.8 436 29 434.5Q28.2 433 27 432Q25.8 431 24.9 431.5Z"],"Bíceps":["M47.4 103Q46.8 103 42.4 108.5Q38 114 38 117.1Q38 120.2 37.6 121.2Q37.2 122.2 37.6 122.9Q38 123.5 38 125.6Q38 127.8 38.5 128.6Q39 129.5 39 133.1Q39 136.8 39.5 137.6Q40 138.5 40 141.1Q40 143.8 42.5 146Q45 148.2 46.5 148.5Q48 148.8 49.9 142.2Q51.8 135.8 51.8 127.9Q51.8 120 51.2 119.1Q50.8 118.2 50.8 116.1Q50.8 114 49.8 111.1Q48.8 108.2 48.8 106.1Q48.8 104 48.4 103.5Q48 103 47.4 103Z"],"Tríceps":["M28 109.1Q22.8 104.2 21.9 105.6Q21 107 21 109.1Q21 111.2 20.5 112.1Q20 113 20 118.4Q20 123.8 22.5 130.8Q25 137.8 28.5 145.9Q32 154 34 156.1Q36 158.2 36.8 158.4Q37.5 158.5 37.6 153.5Q37.8 148.5 38.2 147.6Q38.8 146.8 38.8 144.4Q38.8 142 38.2 141.1Q37.8 140.2 37.8 135.1Q37.8 130 37.2 129.1Q36.8 128.2 36.8 126.1Q36.8 124 35 119Q33.2 114 28 109.1Z"],"Core":["M60.2 131.9Q55.8 130.2 54.4 133.1Q53 136 52.5 139.6Q52 143.2 50.6 146.8Q49.2 150.2 52.5 153.1Q55.8 156 56.8 157.5Q57.8 159 58 160.8Q58.2 162.5 59.1 164Q60 165.5 60 166.6Q60 167.8 61 168.8Q62 169.8 61.6 171Q61.2 172.2 61.9 172.8Q62.5 173.2 62.2 176Q62 178.8 62.5 179.6Q63 180.5 63 183.1Q63 185.8 63.5 186.6Q64 187.5 64 188.6Q64 189.8 65.1 191.6Q66.2 193.5 68.4 194Q70.5 194.5 70.6 188.8Q70.8 183 70.2 182.1Q69.8 181.2 69.8 175.6Q69.8 170 69.2 169.1Q68.8 168.2 69.2 166.5Q69.8 164.8 69.8 159.9Q69.8 155 69.2 154.1Q68.8 153.2 68.8 151.9Q68.8 150.5 69.2 149.6Q69.8 148.8 69.8 143.9Q69.8 139 69 137.5Q68.2 136 66.5 134.8Q64.8 133.5 60.2 131.9Z","M56 116.4Q55.2 116.2 55.2 122.8Q55.2 129.2 59.8 131Q64.2 132.8 65.6 133.8Q67 134.8 68 134.8Q69 134.8 69.4 134.2Q69.8 133.8 69.4 132.2Q69 130.8 69.4 129.8Q69.8 128.8 69.6 127.5Q69.5 126.2 68.6 125.4Q67.8 124.5 64.9 123.1Q62 121.8 59.4 119.1Q56.8 116.5 56 116.4Z","M77.8 128Q76.8 126 75.5 126.2Q74.2 126.5 72.6 129.2Q71 132 71 134.4Q71 136.8 72 138.8Q73 140.8 74.9 140.8Q76.8 140.8 78.2 139.2Q79.8 137.8 79.2 136.5Q78.8 135.2 78.8 132.6Q78.8 130 77.8 128Z","M78.6 146Q78.5 142.2 77.8 142.1Q77 142 74.2 143Q71.5 144 71.5 148.8Q71.5 153.5 74.5 153.4Q77.5 153.2 78.1 151.5Q78.8 149.8 78.6 146Z","M74.2 156Q71.8 156 71.4 156.4Q71 156.8 71 162.8Q71 168.8 73.5 170.1Q76 171.5 76.9 168.6Q77.8 165.8 77.8 161.4Q77.8 157 77.2 156.5Q76.8 156 74.2 156Z","M72.8 172.2Q71.8 172 71.4 172.4Q71 172.8 71 175.8Q71 178.8 71.5 179.6Q72 180.5 72 188.6Q72 196.8 72.5 197.5Q73 198.2 73.8 198.4Q74.5 198.5 75.1 196.6Q75.8 194.8 75.8 192.6Q75.8 190.5 76.2 189.6Q76.8 188.8 76.8 181.9Q76.8 175 75.2 173.8Q73.8 172.5 72.8 172.2Z"],"Glúteos":["M41.5 196.2Q39.8 195 36.4 195Q33 195 31.5 195.8Q30 196.5 27 200.1Q24 203.8 21.5 209.4Q19 215 19 217.1Q19 219.2 18.5 220.1Q18 221 18 224.9Q18 228.8 19.5 233.4Q21 238 22.2 240.4Q23.5 242.8 24.5 243.6Q25.5 244.5 27.5 244Q29.5 243.5 30.6 241.1Q31.8 238.8 31.9 236.4Q32 234 33.2 233.1Q34.5 232.2 36.6 228.5Q38.8 224.8 39.4 222.9Q40 221 41.2 220.1Q42.5 219.2 42.8 218.2Q43 217.2 45.6 215.6Q48.2 214 52.4 213.6Q56.5 213.2 54.9 210.1Q53.2 207 49.4 202.2Q45.5 197.5 44.4 197.5Q43.2 197.5 41.5 196.2Z"]},"knees":[]}},"F":{"front":{"w":203,"h":423,"groups":{"_":["M113.8 11.5Q112.2 10 110.8 9.4Q109.2 8.8 108.6 8Q108 7.2 107.1 7.4Q106.2 7.5 103.6 5.8Q101 4 100 5Q99 6 97.1 6.1Q95.2 6.2 94.4 7.4Q93.5 8.5 92.5 8.4Q91.5 8.2 89 10.1Q86.5 12 84.2 15.5Q82 19 81 23.1Q80 27.2 78 31.6Q76 36 76 40Q76 44 76.8 44.6Q77.5 45.2 77.2 47Q77 48.8 77.5 49.6Q78 50.5 78 51.9Q78 53.2 76.9 56Q75.8 58.8 75 59.6Q74.2 60.5 74.4 61Q74.5 61.5 76.5 61.9Q78.5 62.2 81.9 58.6Q85.2 55 85.9 54.8Q86.5 54.5 84.5 49.4Q82.5 44.2 81.8 43.9Q81 43.5 80.4 42.4Q79.8 41.2 79.2 38.9Q78.8 36.5 79.4 35.2Q80 34 81.2 33.1Q82.5 32.2 83.1 29.4Q83.8 26.5 84.9 24.2Q86 22 87 21Q88 20 89 20Q90 20 90.2 20.5Q90.5 21 88.8 24Q87 27 86.5 30.9Q86 34.8 85.8 35.1Q85.5 35.5 84.5 35.4Q83.5 35.2 83.2 36.2Q83 37.2 84 38Q85 38.8 86 42.8Q87 46.8 88.8 50.2Q90.5 53.8 92.8 56Q95 58.2 97.5 59.5Q100 60.8 101.4 60.8Q102.8 60.8 106 58.6Q109.2 56.5 112 52.6Q114.8 48.8 115.4 46Q116 43.2 117.1 42.9Q118.2 42.5 119 41.1Q119.8 39.8 119.8 38.2Q119.8 36.8 118.8 35.9Q117.8 35 117.2 31.5Q116.8 28 115.8 25.4Q114.8 22.8 112 19.9Q109.2 17 109.6 16.4Q110 15.8 112.8 15Q115.5 14.2 115.4 13.6Q115.2 13 113.8 11.5Z","M121.6 22.5Q120.5 21 120.2 25.4Q120 29.8 121.5 32.1Q123 34.5 123 37.4Q123 40.2 121 43.6Q119 47 117.5 50.9Q116 54.8 116.4 55.1Q116.8 55.5 117.6 55.4Q118.5 55.2 118.9 56.4Q119.2 57.5 120.8 59Q122.2 60.5 124.5 61.1Q126.8 61.8 127.2 61.4Q127.8 61 127.8 60.4Q127.8 59.8 126.8 58Q125.8 56.2 126.2 54.5Q126.8 52.8 126.2 51.5Q125.8 50.2 126.2 48.5Q126.8 46.8 126.8 44.9Q126.8 43 126.2 42.1Q125.8 41.2 125.8 38.9Q125.8 36.5 126.1 35.4Q126.5 34.2 125.8 33.9Q125 33.5 124.4 32.4Q123.8 31.2 123.9 30.2Q124 29.2 123.4 27.8Q122.8 26.2 122.8 25.1Q122.8 24 121.6 22.5Z","M110.8 62.9Q110 61.2 107.1 62.6Q104.2 64 101.9 64Q99.5 64 97.1 63Q94.8 62 93.8 62Q92.8 62 92.4 62.5Q92 63 94 69.9Q96 76.8 97.5 80.1Q99 83.5 99 84.6Q99 85.8 99.9 86.8Q100.8 87.8 101.8 87.5Q102.8 87.2 103.2 86.5Q103.8 85.8 105.8 79.8Q107.8 73.8 108.2 70.6Q108.8 67.5 109.4 66.4Q110 65.2 110.8 64.9Q111.5 64.5 110.8 62.9Z","M112.9 77.2Q112.2 72.2 111.8 72.4Q111.2 72.5 110.8 73.6Q110.2 74.8 109.2 75.1Q108.2 75.5 107.6 77.2Q107 79 107.5 80.2Q108 81.5 107.6 83.4Q107.2 85.2 107.6 85.5Q108 85.8 110.1 85.1Q112.2 84.5 112.9 83.4Q113.5 82.2 112.9 77.2Z","M11.8 211Q10.8 211 10.4 211.4Q10 211.8 9.5 215.5Q9 219.2 8 222.1Q7 225 6.5 228.9Q6 232.8 7.5 237.9Q9 243 12.1 245.9Q15.2 248.8 15.4 247.5Q15.5 246.2 13.6 242.8Q11.8 239.2 11.8 235.4Q11.8 231.5 13.1 229.6Q14.5 227.8 15.5 228.6Q16.5 229.5 17.4 229.1Q18.2 228.8 18.5 224.4Q18.8 220 17.1 216.2Q15.5 212.5 14.1 211.8Q12.8 211 11.8 211Z","M193.4 210.6Q193 210.2 190.8 211.1Q188.5 212 186.8 216Q185 220 185 226.5Q185 233 185.8 233.1Q186.5 233.2 186.6 231.4Q186.8 229.5 187.4 228.8Q188 228 188.6 227.9Q189.2 227.8 190.5 228.9Q191.8 230 192.4 232.2Q193 234.5 192.5 236.9Q192 239.2 190 242.6Q188 246 188.2 246.9Q188.5 247.8 189.6 247.5Q190.8 247.2 192.5 245.5Q194.2 243.8 196 237.8Q197.8 231.8 196.8 228.5Q195.8 225.2 195.2 221.1Q194.8 217 194.2 216.1Q193.8 215.2 193.8 213.1Q193.8 211 193.4 210.6Z","M49.8 393Q48 394.8 47.5 395.9Q47 397 47 398Q47 399 47.4 399.4Q47.8 399.8 49.6 398.8Q51.5 397.8 52.6 397.9Q53.8 398 55.1 399.2Q56.5 400.5 57 400.5Q57.5 400.5 58.1 399.6Q58.8 398.8 58.2 396.8Q57.8 394.8 56.5 393.5Q55.2 392.2 54.2 392.4Q53.2 392.5 52.9 391.9Q52.5 391.2 52 391.2Q51.5 391.2 49.8 393Z","M148.5 391.9Q147.2 391.5 145.8 394.5Q144.2 397.5 144.6 399.6Q145 401.8 145.8 402Q146.5 402.2 147.6 400.8Q148.8 399.2 149.4 399.6Q150 400 148 403Q146 406 145.5 408.1Q145 410.2 144 412.1Q143 414 143.2 414.9Q143.5 415.8 144.8 416.8Q146 417.8 148.9 417.8Q151.8 417.8 152.6 417.2Q153.5 416.8 155.2 417.2Q157 417.8 160.4 417.5Q163.8 417.2 164.1 416.8Q164.5 416.2 164.4 415.6Q164.2 415 161.6 412.4Q159 409.8 157.1 406.4Q155.2 403 153.6 401.8Q152 400.5 152.1 399.9Q152.2 399.2 153.2 399.9Q154.2 400.5 155 400.1Q155.8 399.8 155.8 398.4Q155.8 397 155.2 395.9Q154.8 394.8 153 393Q151.2 391.2 150.5 391.8Q149.8 392.2 148.5 391.9Z","M55.2 401.6Q54.2 400.2 52.6 400.1Q51 400 48.8 402Q46.5 404 44.6 407.4Q42.8 410.8 40.6 412.9Q38.5 415 38.5 415.8Q38.5 416.5 44.4 416.6Q50.2 416.8 51.1 417.2Q52 417.8 54.4 417.8Q56.8 417.8 58 416.8Q59.2 415.8 59.5 414.9Q59.8 414 58.8 411.6Q57.8 409.2 57.8 408.1Q57.8 407 57 405Q56.2 403 55.2 401.6Z","M117.1 13.8Q116.2 13.8 115.9 14.5Q115.5 15.2 116.4 16.2Q117.2 17.2 118 18.9Q118.8 20.5 119.8 20.5Q120.8 20.5 121 19.5Q121.2 18.5 120.6 17.2Q120 16 119 14.9Q118 13.8 117.1 13.8Z","M94.1 75.8Q93.2 75.5 92.6 76Q92 76.5 92.1 78.8Q92.2 81 92.6 81.8Q93 82.5 92.8 83.9Q92.5 85.2 92.8 85.6Q93 86 94 86.1Q95 86.2 95.5 86Q96 85.8 96.6 84Q97.2 82.2 96.8 81.6Q96.2 81 96.1 80Q96 79 95.5 78.5Q95 78 95 77Q95 76 94.1 75.8Z"],"Trapecios":["M90.6 74.1Q89.5 70.2 87 71.2Q84.5 72.2 82.5 74.5Q80.5 76.8 79.2 77.1Q78 77.5 77.1 78.4Q76.2 79.2 76.1 80.1Q76 81 82.5 82.9Q89 84.8 90.6 84.6Q92.2 84.5 92.5 83.8Q92.8 83 92.2 82.1Q91.8 81.2 91.8 79.6Q91.8 78 90.6 74.1Z","M121 73.9Q113.2 70.2 113.1 75Q113 79.8 113.8 81.6Q114.5 83.5 115.6 83.6Q116.8 83.8 117.6 83.2Q118.5 82.8 120.6 82.8Q122.8 82.8 123.6 82.2Q124.5 81.8 127 81.5Q129.5 81.2 129.6 80Q129.8 78.8 129.2 78.1Q128.8 77.5 121 73.9Z","M78 76.5Q78 76 76.9 75.8Q75.8 75.5 73.9 76.1Q72 76.8 70 77.8Q68 78.8 67.8 79.4Q67.5 80 68.4 80.6Q69.2 81.2 71 81.1Q72.8 81 74 80.5Q75.2 80 76.6 78.5Q78 77 78 76.5Z"],"Hombros":["M71.6 83.6Q71.5 82.5 68.1 81.2Q64.8 80 62.9 80Q61 80 60.1 80.5Q59.2 81 57.1 81Q55 81 51.5 82.8Q48 84.5 46.2 86.2Q44.5 88 43.2 90.5Q42 93 42 94.1Q42 95.2 41 98.1Q40 101 40.6 106.1Q41.2 111.2 41.9 111.2Q42.5 111.2 43.2 110.1Q44 109 48.5 106Q53 103 54.6 102.4Q56.2 101.8 58.1 99.9Q60 98 60.9 97.6Q61.8 97.2 66.2 92.1Q70.8 87 71.2 85.9Q71.8 84.8 71.6 83.6Z","M133.1 81.8Q131.2 82.5 131.4 84.1Q131.5 85.8 133.5 88.8Q135.5 91.8 138.2 94.5Q141 97.2 148.4 102.1Q155.8 107 157.1 108.8Q158.5 110.5 160 111Q161.5 111.5 162.1 106.2Q162.8 101 161.2 96.4Q159.8 91.8 157.2 88.1Q154.8 84.5 150.8 82.8Q146.8 81 140.9 81Q135 81 133.1 81.8Z"],"Pecho":["M74.4 83.2Q73 83.5 72.6 84Q72.2 84.5 72.6 85.9Q73 87.2 70.4 91.9Q67.8 96.5 66.2 97.1Q64.8 97.8 63.6 97.5Q62.5 97.2 61.2 98.5Q60 99.8 60 102.8Q60 105.8 62.2 109.2Q64.5 112.8 68.2 115.2Q72 117.8 75.5 118.8Q79 119.8 81.4 119.8Q83.8 119.8 89.2 117.5Q94.8 115.2 96.4 113.6Q98 112 98.9 111.6Q99.8 111.2 100.2 110.5Q100.8 109.8 100.8 101.9Q100.8 94 99.6 91.8Q98.5 89.5 96.1 88.2Q93.8 87 92.1 87Q90.5 87 89.6 86.5Q88.8 86 85.1 85.5Q81.5 85 78.6 84Q75.8 83 74.4 83.2Z","M131.2 86.9Q128.8 84 125.4 84Q122 84 121.1 84.5Q120.2 85 118.6 85Q117 85 116.1 85.5Q115.2 86 112.1 86.5Q109 87 106.8 88.5Q104.5 90 103.2 92.5Q102 95 102 101.9Q102 108.8 103.5 111Q105 113.2 110 116Q115 118.8 120.4 118.8Q125.8 118.8 130.8 116.5Q135.8 114.2 138 112Q140.2 109.8 141.5 107.8Q142.8 105.8 142.8 104.4Q142.8 103 141.9 101.8Q141 100.5 141.2 99.5Q141.5 98.5 140.5 97.4Q139.5 96.2 138.2 96Q137 95.8 136 94.8Q135 93.8 134.4 91.8Q133.8 89.8 131.2 86.9Z","M63 113.2Q62.2 113.5 63.4 116.1Q64.5 118.8 67.2 121.5Q70 124.2 73.5 125.5Q77 126.8 80.4 126.8Q83.8 126.8 84.6 126.2Q85.5 125.8 86.6 125.8Q87.8 125.8 91.2 124Q94.8 122.2 96 121Q97.2 119.8 98 118.2Q98.8 116.8 98.6 115.5Q98.5 114.2 97.9 114.2Q97.2 114.2 95.4 115.2Q93.5 116.2 92.9 117.4Q92.2 118.5 90.6 118.2Q89 118 87 118.8Q85 119.5 84.1 120.2Q83.2 121 81.9 121Q80.5 121 78.6 120Q76.8 119 74.1 118.5Q71.5 118 67.6 115.5Q63.8 113 63 113.2Z","M104.9 114.6Q104 114.8 104 115.8Q104 116.8 105.5 119Q107 121.2 111.5 123.5Q116 125.8 121.9 125.8Q127.8 125.8 129.2 125.2Q130.8 124.8 132.8 123.5Q134.8 122.2 136.2 120.1Q137.8 118 137.5 117.5Q137.2 117 135.4 116.6Q133.5 116.2 133 116.9Q132.5 117.5 131.5 117.4Q130.5 117.2 128.4 118.1Q126.2 119 124.1 119Q122 119 121 119.4Q120 119.8 119.4 119.4Q118.8 119 116.6 119Q114.5 119 113.6 118.5Q112.8 118 111.5 118.4Q110.2 118.8 109.1 118.2Q108 117.8 106.9 116.1Q105.8 114.5 104.9 114.6Z"],"Bíceps":["M58.9 103.6Q58 102.2 55.5 103.4Q53 104.5 51.9 105.6Q50.8 106.8 45.9 109.6Q41 112.5 39.5 114.8Q38 117 36 122.5Q34 128 33.5 131.6Q33 135.2 32.5 136.1Q32 137 32 138.6Q32 140.2 31.5 141.1Q31 142 31.1 144.2Q31.2 146.5 32.6 146.6Q34 146.8 34 151Q34 155.2 33.6 155.9Q33.2 156.5 33.5 157.1Q33.8 157.8 35 157.6Q36.2 157.5 36.6 156.8Q37 156 39.2 154.1Q41.5 152.2 45.6 145.6Q49.8 139 52.8 132.4Q55.8 125.8 56.8 122.1Q57.8 118.5 58.8 117.1Q59.8 115.8 59.8 113.1Q59.8 110.5 60.1 109.5Q60.5 108.5 60.1 106.8Q59.8 105 58.9 103.6Z","M148.2 104.4Q144.8 102.2 143.4 106.5Q142 110.8 142.5 111.6Q143 112.5 143 114.1Q143 115.8 143.9 116.9Q144.8 118 145.4 119.8Q146 121.5 146 122.6Q146 123.8 150.5 133.4Q155 143 156.9 145.5Q158.8 148 159.4 149.5Q160 151 161.5 152.6Q163 154.2 164.6 154.9Q166.2 155.5 167.5 154.1Q168.8 152.8 168.8 150.2Q168.8 147.8 170 146.8Q171.2 145.8 171.5 144.4Q171.8 143 171.2 142.1Q170.8 141.2 170.8 139.1Q170.8 137 170.2 136.1Q169.8 135.2 169.2 131.6Q168.8 128 166.8 122.5Q164.8 117 163.5 115.1Q162.2 113.2 159.2 111.2Q156.2 109.2 155 109.9Q153.8 110.5 152.8 108.5Q151.8 106.5 148.2 104.4Z"],"Core":["M100.4 129.8Q100.2 122.2 99.1 122.1Q98 122 93.6 124.5Q89.2 127 86.8 127.8Q84.2 128.5 83.1 131.2Q82 134 82.5 136.9Q83 139.8 83.5 140.5Q84 141.2 85.9 141.5Q87.8 141.8 94.1 139.5Q100.5 137.2 100.4 129.8Z","M104.6 122.6Q102.2 122.2 102.2 129.8Q102.2 137.2 109.1 139.5Q116 141.8 117.4 141.5Q118.8 141.2 119.2 140.5Q119.8 139.8 119.8 135.4Q119.8 131 119.1 129.8Q118.5 128.5 115 127.2Q111.5 126 109.2 124.5Q107 123 104.6 122.6Z","M100.2 149Q100.2 140.2 98.6 140.1Q97 140 90.6 142.2Q84.2 144.5 84.1 149.1Q84 153.8 85 156.5Q86 159.2 87.5 160Q89 160.8 90.9 160.8Q92.8 160.8 93.6 160.2Q94.5 159.8 96.1 159.8Q97.8 159.8 99 158.8Q100.2 157.8 100.2 149Z","M104.1 140.1Q102.5 140.2 102.5 149Q102.5 157.8 104.2 158.8Q106 159.8 111.4 159.5Q116.8 159.2 117.8 156.5Q118.8 153.8 118.6 149.1Q118.5 144.5 112.1 142.2Q105.8 140 104.1 140.1Z","M65 122.4Q64.2 122.2 64.1 123.5Q64 124.8 65.5 129.2Q67 133.8 68.4 135.9Q69.8 138 70.9 140.8Q72 143.5 72 144.6Q72 145.8 73 148.6Q74 151.5 74 153.1Q74 154.8 74.5 155.6Q75 156.5 75 160.9Q75 165.2 73.5 169.6Q72 174 72 175.4Q72 176.8 72.5 177.5Q73 178.2 76 180.2Q79 182.2 81.5 183.5Q84 184.8 85.1 184.8Q86.2 184.8 86.5 183.4Q86.8 182 85.2 178.6Q83.8 175.2 83.8 173.1Q83.8 171 83.2 170.1Q82.8 169.2 82.8 161.1Q82.8 153 82.2 152.1Q81.8 151.2 81.8 146.6Q81.8 142 80.8 138.6Q79.8 135.2 80.8 131.6Q81.8 128 81.2 127.5Q80.8 127 79.1 127.5Q77.5 128 75.1 127Q72.8 126 71.6 126Q70.5 126 68.1 124.2Q65.8 122.5 65 122.4Z","M139.6 121Q139.5 120.2 137.8 120.9Q136 121.5 133.6 123.8Q131.2 126 127.6 126.8Q124 127.5 123 128.8Q122 130 121.5 140.6Q121 151.2 120.5 152.1Q120 153 120 155.1Q120 157.2 119.5 158.1Q119 159 119 165.6Q119 172.2 118.5 173.1Q118 174 118 175.6Q118 177.2 116.5 180.6Q115 184 115.5 184.9Q116 185.8 120.4 184Q124.8 182.2 127.8 180Q130.8 177.8 130.8 176.4Q130.8 175 129.2 170.1Q127.8 165.2 127.8 160.4Q127.8 155.5 128.8 152.6Q129.8 149.8 130.2 146.1Q130.8 142.5 132.2 140.2Q133.8 138 135.8 133.4Q137.8 128.8 137.8 127.6Q137.8 126.5 138.8 124.1Q139.8 121.8 139.6 121Z","M87.1 161.5Q85.8 161 85.4 161.4Q85 161.8 85 165.2Q85 168.8 87.5 177.4Q90 186 90.5 186.6Q91 187.2 93 188Q95 188.8 97.6 188.6Q100.2 188.5 100.4 174.5Q100.5 160.5 98.2 160.8Q96 161 95.1 161.5Q94.2 162 91.4 162Q88.5 162 87.1 161.5Z","M117.2 161.5Q116.8 161 115.4 161Q114 161 113.1 161.5Q112.2 162 108 161.5Q103.8 161 103.1 161.5Q102.5 162 102.5 175.2Q102.5 188.5 105.1 188.6Q107.8 188.8 110 187.8Q112.2 186.8 114 182.2Q115.8 177.8 115.8 176.1Q115.8 174.5 116.2 173.6Q116.8 172.8 116.8 169.1Q116.8 165.5 117.2 164.6Q117.8 163.8 117.8 162.9Q117.8 162 117.2 161.5Z"],"Antebrazo y agarre":["M42.1 157.6Q42.5 154.5 42 154.4Q41.5 154.2 40.1 155.5Q38.8 156.8 36.6 157.5Q34.5 158.2 34.1 159.4Q33.8 160.5 33 160.9Q32.2 161.2 32.1 162.5Q32 163.8 33.1 166.6Q34.2 169.5 35 169.4Q35.8 169.2 38 167Q40.2 164.8 41 162.8Q41.8 160.8 42.1 157.6Z","M163.6 156.5Q161.2 155.2 161.1 158.5Q161 161.8 161.8 163.2Q162.5 164.8 164.9 166.8Q167.2 168.8 169 165.8Q170.8 162.8 170.8 160.8Q170.8 158.8 169.5 158Q168.2 157.2 167.1 157.5Q166 157.8 163.6 156.5Z","M31.9 150.1Q31 148.2 29.8 148.8Q28.5 149.2 24.8 154.5Q21 159.8 19.5 163.4Q18 167 18 168.1Q18 169.2 17 172.1Q16 175 16 177.6Q16 180.2 15.5 181.1Q15 182 14.5 187.6Q14 193.2 13.5 194.1Q13 195 13 196.6Q13 198.2 12 201.6Q11 205 11 206.5Q11 208 11.5 208.4Q12 208.8 13 208.8Q14 208.8 14.4 208.4Q14.8 208 14.8 206.2Q14.8 204.5 17.6 198Q20.5 191.5 21.1 188.5Q21.8 185.5 25.2 178.1Q28.8 170.8 28.8 169.6Q28.8 168.5 29.8 165.6Q30.8 162.8 30.8 160.8Q30.8 158.8 31.8 157.9Q32.8 157 32.8 154.5Q32.8 152 31.9 150.1Z","M172 162.6Q171.2 162.2 170 164.8Q168.8 167.2 169.4 169.5Q170 171.8 173.6 175.8Q177.2 179.8 177.5 178.4Q177.8 177 176.2 174.1Q174.8 171.2 173.8 168.2Q172.8 165.2 172.8 164.1Q172.8 163 172 162.6Z","M172 148.4Q171.2 148.2 170.6 152.1Q170 156 171 156.9Q172 157.8 172.5 161.2Q173 164.8 177 174.6Q181 184.5 181 185.8Q181 187 184 192.8Q187 198.5 188.5 203.1Q190 207.8 190.9 208.2Q191.8 208.8 192.2 208.4Q192.8 208 192.8 206.5Q192.8 205 192.2 204.1Q191.8 203.2 191.8 202.1Q191.8 201 190.8 198.1Q189.8 195.2 189.8 193.6Q189.8 192 188.8 189.1Q187.8 186.2 187.8 182.6Q187.8 179 187.2 178.1Q186.8 177.2 186.8 175.1Q186.8 173 185.8 169.5Q184.8 166 183.2 162.9Q181.8 159.8 179 155.9Q176.2 152 174.5 150.2Q172.8 148.5 172 148.4Z","M39.5 168.9Q39.2 167 36.4 169.5Q33.5 172 29.2 177.4Q25 182.8 20 193.9Q15 205 15.2 207.2Q15.5 209.5 16.5 209.4Q17.5 209.2 19.8 204.1Q22 199 25 194Q28 189 32.4 183Q36.8 177 38.2 173.9Q39.8 170.8 39.5 168.9Z","M164.2 166.8Q163.2 166.5 163.1 168.1Q163 169.8 165 173.9Q167 178 174.4 188.5Q181.8 199 184 204.1Q186.2 209.2 187.5 209.2Q188.8 209.2 189.2 208.1Q189.8 207 185.8 197.9Q181.8 188.8 178.5 183.9Q175.2 179 172.6 176.4Q170 173.8 167.6 170.4Q165.2 167 164.2 166.8Z","M32.6 167.2Q31.5 165.2 31 165.4Q30.5 165.5 30.1 166.1Q29.8 166.8 29.5 168.8Q29.2 170.8 27.8 174Q26.2 177.2 26.6 177.8Q27 178.2 27.9 177.9Q28.8 177.5 31.2 174.2Q33.8 171 33.8 170.1Q33.8 169.2 32.6 167.2Z"],"Cadera":["M71.9 180.2Q71.2 180.2 69.1 184.1Q67 188 67.6 190.1Q68.2 192.2 69.8 192.6Q71.2 193 71.9 193.9Q72.5 194.8 74.1 195.4Q75.8 196 77.8 198.5Q79.8 201 81.6 205.9Q83.5 210.8 85.1 211.4Q86.8 212 89.1 215.2Q91.5 218.5 93 218.5Q94.5 218.5 94.6 217.6Q94.8 216.8 93.4 215.2Q92 213.8 92.2 212.6Q92.5 211.5 88.6 204.1Q84.8 196.8 81.9 192.8Q79 188.8 77.1 185.4Q75.2 182 73.9 181.1Q72.5 180.2 71.9 180.2Z","M80.6 185.6Q80 186 83.5 192.5Q87 199 87.9 200Q88.8 201 91.9 207.5Q95 214 96.5 215.6Q98 217.2 99.5 218Q101 218.8 103.8 217.5Q106.5 216.2 109.5 210.4Q112.5 204.5 112.8 203Q113 201.5 114.1 200.6Q115.2 199.8 118.4 194.5Q121.5 189.2 120.9 188.5Q120.2 187.8 118.9 188.2Q117.5 188.8 116.6 188.5Q115.8 188.2 115.1 188.9Q114.5 189.5 113.2 189.2Q112 189 111.1 189.5Q110.2 190 108.6 190Q107 190 106.1 190.5Q105.2 191 101.9 191Q98.5 191 97.6 190.5Q96.8 190 94.6 190Q92.5 190 86.9 187.6Q81.2 185.2 80.6 185.6Z","M133.5 183.5Q131.2 180.2 130.5 180.5Q129.8 180.8 129 181.5Q128.2 182.2 128 183.5Q127.8 184.8 125.6 186.4Q123.5 188 122.6 190.6Q121.8 193.2 120.1 194.6Q118.5 196 118.5 197.2Q118.5 198.5 117.2 199.6Q116 200.8 113.1 206.6Q110.2 212.5 110.4 213.5Q110.5 214.5 108.8 216.1Q107 217.8 107.1 220.1Q107.2 222.5 108.8 222.5Q110.2 222.5 112.1 219.4Q114 216.2 116.8 214.2Q119.5 212.2 120.1 209.9Q120.8 207.5 122.9 203.8Q125 200 127.8 197.6Q130.5 195.2 130.6 194.5Q130.8 193.8 134.1 193Q137.5 192.2 137.6 191.6Q137.8 191 136.8 188.9Q135.8 186.8 133.5 183.5Z"],"Cuádriceps":["M69.5 194.9Q68.2 194.2 66.8 194.9Q65.2 195.5 63.1 199.1Q61 202.8 59.6 206.1Q58.2 209.5 58.6 212.4Q59 215.2 58.5 216.1Q58 217 58.5 218.8Q59 220.5 58.9 223.9Q58.8 227.2 59.4 228.4Q60 229.5 59.9 231.9Q59.8 234.2 60.4 235.4Q61 236.5 60.9 237.9Q60.8 239.2 61.4 240.4Q62 241.5 61.9 244.4Q61.8 247.2 62.9 249.9Q64 252.5 64 254.2Q64 256 64.5 256.8Q65 257.5 65 259.2Q65 261 65.5 261.8Q66 262.5 66.2 264.9Q66.5 267.2 65.2 265.5Q64 263.8 63.4 262Q62.8 260.2 62.2 255.5Q61.8 250.8 61.2 250Q60.8 249.2 60.9 247.9Q61 246.5 60.4 245.4Q59.8 244.2 59.9 241.4Q60 238.5 59.4 237.4Q58.8 236.2 58.9 234.9Q59 233.5 58.4 232.4Q57.8 231.2 57.9 226.9Q58 222.5 57.1 221.4Q56.2 220.2 55.8 220.2Q55.2 220.2 54.6 221.6Q54 223 54 225.6Q54 228.2 53.5 229.1Q53 230 53 232.6Q53 235.2 52.5 236.1Q52 237 52 241.4Q52 245.8 52.5 246.6Q53 247.5 53 251.6Q53 255.8 53.5 256.6Q54 257.5 54 260.6Q54 263.8 55.5 268.1Q57 272.5 58.6 280Q60.2 287.5 61 287.4Q61.8 287.2 62.5 286.5Q63.2 285.8 66 281.1Q68.8 276.5 69.6 275.9Q70.5 275.2 70 274.2Q69.5 273.2 70.4 273Q71.2 272.8 72 271.8Q72.8 270.8 77.2 257.6Q81.8 244.5 83.2 243.2Q84.8 242 84.8 239.2Q84.8 236.5 85.2 235.6Q85.8 234.8 85.8 230.1Q85.8 225.5 86.8 223.1Q87.8 220.8 87.8 219.9Q87.8 219 87 217.6Q86.2 216.2 85.8 216.2Q85.2 216.2 84.5 218.1Q83.8 220 83.4 220Q83 220 81.9 215Q80.8 210 78.8 205.9Q76.8 201.8 73.8 198.6Q70.8 195.5 69.5 194.9Z","M135.9 194Q135 194 131.2 197.5Q127.5 201 125.8 204Q124 207 122 214Q120 221 120 228.6Q120 236.2 119.5 238Q119 239.8 121 244.1Q123 248.5 125.5 256.1Q128 263.8 130.6 269.5Q133.2 275.2 134.5 276.1Q135.8 277 136.4 279Q137 281 138.2 282.9Q139.5 284.8 140.8 286Q142 287.2 142.8 287.4Q143.5 287.5 143.6 285Q143.8 282.5 145.8 276.1Q147.8 269.8 148.2 264.1Q148.8 258.5 149.2 257.6Q149.8 256.8 149.8 253.6Q149.8 250.5 150.2 249.6Q150.8 248.8 150.8 240.9Q150.8 233 150.2 232.1Q149.8 231.2 149.8 228.6Q149.8 226 149.2 225.1Q148.8 224.2 148.8 222.6Q148.8 221 148 220.6Q147.2 220.2 146.6 221.6Q146 223 146 227.1Q146 231.2 145.5 232.1Q145 233 145 234.6Q145 236.2 144 239.6Q143 243 143 245.1Q143 247.2 141 252.9Q139 258.5 138.5 261.9Q138 265.2 137.1 266.2Q136.2 267.2 136 266.5Q135.8 265.8 137.8 260Q139.8 254.2 139.8 250.9Q139.8 247.5 140.2 246.6Q140.8 245.8 140.8 243.6Q140.8 241.5 141.2 240.6Q141.8 239.8 142.2 235.1Q142.8 230.5 143.2 229.6Q143.8 228.8 143.8 219.1Q143.8 209.5 144.1 208.5Q144.5 207.5 141.9 201.8Q139.2 196 138 195Q136.8 194 135.9 194Z","M126.1 278Q119.5 278 121.2 283.1Q123 288.2 123 289.5Q123 290.8 124.9 291.8Q126.8 292.8 127.9 291.4Q129 290 130.9 285Q132.8 280 132.8 279Q132.8 278 126.1 278Z","M77 278Q70.2 278 72.8 284.8Q75.2 291.5 76.1 292.1Q77 292.8 78.1 292.2Q79.2 291.8 80.5 289.2Q81.8 286.8 81.8 285.5Q81.8 284.2 82.8 281.1Q83.8 278 77 278Z","M70.9 281Q70 279.2 69.1 279.8Q68.2 280.2 66.1 283.9Q64 287.5 62 289.2Q60 291 59.6 295Q59.2 299 58.6 300.5Q58 302 58 304.2Q58 306.5 56.9 309.6Q55.8 312.8 64.2 312.8Q72.8 312.8 75.8 305.4Q78.8 298 78.6 295.8Q78.5 293.5 76.8 293.1Q75 292.8 74 291.2Q73 289.8 72.4 286.2Q71.8 282.8 70.9 281Z","M134.1 278.5Q133.5 278.2 133.2 280.2Q133 282.2 132 284.1Q131 286 130.2 289.1Q129.5 292.2 129 292.9Q128.5 293.5 126.4 293.4Q124.2 293.2 124.1 294.6Q124 296 125.4 300.2Q126.8 304.5 127.8 305.8Q128.8 307 130.1 309.9Q131.5 312.8 139.4 312.8Q147.2 312.8 147.4 312Q147.5 311.2 146.1 307.4Q144.8 303.5 144.2 297.8Q143.8 292 143 290.5Q142.2 289 140 286.8Q137.8 284.5 136.2 281.6Q134.8 278.8 134.1 278.5Z","M145.5 210.9Q145 210.8 144.6 211.1Q144.2 211.5 144.2 216.2Q144.2 221 144.9 221.4Q145.5 221.8 146.4 220.6Q147.2 219.5 147.2 216.5Q147.2 213.5 146.6 212.2Q146 211 145.5 210.9Z"],"Aductores":["M89 219.4Q88.5 219.2 87.2 222.5Q86 225.8 85.5 235.4Q85 245 86 247.1Q87 249.2 87.1 250.8Q87.2 252.2 88.2 253.4Q89.2 254.5 89.8 254.5Q90.2 254.5 91.5 250.8Q92.8 247 92.8 245.2Q92.8 243.5 93.2 242.6Q93.8 241.8 93.8 239Q93.8 236.2 94.2 235.1Q94.8 234 94.4 233.4Q94 232.8 94.2 231.5Q94.5 230.2 92 224.9Q89.5 219.5 89 219.4Z","M85.1 246.6Q84.5 246.2 84.2 248.5Q84 250.8 84.5 251.6Q85 252.5 85 260.2Q85 268 85.6 268.2Q86.2 268.5 87 266.2Q87.8 264 87.8 262.2Q87.8 260.5 88.2 259.6Q88.8 258.8 88.8 256.4Q88.8 254 87.9 253.2Q87 252.5 86.4 249.8Q85.8 247 85.1 246.6Z","M117.2 215.2Q116.8 215 113.6 220Q110.5 225 109.2 227.9Q108 230.8 108 233.2Q108 235.8 108.5 236.6Q109 237.5 109 239.6Q109 241.8 109.6 243.1Q110.2 244.5 110.6 247.8Q111 251 113 256.1Q115 261.2 115.5 264Q116 266.8 117.5 269.6Q119 272.5 119.1 275.1Q119.2 277.8 126 277.8Q132.8 277.8 132.8 276.2Q132.8 274.8 130.2 269.6Q127.8 264.5 125.2 256.6Q122.8 248.8 120.8 244.6Q118.8 240.5 118.8 237.8Q118.8 235 118.2 234.1Q117.8 233.2 117.8 224.4Q117.8 215.5 117.2 215.2Z","M83.5 247.8Q83.2 244.2 82.5 244.9Q81.8 245.5 79.5 252.6Q77.2 259.8 76.1 261.9Q75 264 75 265.2Q75 266.5 72.5 271.6Q70 276.8 70.1 277.2Q70.2 277.8 77 277.8Q83.8 277.8 83.8 276.6Q83.8 275.5 84.2 274.6Q84.8 273.8 84.8 263.4Q84.8 253 84.2 252.1Q83.8 251.2 83.5 247.8Z"],"Gemelos y tobillo":["M55.9 315.1Q55 313.2 54.2 313.6Q53.5 314 50.8 318.9Q48 323.8 45.5 330.9Q43 338 43 343.9Q43 349.8 43.5 350.6Q44 351.5 44 352.6Q44 353.8 44.9 355.2Q45.8 356.8 46.8 356.5Q47.8 356.2 48.5 355.5Q49.2 354.8 51 351.9Q52.8 349 54.2 344.4Q55.8 339.8 55.8 337.6Q55.8 335.5 56.2 334.6Q56.8 333.8 56.8 325.4Q56.8 317 55.9 315.1Z","M72 313.8Q72.5 313 64.1 313Q55.8 313 55.9 313.9Q56 314.8 56.9 315.5Q57.8 316.2 57.9 317.2Q58 318.2 57.5 319.1Q57 320 57 327.1Q57 334.2 56.4 335.8Q55.8 337.2 55.4 341.2Q55 345.2 52 350.9Q49 356.5 47 357.8Q45 359 45.5 360.1Q46 361.2 46 364.6Q46 368 47 371.1Q48 374.2 48 379.6Q48 385 48.9 387.2Q49.8 389.5 51 388.6Q52.2 387.8 52.8 386.8Q53.2 385.8 54.8 387.6Q56.2 389.5 57.1 389.6Q58 389.8 58.4 389.2Q58.8 388.8 58.8 386.1Q58.8 383.5 59.2 382.6Q59.8 381.8 59.8 380.5Q59.8 379.2 62.8 371.1Q65.8 363 65.8 362Q65.8 361 64.1 358.4Q62.5 355.8 61.6 352.6Q60.8 349.5 60.8 347.5Q60.8 345.5 61.2 344.6Q61.8 343.8 61.8 340.9Q61.8 338 61.2 337.1Q60.8 336.2 60.8 334.8Q60.8 333.2 62.2 328.2Q63.8 323.2 64.8 321.2Q65.8 319.2 68.6 316.9Q71.5 314.5 72 313.8Z","M139.4 313Q131.8 313 133.9 315.1Q136 317.2 136.9 318.6Q137.8 320 137.9 321.5Q138 323 140 328.1Q142 333.2 142 340.2Q142 347.2 141.5 348.1Q141 349 141 351.2Q141 353.5 139.9 356.1Q138.8 358.8 137.9 359.9Q137 361 137 362Q137 363 139.5 369.6Q142 376.2 142 377.6Q142 379 143 381.6Q144 384.2 144 386Q144 387.8 144.6 388.6Q145.2 389.5 145.8 389.5Q146.2 389.5 147.9 387.5Q149.5 385.5 150.9 387.5Q152.2 389.5 153.1 389.6Q154 389.8 154.4 389.2Q154.8 388.8 154.8 383.1Q154.8 377.5 155.2 376.6Q155.8 375.8 155.8 373.1Q155.8 370.5 156.4 369Q157 367.5 157.4 363.2Q157.8 359 155.4 356.4Q153 353.8 149.9 346.6Q146.8 339.5 146.8 336.8Q146.8 334 146.2 333.1Q145.8 332.2 145.8 324.8Q145.8 317.2 146.4 315.1Q147 313 139.4 313Z","M148.5 313.6Q147.8 313.2 146.9 315.6Q146 318 146 324.9Q146 331.8 146.5 332.6Q147 333.5 147 336.1Q147 338.8 150 345.9Q153 353 155.5 355.2Q158 357.5 158.9 354.6Q159.8 351.8 159.8 344.9Q159.8 338 157.8 331.9Q155.8 325.8 153.8 321.8Q151.8 317.8 150.5 315.9Q149.2 314 148.5 313.6Z","M72.6 317.2Q72.5 315.2 71.8 315.4Q71 315.5 68.8 318.2Q66.5 321 66.2 322.1Q66 323.2 65 324.6Q64 326 63.5 327.5Q63 329 63 330.6Q63 332.2 62.5 333.1Q62 334 62 341.4Q62 348.8 62.5 349.6Q63 350.5 63 352.1Q63 353.8 63.5 355.2Q64 356.8 64.9 358.1Q65.8 359.5 67.2 358.2Q68.8 357 71.8 349.9Q74.8 342.8 74.8 335.9Q74.8 329 74.2 328.1Q73.8 327.2 73.8 324.1Q73.8 321 73.2 320.1Q72.8 319.2 72.6 317.2Z","M131.4 315Q130.8 315 130.4 315.5Q130 316 130 319.1Q130 322.2 129.5 323.1Q129 324 129 329.1Q129 334.2 128.5 336Q128 337.8 128.5 338.6Q129 339.5 129 341.6Q129 343.8 131.8 350.8Q134.5 357.8 135.4 358.6Q136.2 359.5 137.2 359.1Q138.2 358.8 139.5 355.8Q140.8 352.8 140.8 350.6Q140.8 348.5 141.2 347.6Q141.8 346.8 141.8 340.4Q141.8 334 139.2 327.4Q136.8 320.8 134.4 317.9Q132 315 131.4 315Z"]},"knees":[]},"back":{"w":193,"h":420,"groups":{"_":["M79.2 6.9Q77.8 6 75.9 6Q74 6 72.5 6.8Q71 7.5 68.8 9.8Q66.5 12 63.8 16.4Q61 20.8 59.5 24.4Q58 28 58 29.1Q58 30.2 57.5 31.1Q57 32 57 36.5Q57 41 58 41.9Q59 42.8 58.5 44.2Q58 45.8 59.5 49.6Q61 53.5 61 54.8Q61 56 61.5 56.6Q62 57.2 61 60.1Q60 63 60.5 63.9Q61 64.8 63.4 63.5Q65.8 62.2 66.6 60.8Q67.5 59.2 67.4 58.2Q67.2 57.2 68 56.6Q68.8 56 68.2 53.2Q67.8 50.5 68.2 49.6Q68.8 48.8 68.8 44.1Q68.8 39.5 69.2 38.6Q69.8 37.8 69.8 36.1Q69.8 34.5 72.4 28.8Q75 23 76.1 21.9Q77.2 20.8 78.6 17.9Q80 15 81.4 13.4Q82.8 11.8 82.8 11.1Q82.8 10.5 81.9 9.9Q81 9.2 80.9 8.5Q80.8 7.8 79.2 6.9Z","M86.2 12.1Q85.2 12.2 83.9 13.6Q82.5 15 81.9 16.2Q81.2 17.5 81.6 18.5Q82 19.5 81 21.8Q80 24 80 28.9Q80 33.8 81.5 37.4Q83 41 86 44.2Q89 47.5 89.1 50.9Q89.2 54.2 93.2 53.5Q97.2 52.8 100.1 53.8Q103 54.8 103.8 54.6Q104.5 54.5 104.6 51.6Q104.8 48.8 104.2 48Q103.8 47.2 104.1 45.9Q104.5 44.5 105.9 47.4Q107.2 50.2 109.1 51.8Q111 53.2 114 54.5Q117 55.8 117.9 55.5Q118.8 55.2 120.2 51Q121.8 46.8 121.8 44.6Q121.8 42.5 122.8 40.8Q123.8 39 122.2 35.6Q120.8 32.2 121.2 31Q121.8 29.8 121.8 27.9Q121.8 26 121.2 25.1Q120.8 24.2 120.8 23.1Q120.8 22 119.5 19.5Q118.2 17 115 13.8Q111.8 10.5 108.2 9.2Q104.8 8 99.9 8Q95 8 92 9.2Q89 10.5 88.1 11.2Q87.2 12 86.2 12.1Z","M11.8 208.9Q9.8 208.2 9.4 208.6Q9 209 9 212.6Q9 216.2 7.5 221.6Q6 227 6 229.4Q6 231.8 7.5 236.9Q9 242 11 244.1Q13 246.2 14.1 246.5Q15.2 246.8 15.4 245.5Q15.5 244.2 14.2 242.5Q13 240.8 11.9 238Q10.8 235.2 10.8 232.9Q10.8 230.5 12.4 227.8Q14 225 14.8 225Q15.5 225 16 226.2Q16.5 227.5 17.1 227.2Q17.8 227 18.1 224.2Q18.5 221.5 16.9 216.2Q15.2 211 14.5 210.2Q13.8 209.5 11.8 208.9Z","M183.2 209.5Q182.8 209 180.5 209.8Q178.2 210.5 176.6 214.2Q175 218 175.2 221.9Q175.5 225.8 176.4 226.1Q177.2 226.5 178.4 225.9Q179.5 225.2 180.8 226.9Q182 228.5 182 232.9Q182 237.2 179.5 241.6Q177 246 177.4 246.8Q177.8 247.5 181.2 244.2Q184.8 241 186.2 235.9Q187.8 230.8 186.8 225.9Q185.8 221 185.2 220.1Q184.8 219.2 184.8 217.6Q184.8 216 184.2 215.1Q183.8 214.2 183.8 212.1Q183.8 210 183.2 209.5Z","M61.1 392.2Q59.5 389.5 58.8 389.8Q58 390 57.5 393.1Q57 396.2 56.4 397.5Q55.8 398.8 54.5 399.9Q53.2 401 52 401Q50.8 401 49.2 403.4Q47.8 405.8 44.1 408.9Q40.5 412 40.5 412.8Q40.5 413.5 45.9 413.6Q51.2 413.8 52.1 414.2Q53 414.8 57.4 414.8Q61.8 414.8 62.5 414.2Q63.2 413.8 63.5 411.4Q63.8 409 62.8 406.6Q61.8 404.2 61.8 401.4Q61.8 398.5 62.2 396.8Q62.8 395 61.1 392.2Z","M141 391.9Q139.2 391.2 138.6 392.1Q138 393 138 394.1Q138 395.2 136 398.6Q134 402 132.5 406.5Q131 411 131.2 411.9Q131.5 412.8 132.8 413.8Q134 414.8 138.4 414.8Q142.8 414.8 143.6 414.2Q144.5 413.8 149.4 413.6Q154.2 413.5 154.2 412.8Q154.2 412 150.9 409.5Q147.5 407 145.9 404.5Q144.2 402 142.1 399.9Q140 397.8 140 397.1Q140 396.5 140.5 396.4Q141 396.2 141.8 397.4Q142.5 398.5 143 398.4Q143.5 398.2 143.6 396.1Q143.8 394 143.2 393.2Q142.8 392.5 141 391.9Z","M136.9 389.9Q136.5 389.5 135.8 389.6Q135 389.8 133.9 390.9Q132.8 392 132.1 393.2Q131.5 394.5 131.5 395.9Q131.5 397.2 132.4 398.6Q133.2 400 134.1 399.8Q135 399.5 136.1 397.5Q137.2 395.5 137.2 392.9Q137.2 390.2 136.9 389.9Z","M55.9 390.9Q55.5 390.5 53.8 391.1Q52 391.8 51.2 392.6Q50.5 393.5 50.5 396.5Q50.5 399.5 50.9 399.9Q51.2 400.2 52 400.1Q52.8 400 53.9 398.9Q55 397.8 55.6 396.5Q56.2 395.2 56.2 393.2Q56.2 391.2 55.9 390.9Z"],"Hombros":["M69.5 82.9Q69.2 81 68.5 80.2Q67.8 79.5 65.8 78.8Q63.8 78 59.9 78Q56 78 52 79.8Q48 81.5 46 83.6Q44 85.8 42 90.4Q40 95 40.1 101.8Q40.2 108.5 41.2 108.5Q42.2 108.5 42.8 107.8Q43.2 107 44.5 106.6Q45.8 106.2 48 104.1Q50.2 102 51.4 101.8Q52.5 101.5 57.6 97.9Q62.8 94.2 65.8 90.6Q68.8 87 69.2 85.9Q69.8 84.8 69.5 82.9Z","M126.8 79.1Q125.2 79.2 124.6 80.1Q124 81 124 82.4Q124 83.8 125.8 86.8Q127.5 89.8 130.2 92.5Q133 95.2 137.9 98.1Q142.8 101 144.8 102.5Q146.8 104 147.6 105.2Q148.5 106.5 150 107.5Q151.5 108.5 152 108.4Q152.5 108.2 153.1 106.5Q153.8 104.8 153.8 100.9Q153.8 97 152.8 93.5Q151.8 90 149.5 86.5Q147.2 83 145 81.5Q142.8 80 139.8 79Q136.8 78 133.4 78Q130 78 129.1 78.5Q128.2 79 126.8 79.1Z"],"Espalda alta":["M74.9 81Q71 80 70.6 80.2Q70.2 80.5 70.5 81.6Q70.8 82.8 70.4 83.4Q70 84 69.9 86.4Q69.8 88.8 68.6 90.2Q67.5 91.8 66.2 92.1Q65 92.5 62 95.1Q59 97.8 59 101.2Q59 104.8 60.2 108.2Q61.5 111.8 64.8 115.5Q68 119.2 70.5 121Q73 122.8 74.5 123.2Q76 123.8 77.9 123.8Q79.8 123.8 83.8 122Q87.8 120.2 89.2 118Q90.8 115.8 90.8 109.9Q90.8 104 90.2 103.1Q89.8 102.2 89.8 99.1Q89.8 96 88.8 92.5Q87.8 89 86.5 87.1Q85.2 85.2 82 83.6Q78.8 82 74.9 81Z","M124 84.4Q123 81 120 81Q117 81 113.5 82.2Q110 83.5 108 85.6Q106 87.8 105 90.4Q104 93 104 95.1Q104 97.2 103.5 98.1Q103 99 103 107.4Q103 115.8 105.5 118.5Q108 121.2 110.5 122.5Q113 123.8 116.9 123.8Q120.8 123.8 122.2 123Q123.8 122.2 126 120Q128.2 117.8 131 113.2Q133.8 108.8 133.8 107.1Q133.8 105.5 134.2 104.6Q134.8 103.8 134.8 100.8Q134.8 97.8 129.9 92.8Q125 87.8 124 84.4Z"],"Trapecios":["M94.9 54.4Q94 54 91.2 56Q88.5 58 88.2 59.6Q88 61.2 86.2 64.1Q84.5 67 79.1 69.9Q73.8 72.8 69.6 74.5Q65.5 76.2 65.4 76.6Q65.2 77 67.5 77.9Q69.8 78.8 72.1 78.8Q74.5 78.8 79.5 81.2Q84.5 83.8 86.1 85.4Q87.8 87 88.1 88.4Q88.5 89.8 89.6 90.5Q90.8 91.2 91.1 92.5Q91.5 93.8 92.8 95.1Q94 96.5 94 98.8Q94 101 94.5 102.5Q95 104 94.5 104.9Q94 105.8 94 107.9Q94 110 93 110.9Q92 111.8 92 114.5Q92 117.2 91 118.5Q90 119.8 89.8 120.8Q89.5 121.8 97.2 121.8Q105 121.8 104.5 120.8Q104 119.8 101.9 118.4Q99.8 117 99.8 115.5Q99.8 114 99.2 113.1Q98.8 112.2 98.8 107.4Q98.8 102.5 99.2 101.6Q99.8 100.8 99.8 99.2Q99.8 97.8 99.2 96.6Q98.8 95.5 99.8 94.2Q100.8 93 102.4 89.5Q104 86 106 84.5Q108 83 110.2 81.9Q112.5 80.8 115.6 80.4Q118.8 80 120.1 79.4Q121.5 78.8 123.2 78.8Q125 78.8 126 78.2Q127 77.8 127.2 77.1Q127.5 76.5 118.8 72.1Q110 67.8 108.5 66.2Q107 64.8 106.4 61.9Q105.8 59 104.8 57.8Q103.8 56.5 100.9 55.2Q98 54 97.5 54.4Q97 54.8 96.6 55.8Q96.2 56.8 96 55.8Q95.8 54.8 94.9 54.4Z","M103.1 92.4Q102.8 92 102 92.4Q101.2 92.8 100.4 94.1Q99.5 95.5 99.9 96.8Q100.2 98 100.2 99.6Q100.2 101.2 100.6 101.6Q101 102 101.6 101.6Q102.2 101.2 102.2 99Q102.2 96.8 102.9 96Q103.5 95.2 103.5 94Q103.5 92.8 103.1 92.4Z","M91.5 94.9Q91 94.8 90.6 95.1Q90.2 95.5 90.2 98.8Q90.2 102 90.8 102.8Q91.2 103.5 91.2 105.9Q91.2 108.2 92 108.6Q92.8 109 93.1 108.6Q93.5 108.2 93.5 107Q93.5 105.8 93.9 105.1Q94.2 104.5 93.9 102.8Q93.5 101 93.5 98.9Q93.5 96.8 92.8 95.9Q92 95 91.5 94.9Z","M100.6 102.6Q100 102.2 99.6 102.6Q99.2 103 99.2 107.4Q99.2 111.8 99.9 112.1Q100.5 112.5 100.9 112.1Q101.2 111.8 101.2 107.4Q101.2 103 100.6 102.6Z"],"Core":["M97.1 122Q89.2 122 87.6 125.2Q86 128.5 81 133.4Q76 138.2 77.1 140.4Q78.2 142.5 80.6 144.9Q83 147.2 85.5 151.9Q88 156.5 88 157.8Q88 159 89 161.1Q90 163.2 90 165.2Q90 167.2 88.9 169.5Q87.8 171.8 84.8 173.9Q81.8 176 81.4 177Q81 178 85.8 180.4Q90.5 182.8 93.4 186Q96.2 189.2 96.6 188.6Q97 188 97 160.1Q97 132.2 96.4 130.9Q95.8 129.5 96.2 128.9Q96.8 128.2 97.4 128.6Q98 129 97.9 158.8Q97.8 188.5 98 189Q98.2 189.5 98.8 189.5Q99.2 189.5 101.8 186.1Q104.2 182.8 107.9 180.8Q111.5 178.8 112.6 178.5Q113.8 178.2 114.1 177.8Q114.5 177.2 114.4 176.8Q114.2 176.2 112.6 175.5Q111 174.8 109 172.8Q107 170.8 106.4 169.1Q105.8 167.5 105.8 164.9Q105.8 162.2 106.8 158.8Q107.8 155.2 109.2 152.2Q110.8 149.2 114.5 145Q118.2 140.8 118.5 139.9Q118.8 139 114.2 134.8Q109.8 130.5 108 127.9Q106.2 125.2 105.6 123.6Q105 122 97.1 122Z"],"Tríceps":["M57.8 102Q56.8 100 54.9 100.8Q53 101.5 51.5 102.6Q50 103.8 50 105Q50 106.2 49.1 107.2Q48.2 108.2 45.2 113.9Q42.2 119.5 42.5 117.5Q42.8 115.5 44.8 112.4Q46.8 109.2 46.5 108.1Q46.2 107 45.6 107Q45 107 43 108.2Q41 109.5 38.5 113.2Q36 117 33.5 125.5Q31 134 31 138.1Q31 142.2 32 143Q33 143.8 32.6 146.1Q32.2 148.5 33 148.9Q33.8 149.2 35 151.4Q36.2 153.5 36.8 153.5Q37.2 153.5 39.2 151.1Q41.2 148.8 43.5 145.4Q45.8 142 49.8 133.4Q53.8 124.8 54.8 121.1Q55.8 117.5 57.2 116.1Q58.8 114.8 58.8 109.4Q58.8 104 57.8 102Z","M139.1 101.4Q136.8 100.2 135.9 101.6Q135 103 134.5 107.4Q134 111.8 135 112.8Q136 113.8 137.5 119.2Q139 124.8 142 131.9Q145 139 148.2 144.4Q151.5 149.8 152.6 150.4Q153.8 151 154.9 152.6Q156 154.2 156.8 154.4Q157.5 154.5 157.6 148Q157.8 141.5 157.4 140.5Q157 139.5 158.5 141.4Q160 143.2 160.8 143.4Q161.5 143.5 161.6 141.2Q161.8 139 161.2 138.1Q160.8 137.2 160.2 132.6Q159.8 128 157.8 121.5Q155.8 115 154.2 112.2Q152.8 109.5 150.8 108.2Q148.8 107 147.6 107Q146.5 107 145.9 107.9Q145.2 108.8 143.6 106.8Q142 104.8 141.8 103.6Q141.5 102.5 139.1 101.4Z"],"Dorsales":["M60.9 112.5Q60.2 112.5 60.1 113.6Q60 114.8 61.5 118.6Q63 122.5 63 123.6Q63 124.8 65 129.4Q67 134 68 135.1Q69 136.2 70.5 137Q72 137.8 73.9 137.5Q75.8 137.2 80 133Q84.2 128.8 85.9 126Q87.5 123.2 87.2 122.6Q87 122 85.1 123Q83.2 124 78.5 124Q73.8 124 73 124.4Q72.2 124.8 70.1 123.2Q68 121.8 64.8 117.1Q61.5 112.5 60.9 112.5Z","M133.8 120.9Q133.8 119.8 133.2 119Q132.8 118.2 132.8 117Q132.8 115.8 132.1 115.5Q131.5 115.2 128.6 118.5Q125.8 121.8 123.5 122.9Q121.2 124 118.4 124.5Q115.5 125 111.9 123.6Q108.2 122.2 107.8 122.4Q107.2 122.5 107.1 123.1Q107 123.8 109.2 127.2Q111.5 130.8 113.8 133Q116 135.2 118.8 136.6Q121.5 138 123.6 137.1Q125.8 136.2 126.5 135.5Q127.2 134.8 128.5 132.2Q129.8 129.8 130.4 127.4Q131 125 132.4 123.5Q133.8 122 133.8 120.9Z","M74.9 139.6Q72.5 138.2 71.4 138.8Q70.2 139.2 70.1 140Q70 140.8 71.5 144.6Q73 148.5 73 150.1Q73 151.8 74 154.6Q75 157.5 75 159.4Q75 161.2 74 163.6Q73 166 72 170.9Q71 175.8 71.5 176.2Q72 176.8 74.6 176.8Q77.2 176.8 78.2 177.1Q79.2 177.5 82.8 175.1Q86.2 172.8 86.6 171.5Q87 170.2 87.8 169.8Q88.5 169.2 89.1 168Q89.8 166.8 89.8 165.4Q89.8 164 89 162Q88.2 160 87 158.1Q85.8 156.2 85.2 154.5Q84.8 152.8 81 146.9Q77.2 141 74.9 139.6Z","M124.8 138.2Q124 138 122.5 138.8Q121 139.5 118.2 141.9Q115.5 144.2 113.9 146.2Q112.2 148.2 112 149.5Q111.8 150.8 109.9 153.9Q108 157 107 161.4Q106 165.8 107.5 168.9Q109 172 110 173.1Q111 174.2 113.5 175.5Q116 176.8 119.1 176.8Q122.2 176.8 123.5 177.2Q124.8 177.8 125.2 177.2Q125.8 176.8 125.8 175.9Q125.8 175 123.8 169.6Q121.8 164.2 121.8 158.4Q121.8 152.5 122.2 151.6Q122.8 150.8 122.8 149.1Q122.8 147.5 124.2 143.6Q125.8 139.8 125.6 139.1Q125.5 138.5 124.8 138.2Z"],"Antebrazo y agarre":["M40.9 157.5Q40.5 155.2 38.2 156.4Q36 157.5 34.4 159.1Q32.8 160.8 31.5 161.1Q30.2 161.5 28.1 167.2Q26 173 26.2 174.4Q26.5 175.8 29.9 172.8Q33.2 169.8 34.6 166.9Q36 164 38.6 161.9Q41.2 159.8 40.9 157.5Z","M32.1 145.2Q31.8 145 30.9 145.2Q30 145.5 27.8 147.8Q25.5 150 22.8 154.4Q20 158.8 18.5 162.9Q17 167 17 168.6Q17 170.2 16.5 171.1Q16 172 16 174.6Q16 177.2 15.5 178.1Q15 179 15 181.6Q15 184.2 14.5 185.1Q14 186 14 187.1Q14 188.2 13.5 189.1Q13 190 13 192.1Q13 194.2 12.5 195.1Q12 196 12.4 198.4Q12.8 200.8 12 203Q11.2 205.2 11.9 205.9Q12.5 206.5 13.1 206.1Q13.8 205.8 16.2 198.6Q18.8 191.5 20.1 189Q21.5 186.5 21.8 184.8Q22 183 22.9 181.4Q23.8 179.8 23.8 178.6Q23.8 177.5 24.8 175.6Q25.8 173.8 27.8 167.6Q29.8 161.5 30.4 160.8Q31 160 32.2 159.8Q33.5 159.5 35.6 157.8Q37.8 156 36.9 155.2Q36 154.5 35.1 152.9Q34.2 151.2 33.1 151.6Q32 152 31.9 149.8Q31.8 147.5 32.1 146.5Q32.5 145.5 32.1 145.2Z","M156.9 159.2Q156 159.5 155.6 160.4Q155.2 161.2 157.1 164.6Q159 168 162.2 172.4Q165.5 176.8 166.9 177.6Q168.2 178.5 168.5 177.8Q168.8 177 166.8 172.1Q164.8 167.2 164.1 163.9Q163.5 160.5 161.5 160.2Q159.5 160 158.6 159.5Q157.8 159 156.9 159.2Z","M161.2 145.9Q159.8 145.2 159.4 145.6Q159 146 159 149.1Q159 152.2 158.5 153.6Q158 155 157.4 155.2Q156.8 155.5 155.8 154.5Q154.8 153.5 154 153.4Q153.2 153.2 153.1 156Q153 158.8 153.4 159.2Q153.8 159.8 155.1 159.2Q156.5 158.8 158.6 159.2Q160.8 159.8 161.6 159.1Q162.5 158.5 163.1 159.2Q163.8 160 164.4 163.4Q165 166.8 166.5 170.1Q168 173.5 168.5 176.1Q169 178.8 170 180.6Q171 182.5 171 184.1Q171 185.8 173 189.1Q175 192.5 177.6 199.5Q180.2 206.5 181 206.6Q181.8 206.8 182.2 206.2Q182.8 205.8 182.8 204.9Q182.8 204 180.2 195.1Q177.8 186.2 177.8 184.1Q177.8 182 177.2 181.1Q176.8 180.2 176.8 176.6Q176.8 173 174.8 166.5Q172.8 160 170 155.5Q167.2 151 165 148.8Q162.8 146.5 161.2 145.9Z","M39.5 165Q39.2 164.2 38.6 164.4Q38 164.5 36.8 165.8Q35.5 167 29.8 174.4Q24 181.8 21.5 186.9Q19 192 18.5 194.1Q18 196.2 16 200.6Q14 205 14.4 206.4Q14.8 207.8 15.8 207.4Q16.8 207 21.9 197Q27 187 28.1 185.9Q29.2 184.8 33 178.9Q36.8 173 38.2 169.4Q39.8 165.8 39.5 165Z","M154 164.4Q153.2 164.2 153.1 165.5Q153 166.8 155 170.9Q157 175 163.4 184.5Q169.8 194 172.9 200.5Q176 207 177.1 207.8Q178.2 208.5 179 207.2Q179.8 206 176.2 197.4Q172.8 188.8 169.5 183.4Q166.2 178 164.6 176.4Q163 174.8 160.6 171.4Q158.2 168 156.5 166.2Q154.8 164.5 154 164.4Z"],"Glúteos":["M67.5 183.5Q67 185.2 67.9 185.5Q68.8 185.8 72.1 183.8Q75.5 181.8 76.6 181.8Q77.8 181.8 78.2 180.9Q78.8 180 78.2 179.5Q77.8 179 74.4 179Q71 179 69.5 180.4Q68 181.8 67.5 183.5Z","M135.4 198.9Q135.5 198.2 134.9 197.9Q134.2 197.5 134.4 196.4Q134.5 195.2 133.9 194.9Q133.2 194.5 133.4 193.5Q133.5 192.5 133.1 191.6Q132.8 190.8 129.2 187.6Q125.8 184.5 126.2 183.6Q126.8 182.8 126 181.4Q125.2 180 124.5 179.5Q123.8 179 120.4 179Q117 179 116 180Q115 181 113.8 180.6Q112.5 180.2 108.5 182.8Q104.5 185.2 104.2 185.8Q104 186.2 104.8 186.8Q105.5 187.2 105.2 188.2Q105 189.2 102.9 191.9Q100.8 194.5 100 194.9Q99.2 195.2 98.9 196.4Q98.5 197.5 97.8 197.1Q97 196.8 95.1 192.4Q93.2 188 91.5 186.2Q89.8 184.5 87.2 183.2Q84.8 182 82.8 182Q80.8 182 80 182.5Q79.2 183 77.6 183Q76 183 70.6 185.8Q65.2 188.5 63.1 193.8Q61 199 61 203.4Q61 207.8 62.5 211.4Q64 215 65.4 216.9Q66.8 218.8 67.6 218.9Q68.5 219 69.2 220.1Q70 221.2 72.5 222.5Q75 223.8 78.4 224.2Q81.8 224.8 85.2 223.5Q88.8 222.2 91.2 220.1Q93.8 218 95.2 215Q96.8 212 97.1 206.2Q97.5 200.5 97.6 205.5Q97.8 210.5 98.8 211.4Q99.8 212.2 101.1 215.5Q102.5 218.8 104.8 220.5Q107 222.2 108.8 222.9Q110.5 223.5 111.5 223.1Q112.5 222.8 115.4 222.8Q118.2 222.8 119.5 223.2Q120.8 223.8 124.2 222Q127.8 220.2 128.4 218.6Q129 217 130.8 215.6Q132.5 214.2 134 210.8Q135.5 207.2 135.1 205.1Q134.8 203 133.9 201.8Q133 200.5 134.1 200Q135.2 199.5 135.4 198.9Z"],"Isquiosurales":["M135.5 217.5Q135.2 215.2 134.8 215.4Q134.2 215.5 132.1 218.1Q130 220.8 130.5 222.1Q131 223.5 131 226.6Q131 229.8 131.4 230.4Q131.8 231 131.4 232Q131 233 131.2 235.2Q131.5 237.5 132.1 237.1Q132.8 236.8 133.2 233.1Q133.8 229.5 134.2 228.6Q134.8 227.8 134.8 224.6Q134.8 221.5 135.2 220.6Q135.8 219.8 135.5 217.5Z","M62.8 220Q61.8 220 61.4 220.4Q61 220.8 61 223.2Q61 225.8 61.5 226.6Q62 227.5 62 229.1Q62 230.8 62.4 231.2Q62.8 231.8 63.6 231.9Q64.5 232 65.2 233.2Q66 234.5 66 235.2Q66 236 65.1 236.6Q64.2 237.2 64.1 238Q64 238.8 64.5 239.6Q65 240.5 65 242.6Q65 244.8 66 247.6Q67 250.5 67 253.1Q67 255.8 67.5 256.6Q68 257.5 68.5 260.6Q69 263.8 70.1 266.1Q71.2 268.5 71.9 268.8Q72.5 269 73 269.9Q73.5 270.8 72.8 271.9Q72 273 72 274.4Q72 275.8 72.6 277.1Q73.2 278.5 73.8 278.5Q74.2 278.5 75 276Q75.8 273.5 78.2 268.6Q80.8 263.8 82.2 258.6Q83.8 253.5 84.8 251.6Q85.8 249.8 85.8 248.6Q85.8 247.5 86.8 244.6Q87.8 241.8 87.2 240.5Q86.8 239.2 86.8 237.6Q86.8 236 85.8 233.6Q84.8 231.2 84.8 230.1Q84.8 229 84.1 228.1Q83.5 227.2 82.6 227.1Q81.8 227 81 227.5Q80.2 228 79.4 228Q78.5 228 72.8 225.4Q67 222.8 65.4 221.4Q63.8 220 62.8 220Z","M128.8 222.9Q127.5 222.8 123.4 224.9Q119.2 227 117.6 227Q116 227 115.1 227.5Q114.2 228 112.8 227.8Q111.2 227.5 111.1 229.4Q111 231.2 110.5 232.1Q110 233 110 239.9Q110 246.8 112.5 254.8Q115 262.8 117.1 267.5Q119.2 272.2 119.9 272.4Q120.5 272.5 120.9 271.8Q121.2 271 122.8 270.8Q124.2 270.5 124.6 269.8Q125 269 125.8 268.6Q126.5 268.2 126.8 272Q127 275.8 127.6 277.1Q128.2 278.5 128.8 278.5Q129.2 278.5 130 276.1Q130.8 273.8 130.8 270.4Q130.8 267 130.2 266.1Q129.8 265.2 129.8 263.1Q129.8 261 129.2 260.1Q128.8 259.2 128.8 256.9Q128.8 254.5 129.8 252.1Q130.8 249.8 131.8 245.2Q132.8 240.8 131.8 239.9Q130.8 239 130.8 231.5Q130.8 224 130.4 223.5Q130 223 128.8 222.9Z","M139.5 207.1Q138.2 204.2 137.6 204.5Q137 204.8 137 206.5Q137 208.2 136.6 208.9Q136.2 209.5 136.6 210.5Q137 211.5 137 217.4Q137 223.2 136.5 224.1Q136 225 136 227.1Q136 229.2 135.5 230.1Q135 231 135 232.6Q135 234.2 134 236.6Q133 239 133 240.6Q133 242.2 132.5 243.1Q132 244 131.5 247.1Q131 250.2 130 252.6Q129 255 129.5 259.9Q130 264.8 130.5 265.6Q131 266.5 131 270.4Q131 274.2 130.6 275.2Q130.2 276.2 131.8 277.9Q133.2 279.5 134.2 279.8Q135.2 280 136.9 278.8Q138.5 277.5 138.4 275.9Q138.2 274.2 139.5 273Q140.8 271.8 140.8 270.1Q140.8 268.5 141.8 265.1Q142.8 261.8 142.8 259.6Q142.8 257.5 143.2 256.6Q143.8 255.8 143.8 240.4Q143.8 225 143.2 224.1Q142.8 223.2 141.8 216.6Q140.8 210 139.5 207.1Z","M59 206.6Q58.2 206.2 57.6 207.1Q57 208 56.5 211.6Q56 215.2 55.5 216.1Q55 217 55 218.6Q55 220.2 54.5 221.1Q54 222 53.5 229.6Q53 237.2 52.5 238.1Q52 239 52.5 240.8Q53 242.5 53 249.6Q53 256.8 53.5 257.6Q54 258.5 54 260.6Q54 262.8 54.5 263.6Q55 264.5 55.5 268.6Q56 272.8 57 275.6Q58 278.5 58 280.1Q58 281.8 58.8 282.8Q59.5 283.8 60.9 284.2Q62.2 284.8 62.9 285.6Q63.5 286.5 64.8 286.6Q66 286.8 66.4 286.2Q66.8 285.8 66.5 284Q66.2 282.2 67.2 281.5Q68.2 280.8 68.5 279.8Q68.8 278.8 69.4 278.5Q70 278.2 71.1 278.9Q72.2 279.5 72.5 278.8Q72.8 278 72.2 277.1Q71.8 276.2 71.8 274.1Q71.8 272 71.2 271.1Q70.8 270.2 70.8 269.1Q70.8 268 69.8 266.1Q68.8 264.2 68.8 263.1Q68.8 262 67.8 259.1Q66.8 256.2 66.8 253.6Q66.8 251 65.8 248.1Q64.8 245.2 64.8 243.1Q64.8 241 64.2 240.1Q63.8 239.2 63.8 238.1Q63.8 237 62.8 234.1Q61.8 231.2 61.8 229.6Q61.8 228 61.2 227.1Q60.8 226.2 60.2 216.6Q59.8 207 59 206.6Z","M91.4 238.6Q91 238.2 89.5 239.1Q88 240 87 245.1Q86 250.2 85 252.1Q84 254 82.5 259.1Q81 264.2 78.5 269.1Q76 274 74.5 278.5Q73 283 73.5 284.2Q74 285.5 74 288.6Q74 291.8 75.4 295.8Q76.8 299.8 77.4 299.8Q78 299.8 78.4 299.2Q78.8 298.8 79.2 295.1Q79.8 291.5 80.2 290.6Q80.8 289.8 82.2 282.6Q83.8 275.5 85.2 271.6Q86.8 267.8 86.8 266.6Q86.8 265.5 88.2 260.6Q89.8 255.8 90.2 251.1Q90.8 246.5 91.2 245.6Q91.8 244.8 91.8 241.9Q91.8 239 91.4 238.6Z","M108.6 236.2Q107.5 235.8 106.5 236.4Q105.5 237 104.8 239Q104 241 104.5 245.4Q105 249.8 105.5 250.6Q106 251.5 106.5 255.6Q107 259.8 108.5 264.1Q110 268.5 111 273.6Q112 278.8 114 284.6Q116 290.5 116 292.6Q116 294.8 116.5 295.6Q117 296.5 117 297.6Q117 298.8 117.6 299.1Q118.2 299.5 119 298.6Q119.8 297.8 120.8 294.8Q121.8 291.8 121.8 288.1Q121.8 284.5 122.6 282.4Q123.5 280.2 122.9 280Q122.2 279.8 118.5 271.5Q114.8 263.2 112.2 255.2Q109.8 247.2 109.8 242Q109.8 236.8 108.6 236.2Z","M131.4 279Q130.8 279 130.1 279.5Q129.5 280 129.2 280.9Q129 281.8 131.8 287.6Q134.5 293.5 135 293.5Q135.5 293.5 136.1 292.6Q136.8 291.8 136.8 286.8Q136.8 281.8 136.4 281.4Q136 281 134.6 280.9Q133.2 280.8 132.6 279.9Q132 279 131.4 279Z","M70.8 279.6Q70.2 279.2 69.5 279.8Q68.8 280.2 68 283.5Q67.2 286.8 66 288.6Q64.8 290.5 61.9 296.6Q59 302.8 59 304.2Q59 305.8 67.4 305.8Q75.8 305.8 76.6 303.8Q77.5 301.8 76.8 300.8Q76 299.8 75.4 298.1Q74.8 296.5 74.4 293.2Q74 290 73.4 288.6Q72.8 287.2 72.8 285.5Q72.8 283.8 72 281.9Q71.2 280 70.8 279.6Z","M125.8 279.2Q125 279 124.4 280.1Q123.8 281.2 123.4 285.4Q123 289.5 121.6 293.6Q120.2 297.8 119.1 299.8Q118 301.8 118.9 303.8Q119.8 305.8 128.8 305.8Q137.8 305.8 137.8 304.8Q137.8 303.8 137 301.8Q136.2 299.8 135 298.1Q133.8 296.5 131.2 291.5Q128.8 286.5 127.6 283Q126.5 279.5 125.8 279.2Z","M61.1 285Q60.2 284.8 59.9 285.1Q59.5 285.5 59.5 290.5Q59.5 295.5 60.4 295.9Q61.2 296.2 63.2 292.1Q65.2 288 63.6 286.6Q62 285.2 61.1 285Z","M126 273.2Q125.5 272.5 125 272.5Q124.5 272.5 124 273Q123.5 273.5 123.5 275.2Q123.5 277 123.1 277.5Q122.8 278 123 278.6Q123.2 279.2 124.9 279Q126.5 278.8 126.9 278.4Q127.2 278 126.9 276Q126.5 274 126 273.2Z"],"Aductores":["M91.4 225.4Q91 225 89 225.5Q87 226 86 227Q85 228 86 233Q87 238 87.4 238.4Q87.8 238.8 89.8 237.8Q91.8 236.8 91.8 231.2Q91.8 225.8 91.4 225.4Z","M107.8 225.8Q105.8 225 104.9 225.4Q104 225.8 104.1 231.1Q104.2 236.5 105 236.4Q105.8 236.2 108.2 233Q110.8 229.8 110.8 228.9Q110.8 228 110.2 227.2Q109.8 226.5 107.8 225.8Z"],"Gemelos y tobillo":["M59.9 311.1Q59 309.2 57.8 310.1Q56.5 311 53 317Q49.5 323 47.2 329.5Q45 336 45 341.4Q45 346.8 45.5 347.6Q46 348.5 46 349.6Q46 350.8 47 352.2Q48 353.8 49.4 353.5Q50.8 353.2 52 351.5Q53.2 349.8 56 343.2Q58.8 336.8 58.8 335.1Q58.8 333.5 59.8 330.1Q60.8 326.8 60.8 319.9Q60.8 313 59.9 311.1Z","M70.8 309.4Q69.8 309 68.4 311.5Q67 314 67 315.6Q67 317.2 66 319.6Q65 322 65 323.6Q65 325.2 64.5 326.1Q64 327 64 333.9Q64 340.8 66 346.9Q68 353 68.6 353.8Q69.2 354.5 70.1 354.6Q71 354.8 71.9 353.9Q72.8 353 73.8 350.9Q74.8 348.8 75.8 345.2Q76.8 341.8 76.8 339.6Q76.8 337.5 77.1 336.5Q77.5 335.5 77.1 334.9Q76.8 334.2 76.8 331.1Q76.8 328 75.2 322.6Q73.8 317.2 73.8 315.1Q73.8 313 72.8 311.4Q71.8 309.8 70.8 309.4Z","M126 308.5Q124.8 308 122.9 312.5Q121 317 121 318.6Q121 320.2 120 323.1Q119 326 119 328.1Q119 330.2 118.5 331.1Q118 332 118 335.4Q118 338.8 120 345.4Q122 352 123.1 353.8Q124.2 355.5 125.1 355.6Q126 355.8 126.6 355.2Q127.2 354.8 129 350.8Q130.8 346.8 130.8 345.1Q130.8 343.5 131.2 342.6Q131.8 341.8 131.8 337.6Q131.8 333.5 132.1 332.5Q132.5 331.5 132.1 330.9Q131.8 330.2 131.8 327.1Q131.8 324 131.2 323.1Q130.8 322.2 130.2 318.6Q129.8 315 128.5 312Q127.2 309 126 308.5Z","M137.4 308.6Q136.5 308.2 136.2 318.5Q136 328.8 137 331.6Q138 334.5 138 336.1Q138 337.8 141 344.9Q144 352 144.5 352.6Q145 353.2 146.5 353.9Q148 354.5 148.9 352.6Q149.8 350.8 149.8 342.4Q149.8 334 147.8 328.5Q145.8 323 143.2 317.9Q140.8 312.8 139.5 310.9Q138.2 309 137.4 308.6Z","M74.8 307.9Q75.5 306 67.4 306Q59.2 306 60.1 306.9Q61 307.8 60.6 309Q60.2 310.2 60.6 311.2Q61 312.2 61 319.8Q61 327.2 60.4 328.8Q59.8 330.2 59.4 333.9Q59 337.5 57.6 341.1Q56.2 344.8 54.1 348.6Q52 352.5 50.8 353.6Q49.5 354.8 48.6 354.5Q47.8 354.2 47.4 354.6Q47 355 47.4 357.9Q47.8 360.8 48.5 362.8Q49.2 364.8 49.6 368.8Q50 372.8 50.5 373.6Q51 374.5 51 377.1Q51 379.8 51.5 380.6Q52 381.5 52 385.1Q52 388.8 52.4 389.1Q52.8 389.5 54.1 388.5Q55.5 387.5 56.6 385.2Q57.8 383 58 380.5Q58.2 378 58.6 382Q59 386 59.8 387.4Q60.5 388.8 61.5 389Q62.5 389.2 62.6 385.9Q62.8 382.5 63.4 381.2Q64 380 64.9 375.1Q65.8 370.2 68.1 363.9Q70.5 357.5 70.4 356.8Q70.2 356 68.1 353.4Q66 350.8 65.9 348.2Q65.8 345.8 64.8 343.6Q63.8 341.5 63.8 334Q63.8 326.5 64.2 325.6Q64.8 324.8 65 321.5Q65.2 318.2 66 317.5Q66.8 316.8 66.4 315.4Q66 314 67 311Q68 308 69.2 307.1Q70.5 306.2 71.1 307.5Q71.8 308.8 72.9 309.2Q74 309.8 74.8 307.9Z","M128.6 306Q119.8 306 120.5 307.8Q121.2 309.5 122 309.4Q122.8 309.2 124 308.1Q125.2 307 126.5 308Q127.8 309 128.9 311.6Q130 314.2 130 315.5Q130 316.8 131 318.6Q132 320.5 131.9 321.6Q131.8 322.8 132.4 324Q133 325.2 132.5 327Q132 328.8 132.5 330.5Q133 332.2 132.5 333.1Q132 334 132 338.1Q132 342.2 131.5 343.1Q131 344 131 345.8Q131 347.5 129 351.9Q127 356.2 126.1 357.2Q125.2 358.2 127.1 363.8Q129 369.2 129 371.1Q129 373 130 375.1Q131 377.2 131.5 381.6Q132 386 132.5 387Q133 388 133.6 388.2Q134.2 388.5 135 387.8Q135.8 387 136.6 384.6Q137.5 382.2 137.8 383.6Q138 385 139.1 386.8Q140.2 388.5 141.4 389Q142.5 389.5 143.1 388.6Q143.8 387.8 143.8 382.1Q143.8 376.5 144.2 375.6Q144.8 374.8 144.8 373.1Q144.8 371.5 145.2 370.6Q145.8 369.8 145.8 368Q145.8 366.2 146.8 363.1Q147.8 360 147.8 358Q147.8 356 145.8 354.2Q143.8 352.5 142.2 349.5Q140.8 346.5 139.2 342.5Q137.8 338.5 137.8 336.6Q137.8 334.8 136.8 332.1Q135.8 329.5 135.8 322.2Q135.8 315 135.2 314.1Q134.8 313.2 134.8 311.8Q134.8 310.2 135.4 308.8Q136 307.2 136.8 306.6Q137.5 306 128.6 306Z"]},"knees":[]}}};

const BODY_NEUTRAL = '#4B5361';

function thumbSvg(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  const prim = cfg.all ? null : new Set(ex.muscle_group === 'Cadera' ? ['Cadera'] : rankGroupsOf(ex));
  const sec = new Set();
  if (!cfg.all) (ex.other_muscles || []).forEach((n) => expandMuscle(n).forEach((m) => { if (!prim.has(m)) sec.add(m); }));
  const V = BODY.M[thumbViewOf(ex)];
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
    const isSide = thumbViewOf(ex) === 'side';
    const sz = isSide ? Math.max(Math.max(w, h) * 2.3, 120) : Math.max(Math.max(w, h) * 1.9, 260);
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    vb = `${cx - sz / 2} ${cy - sz / 2} ${sz} ${sz}`;
  }
  return `<svg class="tsvg" viewBox="${vb}" aria-hidden="true">${paths}${knees}</svg>`;
}

function viewInfo(ex) {
  const cfg = THUMB[ex.muscle_group] || THUMB['Cuerpo completo'];
  if (cfg.zones === 'all') return { cls: '', label: 'Cuerpo entero' };
  const v = thumbViewOf(ex);
  return v === 'side' ? { cls: 'side', label: 'Vista lateral' } : v === 'back' ? { cls: 'back', label: 'Vista trasera' } : { cls: 'front', label: 'Vista frontal' };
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
      if (g === '_' || !ELITE[g]) return `<g fill="${BODY_NEUTRAL}" stroke="${BODY_NEUTRAL}" stroke-width="1.3" stroke-linejoin="round">${ps}</g>`;
      return `<g class="mz" data-g="${esc(g)}" fill="${color(g)}" stroke="${color(g)}" stroke-width="1.3" stroke-linejoin="round">${ps}</g>`;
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
