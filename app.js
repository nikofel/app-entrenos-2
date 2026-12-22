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
const THUMB = {
  'Pecho': { back: false }, 'Espalda': { back: true }, 'Hombros': { back: false }, 'Bíceps': { back: false },
  'Tríceps': { back: true }, 'Antebrazo y agarre': { back: false }, 'Core': { back: false }, 'Cuádriceps': { back: false },
  'Isquiosurales': { back: true }, 'Glúteos': { back: true }, 'Aductores': { back: false }, 'Cadera': { back: false },
  'Gemelos y tobillo': { back: true }, 'Piernas (general)': { back: false }, 'Movilidad y control': { back: false, all: true, tone: '#2DD4A7' },
  'Cuerpo completo': { back: false, all: true },
};
// Ejercicios de "Espalda" que trabajan sobre todo los dorsales; el resto cuenta como espalda alta.
const DORSAL_IDS = new Set(['E030', 'E031', 'E032', 'E033', 'E034', 'E035', 'E042', 'E043', 'E049', 'E050', 'E051', 'E052', 'E053', 'E054', 'E061', 'E276', 'E277']);
// Encogimientos y trabajo específico de trapecio.
const TRAP_IDS = new Set(['E062', 'E063']);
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

const BODY = {"M":{"front":{"w":312,"h":768,"groups":{"Cuádriceps":["M81 412L79 428L79 450L82 469L85 477L85 488L86 489L85 499L87 507L87 516L89 516L99 498L102 487L102 479L100 471L93 455L93 451L87 437L83 412Z","M235 419L232 420L232 426L228 437L227 444L225 447L223 457L217 468L214 481L215 495L225 515L227 515L228 509L228 498L232 461L236 453Z","M215 353L211 354L205 360L206 364L199 374L192 390L188 410L188 432L190 443L193 450L193 454L207 484L209 484L211 481L216 465L219 462L219 457L222 448L226 444L225 441L226 434L230 430L230 428L228 427L230 419L230 403L228 386L224 369L218 356Z","M100 356L94 366L89 381L86 401L86 425L88 430L88 437L94 451L95 458L101 471L102 478L106 484L109 483L111 478L112 479L110 487L110 502L117 523L120 524L127 501L129 487L128 450L125 450L121 460L120 459L126 441L128 429L128 411L125 394L115 372L107 361L102 356Z","M188 449L186 467L187 493L196 524L198 524L205 504L206 496L205 486L203 479L194 461L190 449Z","M236 457L234 457L231 487L233 487L234 477L236 470Z","M79 465L79 475L82 491L84 491L84 477L82 473L81 465Z","M87 385L85 385L81 406L83 406L86 400Z","M105 499L103 499L97 512L89 524L86 532L86 537L89 539L92 538L94 543L98 544L97 540L101 539L102 537L105 537L106 539L113 538L114 541L116 541L117 536L116 528L110 515Z","M212 499L210 499L206 513L198 531L198 540L199 541L206 540L208 544L211 544L213 541L217 542L219 540L222 540L228 537L227 526L219 514Z"],"Pecho":["M111 134L103 141L94 155L80 170L80 172L84 176L96 196L101 201L111 207L118 209L132 209L142 207L152 203L156 199L158 193L156 147L151 141L144 138L122 133Z","M207 133L197 133L192 135L186 135L173 138L167 141L163 145L161 152L161 196L162 199L168 204L186 209L204 208L212 204L222 195L234 174L238 172L238 170L228 161L220 151L213 139Z","M228 196L224 196L214 207L203 211L204 229L202 232L201 242L202 246L213 242L228 211Z","M90 197L89 211L92 220L103 241L106 243L106 245L109 245L113 249L116 249L114 225L112 222L114 211L107 210L105 207L99 204L94 197Z","M161 205L161 226L164 228L172 228L180 230L192 235L197 234L199 221L197 216L194 213L181 212Z","M157 206L137 212L128 213L122 212L118 220L120 234L126 235L145 228L156 227L158 217Z"],"Hombros":["M106 129L96 125L82 125L71 129L60 138L55 146L51 158L50 168L51 169L51 179L53 185L56 185L63 179L66 178L86 160L100 141Z","M212 129L212 132L215 138L229 158L241 170L260 185L264 186L267 177L267 160L264 149L259 140L251 132L240 126L222 125Z","M252 182L254 188L258 192L260 197L263 197L264 188L262 188L255 182Z"],"Antebrazo y agarre":["M40 253L37 254L30 265L24 279L20 298L18 324L11 358L17 358L29 321L39 304L39 302L37 301L40 295L41 299L43 299L63 268L63 263L61 263L57 268L45 278L44 281L43 280L44 269Z","M277 254L276 259L273 264L276 296L280 305L279 308L283 313L284 319L290 332L296 356L298 359L302 359L293 282L286 265L279 254Z","M62 275L59 276L49 290L42 302L38 306L33 316L22 344L19 359L21 360L24 359L27 349L33 338L54 307L58 299L62 284Z","M255 275L255 288L258 298L264 310L279 333L287 350L290 360L295 359L294 351L280 311L271 295L262 284L257 275Z"],"Bíceps":["M254 263L254 268L259 278L269 292L273 294L271 278L266 275L257 266L256 263Z","M80 176L76 176L68 184L57 202L52 217L51 213L53 208L54 199L58 197L63 187L63 184L58 184L52 189L46 203L42 222L41 245L43 247L43 252L45 252L45 241L47 234L49 237L50 254L52 258L55 260L60 259L67 251L74 240L81 221L83 212L83 189Z","M237 176L235 180L233 194L233 206L236 222L242 238L250 252L258 260L264 260L268 252L268 231L264 214L255 192L251 186L241 176Z","M264 191L265 210L270 228L273 249L275 249L274 213L267 192Z","M44 254L45 266L47 270L50 271L56 265L56 263L52 262L49 259L48 254Z","M271 258L260 263L261 267L268 274L270 274Z"],"Aductores":["M127 381L125 381L125 385L129 396L131 413L131 426L128 439L130 446L129 454L130 487L126 509L120 525L120 531L122 531L131 505L142 432L147 410L147 406L143 399Z","M186 384L170 403L169 412L184 505L192 532L194 532L195 523L187 498L184 466L186 465L185 457L187 456L186 451L187 437L185 430L185 414L184 413L185 398L188 389L188 384Z"],"Gemelos y tobillo":["M115 556L113 556L105 569L101 582L100 591L102 612L105 621L110 629L112 629L118 616L120 607L120 587L119 577L115 562Z","M200 559L194 590L194 610L197 620L202 630L204 630L211 617L214 596L211 576L202 559Z","M80 554L77 555L75 563L68 576L64 592L63 610L66 629L69 636L71 636L78 627L82 619L86 604L87 596L86 574Z","M233 554L227 583L228 604L233 622L241 635L244 636L248 625L250 614L250 598L244 574L235 554Z","M209 559L209 563L214 572L216 579L217 598L215 612L209 627L204 632L215 668L219 686L219 692L220 695L223 696L230 688L235 677L236 666L242 644L242 639L233 629L226 611L224 600L224 588L220 584L222 567L220 567L217 562L215 562L214 564L212 559Z","M93 563L91 563L93 577L90 579L91 591L86 617L77 634L71 639L71 645L75 658L78 678L83 689L89 696L93 695L96 674L109 634L109 631L104 626L99 613L97 601L97 582L99 570L96 569Z"],"Trapecios":["M142 133L142 130L140 128L139 122L135 113L134 104L132 104L128 108L103 121L103 124L112 128Z","M173 134L202 129L215 124L215 121L211 120L191 109L185 104L183 104L181 116L176 129L173 131Z"],"Core":["M211 246L208 246L200 254L199 274L197 285L197 301L194 311L194 316L192 318L190 325L196 324L210 317L207 291L207 264Z","M106 247L109 263L109 291L105 316L113 321L121 324L125 324L120 297L118 267L116 263L116 251L114 251L113 249L109 247Z","M157 230L149 230L121 239L120 249L122 257L127 258L142 252L155 251L157 248Z","M161 230L161 247L163 250L175 252L191 259L194 258L196 254L197 242L194 238L168 230Z","M157 253L145 255L125 261L123 263L124 280L131 284L154 284L156 283L158 280Z","M161 254L161 265L162 266L161 281L162 283L170 285L182 285L188 284L192 281L194 277L194 264L178 257Z","M126 285L125 287L126 305L133 326L141 329L157 330L157 297L158 296L157 289L155 287L140 288Z","M191 286L181 288L171 288L170 287L162 288L161 290L161 330L170 330L184 327L187 321L192 299L192 287Z","M104 322L104 324L109 329L115 333L118 333L117 327L107 322Z","M212 323L208 323L200 327L199 334L202 334L212 325Z"],"_":["M154 7L142 12L134 21L130 33L131 50L127 51L127 58L130 66L134 68L135 75L140 84L149 92L160 95L169 92L178 83L181 78L183 68L187 66L190 58L190 51L186 50L186 29L181 18L170 9L162 7Z","M141 92L141 95L154 129L156 138L158 142L160 142L168 116L176 96L176 92L174 92L168 97L159 99L150 97L143 92Z","M181 93L179 93L178 99L166 132L166 136L170 135L178 119L181 105Z","M138 97L137 108L143 131L146 135L152 136L140 97Z","M10 364L7 401L11 415L17 422L23 425L23 422L17 414L15 407L15 401L20 391L22 391L26 395L27 401L29 401L29 386L22 370L22 366L16 364Z","M302 364L292 366L291 371L284 385L284 398L286 398L287 394L291 391L294 393L296 397L296 410L292 419L289 422L289 425L291 425L299 417L305 401L305 387Z","M78 687L78 700L72 719L72 723L83 722L92 731L94 731L96 727L96 720L93 709L93 699L87 698L82 692L80 687Z","M234 688L232 688L224 700L219 698L219 711L216 719L217 730L220 730L224 725L229 722L240 724L240 720L235 705Z","M88 729L83 725L77 725L73 727L69 731L62 743L49 755L49 758L56 760L70 760L71 761L80 761L88 758L91 754L90 749L91 734Z","M222 731L221 733L222 739L221 756L224 759L231 761L244 761L262 758L262 754L248 741L243 732L237 726L229 725Z"],"Cadera":["M120 329L121 338L129 348L143 374L149 383L156 387L161 387L165 385L171 378L197 332L197 329L194 329L174 334L145 334Z","M101 330L97 351L101 350L112 360L120 371L121 375L134 387L145 400L147 400L148 388L142 381L123 347L112 335L105 330Z","M214 330L212 330L200 339L189 354L175 380L168 388L169 400L171 400L193 376L202 362L215 349L218 350L218 345Z"]},"knees":[[101,552.5,13.5,11.5],[217,553,14,12]]},"back":{"w":288,"h":767,"groups":{"Espalda alta":["M103 135L97 145L85 157L69 169L69 173L77 192L84 200L98 207L110 207L123 201L132 192L126 165L118 146L110 137L107 135Z","M180 135L171 142L164 155L156 192L165 201L172 205L178 207L191 207L201 202L209 194L217 177L218 168L215 167L200 155L190 145L184 136Z","M160 209L147 209L147 212L149 213L147 214L148 217L148 228L147 229L148 280L145 282L145 284L148 286L149 343L151 343L163 331L175 325L182 324L181 320L174 317L162 305L155 293L165 268L184 241L184 239L167 220Z","M133 199L122 220L110 235L105 239L105 242L126 271L134 289L134 296L129 305L122 313L112 320L110 324L116 325L128 331L136 337L141 343L143 343L142 229L140 217L135 203L135 199Z"],"Isquiosurales":["M209 391L202 404L203 465L199 506L205 519L211 526L213 526L210 497L210 482L209 481L209 452L210 451L210 424L211 423L211 391Z","M81 393L81 412L82 413L83 452L84 453L83 455L84 459L83 499L82 500L82 513L83 514L81 516L82 528L84 528L93 515L97 507L97 502L94 490L94 481L91 463L90 428L91 427L92 406L86 398L84 393Z","M78 377L78 381L71 403L68 420L66 440L66 465L68 482L72 500L76 511L78 524L80 524L83 462L82 461L82 432L80 412L80 377Z","M212 378L210 481L211 482L213 518L215 530L217 530L218 515L223 497L227 471L227 439L222 407L214 378Z","M200 408L198 408L186 428L180 441L176 455L177 479L179 489L186 506L189 524L191 524L196 508L198 507L198 498L200 491L201 466L202 465L202 415Z","M92 409L92 460L94 480L99 508L103 517L106 529L108 529L107 516L116 487L118 461L115 446L111 435L95 410Z","M170 483L170 489L175 507L177 526L182 545L184 545L186 531L185 512L175 486L172 483Z","M124 485L119 487L110 514L109 529L112 543L114 543Z","M196 513L189 537L188 555L199 551L206 554L213 561L216 560L215 543L212 535L199 514Z","M99 514L96 514L96 516L91 522L82 538L81 542L82 561L84 561L92 553L96 551L100 551L107 557L109 557L107 539Z"],"Trapecios":["M132 89L124 93L121 102L115 108L89 121L89 123L108 132L116 139L121 146L127 159L135 191L134 200L137 202L138 208L141 208L140 141L138 134L139 133L143 139L145 138L147 139L147 208L159 208L153 192L161 155L168 141L183 129L193 124L196 124L196 121L170 108L163 101L160 93L156 90L145 89L145 100L142 102L141 106L139 89Z"],"Hombros":["M102 132L97 129L82 124L69 125L55 132L47 141L41 154L39 164L40 183L43 183L51 176L58 174L63 168L76 163L101 138Z","M186 130L186 138L200 154L214 165L220 166L221 168L225 169L244 183L246 183L248 173L247 158L241 143L233 133L223 127L216 125L199 125Z"],"Antebrazo y agarre":["M44 246L42 246L30 258L29 261L26 260L20 270L16 283L14 298L12 339L9 358L11 358L12 360L14 360L18 339L23 321L27 313L27 308L30 307L39 292L43 288L44 282L48 281L55 270L55 265L50 265L48 262Z","M246 247L238 266L233 264L233 267L237 275L249 290L262 311L270 335L274 355L274 361L279 360L279 354L276 336L274 293L271 278L262 259L259 259L249 247Z","M233 277L234 289L238 303L255 332L263 348L267 361L272 361L272 356L267 334L259 312L249 295L236 278Z","M55 278L53 278L49 285L39 297L30 312L23 330L16 359L16 361L21 362L26 346L50 304L55 287Z"],"Gemelos y tobillo":["M95 554L83 566L83 582L86 592L86 598L93 618L102 635L106 637L109 635L112 629L116 616L116 596L107 560L103 555Z","M202 554L195 554L189 561L187 567L187 575L182 593L181 600L182 616L190 637L195 637L201 628L211 603L214 584L213 564L206 556Z","M77 549L74 565L77 568L76 574L80 575L79 549Z","M218 557L217 587L212 619L212 635L215 646L218 650L225 652L228 647L234 626L235 603L231 586L226 575L220 557Z","M81 577L78 577L78 585L76 586L75 589L73 587L73 582L71 582L70 585L66 585L63 596L63 606L62 607L63 621L65 630L73 651L78 651L83 647L86 640L87 619L84 600L82 597L83 594L81 587Z","M210 618L208 618L205 627L200 635L195 640L193 640L193 645L199 666L204 700L207 700L215 689L224 659L224 654L219 654L212 646L209 634Z","M90 622L90 634L87 645L80 654L75 654L75 659L82 684L88 695L93 700L95 700L98 697L98 687L101 667L107 639L103 639L96 631L92 622Z"],"Tríceps":["M62 173L59 173L41 188L35 202L31 217L31 251L33 251L39 245L43 244L43 234L47 216L53 196L62 176Z","M224 174L224 176L221 177L220 179L219 193L215 209L215 217L219 232L228 251L235 262L238 262L243 246L243 236L239 219L232 198L226 185L227 182L232 191L239 210L240 217L245 231L246 241L255 251L257 251L256 216L247 189L238 180L228 174Z","M66 178L63 178L56 196L46 232L46 247L51 261L53 261L56 258L62 247L68 233L72 218L72 207Z"],"Dorsales":["M186 243L167 270L162 280L159 289L159 294L167 307L179 317L184 319L187 322L198 322L193 291L193 266L195 250L188 243Z","M103 244L101 244L98 248L94 249L98 270L98 293L93 322L105 322L115 315L124 307L132 294L127 278L117 262Z","M215 190L212 190L210 196L203 203L191 208L178 209L171 207L163 202L160 202L161 206L171 221L182 234L195 246L198 245L201 235L211 213Z","M92 245L97 244L108 233L124 212L129 201L126 201L121 205L114 208L103 209L94 208L77 195L75 195L76 201L75 205L77 206L76 207L77 213Z","M88 347L90 347L102 335L110 332L120 332L120 330L108 326L96 326L91 328Z","M172 330L172 332L184 333L191 336L203 348L205 348L205 344L200 328L195 326L184 326Z"],"_":["M130 9L123 13L116 22L113 34L114 51L111 52L112 63L115 68L118 68L120 70L123 79L124 88L133 85L151 85L157 88L160 88L161 77L163 71L166 67L170 65L172 59L172 51L168 50L169 48L168 26L162 16L154 10L144 7Z","M9 366L8 389L7 390L7 401L9 409L13 417L21 425L24 425L24 423L16 411L15 401L17 395L20 392L23 393L25 397L27 397L27 385L21 373L20 368Z","M279 367L269 367L268 372L261 385L261 396L263 396L266 392L268 392L271 395L273 401L272 412L266 421L266 424L269 424L275 417L280 405L281 390L280 389Z","M217 689L213 698L207 704L203 702L202 722L205 730L213 729L221 735L223 735L223 720L219 705L219 689Z","M83 690L81 690L81 709L78 720L78 735L80 735L88 729L97 730L99 721L97 702L94 703L91 702L85 696Z","M100 756L100 751L96 736L92 732L85 734L79 740L77 739L76 736L73 736L62 747L55 751L55 753L58 755L71 756L80 760L94 760Z","M201 756L207 760L220 760L230 756L244 754L245 751L234 743L228 736L225 736L223 740L213 732L209 732L205 736L201 751Z"],"Glúteos":["M112 335L101 339L94 345L86 360L84 376L86 387L91 397L98 404L109 409L119 410L128 408L135 404L143 393L144 357L139 347L132 340L121 335Z","M170 335L159 340L154 345L150 352L148 358L148 388L151 397L159 405L168 409L180 410L187 408L194 404L203 394L207 382L207 364L202 351L198 345L191 339L181 335Z"],"Aductores":["M97 409L97 412L106 423L115 439L120 457L119 483L123 484L126 482L134 450L136 437L137 408L120 414L108 413Z","M195 409L179 414L168 413L159 409L156 409L156 429L160 455L168 481L175 483L174 455L176 446L183 429L195 412Z"]},"knees":[]}},"F":{"front":{"w":270,"h":764,"groups":{"Pecho":["M95 146L92 153L86 161L86 164L90 169L93 176L99 184L114 197L131 206L134 206L134 168L131 160L125 154L99 146Z","M177 146L173 146L159 151L152 152L143 157L139 167L139 206L153 200L167 190L180 174L184 167L185 160Z","M188 165L186 165L180 178L170 190L155 201L139 209L139 217L145 224L159 231L174 232L182 229L189 222L194 211L193 192L196 182L198 179L200 179L200 177Z","M72 177L72 179L76 181L79 191L79 201L78 202L79 213L82 220L89 228L98 232L111 232L120 229L131 222L134 217L134 210L107 194L96 183L86 166L83 166Z"],"Cuádriceps":["M73 356L70 363L70 389L77 424L94 473L94 476L105 489L108 490L109 485L114 481L118 468L124 441L127 416L121 403L112 391L79 359Z","M201 356L199 356L186 367L161 392L153 403L147 415L148 431L154 463L162 482L168 489L172 488L180 475L182 466L192 441L200 414L204 391L204 365Z","M67 368L60 404L59 440L62 466L72 510L74 526L76 526L84 516L91 502L92 477L73 418L68 390L69 368Z","M207 369L205 369L205 399L203 411L197 434L188 456L181 482L181 496L184 506L197 527L199 527L201 509L203 505L211 467L215 433L213 398Z","M178 502L178 505L168 532L168 545L173 557L181 565L184 570L192 569L199 550L199 533L185 515L180 502Z","M95 503L93 503L87 516L76 529L73 535L74 548L72 549L71 554L74 554L76 556L79 567L85 570L87 570L100 555L103 549L105 539L104 528L98 514Z"],"Hombros":["M92 143L84 140L66 142L62 144L54 152L49 163L48 183L50 196L52 196L83 163L93 146Z","M180 143L180 148L189 163L219 196L221 196L223 189L223 166L222 161L216 150L211 145L200 141L185 141Z"],"Antebrazo y agarre":["M231 259L231 268L229 274L230 279L229 280L225 278L218 271L216 267L214 267L214 274L218 281L222 283L221 286L223 288L226 288L227 290L233 292L233 298L235 300L236 307L244 322L254 358L259 359L256 342L254 338L246 285L234 260Z","M41 260L37 262L25 288L19 329L12 355L13 358L16 358L25 329L33 311L40 301L40 296L47 293L58 276L58 270L56 270L45 280L43 284L42 283Z","M58 281L55 282L38 306L25 335L18 356L19 359L22 359L24 352L32 336L51 307L56 295Z","M215 282L215 289L219 302L228 319L238 334L249 359L253 360L249 341L237 312L221 289L220 285L217 282Z"],"Aductores":["M158 479L165 518L165 525L167 525L173 512L177 499L179 481L177 481L173 488L168 491L160 479Z","M95 480L95 493L97 502L105 525L107 525L113 488L110 488L110 491L108 492L104 489L97 480Z"],"Gemelos y tobillo":["M101 560L99 560L92 569L87 582L88 606L92 618L98 627L100 627L105 613L105 590L101 573Z","M171 561L171 571L166 597L166 612L171 627L173 627L180 618L185 605L186 584L181 570L173 561Z","M72 554L70 554L59 589L58 617L60 625L62 625L70 618L71 610L74 604L75 594L73 588L74 585L77 584L76 568L73 564Z","M85 572L81 572L81 592L76 611L68 625L64 629L61 630L67 655L72 688L77 694L82 693L86 687L90 659L99 628L97 628L92 623L85 605L84 599L84 582L86 576Z","M192 572L186 573L189 590L186 610L179 624L173 629L180 654L184 691L187 694L190 694L197 685L201 661L208 635L208 629L206 629L201 623L194 607L191 591Z","M206 580L206 582L203 583L200 589L198 590L199 594L196 595L195 599L196 604L198 606L199 614L202 616L202 620L208 627L210 627L213 615L213 594L209 586L208 580Z"],"Bíceps":["M73 184L71 184L65 190L61 197L60 196L61 191L57 191L50 198L48 203L42 236L42 251L44 251L44 248L46 245L47 254L49 259L48 263L46 260L43 260L45 274L49 274L53 271L54 266L59 261L65 249L72 229L75 214L75 199L76 198L76 192Z","M198 184L196 196L200 226L204 239L213 259L218 265L220 265L223 263L225 258L225 245L226 244L228 246L228 250L230 250L228 223L224 205L221 197L218 198L212 197L203 185Z","M218 267L219 271L222 274L228 273L228 265Z"],"Core":["M91 234L91 239L96 261L97 275L95 289L86 311L86 315L104 328L112 332L115 332L115 329L111 323L107 307L107 295L104 279L103 252L102 251L103 236Z","M182 234L171 237L171 259L168 278L168 289L162 322L160 324L159 333L161 333L178 323L188 314L185 303L179 289L178 280L176 279L177 263L182 240Z","M134 225L132 225L123 232L111 235L108 238L106 247L108 258L135 248L135 227Z","M139 226L139 249L150 251L165 258L167 252L167 240L165 237L153 233L142 226Z","M134 252L109 261L108 276L111 282L123 283L135 280L135 253Z","M139 252L139 281L140 282L161 283L165 278L165 263L152 256Z","M111 286L110 299L118 330L122 337L128 339L135 339L135 285L132 284L121 286Z","M163 286L151 286L139 284L139 299L138 300L139 339L149 338L153 335L161 311Z"],"_":["M125 8L121 7L111 8L100 16L95 26L92 49L86 67L82 73L69 85L69 87L71 88L77 88L81 86L83 87L74 98L68 100L68 103L71 108L79 115L92 116L100 111L107 101L109 90L107 84L102 79L99 69L99 63L102 60L101 41L103 34L108 25L117 17L123 14L129 13L129 11Z","M132 15L120 19L114 23L108 31L104 42L104 56L106 66L103 67L103 71L105 77L110 81L111 87L116 96L127 106L134 109L138 109L146 105L154 97L160 86L161 81L165 78L168 66L165 65L167 45L162 30L155 22L143 16Z","M119 106L129 140L133 149L135 158L137 158L139 154L143 135L148 122L151 107L141 112L135 113Z","M11 364L9 384L7 391L7 399L12 415L18 422L20 422L20 419L14 407L14 398L16 393L19 390L23 393L23 395L25 395L25 383L20 369L20 365Z","M259 365L255 365L251 367L245 384L245 397L247 397L247 395L250 392L252 392L256 400L256 408L254 415L250 421L250 424L252 424L256 419L260 411L263 399Z","M196 695L190 698L184 697L182 722L184 722L187 719L198 720L196 710Z","M73 696L71 720L79 718L87 722L87 715L85 709L85 696L80 698Z","M81 721L75 721L70 725L64 739L54 750L54 754L61 756L79 757L84 756L88 753L89 748L86 738L86 728Z","M187 722L183 727L183 733L180 745L180 753L184 756L189 757L212 755L214 751L205 741L198 725L193 721Z"],"Trapecios":["M142 151L175 142L179 140L179 138L169 134L159 127L155 122L153 115L151 115Z","M93 138L93 140L97 142L130 151L125 132L120 120L120 116L118 116L117 121L109 130Z"],"Cadera":["M83 320L74 349L81 357L108 381L119 394L125 404L127 404L128 393L124 387L115 363L101 333L93 325Z","M191 320L188 320L177 328L171 335L153 378L152 383L146 393L147 404L149 404L154 395L165 382L198 351L199 343Z","M107 335L108 341L115 355L127 386L134 393L142 392L146 388L152 376L159 355L167 338L167 335L150 342L140 344L127 343Z"]},"knees":[[76,570,13,12],[198,570,13,12]]},"back":{"w":266,"h":766,"groups":{"Espalda alta":["M88 159L86 163L82 166L82 168L77 172L77 174L65 184L65 187L72 210L79 221L87 227L100 228L111 222L119 213L119 207L116 195L107 174L99 164L91 159Z","M171 159L167 159L161 163L152 173L145 189L140 212L145 218L158 228L173 227L181 219L186 211L191 191L194 186L194 184L175 165Z","M132 209L133 325L134 326L134 341L136 341L144 333L160 325L158 321L153 319L144 310L140 302L140 281L146 268L162 249L162 246L153 236L143 221L141 213L138 211L139 209Z","M119 216L105 238L99 245L98 250L111 264L121 281L122 299L117 311L119 319L117 327L117 334L126 341L128 341L128 329L127 328L128 279L127 278L127 236L126 235L127 228L124 227L122 217Z"],"Antebrazo y agarre":["M217 294L218 298L225 306L227 311L230 312L229 299L227 292L223 294Z","M41 264L39 264L33 271L30 270L20 294L13 351L10 363L11 366L15 366L23 334L32 315L33 296L34 295L35 296L46 295L54 283L54 274L52 274L49 278L43 272Z","M207 275L207 282L211 289L214 291L214 293L221 293L222 291L226 289L226 286L227 285L228 286L228 294L230 299L232 318L238 328L238 331L243 341L250 365L254 365L254 359L248 336L242 298L234 277L230 271L227 271L226 280L224 271L222 271L214 279L209 275Z","M208 290L209 301L218 321L236 346L244 365L249 366L246 354L237 331L225 311L212 295L210 290Z","M53 292L50 293L39 308L28 328L17 363L18 367L21 366L22 360L30 342L44 321L49 311L52 302Z"],"Isquiosurales":["M196 396L194 396L185 407L178 411L168 414L151 415L146 420L143 426L142 443L144 455L152 484L160 494L163 494L174 477L177 462L193 417Z","M68 399L68 405L73 426L89 465L93 483L95 483L105 495L109 496L119 461L122 438L121 428L117 420L112 415L89 413L82 410L76 406L70 399Z","M200 380L198 380L198 393L193 422L179 463L175 481L176 506L183 523L192 535L194 540L196 540L198 517L205 488L209 455L209 427L205 400L200 384Z","M62 381L62 386L57 403L55 418L55 431L54 432L55 460L62 502L68 523L70 541L72 541L74 536L83 524L89 510L91 502L91 484L85 460L71 426L65 398L64 381Z","M173 508L172 520L165 543L165 553L168 562L171 562L174 559L178 558L183 563L187 574L187 579L189 579L189 566L192 552L194 549L194 545L180 523L175 511L175 508Z","M93 510L91 510L89 518L85 526L73 544L73 550L75 554L78 569L77 580L79 580L80 578L80 572L83 563L89 558L92 558L96 562L98 562L102 550L102 542L95 522Z"],"Trapecios":["M80 148L80 150L94 157L106 168L113 180L119 196L121 208L127 208L126 166L127 165L129 169L132 171L132 208L139 208L142 190L149 173L158 162L169 154L172 155L174 161L190 179L202 189L204 189L214 198L215 201L218 201L219 181L216 169L210 158L203 153L193 149L183 149L177 152L176 147L155 137L148 130L143 119L140 120L137 127L130 134L127 142L126 137L118 138L113 135L120 127L121 119L120 117L118 117L112 121L109 130L100 139Z"],"Hombros":["M81 149L66 149L60 151L50 157L46 162L40 179L40 198L41 200L43 200L61 184L65 183L84 163L86 156L84 152L81 151Z"],"Aductores":["M93 484L94 497L92 504L95 506L97 521L99 524L103 540L105 540L110 497L105 496L95 484Z","M172 485L169 486L162 496L156 490L154 490L161 540L164 540L164 536L170 518L173 493Z"],"Gemelos y tobillo":["M72 552L69 553L54 600L53 607L54 625L58 639L61 639L70 628L75 614L77 603L76 569Z","M194 553L191 567L191 598L193 613L199 629L207 639L210 639L214 622L213 597L207 583L206 577L201 568L197 553Z","M89 560L85 564L82 573L81 605L87 628L91 635L95 639L97 639L103 627L104 603L100 584L98 581L96 566L92 560Z","M175 561L170 567L170 578L164 603L165 628L170 639L172 639L179 631L184 618L186 608L185 576L183 568L180 562Z","M188 582L187 615L181 632L175 639L172 640L172 646L178 665L182 685L183 698L186 702L190 703L194 700L198 693L199 679L208 641L205 640L200 635L193 622L190 609L191 603L190 582Z","M78 608L76 619L72 629L64 639L59 641L66 668L71 697L76 702L81 703L84 700L86 694L86 686L89 669L96 640L92 639L87 633L82 622L80 608Z"],"Tríceps":["M197 189L193 194L190 208L191 229L194 242L200 258L207 271L210 274L214 275L218 269L218 253L219 252L223 261L221 263L221 270L225 270L226 263L224 241L217 206L201 189Z","M59 190L56 190L41 207L35 234L34 264L36 264L41 256L49 220L59 193Z","M64 192L61 193L57 203L44 247L43 263L45 273L51 273L54 270L62 251L68 227L68 211Z"],"Dorsales":["M172 248L161 254L145 275L142 286L142 298L145 307L153 316L166 323L176 324L176 321L170 311L166 299L166 279L170 262L175 250L175 248Z","M86 249L86 253L90 262L95 281L95 300L92 311L87 320L87 323L96 323L109 316L115 309L119 301L119 284L113 271L107 263L96 252Z","M117 314L114 314L107 321L101 324L101 326L110 330L116 331Z","M74 218L74 222L82 243L84 245L95 249L109 230L109 228L96 231L87 228L80 223L76 218Z","M184 218L182 218L173 228L166 231L154 229L154 231L164 243L163 247L165 249L177 243L184 222Z","M76 346L78 346L84 340L94 335L99 334L109 335L109 333L96 328L83 328L76 342Z","M152 333L152 335L171 336L180 341L185 346L187 346L186 340L181 330L178 328L165 328Z"],"_":["M126 7L117 9L111 15L107 24L105 34L105 60L107 71L113 91L122 111L124 119L123 127L119 135L123 135L129 132L134 127L139 118L144 97L144 70L145 69L146 70L145 105L147 105L150 101L150 98L148 97L152 94L153 89L157 87L161 77L161 72L158 71L160 51L157 40L152 32L146 27L144 27L144 38L143 39L142 38L142 28L137 15L134 11Z","M101 32L96 38L93 46L93 63L96 74L93 75L93 80L95 85L101 89L105 102L112 109L113 116L115 116L118 114L118 110L109 88L104 70L102 58L103 32Z","M10 371L8 390L8 409L11 418L18 427L20 427L20 424L15 415L14 407L15 402L19 397L25 400L25 389L21 381L19 373Z","M255 371L247 373L246 379L241 390L241 402L243 402L244 398L247 396L252 403L252 415L248 423L248 426L250 426L254 421L259 406L259 397Z","M196 704L190 707L184 706L184 715L182 721L183 729L187 727L192 727L197 729Z","M73 705L71 730L78 727L87 729L87 723L85 716L85 705L81 707Z","M84 733L81 730L75 731L69 737L68 741L57 753L57 755L70 758L88 757L89 748Z","M184 733L179 751L179 754L181 757L197 758L211 755L211 752L203 744L199 736L193 730L187 730Z"],"Glúteos":["M96 337L83 343L74 353L68 368L68 385L74 398L82 405L94 410L107 410L119 405L126 398L129 391L129 358L126 350L118 341L107 337Z","M155 337L144 341L138 347L133 357L133 389L136 397L144 405L156 410L168 410L175 408L183 403L190 395L194 384L194 367L188 353L180 344L169 338Z","M119 409L113 412L113 414L120 423L122 423L122 413L121 409Z","M141 409L141 424L143 424L145 419L150 414L150 412L144 409Z"]},"knees":[]}}};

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
    const n = d.match(/-?\d+/g).map(Number);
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
    const sz = Math.max(Math.max(w, h) * 1.5, 190);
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
    <h2 class="sec" style="margin:0">Resultados por ejercicio</h2>
    <div id="r-list"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', start);
  fillProgress(document.getElementById('r-prog'), studentId);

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
