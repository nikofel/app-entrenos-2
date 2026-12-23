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

const BODY = {"M":{"front":{"w":209,"h":460,"groups":{"Aductores":["M126.9 231.1Q126.5 230.8 125.4 230.9Q124.2 231 121.9 234.4Q119.5 237.8 116.5 243.8Q113.5 249.8 111.5 251.4Q109.5 253 110.5 259.4Q111.5 265.8 112.5 268.8Q113.5 271.8 113.5 272.5Q113.5 273.2 114 274.2Q114.5 275.2 114.6 276.4Q114.8 277.5 115.5 278.6Q116.2 279.8 124.4 279.6Q132.5 279.5 132.4 278.5Q132.2 277.5 131.1 275.2Q130 273 127.5 265.5Q125 258 125.1 253.6Q125.2 249.2 125.5 248.6Q125.8 248 125.5 245Q125.2 242 126.2 236.8Q127.2 231.5 126.9 231.1Z","M82.5 229.6Q81.5 229.5 81.1 229.9Q80.8 230.2 80.8 231.2Q80.8 232.2 81.4 234.1Q82 236 82 237.2Q82 238.5 82.5 240.4Q83 242.2 83.2 250.9Q83.5 259.5 83.4 260.5Q83.2 261.5 82.5 262.4Q81.8 263.2 79.9 267.6Q78 272 77.1 275.6Q76.2 279.2 76.5 279.5Q76.8 279.8 84.2 279.8Q91.8 279.8 94 271.6Q96.2 263.5 96.4 261.6Q96.5 259.8 96.9 258.9Q97.2 258 97.2 256.5Q97.2 255 97.8 253.4Q98.2 251.8 96.4 250.1Q94.5 248.5 91 241.5Q87.5 234.5 86.2 232.6Q85 230.8 84.2 230.2Q83.5 229.8 82.5 229.6Z"],"Antebrazo y agarre":["M24.4 154.6Q23.5 154.2 22.6 154.4Q21.8 154.5 18.2 159.8Q14.8 165 12.6 170.5Q10.5 176 10.5 177Q10.5 178 10 179.5Q9.5 181 9.4 190.6Q9.2 200.2 8.9 202.6Q8.5 205 8.4 209.6Q8.2 214.2 7.6 218.1Q7 222 10 222.4Q13 222.8 14.4 223.5Q15.8 224.2 16.4 224.1Q17 224 18.8 218.9Q20.5 213.8 22 210.4Q23.5 207 29.9 196.4Q36.2 185.8 37.8 181.5Q39.2 177.2 39.8 173.8Q40.2 170.2 40.2 165.8Q40.2 161.2 39.9 160.8Q39.5 160.2 38.6 160.4Q37.8 160.5 36.9 161Q36 161.5 35.4 162.1Q34.8 162.8 34 164.4Q33.2 166 31.9 167.2Q30.5 168.5 29.4 168.4Q28.2 168.2 27.6 167.4Q27 166.5 27 165Q27 163.5 27.6 161.4Q28.2 159.2 28 157.8Q27.8 156.2 27.1 155.5Q26.5 154.8 25.9 154.9Q25.2 155 24.4 154.6Z","M184.6 153.5Q184 153.5 183.4 154.4Q182.8 155.2 182.1 157Q181.5 158.8 181.6 160.2Q181.8 161.8 181.4 162.8Q181 163.8 180.9 165.6Q180.8 167.5 180.4 168Q180 168.5 179.1 168.2Q178.2 168 174.8 164.6Q171.2 161.2 170.5 160.9Q169.8 160.5 169.1 160.9Q168.5 161.2 168.5 166.1Q168.5 171 169.5 176.1Q170.5 181.2 173.1 186.6Q175.8 192 181 200.4Q186.2 208.8 188.4 213.4Q190.5 218 191.1 220.6Q191.8 223.2 192.4 223.6Q193 224 195.1 223.4Q197.2 222.8 199.9 222.6Q202.5 222.5 202.5 221.6Q202.5 220.8 201.9 218.6Q201.2 216.5 201.2 214.8Q201.2 213 200.8 210.9Q200.2 208.8 199.8 201.5Q199.2 194.2 199.2 189Q199.2 183.8 198.8 182Q198.2 180.2 198.2 179Q198.2 177.8 197.1 174.2Q196 170.8 194 166.8Q192 162.8 188.6 158.1Q185.2 153.5 184.6 153.5Z"],"Bíceps":["M156.4 105.4Q155.8 105.2 154.6 107.9Q153.5 110.5 153.5 117Q153.5 123.5 154 124.9Q154.5 126.2 155 129.4Q155.5 132.5 156.6 135.8Q157.8 139 159.8 143.4Q161.8 147.8 165 152.4Q168.2 157 168.8 158.5Q169.2 160 170.6 160.8Q172 161.5 175.1 164.6Q178.2 167.8 179 168Q179.8 168.2 180.1 167.9Q180.5 167.5 180.6 165.6Q180.8 163.8 181.1 162.8Q181.5 161.8 181.4 160.2Q181.2 158.8 182.1 156.5Q183 154.2 184.1 153.2Q185.2 152.2 185.2 150.5Q185.2 148.8 184.8 145.9Q184.2 143 184.2 140.2Q184.2 137.5 183.8 135.9Q183.2 134.2 183.2 133Q183.2 131.8 182.1 128Q181 124.2 179.5 120.8Q178 117.2 176.8 115.1Q175.5 113 175.1 113Q174.8 113 174.6 113.4Q174.5 113.8 175.1 114.4Q175.8 115 175.8 115.4Q175.8 115.8 175.2 116.2Q174.8 116.8 174.2 116.8Q173.8 116.8 171.8 115.4Q169.8 114 167.9 113.2Q166 112.5 163.8 110.5Q161.5 108.5 159.2 107Q157 105.5 156.4 105.4Z","M53.4 106.1Q52.5 104.5 49.4 106.5Q46.2 108.5 44.6 110Q43 111.5 40.1 116.8Q37.2 122 35.4 126.2Q33.5 130.5 31.9 136Q30.2 141.5 29.9 144.4Q29.5 147.2 28.5 149.5Q27.5 151.8 27.5 153.5Q27.5 155.2 27.9 156.4Q28.2 157.5 30.5 159.8Q32.8 162 33.6 162.1Q34.5 162.2 36.9 161Q39.2 159.8 39.8 158.5Q40.2 157.2 41.8 155.2Q43.2 153.2 44.6 150.8Q46 148.2 48.6 142Q51.2 135.8 52.2 132.4Q53.2 129 54.1 124.6Q55 120.2 55 115.5Q55 110.8 54.6 109.2Q54.2 107.8 53.4 106.1Z"],"Cadera":["M144.8 209.5Q144.8 209 143 203.8Q141.2 198.5 140 195.9Q138.8 193.2 138.2 193.2Q137.8 193.2 137 193.8Q136.2 194.2 135.9 195.6Q135.5 197 133.6 199.1Q131.8 201.2 130.9 201.2Q130 201.2 128.9 200.8Q127.8 200.2 127 200.6Q126.2 201 123.4 200.9Q120.5 200.8 116.8 202Q113 203.2 109.9 203.4Q106.8 203.5 105.6 203.2Q104.5 203 103.4 203.2Q102.2 203.5 99 203.4Q95.8 203.2 93.2 202.4Q90.8 201.5 89.4 200.6Q88 199.8 87 199.9Q86 200 83.8 199.2Q81.5 198.5 79.2 198.4Q77 198.2 73.5 196Q70 193.8 69.5 193.8Q69 193.8 67.2 198.1Q65.5 202.5 64.5 206.1Q63.5 209.8 63.9 210.1Q64.2 210.5 67.1 210.8Q70 211 72.1 213.1Q74.2 215.2 75.9 217.9Q77.5 220.5 77.5 221.1Q77.5 221.8 78.9 225.2Q80.2 228.8 81.9 229.1Q83.5 229.5 84.4 230.1Q85.2 230.8 86.5 232.6Q87.8 234.5 91.2 241.5Q94.8 248.5 95.6 249.2Q96.5 250 97.1 250.2Q97.8 250.5 98.1 250Q98.5 249.5 98.9 247.9Q99.2 246.2 99.4 242.4Q99.5 238.5 99.8 238.2Q100 238 103.8 238.2Q107.5 238.5 107.9 239Q108.2 239.5 108.1 240.5Q108 241.5 108.6 246.5Q109.2 251.5 109.8 251.8Q110.2 252 111.8 250.9Q113.2 249.8 114.8 246.4Q116.2 243 120.4 236.8Q124.5 230.5 125.9 230.5Q127.2 230.5 127.5 230.2Q127.8 230 128.9 226.4Q130 222.8 132.4 218.6Q134.8 214.5 136.9 212.6Q139 210.8 141.5 210.6Q144 210.5 144.4 210.2Q144.8 210 144.8 209.5Z"],"Core":["M148.4 122Q148 120.2 147.8 120Q147.5 119.8 147 119.9Q146.5 120 143.1 122.4Q139.8 124.8 138.6 125.2Q137.5 125.8 132.4 127Q127.2 128.2 126.1 127.9Q125 127.5 122.8 127.5Q120.5 127.5 118.4 126.6Q116.2 125.8 114.6 125.6Q113 125.5 110.1 123.8Q107.2 122 105.4 121.2Q103.5 120.5 102.6 120.8Q101.8 121 100 122.4Q98.2 123.8 96.2 124.6Q94.2 125.5 91.8 125.8Q89.2 126 87.9 126.8Q86.5 127.5 84.1 127.6Q81.8 127.8 81 128.2Q80.2 128.8 78.9 128.1Q77.5 127.5 74 126.6Q70.5 125.8 68.6 124.9Q66.8 124 65.2 124Q63.8 124 62.5 123.2Q61.2 122.5 60 122.9Q58.8 123.2 58.1 124.9Q57.5 126.5 57 127Q56.5 127.5 56.5 128.5Q56.5 129.5 57.9 133.2Q59.2 137 60.5 139.5Q61.8 142 64.1 145.4Q66.5 148.8 67.9 153Q69.2 157.2 70.2 161.8Q71.2 166.2 71.2 169.5Q71.2 172.8 70.4 176.4Q69.5 180 69.2 182.4Q69 184.8 69.2 188.9Q69.5 193 73.2 195.5Q77 198 79.2 198.1Q81.5 198.2 83.8 199Q86 199.8 87 199.6Q88 199.5 91 201Q94 202.5 97.5 202.9Q101 203.2 102.2 202.9Q103.5 202.5 104.6 202.9Q105.8 203.2 109.4 203.1Q113 203 114 202.5Q115 202 116.8 201.8Q118.5 201.5 119.4 201Q120.2 200.5 123 200.6Q125.8 200.8 126.5 200.2Q127.2 199.8 128.5 198Q129.8 196.2 133.9 194.6Q138 193 138.2 192.8Q138.5 192.5 138.5 191.4Q138.5 190.2 138.9 189.1Q139.2 188 139.2 185.6Q139.2 183.2 138.2 179.8Q137.2 176.2 137.2 174.9Q137.2 173.5 136.9 172.6Q136.5 171.8 136.5 169.4Q136.5 167 136.9 165.8Q137.2 164.5 137.2 163.4Q137.2 162.2 139.4 155.1Q141.5 148 143.2 145.8Q145 143.5 146.5 140.9Q148 138.2 149.6 134.4Q151.2 130.5 151 130Q150.8 129.5 149 129.2Q147.2 129 146.9 128.5Q146.5 128 147.6 125.9Q148.8 123.8 148.4 122Z"],"Cuádriceps":["M66.5 211Q63.2 210.8 60.9 216.8Q58.5 222.8 56.5 230Q54.5 237.2 53.5 242.1Q52.5 247 52.5 248.8Q52.5 250.5 51.9 253.6Q51.2 256.8 51.2 258.9Q51.2 261 50.9 263Q50.5 265 50.5 270.8Q50.5 276.5 50.9 277.9Q51.2 279.2 51.4 282.1Q51.5 285 54.1 296.5Q56.8 308 56.6 312.4Q56.5 316.8 56 318.4Q55.5 320 55.4 323.4Q55.2 326.8 54.9 328.4Q54.5 330 53.6 331.4Q52.8 332.8 52.8 333.2Q52.8 333.8 53.8 334.4Q54.8 335 64.1 335Q73.5 335 74.2 334.5Q75 334 75.2 332.8Q75.5 331.5 77.4 328Q79.2 324.5 80.2 321.9Q81.2 319.2 82.2 315.1Q83.2 311 83.2 309.9Q83.2 308.8 84.8 304.6Q86.2 300.5 87.2 295.6Q88.2 290.8 89.8 286.5Q91.2 282.2 91.2 281.2Q91.2 280.2 83.9 280.1Q76.5 280 76.2 279.8Q76 279.5 76.9 275.8Q77.8 272 79 268.9Q80.2 265.8 81.6 263.6Q83 261.5 83.1 256Q83.2 250.5 83 246.4Q82.8 242.2 82.2 240.4Q81.8 238.5 81.8 237.2Q81.8 236 81.1 234.1Q80.5 232.2 80.5 231Q80.5 229.8 79 226.1Q77.5 222.5 77.4 221.5Q77.2 220.5 75.6 217.9Q74 215.2 71.9 213.2Q69.8 211.2 66.5 211Z","M143.9 210.6Q142.8 210.5 140.9 210.8Q139 211 137 212.8Q135 214.5 133 217.9Q131 221.2 129.2 226.1Q127.5 231 127.2 233.6Q127 236.2 126.2 239.1Q125.5 242 125.8 245Q126 248 125.8 248.6Q125.5 249.2 125.4 253.6Q125.2 258 127.8 265.5Q130.2 273 131.6 276.2Q133 279.5 132.8 279.8Q132.5 280 124.4 280Q116.2 280 116 280.2Q115.8 280.5 118.5 288.9Q121.2 297.2 122.4 301.9Q123.5 306.5 124 307.5Q124.5 308.5 125.5 313.6Q126.5 318.8 127.5 321.5Q128.5 324.2 130.9 328.6Q133.2 333 133.2 333.9Q133.2 334.8 133.6 335.1Q134 335.5 135 335.1Q136 334.8 146 334.6Q156 334.5 154.6 331.8Q153.2 329 153.2 326.9Q153.2 324.8 152.9 323.6Q152.5 322.5 152.4 319.6Q152.2 316.8 151.9 315.5Q151.5 314.2 151.5 311.1Q151.5 308 151.9 305.8Q152.2 303.5 153.8 298.2Q155.2 293 155.9 288.6Q156.5 284.2 156.9 283.2Q157.2 282.2 157.6 274.1Q158 266 157.6 263.2Q157.2 260.5 157.2 257.8Q157.2 255 156.9 253.8Q156.5 252.5 156.4 250Q156.2 247.5 155.8 245.9Q155.2 244.2 155.2 243.2Q155.2 242.2 152.8 232.9Q150.2 223.5 148.1 217.9Q146 212.2 145.5 211.5Q145 210.8 143.9 210.6Z"],"Gemelos y tobillo":["M146 335Q136.2 335 134.9 335.5Q133.5 336 133.1 336.5Q132.8 337 132.6 338.9Q132.5 340.8 131.5 345Q130.5 349.2 130.1 354.1Q129.8 359 130.1 360.6Q130.5 362.2 130.5 364.1Q130.5 366 131 367.9Q131.5 369.8 133.6 375.2Q135.8 380.8 137.5 383.9Q139.2 387 141.4 393.8Q143.5 400.5 143.5 401.2Q143.5 402 144.5 404.8Q145.5 407.5 145.5 408.4Q145.5 409.2 146.5 413Q147.5 416.8 147.6 420.6Q147.8 424.5 149.4 424.2Q151 424 152.1 422.8Q153.2 421.5 154.1 421Q155 420.5 156.4 421.2Q157.8 422 159.1 422.2Q160.5 422.5 160.9 422.1Q161.2 421.8 161.2 416.6Q161.2 411.5 161.6 410.5Q162 409.5 162.1 406.9Q162.2 404.2 162.8 402.4Q163.2 400.5 163.2 398.6Q163.2 396.8 163.8 395Q164.2 393.2 164.4 391.1Q164.5 389 164.9 388.1Q165.2 387.2 165.2 385.6Q165.2 384 165.8 382.2Q166.2 380.5 166.2 378.6Q166.2 376.8 166.6 374.8Q167 372.8 167.1 369.2Q167.2 365.8 166.2 360.1Q165.2 354.5 163.8 350.2Q162.2 346 159.5 340.8Q156.8 335.5 156.2 335.2Q155.8 335 146 335Z","M74.4 335.1Q74 335 73.5 335.2Q73 335.5 72.1 335.2Q71.2 335 62.9 335.1Q54.5 335.2 53.8 334.8Q53 334.2 52.5 334.2Q52 334.2 49.9 337.8Q47.8 341.2 45.6 346.1Q43.5 351 42.5 355Q41.5 359 41.2 364.6Q41 370.2 41.2 373.9Q41.5 377.5 41.9 378.5Q42.2 379.5 42.4 382Q42.5 384.5 42.9 385.5Q43.2 386.5 43.4 388.9Q43.5 391.2 44 392.9Q44.5 394.5 44.5 396.1Q44.5 397.8 44.9 398.8Q45.2 399.8 45.4 402.4Q45.5 405 46 407.1Q46.5 409.2 46.6 415.2Q46.8 421.2 47.1 421.6Q47.5 422 48.4 422Q49.2 422 50.4 421.4Q51.5 420.8 52.6 420.6Q53.8 420.5 55.4 421.9Q57 423.2 58 423.6Q59 424 59.5 423.9Q60 423.8 60.1 421Q60.2 418.2 60.8 416.6Q61.2 415 61.2 413.8Q61.2 412.5 64.9 400.2Q68.5 388 70.8 383.9Q73 379.8 74.6 375.6Q76.2 371.5 76.8 369.8Q77.2 368 77.8 362.5Q78.2 357 77.2 349.9Q76.2 342.8 75.8 341.5Q75.2 340.2 75.2 338.5Q75.2 336.8 75 336Q74.8 335.2 74.4 335.1Z"],"Hombros":["M141.9 79.8Q139.5 80.2 140.2 81.9Q141 83.5 144.8 88.6Q148.5 93.8 152.4 97.8Q156.2 101.8 164 107.1Q171.8 112.5 172.6 112.8Q173.5 113 174.8 112.5Q176 112 176.6 108Q177.2 104 176.8 100.2Q176.2 96.5 174.6 92.9Q173 89.2 170.4 86.2Q167.8 83.2 164.5 81.5Q161.2 79.8 159.4 79.1Q157.5 78.5 152.1 78Q146.8 77.5 145.5 78.4Q144.2 79.2 141.9 79.8Z","M67.5 81.5Q68 80.2 66.1 80Q64.2 79.8 62 78.6Q59.8 77.5 57 77.6Q54.2 77.8 50.2 78.6Q46.2 79.5 43 81.4Q39.8 83.2 37.6 85.5Q35.5 87.8 33.5 91.8Q31.5 95.8 31 97.9Q30.5 100 30.5 103.6Q30.5 107.2 31 108.9Q31.5 110.5 31.6 112.6Q31.8 114.8 32.8 115Q33.8 115.2 35.6 113.5Q37.5 111.8 41.6 109Q45.8 106.2 49.4 103.4Q53 100.5 57.4 95.6Q61.8 90.8 64.4 86.8Q67 82.8 67.5 81.5Z"],"Pecho":["M153.5 103Q153.5 102.5 148.8 97.4Q144 92.2 140.5 87.2Q137 82.2 136.6 81.2Q136.2 80.2 134 80.9Q131.8 81.5 129 81.5Q126.2 81.5 124 82.2Q121.8 83 119.5 83.1Q117.2 83.2 116.8 83.5Q116.2 83.8 114.2 83.6Q112.2 83.5 110 84.2Q107.8 85 106.1 87Q104.5 89 104 89Q103.5 89 101.8 87Q100 85 99.1 84.4Q98.2 83.8 96.5 83.9Q94.8 84 91.8 83.2Q88.8 82.5 80 81.6Q71.2 80.8 69.9 83.1Q68.5 85.5 65.4 89.8Q62.2 94 58.6 98Q55 102 55.9 104.8Q56.8 107.5 57.8 109.4Q58.8 111.2 60.5 113.9Q62.2 116.5 64.2 118.4Q66.2 120.2 70.2 122.2Q74.2 124.2 80.8 124.8Q87.2 125.2 87.8 125.5Q88.2 125.8 91.2 125.5Q94.2 125.2 96.2 124.4Q98.2 123.5 100 122.1Q101.8 120.8 102.5 120.5Q103.2 120.2 105.2 121Q107.2 121.8 109.8 123.4Q112.2 125 114.4 125.4Q116.5 125.8 117.4 125.4Q118.2 125 122.9 125Q127.5 125 131.9 124.1Q136.2 123.2 138.6 122Q141 120.8 143.6 118.2Q146.2 115.8 148.5 112.6Q150.8 109.5 152.1 106.5Q153.5 103.5 153.5 103Z"],"Trapecios":["M96.8 83.2Q97.2 82.8 96.4 80.5Q95.5 78.2 93.8 76.8Q92 75.2 90.9 73.8Q89.8 72.2 89.2 69Q88.8 65.8 87.8 64.9Q86.8 64 86.2 64Q85.8 64 82.9 65.6Q80 67.2 76.2 68.8Q72.5 70.2 69.2 71.9Q66 73.5 63.2 75.2Q60.5 77 60.8 77.5Q61 78 62.2 78.6Q63.5 79.2 64.6 79.5Q65.8 79.8 66.6 79.6Q67.5 79.5 68.6 80Q69.8 80.5 79.2 81.4Q88.8 82.2 91.8 83Q94.8 83.8 95.5 83.8Q96.2 83.8 96.8 83.2Z","M112.9 82Q112.8 83 113 83.2Q113.2 83.5 114.8 83.5Q116.2 83.5 116.8 83.2Q117.2 83 119.5 82.9Q121.8 82.8 124 82Q126.2 81.2 129 81.2Q131.8 81.2 133.8 80.6Q135.8 80 139.5 79.6Q143.2 79.2 144.4 78.8Q145.5 78.2 145.9 77.5Q146.2 76.8 142.8 74.6Q139.2 72.5 132.4 69.5Q125.5 66.5 123.2 65Q121 63.5 120.4 63.4Q119.8 63.2 119.1 64Q118.5 64.8 118.5 66.5Q118.5 68.2 117.2 69.8Q116 71.2 116 72.4Q116 73.5 114.5 77.2Q113 81 112.9 82Z"],"Tríceps":["M29.8 159.2Q29 158.8 28.6 159.2Q28.2 159.8 27.8 161.6Q27.2 163.5 27.2 165Q27.2 166.5 27.8 167.2Q28.2 168 29.2 168.1Q30.2 168.2 31.6 167.1Q33 166 33.8 164.6Q34.5 163.2 33.2 162.5Q32 161.8 31.2 160.8Q30.5 159.8 29.8 159.2Z","M41.6 113.4Q41.5 113 40.1 113.5Q38.8 114 36.6 115.8Q34.5 117.5 34 117.5Q33.5 117.5 32.9 116.4Q32.2 115.2 31.5 115.2Q30.8 115.2 29.2 118.4Q27.8 121.5 26.6 124.6Q25.5 127.8 25.5 128.5Q25.5 129.2 25 130.5Q24.5 131.8 24.4 134Q24.2 136.2 23.9 137.1Q23.5 138 23.5 143.1Q23.5 148.2 23 150.6Q22.5 153 23.5 153.8Q24.5 154.5 25.5 154.5Q26.5 154.5 26.9 154.1Q27.2 153.8 27.2 152.8Q27.2 151.8 28.2 149.5Q29.2 147.2 29.6 144.4Q30 141.5 31.6 136Q33.2 130.5 35.1 126.2Q37 122 39.4 117.9Q41.8 113.8 41.6 113.4Z"],"_":["M149.4 424.8Q147.8 425.2 147 427.5Q146.2 429.8 146.4 431.5Q146.5 433.2 147.4 435.5Q148.2 437.8 148.2 439.2Q148.2 440.8 147.9 442.4Q147.5 444 146.5 446.4Q145.5 448.8 145.5 450.1Q145.5 451.5 146 452.5Q146.5 453.5 147.8 454.5Q149 455.5 150.8 455.9Q152.5 456.2 156.6 456.2Q160.8 456.2 162.2 455.8Q163.8 455.2 165.1 455.6Q166.5 456 170.8 456Q175 456 175.6 455.8Q176.2 455.5 176.8 454.9Q177.2 454.2 177 453Q176.8 451.8 172.5 447.8Q168.2 443.8 165.9 439.5Q163.5 435.2 163.9 432.5Q164.2 429.8 163 426.6Q161.8 423.5 161.2 423.1Q160.8 422.8 159.5 422.6Q158.2 422.5 157 421.8Q155.8 421 155.1 421Q154.5 421 152.8 422.6Q151 424.2 149.4 424.8Z","M61 427.6Q60 424.5 58.5 424Q57 423.5 55.2 422.1Q53.5 420.8 52.5 420.9Q51.5 421 50.4 421.6Q49.2 422.2 48 422.4Q46.8 422.5 45.5 425.9Q44.2 429.2 44.2 432.6Q44.2 436 41.4 440.6Q38.5 445.2 36.1 447.2Q33.8 449.2 33.1 449.5Q32.5 449.8 31.6 450.8Q30.8 451.8 30.6 453Q30.5 454.2 31 454.8Q31.5 455.2 33.5 455.5Q35.5 455.8 39.8 455.8Q44 455.8 45.8 455.5Q47.5 455.2 48.8 455.8Q50 456.2 52.6 456.2Q55.2 456.2 57 455.9Q58.8 455.5 60 454.6Q61.2 453.8 61.8 452.8Q62.2 451.8 62.2 450Q62.2 448.2 61.2 445.4Q60.2 442.5 60.1 440.5Q60 438.5 61 434.6Q62 430.8 61 427.6Z","M202.9 223.4Q202.5 223 199.9 223Q197.2 223 195 223.6Q192.8 224.2 192.5 225.2Q192.2 226.2 190 229.9Q187.8 233.5 187.1 235.2Q186.5 237 186.8 240.1Q187 243.2 186.8 245.1Q186.5 247 186 248.2Q185.5 249.5 185.5 250.9Q185.5 252.2 185.8 252.8Q186 253.2 186.9 253.6Q187.8 254 188.5 253.4Q189.2 252.8 190.8 248.5Q192.2 244.2 192.9 244.1Q193.5 244 194 244.5Q194.5 245 194.5 245.9Q194.5 246.8 194.9 247.6Q195.2 248.5 195.2 250.6Q195.2 252.8 194.8 254.5Q194.2 256.2 191.9 260.4Q189.5 264.5 189.5 265.2Q189.5 266 189.8 266.5Q190 267 190.5 267.2Q191 267.5 192.1 267Q193.2 266.5 196.2 263.8Q199.2 261 200.6 258.5Q202 256 203.1 252.4Q204.2 248.8 204.2 245.1Q204.2 241.5 203.9 240.5Q203.5 239.5 203.2 236.5Q203 233.5 203.1 228.6Q203.2 223.8 202.9 223.4Z","M10 222.8Q7.2 222.5 6.8 223Q6.2 223.5 6.4 228.6Q6.5 233.8 5.8 239.4Q5 245 5.2 247Q5.5 249 7.2 254.4Q9 259.8 12.6 263.2Q16.2 266.8 17.4 267.1Q18.5 267.5 18.9 267.2Q19.2 267 19.5 266Q19.8 265 17 259.6Q14.2 254.2 14.2 250.6Q14.2 247 14.8 245.6Q15.2 244.2 15.6 243.9Q16 243.5 16.8 243.6Q17.5 243.8 17.9 244.4Q18.2 245 18.4 246.8Q18.5 248.5 19.1 250.4Q19.8 252.2 20.6 253.1Q21.5 254 22.2 253.9Q23 253.8 23.4 252.1Q23.8 250.5 23 247.6Q22.2 244.8 22.4 240.4Q22.5 236 21.8 234.2Q21 232.5 19.1 229.6Q17.2 226.8 17.1 225.8Q17 224.8 14.9 223.9Q12.8 223 10 222.8Z","M135.4 196Q135.5 195 134.1 195Q132.8 195 131.2 195.8Q129.8 196.5 128.9 197.5Q128 198.5 128 199.2Q128 200 129 200.5Q130 201 131 200.9Q132 200.8 133.6 198.9Q135.2 197 135.4 196Z","M61.9 120.2Q59 117.5 58.8 118.2Q58.5 119 58.9 120.6Q59.2 122.2 60.4 122.2Q61.5 122.2 62.9 123Q64.2 123.8 64.5 123.4Q64.8 123 61.9 120.2Z","M103.5 4.5Q100.5 4.5 98.5 5Q96.5 5.5 94.8 6.4Q93 7.2 90.2 9.9Q87.5 12.5 86 15.9Q84.5 19.2 84.5 24.4Q84.5 29.5 83 30.6Q81.5 31.8 81.4 33.4Q81.2 35 81.4 36.2Q81.5 37.5 82.1 39.2Q82.8 41 83.4 41.9Q84 42.8 84.8 43Q85.5 43.2 86.1 43.9Q86.8 44.5 87.5 47.2Q88.2 50 88 55.4Q87.8 60.8 87.4 62.2Q87 63.8 88 64.8Q89 65.8 89.2 68.5Q89.5 71.2 90.9 73.2Q92.2 75.2 94 76.8Q95.8 78.2 96.8 80.8Q97.8 83.2 98.5 83.6Q99.2 84 101.4 86.4Q103.5 88.8 103.9 88.8Q104.2 88.8 106.1 86.6Q108 84.5 109.1 84.4Q110.2 84.2 111.2 83.6Q112.2 83 114 78.2Q115.8 73.5 115.8 72.4Q115.8 71.2 117 69.8Q118.2 68.2 118.2 66.5Q118.2 64.8 119 63.8Q119.8 62.8 119.5 61.8Q119.2 60.8 119.2 56.4Q119.2 52 119 51.1Q118.8 50.2 119.6 47.2Q120.5 44.2 121.8 43.5Q123 42.8 123.6 41.9Q124.2 41 124.8 39.5Q125.2 38 125.4 35.4Q125.5 32.8 125.2 32Q125 31.2 124.1 30.4Q123.2 29.5 123.2 25.4Q123.2 21.2 122.8 19.4Q122.2 17.5 120.8 14.6Q119.2 11.8 117.5 10Q115.8 8.2 113.5 7Q111.2 5.8 108.9 5.1Q106.5 4.5 103.5 4.5Z"]},"lines":["M96.2 82.2Q96.8 81.8 96 79.9Q95.2 78 93.4 76.5Q91.5 75 90.2 73.4Q89 71.8 88.9 68.9Q88.8 66 88.4 65.5Q88 65 87.1 65.1Q86.2 65.2 82 68.5Q77.8 71.8 75.1 72.5Q72.5 73.2 72.1 74Q71.8 74.8 70.5 75.6Q69.2 76.5 69.6 77.4Q70 78.2 73.5 79.5Q77 80.8 84.6 81.2Q92.2 81.8 93.1 82.2Q94 82.8 94.9 82.8Q95.8 82.8 96.2 82.2Z","M114.5 77.5Q113 81.8 113.5 82.2Q114 82.8 114.9 82.8Q115.8 82.8 116.6 82.2Q117.5 81.8 120.1 81.8Q122.8 81.8 123.6 81.2Q124.5 80.8 127.6 80.8Q130.8 80.8 132.5 80.1Q134.2 79.5 134.4 79Q134.5 78.5 130.8 76.1Q127 73.8 125.5 72.2Q124 70.8 123.2 68.1Q122.5 65.5 121.1 64.9Q119.8 64.2 119.4 64.6Q119 65 118.9 66.9Q118.8 68.8 117.4 69.9Q116 71 116 72.1Q116 73.2 114.5 77.5Z","M124.6 67.6Q124 68 124.2 69.4Q124.5 70.8 125.8 72Q127 73.2 131.5 76Q136 78.8 139.9 78.8Q143.8 78.8 144.2 78.4Q144.8 78 144.6 77.1Q144.5 76.2 142.6 75.1Q140.8 74 133 70.6Q125.2 67.2 124.6 67.6Z","M67.4 81.9Q67.2 80.2 65.4 80.1Q63.5 80 62.6 79.5Q61.8 79 56.4 79Q51 79 47 80.8Q43 82.5 39.8 85.2Q36.5 88 35.2 89.9Q34 91.8 33 94.4Q32 97 32 103.9Q32 110.8 32.8 113.1Q33.5 115.5 35.6 114.4Q37.8 113.2 38.9 111.6Q40 110 42.4 108.6Q44.8 107.2 45.9 106.1Q47 105 48 104.9Q49 104.8 50 103.4Q51 102 51.9 101.6Q52.8 101.2 57 97Q61.2 92.8 64.4 88.1Q67.5 83.5 67.4 81.9Z","M143 79.9Q140 80.8 140.2 82.2Q140.5 83.8 144 88.8Q147.5 93.8 151.2 97.5Q155 101.2 159.9 104.1Q164.8 107 166.8 108.5Q168.8 110 169.9 111.4Q171 112.8 171.6 112.8Q172.2 112.8 173 111.8Q173.8 110.8 174.6 110.5Q175.5 110.2 175.6 104.6Q175.8 99 175.2 98.1Q174.8 97.2 174.8 96.1Q174.8 95 173.8 92.9Q172.8 90.8 170.2 87.6Q167.8 84.5 164.8 82.8Q161.8 81 158.8 80Q155.8 79 150.9 79Q146 79 143 79.9Z","M55.5 100Q54 101 54 102.4Q54 103.8 55 106.2Q56 108.8 57.4 110.4Q58.8 112 59.6 113.9Q60.5 115.8 63.2 118.5Q66 121.2 69 123Q72 124.8 73.5 125.2Q75 125.8 82.9 125.8Q90.8 125.8 94.8 124Q98.8 122.2 100.8 120Q102.8 117.8 102.8 104.4Q102.8 91 102 89.5Q101.2 88 99 86.5Q96.8 85 93.1 84.5Q89.5 84 88.6 83.5Q87.8 83 85.1 83Q82.5 83 81.6 82.5Q80.8 82 76.4 82Q72 82 71.2 82.5Q70.5 83 69.6 84.9Q68.8 86.8 67.1 88.4Q65.5 90 64.6 91.9Q63.8 93.8 61.2 96.2Q58.8 98.8 57.9 98.9Q57 99 55.5 100Z","M139.1 84.5Q138.2 82.2 137.2 81.8Q136.2 81.2 135.2 81.6Q134.2 82 130.6 82Q127 82 124.1 83Q121.2 84 116.1 84.5Q111 85 109.6 85.8Q108.2 86.5 106.9 88.2Q105.5 90 104.8 92Q104 94 104 104.4Q104 114.8 105.2 117.6Q106.5 120.5 109.8 122.6Q113 124.8 114.6 124.8Q116.2 124.8 117.1 125.2Q118 125.8 124.9 125.8Q131.8 125.8 132.6 125.2Q133.5 124.8 134.6 124.8Q135.8 124.8 139.8 122.5Q143.8 120.2 144.4 119.1Q145 118 147.6 115.4Q150.2 112.8 151.5 110.8Q152.8 108.8 153.6 106.1Q154.5 103.5 153.8 103Q153 102.5 152.6 100.8Q152.2 99 150.9 97.6Q149.5 96.2 148.2 96Q147 95.8 146.5 95.2Q146 94.8 145.1 92.9Q144.2 91 142.1 88.9Q140 86.8 139.1 84.5Z","M148.4 123.5Q148.5 119.5 147.6 119.6Q146.8 119.8 146 121.2Q145.2 122.8 143.4 123.8Q141.5 124.8 140 124.5Q138.5 124.2 138.4 125.8Q138.2 127.2 140.2 128.9Q142.2 130.5 145.8 130Q149.2 129.5 149.4 129Q149.5 128.5 148.9 128Q148.2 127.5 148.4 123.5Z","M41.4 112Q41 111.2 37.9 113.5Q34.8 115.8 33.5 116Q32.2 116.2 31.1 117.5Q30 118.8 29 120.9Q28 123 26.5 128Q25 133 25 137.6Q25 142.2 24.5 143.1Q24 144 24 148.4Q24 152.8 24.4 153.2Q24.8 153.8 25.2 153.5Q25.8 153.2 25.8 152.4Q25.8 151.5 27.2 149.1Q28.8 146.8 29.2 143.1Q29.8 139.5 32.2 132Q34.8 124.5 38.2 118.6Q41.8 112.8 41.4 112Z","M54.2 106Q52.8 103 51.9 103.2Q51 103.5 48.8 105.2Q46.5 107 46.1 108.4Q45.8 109.8 43.4 112.8Q41 115.8 37.5 123.4Q34 131 32 138Q30 145 30 146.6Q30 148.2 29.5 149.1Q29 150 29 153.4Q29 156.8 30.2 158.8Q31.5 160.8 32.2 161.2Q33 161.8 34.9 161Q36.8 160.2 38 159Q39.2 157.8 42 153.4Q44.8 149 48.8 138.4Q52.8 127.8 52.8 126.1Q52.8 124.5 53.2 123.1Q53.8 121.8 54.8 120.8Q55.8 119.8 55.8 114.4Q55.8 109 54.2 106Z","M102.4 128.9Q102.5 122.2 101 122.8Q99.5 123.2 99 124Q98.5 124.8 97 125Q95.5 125.2 94.8 126.1Q94 127 92.9 126.5Q91.8 126 90.4 126Q89 126 88.1 126.5Q87.2 127 84.9 127.1Q82.5 127.2 81.2 129.6Q80 132 80 134.4Q80 136.8 81.1 139Q82.2 141.2 83 141.5Q83.8 141.8 93 138.6Q102.2 135.5 102.4 128.9Z","M105.8 122.4Q105.2 122.5 105.1 128.6Q105 134.8 105.5 135.5Q106 136.2 109.6 137Q113.2 137.8 117.6 139.2Q122 140.8 124.2 140.5Q126.5 140.2 127.1 139Q127.8 137.8 127.8 135.4Q127.8 133 126 130.1Q124.2 127.2 118.4 126.6Q112.5 126 109.4 124.1Q106.2 122.2 105.8 122.4Z","M159 106.5Q155.8 105 154.9 107Q154 109 154 115.9Q154 122.8 154.5 123.6Q155 124.5 155 126.1Q155 127.8 156 130.1Q157 132.5 157 133.6Q157 134.8 160.8 142.8Q164.5 150.8 169.5 157.2Q174.5 163.8 176.4 165.6Q178.2 167.5 179.1 167.6Q180 167.8 180.8 164.6Q181.5 161.5 181 160.4Q180.5 159.2 179.6 158.5Q178.8 157.8 178.9 156.2Q179 154.8 179.4 154.8Q179.8 154.8 179.9 156Q180 157.2 180.6 157.4Q181.2 157.5 181.5 155.1Q181.8 152.8 183 151.8Q184.2 150.8 184.5 149.9Q184.8 149 184.2 148.1Q183.8 147.2 183.2 140.6Q182.8 134 181.2 129Q179.8 124 177.5 119.6Q175.2 115.2 172 113.6Q168.8 112 167.9 112.2Q167 112.5 167 113.2Q167 114 167.9 115Q168.8 116 171.4 121.8Q174 127.5 176.4 135.9Q178.8 144.2 178.5 146.2Q178.2 148.2 177 142.4Q175.8 136.5 172.2 127.5Q168.8 118.5 165.9 114.6Q163 110.8 162.6 109.4Q162.2 108 159 106.5Z","M102.6 145.1Q102.5 138.5 101.2 138.2Q100 138 96.1 139.5Q92.2 141 91.1 141Q90 141 86.2 142.6Q82.5 144.2 82.2 148.5Q82 152.8 82.8 154.2Q83.5 155.8 84.2 156.2Q85 156.8 86.9 156.8Q88.8 156.8 89.6 156.2Q90.5 155.8 96.1 154.5Q101.8 153.2 102.2 152.5Q102.8 151.8 102.6 145.1Z","M106.5 138.2Q105.2 138.5 105.1 145.1Q105 151.8 105.5 152.5Q106 153.2 109.5 154.5Q113 155.8 115.1 155.8Q117.2 155.8 118.1 156.2Q119 156.8 121.8 156.5Q124.5 156.2 125.1 155Q125.8 153.8 125.8 149.4Q125.8 145 125.2 144.2Q124.8 143.5 116.2 140.8Q107.8 138 106.5 138.2Z","M59.8 123Q57.8 123 57.2 124.2Q56.8 125.5 57.4 128.1Q58 130.8 61 136.9Q64 143 65.5 144.8Q67 146.5 68 149.5Q69 152.5 69 153.6Q69 154.8 70.5 158.6Q72 162.5 72 168.9Q72 175.2 71 178.6Q70 182 70 185.4Q70 188.8 71.5 191Q73 193.2 78.5 196Q84 198.8 85 198.8Q86 198.8 86.4 197.9Q86.8 197 84.8 191.6Q82.8 186.2 82.8 183.1Q82.8 180 82.2 179.1Q81.8 178.2 81.8 171.6Q81.8 165 81.2 164.1Q80.8 163.2 80.8 157.6Q80.8 152 80.2 151.1Q79.8 150.2 79.8 146.1Q79.8 142 78.8 139.1Q77.8 136.2 77.8 132.9Q77.8 129.5 78.6 128Q79.5 126.5 76 126.2Q72.5 126 71.6 125.5Q70.8 125 68.4 125.4Q66 125.8 64.6 125.2Q63.2 124.8 62.5 123.9Q61.8 123 59.8 123Z","M137.4 126.2Q136.8 125 132 125.8Q127.2 126.5 128.1 128.5Q129 130.5 129 135.4Q129 140.2 128.5 141.1Q128 142 128 148.6Q128 155.2 127 158.6Q126 162 125.5 172.6Q125 183.2 124.5 184.1Q124 185 123.5 188.6Q123 192.2 122 194.6Q121 197 121.5 197.9Q122 198.8 122.9 198.8Q123.8 198.8 129.2 196Q134.8 193.2 136 192Q137.2 190.8 138 188.8Q138.8 186.8 138.2 183.4Q137.8 180 136.8 177.1Q135.8 174.2 135.8 168.9Q135.8 163.5 137.2 160.1Q138.8 156.8 139.8 151.6Q140.8 146.5 143.2 143.2Q145.8 140 147.6 135.2Q149.5 130.5 147.8 130.2Q146 130 144.1 130.8Q142.2 131.5 140.1 129.5Q138 127.5 137.4 126.2Z","M102.6 163.1Q102.5 155.5 101.8 155.2Q101 155 100.1 155.5Q99.2 156 93 157.4Q86.8 158.8 85.1 158.5Q83.5 158.2 83.2 161.5Q83 164.8 83.5 165.6Q84 166.5 84.2 169.1Q84.5 171.8 86.2 172.8Q88 173.8 93.4 173.8Q98.8 173.8 100.2 173Q101.8 172.2 102.2 171.5Q102.8 170.8 102.6 163.1Z","M106 155.2Q105.2 155.5 105.4 164Q105.5 172.5 106.8 173.1Q108 173.8 111.9 174.2Q115.8 174.8 116.6 174.2Q117.5 173.8 118.6 173.8Q119.8 173.8 121.5 172.8Q123.2 171.8 123.5 169.6Q123.8 167.5 124.2 166.6Q124.8 165.8 124.6 162.5Q124.5 159.2 123 159.1Q121.5 159 120.6 158.5Q119.8 158 118.1 158Q116.5 158 111.6 156.5Q106.8 155 106 155.2Z","M170.6 162.1Q169.8 162 169.4 162.5Q169 163 169 164.9Q169 166.8 169.5 167.6Q170 168.5 170 170.6Q170 172.8 172.4 174.9Q174.8 177 175.9 178.6Q177 180.2 177.8 180.4Q178.5 180.5 178.6 178.5Q178.8 176.5 179.8 175.1Q180.8 173.8 180.2 171.8Q179.8 169.8 177.2 167.1Q174.8 164.5 173.1 163.4Q171.5 162.2 170.6 162.1Z","M24.8 155.8Q23.2 155.2 22.4 155.6Q21.5 156 19.2 159.4Q17 162.8 15 166.9Q13 171 12 174.5Q11 178 11 180.6Q11 183.2 10.5 184.1Q10 185 10 196.1Q10 207.2 9.5 208.1Q9 209 9 212.6Q9 216.2 8.5 217.1Q8 218 8 219.4Q8 220.8 8.5 221.2Q9 221.8 10.9 221.8Q12.8 221.8 13.2 221.2Q13.8 220.8 13.8 219.1Q13.8 217.5 14.2 216.6Q14.8 215.8 16.2 208.6Q17.8 201.5 18.8 199.6Q19.8 197.8 19.8 196.1Q19.8 194.5 22.9 186.8Q26 179 26.8 178.4Q27.5 177.8 29.1 177.8Q30.8 177.8 31.4 177.4Q32 177 33.1 177.2Q34.2 177.5 36.5 174.6Q38.8 171.8 38.8 170.1Q38.8 168.5 39.2 167.6Q39.8 166.8 39.6 164.1Q39.5 161.5 38.4 161.4Q37.2 161.2 34 165Q30.8 168.8 29.1 168.8Q27.5 168.8 27.1 168.4Q26.8 168 26.8 165.8Q26.8 163.5 27.2 162.6Q27.8 161.8 27.8 160.4Q27.8 159 27 157.6Q26.2 156.2 24.8 155.8Z","M182 174.6Q181.2 174.2 180.8 174.9Q180.2 175.5 180.4 176.5Q180.5 177.5 179.8 178.1Q179 178.8 179.5 181.2Q180 183.8 182.2 186.8Q184.5 189.8 185.5 190.1Q186.5 190.5 186.6 189.2Q186.8 188 184.8 183.1Q182.8 178.2 182.8 176.6Q182.8 175 182 174.6Z","M84.8 174.4Q84.2 174.5 84.1 176.6Q84 178.8 84.5 179.6Q85 180.5 85 183.1Q85 185.8 87 191.9Q89 198 90 199.1Q91 200.2 92.5 201Q94 201.8 98.1 202.1Q102.2 202.5 102.4 189Q102.5 175.5 101.2 175.2Q100 175 99.1 175.5Q98.2 176 93.9 176Q89.5 176 87.4 175.1Q85.2 174.2 84.8 174.4Z","M123.6 176.1Q123.5 174.5 123 174.4Q122.5 174.2 120.9 175.1Q119.2 176 114.4 176Q109.5 176 108.6 175.5Q107.8 175 106.5 175.2Q105.2 175.5 105.4 189Q105.5 202.5 109.6 202.1Q113.8 201.8 115.6 201Q117.5 200.2 118.6 198Q119.8 195.8 120.8 192.2Q121.8 188.8 122.2 184.1Q122.8 179.5 123.2 178.6Q123.8 177.8 123.6 176.1Z","M185 155.4Q184.2 155.2 183.6 156.1Q183 157 182 160.5Q181 164 181 167.4Q181 170.8 182 172.6Q183 174.5 183 176.1Q183 177.8 187 188.6Q191 199.5 191 201.1Q191 202.8 193.5 209.6Q196 216.5 196 217.6Q196 218.8 196.8 220.1Q197.5 221.5 199.1 221.6Q200.8 221.8 201.1 221.1Q201.5 220.5 201.1 219.9Q200.8 219.2 200.8 217.1Q200.8 215 200.2 214.1Q199.8 213.2 199.8 209.6Q199.8 206 199.2 205.1Q198.8 204.2 198.8 195.6Q198.8 187 198.2 186.1Q197.8 185.2 197.8 182.1Q197.8 179 195.8 173.4Q193.8 167.8 190.5 162.4Q187.2 157 186.5 156.2Q185.8 155.5 185 155.4Z","M37.5 177.4Q37.2 175 36.4 175.5Q35.5 176 32 180.5Q28.5 185 23.8 192.4Q19 199.8 17 206.9Q15 214 15 215.1Q15 216.2 14.5 217.1Q14 218 14 219.9Q14 221.8 14.5 222.2Q15 222.8 16.1 222.2Q17.2 221.8 19 216.1Q20.8 210.5 28.2 197.8Q35.8 185 36.8 182.4Q37.8 179.8 37.5 177.4Z","M172 175.4Q171.2 175.2 171.1 177Q171 178.8 172.8 183.2Q174.5 187.8 180.1 196.4Q185.8 205 189.5 213.6Q193.2 222.2 194.5 222.2Q195.8 222.2 196.1 221.8Q196.5 221.2 196.1 219.1Q195.8 217 191.8 206.4Q187.8 195.8 180.2 185.6Q172.8 175.5 172 175.4Z","M70 196.5Q69.2 196.2 68.6 197.1Q68 198 68.2 199.2Q68.5 200.5 67.9 200.9Q67.2 201.2 67.4 202.4Q67.5 203.5 66.9 203.9Q66.2 204.2 65.6 205.6Q65 207 65.1 208.1Q65.2 209.2 66.8 209.6Q68.2 210 69.8 209.5Q71.2 209 71.9 209.2Q72.5 209.5 72.4 210.5Q72.2 211.5 74 213.2Q75.8 215 76.1 215.9Q76.5 216.8 78.1 218Q79.8 219.2 79.4 220.5Q79 221.8 80 224.4Q81 227 81.6 227.8Q82.2 228.5 83.5 228.8Q84.8 229 85.8 230Q86.8 231 89.9 237.5Q93 244 94.2 245.9Q95.5 247.8 96.5 248.1Q97.5 248.5 97.6 247Q97.8 245.5 98.2 244.6Q98.8 243.8 98.8 241.9Q98.8 240 96.9 237.9Q95 235.8 93.4 233Q91.8 230.2 90.2 225Q88.8 219.8 87.4 218.6Q86 217.5 85.6 215.8Q85.2 214 81.8 208.5Q78.2 203 76 200.8Q73.8 198.5 72.6 198.5Q71.5 198.5 71.1 197.6Q70.8 196.8 70 196.5Z","M80.5 199.5Q79.8 199.8 79.5 200.5Q79.2 201.2 85 210.6Q90.8 220 93.6 226.4Q96.5 232.8 97.6 233.8Q98.8 234.8 100 234.8Q101.2 234.8 103.5 235.8Q105.8 236.8 106.8 236.5Q107.8 236.2 109.5 234.5Q111.2 232.8 113.1 227.1Q115 221.5 116.6 220.1Q118.2 218.8 119.1 216.1Q120 213.5 121.1 212.6Q122.2 211.8 123.9 209Q125.5 206.2 125.1 205Q124.8 203.8 124 203Q123.2 202.2 121.1 202.9Q119 203.5 117 203.2Q115 203 113.8 204Q112.5 205 111.6 204.5Q110.8 204 103.1 204Q95.5 204 88.4 201.6Q81.2 199.2 80.5 199.5Z","M139.5 197.6Q138.2 195.2 137.8 195.2Q137.2 195.2 134.6 198.4Q132 201.5 130.6 201.5Q129.2 201.5 129.4 203.4Q129.5 205.2 128.2 206Q127 206.8 126 208.4Q125 210 124.9 211.4Q124.8 212.8 124.2 213.6Q123.8 214.5 122.9 215Q122 215.5 121.9 216.6Q121.8 217.8 119.9 220.9Q118 224 116.4 228.9Q114.8 233.8 113.8 235.2Q112.8 236.8 111.1 237.9Q109.5 239 109.2 241.9Q109 244.8 109.5 245.6Q110 246.5 110.1 248Q110.2 249.5 111.4 249.4Q112.5 249.2 114.2 245.8Q116 242.2 117.1 241.5Q118.2 240.8 119.1 238.4Q120 236 121.8 233.8Q123.5 231.5 123.8 230.5Q124 229.5 125.2 229.4Q126.5 229.2 127.6 225.4Q128.8 221.5 130.8 218.8Q132.8 216 133.4 214.5Q134 213 136.8 210.9Q139.5 208.8 140.8 209.2Q142 209.8 142.8 209.5Q143.5 209.2 142.1 204.6Q140.8 200 139.5 197.6Z","M143.2 211.8Q142.2 211.2 140.6 211.9Q139 212.5 137.2 214.2Q135.5 216 133.2 220.5Q131 225 129 232Q127 239 127 241.9Q127 244.8 127.9 246.8Q128.8 248.8 131 248.2Q133.2 247.8 135.6 248.8Q138 249.8 139 249.8Q140 249.8 140.5 247.9Q141 246 142.5 243.5Q144 241 145 240Q146 239 148.2 238.8Q150.5 238.5 150.1 236.5Q149.8 234.5 150.2 233.6Q150.8 232.8 150.8 230.9Q150.8 229 150.2 228.1Q149.8 227.2 149.8 226.1Q149.8 225 147.6 219.6Q145.5 214.2 144.9 213.2Q144.2 212.2 143.2 211.8Z","M69.8 213.1Q67.2 211.2 65.9 211.8Q64.5 212.2 63.8 213.5Q63 214.8 60.5 221.9Q58 229 58 230.1Q58 231.2 57.1 232.9Q56.2 234.5 57.1 236.5Q58 238.5 58.5 247.1Q59 255.8 59.9 258.6Q60.8 261.5 62.1 259.6Q63.5 257.8 66 256Q68.5 254.2 69.8 251.1Q71 248 72.4 246.5Q73.8 245 74.4 243.4Q75 241.8 77.9 240.9Q80.8 240 80.8 238.5Q80.8 237 78.8 230.4Q76.8 223.8 74.5 219.4Q72.2 215 69.8 213.1Z","M57 238.6Q56.2 238.2 55.6 239.1Q55 240 55 241.6Q55 243.2 54.5 244.1Q54 245 54 247.6Q54 250.2 53.5 251.1Q53 252 52.5 261.9Q52 271.8 52.5 272.6Q53 273.5 53 277.6Q53 281.8 53.5 282.6Q54 283.5 54 286.1Q54 288.8 54.5 289.6Q55 290.5 56 297.1Q57 303.8 57.6 305.5Q58.2 307.2 59.1 307.5Q60 307.8 62.9 303.4Q65.8 299 66.8 296.4Q67.8 293.8 68.9 293.2Q70 292.8 70.9 291.2Q71.8 289.8 75.8 277.6Q79.8 265.5 81.2 262.1Q82.8 258.8 82.8 254.9Q82.8 251 82.2 250.1Q81.8 249.2 81.6 245.8Q81.5 242.2 80.5 242.1Q79.5 242 79 242.8Q78.5 243.5 76.9 243.4Q75.2 243.2 73.1 246Q71 248.8 69.9 251.6Q68.8 254.5 66 256.5Q63.2 258.5 62.1 260.8Q61 263 60.4 262.1Q59.8 261.2 59.8 259.6Q59.8 258 59.2 257.1Q58.8 256.2 58.2 247.6Q57.8 239 57 238.6Z","M152.1 235.1Q151.5 234.2 150.8 234.6Q150 235 150.5 236.2Q151 237.5 150.8 242.4Q150.5 247.2 150.2 243.9Q150 240.5 149.2 239.9Q148.5 239.2 146.9 239.8Q145.2 240.2 143.6 243Q142 245.8 141.5 248.2Q141 250.8 138 250.2Q135 249.8 133.5 248.9Q132 248 129.4 249Q126.8 250 126.4 250.5Q126 251 126 255.4Q126 259.8 128.5 266.8Q131 273.8 133.5 279.1Q136 284.5 136.5 286.6Q137 288.8 138.1 290.6Q139.2 292.5 139.8 292.5Q140.2 292.5 140.6 291.6Q141 290.8 141.4 290.8Q141.8 290.8 141.9 293.8Q142 296.8 143.5 299.9Q145 303 146.9 305.2Q148.8 307.5 149.8 306.6Q150.8 305.8 150.8 304.6Q150.8 303.5 151.8 300.6Q152.8 297.8 152.8 296.1Q152.8 294.5 153.8 291.1Q154.8 287.8 154.8 285.6Q154.8 283.5 155.2 282.6Q155.8 281.8 155.8 278.6Q155.8 275.5 156.2 274.6Q156.8 273.8 156.2 262.4Q155.8 251 155.2 250.1Q154.8 249.2 154.8 247.1Q154.8 245 154.2 244.1Q153.8 243.2 153.2 239.6Q152.8 236 152.1 235.1Z","M83 230.5Q82.2 230.2 82.1 231.5Q82 232.8 82.5 233.6Q83 234.5 83 236.1Q83 237.8 83.5 238.6Q84 239.5 84 242.6Q84 245.8 84.5 246.6Q85 247.5 84.5 249.1Q84 250.8 84 255.2Q84 259.8 84.5 260.6Q85 261.5 84.9 264.1Q84.8 266.8 84.4 266.8Q84 266.8 83.9 265.1Q83.8 263.5 83.1 263.4Q82.5 263.2 80.2 268Q78 272.8 77.1 276.2Q76.2 279.8 83.8 279.8Q91.2 279.8 91.5 278Q91.8 276.2 92.8 273.6Q93.8 271 93.8 269.1Q93.8 267.2 94.8 264.6Q95.8 262 95.8 257Q95.8 252 94.9 250.9Q94 249.8 90.4 242.2Q86.8 234.8 85.2 232.8Q83.8 230.8 83 230.5Z","M90.9 282Q91 280 83.6 280Q76.2 280 73.1 287.4Q70 294.8 70.1 297.8Q70.2 300.8 72.1 305.8Q74 310.8 75.4 312.6Q76.8 314.5 78.1 313.5Q79.5 312.5 81.8 308.9Q84 305.2 84.4 304.1Q84.8 303 84.8 301.2Q84.8 299.5 85.2 298.6Q85.8 297.8 85.8 296Q85.8 294.2 88.2 289.1Q90.8 284 90.9 282Z","M125.1 231.5Q124.5 231.2 121.9 234.8Q119.2 238.2 116.5 245Q113.8 251.8 112.4 253.9Q111 256 111 257.4Q111 258.8 111.6 260.2Q112.2 261.8 112.6 265.4Q113 269 114.9 274.4Q116.8 279.8 124.9 279.8Q133 279.8 131.2 276.2Q129.5 272.8 128.8 269.6Q128 266.5 126.9 264.4Q125.8 262.2 125.8 261Q125.8 259.8 124.8 258.9Q123.8 258 124.2 256.5Q124.8 255 124.8 253Q124.8 251 124.2 250.1Q123.8 249.2 123.8 245.8Q123.8 242.2 124.8 239.1Q125.8 236 125.8 233.9Q125.8 231.8 125.1 231.5Z","M125 280Q116.8 280 117.4 281.6Q118 283.2 118 284.5Q118 285.8 119 287.6Q120 289.5 120 290.6Q120 291.8 121.1 293.5Q122.2 295.2 123.1 300Q124 304.8 125.6 307.6Q127.2 310.5 129.8 312Q132.2 313.5 133 312.8Q133.8 312 135.8 307.5Q137.8 303 138.4 299.4Q139 295.8 136.1 287.9Q133.2 280 125 280Z","M53.8 335.6Q53.2 335.2 52.8 335.4Q52.2 335.5 51.1 337.1Q50 338.8 48 342.9Q46 347 44 354Q42 361 42 367.4Q42 373.8 42.5 374.6Q43 375.5 43 378.1Q43 380.8 44 382.8Q45 384.8 45.9 384.5Q46.8 384.2 47.8 383.1Q48.8 382 52.2 372.9Q55.8 363.8 55.8 360.6Q55.8 357.5 56.2 356.6Q56.8 355.8 56.8 351.4Q56.8 347 56.2 346.1Q55.8 345.2 55.8 342.6Q55.8 340 55 338Q54.2 336 53.8 335.6Z","M69.1 300.1Q68.5 299.2 67.8 299.5Q67 299.8 62.5 306.4Q58 313 58 314.1Q58 315.2 57.5 316.1Q57 317 57 319.6Q57 322.2 56.5 323.1Q56 324 56 327.1Q56 330.2 55 332Q54 333.8 54.6 334.2Q55.2 334.8 63.6 334.8Q72 334.8 72.9 333.9Q73.8 333 76.8 327Q79.8 321 80.8 316.9Q81.8 312.8 81.1 312.5Q80.5 312.2 78.6 314Q76.8 315.8 75.8 315.5Q74.8 315.2 72.8 311.2Q70.8 307.2 70.2 304.1Q69.8 301 69.1 300.1Z","M69.8 337.1Q71.8 335 63.6 335Q55.5 335 56.2 336.6Q57 338.2 57 341.5Q57 344.8 57.5 345.6Q58 346.5 57.5 354.4Q57 362.2 56.5 363.1Q56 364 56 365.1Q56 366.2 54.5 369.1Q53 372 52.9 373.8Q52.8 375.5 51.8 376.5Q50.8 377.5 49.8 380.6Q48.8 383.8 47.6 384.8Q46.5 385.8 45.6 385.5Q44.8 385.2 44.4 385.6Q44 386 44.5 387.1Q45 388.2 45.4 394.1Q45.8 400 46.4 401.8Q47 403.5 47 406.1Q47 408.8 47.5 409.6Q48 410.5 48 415.1Q48 419.8 48.9 420.2Q49.8 420.8 51.2 419.4Q52.8 418 53.4 416.8Q54 415.5 54.2 413.6Q54.5 411.8 54.8 415.2Q55 418.8 56.4 420.8Q57.8 422.8 58.4 422.8Q59 422.8 59.4 422.2Q59.8 421.8 59.8 417.5Q59.8 413.2 63.2 402.1Q66.8 391 66.8 389.5Q66.8 388 65.2 385.1Q63.8 382.2 63.4 379.1Q63 376 62.4 374.6Q61.8 373.2 61.8 370.4Q61.8 367.5 62.2 366.6Q62.8 365.8 62.6 364.5Q62.5 363.2 61.6 362.6Q60.8 362 61.2 361Q61.8 360 61.8 357.6Q61.8 355.2 63.6 349.1Q65.5 343 66.6 341.1Q67.8 339.2 69.8 337.1Z","M74 337.1Q73.2 336.2 72.4 336.6Q71.5 337 68.8 341.5Q66 346 65 349Q64 352 64 353.6Q64 355.2 63.5 356.1Q63 357 63 364.9Q63 372.8 63.5 373.6Q64 374.5 64.5 378.1Q65 381.8 65.8 383.8Q66.5 385.8 67 386.1Q67.5 386.5 68 386.4Q68.5 386.2 69.6 384.6Q70.8 383 72.8 378.4Q74.8 373.8 75.8 370.2Q76.8 366.8 76.8 358.4Q76.8 350 76.2 349.1Q75.8 348.2 75.2 343.1Q74.8 338 74 337.1Z","M135 337.4Q134.2 337.2 133.6 338.1Q133 339 132.5 344.6Q132 350.2 131.5 351.1Q131 352 131 357.9Q131 363.8 133 370.4Q135 377 137 381Q139 385 140.1 385.8Q141.2 386.5 142 385.6Q142.8 384.8 143.8 380.1Q144.8 375.5 145.2 374.6Q145.8 373.8 145.8 365.9Q145.8 358 145.2 357.1Q144.8 356.2 144.2 353.1Q143.8 350 142.2 346.9Q140.8 343.8 138.2 340.6Q135.8 337.5 135 337.4Z","M140.8 299.4Q139.8 299 138.9 302.8Q138 306.5 136 310.8Q134 315 133 315.4Q132 315.8 130.9 314.2Q129.8 312.8 128.8 312.4Q127.8 312 127.2 312.8Q126.8 313.5 126.9 315.2Q127 317 128.2 320.4Q129.5 323.8 132.5 329.2Q135.5 334.8 145 334.8Q154.5 334.8 154.6 334.4Q154.8 334 153.9 332.9Q153 331.8 152.4 330.1Q151.8 328.5 151.2 320.8Q150.8 313 147.6 309.2Q144.5 305.5 143.1 302.6Q141.8 299.8 140.8 299.4Z","M145.1 335Q135.8 335 138.8 339Q141.8 343 141.9 344.4Q142 345.8 143.1 346.9Q144.2 348 145.1 350.6Q146 353.2 146 355.1Q146 357 146.5 357.8Q147 358.5 147 364.9Q147 371.2 146.4 372.6Q145.8 374 145.4 377.2Q145 380.5 143.9 383.5Q142.8 386.5 141.9 387.2Q141 388 141 389Q141 390 144.5 401.1Q148 412.2 148.5 417.5Q149 422.8 149.6 423.1Q150.2 423.5 152 420.8Q153.8 418 154 416.6Q154.2 415.2 154.9 417Q155.5 418.8 157 420.1Q158.5 421.5 159.1 421.1Q159.8 420.8 159.8 417.1Q159.8 413.5 160.2 412.6Q160.8 411.8 161.2 404.6Q161.8 397.5 162.4 396.1Q163 394.8 163.4 391.4Q163.8 388 160.8 384.2Q157.8 380.5 156.8 378.5Q155.8 376.5 155.2 373.1Q154.8 369.8 153.2 366.1Q151.8 362.5 152.1 360.9Q152.5 359.2 151.6 356.9Q150.8 354.5 150.8 347.4Q150.8 340.2 151.4 338.8Q152 337.2 153 336.6Q154 336 154.2 335.5Q154.5 335 145.1 335Z","M155.8 336.4Q154.8 336 153.9 337.5Q153 339 153 340.1Q153 341.2 152.5 342.1Q152 343 152 350.4Q152 357.8 152.5 358.6Q153 359.5 153 361.6Q153 363.8 153.5 364.6Q154 365.5 155 370.1Q156 374.8 157 376.1Q158 377.5 158.5 379.2Q159 381 160.2 382.9Q161.5 384.8 162.5 385.1Q163.5 385.5 164.1 384.6Q164.8 383.8 164.8 381.6Q164.8 379.5 165.2 378.6Q165.8 377.8 165.8 368.9Q165.8 360 163.2 352.4Q160.8 344.8 158.8 340.8Q156.8 336.8 155.8 336.4Z","M30.9 179.1Q30.8 178.5 29.5 178.4Q28.2 178.2 27.2 178.9Q26.2 179.5 24.2 184.4Q22.2 189.2 22.1 190.5Q22 191.8 22.5 191.9Q23 192 23.5 191.6Q24 191.2 25.6 188.8Q27.2 186.2 27.4 185.5Q27.5 184.8 28.8 183.6Q30 182.5 30.5 181.1Q31 179.8 30.9 179.1Z","M72.1 72.4Q72 72 71 71.9Q70 71.8 66 73.8Q62 75.8 61.8 76.1Q61.5 76.5 61.6 77.1Q61.8 77.8 63.2 78.5Q64.8 79.2 66.8 79.1Q68.8 79 69 78.6Q69.2 78.2 69.1 77.4Q69 76.5 70.2 75.4Q71.5 74.2 71.9 73.5Q72.2 72.8 72.1 72.4Z","M29.5 159.4Q29 159.2 28.6 159.6Q28.2 160 27.9 161.6Q27.5 163.2 27.5 164.8Q27.5 166.2 28.2 167.1Q29 168 29.8 168Q30.5 168 31.6 167Q32.8 166 33.5 164.8Q34.2 163.5 33.2 162.9Q32.2 162.2 31.1 160.9Q30 159.5 29.5 159.4Z"],"knees":[]},"back":{"w":218,"h":460,"groups":{"Aductores":["M123 250.2Q116.8 248 116.6 249.2Q116.5 250.5 117.5 256Q118.5 261.5 120.1 262.2Q121.8 263 123.4 264.8Q125 266.5 126 268.1Q127 269.8 127.6 270Q128.2 270.2 128.5 269Q128.8 267.8 128.5 261.6Q128.2 255.5 128.8 254Q129.2 252.5 123 250.2Z","M104.1 249.1Q104 247.8 102.5 248.1Q101 248.5 99.1 249.6Q97.2 250.8 93.8 251.6Q90.2 252.5 90.2 253.1Q90.2 253.8 91.2 255.4Q92.2 257 92.2 264Q92.2 271 92.9 270.8Q93.5 270.5 96.2 267.4Q99 264.2 100.5 263.8Q102 263.2 103.1 256.9Q104.2 250.5 104.1 249.1Z"],"Antebrazo y agarre":["M193.6 156.5Q193.2 156.5 192.2 157.2Q191.2 158 190.4 158.2Q189.5 158.5 189.2 160.1Q189 161.8 188 162.9Q187 164 185.8 164.2Q184.5 164.5 183.6 165Q182.8 165.5 180.8 165.1Q178.8 164.8 177.8 164.9Q176.8 165 177.1 170.9Q177.5 176.8 178.5 180.2Q179.5 183.8 181.1 187.5Q182.8 191.2 188.5 200.2Q194.2 209.2 196.2 213.4Q198.2 217.5 199.5 221.2Q200.8 225 202.6 225Q204.5 225 205.6 224.8Q206.8 224.5 208.8 223.4Q210.8 222.2 209.5 214Q208.2 205.8 207.8 194.5Q207.2 183.2 206.8 181.9Q206.2 180.5 206.2 179.5Q206.2 178.5 204.6 174.1Q203 169.8 199.1 163.8Q195.2 157.8 194.6 157.1Q194 156.5 193.6 156.5Z","M31.4 154.9Q31 154.5 29 155.1Q27 155.8 25.6 155.8Q24.2 155.8 21 160Q17.8 164.2 16.2 166.9Q14.8 169.5 13.6 172.5Q12.5 175.5 11.5 180.1Q10.5 184.8 10.5 192.2Q10.5 199.8 10 203.4Q9.5 207 9.5 209.5Q9.5 212 9 215.2Q8.5 218.5 8 219.9Q7.5 221.2 7.5 222.4Q7.5 223.5 10.1 223.6Q12.8 223.8 14.6 224.5Q16.5 225.2 17.4 225Q18.2 224.8 20.8 218.2Q23.2 211.8 29.6 201.4Q36 191 38.1 185.6Q40.2 180.2 40.9 175.1Q41.5 170 40.2 168.9Q39 167.8 37.8 167.2Q36.5 166.8 34.9 164.9Q33.2 163 32.5 161Q31.8 159 31.8 157.1Q31.8 155.2 31.4 154.9Z"],"Core":["M104 123.2Q102.8 122.2 99.8 126.5Q96.8 130.8 96.4 132.4Q96 134 92.4 139Q88.8 144 87.4 145.2Q86 146.5 84.6 147.2Q83.2 148 83.2 148.6Q83.2 149.2 88 155.6Q92.8 162 95.2 167Q97.8 172 98.6 175.4Q99.5 178.8 99.5 181.6Q99.5 184.5 99.2 185.2Q99 186 95.2 189.6Q91.5 193.2 90.8 194.5Q90 195.8 90 196.4Q90 197 90.4 197.2Q90.8 197.5 91.9 197.5Q93 197.5 94.8 198.5Q96.5 199.5 100.6 202.9Q104.8 206.2 104.9 207.8Q105 209.2 106.1 209.8Q107.2 210.2 108.4 210.4Q109.5 210.5 111.6 209.5Q113.8 208.5 114.4 207.4Q115 206.2 117.4 204Q119.8 201.8 122.8 199.8Q125.8 197.8 127.8 196.9Q129.8 196 129.8 195.4Q129.8 194.8 126.4 191.8Q123 188.8 122.1 187.4Q121.2 186 120.8 184.6Q120.2 183.2 120.1 180.8Q120 178.2 121.8 173.2Q123.5 168.2 126.6 163.1Q129.8 158 132.9 154.4Q136 150.8 136.1 150.1Q136.2 149.5 133.4 146.8Q130.5 144 127.6 140.5Q124.8 137 124.1 134.8Q123.5 132.5 120.1 127.8Q116.8 123 116.2 123Q115.8 123 115.2 123.4Q114.8 123.8 114.2 125.5Q113.8 127.2 113.1 128Q112.5 128.8 111.5 129.5Q110.5 130.2 109.8 130.4Q109 130.5 107.8 129.8Q106.5 129 105.9 126.6Q105.2 124.2 104 123.2Z"],"Dorsales":["M156.2 124.8Q156 124.5 151.8 128.6Q147.5 132.8 146.6 133.2Q145.8 133.8 144.4 133.9Q143 134 141.5 134.8Q140 135.5 137.6 135.8Q135.2 136 131 134.5Q126.8 133 125.9 133.1Q125 133.2 124.6 133.6Q124.2 134 124.2 134.8Q124.2 135.5 125.8 137.8Q127.2 140 131.9 144.8Q136.5 149.5 136.4 150.1Q136.2 150.8 133.1 154.4Q130 158 126.9 163.1Q123.8 168.2 122 173.2Q120.2 178.2 120.4 180.8Q120.5 183.2 121 184.6Q121.5 186 122.4 187.4Q123.2 188.8 127.1 192.1Q131 195.5 133.2 195.1Q135.5 194.8 139 194.8Q142.5 194.8 144.6 195.4Q146.8 196 147.2 195.6Q147.8 195.2 147.9 192.2Q148 189.2 147.6 186.9Q147.2 184.5 146.2 181.5Q145.2 178.5 144.8 175.2Q144.2 172 144.8 170.1Q145.2 168.2 145.2 167Q145.2 165.8 146.8 160.4Q148.2 155 149.4 151.8Q150.5 148.5 152.2 145.2Q154 142 154.8 140Q155.5 138 155.2 136.4Q155 134.8 155.6 132.6Q156.2 130.5 156.1 129.1Q156 127.8 156.2 126.4Q156.5 125 156.2 124.8Z","M66.8 127.9Q62.2 123.2 62 123.5Q61.8 123.8 61.6 125Q61.5 126.2 61 127Q60.5 127.8 60.5 128.4Q60.5 129 62.6 135.1Q64.8 141.2 67.5 146.1Q70.2 151 72.4 158.2Q74.5 165.5 74.5 166.6Q74.5 167.8 75 169.5Q75.5 171.2 75.5 173.2Q75.5 175.2 74 181.5Q72.5 187.8 72.6 191.4Q72.8 195 73.2 195.4Q73.8 195.8 76 195.2Q78.2 194.8 81.9 194.9Q85.5 195 87.5 195.5Q89.5 196 90.4 194.6Q91.2 193.2 95 189.6Q98.8 186 99 185.2Q99.2 184.5 99.2 181.6Q99.2 178.8 98.4 175.4Q97.5 172 95 167Q92.5 162 90.1 159Q87.8 156 87.1 154.8Q86.5 153.5 85.2 152.2Q84 151 83.4 149.8Q82.8 148.5 83.2 147.9Q83.8 147.2 85.4 146.4Q87 145.5 87.8 144.8Q88.5 144 92 139.2Q95.5 134.5 95.8 133.2Q96 132 95.8 131.8Q95.5 131.5 94.6 131.6Q93.8 131.8 90.5 133.4Q87.2 135 82.4 135.1Q77.5 135.2 75.8 134.1Q74 133 72.6 132.8Q71.2 132.5 66.8 127.9Z"],"Espalda alta":["M146.1 80.4Q145 79.8 140.2 80.1Q135.5 80.5 131.1 81.5Q126.8 82.5 125.5 83.1Q124.2 83.8 122 86.2Q119.8 88.8 119.4 90.2Q119 91.8 119 93.6Q119 95.5 117.5 100.1Q116 104.8 116 111Q116 117.2 116.5 120Q117 122.8 120.1 127.4Q123.2 132 124 132.5Q124.8 133 125.8 132.9Q126.8 132.8 131 134.2Q135.2 135.8 138 135.4Q140.8 135 142.2 134.2Q143.8 133.5 147 130.1Q150.2 126.8 153.4 122.1Q156.5 117.5 157.6 113.5Q158.8 109.5 160.1 106.5Q161.5 103.5 159.4 101.6Q157.2 99.8 157.5 98.5Q157.8 97.2 155.2 96Q152.8 94.8 151.2 93.2Q149.8 91.8 148.1 88.9Q146.5 86 146.5 84.6Q146.5 83.2 146.9 82.1Q147.2 81 146.1 80.4Z","M74.6 79.2Q72.2 79.2 71.9 79.5Q71.5 79.8 71.5 80.4Q71.5 81 72 82.1Q72.5 83.2 72.6 84.4Q72.8 85.5 72 87Q71.2 88.5 68.5 91.4Q65.8 94.2 61.2 97.4Q56.8 100.5 56.5 101.1Q56.2 101.8 57.9 104.8Q59.5 107.8 60.5 111.9Q61.5 116 64 120.1Q66.5 124.2 69.9 127.6Q73.2 131 73.4 131.6Q73.5 132.2 75.6 133.6Q77.8 135 82.5 134.9Q87.2 134.8 90.5 133.1Q93.8 131.5 95.1 131.1Q96.5 130.8 97.4 129.8Q98.2 128.8 100.5 125Q102.8 121.2 102.5 120.2Q102.2 119.2 102.6 118.4Q103 117.5 103 110.2Q103 103 102.2 101.5Q101.5 100 101.1 96.8Q100.8 93.5 99.8 90.9Q98.8 88.2 97.2 86.5Q95.8 84.8 93.6 83.8Q91.5 82.8 87.6 81.6Q83.8 80.5 81.2 80.4Q78.8 80.2 77.9 79.8Q77 79.2 74.6 79.2Z"],"Gemelos y tobillo":["M152.4 328.1Q140.2 328 139.9 328.2Q139.5 328.5 139.5 329.1Q139.5 329.8 141.5 333.5Q143.5 337.2 143.5 338.9Q143.5 340.5 143 342.1Q142.5 343.8 142.4 345.9Q142.2 348 141.9 348.9Q141.5 349.8 141.2 353.8Q141 357.8 141.2 362Q141.5 366.2 142.6 370.1Q143.8 374 145.2 377.5Q146.8 381 148.5 383.8Q150.2 386.5 152.4 392.8Q154.5 399 154.5 399.6Q154.5 400.2 156 404.8Q157.5 409.2 157.5 410.2Q157.5 411.2 158 412.4Q158.5 413.5 158.5 414.5Q158.5 415.5 159 417.1Q159.5 418.8 159.5 421.4Q159.5 424 159.9 424.4Q160.2 424.8 160.8 424.8Q161.2 424.8 163.9 423.5Q166.5 422.2 167 422.6Q167.5 423 170.4 423.8Q173.2 424.5 173.6 424.1Q174 423.8 173.8 419Q173.5 414.2 173.9 412.5Q174.2 410.8 174.2 408.5Q174.2 406.2 174.8 404.1Q175.2 402 175.9 396.2Q176.5 390.5 176.9 389.6Q177.2 388.8 177.2 387.1Q177.2 385.5 178.1 379.2Q179 373 178.6 367.2Q178.2 361.5 176.6 356Q175 350.5 173 346.2Q171 342 168.6 338Q166.2 334 165.4 331.1Q164.5 328.2 152.4 328.1Z","M82.4 328.2Q82 328 70.1 328.1Q58.2 328.2 57.8 330.2Q57.2 332.2 54 337.4Q50.8 342.5 48.2 347.8Q45.8 353 44.6 356.9Q43.5 360.8 43 364.5Q42.5 368.2 42.5 371.1Q42.5 374 42.9 375.1Q43.2 376.2 43.4 379Q43.5 381.8 44 383.9Q44.5 386 44.5 387.2Q44.5 388.5 45 390Q45.5 391.5 46.1 398.2Q46.8 405 47.1 406.1Q47.5 407.2 47.5 410.6Q47.5 414 47.8 415.1Q48 416.2 47.8 420.6Q47.5 425 47.9 425.2Q48.2 425.5 49.2 425.6Q50.2 425.8 51.6 425.2Q53 424.8 53.6 423.4Q54.2 422 54.9 421.4Q55.5 420.8 56.1 421Q56.8 421.2 58.5 423.2Q60.2 425.2 60.8 425.5Q61.2 425.8 61.9 425.5Q62.5 425.2 62.5 423.8Q62.5 422.2 62.9 419.8Q63.2 417.2 63.8 415.9Q64.2 414.5 64.2 413.5Q64.2 412.5 64.8 411.5Q65.2 410.5 66.8 404.9Q68.2 399.2 70.4 393Q72.5 386.8 74.8 382.6Q77 378.5 78.1 375.8Q79.2 373 80.2 369.5Q81.2 366 81.2 359Q81.2 352 80.8 350.6Q80.2 349.2 80.2 347.8Q80.2 346.2 79.8 344.9Q79.2 343.5 79 340.9Q78.8 338.2 80.8 333.8Q82.8 329.2 82.8 328.9Q82.8 328.5 82.4 328.2Z"],"Glúteos":["M63 226.5Q62.5 227.5 62.6 228.1Q62.8 228.8 64 229.8Q65.2 230.8 66 234.8Q66.8 238.8 67.6 239.8Q68.5 240.8 72 243.6Q75.5 246.5 77.4 247.4Q79.2 248.2 82.2 248.9Q85.2 249.5 88.4 249.4Q91.5 249.2 93.6 248.6Q95.8 248 98.5 246.6Q101.2 245.2 103.4 243.4Q105.5 241.5 106.2 240.5Q107 239.5 107.9 237.4Q108.8 235.2 108.5 227.9Q108.2 220.5 108.8 219.9Q109.2 219.2 109.9 219.4Q110.5 219.5 111 220.2Q111.5 221 111.5 228.2Q111.5 235.5 112.1 237Q112.8 238.5 115.1 241.4Q117.5 244.2 120.9 246.1Q124.2 248 125.8 248.5Q127.2 249 132.4 249.2Q137.5 249.5 140.9 248.4Q144.2 247.2 146.5 245.6Q148.8 244 150.8 240.8Q152.8 237.5 154.4 236.5Q156 235.5 157.5 233.8Q159 232 158.6 230.2Q158.2 228.5 157.4 226.4Q156.5 224.2 156.4 222.6Q156.2 221 155.8 219.9Q155.2 218.8 154.8 216.2Q154.2 213.8 151.8 206.4Q149.2 199 148.5 197.6Q147.8 196.2 145.1 195.6Q142.5 195 139 195Q135.5 195 133.1 195.4Q130.8 195.8 129.5 196.5Q128.2 197.2 127.2 197.5Q126.2 197.8 122 200.8Q117.8 203.8 116.5 205Q115.2 206.2 114.5 207.5Q113.8 208.8 111.8 209.8Q109.8 210.8 108.5 210.6Q107.2 210.5 106.1 210Q105 209.5 104.8 207.9Q104.5 206.2 103.4 205.5Q102.2 204.8 101.1 203.5Q100 202.2 97.2 200.4Q94.5 198.5 93.6 198.1Q92.8 197.8 91.8 197.8Q90.8 197.8 89.4 196.8Q88 195.8 83.1 195.4Q78.2 195 76.6 195.5Q75 196 73.9 196Q72.8 196 72.1 197Q71.5 198 68 208.8Q64.5 219.5 64 222.5Q63.5 225.5 63 226.5Z"],"Hombros":["M71.9 83.1Q71.2 80.8 70.8 80.4Q70.2 80 68.1 79.8Q66 79.5 64.1 78.5Q62.2 77.5 57.9 78Q53.5 78.5 51.8 79Q50 79.5 47.4 80.9Q44.8 82.2 42.5 84.2Q40.2 86.2 37.9 90.1Q35.5 94 34.5 97.6Q33.5 101.2 33.5 103.9Q33.5 106.5 33.8 106.8Q34 107 35.8 106.8Q37.5 106.5 38.5 107.5Q39.5 108.5 40.9 109Q42.2 109.5 46.2 106.8Q50.2 104 54.9 101.4Q59.5 98.8 62.6 96.4Q65.8 94 68.4 91.2Q71 88.5 71.8 87Q72.5 85.5 71.9 83.1Z","M150.5 79Q147.5 80.8 147.1 82Q146.8 83.2 146.8 84.6Q146.8 86 148.4 88.9Q150 91.8 151.4 93.1Q152.8 94.5 154.8 95.2Q156.8 96 158.9 98.1Q161 100.2 170.2 106.5Q179.5 112.8 180.4 113.1Q181.2 113.5 181.9 113.2Q182.5 113 182.9 111.6Q183.2 110.2 183.4 106.4Q183.5 102.5 182.9 99.1Q182.2 95.8 180.8 92.6Q179.2 89.5 177 86.8Q174.8 84 171 81.8Q167.2 79.5 165.8 79Q164.2 78.5 161.2 78.4Q158.2 78.2 155.9 77.8Q153.5 77.2 150.5 79Z"],"Isquiosurales":["M159.6 234.2Q159 233.2 158.5 233.4Q158 233.5 157 234.6Q156 235.8 154.5 236.6Q153 237.5 152.6 238.6Q152.2 239.8 152.9 240.2Q153.5 240.8 153.5 241.2Q153.5 241.8 151.4 244.4Q149.2 247 147.8 248Q146.2 249 142.2 250.5Q138.2 252 134.8 251.9Q131.2 251.8 130.5 252.2Q129.8 252.8 129.1 254.1Q128.5 255.5 128.8 261.6Q129 267.8 128.9 269.1Q128.8 270.5 128.5 270.8Q128.2 271 125 267.1Q121.8 263.2 121 262.9Q120.2 262.5 119.5 262.6Q118.8 262.8 119.1 265.4Q119.5 268 121 273Q122.5 278 126.5 289Q130.5 300 132 304.9Q133.5 309.8 135 316.5Q136.5 323.2 137.8 325.6Q139 328 151.4 327.9Q163.8 327.8 164.1 327.4Q164.5 327 164.4 324.2Q164.2 321.5 163.8 319.6Q163.2 317.8 163.2 315Q163.2 312.2 163.8 311Q164.2 309.8 164.2 308.5Q164.2 307.2 164.8 305.9Q165.2 304.5 166.2 297.9Q167.2 291.2 167.2 280.5Q167.2 269.8 166.8 267.2Q166.2 264.8 166.2 263.1Q166.2 261.5 165.8 260.1Q165.2 258.8 164.2 253Q163.2 247.2 162.9 246.5Q162.5 245.8 161.4 240.5Q160.2 235.2 159.6 234.2Z","M63.1 229.5Q62.5 229.5 61.5 232.1Q60.5 234.8 58.5 243.5Q56.5 252.2 56.5 253.2Q56.5 254.2 56 256Q55.5 257.8 55.5 259.4Q55.5 261 55 262.6Q54.5 264.2 54.4 268Q54.2 271.8 53.9 273.5Q53.5 275.2 54 284Q54.5 292.8 56.9 303Q59.2 313.2 58.8 320.4Q58.2 327.5 70.6 327.6Q83 327.8 83.5 327.2Q84 326.8 85.1 323.9Q86.2 321 87.2 315.1Q88.2 309.2 93.2 295Q98.2 280.8 99.8 275.2Q101.2 269.8 101.6 267.1Q102 264.5 101.6 264.1Q101.2 263.8 100.1 264.1Q99 264.5 96.2 267.6Q93.5 270.8 92.8 271Q92 271.2 91.8 270.9Q91.5 270.5 91.8 269.8Q92 269 92 263Q92 257 90.8 254.6Q89.5 252.2 85 251.8Q80.5 251.2 78.4 250.4Q76.2 249.5 73.4 247.5Q70.5 245.5 69.9 244.8Q69.2 244 69.5 243Q69.8 242 68.1 240.4Q66.5 238.8 65.8 234.8Q65 230.8 64.4 230.1Q63.8 229.5 63.1 229.5Z"],"Trapecios":["M39.1 108.1Q37.5 106.8 36.9 106.8Q36.2 106.8 35 107.5Q33.8 108.2 34.1 110.6Q34.5 113 34.8 113.2Q35 113.5 36 113.4Q37 113.2 38.9 111.8Q40.8 110.2 40.8 109.9Q40.8 109.5 39.1 108.1Z","M106.5 47.8Q103 47.5 98.4 49.8Q93.8 52 94 54.4Q94.2 56.8 93.6 58.5Q93 60.2 92 61.2Q91 62.2 80.5 67.4Q70 72.5 67 74.4Q64 76.2 63.6 77Q63.2 77.8 65.1 78.6Q67 79.5 68.8 79.6Q70.5 79.8 71.2 79.4Q72 79 74.6 79Q77.2 79 78 79.5Q78.8 80 81.2 80.1Q83.8 80.2 87.6 81.4Q91.5 82.5 93.6 83.5Q95.8 84.5 96.6 85.4Q97.5 86.2 98.6 88Q99.8 89.8 100.5 92.2Q101.2 94.8 101.5 97.4Q101.8 100 102.5 101.5Q103.2 103 103.2 110.2Q103.2 117.5 102.9 118.8Q102.5 120 102.9 120.9Q103.2 121.8 104.5 123.2Q105.8 124.8 106.2 126.9Q106.8 129 108.2 129.6Q109.8 130.2 111.5 129Q113.2 127.8 113.9 125.8Q114.5 123.8 115.5 122.8Q116.5 121.8 116.1 119.5Q115.8 117.2 115.8 111Q115.8 104.8 117.2 100.1Q118.8 95.5 118.8 93.6Q118.8 91.8 119.5 89.6Q120.2 87.5 122.2 85.5Q124.2 83.5 125.5 82.9Q126.8 82.2 133.9 80.9Q141 79.5 144.5 79.8Q148 80 150.1 79Q152.2 78 152.6 77.2Q153 76.5 149.1 74Q145.2 71.5 135.8 66.8Q126.2 62 125.2 60.5Q124.2 59 124.2 56Q124.2 53 123.1 52.1Q122 51.2 118.4 49.4Q114.8 47.5 112.4 47.8Q110 48 106.5 47.8Z"],"Tríceps":["M165.9 106.5Q163.8 105.5 162.9 106.9Q162 108.2 161.2 110.4Q160.5 112.5 160.1 115.8Q159.8 119 160.6 124.6Q161.5 130.2 164.1 137.6Q166.8 145 168.8 148.8Q170.8 152.5 173.6 156.5Q176.5 160.5 176.6 162.4Q176.8 164.2 179.6 164.8Q182.5 165.2 183.4 164.8Q184.2 164.2 185.2 164.1Q186.2 164 187.4 163.1Q188.5 162.2 188.9 160.4Q189.2 158.5 191.2 157.4Q193.2 156.2 193.2 154.4Q193.2 152.5 192.8 150Q192.2 147.5 192.2 144.9Q192.2 142.2 191.8 140.4Q191.2 138.5 191.2 137Q191.2 135.5 190.2 131.8Q189.2 128 187.6 124Q186 120 184.6 117.5Q183.2 115 182.9 115Q182.5 115 182 115.6Q181.5 116.2 181 116.2Q180.5 116.2 178.8 114.9Q177 113.5 174.1 111.9Q171.2 110.2 169.6 108.9Q168 107.5 165.9 106.5Z","M54.9 104.8Q54.5 104.5 48.1 108.5Q41.8 112.5 39.5 114.5Q37.2 116.5 36.9 116.5Q36.5 116.5 35.8 115.4Q35 114.2 34.4 114.8Q33.8 115.2 31.8 119.4Q29.8 123.5 28.1 128.6Q26.5 133.8 26.5 135Q26.5 136.2 26 138Q25.5 139.8 25.5 144.1Q25.5 148.5 25 151.6Q24.5 154.8 25 155.1Q25.5 155.5 26.2 155.5Q27 155.5 28.8 154.8Q30.5 154 30.9 154.1Q31.2 154.2 31.6 154.8Q32 155.2 32 157.1Q32 159 32.8 161Q33.5 163 35.2 164.9Q37 166.8 38.9 167.8Q40.8 168.8 41.1 168.5Q41.5 168.2 41.6 164.5Q41.8 160.8 44.5 156.6Q47.2 152.5 49.2 148.6Q51.2 144.8 53.2 139.6Q55.2 134.5 56.6 129.1Q58 123.8 58 118.5Q58 113.2 56.6 109.1Q55.2 105 54.9 104.8Z"],"_":["M160.9 425Q159.8 425.2 159.1 427.4Q158.5 429.5 158.5 431Q158.5 432.5 159.4 435.1Q160.2 437.8 160.2 438.8Q160.2 439.8 158.6 444.4Q157 449 157 450.1Q157 451.2 157.4 452.4Q157.8 453.5 158.4 454.1Q159 454.8 160.8 455.4Q162.5 456 167.2 456Q172 456 174.4 455.1Q176.8 454.2 181.1 454.4Q185.5 454.5 186.4 454.1Q187.2 453.8 187.5 452.8Q187.8 451.8 187.4 451Q187 450.2 183.6 447.4Q180.2 444.5 178.4 441.9Q176.5 439.2 176.1 438.1Q175.8 437 176 433.8Q176.2 430.5 175.1 427.8Q174 425 170 423.8Q166 422.5 164 423.6Q162 424.8 160.9 425Z","M58.2 423.4Q56.8 421.5 56 421.4Q55.2 421.2 54.4 422.9Q53.5 424.5 52.8 425Q52 425.5 51.1 425.8Q50.2 426 48.8 425.9Q47.2 425.8 47 426Q46.8 426.2 46 428.5Q45.2 430.8 45.4 433.6Q45.5 436.5 44.9 438.1Q44.2 439.8 42.9 441.6Q41.5 443.5 39.6 445.4Q37.8 447.2 35.6 448.9Q33.5 450.5 33.2 451.1Q33 451.8 33.2 452.8Q33.5 453.8 34.2 454.1Q35 454.5 40.8 454.5Q46.5 454.5 48.9 455.2Q51.2 456 55.6 456Q60 456 61 455.8Q62 455.5 63.5 454.5Q65 453.5 65.6 451.5Q66.2 449.5 64.9 446.2Q63.5 443 62.9 440.6Q62.2 438.2 62.2 437.4Q62.2 436.5 63.1 434.2Q64 432 63.6 429.8Q63.2 427.5 62.8 426.9Q62.2 426.2 61 425.8Q59.8 425.2 58.2 423.4Z","M10.1 224Q7.8 224 7.4 224.4Q7 224.8 7.1 228.8Q7.2 232.8 6.1 240Q5 247.2 5.2 248.6Q5.5 250 7.5 256.1Q9.5 262.2 12.8 265.4Q16 268.5 17.6 269.2Q19.2 270 19.9 269.2Q20.5 268.5 20.5 267.8Q20.5 267 17.6 261.6Q14.8 256.2 14.6 253.5Q14.5 250.8 15.2 248.5Q16 246.2 16.8 245.8Q17.5 245.2 18.1 245.9Q18.8 246.5 19.1 249.2Q19.5 252 19.9 252.9Q20.2 253.8 21.1 254.8Q22 255.8 22.8 255.5Q23.5 255.2 23.9 254.5Q24.2 253.8 24.2 253Q24.2 252.2 23.6 249.8Q23 247.2 23.1 242.6Q23.2 238 22.2 235.8Q21.2 233.5 19.8 231.1Q18.2 228.8 18 227.2Q17.8 225.8 16.4 225.5Q15 225.2 13.8 224.6Q12.5 224 10.1 224Z","M211.2 223.5Q211 223 210.4 223Q209.8 223 207.9 224Q206 225 203.4 225.4Q200.8 225.8 200.5 227.6Q200.2 229.5 198.5 232Q196.8 234.5 196.1 236.4Q195.5 238.2 195.8 242.8Q196 247.2 195.2 249.6Q194.5 252 194.8 253.6Q195 255.2 195.8 255.6Q196.5 256 197.2 255.4Q198 254.8 198.6 253.2Q199.2 251.8 199.5 249.6Q199.8 247.5 200 246.9Q200.2 246.2 200.9 245.8Q201.5 245.2 202.4 245.9Q203.2 246.5 203.9 249Q204.5 251.5 204.5 253.2Q204.5 255 203.9 256.9Q203.2 258.8 201.5 261.4Q199.8 264 199.1 265.5Q198.5 267 198.5 267.8Q198.5 268.5 199.2 269.2Q200 270 200.9 269.8Q201.8 269.5 205.5 266Q209.2 262.5 210.1 260.6Q211 258.8 211.6 256.8Q212.2 254.8 212.2 253.9Q212.2 253 212.8 251.9Q213.2 250.8 213.5 248.6Q213.8 246.5 212.5 239.6Q211.2 232.8 211.4 228.4Q211.5 224 211.2 223.5Z","M100 6.4Q98.2 7.2 95.8 9.5Q93.2 11.8 91.9 14.2Q90.5 16.8 89.9 19.6Q89.2 22.5 89.2 26.1Q89.2 29.8 88.2 30.2Q87.2 30.8 86.8 31.6Q86.2 32.5 86.4 35Q86.5 37.5 87.1 39.4Q87.8 41.2 88.5 42.2Q89.2 43.2 90.2 43.6Q91.2 44 91.8 44.5Q92.2 45 93 48Q93.8 51 94.6 51Q95.5 51 99.2 49.1Q103 47.2 105 47.2Q107 47.2 107.5 47.5Q108 47.8 111.4 47.5Q114.8 47.2 118.9 49.5Q123 51.8 123.5 51.8Q124 51.8 124.9 48.6Q125.8 45.5 127.4 44Q129 42.5 130.1 39.8Q131.2 37 131.2 34.5Q131.2 32 130.1 30.9Q129 29.8 129.1 26.4Q129.2 23 128.8 20.9Q128.2 18.8 127.1 16.2Q126 13.8 124.8 12.1Q123.5 10.5 121.6 8.9Q119.8 7.2 116.6 6Q113.5 4.8 109.5 4.6Q105.5 4.5 103.6 5Q101.8 5.5 100 6.4Z"]},"lines":["M112.6 48.1Q110.5 48.2 110.4 53.9Q110.2 59.5 111 59.4Q111.8 59.2 112.9 58.1Q114 57 115.4 57Q116.8 57 118.5 57.5Q120.2 58 120.9 59.9Q121.5 61.8 122.9 62.2Q124.2 62.8 124.5 62.2Q124.8 61.8 123.8 59.5Q122.8 57.2 122.8 56Q122.8 54.8 121.9 54Q121 53.2 120.9 52.5Q120.8 51.8 120.4 51.4Q120 51 118.6 50.9Q117.2 50.8 116 49.4Q114.8 48 112.6 48.1Z","M104.9 48Q103 48 100.5 49.2Q98 50.5 96.8 51.8Q95.5 53 95.2 55.6Q95 58.2 94.4 59.5Q93.8 60.8 92.2 62.2Q90.8 63.8 86.9 65.6Q83 67.5 82.2 68.5Q81.5 69.5 80.5 69.4Q79.5 69.2 78.5 69.8Q77.5 70.2 77.1 71.2Q76.8 72.2 77 72.9Q77.2 73.5 77.9 73.5Q78.5 73.5 82.5 72.1Q86.5 70.8 87.8 71.2Q89 71.8 95.9 71.9Q102.8 72 104.9 76.2Q107 80.5 107 86.1Q107 91.8 107.6 92.1Q108.2 92.5 108.5 87.6Q108.8 82.8 110.2 81.2Q111.8 79.8 112.2 76.4Q112.8 73 112 71Q111.2 69 110 68Q108.8 67 108.8 58.5Q108.8 50 107.8 49Q106.8 48 104.9 48Z","M82.8 72.4Q79 73.5 78.5 74.1Q78 74.8 78.2 77.1Q78.5 79.5 80.9 79.6Q83.2 79.8 85.6 80.8Q88 81.8 89.9 81.9Q91.8 82 92.9 82.9Q94 83.8 95.4 84Q96.8 84.2 97.9 85.9Q99 87.5 100 90.5Q101 93.5 101.5 97.1Q102 100.8 102.8 101.1Q103.5 101.5 103.8 100.2Q104 99 105 97.6Q106 96.2 106.8 95.9Q107.5 95.5 107.6 94.8Q107.8 94 107.2 93.1Q106.8 92.2 106.8 86.6Q106.8 81 105 77Q103.2 73 102.5 72.5Q101.8 72 95.1 72Q88.5 72 87.5 71.6Q86.5 71.2 82.8 72.4Z","M119.1 58.6Q117.8 58 116.9 58.2Q116 58.5 115.8 59.5Q115.5 60.5 113.6 60.2Q111.8 60 111.4 60.5Q111 61 111 64.4Q111 67.8 112 70.1Q113 72.5 113 74.4Q113 76.2 112 79.1Q111 82 111 103.4Q111 124.8 111.8 126.2Q112.5 127.8 113 127.5Q113.5 127.2 113.6 125.9Q113.8 124.5 114.8 123.1Q115.8 121.8 115.8 113.1Q115.8 104.5 117.2 99.6Q118.8 94.8 118.9 91.9Q119 89 119.5 88Q120 87 122 85Q124 83 125.2 82.4Q126.5 81.8 130.1 81.2Q133.8 80.8 134.6 80.2Q135.5 79.8 142.6 79.2Q149.8 78.8 150.6 78Q151.5 77.2 151.4 76.8Q151.2 76.2 148 74.4Q144.8 72.5 142.6 71.8Q140.5 71 138.1 69.5Q135.8 68 134.6 68Q133.5 68 131.5 67Q129.5 66 128.6 65Q127.8 64 126.1 64Q124.5 64 123.2 63.4Q122 62.8 121.4 62Q120.8 61.2 120.6 60.2Q120.5 59.2 119.1 58.6Z","M148.2 81.6Q147 83 147 84.4Q147 85.8 148.8 88.8Q150.5 91.8 152.2 93.2Q154 94.8 154.6 94.8Q155.2 94.8 155.5 94.2Q155.8 93.8 154.4 92.2Q153 90.8 152.6 89.5Q152.2 88.2 154.9 86.5Q157.5 84.8 158.8 84.8Q160 84.8 161 86Q162 87.2 164 88Q166 88.8 168.4 88.8Q170.8 88.8 172.2 87.8Q173.8 86.8 173.8 85.8Q173.8 84.8 172.2 83.6Q170.8 82.5 165.8 80.8Q160.8 79 156.9 79Q153 79 151.2 79.6Q149.5 80.2 148.2 81.6Z","M71.5 83.9Q71.5 82.2 70.1 81.1Q68.8 80 67.1 80Q65.5 80 64.6 79.5Q63.8 79 59.9 79Q56 79 51 80.8Q46 82.5 42.8 85.8Q39.5 89 37.2 94Q35 99 35.1 102.8Q35.2 106.5 36.4 106.2Q37.5 106 38.6 107.2Q39.8 108.5 41.5 108.5Q43.2 108.5 43.8 107.4Q44.2 106.2 45.2 106.4Q46.2 106.5 47.6 104.8Q49 103 50.4 102.1Q51.8 101.2 53 101.4Q54.2 101.5 57 99.9Q59.8 98.2 64 94.5Q68.2 90.8 69.9 88.1Q71.5 85.5 71.5 83.9Z","M154.9 87.6Q153.2 88.5 153.4 89.6Q153.5 90.8 160.8 98.5Q168 106.2 169.9 107.1Q171.8 108 173.4 109.4Q175 110.8 178.2 111.6Q181.5 112.5 181.6 108Q181.8 103.5 182.1 102.5Q182.5 101.5 181.6 100.4Q180.8 99.2 180.8 98.1Q180.8 97 180 95Q179.2 93 177.4 90.6Q175.5 88.2 174.2 88.1Q173 88 170.5 88.9Q168 89.8 165.2 88.9Q162.5 88 161.4 86.6Q160.2 85.2 159.1 85.1Q158 85 157.2 85.9Q156.5 86.8 154.9 87.6Z","M79.4 80.5Q73 80 72.6 80.6Q72.2 81.2 73.1 83.2Q74 85.2 73 87.2Q72 89.2 68.4 92.5Q64.8 95.8 60.9 98.1Q57 100.5 56.5 101.8Q56 103 57 104.8Q58 106.5 59.5 111.8Q61 117 63.8 121.4Q66.5 125.8 69.8 129Q73 132.2 75.5 133.5Q78 134.8 82.4 134.8Q86.8 134.8 90.2 133Q93.8 131.2 95.8 129.8Q97.8 128.2 99.8 125Q101.8 121.8 101.8 120.6Q101.8 119.5 102.2 118.6Q102.8 117.8 102.8 110.4Q102.8 103 102.2 102.1Q101.8 101.2 101.2 97.6Q100.8 94 99.8 91.4Q98.8 88.8 96.8 86.6Q94.8 84.5 90.2 82.8Q85.8 81 79.4 80.5Z","M145.2 80.8Q143.8 80 142.4 80Q141 80 140.1 80.5Q139.2 81 136.1 81Q133 81 132.1 81.5Q131.2 82 130.1 82Q129 82 126.5 83.2Q124 84.5 122 86.8Q120 89 119.5 90.5Q119 92 119 93.6Q119 95.2 117.5 100.1Q116 105 116 110.9Q116 116.8 117 119.9Q118 123 119.2 124.9Q120.5 126.8 123.2 129.5Q126 132.2 131 134Q136 135.8 138.4 135.2Q140.8 134.8 144.6 132.5Q148.5 130.2 152.6 125.1Q156.8 120 157.8 116.2Q158.8 112.5 160.2 109.1Q161.8 105.8 161.5 103.9Q161.2 102 159.5 100.2Q157.8 98.5 154.9 96.6Q152 94.8 150 92.2Q148 89.8 146.9 87.5Q145.8 85.2 146.2 83.4Q146.8 81.5 145.2 80.8Z","M45.5 110.9Q45.2 110 43.1 110.8Q41 111.5 37 115.1Q33 118.8 32 120.9Q31 123 29 129.5Q27 136 27 140.6Q27 145.2 26.5 146.1Q26 147 26.1 150.8Q26.2 154.5 27.2 154.1Q28.2 153.8 30.5 149.8Q32.8 145.8 32.8 144.1Q32.8 142.5 35.2 134.5Q37.8 126.5 41.8 119.1Q45.8 111.8 45.5 110.9Z","M55.8 104.9Q54.8 104 53 104.8Q51.2 105.5 51 106.6Q50.8 107.8 49.1 109.4Q47.5 111 46.1 113.9Q44.8 116.8 43.9 117.8Q43 118.8 40.5 124.4Q38 130 36.5 134.5Q35 139 34.5 142.6Q34 146.2 33.5 147.1Q33 148 33 151.6Q33 155.2 32.5 157Q32 158.8 32.8 160.8Q33.5 162.8 34.5 163.6Q35.5 164.5 36 164.5Q36.5 164.5 36.8 163.8Q37 163 39.1 161.4Q41.2 159.8 45 153.9Q48.8 148 51.2 142.4Q53.8 136.8 55.2 131.1Q56.8 125.5 57.8 124.1Q58.8 122.8 58.8 116.4Q58.8 110 57.8 107.9Q56.8 105.8 55.8 104.9Z","M166.5 105.9Q163.5 104.2 162.8 105Q162 105.8 161 108.4Q160 111 160 114.9Q160 118.8 160.5 119.6Q161 120.5 161 122.1Q161 123.8 161.5 124.6Q162 125.5 162.5 129.1Q163 132.8 167 141.9Q171 151 173.4 154Q175.8 157 176.6 158.9Q177.5 160.8 179.5 162.1Q181.5 163.5 183 162.9Q184.5 162.2 184.9 162.9Q185.2 163.5 186 163.6Q186.8 163.8 187.8 162.8Q188.8 161.8 188.8 160.4Q188.8 159 187.8 158Q186.8 157 187.1 155.2Q187.5 153.5 186.1 151.9Q184.8 150.2 184.2 146.6Q183.8 143 181.8 137Q179.8 131 176.8 123.9Q173.8 116.8 171.4 113.1Q169 109.5 169.2 108.5Q169.5 107.5 166.5 105.9Z","M176.6 112.2Q172.5 110 172.2 110.9Q172 111.8 175.5 118.1Q179 124.5 182 133.5Q185 142.5 185 144.1Q185 145.8 185.5 147.2Q186 148.8 188 152.5Q190 156.2 190.5 156.5Q191 156.8 191.5 155.5Q192 154.2 191.9 150.6Q191.8 147 191.2 146.1Q190.8 145.2 190.8 142.1Q190.8 139 190.2 138.1Q189.8 137.2 189.8 135.6Q189.8 134 188.2 129Q186.8 124 185.2 120.9Q183.8 117.8 182.2 116.1Q180.8 114.5 176.6 112.2Z","M61.8 121.8Q61 122 60.5 125.5Q60 129 61 129.9Q62 130.8 64.5 137.4Q67 144 69 146.6Q71 149.2 73.5 150.5Q76 151.8 77.4 151.5Q78.8 151.2 80.5 149.1Q82.2 147 84.5 146.1Q86.8 145.2 91.1 139.2Q95.5 133.2 95.4 132.8Q95.2 132.2 94.6 132.1Q94 132 90.6 133.5Q87.2 135 83.6 135Q80 135 78.9 135.5Q77.8 136 77 135.1Q76.2 134.2 72.1 132Q68 129.8 65.2 125.6Q62.5 121.5 61.8 121.8Z","M156.8 126.8Q156.8 124.8 155.9 124.6Q155 124.5 154.4 125.6Q153.8 126.8 151.2 129.2Q148.8 131.8 146.5 132.9Q144.2 134 141.2 135Q138.2 136 136.9 136Q135.5 136 131 134.6Q126.5 133.2 125.8 134.5Q125 135.8 128.6 140.5Q132.2 145.2 134.1 146.8Q136 148.2 138.5 149.5Q141 150.8 142.9 150.8Q144.8 150.8 145.9 149.4Q147 148 148.2 147.8Q149.5 147.5 151.1 145.1Q152.8 142.8 153.6 140.5Q154.5 138.2 154.2 137.1Q154 136 155.4 132.4Q156.8 128.8 156.8 126.8Z","M103.8 123.4Q102.8 123 101.9 123.9Q101 124.8 98.4 130.2Q95.8 135.8 92.2 140.2Q88.8 144.8 86.5 146.5Q84.2 148.2 84.1 149.1Q84 150 88.4 155.5Q92.8 161 94.9 165.2Q97 169.5 98.5 174.5Q100 179.5 100 181.9Q100 184.2 99.4 185.5Q98.8 186.8 96.2 189.2Q93.8 191.8 92.6 192.4Q91.5 193 91.2 194.5Q91 196 93.4 197Q95.8 198 98.8 200Q101.8 202 103.8 204Q105.8 206 106.1 206.9Q106.5 207.8 107.2 208.1Q108 208.5 108.4 208.1Q108.8 207.8 108.8 169.8Q108.8 131.8 107.4 130.2Q106 128.8 105.4 126.2Q104.8 123.8 103.8 123.4Z","M117 124Q116.2 123.2 115.4 123.6Q114.5 124 113.8 127.1Q113 130.2 112.4 131.4Q111.8 132.5 110.9 133.1Q110 133.8 110 170.2Q110 206.8 110.4 207.2Q110.8 207.8 111.6 207.6Q112.5 207.5 115.8 204.2Q119 201 122.8 198.9Q126.5 196.8 127.6 196.5Q128.8 196.2 129.1 195.4Q129.5 194.5 126.2 191.6Q123 188.8 121.4 186Q119.8 183.2 119.8 180.9Q119.8 178.5 120.8 175Q121.8 171.5 124.4 166.2Q127 161 131.2 155.6Q135.5 150.2 135.4 149.6Q135.2 149 130.6 144.4Q126 139.8 124 136.8Q122 133.8 119.9 129.2Q117.8 124.8 117 124Z","M75.5 152.5Q72.8 152 72.4 152.9Q72 153.8 74 160.1Q76 166.5 76 172.4Q76 178.2 75.5 179.1Q75 180 75 182.1Q75 184.2 74.5 185.1Q74 186 74 189.9Q74 193.8 74.5 194.2Q75 194.8 76.8 194.2Q78.5 193.8 84.1 194.2Q89.8 194.8 94.2 190.2Q98.8 185.8 98.8 181.9Q98.8 178 98.2 175.5Q97.8 173 94.8 167.4Q91.8 161.8 89.4 158.8Q87 155.8 86.8 154.6Q86.5 153.5 85.8 153.1Q85 152.8 84.1 151.5Q83.2 150.2 82.1 150.4Q81 150.5 79.6 151.8Q78.2 153 75.5 152.5Z","M148.4 150.9Q148 150 147.1 150.1Q146.2 150.2 145.2 151.1Q144.2 152 142.4 152Q140.5 152 139.6 151.5Q138.8 151 137.4 151.2Q136 151.5 133.2 154.8Q130.5 158 128.6 161.4Q126.8 164.8 125 167Q123.2 169.2 123 171Q122.8 172.8 121.5 175.6Q120.2 178.5 120.6 179.5Q121 180.5 121 182.6Q121 184.8 122.2 186.8Q123.5 188.8 125.8 191Q128 193.2 129.5 194Q131 194.8 132.4 194.8Q133.8 194.8 134.6 194.2Q135.5 193.8 138.9 193.8Q142.2 193.8 144 194.2Q145.8 194.8 146.2 194.2Q146.8 193.8 146.8 190.9Q146.8 188 146.2 187.1Q145.8 186.2 145.8 184.6Q145.8 183 144.8 179.6Q143.8 176.2 143.8 171.9Q143.8 167.5 144.8 164.6Q145.8 161.8 145.8 160.1Q145.8 158.5 147.2 155.1Q148.8 151.8 148.4 150.9Z","M39 168.1Q38.2 167.2 37.5 167.5Q36.8 167.8 34.2 170.2Q31.8 172.8 30.8 173.2Q29.8 173.8 28 173Q26.2 172.2 26.1 175.2Q26 178.2 24 185.1Q22 192 22.2 193.9Q22.5 195.8 26.4 190.8Q30.2 185.8 32.1 182.4Q34 179 36.6 175.9Q39.2 172.8 39.5 170.9Q39.8 169 39 168.1Z","M180.4 167Q179.8 167 179.4 167.5Q179 168 179 169.4Q179 170.8 179.5 171.9Q180 173 182.4 176Q184.8 179 186.1 181.9Q187.5 184.8 189.1 186.4Q190.8 188 194 193.1Q197.2 198.2 197.8 198.4Q198.2 198.5 198.5 197.2Q198.8 196 196.2 188.1Q193.8 180.2 193.2 176Q192.8 171.8 192.1 171.5Q191.5 171.2 190.5 172.5Q189.5 173.8 187.6 172.9Q185.8 172 184.8 172Q183.8 172 183.2 171.5Q182.8 171 182.6 169.6Q182.5 168.2 181.8 167.6Q181 167 180.4 167Z","M31.9 159.1Q31 156 28 156.5Q25 157 23.8 158Q22.5 159 20.2 162.4Q18 165.8 15.5 171.4Q13 177 13 178.1Q13 179.2 12.5 180.1Q12 181 12 184.6Q12 188.2 11.5 189.1Q11 190 11 200.1Q11 210.2 10.5 211.1Q10 212 10 214.6Q10 217.2 9.5 218.1Q9 219 9 220.4Q9 221.8 9.5 222.2Q10 222.8 11.8 222.6Q13.5 222.5 14.1 221.1Q14.8 219.8 14.8 218.6Q14.8 217.5 16.8 211.6Q18.8 205.8 18.8 204.1Q18.8 202.5 19.8 200.1Q20.8 197.8 20.8 196.6Q20.8 195.5 23.2 186.6Q25.8 177.8 25.8 174.5Q25.8 171.2 26 170.9Q26.2 170.5 26.9 171Q27.5 171.5 29.1 170.9Q30.8 170.2 32 170.4Q33.2 170.5 34.5 169.2Q35.8 168 35.8 167Q35.8 166 34.2 164.1Q32.8 162.2 31.9 159.1Z","M193 158.4Q192.2 158.2 192 161.1Q191.8 164 191.4 164Q191 164 190.9 161.9Q190.8 159.8 190.1 159.5Q189.5 159.2 189.1 161Q188.8 162.8 187.1 163.9Q185.5 165 184.4 168.1Q183.2 171.2 185.6 171.9Q188 172.5 188.6 171.8Q189.2 171 190.1 170.9Q191 170.8 191.6 170.1Q192.2 169.5 192.6 169.9Q193 170.2 193.5 175Q194 179.8 196.5 187.6Q199 195.5 199 197.1Q199 198.8 199.9 201.4Q200.8 204 200.5 205.1Q200.2 206.2 201.6 209.4Q203 212.5 203 213.6Q203 214.8 204 217.1Q205 219.5 205 221.1Q205 222.8 205.6 223.1Q206.2 223.5 207.5 221.6Q208.8 219.8 208.8 216.4Q208.8 213 208.2 212.1Q207.8 211.2 207.8 207.6Q207.8 204 207.2 203.1Q206.8 202.2 206.8 194.6Q206.8 187 206.2 186.1Q205.8 185.2 205.8 182.6Q205.8 180 203.8 174.4Q201.8 168.8 199.5 165.4Q197.2 162 195.5 160.2Q193.8 158.5 193 158.4Z","M39.5 177Q39.2 176.2 38.6 176.4Q38 176.5 35.8 179.2Q33.5 182 27.8 190.4Q22 198.8 19.5 204.9Q17 211 17 212.1Q17 213.2 15.6 217.4Q14.2 221.5 14.6 222.4Q15 223.2 16.2 223.2Q17.5 223.2 20.2 216.6Q23 210 27.9 202.5Q32.8 195 35.2 189.9Q37.8 184.8 38.8 181.2Q39.8 177.8 39.5 177Z","M179.8 176.4Q179.2 176.5 179.1 177.6Q179 178.8 180 181.8Q181 184.8 183 188.9Q185 193 189.4 199.5Q193.8 206 196.9 212.2Q200 218.5 200.6 220.9Q201.2 223.2 202.8 223.4Q204.2 223.5 204.5 221.8Q204.8 220 203.8 217.6Q202.8 215.2 202.8 214.1Q202.8 213 199.8 205.9Q196.8 198.8 194 194.4Q191.2 190 186.8 184Q182.2 178 181.2 177.1Q180.2 176.2 179.8 176.4Z","M68.5 211Q65 222 65 224.5Q65 227 66 227.9Q67 228.8 67.5 232.8Q68 236.8 69.2 238.8Q70.5 240.8 72.2 242.5Q74 244.2 77.5 246Q81 247.8 82.6 247.8Q84.2 247.8 85.1 248.2Q86 248.8 87.9 248.8Q89.8 248.8 93.2 247.8Q96.8 246.8 98.8 245.5Q100.8 244.2 103.5 241.5Q106.2 238.8 106.9 237.5Q107.5 236.2 107.1 234Q106.8 231.8 107.8 230.9Q108.8 230 109 225.1Q109.2 220.2 110.1 220.9Q111 221.5 111 226.1Q111 230.8 113 235.4Q115 240 116.1 240.5Q117.2 241 117.6 242Q118 243 119.5 244.1Q121 245.2 124 246.5Q127 247.8 128.1 247.8Q129.2 247.8 130.1 248.2Q131 248.8 134.4 248.8Q137.8 248.8 141.8 247Q145.8 245.2 147.6 243.4Q149.5 241.5 150.8 238.4Q152 235.2 152.8 234.9Q153.5 234.5 153.4 233.8Q153.2 233 152.2 232.4Q151.2 231.8 151 231.1Q150.8 230.5 152.2 226.6Q153.8 222.8 153.2 221.5Q152.8 220.2 153.2 218.1Q153.8 216 153 215.2Q152.2 214.5 152.4 213.5Q152.5 212.5 151.9 212Q151.2 211.5 151.4 210.5Q151.5 209.5 150 205.4Q148.5 201.2 147.9 200.9Q147.2 200.5 147.4 199.5Q147.5 198.5 145.6 197.2Q143.8 196 138.4 196Q133 196 129.5 197.2Q126 198.5 121.1 202.4Q116.2 206.2 116 208.1Q115.8 210 114.5 210.2Q113.2 210.5 112.1 212.8Q111 215 111 216Q111 217 110.5 217.5Q110 218 109.4 217.5Q108.8 217 108.8 216Q108.8 215 108 213.6Q107.2 212.2 104.8 211.8Q102.2 211.2 102.2 209.8Q102.2 208.2 103 207.5Q103.8 206.8 102.4 206.2Q101 205.8 100.1 204.4Q99.2 203 96 200.6Q92.8 198.2 92.1 199Q91.5 199.8 91 199.8Q90.5 199.8 88.6 197.9Q86.8 196 81.9 196Q77 196 75.5 196.8Q74 197.5 73 198.8Q72 200 68.5 211Z","M68.5 242.6Q66.8 242 66 245.1Q65.2 248.2 65.6 248.9Q66 249.5 66 251.6Q66 253.8 66.5 254.6Q67 255.5 67.5 260.9Q68 266.2 68.5 266.5Q69 266.8 69.9 265.2Q70.8 263.8 71.8 259.1Q72.8 254.5 73.2 253.6Q73.8 252.8 73.8 249.8Q73.8 246.8 72 245Q70.2 243.2 68.5 242.6Z","M155.5 244.5Q155.2 238.2 154.8 238.4Q154.2 238.5 151.6 242.1Q149 245.8 149 249.2Q149 252.8 150 255.6Q151 258.5 151 262.6Q151 266.8 151.8 268.6Q152.5 270.5 153.1 270.1Q153.8 269.8 153.8 264.6Q153.8 259.5 154.2 258.6Q154.8 257.8 154.8 255.1Q154.8 252.5 155.2 251.6Q155.8 250.8 155.5 244.5Z","M102.4 248.5Q102 248 98.1 249.5Q94.2 251 92.6 251Q91 251 90.5 251.5Q90 252 90.1 252.8Q90.2 253.5 91.6 254.5Q93 255.5 93 256.9Q93 258.2 92.5 259.1Q92 260 92.1 265.2Q92.2 270.5 93.2 270.1Q94.2 269.8 98 264.8Q101.8 259.8 101.8 258.6Q101.8 257.5 102.2 256.6Q102.8 255.8 102.8 252.4Q102.8 249 102.4 248.5Z","M123.6 249.6Q119.5 248.2 118.8 249.1Q118 250 118.5 254.9Q119 259.8 121.9 262.9Q124.8 266 126 268.1Q127.2 270.2 127.8 270.4Q128.2 270.5 128.5 265.2Q128.8 260 128.2 259.1Q127.8 258.2 127.8 256.9Q127.8 255.5 128.6 254Q129.5 252.5 128.6 251.8Q127.8 251 123.6 249.6Z","M64 234Q63.2 232 62.8 232.2Q62.2 232.5 61.6 234.2Q61 236 61 237.6Q61 239.2 60 242.1Q59 245 59 247.1Q59 249.2 58 252.1Q57 255 57 257.1Q57 259.2 56 262.6Q55 266 55 278.4Q55 290.8 55.5 291.6Q56 292.5 56 294.1Q56 295.8 57.5 300.6Q59 305.5 59.8 311.5Q60.5 317.5 61.1 317.1Q61.8 316.8 61.8 314.6Q61.8 312.5 62.8 309.1Q63.8 305.8 63.8 302.6Q63.8 299.5 64.2 298.6Q64.8 297.8 64.8 294.6Q64.8 291.5 65.2 290.6Q65.8 289.8 65.8 284.6Q65.8 279.5 66.2 278.6Q66.8 277.8 66.2 268.4Q65.8 259 65.2 258.1Q64.8 257.2 64.8 253.6Q64.8 250 64.2 249.1Q63.8 248.2 63.8 244.9Q63.8 241.5 64.2 240.6Q64.8 239.8 64.8 237.9Q64.8 236 64 234Z","M89.2 251.5Q88.8 251 85.1 251Q81.5 251 79.8 250.4Q78 249.8 76.9 248.9Q75.8 248 74.9 248.5Q74 249 74 251.1Q74 253.2 73.5 254.1Q73 255 72 259.6Q71 264.2 70.4 265.5Q69.8 266.8 68.4 267.6Q67 268.5 66.5 279.4Q66 290.2 65.5 291.1Q65 292 65 295.1Q65 298.2 64.5 299.1Q64 300 64 303.1Q64 306.2 63.5 307.1Q63 308 62.5 312.6Q62 317.2 61.5 318.1Q61 319 61.2 319.8Q61.5 320.5 62.1 320.4Q62.8 320.2 64.5 318.5Q66.2 316.8 68 314.4Q69.8 312 70.8 309.2Q71.8 306.5 73.8 303.2Q75.8 300 76 298.8Q76.2 297.5 77.1 300Q78 302.5 78 304.2Q78 306 78.6 306.2Q79.2 306.5 79.5 306.1Q79.8 305.8 79.8 303.6Q79.8 301.5 84.2 291.6Q88.8 281.8 88.5 280.5Q88.2 279.2 89 278.5Q89.8 277.8 89.8 275.6Q89.8 273.5 90.8 271.1Q91.8 268.8 91.8 263.9Q91.8 259 90.8 256.6Q89.8 254.2 89.8 253.1Q89.8 252 89.2 251.5Z","M136.1 251Q132 251 131.2 251.5Q130.5 252 129.8 253.5Q129 255 129 262.4Q129 269.8 130 271.1Q131 272.5 131 273.6Q131 274.8 132 276.6Q133 278.5 133 279.6Q133 280.8 136 287.1Q139 293.5 139.5 295.2Q140 297 141.4 298.5Q142.8 300 142.9 300.6Q143 301.2 143.5 301.5Q144 301.8 144.6 300.9Q145.2 300 146 300.1Q146.8 300.2 148.4 303.6Q150 307 153.2 311.9Q156.5 316.8 158.8 319.5Q161 322.2 161.8 322.4Q162.5 322.5 162.6 320.8Q162.8 319 161.2 315.6Q159.8 312.2 159.8 311.1Q159.8 310 158.8 307.1Q157.8 304.2 157.8 302.6Q157.8 301 156.8 298.1Q155.8 295.2 155.8 293.1Q155.8 291 155.2 290.1Q154.8 289.2 154.8 286.1Q154.8 283 154.2 282.1Q153.8 281.2 153.8 278.5Q153.8 275.8 152.8 274.9Q151.8 274 151.8 271.5Q151.8 269 151.2 268.1Q150.8 267.2 150.8 263.1Q150.8 259 149.8 256.1Q148.8 253.2 148.8 250.6Q148.8 248 147.9 247.5Q147 247 145.8 248.4Q144.5 249.8 142.4 250.4Q140.2 251 136.1 251Z","M158.6 238.1Q157.8 238 157.4 238.4Q157 238.8 157 245.5Q157 252.2 156.5 253.1Q156 254 156 256.6Q156 259.2 155.5 260.1Q155 261 155 265.6Q155 270.2 154.5 271.1Q154 272 154 276.4Q154 280.8 154.5 281.6Q155 282.5 155 285.6Q155 288.8 155.5 289.6Q156 290.5 156 292.6Q156 294.8 157 297.6Q158 300.5 158 302.1Q158 303.8 158.5 304.6Q159 305.5 159.5 308.6Q160 311.8 160.6 312.6Q161.2 313.5 161.8 313.5Q162.2 313.5 162.5 311.5Q162.8 309.5 163.2 308.6Q163.8 307.8 163.8 306.1Q163.8 304.5 164.2 303.6Q164.8 302.8 165.2 296.6Q165.8 290.5 166.2 289.6Q166.8 288.8 166.8 280.4Q166.8 272 166.2 271.1Q165.8 270.2 165.8 267.6Q165.8 265 165.2 264.1Q164.8 263.2 164.2 258.1Q163.8 253 163.2 252.1Q162.8 251.2 161.8 246.1Q160.8 241 160.1 239.6Q159.5 238.2 158.6 238.1Z","M100.4 265.5Q100 265 99.1 265.1Q98.2 265.2 95.6 268.5Q93 271.8 91.5 275.8Q90 279.8 90 281.5Q90 283.2 89 284.6Q88 286 87.9 287.9Q87.8 289.8 85.2 294.1Q82.8 298.5 81.9 301.1Q81 303.8 81 305.6Q81 307.5 79.9 309.9Q78.8 312.2 79.2 314.1Q79.8 316 79.8 318.4Q79.8 320.8 79.5 320.9Q79.2 321 79 320.4Q78.8 319.8 78.4 315.9Q78 312 77.4 310.6Q76.8 309.2 76.8 307.1Q76.8 305 76.4 304.5Q76 304 75.4 304Q74.8 304 72.6 308.6Q70.5 313.2 68.8 315.9Q67 318.5 63.1 323.1Q59.2 327.8 71 327.8Q82.8 327.8 84.8 321.9Q86.8 316 86.8 313.8Q86.8 311.5 87.2 310.6Q87.8 309.8 87.8 308.5Q87.8 307.2 91.1 297.1Q94.5 287 95.6 284.9Q96.8 282.8 96.8 281.1Q96.8 279.5 97.8 277.6Q98.8 275.8 98.8 274.1Q98.8 272.5 99.8 270.6Q100.8 268.8 100.8 267.4Q100.8 266 100.4 265.5Z","M80.2 331.8Q82.5 328 70.9 328Q59.2 328 59.2 328.2Q59.2 328.5 60.6 329.1Q62 329.8 62.5 331.5Q63 333.2 63 344.9Q63 356.5 60.5 363.1Q58 369.8 58 371Q58 372.2 56.4 375.5Q54.8 378.8 52.2 381.8Q49.8 384.8 48.4 384.9Q47 385 46.5 385.5Q46 386 46 388.9Q46 391.8 46.5 392.6Q47 393.5 47 396.1Q47 398.8 47.5 399.6Q48 400.5 48 404.1Q48 407.8 48.5 408.6Q49 409.5 49 416.6Q49 423.8 49.5 424.2Q50 424.8 50.9 424.5Q51.8 424.2 52.5 423.1Q53.2 422 54.6 417.4Q56 412.8 56.2 412.9Q56.5 413 56.9 416.6Q57.2 420.2 58.8 422.2Q60.2 424.2 61 424Q61.8 423.8 62.2 418.5Q62.8 413.2 66.8 401.1Q70.8 389 70.8 388Q70.8 387 69.9 385.9Q69 384.8 68 382.4Q67 380 67.2 378.6Q67.5 377.2 66.6 374.9Q65.8 372.5 65.8 361.5Q65.8 350.5 66.2 349.6Q66.8 348.8 66.8 346Q66.8 343.2 68.1 339.1Q69.5 335 70.9 332.5Q72.2 330 73.5 330Q74.8 330 75.8 331Q76.8 332 76.9 333.4Q77 334.8 77.5 335.1Q78 335.5 80.2 331.8Z","M121 263.4Q120.2 263.2 120.1 265.1Q120 267 127.5 288.6Q135 310.2 135.1 312.6Q135.2 315 136.5 319.2Q137.8 323.5 138.8 325.5Q139.8 327.5 151.2 327.6Q162.8 327.8 162.8 326.9Q162.8 326 158.9 321.4Q155 316.8 154.4 315.2Q153.8 313.8 152.2 312.1Q150.8 310.5 149 307.4Q147.2 304.2 146.4 304.6Q145.5 305 144.8 306.9Q144 308.8 143.9 314.2Q143.8 319.8 143.4 319.8Q143 319.8 143 317.1Q143 314.5 142.4 313.4Q141.8 312.2 141.2 308Q140.8 303.8 139.2 300.6Q137.8 297.5 136.9 294Q136 290.5 134.4 287.9Q132.8 285.2 131.4 279.9Q130 274.5 127.2 270.4Q124.5 266.2 123.1 264.9Q121.8 263.5 121 263.4Z","M156.2 328Q149.8 328 152.8 334.9Q155.8 341.8 155.9 344.4Q156 347 157 349.1Q158 351.2 158 360.4Q158 369.5 157.1 372.4Q156.2 375.2 156.5 376.5Q156.8 377.8 156.4 378.4Q156 379 156 380.6Q156 382.2 154 385.6Q152 389 154 394.1Q156 399.2 156.5 402.6Q157 406 158 408.1Q159 410.2 159 412Q159 413.8 159.6 415.1Q160.2 416.5 160.6 419.6Q161 422.8 161.4 423.1Q161.8 423.5 162.4 423.2Q163 423 164.4 420.5Q165.8 418 165.2 416.8Q164.8 415.5 165.1 412.1Q165.5 408.8 166.2 413.4Q167 418 167.6 419.2Q168.2 420.5 170.1 422Q172 423.5 172.4 423.1Q172.8 422.8 172.8 415.6Q172.8 408.5 173.2 407.6Q173.8 406.8 173.8 404.1Q173.8 401.5 174.2 400.6Q174.8 399.8 174.8 396.1Q174.8 392.5 175.2 391.6Q175.8 390.8 175.8 388.9Q175.8 387 173.1 384.6Q170.5 382.2 169.4 380.8Q168.2 379.2 166 374.4Q163.8 369.5 163.8 367.6Q163.8 365.8 162.8 362.6Q161.8 359.5 161.8 356.2Q161.8 353 161.2 352.1Q160.8 351.2 160.8 346.1Q160.8 341 160.2 340.1Q159.8 339.2 159.8 338Q159.8 336.8 160.8 335.9Q161.8 335 161.2 332.4Q160.8 329.8 161.8 328.9Q162.8 328 156.2 328Z","M144.5 328.1Q140.2 328.2 142.1 331.5Q144 334.8 144.8 334.5Q145.5 334.2 146.2 332.1Q147 330 147.9 329Q148.8 328 144.5 328.1Z","M61.4 331.6Q61 331.2 59.6 331.9Q58.2 332.5 54.6 338.1Q51 343.8 48 350.9Q45 358 45 359.6Q45 361.2 44.5 362.1Q44 363 44 370.9Q44 378.8 44.5 379.6Q45 380.5 45 382.1Q45 383.8 45.5 384.2Q46 384.8 47.9 384.5Q49.8 384.2 51.8 381.6Q53.8 379 55.8 374.9Q57.8 370.8 58.8 367.1Q59.8 363.5 60.8 361.6Q61.8 359.8 61.8 358.6Q61.8 357.5 62.2 356.6Q62.8 355.8 62.8 348.9Q62.8 342 62.2 341.1Q61.8 340.2 61.8 336.1Q61.8 332 61.4 331.6Z","M74.8 332Q73.8 331 73 331.2Q72.2 331.5 71.1 334.2Q70 337 68 344Q66 351 66 361.4Q66 371.8 66.5 372.6Q67 373.5 68 378.6Q69 383.8 70 384.8Q71 385.8 71.8 385.5Q72.5 385.2 74.6 381.1Q76.8 377 78.8 370.9Q80.8 364.8 80.8 359.4Q80.8 354 79.8 350.6Q78.8 347.2 78.8 344.6Q78.8 342 77.2 337.5Q75.8 333 74.8 332Z","M150.2 333.1Q148.8 331.2 147.4 333.1Q146 335 145 338.5Q144 342 144 343.6Q144 345.2 143 348.6Q142 352 142 357.9Q142 363.8 142.5 364.6Q143 365.5 143 367.1Q143 368.8 145 374.2Q147 379.8 148.8 382.8Q150.5 385.8 151.4 386.1Q152.2 386.5 153.5 384.6Q154.8 382.8 155.2 379.1Q155.8 375.5 156.2 374.6Q156.8 373.8 156.8 372.1Q156.8 370.5 157.2 369.6Q157.8 368.8 157.8 360.4Q157.8 352 154.8 343.5Q151.8 335 150.2 333.1Z","M163 331.2Q162.5 331.2 162.2 334.2Q162 337.2 161.5 338.1Q161 339 161 344.9Q161 350.8 161.5 351.6Q162 352.5 162 355.6Q162 358.8 162.5 359.6Q163 360.5 163 362.1Q163 363.8 166.2 371.8Q169.5 379.8 171.8 382.5Q174 385.2 174.9 385.5Q175.8 385.8 176.2 385.2Q176.8 384.8 176.8 382.6Q176.8 380.5 177.2 379.6Q177.8 378.8 177.8 370.9Q177.8 363 175.2 355.4Q172.8 347.8 168.8 340.2Q164.8 332.8 164.1 332Q163.5 331.2 163 331.2Z","M104.9 102.1Q104.5 101.8 103.9 102.1Q103.2 102.5 103.2 110Q103.2 117.5 103 118.5Q102.8 119.5 103.1 119.9Q103.5 120.2 104.2 120.1Q105 120 105.5 119.1Q106 118.2 107 118.1Q108 118 108.1 116.4Q108.2 114.8 108.8 114Q109.2 113.2 109 112.5Q108.8 111.8 107.8 111.8Q106.8 111.8 106 110.9Q105.2 110 105.2 106.2Q105.2 102.5 104.9 102.1Z","M37.1 106.9Q36.5 106.8 36 107.2Q35.5 107.8 35.5 109.6Q35.5 111.5 36.4 111.9Q37.2 112.2 38.5 111.6Q39.8 111 40 110.2Q40.2 109.5 39 108.2Q37.8 107 37.1 106.9Z","M77.5 77.1Q77.8 76.2 77 75.1Q76.2 74 75.9 72.5Q75.5 71 74.8 70.9Q74 70.8 72.8 71.8Q71.5 72.8 70.8 72.8Q70 72.8 67.1 74.6Q64.2 76.5 64.2 77.1Q64.2 77.8 66 78.5Q67.8 79.2 68.6 79.2Q69.5 79.2 70.5 78.2Q71.5 77.2 72.6 77.8Q73.8 78.2 75.5 78.1Q77.2 78 77.5 77.1Z","M106.9 98Q105.8 97.8 105.4 98Q105 98.2 104.5 99.8Q104 101.2 104.2 101.9Q104.5 102.5 104.5 106.4Q104.5 110.2 105.1 111.1Q105.8 112 106.9 112.1Q108 112.2 108.6 111.8Q109.2 111.2 109.2 105.2Q109.2 99.2 108.6 98.8Q108 98.2 106.9 98Z","M106.4 117.8Q105.8 117.5 105.1 118Q104.5 118.5 104.5 120.6Q104.5 122.8 105.2 123.5Q106 124.2 106.4 126.5Q106.8 128.8 107.6 129Q108.5 129.2 108.9 128.9Q109.2 128.5 109.2 124.9Q109.2 121.2 108.4 120.6Q107.5 120 107.2 119Q107 118 106.4 117.8Z","M40.5 163Q39.8 162.5 38.2 163.8Q36.8 165 36.6 165.5Q36.5 166 38.5 167Q40.5 168 40.9 167.6Q41.2 167.2 41.2 165.4Q41.2 163.5 40.5 163Z"],"knees":[]},"side":{"w":107,"h":466,"groups":{"Antebrazo y agarre":["M72.9 204.4Q70.5 202.2 70.2 202.8Q70 203.2 71 205.8Q72 208.2 72.8 209.4Q73.5 210.5 73.9 210.6Q74.2 210.8 74.8 208.6Q75.2 206.5 72.9 204.4Z","M33.8 182.4Q33.5 182.5 32 187.6Q30.5 192.8 30.6 193.2Q30.8 193.8 31.1 194Q31.5 194.2 36.5 194.2Q41.5 194.2 41.6 193.6Q41.8 193 41.1 191.9Q40.5 190.8 38.5 188.2Q36.5 185.8 35.8 184.4Q35 183 34.5 182.6Q34 182.2 33.8 182.4Z","M41.1 146.5Q40.2 146.2 39.4 147.6Q38.5 149 38.4 154.1Q38.2 159.2 37.4 159.5Q36.5 159.8 34.6 157.9Q32.8 156 31.5 155.8Q30.2 155.5 29.9 156.4Q29.5 157.2 29.5 160.8Q29.5 164.2 31 168.4Q32.5 172.5 34.6 176.2Q36.8 180 42.6 188.6Q48.5 197.2 51.4 200.9Q54.2 204.5 58 210.4Q61.8 216.2 62.5 216.4Q63.2 216.5 64.5 215.6Q65.8 214.8 67.8 214.1Q69.8 213.5 70.1 213Q70.5 212.5 68.9 208.2Q67.2 204 65.8 199.1Q64.2 194.2 64.2 193.5Q64.2 192.8 63.6 191.4Q63 190 61.6 180Q60.2 170 58.6 165.9Q57 161.8 54.8 158.2Q52.5 154.8 50 152.4Q47.5 150 46 149.4Q44.5 148.8 43.2 147.8Q42 146.8 41.1 146.5Z"],"Bíceps":["M48.1 104.4Q47.5 104 44.6 107Q41.8 110 40.2 112Q38.8 114 37.8 116Q36.8 118 36.8 120Q36.8 122 37.1 122.9Q37.5 123.8 37.5 125.8Q37.5 127.8 38 128.9Q38.5 130 38.5 133.6Q38.5 137.2 39.1 141Q39.8 144.8 40.2 145.4Q40.8 146 42.6 147.2Q44.5 148.5 46.1 149.1Q47.8 149.8 48.4 149.1Q49 148.5 50.6 142.5Q52.2 136.5 52.5 134.8Q52.8 133 52.8 128.5Q52.8 124 52.5 120.6Q52.2 117.2 51.2 113Q50.2 108.8 49.5 106.8Q48.8 104.8 48.1 104.4Z"],"Core":["M58 118.9Q56 117 55.8 117.2Q55.5 117.5 55.9 124Q56.2 130.5 55.8 133.9Q55.2 137.2 53.8 143Q52.2 148.8 53.6 150.4Q55 152 56.2 154.1Q57.5 156.2 60.1 162.2Q62.8 168.2 63.4 170.9Q64 173.5 65 181.2Q66 189 66.8 191.8Q67.5 194.5 68.4 195.8Q69.2 197 69.1 198.2Q69 199.5 69.8 200.6Q70.5 201.8 72.6 203.5Q74.8 205.2 75 205Q75.2 204.8 75.4 202.9Q75.5 201 76.4 197.5Q77.2 194 77.2 192.4Q77.2 190.8 77.6 189Q78 187.2 78.1 182Q78.2 176.8 78 174Q77.8 171.2 78.5 166.9Q79.2 162.5 79.2 157.2Q79.2 152 79.8 149.6Q80.2 147.2 80.2 144.6Q80.2 142 80.5 141Q80.8 140 80.4 134.6Q80 129.2 79.4 127.8Q78.8 126.2 77.4 126.6Q76 127 74 127Q72 127 68 125.2Q64 123.5 62 122.1Q60 120.8 58 118.9Z"],"Cuádriceps":["M57.8 215.4Q57 214.8 56 215Q55 215.2 53.6 214.9Q52.2 214.5 51.1 214.6Q50 214.8 48.8 215.2Q47.5 215.8 45.8 217.2Q44 218.8 42.5 220.4Q41 222 38.2 227.2Q35.5 232.5 34.6 233.5Q33.8 234.5 32 239.4Q30.2 244.2 29 245.2Q27.8 246.2 27.8 246.8Q27.8 247.2 28.8 248.1Q29.8 249 30 250.5Q30.2 252 31 253Q31.8 254 31.5 254.6Q31.2 255.2 31.2 258Q31.2 260.8 31.5 262Q31.8 263.2 32.6 264.8Q33.5 266.2 34 267.9Q34.5 269.5 34.5 270.4Q34.5 271.2 34 272.6Q33.5 274 34 275Q34.5 276 34.8 277.4Q35 278.8 34.5 279.5Q34 280.2 33.4 280.5Q32.8 280.8 32.2 282.5Q31.8 284.2 31 285Q30.2 285.8 27.8 287.2Q25.2 288.8 25.4 290Q25.5 291.2 26.5 294.5Q27.5 297.8 27.5 298.6Q27.5 299.5 28.5 302.4Q29.5 305.2 29.6 310Q29.8 314.8 29.6 316.8Q29.5 318.8 28.5 323Q27.5 327.2 25.1 332.8Q22.8 338.2 23 338.5Q23.2 338.8 24.2 338.8Q25.2 338.8 27.1 338.1Q29 337.5 30 337.5Q31 337.5 31.9 338.1Q32.8 338.8 34.6 342.6Q36.5 346.5 36.5 347.6Q36.5 348.8 37 349.9Q37.5 351 37.4 353.2Q37.2 355.5 38 356.9Q38.8 358.2 39.5 358Q40.2 357.8 40.9 356.1Q41.5 354.5 41.5 353Q41.5 351.5 42.6 348.9Q43.8 346.2 44.4 345.6Q45 345 47 345Q49 345 49.1 343.8Q49.2 342.5 49.8 341.6Q50.2 340.8 50.9 338.4Q51.5 336 54.2 330Q57 324 57.5 321.6Q58 319.2 58 316.8Q58 314.2 60.1 309.1Q62.2 304 63.8 296Q65.2 288 66.8 283.9Q68.2 279.8 68.8 276.1Q69.2 272.5 70.2 268.2Q71.2 264 71.8 259.5Q72.2 255 70.6 253.1Q69 251.2 68.1 249.5Q67.2 247.8 66.8 245.8Q66.2 243.8 64.8 240.9Q63.2 238 62.2 234.6Q61.2 231.2 61.1 226.5Q61 221.8 60.8 220.8Q60.5 219.8 59.5 217.9Q58.5 216 57.8 215.4Z"],"Gemelos y tobillo":["M31.8 338.2Q31 337.8 30 337.8Q29 337.8 27.8 338.2Q26.5 338.8 24.1 339.1Q21.8 339.5 18.1 346.1Q14.5 352.8 13 357.9Q11.5 363 11.5 367.5Q11.5 372 12.6 376.1Q13.8 380.2 15.6 384.2Q17.5 388.2 18.5 394.8Q19.5 401.2 20.9 407.6Q22.2 414 22.4 416.6Q22.5 419.2 23 421.5Q23.5 423.8 23.5 426.4Q23.5 429 24 429.4Q24.5 429.8 25.4 429.9Q26.2 430 27.8 431Q29.2 432 29.9 431.9Q30.5 431.8 31.2 431Q32 430.2 33.8 426.5Q35.5 422.8 36 422.2Q36.5 421.8 37.2 421.8Q38 421.8 39.5 422.6Q41 423.5 41.9 423.4Q42.8 423.2 42.5 421.8Q42.2 420.2 42.2 415.8Q42.2 411.2 42.8 407.8Q43.2 404.2 43.2 402Q43.2 399.8 43.8 397.5Q44.2 395.2 44.4 392.9Q44.5 390.5 44.9 389.5Q45.2 388.5 45.2 387.2Q45.2 386 45.8 384.5Q46.2 383 46.8 379Q47.2 375 47.8 373.1Q48.2 371.2 48.8 365.9Q49.2 360.5 49.1 353.2Q49 346 48.2 345.6Q47.5 345.2 46.4 345.2Q45.2 345.2 44.6 345.8Q44 346.2 42.9 348.9Q41.8 351.5 41.8 353Q41.8 354.5 41.1 356.1Q40.5 357.8 39.8 358.2Q39 358.8 38.4 358.1Q37.8 357.5 37.4 356.5Q37 355.5 37.1 353.2Q37.2 351 36.8 349.9Q36.2 348.8 36.2 347.6Q36.2 346.5 35.9 345.4Q35.5 344.2 34 341.5Q32.5 338.8 31.8 338.2Z"],"Glúteos":["M42.5 195.4Q40.8 194.5 35.4 194.5Q30 194.5 26.8 198.4Q23.5 202.2 21.6 205.6Q19.8 209 19.1 210.8Q18.5 212.5 17.6 217.1Q16.8 221.8 17.1 226.5Q17.5 231.2 18.5 234.4Q19.5 237.5 20.6 239.8Q21.8 242 23.6 244.5Q25.5 247 26.5 246.6Q27.5 246.2 28.8 245.2Q30 244.2 31.8 239.4Q33.5 234.5 34.4 233.5Q35.2 232.5 38 227.2Q40.8 222 42.2 220.4Q43.8 218.8 46.1 216.9Q48.5 215 49.8 214.6Q51 214.2 52.6 214.6Q54.2 215 55.1 214.8Q56 214.5 56 213.9Q56 213.2 55.2 211.8Q54.5 210.2 50 204.5Q45.5 198.8 44.9 197.5Q44.2 196.2 42.5 195.4Z"],"Hombros":["M50.1 82Q49 79.2 47.5 78.1Q46 77 42.5 75.2Q39 73.5 38.4 73.5Q37.8 73.5 36.6 74.2Q35.5 75 33.8 74.9Q32 74.8 28.5 75.8Q25 76.8 23.6 76.5Q22.2 76.2 21.4 76.5Q20.5 76.8 19 79.5Q17.5 82.2 16.5 84.9Q15.5 87.5 14.6 92.4Q13.8 97.2 13.8 100.2Q13.8 103.2 14.1 105.6Q14.5 108 15.1 109.9Q15.8 111.8 16.4 112.6Q17 113.5 17.8 113.1Q18.5 112.8 19 111.8Q19.5 110.8 19.6 108.9Q19.8 107 20.8 105Q21.8 103 22.4 103.1Q23 103.2 24.4 104.8Q25.8 106.2 27.1 107.1Q28.5 108 31.4 110.8Q34.2 113.5 34.9 113.6Q35.5 113.8 36 113.4Q36.5 113 37.5 111.5Q38.5 110 42.4 105.8Q46.2 101.5 48.5 96.9Q50.8 92.2 51 91.2Q51.2 90.2 51.2 87.5Q51.2 84.8 50.1 82Z"],"Isquiosurales":["M28.1 248Q26.8 247 26 247.2Q25.2 247.5 25 247.9Q24.8 248.2 24.6 251.6Q24.5 255 23.6 261.2Q22.8 267.5 22.8 271.1Q22.8 274.8 23.1 276.4Q23.5 278 23.5 279.9Q23.5 281.8 24.2 284.8Q25 287.8 25.5 287.8Q26 287.8 28.1 286.6Q30.2 285.5 31 284.6Q31.8 283.8 32.1 282.2Q32.5 280.8 33.6 279.8Q34.8 278.8 34.5 277.4Q34.2 276 33.8 275Q33.2 274 33.8 272.6Q34.2 271.2 34.2 270.4Q34.2 269.5 33.8 267.9Q33.2 266.2 32.4 264.8Q31.5 263.2 31.2 262Q31 260.8 31 258Q31 255.2 31.2 254.6Q31.5 254 30.8 253Q30 252 29.8 250.5Q29.5 249 28.1 248Z"],"Pecho":["M52.8 80Q50.5 80.5 50.2 80.9Q50 81.2 50.2 82.1Q50.5 83 52 84.6Q53.5 86.2 53.5 89.1Q53.5 92 53 93.8Q52.5 95.5 51.1 98.1Q49.8 100.8 51.6 104.8Q53.5 108.8 55.4 111.2Q57.2 113.8 59.4 115.9Q61.5 118 63.9 119.8Q66.2 121.5 69 122.8Q71.8 124 74.6 124.1Q77.5 124.2 78.4 125Q79.2 125.8 79.6 125.6Q80 125.5 81.6 122.6Q83.2 119.8 83.5 116.2Q83.8 112.8 83.4 110.8Q83 108.8 81.2 105.2Q79.5 101.8 77.4 98.9Q75.2 96 72.9 93.5Q70.5 91 63.6 85.4Q56.8 79.8 55.9 79.6Q55 79.5 52.8 80Z"],"Trapecios":["M47.5 46.1Q46.8 44.8 46.2 44.9Q45.8 45 44.2 47Q42.8 49 41.5 50.1Q40.2 51.2 38.2 52.2Q36.2 53.2 33.8 53.4Q31.2 53.5 30.9 58.1Q30.5 62.8 29.9 64.5Q29.2 66.2 28.2 68Q27.2 69.8 24.8 72.1Q22.2 74.5 22.1 75.1Q22 75.8 22.2 76Q22.5 76.2 23.8 76.4Q25 76.5 28.5 75.5Q32 74.5 33.6 74.6Q35.2 74.8 36.8 73.9Q38.2 73 40.4 68.4Q42.5 63.8 42.6 61.9Q42.8 60 44.1 57.9Q45.5 55.8 45.2 53.6Q45 51.5 45.5 50.5Q46 49.5 47.1 48.5Q48.2 47.5 47.5 46.1Z"],"Tríceps":["M22.5 103.6Q21.8 103.5 20.9 105.2Q20 107 19.9 108.9Q19.8 110.8 19 112.1Q18.2 113.5 18.4 118.1Q18.5 122.8 19 124.8Q19.5 126.8 24.1 138.5Q28.8 150.2 29.6 151.4Q30.5 152.5 30.5 153.5Q30.5 154.5 31.6 155.1Q32.8 155.8 34.2 157.4Q35.8 159 36.8 159.2Q37.8 159.5 38 159.1Q38.2 158.8 38.2 153.9Q38.2 149 39 147.1Q39.8 145.2 39 141.2Q38.2 137.2 38.2 133.6Q38.2 130 37.8 128.9Q37.2 127.8 36.9 123.2Q36.5 118.8 35.4 116.9Q34.2 115 34.1 114.2Q34 113.5 31.2 110.9Q28.5 108.2 27.1 107.4Q25.8 106.5 24.5 105.1Q23.2 103.8 22.5 103.6Z"],"_":["M20.6 442.5Q18.8 448 19.1 450.2Q19.5 452.5 20.2 453.5Q21 454.5 24.2 455.4Q27.5 456.2 31.5 456.2Q35.5 456.2 36.4 455.9Q37.2 455.5 40 455.2Q42.8 455 48.6 455.6Q54.5 456.2 64.1 456.1Q73.8 456 74.5 455.8Q75.2 455.5 78.4 455.4Q81.5 455.2 82.1 455Q82.8 454.8 83.5 453.6Q84.2 452.5 84 451.8Q83.8 451 82.6 450.1Q81.5 449.2 78.5 448.4Q75.5 447.5 74.5 447.5Q73.5 447.5 70.5 446.5Q67.5 445.5 57.2 439.8Q47 434 45.6 432.5Q44.2 431 43.5 427.6Q42.8 424.2 41.8 424Q40.8 423.8 39.4 422.9Q38 422 37.4 422Q36.8 422 36.2 422.4Q35.8 422.8 34.4 425.9Q33 429 31.6 430.6Q30.2 432.2 29.8 432.2Q29.2 432.2 27.4 431.1Q25.5 430 24.4 430.1Q23.2 430.2 22.9 433.6Q22.5 437 20.6 442.5Z","M68.1 214.4Q65.5 215.2 64.1 216.2Q62.8 217.2 63.1 218.5Q63.5 219.8 63.5 222.4Q63.5 225 64 228.6Q64.5 232.2 66.8 237.6Q69 243 71.8 246.2Q74.5 249.5 74.9 250.9Q75.2 252.2 76.1 252.4Q77 252.5 77.8 253.6Q78.5 254.8 79.5 254.9Q80.5 255 81.4 254Q82.2 253 82.4 251.5Q82.5 250 82.4 247.6Q82.2 245.2 81.4 242.5Q80.5 239.8 80.5 239.1Q80.5 238.5 80.9 237.9Q81.2 237.2 81.1 236.4Q81 235.5 79.6 231.5Q78.2 227.5 75.1 221.2Q72 215 71.4 214.2Q70.8 213.5 68.1 214.4Z","M45.4 4.6Q42.2 4.8 40.4 5.2Q38.5 5.8 36 7Q33.5 8.2 31.9 9.6Q30.2 11 29 12.6Q27.8 14.2 26.8 16.2Q25.8 18.2 25.1 20.4Q24.5 22.5 24.5 28Q24.5 33.5 25.5 36.8Q26.5 40 28.4 44.4Q30.2 48.8 30.6 50.8Q31 52.8 33.1 53Q35.2 53.2 36.4 52.9Q37.5 52.5 39.2 51.5Q41 50.5 43.5 47.5Q46 44.5 46.8 44.8Q47.5 45 48 46.4Q48.5 47.8 47.4 48.6Q46.2 49.5 45.9 50.2Q45.5 51 45.4 52.1Q45.2 53.2 45.5 54.6Q45.8 56 44.4 58Q43 60 42.9 61.9Q42.8 63.8 40.8 68.1Q38.8 72.5 39.4 73.2Q40 74 43 75.4Q46 76.8 47.8 78.1Q49.5 79.5 51.1 79.8Q52.8 80 54.1 79.5Q55.5 79 55 76.6Q54.5 74.2 54.5 72Q54.5 69.8 55.5 66Q56.5 62.2 58.2 60.2Q60 58.2 62.2 58.8Q64.5 59.2 65.9 59.2Q67.2 59.2 68.1 58.8Q69 58.2 69.6 56.9Q70.2 55.5 70.6 52.4Q71 49.2 71.5 48.1Q72 47 72.1 45.8Q72.2 44.5 73.6 43.2Q75 42 75.1 41.5Q75.2 41 73.2 36.5Q71.2 32 71.5 30.5Q71.8 29 71.5 25.9Q71.2 22.8 70.1 19.9Q69 17 67.6 15Q66.2 13 63.6 10.8Q61 8.5 59 7.5Q57 6.5 52.8 5.5Q48.5 4.5 45.4 4.6Z"]},"lines":["M53.5 82.1Q51.2 82.2 51.6 83.4Q52 84.5 52 89.9Q52 95.2 51 96.5Q50 97.8 49.5 99.8Q49 101.8 49.9 102.9Q50.8 104 51.6 106.4Q52.5 108.8 55 112.2Q57.5 115.8 60.8 118.5Q64 121.2 67.5 123Q71 124.8 74.9 124.5Q78.8 124.2 79.8 123.1Q80.8 122 81.8 119.4Q82.8 116.8 82.8 114.4Q82.8 112 82.2 111.1Q81.8 110.2 81.8 109.1Q81.8 108 79.8 104.4Q77.8 100.8 75.5 97.9Q73.2 95 68.5 90.8Q63.8 86.5 59.8 84.2Q55.8 82 53.5 82.1Z","M58.1 216.8Q56.8 216 55.9 216.5Q55 217 55 218.9Q55 220.8 56 223.6Q57 226.5 57 240.9Q57 255.2 56.5 256.1Q56 257 56 261.1Q56 265.2 55.5 266.1Q55 267 55 272.6Q55 278.2 54.5 279.1Q54 280 54 284.1Q54 288.2 53.5 289.1Q53 290 53 293.6Q53 297.2 52.5 298.1Q52 299 52.2 300.9Q52.5 302.8 53.4 302.2Q54.2 301.8 55.6 299.4Q57 297 59.6 293.9Q62.2 290.8 64 287.2Q65.8 283.8 65.8 282.6Q65.8 281.5 66.8 279.6Q67.8 277.8 67.8 275.6Q67.8 273.5 68.8 270.6Q69.8 267.8 69.8 265.1Q69.8 262.5 70.2 261.6Q70.8 260.8 70.8 258.6Q70.8 256.5 71.2 255.6Q71.8 254.8 69.8 250.5Q67.8 246.2 67.8 245.1Q67.8 244 66.2 241.6Q64.8 239.2 64.8 237.6Q64.8 236 63.9 235.2Q63 234.5 62.9 231.8Q62.8 229 62.2 228.1Q61.8 227.2 61.8 224.6Q61.8 222 60.6 219.8Q59.5 217.5 58.1 216.8Z","M55.6 223.6Q54.5 220.2 53.8 220.4Q53 220.5 52.2 221.2Q51.5 222 49.2 226.5Q47 231 45.5 236Q44 241 44 243.1Q44 245.2 43.5 246.1Q43 247 43 249.1Q43 251.2 42.5 252.1Q42 253 42 256.6Q42 260.2 41.5 261.1Q41 262 41 266.6Q41 271.2 40.5 272.1Q40 273 40 288.4Q40 303.8 40.5 304.6Q41 305.5 41 307.1Q41 308.8 42.1 310.1Q43.2 311.5 44 311.4Q44.8 311.2 47.5 308.5Q50.2 305.8 51.5 301.2Q52.8 296.8 53.2 288.1Q53.8 279.5 54.2 278.6Q54.8 277.8 54.8 272.1Q54.8 266.5 55.2 265.6Q55.8 264.8 55.8 260.6Q55.8 256.5 56.2 255.6Q56.8 254.8 56.8 240.9Q56.8 227 55.6 223.6Z","M46.5 47Q46.2 46.2 45.6 46.4Q45 46.5 43.5 48.4Q42 50.2 39.1 52.1Q36.2 54 34.2 54.2Q32.2 54.5 32.1 57.4Q32 60.2 31 63.8Q30 67.2 28.9 69Q27.8 70.8 26.5 71.6Q25.2 72.5 24.6 73.6Q24 74.8 24.2 75.2Q24.5 75.8 29.6 74.8Q34.8 73.8 37.5 71.2Q40.2 68.8 41.5 65.8Q42.8 62.8 42.8 60.8Q42.8 58.8 43.6 58.1Q44.5 57.5 45 56.4Q45.5 55.2 45.1 53.4Q44.8 51.5 45.8 49.6Q46.8 47.8 46.5 47Z","M33.5 75.8Q31.8 75 27.6 76.5Q23.5 78 21.9 79.1Q20.2 80.2 19.1 83.1Q18 86 18 86.9Q18 87.8 19 90.1Q20 92.5 20 94.1Q20 95.8 20.5 97.2Q21 98.8 23.2 102.1Q25.5 105.5 27.1 106.2Q28.8 107 32.4 110.2Q36 113.5 38 110.8Q40 108 43.2 105.1Q46.5 102.2 49.1 98Q51.8 93.8 51.8 89.9Q51.8 86 48.2 81.8Q44.8 77.5 41.8 76.2Q38.8 75 37 75.8Q35.2 76.5 33.5 75.8Z","M41 147.4Q40.2 147.2 39.6 148.1Q39 149 39.1 156Q39.2 163 37.6 161.9Q36 160.8 34.2 158.6Q32.5 156.5 31.8 156.8Q31 157 31 161.4Q31 165.8 32 168.8Q33 171.8 37.2 178.8Q41.5 185.8 43.8 188Q46 190.2 48 191.5Q50 192.8 50.6 192.8Q51.2 192.8 51.5 191.8Q51.8 190.8 49.9 187.1Q48 183.5 48 182.6Q48 181.8 48.4 181.8Q48.8 181.8 51.4 186.6Q54 191.5 54.4 192.8Q54.8 194 54.6 195.4Q54.5 196.8 58.6 201.9Q62.8 207 64 210.2Q65.2 213.5 66 213.6Q66.8 213.8 67.5 213.2Q68.2 212.8 68.5 211.9Q68.8 211 67.8 207.5Q66.8 204 65.8 202.1Q64.8 200.2 64.8 199.1Q64.8 198 63.2 193.1Q61.8 188.2 61.2 182.6Q60.8 177 60.2 176.1Q59.8 175.2 59.8 173.1Q59.8 171 58 166.5Q56.2 162 54.2 159Q52.2 156 50 153.8Q47.8 151.5 44.8 149.5Q41.8 147.5 41 147.4Z","M52.2 215.5Q51.8 215 49.9 215.8Q48 216.5 44.8 219.8Q41.5 223 40.2 224.9Q39 226.8 35.5 233.9Q32 241 31.5 243.1Q31 245.2 30.1 246.4Q29.2 247.5 29.9 248.4Q30.5 249.2 30.2 250.5Q30 251.8 31 252.8Q32 253.8 31.6 254.6Q31.2 255.5 31.6 256.4Q32 257.2 31.6 257.8Q31.2 258.2 31.6 260.6Q32 263 33 263.9Q34 264.8 34 266.2Q34 267.8 34.5 268.6Q35 269.5 35 272.6Q35 275.8 35.5 276.6Q36 277.5 36 283.1Q36 288.8 37 291.6Q38 294.5 38.2 298Q38.5 301.5 39.1 301.2Q39.8 301 39.8 286.8Q39.8 272.5 40.2 271.6Q40.8 270.8 40.8 266.1Q40.8 261.5 41.2 260.6Q41.8 259.8 42.2 251.6Q42.8 243.5 43.8 241.1Q44.8 238.8 44.8 237.6Q44.8 236.5 45.8 233.5Q46.8 230.5 48.9 226.2Q51 222 51.9 221Q52.8 220 52.8 218Q52.8 216 52.2 215.5Z","M25.6 261.1Q24.8 261 24.4 261.5Q24 262 24 270.4Q24 278.8 24.5 279.6Q25 280.5 25 282.6Q25 284.8 25.2 285.1Q25.5 285.5 27.9 285.2Q30.2 285 31 284.4Q31.8 283.8 31.9 281.5Q32 279.2 32.9 278.8Q33.8 278.2 33.6 277.2Q33.5 276.2 32.6 275.6Q31.8 275 31.8 273.9Q31.8 272.8 32.6 272Q33.5 271.2 33.6 270.1Q33.8 269 33.1 267.6Q32.5 266.2 30.5 265.1Q28.5 264 27.5 262.6Q26.5 261.2 25.6 261.1Z","M33.2 340.5Q31.8 338 30.4 338Q29 338 25.2 340.5Q21.5 343 19.2 346.4Q17 349.8 15 355.4Q13 361 13 367.9Q13 374.8 14.8 378.8Q16.5 382.8 19.2 384.2Q22 385.8 23.9 385Q25.8 384.2 28 381.5Q30.2 378.8 33.5 371.2Q36.8 363.8 36.8 362.1Q36.8 360.5 37.2 359.6Q37.8 358.8 37.2 357Q36.8 355.2 36.8 353.1Q36.8 351 36.2 350.1Q35.8 349.2 35.8 347.6Q35.8 346 35.2 344.5Q34.8 343 33.2 340.5Z","M47.4 346.4Q47 346 46 346.2Q45 346.5 43.5 349.2Q42 352 42 353.1Q42 354.2 41 357.1Q40 360 39.5 372Q39 384 40.2 384.1Q41.5 384.2 42.5 385.9Q43.5 387.5 44.1 387.1Q44.8 386.8 45.2 382.1Q45.8 377.5 46.8 374.1Q47.8 370.8 47.8 365.1Q47.8 359.5 48.2 358.6Q48.8 357.8 48.8 355.4Q48.8 353 48.2 352.1Q47.8 351.2 47.8 349Q47.8 346.8 47.4 346.4Z","M47.4 103Q46.8 103 42.4 108.5Q38 114 38 117.1Q38 120.2 37.6 121.2Q37.2 122.2 37.6 122.9Q38 123.5 38 125.6Q38 127.8 38.5 128.6Q39 129.5 39 133.1Q39 136.8 39.5 137.6Q40 138.5 40 141.1Q40 143.8 42.5 146Q45 148.2 46.5 148.5Q48 148.8 49.9 142.2Q51.8 135.8 51.8 127.9Q51.8 120 51.2 119.1Q50.8 118.2 50.8 116.1Q50.8 114 49.8 111.1Q48.8 108.2 48.8 106.1Q48.8 104 48.4 103.5Q48 103 47.4 103Z","M28 109.1Q22.8 104.2 21.9 105.6Q21 107 21 109.1Q21 111.2 20.5 112.1Q20 113 20 118.4Q20 123.8 22.5 130.8Q25 137.8 28.5 145.9Q32 154 34 156.1Q36 158.2 36.8 158.4Q37.5 158.5 37.6 153.5Q37.8 148.5 38.2 147.6Q38.8 146.8 38.8 144.4Q38.8 142 38.2 141.1Q37.8 140.2 37.8 135.1Q37.8 130 37.2 129.1Q36.8 128.2 36.8 126.1Q36.8 124 35 119Q33.2 114 28 109.1Z","M60.2 131.9Q55.8 130.2 54.4 133.1Q53 136 52.5 139.6Q52 143.2 50.6 146.8Q49.2 150.2 52.5 153.1Q55.8 156 56.8 157.5Q57.8 159 58 160.8Q58.2 162.5 59.1 164Q60 165.5 60 166.6Q60 167.8 61 168.8Q62 169.8 61.6 171Q61.2 172.2 61.9 172.8Q62.5 173.2 62.2 176Q62 178.8 62.5 179.6Q63 180.5 63 183.1Q63 185.8 63.5 186.6Q64 187.5 64 188.6Q64 189.8 65.1 191.6Q66.2 193.5 68.4 194Q70.5 194.5 70.6 188.8Q70.8 183 70.2 182.1Q69.8 181.2 69.8 175.6Q69.8 170 69.2 169.1Q68.8 168.2 69.2 166.5Q69.8 164.8 69.8 159.9Q69.8 155 69.2 154.1Q68.8 153.2 68.8 151.9Q68.8 150.5 69.2 149.6Q69.8 148.8 69.8 143.9Q69.8 139 69 137.5Q68.2 136 66.5 134.8Q64.8 133.5 60.2 131.9Z","M35.8 182.4Q34.8 182 33.4 186.5Q32 191 32.1 192.1Q32.2 193.2 37.2 193.4Q42.2 193.5 42.2 192.2Q42.2 191 40.1 188.4Q38 185.8 37.4 184.2Q36.8 182.8 35.8 182.4Z","M49.6 193.2Q48.5 193 48.2 193.9Q48 194.8 49.2 196.8Q50.5 198.8 53.1 201.9Q55.8 205 59 210.1Q62.2 215.2 63.1 215.1Q64 215 64.4 213.5Q64.8 212 62.5 208Q60.2 204 55.5 198.8Q50.8 193.5 49.6 193.2Z","M28.6 249.2Q27.8 249 26.9 250.5Q26 252 25.5 254.9Q25 257.8 26.6 260.5Q28.2 263.2 29.9 263.9Q31.5 264.5 31.1 262.2Q30.8 260 30.8 257.8Q30.8 255.5 31.1 254.5Q31.5 253.5 30.8 253Q30 252.5 29.8 251Q29.5 249.5 28.6 249.2Z","M33.1 281.6Q32.5 281.2 32.1 283Q31.8 284.8 29.9 286.9Q28 289 28 291.4Q28 293.8 29 296.1Q30 298.5 30 301.6Q30 304.8 30.9 306.8Q31.8 308.8 31.4 309.4Q31 310 31 313.1Q31 316.2 30.5 317.1Q30 318 30 320.1Q30 322.2 29 325.8Q28 329.2 26.5 332.1Q25 335 25 336.1Q25 337.2 25.9 337.5Q26.8 337.8 28.5 337.2Q30.2 336.8 31.6 337.6Q33 338.5 35 342.5Q37 346.5 37 347.6Q37 348.8 37.5 349.6Q38 350.5 37.6 352.9Q37.2 355.2 37.9 356.4Q38.5 357.5 39.2 357.6Q40 357.8 40.1 356.5Q40.2 355.2 40.9 354.8Q41.5 354.2 41.2 353.1Q41 352 41.4 350.2Q41.8 348.5 42.8 346.1Q43.8 343.8 44.4 343.2Q45 342.8 45.6 343.5Q46.2 344.2 46.9 344.2Q47.5 344.2 48.6 341.5Q49.8 338.8 49.8 337.6Q49.8 336.5 52.8 330.6Q55.8 324.8 55.8 323.6Q55.8 322.5 56.2 321.6Q56.8 320.8 56.8 317.6Q56.8 314.5 58.8 310.1Q60.8 305.8 61.8 300.8Q62.8 295.8 61.9 295.6Q61 295.5 59.4 298.1Q57.8 300.8 50.6 307.9Q43.5 315 42.2 316.8Q41 318.5 40.4 321Q39.8 323.5 38.8 325.5Q37.8 327.5 36 329Q34.2 330.5 34.1 329.9Q34 329.2 35.2 328.5Q36.5 327.8 36.8 326.4Q37 325 37.9 324.1Q38.8 323.2 39.8 320.1Q40.8 317 40.9 314.6Q41 312.2 39.5 308.5Q38 304.8 38.2 303.6Q38.5 302.5 37.8 301.6Q37 300.8 35.9 298Q34.8 295.2 34.8 293.1Q34.8 291 34.2 290.1Q33.8 289.2 33.8 285.6Q33.8 282 33.1 281.6Z","M38.4 360.6Q38 360.2 37.5 360.6Q37 361 37 362.6Q37 364.2 35 368.6Q33 373 33 374.1Q33 375.2 31.4 378.5Q29.8 381.8 27.8 383.8Q25.8 385.8 24.5 386.4Q23.2 387 21.8 386.4Q20.2 385.8 19.1 386.2Q18 386.8 18.5 388.1Q19 389.5 19.5 394.1Q20 398.8 21 401.6Q22 404.5 22.5 409.6Q23 414.8 23.5 415.6Q24 416.5 24 421.1Q24 425.8 24.6 427Q25.2 428.2 27.1 429.5Q29 430.8 29.9 430.5Q30.8 430.2 31.2 429.6Q31.8 429 33.8 424.4Q35.8 419.8 35.8 413.6Q35.8 407.5 36.2 406.6Q36.8 405.8 36.8 398.6Q36.8 391.5 37.2 390.6Q37.8 389.8 37.8 383.6Q37.8 377.5 38.2 376.6Q38.8 375.8 38.8 373.6Q38.8 371.5 39.2 370.6Q39.8 369.8 39.2 368Q38.8 366.2 38.8 363.6Q38.8 361 38.4 360.6Z","M42.1 386.5Q41.5 385.2 40.9 385.4Q40.2 385.5 39.6 386.8Q39 388 39 389.6Q39 391.2 38.5 392.1Q38 393 38 399.6Q38 406.2 37.5 407.1Q37 408 37 414Q37 420 38.5 420.9Q40 421.8 40.9 421.2Q41.8 420.8 41.8 419.4Q41.8 418 41.2 417.1Q40.8 416.2 41.2 414.1Q41.8 412 40.9 410.5Q40 409 40.9 407.4Q41.8 405.8 41.8 403.6Q41.8 401.5 42.2 400.6Q42.8 399.8 42.8 393.8Q42.8 387.8 42.1 386.5Z","M56 116.4Q55.2 116.2 55.2 122.8Q55.2 129.2 59.8 131Q64.2 132.8 65.6 133.8Q67 134.8 68 134.8Q69 134.8 69.4 134.2Q69.8 133.8 69.4 132.2Q69 130.8 69.4 129.8Q69.8 128.8 69.6 127.5Q69.5 126.2 68.6 125.4Q67.8 124.5 64.9 123.1Q62 121.8 59.4 119.1Q56.8 116.5 56 116.4Z","M77.8 128Q76.8 126 75.5 126.2Q74.2 126.5 72.6 129.2Q71 132 71 134.4Q71 136.8 72 138.8Q73 140.8 74.9 140.8Q76.8 140.8 78.2 139.2Q79.8 137.8 79.2 136.5Q78.8 135.2 78.8 132.6Q78.8 130 77.8 128Z","M78.6 146Q78.5 142.2 77.8 142.1Q77 142 74.2 143Q71.5 144 71.5 148.8Q71.5 153.5 74.5 153.4Q77.5 153.2 78.1 151.5Q78.8 149.8 78.6 146Z","M74.2 156Q71.8 156 71.4 156.4Q71 156.8 71 162.8Q71 168.8 73.5 170.1Q76 171.5 76.9 168.6Q77.8 165.8 77.8 161.4Q77.8 157 77.2 156.5Q76.8 156 74.2 156Z","M72.8 172.2Q71.8 172 71.4 172.4Q71 172.8 71 175.8Q71 178.8 71.5 179.6Q72 180.5 72 188.6Q72 196.8 72.5 197.5Q73 198.2 73.8 198.4Q74.5 198.5 75.1 196.6Q75.8 194.8 75.8 192.6Q75.8 190.5 76.2 189.6Q76.8 188.8 76.8 181.9Q76.8 175 75.2 173.8Q73.8 172.5 72.8 172.2Z","M41.5 196.2Q39.8 195 36.4 195Q33 195 31.5 195.8Q30 196.5 27 200.1Q24 203.8 21.5 209.4Q19 215 19 217.1Q19 219.2 18.5 220.1Q18 221 18 224.9Q18 228.8 19.5 233.4Q21 238 22.2 240.4Q23.5 242.8 24.5 243.6Q25.5 244.5 27.5 244Q29.5 243.5 30.6 241.1Q31.8 238.8 31.9 236.4Q32 234 33.2 233.1Q34.5 232.2 36.6 228.5Q38.8 224.8 39.4 222.9Q40 221 41.2 220.1Q42.5 219.2 42.8 218.2Q43 217.2 45.6 215.6Q48.2 214 52.4 213.6Q56.5 213.2 54.9 210.1Q53.2 207 49.4 202.2Q45.5 197.5 44.4 197.5Q43.2 197.5 41.5 196.2Z","M17.5 90.9Q17.2 90 17.1 91.4Q17 92.8 16.5 93Q16 93.2 16 96.5Q16 99.8 15.5 100Q15 100.2 15 100.9Q15 101.5 15.5 101.8Q16 102 16 105.8Q16 109.5 16.5 109.8Q17 110 17.2 110.9Q17.5 111.8 17.6 110.9Q17.8 110 18.2 109.8Q18.8 109.5 18.8 107.8Q18.8 106 19.2 105.8Q19.8 105.5 19.8 103.8Q19.8 102 20.2 101.8Q20.8 101.5 20.8 100.9Q20.8 100.2 20.2 100Q19.8 99.8 19.2 96Q18.8 92.2 18.2 92Q17.8 91.8 17.5 90.9Z"],"knees":[]}},"F":{"front":{"w":203,"h":423,"groups":{"Aductores":["M90.4 219.2Q89.2 218.2 88.8 218.6Q88.2 219 87.1 222.4Q86 225.8 85.6 233.8Q85.2 241.8 84.9 242.5Q84.5 243.2 83.4 244Q82.2 244.8 81.9 245.4Q81.5 246 79.8 251.6Q78 257.2 76.5 260.8Q75 264.2 75 265.1Q75 266 74.5 267.4Q74 268.8 71.9 272.6Q69.8 276.5 70 277.1Q70.2 277.8 77.1 277.8Q84 277.8 84.6 277.1Q85.2 276.5 86.8 270Q88.2 263.5 90.8 255.5Q93.2 247.5 93.2 246.5Q93.2 245.5 94.2 242Q95.2 238.5 95.2 236.6Q95.2 234.8 96.2 229.4Q97.2 224 96.9 223.5Q96.5 223 94 221.6Q91.5 220.2 90.4 219.2Z","M118 214.8Q117.2 214.8 116.1 215.6Q115 216.5 113 219.8Q111 223 109.1 224.1Q107.2 225.2 106.8 225.9Q106.2 226.5 106.9 232.4Q107.5 238.2 108.5 242.2Q109.5 246.2 109.5 247.1Q109.5 248 110.5 250.6Q111.5 253.2 112 255.8Q112.5 258.2 113.5 260.8Q114.5 263.2 116.5 270.2Q118.5 277.2 118.8 277.5Q119 277.8 125.9 277.8Q132.8 277.8 133.1 277.4Q133.5 277 133.1 275.8Q132.8 274.5 130.2 269.4Q127.8 264.2 125.2 256.4Q122.8 248.5 120.8 244.2Q118.8 240 119 238.6Q119.2 237.2 119 235.2Q118.8 233.2 118.8 226.6Q118.8 220 119.1 217.8Q119.5 215.5 119.1 215.1Q118.8 214.8 118 214.8Z"],"Antebrazo y agarre":["M31.8 147.8Q31.2 147.5 30.2 147.6Q29.2 147.8 26.4 151.1Q23.5 154.5 22.1 156.6Q20.8 158.8 18.6 163.6Q16.5 168.5 16 170.6Q15.5 172.8 14.5 181.2Q13.5 189.8 13 191.1Q12.5 192.5 12.5 193.8Q12.5 195 12 196.2Q11.5 197.5 11.4 199.2Q11.2 201 10.2 204.4Q9.2 207.8 9.5 208.5Q9.8 209.2 11.6 209.5Q13.5 209.8 14.9 210.4Q16.2 211 17.1 210.8Q18 210.5 20.8 204.4Q23.5 198.2 26 194.1Q28.5 190 31.4 186.2Q34.2 182.5 37.1 177.1Q40 171.8 41.1 167.8Q42.2 163.8 42.4 158.9Q42.5 154 42.1 153.8Q41.8 153.5 39.1 155.5Q36.5 157.5 35 158Q33.5 158.5 33.2 158.2Q33 158 33.1 154.6Q33.2 151.2 32.8 149.6Q32.2 148 31.8 147.8Z","M171.6 147.4Q170.5 147.8 170.2 148.2Q170 148.8 169.9 150.9Q169.8 153 169.1 154.2Q168.5 155.5 168 155.9Q167.5 156.2 166.5 156.4Q165.5 156.5 163.4 155.4Q161.2 154.2 160.6 154.2Q160 154.2 159.9 155.8Q159.8 157.2 160 157.9Q160.2 158.5 160.4 161.8Q160.5 165 161.6 168.5Q162.8 172 164.8 175.8Q166.8 179.5 172 186.6Q177.2 193.8 179.8 198.1Q182.2 202.5 184 206.6Q185.8 210.8 186.4 210.9Q187 211 188.8 210.2Q190.5 209.5 192.1 209.2Q193.8 209 194.1 208.6Q194.5 208.2 191.9 198.1Q189.2 188 189.2 186.6Q189.2 185.2 188.8 183.8Q188.2 182.2 188.2 180.1Q188.2 178 187.8 176.6Q187.2 175.2 187.2 173.8Q187.2 172.2 186.1 168.6Q185 165 183 161.1Q181 157.2 177.8 153Q174.5 148.8 173.6 147.9Q172.8 147 171.6 147.4Z"],"Bíceps":["M148.5 105.6Q145.5 104 145.1 104.5Q144.8 105 144.2 107.8Q143.8 110.5 143.8 113Q143.8 115.5 144.1 116.9Q144.5 118.2 144.5 119.5Q144.5 120.8 146.1 125.5Q147.8 130.2 149.8 134.6Q151.8 139 155.5 144.9Q159.2 150.8 159.6 152.1Q160 153.5 162.8 154.9Q165.5 156.2 166.2 156.2Q167 156.2 167.6 155.9Q168.2 155.5 168.8 154.6Q169.2 153.8 169.8 150.8Q170.2 147.8 171.4 147Q172.5 146.2 171.9 140.8Q171.2 135.2 170.2 131.1Q169.2 127 168.1 123.8Q167 120.5 165 116.5Q163 112.5 162.6 112.4Q162.2 112.2 161 112.8Q159.8 113.2 158.5 112.2Q157.2 111.2 156 110.8Q154.8 110.2 153.1 108.8Q151.5 107.2 148.5 105.6Z","M57.6 103.9Q57.2 103.5 54.8 104.9Q52.2 106.2 50.9 107.5Q49.5 108.8 46.4 110.8Q43.2 112.8 41.6 112.4Q40 112 38.2 115.1Q36.5 118.2 35 122.4Q33.5 126.5 32 134.1Q30.5 141.8 30.4 144.1Q30.2 146.5 31.2 147.1Q32.2 147.8 32.6 148.4Q33 149 33.2 150.1Q33.5 151.2 33.4 154.4Q33.2 157.5 33.5 157.8Q33.8 158 35.1 157.6Q36.5 157.2 39.5 154.9Q42.5 152.5 42.8 151.8Q43 151 45.5 147.4Q48 143.8 50.5 139Q53 134.2 56.1 125.8Q59.2 117.2 58.6 110.8Q58 104.2 57.6 103.9Z"],"Cadera":["M67.1 185.4Q64.8 190.8 65 191.5Q65.2 192.2 67.8 193Q70.2 193.8 72.9 195.9Q75.5 198 76.9 199.6Q78.2 201.2 80.5 206.6Q82.8 212 83.2 212.6Q83.8 213.2 85.4 214Q87 214.8 89.2 217.4Q91.5 220 94.1 221.4Q96.8 222.8 97.1 222.2Q97.5 221.8 97.5 221Q97.5 220.2 98.1 219.8Q98.8 219.2 99.8 219.5Q100.8 219.8 102.4 219.5Q104 219.2 104.8 219.9Q105.5 220.5 105.5 221.6Q105.5 222.8 105.9 223.9Q106.2 225 106.9 225Q107.5 225 109.1 224Q110.8 223 112.4 220.2Q114 217.5 115.2 216.1Q116.5 214.8 117.8 214.6Q119 214.5 119.6 214.1Q120.2 213.8 121.2 210.5Q122.2 207.2 124 204.1Q125.8 201 128.1 198.9Q130.5 196.8 131.2 195.8Q132 194.8 133.5 194Q135 193.2 136.6 193.2Q138.2 193.2 138.5 193Q138.8 192.8 138.4 191.2Q138 189.8 135.6 184.9Q133.2 180 132.6 179.5Q132 179 130.8 179.5Q129.5 180 127.5 182.1Q125.5 184.2 123.9 185.1Q122.2 186 121.2 186Q120.2 186 118.6 186.6Q117 187.2 116 187.1Q115 187 111.8 188.2Q108.5 189.5 103.9 189.8Q99.2 190 96.1 189.6Q93 189.2 91.8 188.8Q90.5 188.2 89.2 187.2Q88 186.2 86.1 186Q84.2 185.8 82.8 185.1Q81.2 184.5 80.1 184.5Q79 184.5 77.5 183Q76 181.5 74.5 180.5Q73 179.5 71.8 179.1Q70.5 178.8 70 179.4Q69.5 180 67.1 185.4Z"],"Core":["M64.9 124.9Q63.8 125 63.6 126Q63.5 127 64.6 130.4Q65.8 133.8 66.8 135.9Q67.8 138 69.1 139.9Q70.5 141.8 72 148.9Q73.5 156 74 157.2Q74.5 158.5 74 162.5Q73.5 166.5 72 171.4Q70.5 176.2 70.8 177.4Q71 178.5 73.5 179.9Q76 181.2 77.6 182.8Q79.2 184.2 80.2 184.2Q81.2 184.2 82.8 184.9Q84.2 185.5 86.1 185.8Q88 186 89.2 187Q90.5 188 91.8 188.5Q93 189 96.1 189.4Q99.2 189.8 103.9 189.5Q108.5 189.2 111.6 188Q114.8 186.8 115.9 186.9Q117 187 118.6 186.4Q120.2 185.8 121.5 185.6Q122.8 185.5 124.1 184.8Q125.5 184 127 182.2Q128.5 180.5 130.2 179.5Q132 178.5 132.1 177.1Q132.2 175.8 131.8 174.8Q131.2 173.8 129.9 168.6Q128.5 163.5 128.5 160.6Q128.5 157.8 130.4 149.9Q132.2 142 134.8 137.5Q137.2 133 138.2 130.1Q139.2 127.2 139.4 125.2Q139.5 123.2 138.8 123.1Q138 123 134.1 125.4Q130.2 127.8 128 128.4Q125.8 129 124.8 129Q123.8 129 123.5 129.2Q123.2 129.5 123.5 131.2Q123.8 133 123.2 133.6Q122.8 134.2 122.1 133.9Q121.5 133.5 120.8 131.1Q120 128.8 117.2 128.2Q114.5 127.8 112.5 126.9Q110.5 126 108.4 124.6Q106.2 123.2 104.2 121.4Q102.2 119.5 101 119.8Q99.8 120 98.1 121.8Q96.5 123.5 94.6 124.8Q92.8 126 90.8 126.9Q88.8 127.8 85.9 128.2Q83 128.8 82.1 129.9Q81.2 131 81 131Q80.8 131 80 130Q79.2 129 75.9 128.6Q72.5 128.2 70.5 127.4Q68.5 126.5 67.2 125.6Q66 124.8 64.9 124.9Z"],"Cuádriceps":["M139.4 194.1Q138.8 193.5 137 193.5Q135.2 193.5 133.9 194.1Q132.5 194.8 129.2 197.9Q126 201 124.2 204.1Q122.5 207.2 121.9 209.8Q121.2 212.2 120.5 213.6Q119.8 215 119.4 217.5Q119 220 119 226.6Q119 233.2 119.2 233.9Q119.5 234.5 119.2 237.2Q119 240 121 244.2Q123 248.5 125.5 256.4Q128 264.2 130.9 270.4Q133.8 276.5 133.4 277.2Q133 278 126.4 278Q119.8 278 119.4 278.2Q119 278.5 119.2 280.2Q119.5 282 120.5 284.9Q121.5 287.8 122.5 292.9Q123.5 298 124.5 300.8Q125.5 303.5 127.4 307.1Q129.2 310.8 129.4 311.8Q129.5 312.8 130 313.1Q130.5 313.5 131.2 313.1Q132 312.8 139.8 312.8Q147.5 312.8 148.1 312.4Q148.8 312 147.5 307.9Q146.2 303.8 146.2 302Q146.2 300.2 145.8 298.6Q145.2 297 145.1 291.6Q145 286.2 145.1 284.6Q145.2 283 146.8 277.4Q148.2 271.8 149.8 263.6Q151.2 255.5 151.6 251.6Q152 247.8 152 242.4Q152 237 151.6 235.2Q151.2 233.5 151.2 231.4Q151.2 229.2 150.9 228.2Q150.5 227.2 149.9 223Q149.2 218.8 146.2 210.2Q143.2 201.8 141.6 198.2Q140 194.8 139.4 194.1Z","M67.4 193.2Q64.5 192.5 63 195.2Q61.5 198 59 204.2Q56.5 210.5 55 215.6Q53.5 220.8 53.5 221.6Q53.5 222.5 53 223.9Q52.5 225.2 52.5 226.5Q52.5 227.8 52 229.4Q51.5 231 51.5 242.5Q51.5 254 52.5 259.9Q53.5 265.8 56 275.1Q58.5 284.5 58.6 287.1Q58.8 289.8 58 296.6Q57.2 303.5 56.8 305.6Q56.2 307.8 55.4 309.6Q54.5 311.5 55.2 312.1Q56 312.8 64.6 312.8Q73.2 312.8 76.2 306.1Q79.2 299.5 80.2 294.5Q81.2 289.5 82.8 285Q84.2 280.5 84.2 279.4Q84.2 278.2 77.1 278.1Q70 278 69.6 277.5Q69.2 277 69.9 276Q70.5 275 70.6 274.2Q70.8 273.5 72.2 271.1Q73.8 268.8 74.2 267.4Q74.8 266 74.8 265.1Q74.8 264.2 76.2 260.8Q77.8 257.2 79.5 251.6Q81.2 246 83.1 243.9Q85 241.8 85.4 233.8Q85.8 225.8 87.1 221.6Q88.5 217.5 87.8 216.2Q87 215 85.5 214.4Q84 213.8 83.2 212.9Q82.5 212 80.2 206.6Q78 201.2 76.6 199.6Q75.2 198 72.8 196Q70.2 194 67.4 193.2Z"],"Gemelos y tobillo":["M141 312.9Q132.2 313 130.9 313.8Q129.5 314.5 129.4 317.1Q129.2 319.8 128.4 325.1Q127.5 330.5 127.5 335.2Q127.5 340 128 342.5Q128.5 345 130 349.1Q131.5 353.2 133.4 356.8Q135.2 360.2 137.2 365.9Q139.2 371.5 140.9 377.1Q142.5 382.8 143.1 386.9Q143.8 391 144.1 391.2Q144.5 391.5 146.2 390.6Q148 389.8 149 389.6Q150 389.5 151.8 390.4Q153.5 391.2 154.2 391.2Q155 391.2 155.1 386.9Q155.2 382.5 155.8 380.2Q156.2 378 156.2 376.1Q156.2 374.2 156.8 372.8Q157.2 371.2 157.2 369.9Q157.2 368.5 158.2 364.2Q159.2 360 159.2 358.5Q159.2 357 159.8 355.2Q160.2 353.5 160.5 350.8Q160.8 348 160.8 344.6Q160.8 341.2 160 337.2Q159.2 333.2 157.1 327.8Q155 322.2 152.4 317.5Q149.8 312.8 141 312.9Z","M72.6 313.4Q72 313 63.9 313Q55.8 313 54.9 312.6Q54 312.2 50.9 317.4Q47.8 322.5 46.1 326.2Q44.5 330 43.5 333.4Q42.5 336.8 42.2 341.8Q42 346.8 42.2 349.6Q42.5 352.5 44 359.9Q45.5 367.2 45.5 368.8Q45.5 370.2 46 371.8Q46.5 373.2 46.5 375.1Q46.5 377 47 379.1Q47.5 381.2 47.5 385.9Q47.5 390.5 47.8 390.8Q48 391 50.8 390.2Q53.5 389.5 55.6 390.6Q57.8 391.8 58.4 391.6Q59 391.5 59.1 389.4Q59.2 387.2 61.8 378.2Q64.2 369.2 69.2 357.8Q74.2 346.2 74.2 345.5Q74.2 344.8 74.8 343.5Q75.2 342.2 75.2 335Q75.2 327.8 74.9 326.8Q74.5 325.8 74.1 320.2Q73.8 314.8 73.5 314.2Q73.2 313.8 72.6 313.4Z"],"Hombros":["M71.9 84.6Q72 82.2 70.4 81.9Q68.8 81.5 67.5 80.5Q66.2 79.5 61.9 79.5Q57.5 79.5 54.6 80.4Q51.8 81.2 49.2 82.8Q46.8 84.2 44.8 86.8Q42.8 89.2 41.6 91.8Q40.5 94.2 39.9 97.6Q39.2 101 39.4 104Q39.5 107 40 108.9Q40.5 110.8 40.8 111Q41 111.2 48.4 106.4Q55.8 101.5 58.2 99.5Q60.8 97.5 64.2 93.8Q67.8 90 68.8 89.9Q69.8 89.8 70.8 88.4Q71.8 87 71.9 84.6Z","M133.4 78.5Q132.8 78.8 131.4 80.9Q130 83 130.8 84.8Q131.5 86.5 132.4 87.6Q133.2 88.8 134.4 89.6Q135.5 90.5 137.5 93Q139.5 95.5 140.8 96.6Q142 97.8 152 104.8Q162 111.8 162.6 109.9Q163.2 108 163.2 103.5Q163.2 99 162.1 95.4Q161 91.8 159.1 88.9Q157.2 86 155.6 84.5Q154 83 151.5 81.8Q149 80.5 146.8 80Q144.5 79.5 140.6 79.5Q136.8 79.5 135.4 78.9Q134 78.2 133.4 78.5Z"],"Pecho":["M63.2 98Q60 101 60.2 102.8Q60.5 104.5 61.4 106.4Q62.2 108.2 62.1 109.2Q62 110.2 62.2 111.4Q62.5 112.5 63.8 115.2Q65 118 66.4 119.8Q67.8 121.5 69 122.5Q70.2 123.5 73.6 124.6Q77 125.8 80.2 125.8Q83.5 125.8 85.8 125.2Q88 124.8 90.4 123.8Q92.8 122.8 93.6 122.1Q94.5 121.5 96 119.8Q97.5 118 97.8 117Q98 116 97.9 115.1Q97.8 114.2 98.4 113.5Q99 112.8 99.5 112.8Q100 112.8 100.4 113.1Q100.8 113.5 100.9 116.2Q101 119 101.5 118.6Q102 118.2 101.9 115.9Q101.8 113.5 102.1 113.1Q102.5 112.8 103 112.8Q103.5 112.8 104.1 113.5Q104.8 114.2 104.9 115.6Q105 117 106 118.5Q107 120 108.6 121.2Q110.2 122.5 112.5 123.5Q114.8 124.5 117.4 125Q120 125.5 121.8 125.5Q123.5 125.5 126.8 124.9Q130 124.2 131.8 123.2Q133.5 122.2 134.8 121Q136 119.8 136.9 118.4Q137.8 117 139 114.1Q140.2 111.2 140 110Q139.8 108.8 141 105.6Q142.2 102.5 142.2 101.8Q142.2 101 138.2 96.9Q134.2 92.8 133.6 91.6Q133 90.5 133.1 89.9Q133.2 89.2 131.1 86Q129 82.8 123.8 83.4Q118.5 84 113.4 85.4Q108.2 86.8 107.2 86.8Q106.2 86.8 103.8 88.4Q101.2 90 99.2 88.5Q97.2 87 96.4 87.1Q95.5 87.2 88.5 85.6Q81.5 84 78.6 83Q75.8 82 74.9 82Q74 82 73.1 82.8Q72.2 83.5 72.1 85.2Q72 87 70.8 89.1Q69.5 91.2 68 93.1Q66.5 95 63.2 98Z"],"Trapecios":["M111.9 68.1Q111.2 68.8 111.2 69.5Q111.2 70.2 112.1 71.4Q113 72.5 113 74.9Q113 77.2 113.4 80.6Q113.8 84 114 84.2Q114.2 84.5 119.4 83.6Q124.5 82.8 126.9 82.6Q129.2 82.5 130.9 80.6Q132.5 78.8 132.5 78.2Q132.5 77.8 125.8 75Q119 72.2 117.5 71.2Q116 70.2 114.9 68.9Q113.8 67.5 113.1 67.5Q112.5 67.5 111.9 68.1Z","M92.1 71.4Q91.8 70 90.9 68.8Q90 67.5 89.4 67.4Q88.8 67.2 86.8 69.1Q84.8 71 80.4 73.1Q76 75.2 71.5 77Q67 78.8 67 79.4Q67 80 68.2 80.8Q69.5 81.5 71 81.8Q72.5 82 74.1 81.9Q75.8 81.8 79.6 83Q83.5 84.2 87.4 84.9Q91.2 85.5 91.9 84.9Q92.5 84.2 92.1 81.6Q91.8 79 91.8 77.1Q91.8 75.2 92.1 74Q92.5 72.8 92.1 71.4Z"],"_":["M146.2 390.9Q144.5 391.8 144.1 392.1Q143.8 392.5 143.4 395.8Q143 399 143.8 401.2Q144.5 403.5 144.5 404.6Q144.5 405.8 143.1 410Q141.8 414.2 142.2 415.9Q142.8 417.5 144.2 418.4Q145.8 419.2 149 419.2Q152.2 419.2 153.1 418.9Q154 418.5 157.2 418.8Q160.5 419 163 418.5Q165.5 418 165.9 417.4Q166.2 416.8 166.1 416.1Q166 415.5 163.4 412.6Q160.8 409.8 158.9 406.1Q157 402.5 157.1 399.9Q157.2 397.2 156.2 394.8Q155.2 392.2 152.6 391Q150 389.8 149 389.9Q148 390 146.2 390.9Z","M58.6 392.4Q58.2 392 55.9 390.9Q53.5 389.8 52.5 389.9Q51.5 390 49.5 391Q47.5 392 46.5 394.4Q45.5 396.8 45.8 399.4Q46 402 45.6 403Q45.2 404 43.8 406.5Q42.2 409 39.5 411.9Q36.8 414.8 36.6 416Q36.5 417.2 36.9 417.6Q37.2 418 38.1 418.2Q39 418.5 44.1 418.4Q49.2 418.2 50.4 418.8Q51.5 419.2 54.2 419.2Q57 419.2 58.5 418.4Q60 417.5 60.5 416.5Q61 415.5 61 414.5Q61 413.5 60.1 411.5Q59.2 409.5 58.8 407.2Q58.2 405 58.4 403.6Q58.5 402.2 59.2 400.1Q60 398 59.6 397Q59.2 396 59.1 394.4Q59 392.8 58.6 392.4Z","M11.2 209.8Q9.2 209.5 8.9 209.9Q8.5 210.2 8.5 212.2Q8.5 214.2 6.5 223.1Q4.5 232 6.1 237.6Q7.8 243.2 11.2 246.9Q14.8 250.5 15.6 250.8Q16.5 251 17 250.5Q17.5 250 17.6 249.4Q17.8 248.8 15.2 243.8Q12.8 238.8 12.6 236.1Q12.5 233.5 12.9 232.1Q13.2 230.8 13.8 230.2Q14.2 229.8 14.8 229.8Q15.2 229.8 15.8 230.4Q16.2 231 16.4 232.9Q16.5 234.8 17 235.8Q17.5 236.8 18.2 237Q19 237.2 19.4 236.9Q19.8 236.5 20 235.8Q20.2 235 19.8 233.6Q19.2 232.2 19.2 230.4Q19.2 228.5 19.8 226.5Q20.2 224.5 20.2 223Q20.2 221.5 18.8 218Q17.2 214.5 17.1 213Q17 211.5 15.1 210.8Q13.2 210 11.2 209.8Z","M195 209.6Q194.8 209.2 192.8 209.5Q190.8 209.8 188.8 210.5Q186.8 211.2 186.6 212.5Q186.5 213.8 185 217.1Q183.5 220.5 183.5 223.4Q183.5 226.2 183.9 227.2Q184.2 228.2 184.2 230Q184.2 231.8 183.9 232.9Q183.5 234 183.6 235.4Q183.8 236.8 184.5 237.1Q185.2 237.5 185.9 237Q186.5 236.5 186.9 235.8Q187.2 235 187.5 232.8Q187.8 230.5 188.2 230Q188.8 229.5 189.1 229.5Q189.5 229.5 190 230Q190.5 230.5 190.9 231.9Q191.2 233.2 191.2 235.2Q191.2 237.2 190.9 238.4Q190.5 239.5 188 244Q185.5 248.5 185.8 249.5Q186 250.5 186.5 250.8Q187 251 189.6 249.2Q192.2 247.5 193.6 246Q195 244.5 195.6 243.2Q196.2 242 197.2 238.4Q198.2 234.8 198.5 232.5Q198.8 230.2 197.5 225.4Q196.2 220.5 196.2 219.2Q196.2 218 195.8 216.6Q195.2 215.2 195.2 212.6Q195.2 210 195 209.6Z","M90.6 60Q90.2 60 90.2 61.6Q90.2 63.2 89.8 64.1Q89.2 65 89.2 65.8Q89.2 66.5 90.2 67.5Q91.2 68.5 92 70.6Q92.8 72.8 92.4 74.1Q92 75.5 92 77.2Q92 79 92.4 80.6Q92.8 82.2 92.5 84.1Q92.2 86 93.9 86.5Q95.5 87 96.4 86.9Q97.2 86.8 98.8 88Q100.2 89.2 101 89.5Q101.8 89.8 103.9 88.1Q106 86.5 107.1 86.5Q108.2 86.5 110.5 85.9Q112.8 85.2 113.1 84.9Q113.5 84.5 113.1 78.5Q112.8 72.5 111.9 71.4Q111 70.2 111 69.5Q111 68.8 112.1 67.8Q113.2 66.8 112.8 63.9Q112.2 61 111.8 60.9Q111.2 60.8 107.2 62.8Q103.2 64.8 101.4 64.8Q99.5 64.8 97.8 64.1Q96 63.5 94 62.4Q92 61.2 91.5 60.6Q91 60 90.6 60Z","M90.2 7.9Q88 9.2 86.6 10.6Q85.2 12 83.5 14.8Q81.8 17.5 80.6 20.2Q79.5 23 78.9 25.6Q78.2 28.2 76.9 31.1Q75.5 34 75 36Q74.5 38 74.5 40Q74.5 42 75.5 45.5Q76.5 49 76.5 51.8Q76.5 54.5 75.8 56.1Q75 57.8 73.9 58.9Q72.8 60 72.8 60.8Q72.8 61.5 73.5 62Q74.2 62.5 76.5 62.2Q78.8 62 80.6 60.9Q82.5 59.8 83.9 58Q85.2 56.2 85.6 55.1Q86 54 85.4 53.2Q84.8 52.5 83.4 49.2Q82 46 82.1 45.5Q82.2 45 82.8 44.6Q83.2 44.2 83.9 44.4Q84.5 44.5 85 45Q85.5 45.5 86.5 48.5Q87.5 51.5 89 53.8Q90.5 56 92.9 58Q95.2 60 97.5 61Q99.8 62 101.1 62Q102.5 62 104.6 61.1Q106.8 60.2 107.9 59.4Q109 58.5 111.1 56.2Q113.2 54 114.1 52.5Q115 51 115.8 48.5Q116.5 46 117.9 44.8Q119.2 43.5 120.2 41Q121.2 38.5 121.2 37.4Q121.2 36.2 120.9 35.8Q120.5 35.2 119.6 35.6Q118.8 36 118 35.6Q117.2 35.2 117.6 33Q118 30.8 118 28.8Q118 26.8 117.1 22.8Q116.2 18.8 116.9 18.2Q117.5 17.8 118.4 18.6Q119.2 19.5 119.8 20.8Q120.2 22 120.8 26.8Q121.2 31.5 122.5 33.4Q123.8 35.2 123.8 37.2Q123.8 39.2 123.4 40.6Q123 42 121.5 44.4Q120 46.8 119 49.5Q118 52.2 117.4 53.1Q116.8 54 116.8 54.6Q116.8 55.2 117.5 56.5Q118.2 57.8 119.5 59Q120.8 60.2 122.8 61.2Q124.8 62.2 126.6 62.2Q128.5 62.2 129 61.2Q129.5 60.2 128.5 59Q127.5 57.8 126.9 56.4Q126.2 55 126.2 52.4Q126.2 49.8 127.2 46.8Q128.2 43.8 128.2 40Q128.2 36.2 127.2 33.1Q126.2 30 125.4 28.8Q124.5 27.5 123.4 23.8Q122.2 20 120.1 16.2Q118 12.5 115.2 10.1Q112.5 7.8 110.5 6.8Q108.5 5.8 106.2 5.1Q104 4.5 101.1 4.5Q98.2 4.5 95.4 5.5Q92.5 6.5 90.2 7.9Z"]},"lines":["M90.6 74.1Q89.5 70.2 87 71.2Q84.5 72.2 82.5 74.5Q80.5 76.8 79.2 77.1Q78 77.5 77.1 78.4Q76.2 79.2 76.1 80.1Q76 81 82.5 82.9Q89 84.8 90.6 84.6Q92.2 84.5 92.5 83.8Q92.8 83 92.2 82.1Q91.8 81.2 91.8 79.6Q91.8 78 90.6 74.1Z","M121 73.9Q113.2 70.2 113.1 75Q113 79.8 113.8 81.6Q114.5 83.5 115.6 83.6Q116.8 83.8 117.6 83.2Q118.5 82.8 120.6 82.8Q122.8 82.8 123.6 82.2Q124.5 81.8 127 81.5Q129.5 81.2 129.6 80Q129.8 78.8 129.2 78.1Q128.8 77.5 121 73.9Z","M71.6 83.6Q71.5 82.5 68.1 81.2Q64.8 80 62.9 80Q61 80 60.1 80.5Q59.2 81 57.1 81Q55 81 51.5 82.8Q48 84.5 46.2 86.2Q44.5 88 43.2 90.5Q42 93 42 94.1Q42 95.2 41 98.1Q40 101 40.6 106.1Q41.2 111.2 41.9 111.2Q42.5 111.2 43.2 110.1Q44 109 48.5 106Q53 103 54.6 102.4Q56.2 101.8 58.1 99.9Q60 98 60.9 97.6Q61.8 97.2 66.2 92.1Q70.8 87 71.2 85.9Q71.8 84.8 71.6 83.6Z","M133.1 81.8Q131.2 82.5 131.4 84.1Q131.5 85.8 133.5 88.8Q135.5 91.8 138.2 94.5Q141 97.2 148.4 102.1Q155.8 107 157.1 108.8Q158.5 110.5 160 111Q161.5 111.5 162.1 106.2Q162.8 101 161.2 96.4Q159.8 91.8 157.2 88.1Q154.8 84.5 150.8 82.8Q146.8 81 140.9 81Q135 81 133.1 81.8Z","M74.4 83.2Q73 83.5 72.6 84Q72.2 84.5 72.6 85.9Q73 87.2 70.4 91.9Q67.8 96.5 66.2 97.1Q64.8 97.8 63.6 97.5Q62.5 97.2 61.2 98.5Q60 99.8 60 102.8Q60 105.8 62.2 109.2Q64.5 112.8 68.2 115.2Q72 117.8 75.5 118.8Q79 119.8 81.4 119.8Q83.8 119.8 89.2 117.5Q94.8 115.2 96.4 113.6Q98 112 98.9 111.6Q99.8 111.2 100.2 110.5Q100.8 109.8 100.8 101.9Q100.8 94 99.6 91.8Q98.5 89.5 96.1 88.2Q93.8 87 92.1 87Q90.5 87 89.6 86.5Q88.8 86 85.1 85.5Q81.5 85 78.6 84Q75.8 83 74.4 83.2Z","M131.2 86.9Q128.8 84 125.4 84Q122 84 121.1 84.5Q120.2 85 118.6 85Q117 85 116.1 85.5Q115.2 86 112.1 86.5Q109 87 106.8 88.5Q104.5 90 103.2 92.5Q102 95 102 101.9Q102 108.8 103.5 111Q105 113.2 110 116Q115 118.8 120.4 118.8Q125.8 118.8 130.8 116.5Q135.8 114.2 138 112Q140.2 109.8 141.5 107.8Q142.8 105.8 142.8 104.4Q142.8 103 141.9 101.8Q141 100.5 141.2 99.5Q141.5 98.5 140.5 97.4Q139.5 96.2 138.2 96Q137 95.8 136 94.8Q135 93.8 134.4 91.8Q133.8 89.8 131.2 86.9Z","M63 113.2Q62.2 113.5 63.4 116.1Q64.5 118.8 67.2 121.5Q70 124.2 73.5 125.5Q77 126.8 80.4 126.8Q83.8 126.8 84.6 126.2Q85.5 125.8 86.6 125.8Q87.8 125.8 91.2 124Q94.8 122.2 96 121Q97.2 119.8 98 118.2Q98.8 116.8 98.6 115.5Q98.5 114.2 97.9 114.2Q97.2 114.2 95.4 115.2Q93.5 116.2 92.9 117.4Q92.2 118.5 90.6 118.2Q89 118 87 118.8Q85 119.5 84.1 120.2Q83.2 121 81.9 121Q80.5 121 78.6 120Q76.8 119 74.1 118.5Q71.5 118 67.6 115.5Q63.8 113 63 113.2Z","M104.9 114.6Q104 114.8 104 115.8Q104 116.8 105.5 119Q107 121.2 111.5 123.5Q116 125.8 121.9 125.8Q127.8 125.8 129.2 125.2Q130.8 124.8 132.8 123.5Q134.8 122.2 136.2 120.1Q137.8 118 137.5 117.5Q137.2 117 135.4 116.6Q133.5 116.2 133 116.9Q132.5 117.5 131.5 117.4Q130.5 117.2 128.4 118.1Q126.2 119 124.1 119Q122 119 121 119.4Q120 119.8 119.4 119.4Q118.8 119 116.6 119Q114.5 119 113.6 118.5Q112.8 118 111.5 118.4Q110.2 118.8 109.1 118.2Q108 117.8 106.9 116.1Q105.8 114.5 104.9 114.6Z","M58.9 103.6Q58 102.2 55.5 103.4Q53 104.5 51.9 105.6Q50.8 106.8 45.9 109.6Q41 112.5 39.5 114.8Q38 117 36 122.5Q34 128 33.5 131.6Q33 135.2 32.5 136.1Q32 137 32 138.6Q32 140.2 31.5 141.1Q31 142 31.1 144.2Q31.2 146.5 32.6 146.6Q34 146.8 34 151Q34 155.2 33.6 155.9Q33.2 156.5 33.5 157.1Q33.8 157.8 35 157.6Q36.2 157.5 36.6 156.8Q37 156 39.2 154.1Q41.5 152.2 45.6 145.6Q49.8 139 52.8 132.4Q55.8 125.8 56.8 122.1Q57.8 118.5 58.8 117.1Q59.8 115.8 59.8 113.1Q59.8 110.5 60.1 109.5Q60.5 108.5 60.1 106.8Q59.8 105 58.9 103.6Z","M100.4 129.8Q100.2 122.2 99.1 122.1Q98 122 93.6 124.5Q89.2 127 86.8 127.8Q84.2 128.5 83.1 131.2Q82 134 82.5 136.9Q83 139.8 83.5 140.5Q84 141.2 85.9 141.5Q87.8 141.8 94.1 139.5Q100.5 137.2 100.4 129.8Z","M104.6 122.6Q102.2 122.2 102.2 129.8Q102.2 137.2 109.1 139.5Q116 141.8 117.4 141.5Q118.8 141.2 119.2 140.5Q119.8 139.8 119.8 135.4Q119.8 131 119.1 129.8Q118.5 128.5 115 127.2Q111.5 126 109.2 124.5Q107 123 104.6 122.6Z","M148.2 104.4Q144.8 102.2 143.4 106.5Q142 110.8 142.5 111.6Q143 112.5 143 114.1Q143 115.8 143.9 116.9Q144.8 118 145.4 119.8Q146 121.5 146 122.6Q146 123.8 150.5 133.4Q155 143 156.9 145.5Q158.8 148 159.4 149.5Q160 151 161.5 152.6Q163 154.2 164.6 154.9Q166.2 155.5 167.5 154.1Q168.8 152.8 168.8 150.2Q168.8 147.8 170 146.8Q171.2 145.8 171.5 144.4Q171.8 143 171.2 142.1Q170.8 141.2 170.8 139.1Q170.8 137 170.2 136.1Q169.8 135.2 169.2 131.6Q168.8 128 166.8 122.5Q164.8 117 163.5 115.1Q162.2 113.2 159.2 111.2Q156.2 109.2 155 109.9Q153.8 110.5 152.8 108.5Q151.8 106.5 148.2 104.4Z","M100.2 149Q100.2 140.2 98.6 140.1Q97 140 90.6 142.2Q84.2 144.5 84.1 149.1Q84 153.8 85 156.5Q86 159.2 87.5 160Q89 160.8 90.9 160.8Q92.8 160.8 93.6 160.2Q94.5 159.8 96.1 159.8Q97.8 159.8 99 158.8Q100.2 157.8 100.2 149Z","M104.1 140.1Q102.5 140.2 102.5 149Q102.5 157.8 104.2 158.8Q106 159.8 111.4 159.5Q116.8 159.2 117.8 156.5Q118.8 153.8 118.6 149.1Q118.5 144.5 112.1 142.2Q105.8 140 104.1 140.1Z","M65 122.4Q64.2 122.2 64.1 123.5Q64 124.8 65.5 129.2Q67 133.8 68.4 135.9Q69.8 138 70.9 140.8Q72 143.5 72 144.6Q72 145.8 73 148.6Q74 151.5 74 153.1Q74 154.8 74.5 155.6Q75 156.5 75 160.9Q75 165.2 73.5 169.6Q72 174 72 175.4Q72 176.8 72.5 177.5Q73 178.2 76 180.2Q79 182.2 81.5 183.5Q84 184.8 85.1 184.8Q86.2 184.8 86.5 183.4Q86.8 182 85.2 178.6Q83.8 175.2 83.8 173.1Q83.8 171 83.2 170.1Q82.8 169.2 82.8 161.1Q82.8 153 82.2 152.1Q81.8 151.2 81.8 146.6Q81.8 142 80.8 138.6Q79.8 135.2 80.8 131.6Q81.8 128 81.2 127.5Q80.8 127 79.1 127.5Q77.5 128 75.1 127Q72.8 126 71.6 126Q70.5 126 68.1 124.2Q65.8 122.5 65 122.4Z","M139.6 121Q139.5 120.2 137.8 120.9Q136 121.5 133.6 123.8Q131.2 126 127.6 126.8Q124 127.5 123 128.8Q122 130 121.5 140.6Q121 151.2 120.5 152.1Q120 153 120 155.1Q120 157.2 119.5 158.1Q119 159 119 165.6Q119 172.2 118.5 173.1Q118 174 118 175.6Q118 177.2 116.5 180.6Q115 184 115.5 184.9Q116 185.8 120.4 184Q124.8 182.2 127.8 180Q130.8 177.8 130.8 176.4Q130.8 175 129.2 170.1Q127.8 165.2 127.8 160.4Q127.8 155.5 128.8 152.6Q129.8 149.8 130.2 146.1Q130.8 142.5 132.2 140.2Q133.8 138 135.8 133.4Q137.8 128.8 137.8 127.6Q137.8 126.5 138.8 124.1Q139.8 121.8 139.6 121Z","M42.1 157.6Q42.5 154.5 42 154.4Q41.5 154.2 40.1 155.5Q38.8 156.8 36.6 157.5Q34.5 158.2 34.1 159.4Q33.8 160.5 33 160.9Q32.2 161.2 32.1 162.5Q32 163.8 33.1 166.6Q34.2 169.5 35 169.4Q35.8 169.2 38 167Q40.2 164.8 41 162.8Q41.8 160.8 42.1 157.6Z","M163.6 156.5Q161.2 155.2 161.1 158.5Q161 161.8 161.8 163.2Q162.5 164.8 164.9 166.8Q167.2 168.8 169 165.8Q170.8 162.8 170.8 160.8Q170.8 158.8 169.5 158Q168.2 157.2 167.1 157.5Q166 157.8 163.6 156.5Z","M31.9 150.1Q31 148.2 29.8 148.8Q28.5 149.2 24.8 154.5Q21 159.8 19.5 163.4Q18 167 18 168.1Q18 169.2 17 172.1Q16 175 16 177.6Q16 180.2 15.5 181.1Q15 182 14.5 187.6Q14 193.2 13.5 194.1Q13 195 13 196.6Q13 198.2 12 201.6Q11 205 11 206.5Q11 208 11.5 208.4Q12 208.8 13 208.8Q14 208.8 14.4 208.4Q14.8 208 14.8 206.2Q14.8 204.5 17.6 198Q20.5 191.5 21.1 188.5Q21.8 185.5 25.2 178.1Q28.8 170.8 28.8 169.6Q28.8 168.5 29.8 165.6Q30.8 162.8 30.8 160.8Q30.8 158.8 31.8 157.9Q32.8 157 32.8 154.5Q32.8 152 31.9 150.1Z","M87.1 161.5Q85.8 161 85.4 161.4Q85 161.8 85 165.2Q85 168.8 87.5 177.4Q90 186 90.5 186.6Q91 187.2 93 188Q95 188.8 97.6 188.6Q100.2 188.5 100.4 174.5Q100.5 160.5 98.2 160.8Q96 161 95.1 161.5Q94.2 162 91.4 162Q88.5 162 87.1 161.5Z","M117.2 161.5Q116.8 161 115.4 161Q114 161 113.1 161.5Q112.2 162 108 161.5Q103.8 161 103.1 161.5Q102.5 162 102.5 175.2Q102.5 188.5 105.1 188.6Q107.8 188.8 110 187.8Q112.2 186.8 114 182.2Q115.8 177.8 115.8 176.1Q115.8 174.5 116.2 173.6Q116.8 172.8 116.8 169.1Q116.8 165.5 117.2 164.6Q117.8 163.8 117.8 162.9Q117.8 162 117.2 161.5Z","M172 162.6Q171.2 162.2 170 164.8Q168.8 167.2 169.4 169.5Q170 171.8 173.6 175.8Q177.2 179.8 177.5 178.4Q177.8 177 176.2 174.1Q174.8 171.2 173.8 168.2Q172.8 165.2 172.8 164.1Q172.8 163 172 162.6Z","M172 148.4Q171.2 148.2 170.6 152.1Q170 156 171 156.9Q172 157.8 172.5 161.2Q173 164.8 177 174.6Q181 184.5 181 185.8Q181 187 184 192.8Q187 198.5 188.5 203.1Q190 207.8 190.9 208.2Q191.8 208.8 192.2 208.4Q192.8 208 192.8 206.5Q192.8 205 192.2 204.1Q191.8 203.2 191.8 202.1Q191.8 201 190.8 198.1Q189.8 195.2 189.8 193.6Q189.8 192 188.8 189.1Q187.8 186.2 187.8 182.6Q187.8 179 187.2 178.1Q186.8 177.2 186.8 175.1Q186.8 173 185.8 169.5Q184.8 166 183.2 162.9Q181.8 159.8 179 155.9Q176.2 152 174.5 150.2Q172.8 148.5 172 148.4Z","M39.5 168.9Q39.2 167 36.4 169.5Q33.5 172 29.2 177.4Q25 182.8 20 193.9Q15 205 15.2 207.2Q15.5 209.5 16.5 209.4Q17.5 209.2 19.8 204.1Q22 199 25 194Q28 189 32.4 183Q36.8 177 38.2 173.9Q39.8 170.8 39.5 168.9Z","M164.2 166.8Q163.2 166.5 163.1 168.1Q163 169.8 165 173.9Q167 178 174.4 188.5Q181.8 199 184 204.1Q186.2 209.2 187.5 209.2Q188.8 209.2 189.2 208.1Q189.8 207 185.8 197.9Q181.8 188.8 178.5 183.9Q175.2 179 172.6 176.4Q170 173.8 167.6 170.4Q165.2 167 164.2 166.8Z","M71.9 180.2Q71.2 180.2 69.1 184.1Q67 188 67.6 190.1Q68.2 192.2 69.8 192.6Q71.2 193 71.9 193.9Q72.5 194.8 74.1 195.4Q75.8 196 77.8 198.5Q79.8 201 81.6 205.9Q83.5 210.8 85.1 211.4Q86.8 212 89.1 215.2Q91.5 218.5 93 218.5Q94.5 218.5 94.6 217.6Q94.8 216.8 93.4 215.2Q92 213.8 92.2 212.6Q92.5 211.5 88.6 204.1Q84.8 196.8 81.9 192.8Q79 188.8 77.1 185.4Q75.2 182 73.9 181.1Q72.5 180.2 71.9 180.2Z","M80.6 185.6Q80 186 83.5 192.5Q87 199 87.9 200Q88.8 201 91.9 207.5Q95 214 96.5 215.6Q98 217.2 99.5 218Q101 218.8 103.8 217.5Q106.5 216.2 109.5 210.4Q112.5 204.5 112.8 203Q113 201.5 114.1 200.6Q115.2 199.8 118.4 194.5Q121.5 189.2 120.9 188.5Q120.2 187.8 118.9 188.2Q117.5 188.8 116.6 188.5Q115.8 188.2 115.1 188.9Q114.5 189.5 113.2 189.2Q112 189 111.1 189.5Q110.2 190 108.6 190Q107 190 106.1 190.5Q105.2 191 101.9 191Q98.5 191 97.6 190.5Q96.8 190 94.6 190Q92.5 190 86.9 187.6Q81.2 185.2 80.6 185.6Z","M133.5 183.5Q131.2 180.2 130.5 180.5Q129.8 180.8 129 181.5Q128.2 182.2 128 183.5Q127.8 184.8 125.6 186.4Q123.5 188 122.6 190.6Q121.8 193.2 120.1 194.6Q118.5 196 118.5 197.2Q118.5 198.5 117.2 199.6Q116 200.8 113.1 206.6Q110.2 212.5 110.4 213.5Q110.5 214.5 108.8 216.1Q107 217.8 107.1 220.1Q107.2 222.5 108.8 222.5Q110.2 222.5 112.1 219.4Q114 216.2 116.8 214.2Q119.5 212.2 120.1 209.9Q120.8 207.5 122.9 203.8Q125 200 127.8 197.6Q130.5 195.2 130.6 194.5Q130.8 193.8 134.1 193Q137.5 192.2 137.6 191.6Q137.8 191 136.8 188.9Q135.8 186.8 133.5 183.5Z","M69.5 194.9Q68.2 194.2 66.8 194.9Q65.2 195.5 63.1 199.1Q61 202.8 59.6 206.1Q58.2 209.5 58.6 212.4Q59 215.2 58.5 216.1Q58 217 58.5 218.8Q59 220.5 58.9 223.9Q58.8 227.2 59.4 228.4Q60 229.5 59.9 231.9Q59.8 234.2 60.4 235.4Q61 236.5 60.9 237.9Q60.8 239.2 61.4 240.4Q62 241.5 61.9 244.4Q61.8 247.2 62.9 249.9Q64 252.5 64 254.2Q64 256 64.5 256.8Q65 257.5 65 259.2Q65 261 65.5 261.8Q66 262.5 66.2 264.9Q66.5 267.2 65.2 265.5Q64 263.8 63.4 262Q62.8 260.2 62.2 255.5Q61.8 250.8 61.2 250Q60.8 249.2 60.9 247.9Q61 246.5 60.4 245.4Q59.8 244.2 59.9 241.4Q60 238.5 59.4 237.4Q58.8 236.2 58.9 234.9Q59 233.5 58.4 232.4Q57.8 231.2 57.9 226.9Q58 222.5 57.1 221.4Q56.2 220.2 55.8 220.2Q55.2 220.2 54.6 221.6Q54 223 54 225.6Q54 228.2 53.5 229.1Q53 230 53 232.6Q53 235.2 52.5 236.1Q52 237 52 241.4Q52 245.8 52.5 246.6Q53 247.5 53 251.6Q53 255.8 53.5 256.6Q54 257.5 54 260.6Q54 263.8 55.5 268.1Q57 272.5 58.6 280Q60.2 287.5 61 287.4Q61.8 287.2 62.5 286.5Q63.2 285.8 66 281.1Q68.8 276.5 69.6 275.9Q70.5 275.2 70 274.2Q69.5 273.2 70.4 273Q71.2 272.8 72 271.8Q72.8 270.8 77.2 257.6Q81.8 244.5 83.2 243.2Q84.8 242 84.8 239.2Q84.8 236.5 85.2 235.6Q85.8 234.8 85.8 230.1Q85.8 225.5 86.8 223.1Q87.8 220.8 87.8 219.9Q87.8 219 87 217.6Q86.2 216.2 85.8 216.2Q85.2 216.2 84.5 218.1Q83.8 220 83.4 220Q83 220 81.9 215Q80.8 210 78.8 205.9Q76.8 201.8 73.8 198.6Q70.8 195.5 69.5 194.9Z","M89 219.4Q88.5 219.2 87.2 222.5Q86 225.8 85.5 235.4Q85 245 86 247.1Q87 249.2 87.1 250.8Q87.2 252.2 88.2 253.4Q89.2 254.5 89.8 254.5Q90.2 254.5 91.5 250.8Q92.8 247 92.8 245.2Q92.8 243.5 93.2 242.6Q93.8 241.8 93.8 239Q93.8 236.2 94.2 235.1Q94.8 234 94.4 233.4Q94 232.8 94.2 231.5Q94.5 230.2 92 224.9Q89.5 219.5 89 219.4Z","M135.9 194Q135 194 131.2 197.5Q127.5 201 125.8 204Q124 207 122 214Q120 221 120 228.6Q120 236.2 119.5 238Q119 239.8 121 244.1Q123 248.5 125.5 256.1Q128 263.8 130.6 269.5Q133.2 275.2 134.5 276.1Q135.8 277 136.4 279Q137 281 138.2 282.9Q139.5 284.8 140.8 286Q142 287.2 142.8 287.4Q143.5 287.5 143.6 285Q143.8 282.5 145.8 276.1Q147.8 269.8 148.2 264.1Q148.8 258.5 149.2 257.6Q149.8 256.8 149.8 253.6Q149.8 250.5 150.2 249.6Q150.8 248.8 150.8 240.9Q150.8 233 150.2 232.1Q149.8 231.2 149.8 228.6Q149.8 226 149.2 225.1Q148.8 224.2 148.8 222.6Q148.8 221 148 220.6Q147.2 220.2 146.6 221.6Q146 223 146 227.1Q146 231.2 145.5 232.1Q145 233 145 234.6Q145 236.2 144 239.6Q143 243 143 245.1Q143 247.2 141 252.9Q139 258.5 138.5 261.9Q138 265.2 137.1 266.2Q136.2 267.2 136 266.5Q135.8 265.8 137.8 260Q139.8 254.2 139.8 250.9Q139.8 247.5 140.2 246.6Q140.8 245.8 140.8 243.6Q140.8 241.5 141.2 240.6Q141.8 239.8 142.2 235.1Q142.8 230.5 143.2 229.6Q143.8 228.8 143.8 219.1Q143.8 209.5 144.1 208.5Q144.5 207.5 141.9 201.8Q139.2 196 138 195Q136.8 194 135.9 194Z","M85.1 246.6Q84.5 246.2 84.2 248.5Q84 250.8 84.5 251.6Q85 252.5 85 260.2Q85 268 85.6 268.2Q86.2 268.5 87 266.2Q87.8 264 87.8 262.2Q87.8 260.5 88.2 259.6Q88.8 258.8 88.8 256.4Q88.8 254 87.9 253.2Q87 252.5 86.4 249.8Q85.8 247 85.1 246.6Z","M117.2 215.2Q116.8 215 113.6 220Q110.5 225 109.2 227.9Q108 230.8 108 233.2Q108 235.8 108.5 236.6Q109 237.5 109 239.6Q109 241.8 109.6 243.1Q110.2 244.5 110.6 247.8Q111 251 113 256.1Q115 261.2 115.5 264Q116 266.8 117.5 269.6Q119 272.5 119.1 275.1Q119.2 277.8 126 277.8Q132.8 277.8 132.8 276.2Q132.8 274.8 130.2 269.6Q127.8 264.5 125.2 256.6Q122.8 248.8 120.8 244.6Q118.8 240.5 118.8 237.8Q118.8 235 118.2 234.1Q117.8 233.2 117.8 224.4Q117.8 215.5 117.2 215.2Z","M126.1 278Q119.5 278 121.2 283.1Q123 288.2 123 289.5Q123 290.8 124.9 291.8Q126.8 292.8 127.9 291.4Q129 290 130.9 285Q132.8 280 132.8 279Q132.8 278 126.1 278Z","M83.5 247.8Q83.2 244.2 82.5 244.9Q81.8 245.5 79.5 252.6Q77.2 259.8 76.1 261.9Q75 264 75 265.2Q75 266.5 72.5 271.6Q70 276.8 70.1 277.2Q70.2 277.8 77 277.8Q83.8 277.8 83.8 276.6Q83.8 275.5 84.2 274.6Q84.8 273.8 84.8 263.4Q84.8 253 84.2 252.1Q83.8 251.2 83.5 247.8Z","M77 278Q70.2 278 72.8 284.8Q75.2 291.5 76.1 292.1Q77 292.8 78.1 292.2Q79.2 291.8 80.5 289.2Q81.8 286.8 81.8 285.5Q81.8 284.2 82.8 281.1Q83.8 278 77 278Z","M55.9 315.1Q55 313.2 54.2 313.6Q53.5 314 50.8 318.9Q48 323.8 45.5 330.9Q43 338 43 343.9Q43 349.8 43.5 350.6Q44 351.5 44 352.6Q44 353.8 44.9 355.2Q45.8 356.8 46.8 356.5Q47.8 356.2 48.5 355.5Q49.2 354.8 51 351.9Q52.8 349 54.2 344.4Q55.8 339.8 55.8 337.6Q55.8 335.5 56.2 334.6Q56.8 333.8 56.8 325.4Q56.8 317 55.9 315.1Z","M70.9 281Q70 279.2 69.1 279.8Q68.2 280.2 66.1 283.9Q64 287.5 62 289.2Q60 291 59.6 295Q59.2 299 58.6 300.5Q58 302 58 304.2Q58 306.5 56.9 309.6Q55.8 312.8 64.2 312.8Q72.8 312.8 75.8 305.4Q78.8 298 78.6 295.8Q78.5 293.5 76.8 293.1Q75 292.8 74 291.2Q73 289.8 72.4 286.2Q71.8 282.8 70.9 281Z","M72 313.8Q72.5 313 64.1 313Q55.8 313 55.9 313.9Q56 314.8 56.9 315.5Q57.8 316.2 57.9 317.2Q58 318.2 57.5 319.1Q57 320 57 327.1Q57 334.2 56.4 335.8Q55.8 337.2 55.4 341.2Q55 345.2 52 350.9Q49 356.5 47 357.8Q45 359 45.5 360.1Q46 361.2 46 364.6Q46 368 47 371.1Q48 374.2 48 379.6Q48 385 48.9 387.2Q49.8 389.5 51 388.6Q52.2 387.8 52.8 386.8Q53.2 385.8 54.8 387.6Q56.2 389.5 57.1 389.6Q58 389.8 58.4 389.2Q58.8 388.8 58.8 386.1Q58.8 383.5 59.2 382.6Q59.8 381.8 59.8 380.5Q59.8 379.2 62.8 371.1Q65.8 363 65.8 362Q65.8 361 64.1 358.4Q62.5 355.8 61.6 352.6Q60.8 349.5 60.8 347.5Q60.8 345.5 61.2 344.6Q61.8 343.8 61.8 340.9Q61.8 338 61.2 337.1Q60.8 336.2 60.8 334.8Q60.8 333.2 62.2 328.2Q63.8 323.2 64.8 321.2Q65.8 319.2 68.6 316.9Q71.5 314.5 72 313.8Z","M134.1 278.5Q133.5 278.2 133.2 280.2Q133 282.2 132 284.1Q131 286 130.2 289.1Q129.5 292.2 129 292.9Q128.5 293.5 126.4 293.4Q124.2 293.2 124.1 294.6Q124 296 125.4 300.2Q126.8 304.5 127.8 305.8Q128.8 307 130.1 309.9Q131.5 312.8 139.4 312.8Q147.2 312.8 147.4 312Q147.5 311.2 146.1 307.4Q144.8 303.5 144.2 297.8Q143.8 292 143 290.5Q142.2 289 140 286.8Q137.8 284.5 136.2 281.6Q134.8 278.8 134.1 278.5Z","M139.4 313Q131.8 313 133.9 315.1Q136 317.2 136.9 318.6Q137.8 320 137.9 321.5Q138 323 140 328.1Q142 333.2 142 340.2Q142 347.2 141.5 348.1Q141 349 141 351.2Q141 353.5 139.9 356.1Q138.8 358.8 137.9 359.9Q137 361 137 362Q137 363 139.5 369.6Q142 376.2 142 377.6Q142 379 143 381.6Q144 384.2 144 386Q144 387.8 144.6 388.6Q145.2 389.5 145.8 389.5Q146.2 389.5 147.9 387.5Q149.5 385.5 150.9 387.5Q152.2 389.5 153.1 389.6Q154 389.8 154.4 389.2Q154.8 388.8 154.8 383.1Q154.8 377.5 155.2 376.6Q155.8 375.8 155.8 373.1Q155.8 370.5 156.4 369Q157 367.5 157.4 363.2Q157.8 359 155.4 356.4Q153 353.8 149.9 346.6Q146.8 339.5 146.8 336.8Q146.8 334 146.2 333.1Q145.8 332.2 145.8 324.8Q145.8 317.2 146.4 315.1Q147 313 139.4 313Z","M148.5 313.6Q147.8 313.2 146.9 315.6Q146 318 146 324.9Q146 331.8 146.5 332.6Q147 333.5 147 336.1Q147 338.8 150 345.9Q153 353 155.5 355.2Q158 357.5 158.9 354.6Q159.8 351.8 159.8 344.9Q159.8 338 157.8 331.9Q155.8 325.8 153.8 321.8Q151.8 317.8 150.5 315.9Q149.2 314 148.5 313.6Z","M72.6 317.2Q72.5 315.2 71.8 315.4Q71 315.5 68.8 318.2Q66.5 321 66.2 322.1Q66 323.2 65 324.6Q64 326 63.5 327.5Q63 329 63 330.6Q63 332.2 62.5 333.1Q62 334 62 341.4Q62 348.8 62.5 349.6Q63 350.5 63 352.1Q63 353.8 63.5 355.2Q64 356.8 64.9 358.1Q65.8 359.5 67.2 358.2Q68.8 357 71.8 349.9Q74.8 342.8 74.8 335.9Q74.8 329 74.2 328.1Q73.8 327.2 73.8 324.1Q73.8 321 73.2 320.1Q72.8 319.2 72.6 317.2Z","M131.4 315Q130.8 315 130.4 315.5Q130 316 130 319.1Q130 322.2 129.5 323.1Q129 324 129 329.1Q129 334.2 128.5 336Q128 337.8 128.5 338.6Q129 339.5 129 341.6Q129 343.8 131.8 350.8Q134.5 357.8 135.4 358.6Q136.2 359.5 137.2 359.1Q138.2 358.8 139.5 355.8Q140.8 352.8 140.8 350.6Q140.8 348.5 141.2 347.6Q141.8 346.8 141.8 340.4Q141.8 334 139.2 327.4Q136.8 320.8 134.4 317.9Q132 315 131.4 315Z","M145.5 210.9Q145 210.8 144.6 211.1Q144.2 211.5 144.2 216.2Q144.2 221 144.9 221.4Q145.5 221.8 146.4 220.6Q147.2 219.5 147.2 216.5Q147.2 213.5 146.6 212.2Q146 211 145.5 210.9Z","M32.6 167.2Q31.5 165.2 31 165.4Q30.5 165.5 30.1 166.1Q29.8 166.8 29.5 168.8Q29.2 170.8 27.8 174Q26.2 177.2 26.6 177.8Q27 178.2 27.9 177.9Q28.8 177.5 31.2 174.2Q33.8 171 33.8 170.1Q33.8 169.2 32.6 167.2Z","M78 76.5Q78 76 76.9 75.8Q75.8 75.5 73.9 76.1Q72 76.8 70 77.8Q68 78.8 67.8 79.4Q67.5 80 68.4 80.6Q69.2 81.2 71 81.1Q72.8 81 74 80.5Q75.2 80 76.6 78.5Q78 77 78 76.5Z"],"knees":[]},"back":{"w":193,"h":420,"groups":{"Aductores":["M92.2 225.2Q92 225 89.1 226.1Q86.2 227.2 85.6 227.8Q85 228.2 85.1 229.8Q85.2 231.2 86.1 233.6Q87 236 87 237Q87 238 87.4 238.5Q87.8 239 89.8 238.4Q91.8 237.8 92.1 237.4Q92.5 237 92.6 233.1Q92.8 229.2 92.6 227.4Q92.5 225.5 92.2 225.2Z","M105.8 225.8Q103.8 224.8 103.5 225Q103.2 225.2 103.1 230.4Q103 235.5 103.1 236.1Q103.2 236.8 103.9 237Q104.5 237.2 106.5 235.9Q108.5 234.5 109.5 232.6Q110.5 230.8 110.8 229.5Q111 228.2 110.5 227.8Q110 227.2 108.9 227Q107.8 226.8 105.8 225.8Z"],"Antebrazo y agarre":["M161.2 144.8Q159.2 144.5 158.9 145.1Q158.5 145.8 158.5 148.9Q158.5 152 158 153.4Q157.5 154.8 156.9 154.8Q156.2 154.8 154.6 153.5Q153 152.2 152 152.4Q151 152.5 150.6 152.9Q150.2 153.2 150.4 157.1Q150.5 161 151 162.9Q151.5 164.8 153.1 168.9Q154.8 173 161.5 183.4Q168.2 193.8 171.2 199.4Q174.2 205 174.9 206.8Q175.5 208.5 176.1 209Q176.8 209.5 177.2 209.5Q177.8 209.5 179.1 208.8Q180.5 208 182.2 207.5Q184 207 184.1 206.4Q184.2 205.8 182.2 198.9Q180.2 192 180.2 190.8Q180.2 189.5 179.8 188.5Q179.2 187.5 179.2 186.2Q179.2 185 178.8 183.8Q178.2 182.5 178.2 181.1Q178.2 179.8 177.9 178.6Q177.5 177.5 177.4 175.1Q177.2 172.8 176.8 170.4Q176.2 168 175.1 164.6Q174 161.2 171.1 156.2Q168.2 151.2 165.8 148.1Q163.2 145 161.2 144.8Z","M31.9 144.8Q31.2 144 30.5 144Q29.8 144 26.6 147.8Q23.5 151.5 21.1 155.6Q18.8 159.8 17.6 163Q16.5 166.2 14.4 179Q12.2 191.8 11.4 194.8Q10.5 197.8 10.4 199.2Q10.2 200.8 9.5 202.6Q8.8 204.5 8.8 205Q8.8 205.5 9.1 205.9Q9.5 206.2 12.4 207.6Q15.2 209 16.2 208.9Q17.2 208.8 20.4 201.9Q23.5 195 30.2 184.6Q37 174.2 39.1 169.5Q41.2 164.8 41.8 162.5Q42.2 160.2 42.4 156.9Q42.5 153.5 42.4 153.2Q42.2 153 41.6 153Q41 153 39.8 153.8Q38.5 154.5 37.5 154.4Q36.5 154.2 35.5 152.8Q34.5 151.2 33.4 150.2Q32.2 149.2 32.1 148.2Q32 147.2 32.2 146.4Q32.5 145.5 31.9 144.8Z"],"Core":["M97.2 122Q88.8 121.8 87 125.2Q85.2 128.8 80.4 133.5Q75.5 138.2 75.6 138.8Q75.8 139.2 79 143.2Q82.2 147.2 83.8 149.8Q85.2 152.2 87.6 157.9Q90 163.5 90 165.2Q90 167 89.5 168.1Q89 169.2 87.5 171.2Q86 173.2 84.2 174.4Q82.5 175.5 81.5 176.5Q80.5 177.5 80.4 178.4Q80.2 179.2 85 181.2Q89.8 183.2 93 187Q96.2 190.8 97.2 191.4Q98.2 192 99.2 191.8Q100.2 191.5 101.4 190.1Q102.5 188.8 102.8 187.2Q103 185.8 104.1 184.5Q105.2 183.2 108.9 181.2Q112.5 179.2 113.4 179.2Q114.2 179.2 114.8 178.8Q115.2 178.2 114.8 177.2Q114.2 176.2 112.6 175.5Q111 174.8 109.2 172.8Q107.5 170.8 106.8 169Q106 167.2 105.9 166.2Q105.8 165.2 106.5 161.5Q107.2 157.8 109.6 152.9Q112 148 115.4 144.4Q118.8 140.8 119.1 139.6Q119.5 138.5 117.9 137.4Q116.2 136.2 113.4 133.5Q110.5 130.8 108.8 128.1Q107 125.5 106.4 123.9Q105.8 122.2 97.2 122Z"],"Dorsales":["M132.6 118.4Q131.8 116.5 129.8 118.6Q127.8 120.8 124.1 122.5Q120.5 124.2 117.8 124.4Q115 124.5 111.6 123.2Q108.2 122 107.4 122.2Q106.5 122.5 106.9 124Q107.2 125.5 109 128.1Q110.8 130.8 113.5 133.4Q116.2 136 118 137.2Q119.8 138.5 119.4 139.6Q119 140.8 115.6 144.4Q112.2 148 109.9 152.9Q107.5 157.8 106.8 161.5Q106 165.2 106.1 166.2Q106.2 167.2 107.4 169.5Q108.5 171.8 109.8 173.1Q111 174.5 112.6 175.2Q114.2 176 115.1 176.9Q116 177.8 119.2 177.8Q122.5 177.8 123.6 178.1Q124.8 178.5 126 178.4Q127.2 178.2 127.2 177.4Q127.2 176.5 125.8 172.8Q124.2 169 123.2 165.2Q122.2 161.5 122.2 158.6Q122.2 155.8 122.8 154.1Q123.2 152.5 123.4 150.8Q123.5 149 125 144Q126.5 139 128.4 134.8Q130.2 130.5 131.9 125.4Q133.5 120.2 132.6 118.4Z","M62 113.4Q61.2 113 60.9 114Q60.5 115 60.5 116.5Q60.5 118 61 119.1Q61.5 120.2 62 123Q62.5 125.8 66 133.5Q69.5 141.2 71.5 148.2Q73.5 155.2 73.5 158.6Q73.5 162 71.5 169.2Q69.5 176.5 70.5 177.1Q71.5 177.8 74.5 177.8Q77.5 177.8 78.6 178Q79.8 178.2 81.1 176.8Q82.5 175.2 84.2 174.1Q86 173 87.4 171.1Q88.8 169.2 89.2 168.1Q89.8 167 89.8 165.2Q89.8 163.5 87.4 157.9Q85 152.2 83.5 149.8Q82 147.2 78.8 143.2Q75.5 139.2 75.4 138.8Q75.2 138.2 80.1 133.5Q85 128.8 86.4 126.2Q87.8 123.8 87.9 123Q88 122.2 87.5 121.9Q87 121.5 83.8 122.8Q80.5 124 76.5 123.9Q72.5 123.8 70.6 122.5Q68.8 121.2 65.8 117.5Q62.8 113.8 62 113.4Z"],"Espalda alta":["M122.9 80.2Q122.5 80 118.4 80.6Q114.2 81.2 112 82.1Q109.8 83 107.4 85.1Q105 87.2 104.2 89Q103.5 90.8 103.8 92.9Q104 95 103.4 96.9Q102.8 98.8 102.5 100.6Q102.2 102.5 102.2 107.4Q102.2 112.2 101.9 113.1Q101.5 114 101.5 114.9Q101.5 115.8 104.1 118.6Q106.8 121.5 110.1 122.8Q113.5 124 117 124Q120.5 124 122 123.4Q123.5 122.8 124.2 122.1Q125 121.5 125.4 120.5Q125.8 119.5 128.9 114.8Q132 110 133.1 105.6Q134.2 101.2 134.6 100.6Q135 100 134.9 98.6Q134.8 97.2 130.1 92.5Q125.5 87.8 124.6 85.8Q123.8 83.8 123.5 82.1Q123.2 80.5 122.9 80.2Z","M73.5 80Q70.8 79.5 70.2 80Q69.8 80.5 70 81.2Q70.2 82 70.1 83.8Q70 85.5 69.4 87.1Q68.8 88.8 66.1 91.2Q63.5 93.8 63.4 94.8Q63.2 95.8 61.1 97.5Q59 99.2 59.9 103Q60.8 106.8 61.5 108.8Q62.2 110.8 62.2 111.8Q62.2 112.8 64.8 116.1Q67.2 119.5 69.6 121.4Q72 123.2 73.5 123.5Q75 123.8 77.8 123.8Q80.5 123.8 81.6 123.5Q82.8 123.2 85.6 122Q88.5 120.8 89.9 118.5Q91.2 116.2 91.2 113.9Q91.2 111.5 91.5 110.8Q91.8 110 91.4 109.2Q91 108.5 91 106.4Q91 104.2 90.5 103.1Q90 102 90 97.4Q90 92.8 88.5 89.9Q87 87 86 85.9Q85 84.8 80.6 82.6Q76.2 80.5 73.5 80Z"],"Gemelos y tobillo":["M128.4 306Q119.8 306 119.5 306.8Q119.2 307.5 119.9 309.1Q120.5 310.8 120.8 313.1Q121 315.5 120.2 318Q119.5 320.5 118.5 325.9Q117.5 331.2 117.5 335.5Q117.5 339.8 118 342.1Q118.5 344.5 119.6 347.8Q120.8 351 122.6 354.9Q124.5 358.8 125.5 362.5Q126.5 366.2 127 367.2Q127.5 368.2 129 374.2Q130.5 380.2 130.5 381.5Q130.5 382.8 131 384.2Q131.5 385.8 131.5 387.4Q131.5 389 131.8 389.2Q132 389.5 132.8 389.5Q133.5 389.5 135 388.8Q136.5 388 137 388Q137.5 388 138.5 388.9Q139.5 389.8 141.5 390.2Q143.5 390.8 143.9 390.4Q144.2 390 144.2 385.5Q144.2 381 144.8 378Q145.2 375 146.2 371.1Q147.2 367.2 147.2 366.1Q147.2 365 147.8 363.6Q148.2 362.2 148.2 361.1Q148.2 360 148.8 358.6Q149.2 357.2 150.2 351.6Q151.2 346 151.2 341.6Q151.2 337.2 150.8 335.9Q150.2 334.5 150.2 333.6Q150.2 332.8 148.6 328.2Q147 323.8 143 315.5Q139 307.2 138 306.6Q137 306 128.4 306Z","M75.8 306.2Q75.2 306 67.5 306Q59.8 306 58.5 306.8Q57.2 307.5 56.8 308.8Q56.2 310 52.9 315.6Q49.5 321.2 48 324.8Q46.5 328.2 45.5 331.5Q44.5 334.8 44.1 338Q43.8 341.2 44.1 345.2Q44.5 349.2 45 350.6Q45.5 352 46 355.6Q46.5 359.2 47 360.6Q47.5 362 47.5 363.1Q47.5 364.2 48.4 367.8Q49.2 371.2 49.4 373.9Q49.5 376.5 50 378.1Q50.5 379.8 50.6 384.6Q50.8 389.5 51.1 389.9Q51.5 390.2 52.6 390.1Q53.8 390 55.8 389Q57.8 388 58.4 388.1Q59 388.2 60.4 389.4Q61.8 390.5 62.2 390.6Q62.8 390.8 63 390.5Q63.2 390.2 63.4 387.6Q63.5 385 64.9 378.9Q66.2 372.8 68.2 366.8Q70.2 360.8 72.6 355.4Q75 350 76.1 346.5Q77.2 343 77.2 341.9Q77.2 340.8 77.6 339.5Q78 338.2 78 335.6Q78 333 76.2 324.2Q74.5 315.5 74.9 312.9Q75.2 310.2 75.8 309Q76.2 307.8 76.2 307.1Q76.2 306.5 75.8 306.2Z"],"Glúteos":["M59.5 198.8Q58.2 202.5 59.4 204.6Q60.5 206.8 61.4 211.4Q62.2 216 62.8 216.9Q63.2 217.8 66.2 220Q69.2 222.2 71.9 223.5Q74.5 224.8 76.5 225.1Q78.5 225.5 81.4 225.4Q84.2 225.2 88 223.4Q91.8 221.5 92.9 220.4Q94 219.2 95 217.6Q96 216 96.1 207.9Q96.2 199.8 96.9 199.4Q97.5 199 98 199.5Q98.5 200 98.5 205.5Q98.5 211 99.6 214.5Q100.8 218 102.4 219.8Q104 221.5 105.5 222.4Q107 223.2 109.4 224.2Q111.8 225.2 112.8 225.2Q113.8 225.2 114.4 225Q115 224.8 118 224.8Q121 224.8 124.9 222.8Q128.8 220.8 129.2 219.6Q129.8 218.5 132.4 215.8Q135 213 135.1 211.4Q135.2 209.8 135.8 208.5Q136.2 207.2 136.1 205.6Q136 204 137 202Q138 200 133.5 190.1Q129 180.2 128.2 179.5Q127.5 178.8 126.1 178.8Q124.8 178.8 123.6 178.4Q122.5 178 119.5 178Q116.5 178 115.5 178.8Q114.5 179.5 113.2 179.6Q112 179.8 108.6 181.6Q105.2 183.5 104.4 184.4Q103.5 185.2 103.2 186.8Q103 188.2 102.1 189.5Q101.2 190.8 100.2 191.5Q99.2 192.2 98.6 192.2Q98 192.2 96.5 191Q95 189.8 94.6 189Q94.2 188.2 92 185.9Q89.8 183.5 87.5 182.4Q85.2 181.2 83.1 180.8Q81 180.2 80.1 179.5Q79.2 178.8 78.2 178.4Q77.2 178 74.4 178Q71.5 178 70.6 177.8Q69.8 177.5 69.2 177.8Q68.8 178 64.8 186.5Q60.8 195 59.5 198.8Z"],"Hombros":["M127.1 78.2Q123.8 80 123.9 81.9Q124 83.8 124.9 85.8Q125.8 87.8 129.6 91.9Q133.5 96 136.1 97.5Q138.8 99 139.1 99.6Q139.5 100.2 140.9 101Q142.2 101.8 143.5 103.4Q144.8 105 148.1 106.8Q151.5 108.5 152.4 108.5Q153.2 108.5 153.8 107.1Q154.2 105.8 154.2 100.5Q154.2 95.2 153.1 91.9Q152 88.5 151.1 87Q150.2 85.5 148.2 83.4Q146.2 81.2 145 80.4Q143.8 79.5 141.4 78.5Q139 77.5 134.8 77Q130.5 76.5 127.1 78.2Z","M69 79.8Q68.5 79.2 66.9 78.6Q65.2 78 64.4 77.2Q63.5 76.5 59 77Q54.5 77.5 51.4 78.9Q48.2 80.2 46.2 82Q44.2 83.8 43 85.6Q41.8 87.5 40.6 90.2Q39.5 93 39.5 94.2Q39.5 95.5 39.1 96.5Q38.8 97.5 38.8 99.9Q38.8 102.2 39.1 105.4Q39.5 108.5 39.8 108.8Q40 109 41.4 108.2Q42.8 107.5 45.9 105Q49 102.5 56.2 98Q63.5 93.5 65.6 91.6Q67.8 89.8 68.4 88.8Q69 87.8 69.5 85.4Q70 83 69.8 81.6Q69.5 80.2 69 79.8Z"],"Isquiosurales":["M58.5 204.4Q58 204.2 57.4 205.5Q56.8 206.8 55.6 210.8Q54.5 214.8 53.5 220.2Q52.5 225.8 52 231.2Q51.5 236.8 51.5 243Q51.5 249.2 52 252Q52.5 254.8 52.5 256.8Q52.5 258.8 52.9 259.8Q53.2 260.8 53.9 265.5Q54.5 270.2 56 275.8Q57.5 281.2 57.5 282.6Q57.5 284 58 285.9Q58.5 287.8 58.5 294.5Q58.5 301.2 57.9 303.6Q57.2 306 57.5 306.4Q57.8 306.8 58.6 306.2Q59.5 305.8 68.1 305.9Q76.8 306 78 303Q79.2 300 79.2 299.1Q79.2 298.2 79.8 297.1Q80.2 296 80.2 294.9Q80.2 293.8 81.8 288.2Q83.2 282.8 83.2 282Q83.2 281.2 86.2 270.9Q89.2 260.5 89.2 259.5Q89.2 258.5 89.8 257.1Q90.2 255.8 91.2 249.8Q92.2 243.8 92.2 241.2Q92.2 238.8 91.6 238.4Q91 238 89.8 238.6Q88.5 239.2 87.9 239.1Q87.2 239 87 237.5Q86.8 236 85.9 233.6Q85 231.2 85 230.2Q85 229.2 84.5 228.6Q84 228 79.8 227.6Q75.5 227.2 74.9 226Q74.2 224.8 71.8 223.6Q69.2 222.5 65.9 219.9Q62.5 217.2 61.2 211.6Q60 206 59.5 205.2Q59 204.5 58.5 204.4Z","M138.6 202.2Q138.2 201.8 137.6 202Q137 202.2 136.6 203.1Q136.2 204 136.4 205.6Q136.5 207.2 136 208.5Q135.5 209.8 135.4 211.4Q135.2 213 132.6 215.8Q130 218.5 129.5 219.6Q129 220.8 128.5 221.2Q128 221.8 124.8 223.2Q121.5 224.8 121.4 225.6Q121.2 226.5 120.6 227Q120 227.5 117.5 227.5Q115 227.5 113.2 227.9Q111.5 228.2 110.2 231.2Q109 234.2 106.1 236.4Q103.2 238.5 103.4 241.9Q103.5 245.2 104.4 249.1Q105.2 253 105.4 254.8Q105.5 256.5 106 257.9Q106.5 259.2 106.5 260.2Q106.5 261.2 109.5 271.6Q112.5 282 112.5 282.8Q112.5 283.5 113.5 286.9Q114.5 290.2 114.5 291.5Q114.5 292.8 115 294.1Q115.5 295.5 115.5 296.4Q115.5 297.2 116.6 300.5Q117.8 303.8 118.5 304.8Q119.2 305.8 128.2 305.8Q137.2 305.8 137.9 306.1Q138.5 306.5 138.8 306.4Q139 306.2 138.2 301Q137.5 295.8 137.5 292.9Q137.5 290 137.9 288.9Q138.2 287.8 138.2 286Q138.2 284.2 138.8 283Q139.2 281.8 139.2 280.5Q139.2 279.2 140.2 276Q141.2 272.8 141.9 268.8Q142.5 264.8 142.9 263.9Q143.2 263 143.2 261.5Q143.2 260 143.8 258.4Q144.2 256.8 144.2 254.9Q144.2 253 144.8 250.4Q145.2 247.8 145.2 241.2Q145.2 234.8 144.9 233.4Q144.5 232 144.4 228.6Q144.2 225.2 143.8 223.2Q143.2 221.2 143.2 219.6Q143.2 218 142.8 216.8Q142.2 215.5 142.2 214.2Q142.2 213 140.6 207.9Q139 202.8 138.6 202.2Z"],"Trapecios":["M95.9 53.9Q93.5 54 90.8 55.2Q88 56.5 87.1 59.9Q86.2 63.2 85 64.8Q83.8 66.2 79.9 68.4Q76 70.5 70.4 73Q64.8 75.5 64.5 76.1Q64.2 76.8 64.8 77.2Q65.2 77.8 67.2 78.6Q69.2 79.5 71.5 79.5Q73.8 79.5 76 80.2Q78.2 81 81.2 82.5Q84.2 84 85.8 85.5Q87.2 87 88.8 89.9Q90.2 92.8 90.2 97.4Q90.2 102 90.8 103.1Q91.2 104.2 91.2 106.4Q91.2 108.5 91.6 109.2Q92 110 91.8 110.8Q91.5 111.5 91.5 113.9Q91.5 116.2 90.5 117.8Q89.5 119.2 89.2 120.2Q89 121.2 89.4 121.5Q89.8 121.8 97.6 121.6Q105.5 121.5 105.5 120.9Q105.5 120.2 103.4 118Q101.2 115.8 101.2 114.9Q101.2 114 101.6 113.1Q102 112.2 102 107.4Q102 102.5 102.2 100.6Q102.5 98.8 103.1 96.9Q103.8 95 103.5 92.9Q103.2 90.8 104 89Q104.8 87.2 107.5 84.9Q110.2 82.5 112.2 81.8Q114.2 81 118.8 80.4Q123.2 79.8 124.8 79.2Q126.2 78.8 127.5 77.9Q128.8 77 128.8 76.5Q128.8 76 119.6 71.5Q110.5 67 109.4 65.8Q108.2 64.5 107.9 63.5Q107.5 62.5 107.4 60.5Q107.2 58.5 106.8 58.1Q106.2 57.8 106 57Q105.8 56.2 102 55Q98.2 53.8 95.9 53.9Z"],"Tríceps":["M57.2 103.8Q56.5 101.5 56 101.5Q55.5 101.5 53 102.9Q50.5 104.2 49 105.6Q47.5 107 45.2 108.2Q43 109.5 41.6 109.4Q40.2 109.2 39.8 109.5Q39.2 109.8 37.4 113Q35.5 116.2 33.5 122.1Q31.5 128 31.5 128.9Q31.5 129.8 31 131.2Q30.5 132.8 30 137.8Q29.5 142.8 31 143.8Q32.5 144.8 32.4 146.8Q32.2 148.8 33.6 150.1Q35 151.5 35.8 152.8Q36.5 154 37.5 154.1Q38.5 154.2 40.5 153.1Q42.5 152 42.4 150.5Q42.2 149 45.1 144.2Q48 139.5 51.5 131.6Q55 123.8 56.1 120Q57.2 116.2 57.8 113.1Q58.2 110 58.1 108Q58 106 57.2 103.8Z","M139.2 100.8Q138.5 100.8 137.6 101.4Q136.8 102 135.9 105.5Q135 109 135 110.2Q135 111.5 135.8 115.8Q136.5 120 137.6 123.5Q138.8 127 141.2 132.6Q143.8 138.2 146.6 143Q149.5 147.8 149.9 149.8Q150.2 151.8 152 152Q153.8 152.2 155 153.4Q156.2 154.5 156.9 154.5Q157.5 154.5 157.9 153.2Q158.2 152 158.4 148.5Q158.5 145 158.9 144.6Q159.2 144.2 161.1 144.2Q163 144.2 162.1 137.4Q161.2 130.5 160.1 126.1Q159 121.8 156.5 115.5Q154 109.2 152.8 109Q151.5 108.8 148.1 107Q144.8 105.2 143.5 103.6Q142.2 102 141.1 101.4Q140 100.8 139.2 100.8Z"],"_":["M63.6 393.2Q63 391.5 61 390Q59 388.5 58.2 388.5Q57.5 388.5 55.6 389.4Q53.8 390.2 52.2 390.5Q50.8 390.8 49.9 393.2Q49 395.8 49.2 397.5Q49.5 399.2 48.9 400.9Q48.2 402.5 45.2 405.8Q42.2 409 40.4 410.2Q38.5 411.5 38 412.5Q37.5 413.5 37.6 413.9Q37.8 414.2 38.5 414.8Q39.2 415.2 44.5 415Q49.8 414.8 51.8 415.5Q53.8 416.2 57.8 416.2Q61.8 416.2 62.4 416Q63 415.8 64.1 414.1Q65.2 412.5 65.2 411.1Q65.2 409.8 64.2 406.9Q63.2 404 63.1 401.8Q63 399.5 63.6 398Q64.2 396.5 64.2 395.8Q64.2 395 63.6 393.2Z","M134.8 389.1Q132 390 131.4 392.1Q130.8 394.2 130.8 395.2Q130.8 396.2 131.5 398.5Q132.2 400.8 132.2 401.6Q132.2 402.5 131 406.8Q129.8 411 130.2 412.8Q130.8 414.5 132.2 415.4Q133.8 416.2 138.2 416.2Q142.8 416.2 144.1 415.6Q145.5 415 150.1 415.1Q154.8 415.2 155.2 415Q155.8 414.8 156 414.4Q156.2 414 156 413.1Q155.8 412.2 152.4 409.4Q149 406.5 147.6 404.5Q146.2 402.5 145.8 401.4Q145.2 400.2 145.4 397.6Q145.5 395 145 393.4Q144.5 391.8 144 391.4Q143.5 391 141.5 390.5Q139.5 390 138.5 389.1Q137.5 388.2 134.8 389.1Z","M184.4 207.8Q184 207.5 182 208Q180 208.5 178.4 209.2Q176.8 210 176.6 211.2Q176.5 212.5 175 215.9Q173.5 219.2 173.5 221.1Q173.5 223 174 224.6Q174.5 226.2 174.5 227.9Q174.5 229.5 174.1 230.8Q173.8 232 174 233.5Q174.2 235 174.9 235.2Q175.5 235.5 175.9 235.1Q176.2 234.8 176.8 233.5Q177.2 232.2 177.4 230.5Q177.5 228.8 178.1 228.1Q178.8 227.5 179.1 227.5Q179.5 227.5 180 228Q180.5 228.5 180.9 230.4Q181.2 232.2 181.2 233.9Q181.2 235.5 180.8 237Q180.2 238.5 177.9 242.5Q175.5 246.5 175.5 247.4Q175.5 248.2 176 248.8Q176.5 249.2 177.1 249.2Q177.8 249.2 180.5 247.1Q183.2 245 184.2 243.6Q185.2 242.2 186.2 239.6Q187.2 237 188 233.9Q188.8 230.8 188.5 228.2Q188.2 225.8 187.9 225Q187.5 224.2 186.4 219Q185.2 213.8 185.2 211.6Q185.2 209.5 185 208.8Q184.8 208 184.4 207.8Z","M12.6 208Q8.8 206.2 8.2 207.1Q7.8 208 7.6 211.9Q7.5 215.8 7 217.2Q6.5 218.8 6.4 220.4Q6.2 222 5.4 224.5Q4.5 227 4.5 229Q4.5 231 5 232.1Q5.5 233.2 6 236Q6.5 238.8 7.5 241Q8.5 243.2 11.4 245.9Q14.2 248.5 15.2 249Q16.2 249.5 16.9 249Q17.5 248.5 17.6 247.8Q17.8 247 17.4 245.9Q17 244.8 14.6 240.5Q12.2 236.2 12.2 233.4Q12.2 230.5 12.6 229.4Q13 228.2 13.5 227.8Q14 227.2 14.4 227.2Q14.8 227.2 15.2 227.9Q15.8 228.5 15.8 229.6Q15.8 230.8 16.2 232.5Q16.8 234.2 17.4 234.8Q18 235.2 18.5 235.2Q19 235.2 19.2 234.8Q19.5 234.2 19.2 231.9Q19 229.5 19.1 224.2Q19.2 219 17.9 215.2Q16.5 211.5 16.5 210.6Q16.5 209.8 12.6 208Z","M92.2 8Q88.2 9.5 87.4 10.2Q86.5 11 86 12.1Q85.5 13.2 84.4 14.4Q83.2 15.5 82.6 16.9Q82 18.2 81.2 19Q80.5 19.8 79.5 24.4Q78.5 29 79 32.1Q79.5 35.2 80.1 37Q80.8 38.8 81.8 40.6Q82.8 42.5 85.1 45Q87.5 47.5 87.9 48.4Q88.2 49.2 88.2 52.1Q88.2 55 88.9 55.2Q89.5 55.5 91.4 54.6Q93.2 53.8 95.8 53.6Q98.2 53.5 100.4 54.4Q102.5 55.2 104 55.5Q105.5 55.8 105.9 55.4Q106.2 55 106.2 53.9Q106.2 52.8 106.9 52.2Q107.5 51.8 109.5 53.5Q111.5 55.2 114.2 56Q117 56.8 118.5 56.5Q120 56.2 121.1 53.1Q122.2 50 122.8 46.8Q123.2 43.5 124.2 42.1Q125.2 40.8 125.2 39.9Q125.2 39 124 36Q122.8 33 123 29.2Q123.2 25.5 122.8 23.8Q122.2 22 120.6 18.8Q119 15.5 117.1 13.5Q115.2 11.5 113.8 10.5Q112.2 9.5 107.8 8Q103.2 6.5 99.8 6.5Q96.2 6.5 92.2 8Z","M80 5.9Q79.2 5.5 77.1 5.2Q75 5 73.9 5.2Q72.8 5.5 71.4 6.2Q70 7 68.2 8.8Q66.5 10.5 64.6 13.2Q62.8 16 61.2 18.6Q59.8 21.2 58.6 24Q57.5 26.8 56.5 30.6Q55.5 34.5 55.5 37Q55.5 39.5 56 41.9Q56.5 44.2 58.5 49.9Q60.5 55.5 60.4 57.5Q60.2 59.5 59.8 60.9Q59.2 62.2 58.4 63.5Q57.5 64.8 58 65.4Q58.5 66 59.5 66Q60.5 66 62.2 65.2Q64 64.5 65.6 63Q67.2 61.5 68.1 60.1Q69 58.8 69.6 56.9Q70.2 55 70.1 47.6Q70 40.2 70.8 36.2Q71.5 32.2 73 29Q74.5 25.8 76 23.4Q77.5 21 77.5 19.8Q77.5 18.5 77.9 17.5Q78.2 16.5 80.9 13.4Q83.5 10.2 83.4 9.5Q83.2 8.8 82 7.5Q80.8 6.2 80 5.9Z"]},"lines":["M69.5 82.9Q69.2 81 68.5 80.2Q67.8 79.5 65.8 78.8Q63.8 78 59.9 78Q56 78 52 79.8Q48 81.5 46 83.6Q44 85.8 42 90.4Q40 95 40.1 101.8Q40.2 108.5 41.2 108.5Q42.2 108.5 42.8 107.8Q43.2 107 44.5 106.6Q45.8 106.2 48 104.1Q50.2 102 51.4 101.8Q52.5 101.5 57.6 97.9Q62.8 94.2 65.8 90.6Q68.8 87 69.2 85.9Q69.8 84.8 69.5 82.9Z","M126.8 79.1Q125.2 79.2 124.6 80.1Q124 81 124 82.4Q124 83.8 125.8 86.8Q127.5 89.8 130.2 92.5Q133 95.2 137.9 98.1Q142.8 101 144.8 102.5Q146.8 104 147.6 105.2Q148.5 106.5 150 107.5Q151.5 108.5 152 108.4Q152.5 108.2 153.1 106.5Q153.8 104.8 153.8 100.9Q153.8 97 152.8 93.5Q151.8 90 149.5 86.5Q147.2 83 145 81.5Q142.8 80 139.8 79Q136.8 78 133.4 78Q130 78 129.1 78.5Q128.2 79 126.8 79.1Z","M74.9 81Q71 80 70.6 80.2Q70.2 80.5 70.5 81.6Q70.8 82.8 70.4 83.4Q70 84 69.9 86.4Q69.8 88.8 68.6 90.2Q67.5 91.8 66.2 92.1Q65 92.5 62 95.1Q59 97.8 59 101.2Q59 104.8 60.2 108.2Q61.5 111.8 64.8 115.5Q68 119.2 70.5 121Q73 122.8 74.5 123.2Q76 123.8 77.9 123.8Q79.8 123.8 83.8 122Q87.8 120.2 89.2 118Q90.8 115.8 90.8 109.9Q90.8 104 90.2 103.1Q89.8 102.2 89.8 99.1Q89.8 96 88.8 92.5Q87.8 89 86.5 87.1Q85.2 85.2 82 83.6Q78.8 82 74.9 81Z","M124 84.4Q123 81 120 81Q117 81 113.5 82.2Q110 83.5 108 85.6Q106 87.8 105 90.4Q104 93 104 95.1Q104 97.2 103.5 98.1Q103 99 103 107.4Q103 115.8 105.5 118.5Q108 121.2 110.5 122.5Q113 123.8 116.9 123.8Q120.8 123.8 122.2 123Q123.8 122.2 126 120Q128.2 117.8 131 113.2Q133.8 108.8 133.8 107.1Q133.8 105.5 134.2 104.6Q134.8 103.8 134.8 100.8Q134.8 97.8 129.9 92.8Q125 87.8 124 84.4Z","M94.9 54.4Q94 54 91.2 56Q88.5 58 88.2 59.6Q88 61.2 86.2 64.1Q84.5 67 79.1 69.9Q73.8 72.8 69.6 74.5Q65.5 76.2 65.4 76.6Q65.2 77 67.5 77.9Q69.8 78.8 72.1 78.8Q74.5 78.8 79.5 81.2Q84.5 83.8 86.1 85.4Q87.8 87 88.1 88.4Q88.5 89.8 89.6 90.5Q90.8 91.2 91.1 92.5Q91.5 93.8 92.8 95.1Q94 96.5 94 98.8Q94 101 94.5 102.5Q95 104 94.5 104.9Q94 105.8 94 107.9Q94 110 93 110.9Q92 111.8 92 114.5Q92 117.2 91 118.5Q90 119.8 89.8 120.8Q89.5 121.8 97.2 121.8Q105 121.8 104.5 120.8Q104 119.8 101.9 118.4Q99.8 117 99.8 115.5Q99.8 114 99.2 113.1Q98.8 112.2 98.8 107.4Q98.8 102.5 99.2 101.6Q99.8 100.8 99.8 99.2Q99.8 97.8 99.2 96.6Q98.8 95.5 99.8 94.2Q100.8 93 102.4 89.5Q104 86 106 84.5Q108 83 110.2 81.9Q112.5 80.8 115.6 80.4Q118.8 80 120.1 79.4Q121.5 78.8 123.2 78.8Q125 78.8 126 78.2Q127 77.8 127.2 77.1Q127.5 76.5 118.8 72.1Q110 67.8 108.5 66.2Q107 64.8 106.4 61.9Q105.8 59 104.8 57.8Q103.8 56.5 100.9 55.2Q98 54 97.5 54.4Q97 54.8 96.6 55.8Q96.2 56.8 96 55.8Q95.8 54.8 94.9 54.4Z","M97.1 122Q89.2 122 87.6 125.2Q86 128.5 81 133.4Q76 138.2 77.1 140.4Q78.2 142.5 80.6 144.9Q83 147.2 85.5 151.9Q88 156.5 88 157.8Q88 159 89 161.1Q90 163.2 90 165.2Q90 167.2 88.9 169.5Q87.8 171.8 84.8 173.9Q81.8 176 81.4 177Q81 178 85.8 180.4Q90.5 182.8 93.4 186Q96.2 189.2 96.6 188.6Q97 188 97 160.1Q97 132.2 96.4 130.9Q95.8 129.5 96.2 128.9Q96.8 128.2 97.4 128.6Q98 129 97.9 158.8Q97.8 188.5 98 189Q98.2 189.5 98.8 189.5Q99.2 189.5 101.8 186.1Q104.2 182.8 107.9 180.8Q111.5 178.8 112.6 178.5Q113.8 178.2 114.1 177.8Q114.5 177.2 114.4 176.8Q114.2 176.2 112.6 175.5Q111 174.8 109 172.8Q107 170.8 106.4 169.1Q105.8 167.5 105.8 164.9Q105.8 162.2 106.8 158.8Q107.8 155.2 109.2 152.2Q110.8 149.2 114.5 145Q118.2 140.8 118.5 139.9Q118.8 139 114.2 134.8Q109.8 130.5 108 127.9Q106.2 125.2 105.6 123.6Q105 122 97.1 122Z","M57.8 102Q56.8 100 54.9 100.8Q53 101.5 51.5 102.6Q50 103.8 50 105Q50 106.2 49.1 107.2Q48.2 108.2 45.2 113.9Q42.2 119.5 42.5 117.5Q42.8 115.5 44.8 112.4Q46.8 109.2 46.5 108.1Q46.2 107 45.6 107Q45 107 43 108.2Q41 109.5 38.5 113.2Q36 117 33.5 125.5Q31 134 31 138.1Q31 142.2 32 143Q33 143.8 32.6 146.1Q32.2 148.5 33 148.9Q33.8 149.2 35 151.4Q36.2 153.5 36.8 153.5Q37.2 153.5 39.2 151.1Q41.2 148.8 43.5 145.4Q45.8 142 49.8 133.4Q53.8 124.8 54.8 121.1Q55.8 117.5 57.2 116.1Q58.8 114.8 58.8 109.4Q58.8 104 57.8 102Z","M60.9 112.5Q60.2 112.5 60.1 113.6Q60 114.8 61.5 118.6Q63 122.5 63 123.6Q63 124.8 65 129.4Q67 134 68 135.1Q69 136.2 70.5 137Q72 137.8 73.9 137.5Q75.8 137.2 80 133Q84.2 128.8 85.9 126Q87.5 123.2 87.2 122.6Q87 122 85.1 123Q83.2 124 78.5 124Q73.8 124 73 124.4Q72.2 124.8 70.1 123.2Q68 121.8 64.8 117.1Q61.5 112.5 60.9 112.5Z","M133.8 120.9Q133.8 119.8 133.2 119Q132.8 118.2 132.8 117Q132.8 115.8 132.1 115.5Q131.5 115.2 128.6 118.5Q125.8 121.8 123.5 122.9Q121.2 124 118.4 124.5Q115.5 125 111.9 123.6Q108.2 122.2 107.8 122.4Q107.2 122.5 107.1 123.1Q107 123.8 109.2 127.2Q111.5 130.8 113.8 133Q116 135.2 118.8 136.6Q121.5 138 123.6 137.1Q125.8 136.2 126.5 135.5Q127.2 134.8 128.5 132.2Q129.8 129.8 130.4 127.4Q131 125 132.4 123.5Q133.8 122 133.8 120.9Z","M139.1 101.4Q136.8 100.2 135.9 101.6Q135 103 134.5 107.4Q134 111.8 135 112.8Q136 113.8 137.5 119.2Q139 124.8 142 131.9Q145 139 148.2 144.4Q151.5 149.8 152.6 150.4Q153.8 151 154.9 152.6Q156 154.2 156.8 154.4Q157.5 154.5 157.6 148Q157.8 141.5 157.4 140.5Q157 139.5 158.5 141.4Q160 143.2 160.8 143.4Q161.5 143.5 161.6 141.2Q161.8 139 161.2 138.1Q160.8 137.2 160.2 132.6Q159.8 128 157.8 121.5Q155.8 115 154.2 112.2Q152.8 109.5 150.8 108.2Q148.8 107 147.6 107Q146.5 107 145.9 107.9Q145.2 108.8 143.6 106.8Q142 104.8 141.8 103.6Q141.5 102.5 139.1 101.4Z","M40.9 157.5Q40.5 155.2 38.2 156.4Q36 157.5 34.4 159.1Q32.8 160.8 31.5 161.1Q30.2 161.5 28.1 167.2Q26 173 26.2 174.4Q26.5 175.8 29.9 172.8Q33.2 169.8 34.6 166.9Q36 164 38.6 161.9Q41.2 159.8 40.9 157.5Z","M74.9 139.6Q72.5 138.2 71.4 138.8Q70.2 139.2 70.1 140Q70 140.8 71.5 144.6Q73 148.5 73 150.1Q73 151.8 74 154.6Q75 157.5 75 159.4Q75 161.2 74 163.6Q73 166 72 170.9Q71 175.8 71.5 176.2Q72 176.8 74.6 176.8Q77.2 176.8 78.2 177.1Q79.2 177.5 82.8 175.1Q86.2 172.8 86.6 171.5Q87 170.2 87.8 169.8Q88.5 169.2 89.1 168Q89.8 166.8 89.8 165.4Q89.8 164 89 162Q88.2 160 87 158.1Q85.8 156.2 85.2 154.5Q84.8 152.8 81 146.9Q77.2 141 74.9 139.6Z","M124.8 138.2Q124 138 122.5 138.8Q121 139.5 118.2 141.9Q115.5 144.2 113.9 146.2Q112.2 148.2 112 149.5Q111.8 150.8 109.9 153.9Q108 157 107 161.4Q106 165.8 107.5 168.9Q109 172 110 173.1Q111 174.2 113.5 175.5Q116 176.8 119.1 176.8Q122.2 176.8 123.5 177.2Q124.8 177.8 125.2 177.2Q125.8 176.8 125.8 175.9Q125.8 175 123.8 169.6Q121.8 164.2 121.8 158.4Q121.8 152.5 122.2 151.6Q122.8 150.8 122.8 149.1Q122.8 147.5 124.2 143.6Q125.8 139.8 125.6 139.1Q125.5 138.5 124.8 138.2Z","M32.1 145.2Q31.8 145 30.9 145.2Q30 145.5 27.8 147.8Q25.5 150 22.8 154.4Q20 158.8 18.5 162.9Q17 167 17 168.6Q17 170.2 16.5 171.1Q16 172 16 174.6Q16 177.2 15.5 178.1Q15 179 15 181.6Q15 184.2 14.5 185.1Q14 186 14 187.1Q14 188.2 13.5 189.1Q13 190 13 192.1Q13 194.2 12.5 195.1Q12 196 12.4 198.4Q12.8 200.8 12 203Q11.2 205.2 11.9 205.9Q12.5 206.5 13.1 206.1Q13.8 205.8 16.2 198.6Q18.8 191.5 20.1 189Q21.5 186.5 21.8 184.8Q22 183 22.9 181.4Q23.8 179.8 23.8 178.6Q23.8 177.5 24.8 175.6Q25.8 173.8 27.8 167.6Q29.8 161.5 30.4 160.8Q31 160 32.2 159.8Q33.5 159.5 35.6 157.8Q37.8 156 36.9 155.2Q36 154.5 35.1 152.9Q34.2 151.2 33.1 151.6Q32 152 31.9 149.8Q31.8 147.5 32.1 146.5Q32.5 145.5 32.1 145.2Z","M156.9 159.2Q156 159.5 155.6 160.4Q155.2 161.2 157.1 164.6Q159 168 162.2 172.4Q165.5 176.8 166.9 177.6Q168.2 178.5 168.5 177.8Q168.8 177 166.8 172.1Q164.8 167.2 164.1 163.9Q163.5 160.5 161.5 160.2Q159.5 160 158.6 159.5Q157.8 159 156.9 159.2Z","M161.2 145.9Q159.8 145.2 159.4 145.6Q159 146 159 149.1Q159 152.2 158.5 153.6Q158 155 157.4 155.2Q156.8 155.5 155.8 154.5Q154.8 153.5 154 153.4Q153.2 153.2 153.1 156Q153 158.8 153.4 159.2Q153.8 159.8 155.1 159.2Q156.5 158.8 158.6 159.2Q160.8 159.8 161.6 159.1Q162.5 158.5 163.1 159.2Q163.8 160 164.4 163.4Q165 166.8 166.5 170.1Q168 173.5 168.5 176.1Q169 178.8 170 180.6Q171 182.5 171 184.1Q171 185.8 173 189.1Q175 192.5 177.6 199.5Q180.2 206.5 181 206.6Q181.8 206.8 182.2 206.2Q182.8 205.8 182.8 204.9Q182.8 204 180.2 195.1Q177.8 186.2 177.8 184.1Q177.8 182 177.2 181.1Q176.8 180.2 176.8 176.6Q176.8 173 174.8 166.5Q172.8 160 170 155.5Q167.2 151 165 148.8Q162.8 146.5 161.2 145.9Z","M67.5 183.5Q67 185.2 67.9 185.5Q68.8 185.8 72.1 183.8Q75.5 181.8 76.6 181.8Q77.8 181.8 78.2 180.9Q78.8 180 78.2 179.5Q77.8 179 74.4 179Q71 179 69.5 180.4Q68 181.8 67.5 183.5Z","M39.5 165Q39.2 164.2 38.6 164.4Q38 164.5 36.8 165.8Q35.5 167 29.8 174.4Q24 181.8 21.5 186.9Q19 192 18.5 194.1Q18 196.2 16 200.6Q14 205 14.4 206.4Q14.8 207.8 15.8 207.4Q16.8 207 21.9 197Q27 187 28.1 185.9Q29.2 184.8 33 178.9Q36.8 173 38.2 169.4Q39.8 165.8 39.5 165Z","M154 164.4Q153.2 164.2 153.1 165.5Q153 166.8 155 170.9Q157 175 163.4 184.5Q169.8 194 172.9 200.5Q176 207 177.1 207.8Q178.2 208.5 179 207.2Q179.8 206 176.2 197.4Q172.8 188.8 169.5 183.4Q166.2 178 164.6 176.4Q163 174.8 160.6 171.4Q158.2 168 156.5 166.2Q154.8 164.5 154 164.4Z","M135.4 198.9Q135.5 198.2 134.9 197.9Q134.2 197.5 134.4 196.4Q134.5 195.2 133.9 194.9Q133.2 194.5 133.4 193.5Q133.5 192.5 133.1 191.6Q132.8 190.8 129.2 187.6Q125.8 184.5 126.2 183.6Q126.8 182.8 126 181.4Q125.2 180 124.5 179.5Q123.8 179 120.4 179Q117 179 116 180Q115 181 113.8 180.6Q112.5 180.2 108.5 182.8Q104.5 185.2 104.2 185.8Q104 186.2 104.8 186.8Q105.5 187.2 105.2 188.2Q105 189.2 102.9 191.9Q100.8 194.5 100 194.9Q99.2 195.2 98.9 196.4Q98.5 197.5 97.8 197.1Q97 196.8 95.1 192.4Q93.2 188 91.5 186.2Q89.8 184.5 87.2 183.2Q84.8 182 82.8 182Q80.8 182 80 182.5Q79.2 183 77.6 183Q76 183 70.6 185.8Q65.2 188.5 63.1 193.8Q61 199 61 203.4Q61 207.8 62.5 211.4Q64 215 65.4 216.9Q66.8 218.8 67.6 218.9Q68.5 219 69.2 220.1Q70 221.2 72.5 222.5Q75 223.8 78.4 224.2Q81.8 224.8 85.2 223.5Q88.8 222.2 91.2 220.1Q93.8 218 95.2 215Q96.8 212 97.1 206.2Q97.5 200.5 97.6 205.5Q97.8 210.5 98.8 211.4Q99.8 212.2 101.1 215.5Q102.5 218.8 104.8 220.5Q107 222.2 108.8 222.9Q110.5 223.5 111.5 223.1Q112.5 222.8 115.4 222.8Q118.2 222.8 119.5 223.2Q120.8 223.8 124.2 222Q127.8 220.2 128.4 218.6Q129 217 130.8 215.6Q132.5 214.2 134 210.8Q135.5 207.2 135.1 205.1Q134.8 203 133.9 201.8Q133 200.5 134.1 200Q135.2 199.5 135.4 198.9Z","M135.5 217.5Q135.2 215.2 134.8 215.4Q134.2 215.5 132.1 218.1Q130 220.8 130.5 222.1Q131 223.5 131 226.6Q131 229.8 131.4 230.4Q131.8 231 131.4 232Q131 233 131.2 235.2Q131.5 237.5 132.1 237.1Q132.8 236.8 133.2 233.1Q133.8 229.5 134.2 228.6Q134.8 227.8 134.8 224.6Q134.8 221.5 135.2 220.6Q135.8 219.8 135.5 217.5Z","M91.4 225.4Q91 225 89 225.5Q87 226 86 227Q85 228 86 233Q87 238 87.4 238.4Q87.8 238.8 89.8 237.8Q91.8 236.8 91.8 231.2Q91.8 225.8 91.4 225.4Z","M107.8 225.8Q105.8 225 104.9 225.4Q104 225.8 104.1 231.1Q104.2 236.5 105 236.4Q105.8 236.2 108.2 233Q110.8 229.8 110.8 228.9Q110.8 228 110.2 227.2Q109.8 226.5 107.8 225.8Z","M62.8 220Q61.8 220 61.4 220.4Q61 220.8 61 223.2Q61 225.8 61.5 226.6Q62 227.5 62 229.1Q62 230.8 62.4 231.2Q62.8 231.8 63.6 231.9Q64.5 232 65.2 233.2Q66 234.5 66 235.2Q66 236 65.1 236.6Q64.2 237.2 64.1 238Q64 238.8 64.5 239.6Q65 240.5 65 242.6Q65 244.8 66 247.6Q67 250.5 67 253.1Q67 255.8 67.5 256.6Q68 257.5 68.5 260.6Q69 263.8 70.1 266.1Q71.2 268.5 71.9 268.8Q72.5 269 73 269.9Q73.5 270.8 72.8 271.9Q72 273 72 274.4Q72 275.8 72.6 277.1Q73.2 278.5 73.8 278.5Q74.2 278.5 75 276Q75.8 273.5 78.2 268.6Q80.8 263.8 82.2 258.6Q83.8 253.5 84.8 251.6Q85.8 249.8 85.8 248.6Q85.8 247.5 86.8 244.6Q87.8 241.8 87.2 240.5Q86.8 239.2 86.8 237.6Q86.8 236 85.8 233.6Q84.8 231.2 84.8 230.1Q84.8 229 84.1 228.1Q83.5 227.2 82.6 227.1Q81.8 227 81 227.5Q80.2 228 79.4 228Q78.5 228 72.8 225.4Q67 222.8 65.4 221.4Q63.8 220 62.8 220Z","M128.8 222.9Q127.5 222.8 123.4 224.9Q119.2 227 117.6 227Q116 227 115.1 227.5Q114.2 228 112.8 227.8Q111.2 227.5 111.1 229.4Q111 231.2 110.5 232.1Q110 233 110 239.9Q110 246.8 112.5 254.8Q115 262.8 117.1 267.5Q119.2 272.2 119.9 272.4Q120.5 272.5 120.9 271.8Q121.2 271 122.8 270.8Q124.2 270.5 124.6 269.8Q125 269 125.8 268.6Q126.5 268.2 126.8 272Q127 275.8 127.6 277.1Q128.2 278.5 128.8 278.5Q129.2 278.5 130 276.1Q130.8 273.8 130.8 270.4Q130.8 267 130.2 266.1Q129.8 265.2 129.8 263.1Q129.8 261 129.2 260.1Q128.8 259.2 128.8 256.9Q128.8 254.5 129.8 252.1Q130.8 249.8 131.8 245.2Q132.8 240.8 131.8 239.9Q130.8 239 130.8 231.5Q130.8 224 130.4 223.5Q130 223 128.8 222.9Z","M139.5 207.1Q138.2 204.2 137.6 204.5Q137 204.8 137 206.5Q137 208.2 136.6 208.9Q136.2 209.5 136.6 210.5Q137 211.5 137 217.4Q137 223.2 136.5 224.1Q136 225 136 227.1Q136 229.2 135.5 230.1Q135 231 135 232.6Q135 234.2 134 236.6Q133 239 133 240.6Q133 242.2 132.5 243.1Q132 244 131.5 247.1Q131 250.2 130 252.6Q129 255 129.5 259.9Q130 264.8 130.5 265.6Q131 266.5 131 270.4Q131 274.2 130.6 275.2Q130.2 276.2 131.8 277.9Q133.2 279.5 134.2 279.8Q135.2 280 136.9 278.8Q138.5 277.5 138.4 275.9Q138.2 274.2 139.5 273Q140.8 271.8 140.8 270.1Q140.8 268.5 141.8 265.1Q142.8 261.8 142.8 259.6Q142.8 257.5 143.2 256.6Q143.8 255.8 143.8 240.4Q143.8 225 143.2 224.1Q142.8 223.2 141.8 216.6Q140.8 210 139.5 207.1Z","M59 206.6Q58.2 206.2 57.6 207.1Q57 208 56.5 211.6Q56 215.2 55.5 216.1Q55 217 55 218.6Q55 220.2 54.5 221.1Q54 222 53.5 229.6Q53 237.2 52.5 238.1Q52 239 52.5 240.8Q53 242.5 53 249.6Q53 256.8 53.5 257.6Q54 258.5 54 260.6Q54 262.8 54.5 263.6Q55 264.5 55.5 268.6Q56 272.8 57 275.6Q58 278.5 58 280.1Q58 281.8 58.8 282.8Q59.5 283.8 60.9 284.2Q62.2 284.8 62.9 285.6Q63.5 286.5 64.8 286.6Q66 286.8 66.4 286.2Q66.8 285.8 66.5 284Q66.2 282.2 67.2 281.5Q68.2 280.8 68.5 279.8Q68.8 278.8 69.4 278.5Q70 278.2 71.1 278.9Q72.2 279.5 72.5 278.8Q72.8 278 72.2 277.1Q71.8 276.2 71.8 274.1Q71.8 272 71.2 271.1Q70.8 270.2 70.8 269.1Q70.8 268 69.8 266.1Q68.8 264.2 68.8 263.1Q68.8 262 67.8 259.1Q66.8 256.2 66.8 253.6Q66.8 251 65.8 248.1Q64.8 245.2 64.8 243.1Q64.8 241 64.2 240.1Q63.8 239.2 63.8 238.1Q63.8 237 62.8 234.1Q61.8 231.2 61.8 229.6Q61.8 228 61.2 227.1Q60.8 226.2 60.2 216.6Q59.8 207 59 206.6Z","M91.4 238.6Q91 238.2 89.5 239.1Q88 240 87 245.1Q86 250.2 85 252.1Q84 254 82.5 259.1Q81 264.2 78.5 269.1Q76 274 74.5 278.5Q73 283 73.5 284.2Q74 285.5 74 288.6Q74 291.8 75.4 295.8Q76.8 299.8 77.4 299.8Q78 299.8 78.4 299.2Q78.8 298.8 79.2 295.1Q79.8 291.5 80.2 290.6Q80.8 289.8 82.2 282.6Q83.8 275.5 85.2 271.6Q86.8 267.8 86.8 266.6Q86.8 265.5 88.2 260.6Q89.8 255.8 90.2 251.1Q90.8 246.5 91.2 245.6Q91.8 244.8 91.8 241.9Q91.8 239 91.4 238.6Z","M108.6 236.2Q107.5 235.8 106.5 236.4Q105.5 237 104.8 239Q104 241 104.5 245.4Q105 249.8 105.5 250.6Q106 251.5 106.5 255.6Q107 259.8 108.5 264.1Q110 268.5 111 273.6Q112 278.8 114 284.6Q116 290.5 116 292.6Q116 294.8 116.5 295.6Q117 296.5 117 297.6Q117 298.8 117.6 299.1Q118.2 299.5 119 298.6Q119.8 297.8 120.8 294.8Q121.8 291.8 121.8 288.1Q121.8 284.5 122.6 282.4Q123.5 280.2 122.9 280Q122.2 279.8 118.5 271.5Q114.8 263.2 112.2 255.2Q109.8 247.2 109.8 242Q109.8 236.8 108.6 236.2Z","M131.4 279Q130.8 279 130.1 279.5Q129.5 280 129.2 280.9Q129 281.8 131.8 287.6Q134.5 293.5 135 293.5Q135.5 293.5 136.1 292.6Q136.8 291.8 136.8 286.8Q136.8 281.8 136.4 281.4Q136 281 134.6 280.9Q133.2 280.8 132.6 279.9Q132 279 131.4 279Z","M59.9 311.1Q59 309.2 57.8 310.1Q56.5 311 53 317Q49.5 323 47.2 329.5Q45 336 45 341.4Q45 346.8 45.5 347.6Q46 348.5 46 349.6Q46 350.8 47 352.2Q48 353.8 49.4 353.5Q50.8 353.2 52 351.5Q53.2 349.8 56 343.2Q58.8 336.8 58.8 335.1Q58.8 333.5 59.8 330.1Q60.8 326.8 60.8 319.9Q60.8 313 59.9 311.1Z","M70.8 309.4Q69.8 309 68.4 311.5Q67 314 67 315.6Q67 317.2 66 319.6Q65 322 65 323.6Q65 325.2 64.5 326.1Q64 327 64 333.9Q64 340.8 66 346.9Q68 353 68.6 353.8Q69.2 354.5 70.1 354.6Q71 354.8 71.9 353.9Q72.8 353 73.8 350.9Q74.8 348.8 75.8 345.2Q76.8 341.8 76.8 339.6Q76.8 337.5 77.1 336.5Q77.5 335.5 77.1 334.9Q76.8 334.2 76.8 331.1Q76.8 328 75.2 322.6Q73.8 317.2 73.8 315.1Q73.8 313 72.8 311.4Q71.8 309.8 70.8 309.4Z","M126 308.5Q124.8 308 122.9 312.5Q121 317 121 318.6Q121 320.2 120 323.1Q119 326 119 328.1Q119 330.2 118.5 331.1Q118 332 118 335.4Q118 338.8 120 345.4Q122 352 123.1 353.8Q124.2 355.5 125.1 355.6Q126 355.8 126.6 355.2Q127.2 354.8 129 350.8Q130.8 346.8 130.8 345.1Q130.8 343.5 131.2 342.6Q131.8 341.8 131.8 337.6Q131.8 333.5 132.1 332.5Q132.5 331.5 132.1 330.9Q131.8 330.2 131.8 327.1Q131.8 324 131.2 323.1Q130.8 322.2 130.2 318.6Q129.8 315 128.5 312Q127.2 309 126 308.5Z","M137.4 308.6Q136.5 308.2 136.2 318.5Q136 328.8 137 331.6Q138 334.5 138 336.1Q138 337.8 141 344.9Q144 352 144.5 352.6Q145 353.2 146.5 353.9Q148 354.5 148.9 352.6Q149.8 350.8 149.8 342.4Q149.8 334 147.8 328.5Q145.8 323 143.2 317.9Q140.8 312.8 139.5 310.9Q138.2 309 137.4 308.6Z","M70.8 279.6Q70.2 279.2 69.5 279.8Q68.8 280.2 68 283.5Q67.2 286.8 66 288.6Q64.8 290.5 61.9 296.6Q59 302.8 59 304.2Q59 305.8 67.4 305.8Q75.8 305.8 76.6 303.8Q77.5 301.8 76.8 300.8Q76 299.8 75.4 298.1Q74.8 296.5 74.4 293.2Q74 290 73.4 288.6Q72.8 287.2 72.8 285.5Q72.8 283.8 72 281.9Q71.2 280 70.8 279.6Z","M74.8 307.9Q75.5 306 67.4 306Q59.2 306 60.1 306.9Q61 307.8 60.6 309Q60.2 310.2 60.6 311.2Q61 312.2 61 319.8Q61 327.2 60.4 328.8Q59.8 330.2 59.4 333.9Q59 337.5 57.6 341.1Q56.2 344.8 54.1 348.6Q52 352.5 50.8 353.6Q49.5 354.8 48.6 354.5Q47.8 354.2 47.4 354.6Q47 355 47.4 357.9Q47.8 360.8 48.5 362.8Q49.2 364.8 49.6 368.8Q50 372.8 50.5 373.6Q51 374.5 51 377.1Q51 379.8 51.5 380.6Q52 381.5 52 385.1Q52 388.8 52.4 389.1Q52.8 389.5 54.1 388.5Q55.5 387.5 56.6 385.2Q57.8 383 58 380.5Q58.2 378 58.6 382Q59 386 59.8 387.4Q60.5 388.8 61.5 389Q62.5 389.2 62.6 385.9Q62.8 382.5 63.4 381.2Q64 380 64.9 375.1Q65.8 370.2 68.1 363.9Q70.5 357.5 70.4 356.8Q70.2 356 68.1 353.4Q66 350.8 65.9 348.2Q65.8 345.8 64.8 343.6Q63.8 341.5 63.8 334Q63.8 326.5 64.2 325.6Q64.8 324.8 65 321.5Q65.2 318.2 66 317.5Q66.8 316.8 66.4 315.4Q66 314 67 311Q68 308 69.2 307.1Q70.5 306.2 71.1 307.5Q71.8 308.8 72.9 309.2Q74 309.8 74.8 307.9Z","M125.8 279.2Q125 279 124.4 280.1Q123.8 281.2 123.4 285.4Q123 289.5 121.6 293.6Q120.2 297.8 119.1 299.8Q118 301.8 118.9 303.8Q119.8 305.8 128.8 305.8Q137.8 305.8 137.8 304.8Q137.8 303.8 137 301.8Q136.2 299.8 135 298.1Q133.8 296.5 131.2 291.5Q128.8 286.5 127.6 283Q126.5 279.5 125.8 279.2Z","M128.6 306Q119.8 306 120.5 307.8Q121.2 309.5 122 309.4Q122.8 309.2 124 308.1Q125.2 307 126.5 308Q127.8 309 128.9 311.6Q130 314.2 130 315.5Q130 316.8 131 318.6Q132 320.5 131.9 321.6Q131.8 322.8 132.4 324Q133 325.2 132.5 327Q132 328.8 132.5 330.5Q133 332.2 132.5 333.1Q132 334 132 338.1Q132 342.2 131.5 343.1Q131 344 131 345.8Q131 347.5 129 351.9Q127 356.2 126.1 357.2Q125.2 358.2 127.1 363.8Q129 369.2 129 371.1Q129 373 130 375.1Q131 377.2 131.5 381.6Q132 386 132.5 387Q133 388 133.6 388.2Q134.2 388.5 135 387.8Q135.8 387 136.6 384.6Q137.5 382.2 137.8 383.6Q138 385 139.1 386.8Q140.2 388.5 141.4 389Q142.5 389.5 143.1 388.6Q143.8 387.8 143.8 382.1Q143.8 376.5 144.2 375.6Q144.8 374.8 144.8 373.1Q144.8 371.5 145.2 370.6Q145.8 369.8 145.8 368Q145.8 366.2 146.8 363.1Q147.8 360 147.8 358Q147.8 356 145.8 354.2Q143.8 352.5 142.2 349.5Q140.8 346.5 139.2 342.5Q137.8 338.5 137.8 336.6Q137.8 334.8 136.8 332.1Q135.8 329.5 135.8 322.2Q135.8 315 135.2 314.1Q134.8 313.2 134.8 311.8Q134.8 310.2 135.4 308.8Q136 307.2 136.8 306.6Q137.5 306 128.6 306Z","M103.1 92.4Q102.8 92 102 92.4Q101.2 92.8 100.4 94.1Q99.5 95.5 99.9 96.8Q100.2 98 100.2 99.6Q100.2 101.2 100.6 101.6Q101 102 101.6 101.6Q102.2 101.2 102.2 99Q102.2 96.8 102.9 96Q103.5 95.2 103.5 94Q103.5 92.8 103.1 92.4Z","M91.5 94.9Q91 94.8 90.6 95.1Q90.2 95.5 90.2 98.8Q90.2 102 90.8 102.8Q91.2 103.5 91.2 105.9Q91.2 108.2 92 108.6Q92.8 109 93.1 108.6Q93.5 108.2 93.5 107Q93.5 105.8 93.9 105.1Q94.2 104.5 93.9 102.8Q93.5 101 93.5 98.9Q93.5 96.8 92.8 95.9Q92 95 91.5 94.9Z","M100.6 102.6Q100 102.2 99.6 102.6Q99.2 103 99.2 107.4Q99.2 111.8 99.9 112.1Q100.5 112.5 100.9 112.1Q101.2 111.8 101.2 107.4Q101.2 103 100.6 102.6Z","M61.1 285Q60.2 284.8 59.9 285.1Q59.5 285.5 59.5 290.5Q59.5 295.5 60.4 295.9Q61.2 296.2 63.2 292.1Q65.2 288 63.6 286.6Q62 285.2 61.1 285Z","M126 273.2Q125.5 272.5 125 272.5Q124.5 272.5 124 273Q123.5 273.5 123.5 275.2Q123.5 277 123.1 277.5Q122.8 278 123 278.6Q123.2 279.2 124.9 279Q126.5 278.8 126.9 278.4Q127.2 278 126.9 276Q126.5 274 126 273.2Z"],"knees":[]}}};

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
    paths += `<g fill="${fill}" fill-opacity="${op}" stroke="#0A0D12" stroke-opacity=".8" stroke-width="0.8" stroke-linejoin="round">${V.groups[g].map((d) => `<path d="${d}"/>`).join('')}</g>`;
  });
  const knees = V.knees.map((k) => `<ellipse cx="${k[0]}" cy="${k[1]}" rx="${k[2]}" ry="${k[3]}" fill="#38414F"/>`).join('');
  paths += `<g fill="none" stroke="#000" stroke-opacity=".3" stroke-width=".6" pointer-events="none">${(V.lines || []).map((d) => `<path d="${d}"/>`).join('')}</g>`;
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
      if (g === '_' || !ELITE[g]) return `<g fill="${BODY_NEUTRAL}" stroke="#0A0D12" stroke-width="0.9" stroke-linejoin="round">${ps}</g>`;
      return `<g class="mz" data-g="${esc(g)}" fill="${color(g)}" stroke="#0A0D12" stroke-width="0.9" stroke-linejoin="round">${ps}</g>`;
    }).join('');
    const knees = V.knees.map((k) => `<ellipse cx="${k[0]}" cy="${k[1]}" rx="${k[2]}" ry="${k[3]}" fill="#6B7382" stroke="#08090B" stroke-width="1.6"/>`).join('');
    const lines = `<g fill="none" stroke="#000" stroke-opacity=".32" stroke-width=".6" stroke-linejoin="round" pointer-events="none">${(V.lines || []).map((d) => `<path d="${d}"/>`).join('')}</g>`;
    return `<g transform="translate(${dx} 0)">${groups}${lines}${knees}</g>`;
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
