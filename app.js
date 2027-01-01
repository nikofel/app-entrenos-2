// App de entrenos · prealpha 0.3 · acceso, biblioteca y planes del entrenador

const SUPABASE_URL = 'https://mxzldwqtorpnwhokkurw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_su7cRiw62-gmGp-bNhYuHA_xyo8iSKJ'; // clave pública, pensada para ir en la app

const INVITE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let INVITE_CODE = '';
try {
  const c = new URLSearchParams(location.search).get('c');
  if (c && INVITE_RE.test(c)) { INVITE_CODE = c; localStorage.setItem('inviteCode', c); }
  else INVITE_CODE = localStorage.getItem('inviteCode') || '';
  if (c) history.replaceState(null, '', location.pathname + location.hash);
} catch (e) { /* nada */ }
const RECOVERY_LINK = /type=recovery/.test(location.hash);
const LINK_ERROR = /error_code=otp_expired|error_description=/.test(location.hash);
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


// Foto de perfil: solo se guarda una miniatura cuadrada pequeña (data URL).
function avatarHtml(name, url, cls) {
  const safe = typeof url === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url) ? url : '';
  return safe
    ? `<div class="avatar ${cls || ''} has-img" aria-hidden="true"><img src="${safe}" alt=""></div>`
    : `<div class="avatar ${cls || ''}" aria-hidden="true">${esc(initials(name))}</div>`;
}
function resizeImageFile(file, size) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#11151C'; ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No he podido leer esa imagen.')); };
    img.src = url;
  });
}
// Lista de alumnos con foto; si la columna avatar_url aún no existe, cae a la consulta sin foto.
async function selectStudents(coachId) {
  let r = await db.from('profiles').select('id, name, avatar_url').eq('coach_id', coachId).order('name');
  if (r.error) r = await db.from('profiles').select('id, name').eq('coach_id', coachId).order('name');
  return r;
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] || '').join('').toUpperCase() || '?';
}

function friendlyError(error) {
  const text = (error && error.message) || String(error || '');
  if (/same password|different from the old/i.test(text)) return 'Elige una contraseña distinta de la anterior.';
  if (/Error sending|sending recovery|smtp/i.test(text)) return 'No he podido enviar el correo ahora mismo. Inténtalo más tarde.';
  if (/ejercicio en uso|en uso/i.test(text)) return 'No se puede borrar: ese ejercicio ya está en algún plan.';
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
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.4 3.4 0 010 6.4M18 14.8c2 .6 3.3 2.3 3.6 5.2"/></svg>',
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
    : [['home', 'Entreno', 'dumbbell'], ['history', 'Historial', 'plans'], ['ranks', 'Rangos', 'rank'], ['social', 'Amigos', 'users'], ['library', 'Biblioteca', 'book'], ['profile', 'Perfil', 'user']];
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
    if (b.dataset.nav === 'social') renderSocial();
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
      <div class="logo"><svg width="76" height="76" role="img" aria-label="manappger" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#0E0E10"/><g transform="rotate(-35 50 50)"><rect x="8" y="47" width="84" height="6" rx="3" fill="#9A9390"/><rect x="36" y="46" width="28" height="8" fill="#C9C3C0"/><rect x="39" y="46" width="1.5" height="8" fill="#6B5F5C"/><rect x="42" y="46" width="1.5" height="8" fill="#6B5F5C"/><rect x="56.5" y="46" width="1.5" height="8" fill="#6B5F5C"/><rect x="59.5" y="46" width="1.5" height="8" fill="#6B5F5C"/><rect x="26" y="24" width="9" height="52" rx="3" fill="#E02419"/><rect x="65" y="24" width="9" height="52" rx="3" fill="#E02419"/><rect x="18" y="31" width="7" height="38" rx="2.5" fill="#F5C542"/><rect x="75" y="31" width="7" height="38" rx="2.5" fill="#F5C542"/><rect x="12" y="38" width="5" height="24" rx="2" fill="#F2F0EF"/><rect x="83" y="38" width="5" height="24" rx="2" fill="#F2F0EF"/></g></svg></div>
      <h1>manappger</h1>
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
            <label><input type="radio" name="role" value="director"> Director/a</label>
          </div>
        </fieldset>
        <label id="gymname-wrap" class="hidden">Nombre de tu gimnasio
          <input type="text" id="gym-name-in" autocomplete="organization" maxlength="60" placeholder="Ej. BeOne Getafe">
        </label>
        <label style="flex-direction:row;gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" id="accept-priv" style="margin-top:3px"> <span>Tengo 14 años o más y he leído la <button type="button" class="link" id="open-priv" style="display:inline;padding:0;min-height:0">política de privacidad</button>. Acepto que mi entrenador y mis amigos vean los datos que se indican en ella.</span></label>
        <label id="code-wrap">Código de tu entrenador (opcional)
          <input type="text" id="coach-code" autocomplete="off" placeholder="Te lo da tu entrenador" value="${esc(INVITE_CODE)}">
          ${INVITE_CODE ? '<span class="muted" style="font-size:12px">Ya está puesto con tu enlace de invitación ✓</span>' : ''}
        </label>` : ''}
      <div id="msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="submit">${registering ? 'Crear cuenta' : 'Entrar'}</button>
      ${registering ? '' : '<button type="button" class="link" id="forgot" style="margin-top:10px">¿Has olvidado tu contraseña?</button>'}
    </form>
    <p style="text-align:center"><button type="button" class="link" id="priv-link">Política de privacidad</button></p>
  `;
  document.getElementById('priv-link').addEventListener('click', () => renderPrivacy(() => renderAuth(registering ? 'register' : 'login')));

  root.querySelectorAll('[data-mode]').forEach((b) => {
    b.addEventListener('click', () => renderAuth(b.dataset.mode));
  });
  const op = document.getElementById('open-priv');
  if (op) op.addEventListener('click', () => renderPrivacy(() => renderAuth('register')));
  const fg = document.getElementById('forgot');
  if (fg) fg.addEventListener('click', () => renderForgot(document.getElementById('email').value.trim()));

  if (registering) {
    const wrap = document.getElementById('code-wrap');
    const gw = document.getElementById('gymname-wrap');
    root.querySelectorAll('input[name=role]').forEach((r) => {
      r.addEventListener('change', () => {
        const v = document.querySelector('input[name=role]:checked').value;
        wrap.classList.toggle('hidden', v !== 'student');
        gw.classList.toggle('hidden', v !== 'director');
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

function renderForgot(prefill) {
  hideNav();
  root.innerHTML = `
    <div class="top"><h1>Recuperar contraseña</h1></div>
    <form class="card" id="fg-form" novalidate>
      <p class="muted">Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.</p>
      <label>Correo
        <input type="email" id="fg-email" autocomplete="email" inputmode="email" value="${esc(prefill || '')}" required>
      </label>
      <div id="fg-msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="fg-send">Enviar enlace</button>
      <button type="button" class="link" id="fg-back" style="margin-top:10px">Volver a entrar</button>
    </form>`;
  document.getElementById('fg-back').addEventListener('click', () => renderAuth('login'));
  document.getElementById('fg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('fg-email').value.trim();
    if (!email) return showMessage('fg-msg', 'Escribe tu correo.');
    const b = document.getElementById('fg-send'); setBusy(b, true, 'Enviando…');
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    setBusy(b, false, 'Enviar enlace');
    if (error) return showMessage('fg-msg', friendlyError(error));
    showMessage('fg-msg', 'Listo. Si ese correo tiene cuenta, te llegará un enlace en unos minutos. Mira también en spam.', 'ok');
  });
}

function renderNewPassword() {
  hideNav();
  root.innerHTML = `
    <div class="top"><h1>Nueva contraseña</h1></div>
    <form class="card" id="np-form" novalidate>
      <label>Contraseña nueva
        <input type="password" id="np1" autocomplete="new-password" minlength="6" required>
      </label>
      <label>Repítela
        <input type="password" id="np2" autocomplete="new-password" minlength="6" required>
      </label>
      <div id="np-msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="np-save">Guardar contraseña</button>
    </form>`;
  document.getElementById('np-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = document.getElementById('np1').value, b2 = document.getElementById('np2').value;
    if (a.length < 6) return showMessage('np-msg', 'La contraseña debe tener al menos 6 caracteres.');
    if (a !== b2) return showMessage('np-msg', 'Las dos contraseñas no coinciden.');
    const btn = document.getElementById('np-save'); setBusy(btn, true, 'Guardando…');
    const { error } = await db.auth.updateUser({ password: a });
    setBusy(btn, false, 'Guardar contraseña');
    if (error) return showMessage('np-msg', friendlyError(error));
    try { history.replaceState(null, '', location.pathname); } catch (err) { /* nada */ }
    await start();
  });
}

function openFeedback() {
  closeSheet();
  const bg = document.createElement('div');
  bg.id = 'sheet'; bg.className = 'sheet-bg';
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Enviar sugerencia">
      <button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
      <h2 class="sheet-title">Enviar sugerencia</h2>
      <p class="muted">¿Algo falla, no se entiende o echas algo en falta? Cuéntanoslo.</p>
      <form id="fb-form" class="stack" novalidate>
        <label>Tipo<select id="fb-kind"><option>Algo no funciona</option><option>Idea o mejora</option><option>Otra cosa</option></select></label>
        <label>Mensaje<textarea id="fb-body" rows="4" maxlength="1500" placeholder="Escribe aquí…"></textarea></label>
        <div id="fb-msg" class="msg hidden"></div>
        <button type="submit" class="primary big" id="fb-send">Enviar</button>
      </form>
    </div>`;
  document.body.appendChild(bg); document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  bg.querySelector('#fb-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = bg.querySelector('#fb-body').value.trim();
    if (body.length < 5) return showMessage('fb-msg', 'Escribe un poco más para que lo entendamos.');
    const btn = bg.querySelector('#fb-send'); setBusy(btn, true, 'Enviando…');
    const { error } = await db.from('feedback').insert({ kind: bg.querySelector('#fb-kind').value, body, role: me && me.role, app_version: APP_BUILD, user_agent: String(navigator.userAgent).slice(0, 200) });
    setBusy(btn, false, 'Enviar');
    if (error) return showMessage('fb-msg', friendlyError(error) + ' (¿has ejecutado invitaciones-y-sugerencias.sql en Supabase?)');
    showMessage('fb-msg', '¡Gracias! Lo hemos recibido.', 'ok');
    bg.querySelector('#fb-body').value = '';
    setTimeout(closeSheet, 1400);
  });
}

// ---------- aviso de versión nueva ----------
const APP_BUILD = 'b2';
function hashText(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h; }
let baseHash = null, updShown = false;
async function checkUpdate() {
  if (updShown) return;
  try {
    if (baseHash === null) { const r0 = await fetch('./app.js', { cache: 'force-cache' }); baseHash = hashText(await r0.text()); return; }
    const r = await fetch('./app.js?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    if (hashText(await r.text()) === baseHash) return;
    updShown = true;
    const bar = document.createElement('div');
    bar.className = 'upd-bar';
    bar.innerHTML = '<span>Hay una versión nueva</span><button type="button" id="upd-go">Actualizar</button>';
    document.body.appendChild(bar);
    bar.querySelector('#upd-go').addEventListener('click', () => location.reload());
  } catch (e) { /* sin conexión: no pasa nada */ }
}
setTimeout(checkUpdate, 3000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
setInterval(checkUpdate, 5 * 60 * 1000);

async function handleLogin(email, password) {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await start();
}

async function handleRegister(email, password) {
  const name = document.getElementById('name').value.trim();
  const chosen = document.querySelector('input[name=role]:checked').value;
  const isDir = chosen === 'director';
  const role = isDir ? 'coach' : chosen; // la cuenta nace como entrenador; al crear el gimnasio pasa a director/a
  const gymName = isDir ? (document.getElementById('gym-name-in').value || '').trim() : '';
  const code = (document.getElementById('coach-code').value || '').trim();
  if (!name) throw new Error('Escribe tu nombre.');
  if (!document.getElementById('accept-priv').checked) throw new Error('Para crear la cuenta tienes que aceptar la política de privacidad.');
  if (isDir && gymName.length < 2) throw new Error('Escribe el nombre de tu gimnasio.');

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { data: { name, role } },
  });
  if (error) throw error;

  // Si Supabase pide confirmar el correo, todavía no hay sesión.
  if (!data.session) {
    if (isDir) { try { localStorage.setItem('pendingGym', gymName); } catch (e) {} }
    renderAuth('login');
    showMessage('msg', 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.', 'ok');
    return;
  }

  if (isDir) {
    const r = await db.rpc('create_gym_as_director', { p_name: gymName });
    if (r.error || r.data !== 'ok') {
      try { localStorage.setItem('pendingGym', gymName); } catch (e) {}
      await start();
      showMessage('home-msg', r.error ? friendlyError(r.error) + ' (¿has ejecutado director.sql en Supabase?)' : (DIR_MSG[r.data] || 'No he podido crear el gimnasio.'));
      return;
    }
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

// ---------- pantalla de bienvenida (primera vez en cada móvil) ----------
function welcomeKey(profile) { return 'bienvenida_v1_' + profile.role; }
function welcomeSeen(profile) { try { return localStorage.getItem(welcomeKey(profile)) === '1'; } catch (e) { return true; } }
function welcomeSteps(role) {
  if (role === 'coach') return [
    { icon: 'users', title: 'Invita a tus alumnos', text: 'En Inicio tienes tu código de entrenador. Pásaselo a cada alumno: lo escribe al crear su cuenta y queda vinculado contigo.' },
    { icon: 'plans', title: 'Crea y asigna planes', text: 'Arma el plan con la biblioteca de ejercicios, con sus dibujos animados, y envíaselo. El alumno lo ve al momento.' },
    { icon: 'rank', title: 'Mira cómo van', text: 'El panel «Hoy» te avisa de quién lleva días parado, de las rachas en riesgo y de los récords. Toca tu foto para ver tu perfil y unirte a un gimnasio.' },
  ];
  if (role === 'director') return [
    { icon: 'home', title: 'Crea tu gimnasio', text: 'Ponle nombre y tendrás un código de gimnasio. Compártelo con tus entrenadores.' },
    { icon: 'users', title: 'Tu equipo se une', text: 'Cada entrenador escribe el código en su perfil y aparece en tu panel con sus alumnos.' },
    { icon: 'rank', title: 'Controla la constancia', text: 'Ves cuántos alumnos entrenan cada semana y puedes sacar un informe en PDF.' },
  ];
  return [
    { icon: 'dumbbell', title: 'Tu entreno, paso a paso', text: 'Abre el entreno del día, mira cómo se hace cada ejercicio y apunta kilos y repeticiones. La app te sugiere cuándo subir peso.' },
    { icon: 'rank', title: 'Sube de rango', text: 'Cada músculo tiene su rango según tu fuerza y tu peso. Cuida tu racha de días seguidos y mira tu progreso en el historial.' },
    { icon: 'users', title: 'Entrena con amigos', text: 'Añade amigos con su código y compara rangos y marcas. Ellos y tu gimnasio verán tu nombre, foto, rangos, marcas y constancia.' },
  ];
}
function renderWelcome(profile, done) {
  const steps = welcomeSteps(profile.role);
  let i = 0;
  const finish = () => { try { localStorage.setItem(welcomeKey(profile), '1'); } catch (e) { /* nada */ } done(); };
  const paint = () => {
    const st = steps[i];
    const last = i === steps.length - 1;
    root.innerHTML = `
      <div class="welcome">
        <button type="button" class="link wel-skip" id="wel-skip" ${last ? 'hidden' : ''}>Saltar</button>
        <div class="wel-icon" aria-hidden="true">${ICONS[st.icon] || ICONS.dumbbell}</div>
        <h1>${esc(st.title)}</h1>
        <p class="muted">${esc(st.text)}</p>
        <div class="wel-dots" aria-label="Paso ${i + 1} de ${steps.length}">${steps.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
        <button type="button" class="primary big" id="wel-next">${last ? 'Empezar' : 'Siguiente'}</button>
      </div>`;
    document.getElementById('wel-next').addEventListener('click', () => { if (last) finish(); else { i += 1; paint(); } });
    document.getElementById('wel-skip').addEventListener('click', finish);
  };
  paint();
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
  if (!welcomeSeen(profile)) { hideNav(); return renderWelcome(profile, () => renderHome(user)); }
  if (profile.role === 'director') hideNav(); else showNav('home');

  const isCoach = profile.role === 'coach';
  root.innerHTML = `
    <header class="hello">
      <button type="button" class="avatar-btn" id="go-me" aria-label="Mi perfil">${avatarHtml(profile.name, profile.avatar_url, 'big')}</button>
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
  document.getElementById('go-me').addEventListener('click', () => (profile.role === 'student' ? renderProfile() : renderStaffProfile(profile)));

  if (profile.role === 'director') { hideNav(); await renderDirector(profile); }
  else if (isCoach) await renderCoach(profile);
  else renderStudent(profile);
}


// ---------- bienestar diario y semáforo de carga ----------
const WELL_Q = [
  { k: 'sleep', label: 'Sueño', lo: 'Muy mal', hi: 'Muy bien' },
  { k: 'fatigue', label: 'Cansancio', lo: 'Nada', hi: 'Agotado' },
  { k: 'soreness', label: 'Agujetas o dolor', lo: 'Nada', hi: 'Muy fuerte' },
];
const WELL_SQL = ' (¿has ejecutado bienestar-y-tests.sql en Supabase?)';
const wellReady = (r) => (r.sleep + (6 - r.fatigue) + (6 - r.soreness)) / 3;
function isoDaysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const TL_CLS = ['n', 'g', 'a', 'r'];
const TL_NAME = ['Sin datos', 'Verde', 'Ámbar', 'Rojo'];

async function loadWellnessCard() {
  const box = document.getElementById('well-box');
  if (!box) return;
  const r = await db.from('wellness_checkins').select('sleep, fatigue, soreness').eq('student_id', me.id).eq('day', localDate()).maybeSingle();
  if (!document.getElementById('well-box')) return;
  if (r.error) { box.innerHTML = ''; return; }
  let row = r.data;
  const draw = (editing) => {
    if (row && !editing) {
      const sc = wellReady(row);
      box.innerHTML = `<div class="card well-done"><span class="tl ${sc >= 3 ? 'g' : sc >= 2.4 ? 'a' : 'r'}"></span><div class="grow"><strong>Check-in de hoy hecho</strong><span class="muted">Sueño ${row.sleep}/5 · Cansancio ${row.fatigue}/5 · Dolor ${row.soreness}/5</span></div><button type="button" class="link" id="well-edit">Cambiar</button></div>`;
      document.getElementById('well-edit').addEventListener('click', () => draw(true));
      return;
    }
    const cur = row ? { ...row } : {};
    box.innerHTML = `<div class="card well"><h2 class="sec" style="margin-top:0">¿Cómo llegas hoy?</h2><p class="muted">Tarda 10 segundos y ayuda a tu entrenador a ajustarte la carga.</p>
      ${WELL_Q.map((q) => `<div class="well-q" data-k="${q.k}"><strong>${q.label}</strong><div class="well-chips">${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="wchip${cur[q.k] === v ? ' on' : ''}" data-v="${v}" aria-label="${q.label}: ${v} de 5">${v}</button>`).join('')}</div><div class="well-ends"><span>${q.lo}</span><span>${q.hi}</span></div></div>`).join('')}
      <div id="well-msg" class="msg hidden"></div>
      <button type="button" class="primary" id="well-save">Guardar</button></div>`;
    box.querySelectorAll('.wchip').forEach((b) => b.addEventListener('click', () => {
      const q = b.closest('.well-q');
      cur[q.dataset.k] = Number(b.dataset.v);
      q.querySelectorAll('.wchip').forEach((x) => x.classList.toggle('on', x === b));
    }));
    document.getElementById('well-save').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (!cur.sleep || !cur.fatigue || !cur.soreness) return showMessage('well-msg', 'Responde las tres preguntas.');
      setBusy(btn, true, 'Guardando…');
      const { error } = await db.from('wellness_checkins').upsert({ student_id: me.id, day: localDate(), sleep: cur.sleep, fatigue: cur.fatigue, soreness: cur.soreness }, { onConflict: 'student_id,day' });
      if (error) { setBusy(btn, false, 'Guardar'); return showMessage('well-msg', friendlyError(error) + WELL_SQL); }
      row = { sleep: cur.sleep, fatigue: cur.fatigue, soreness: cur.soreness };
      draw(false);
    });
  };
  draw(false);
}

async function fetchTrafficData(ids) {
  const from28 = isoDaysAgo(27), from14 = isoDaysAgo(13);
  const [ses, rp, wl] = await Promise.all([
    fetchAllRows(() => db.from('workout_sessions').select('student_id, performed_on, duration_seconds').in('student_id', ids).gte('performed_on', from28).order('started_at')).catch(() => []),
    fetchAllRows(() => db.from('set_logs').select('student_id, performed_on, rpe').in('student_id', ids).gte('performed_on', from28).not('rpe', 'is', null).order('performed_on').order('id')).catch(() => []),
    fetchAllRows(() => db.from('wellness_checkins').select('student_id, day, sleep, fatigue, soreness').in('student_id', ids).gte('day', from14).order('day')).catch(() => null),
  ]);
  const by = {};
  ids.forEach((id) => { by[id] = { sessions: [], rpe: [], well: [] }; });
  ses.forEach((x) => { if (by[x.student_id]) by[x.student_id].sessions.push(x); });
  rp.forEach((x) => { if (by[x.student_id]) by[x.student_id].rpe.push(x); });
  (wl || []).forEach((x) => { if (by[x.student_id]) by[x.student_id].well.push(x); });
  by.__wellMissing = wl === null;
  return by;
}

// Carga = esfuerzo (1-10) × minutos. Se compara la última semana con la media semanal de las 3 anteriores.
function trafficOf(d, today) {
  const t = dayNum(today);
  const rpeBy = {};
  (d.rpe || []).forEach((r) => { (rpeBy[r.performed_on] = rpeBy[r.performed_on] || []).push(Number(r.rpe)); });
  let acute = 0, chronic = 0, nAll = 0, nChronic = 0;
  (d.sessions || []).forEach((s) => {
    const age = t - dayNum(s.performed_on);
    if (age < 0 || age > 27) return;
    nAll += 1;
    const arr = rpeBy[s.performed_on];
    const rpe = arr && arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 7;
    const mins = Math.min(240, Math.max(10, (Number(s.duration_seconds) || 2700) / 60));
    if (age <= 6) acute += rpe * mins; else { chronic += rpe * mins; nChronic += 1; }
  });
  let level = 0, acwr = null, ready = null;
  const reasons = [];
  const chronicWk = chronic / 3;
  if (nAll >= 3 && nChronic >= 2 && chronicWk > 0) {
    acwr = acute / chronicWk;
    level = 1;
    if (acwr > 1.5) { level = 3; reasons.push('La carga de esta semana es ×' + fmtWk(acwr) + ' su media de las 3 semanas anteriores.'); }
    else if (acwr > 1.3) { level = 2; reasons.push('La carga de esta semana sube (×' + fmtWk(acwr) + ' su media).'); }
  }
  const w = (d.well || []).filter((x) => t - dayNum(x.day) >= 0 && t - dayNum(x.day) <= 6).sort((a, b) => (a.day < b.day ? 1 : -1));
  if (w.length) {
    level = Math.max(level, 1);
    const last3 = w.slice(0, 3);
    ready = last3.reduce((a, x) => a + wellReady(x), 0) / last3.length;
    const latest = w[0];
    if (latest.soreness >= 5 && t - dayNum(latest.day) <= 2) { level = 3; reasons.push('Refiere agujetas o dolor muy fuertes (' + shortDate(latest.day) + ').'); }
    if (ready <= 2.0) { level = 3; reasons.push('Llega muy cargado: sueño, cansancio y molestias fuera de lo normal.'); }
    else if (ready <= 2.6) { level = Math.max(level, 2); reasons.push('Llega justo de recuperación esta semana.'); }
  }
  if (!level) reasons.push('Aún no hay datos suficientes (check-ins del alumno o entrenos con duración).');
  else if (level === 1) reasons.push('Todo dentro de lo normal.');
  return { level, reasons, acwr, ready, nAll };
}

async function loadTrafficPanel() {
  const box = document.getElementById('traffic-panel');
  if (!box) return;
  const { data: studs } = await selectStudents(me.id);
  if (!document.getElementById('traffic-panel')) return;
  if (!studs || !studs.length) { box.innerHTML = ''; return; }
  const data = await fetchTrafficData(studs.map((s) => s.id));
  if (!document.getElementById('traffic-panel')) return;
  const today = localDate();
  const list = studs.map((s) => ({ ...s, tf: trafficOf(data[s.id], today) })).sort((a, b) => b.tf.level - a.tf.level || String(a.name).localeCompare(String(b.name)));
  const cnt = (l) => list.filter((x) => x.tf.level === l).length;
  const row = (s) => `<div class="list-row student-row" data-id="${esc(s.id)}" data-name="${esc(s.name || 'Sin nombre')}" role="button" tabindex="0">${avatarHtml(s.name, s.avatar_url)}<div class="grow"><strong>${esc(s.name || 'Sin nombre')}</strong><span class="muted">${esc(s.tf.reasons[0])}</span></div><span class="pill tl-${s.tf.level}">${TL_NAME[s.tf.level]}</span></div>`;
  const hot = list.filter((s) => s.tf.level >= 2), rest = list.filter((s) => s.tf.level < 2);
  box.innerHTML = `<section><h2 class="sec">Semáforo de carga y bienestar</h2>
    <div class="tiles"><div class="tile ${cnt(3) ? 'warn' : ''}"><b>${cnt(3)}</b><span>Rojo</span></div><div class="tile"><b>${cnt(2)}</b><span>Ámbar</span></div><div class="tile"><b>${cnt(1)}</b><span>Verde</span></div></div>
    ${data.__wellMissing ? '<p class="muted">Falta activar el check-in diario.' + esc(WELL_SQL) + '</p>' : ''}
    ${hot.length ? `<div class="list">${hot.map(row).join('')}</div>` : '<p class="muted">Nadie en rojo ni en ámbar ahora mismo.</p>'}
    ${rest.length ? `<details class="ex"><summary>Ver el resto (${rest.length})</summary><div class="list">${rest.map(row).join('')}</div></details>` : ''}
    <details class="ex"><summary>¿Cómo se calcula?</summary><p class="muted">Carga de cada entreno = esfuerzo (1 a 10) × minutos. Si el alumno no marca esfuerzo, se supone 7. Se compara la última semana con la media semanal de las 3 anteriores: más de ×1,3 es ámbar y más de ×1,5 es rojo. El bienestar sale del check-in diario del alumno (sueño, cansancio y dolor). Es una ayuda para decidir, no un diagnóstico.</p></details></section>`;
  const open = (el) => { const r = el && el.closest('.student-row'); if (r) renderResults(r.dataset.id, r.dataset.name); };
  box.onclick = (e) => open(e.target);
  box.onkeydown = (e) => { if (e.key === 'Enter') open(e.target); };
}

async function fillTrafficBox(box, studentId) {
  const data = await fetchTrafficData([studentId]);
  const d = data[studentId];
  const tf = trafficOf(d, localDate());
  const wl = [...d.well].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 7);
  box.innerHTML = `<div class="card"><div class="tf-head"><span class="tl ${TL_CLS[tf.level]}"></span><strong>${TL_NAME[tf.level]}</strong></div>
    ${tf.reasons.map((r) => `<p class="muted">${esc(r)}</p>`).join('')}
    ${wl.length ? `<ul class="hx-list">${wl.map((x) => `<li><span class="muted">${esc(shortDate(x.day))}</span> Sueño ${x.sleep} · Cansancio ${x.fatigue} · Dolor ${x.soreness}</li>`).join('')}</ul>` : '<p class="muted">Este alumno aún no ha hecho ningún check-in diario.</p>'}</div>`;
}

// ---------- tests físicos ----------
const LEVELS = ['Bajo', 'Medio', 'Alto', 'Muy alto'];
const TESTS = [
  { k: 'cmj', name: 'Salto vertical (CMJ)', unit: 'cm', dir: 1, sides: false, ref: { hombre: [30, 38, 46], mujer: [22, 29, 36] },
    how: 'Manos en la cadera. Flexiona rápido y salta lo más alto posible, cayendo en el mismo sitio. Mídelo con una app de salto, una plataforma o marcando la pared. Haz 3 intentos y anota el mejor.' },
  { k: 'broad', name: 'Salto horizontal', unit: 'cm', dir: 1, sides: false, ref: { hombre: [190, 215, 240], mujer: [145, 165, 190] },
    how: 'Pies juntos tras una línea. Salta hacia delante todo lo que puedas ayudándote con los brazos y cae con los dos pies. Se mide desde la línea hasta el talón más atrasado. Mejor de 3.' },
  { k: 'sprint20', name: 'Sprint 20 m', unit: 's', dec: 2, dir: -1, sides: false, ref: { hombre: [3.6, 3.3, 3.1], mujer: [3.9, 3.6, 3.3] },
    how: 'Salida de pie y 20 metros a máxima velocidad. Lo ideal son células fotoeléctricas; con cronómetro manual hay más error. Mejor de 3, con 2 minutos de descanso entre intentos.' },
  { k: 't505', name: 'Agilidad 5-0-5', unit: 's', dec: 2, dir: -1, sides: true, ref: { hombre: [3.0, 2.7, 2.5], mujer: [3.2, 2.9, 2.7] },
    how: 'Corre 15 m, gira con un pie en la línea de giro y vuelve. Se cronometran los últimos 5 m de ida y los 5 m de vuelta (10 m en total). Hazlo girando sobre cada pierna: anota derecha e izquierda.' },
  { k: 'hop', name: 'Salto a una pierna', unit: 'cm', dir: 1, sides: true, ref: null,
    how: 'Sobre una sola pierna, salta hacia delante lo más lejos posible y cae sobre la misma pierna sin perder el equilibrio. Se mide hasta el talón. Mejor de 3 por pierna. Sirve para ver diferencias entre piernas.' },
  { k: 'cooper', name: 'Test de Cooper (12 min)', unit: 'm', dir: 1, sides: false, ref: { hombre: [2200, 2400, 2800], mujer: [1800, 2200, 2700] },
    how: 'Corre lo más lejos posible durante 12 minutos en una pista o recorrido medido. Anota los metros totales. Baremo orientativo de 20 a 29 años.' },
  { k: 'plank', name: 'Plancha frontal', unit: 's', dir: 1, sides: false, ref: { hombre: [30, 60, 120], mujer: [30, 60, 120] },
    how: 'Apoyado en antebrazos y puntas, cuerpo recto de cabeza a talones. Cronometra hasta que no puedas mantener la postura.' },
  { k: 'pushups', name: 'Flexiones (máx.)', unit: 'reps', dir: 1, sides: false, ref: { hombre: [25, 40, 55], mujer: [10, 20, 35] },
    how: 'Flexiones completas seguidas, pecho casi al suelo y cuerpo recto, sin parar. Cuenta las repeticiones válidas hasta que no puedas más.' },
  { k: 'pullups', name: 'Dominadas (máx.)', unit: 'reps', dir: 1, sides: false, ref: { hombre: [3, 8, 14], mujer: [1, 3, 8] },
    how: 'Dominadas estrictas, desde brazos estirados hasta la barbilla por encima de la barra, sin impulso. Cuenta las repeticiones válidas.' },
];
const fv = (t, v) => (t.dec ? Number(v).toFixed(t.dec).replace('.', ',') : fmtNum(v));
const SIDE_LABEL = { r: 'Derecha', l: 'Izquierda' };
const testVal = (r) => (r.value_left !== null && r.value_left !== undefined ? (Number(r.value) + Number(r.value_left)) / 2 : Number(r.value));
function testLevel(t, sex, v) {
  const th = t.ref && t.ref[sex];
  if (!th) return null;
  let i = 0;
  th.forEach((x) => { if (t.dir > 0 ? v >= x : v <= x) i += 1; });
  return i;
}
function testAsym(t, r) {
  if (!t.sides || r.value_left === null || r.value_left === undefined) return null;
  const a = Number(r.value), b = Number(r.value_left);
  const mx = Math.max(a, b);
  if (!mx) return null;
  const pct = Math.round(Math.abs(a - b) / mx * 1000) / 10;
  const rightWeaker = t.dir > 0 ? a < b : a > b;
  return { pct, weak: pct === 0 ? '' : rightWeaker ? 'derecha' : 'izquierda', level: pct > 15 ? 3 : pct > 10 ? 2 : 1 };
}
const asymPill = (as) => (as ? `<span class="pill tl-${as.level}">Asimetría ${esc(fmtNum(as.pct))} %${as.weak && as.level > 1 ? ' · más débil la ' + esc(as.weak) : ''}</span>` : '');
const lvBar = (lv) => `<div class="lvl" role="img" aria-label="Nivel ${LEVELS[lv]}">${LEVELS.map((n, i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</div>`;
function testRefText(t, sex) {
  const th = t.ref && t.ref[sex];
  if (!th) return t.ref ? 'Completa el sexo en el perfil para ver el nivel.' : 'Para este test se compara una pierna con otra: más de un 10 % de diferencia merece atención.';
  const u = ' ' + t.unit;
  return t.dir > 0
    ? `Referencia orientativa (adultos activos): Medio desde ${fmtNum(th[0])}${u} · Alto desde ${fmtNum(th[1])}${u} · Muy alto desde ${fmtNum(th[2])}${u}.`
    : `Referencia orientativa (adultos activos): Medio hasta ${fmtNum(th[0])}${u} · Alto hasta ${fmtNum(th[1])}${u} · Muy alto hasta ${fmtNum(th[2])}${u}.`;
}

async function renderTests(studentId, studentName, onBack) {
  hideNav();
  root.innerHTML = `
    <div class="top"><h1>Tests físicos</h1><button type="button" class="back" id="back" aria-label="Volver">←</button></div>
    <p class="muted">${esc(studentName)}</p>
    <div id="t-msg" class="msg hidden"></div>
    <div class="mchips tchips" id="t-chips">${TESTS.map((t) => `<button type="button" class="mchip" data-k="${t.k}">${esc(t.name)}</button>`).join('')}</div>
    <div id="t-body"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', onBack);
  const [pr, tr] = await Promise.all([
    db.from('profiles').select('sex').eq('id', studentId).maybeSingle(),
    db.from('fitness_tests').select('id, test_key, day, value, value_left, note').eq('student_id', studentId).order('day').order('created_at'),
  ]);
  if (tr.error) { document.getElementById('t-body').innerHTML = ''; return showMessage('t-msg', 'Los tests aún no están activados.' + friendlyError(tr.error) + ' (¿has ejecutado bienestar-y-tests.sql en Supabase?)'); }
  const sex = pr.data && pr.data.sex;
  let rows = tr.data || [];
  let cur = TESTS[0].k;
  const draw = () => {
    const t = TESTS.find((x) => x.k === cur);
    document.querySelectorAll('#t-chips .mchip').forEach((b) => b.classList.toggle('on', b.dataset.k === cur));
    const rs = rows.filter((r) => r.test_key === cur);
    const pts = rs.map((r) => ({ d: r.day, v: testVal(r) }));
    const last = rs[rs.length - 1];
    let head = '<p class="muted">Todavía no hay resultados de este test.</p>';
    if (last) {
      const v = testVal(last), lv = testLevel(t, sex, v), as = testAsym(t, last);
      let delta = '';
      if (pts.length >= 2) {
        const dd = Math.round((v - pts[0].v) * 100) / 100;
        const better = t.dir > 0 ? dd > 0 : dd < 0;
        delta = `<p class="muted">Desde ${esc(shortDate(pts[0].d))}: <strong>${dd > 0 ? '+' : ''}${esc(fv(t, dd))} ${esc(t.unit)}</strong> ${dd === 0 ? '(igual)' : better ? '(mejora)' : '(empeora)'}</p>`;
      }
      head = `<div class="t-big">${esc(fv(t, v))} <small>${esc(t.unit)}</small></div>
        ${last.value_left !== null && last.value_left !== undefined ? `<p class="muted">Derecha ${esc(fv(t, last.value))} · Izquierda ${esc(fv(t, last.value_left))} (media de ambas)</p>` : ''}
        <p class="muted">${esc(shortDate(last.day))}</p>
        ${lv !== null ? `${lvBar(lv)}<p><strong>${LEVELS[lv]}</strong></p>` : ''}
        ${as ? `<p>${asymPill(as)}</p>` : ''}${delta}${measChartSvg(pts, t.unit)}`;
    }
    const hist = [...rs].reverse().slice(0, 10).map((r) => `<li><span class="muted">${esc(shortDate(r.day))}</span> ${r.value_left !== null && r.value_left !== undefined ? 'D ' + esc(fv(t, r.value)) + ' · I ' + esc(fv(t, r.value_left)) : esc(fv(t, r.value))} ${esc(t.unit)}${r.note ? ' · ' + esc(r.note) : ''} <button type="button" class="link tdel" data-id="${esc(r.id)}" aria-label="Borrar resultado">Borrar</button></li>`).join('');
    document.getElementById('t-body').innerHTML = `
      <div class="card">${head}<p class="muted t-ref">${esc(testRefText(t, sex))}</p>
        <details class="ex"><summary>Cómo se hace este test</summary><p class="muted">${esc(t.how)}</p></details></div>
      <details class="card m-add"><summary class="secondary">➕ Anotar un resultado</summary>
        <div class="m-form">
          <label>Fecha<input type="date" id="t-date" value="${localDate()}"></label>
          ${t.sides ? `<label>${SIDE_LABEL.r} (${esc(t.unit)})<input type="text" inputmode="decimal" id="t-v" placeholder="Ej.: 2,65"></label><label>${SIDE_LABEL.l} (${esc(t.unit)})<input type="text" inputmode="decimal" id="t-vl" placeholder="Ej.: 2,71"></label>`
            : `<label>Resultado (${esc(t.unit)})<input type="text" inputmode="decimal" id="t-v" placeholder="Ej.: 38,5"></label>`}
          <label>Nota (opcional)<input type="text" id="t-note" maxlength="300" placeholder="Ej.: con calzado de pista"></label>
          <div id="t-fmsg" class="msg hidden"></div>
          <button type="button" class="primary" id="t-save">Guardar resultado</button>
        </div></details>
      ${hist ? `<section><h2 class="sec">Historial</h2><div class="card"><ul class="hx-list">${hist}</ul></div></section>` : ''}`;
    document.getElementById('t-save').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const v = numOrNull(document.getElementById('t-v').value);
      const vl = t.sides ? numOrNull(document.getElementById('t-vl').value) : null;
      if (v === null || v <= 0 || (t.sides && (vl === null || vl <= 0))) return showMessage('t-fmsg', t.sides ? 'Escribe el valor de las dos piernas.' : 'Escribe un resultado válido.');
      setBusy(btn, true, 'Guardando…');
      const rec = { student_id: studentId, test_key: cur, day: document.getElementById('t-date').value || localDate(), value: v, value_left: vl, note: document.getElementById('t-note').value.trim() || null, created_by: me.id };
      const ins = await db.from('fitness_tests').insert(rec).select('id, test_key, day, value, value_left, note').single();
      if (ins.error) { setBusy(btn, false, 'Guardar resultado'); return showMessage('t-fmsg', friendlyError(ins.error)); }
      rows = [...rows, ins.data].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
      draw();
    });
    document.querySelectorAll('#t-body .tdel').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '¿Seguro? Pulsa otra vez'; return; }
      await db.from('fitness_tests').delete().eq('id', b.dataset.id);
      rows = rows.filter((r) => r.id !== b.dataset.id);
      draw();
    }));
  };
  document.querySelectorAll('#t-chips .mchip').forEach((b) => b.addEventListener('click', () => { cur = b.dataset.k; draw(); }));
  draw();
}

async function renderTeamTests(startKey) {
  hideNav();
  root.innerHTML = `
    <div class="top"><h1>Tests del equipo</h1><button type="button" class="back" id="back" aria-label="Volver">←</button></div>
    <div id="tt-msg" class="msg hidden"></div>
    <div class="mchips tchips" id="tt-chips">${TESTS.map((t) => `<button type="button" class="mchip" data-k="${t.k}">${esc(t.name)}</button>`).join('')}</div>
    <div id="tt-body"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', start);
  let sr = await db.from('profiles').select('id, name, sex, avatar_url').eq('coach_id', me.id).order('name');
  if (sr.error) sr = await db.from('profiles').select('id, name, sex').eq('coach_id', me.id).order('name');
  const studs = sr.data || [];
  if (!studs.length) { document.getElementById('tt-body').innerHTML = '<div class="empty"><strong>Aún no tienes alumnos</strong><p class="muted">Cuando se registren con tu enlace, podrás anotar sus tests aquí.</p></div>'; return; }
  let cur = startKey || TESTS[0].k;
  const load = async () => {
    const t = TESTS.find((x) => x.k === cur);
    document.querySelectorAll('#tt-chips .mchip').forEach((b) => b.classList.toggle('on', b.dataset.k === cur));
    const res = await db.from('fitness_tests').select('student_id, day, value, value_left').in('student_id', studs.map((s) => s.id)).eq('test_key', cur).order('day').order('created_at');
    if (res.error) { document.getElementById('tt-body').innerHTML = ''; return showMessage('tt-msg', 'Los tests aún no están activados.' + friendlyError(res.error) + ' (¿has ejecutado bienestar-y-tests.sql en Supabase?)'); }
    const lastBy = {};
    (res.data || []).forEach((r) => { lastBy[r.student_id] = r; });
    const ranked = studs.filter((s) => lastBy[s.id]).map((s) => {
      const r = lastBy[s.id]; const v = testVal(r);
      return { s, r, v, lv: testLevel(t, s.sex, v), as: testAsym(t, r) };
    }).sort((a, b) => (t.dir > 0 ? b.v - a.v : a.v - b.v));
    const flagged = ranked.filter((x) => x.as && x.as.level >= 2);
    const none = studs.filter((s) => !lastBy[s.id]);
    document.getElementById('tt-body').innerHTML = `
      <details class="card m-add" open><summary class="secondary">➕ Anotar resultados de hoy</summary>
        <div class="m-form"><p class="muted">${esc(t.how)}</p>
          <label>Fecha<input type="date" id="tt-date" value="${localDate()}"></label>
          ${studs.map((s) => `<div class="tt-row" data-id="${esc(s.id)}"><strong>${esc(s.name || 'Sin nombre')}</strong><div class="tt-in">
            <input type="text" inputmode="decimal" data-s="r" placeholder="${t.sides ? 'Derecha' : esc(t.unit)}" aria-label="${esc(s.name || 'Alumno')}: ${t.sides ? 'derecha' : 'resultado'}">
            ${t.sides ? '<input type="text" inputmode="decimal" data-s="l" placeholder="Izquierda" aria-label="' + esc(s.name || 'Alumno') + ': izquierda">' : ''}</div></div>`).join('')}
          <div id="tt-fmsg" class="msg hidden"></div>
          <button type="button" class="primary" id="tt-save">Guardar resultados</button>
        </div></details>
      <section><h2 class="sec">Ranking · ${esc(t.name)}</h2>
        ${ranked.length ? `<div class="list">${ranked.map((x, i) => `<div class="list-row student-row" data-id="${esc(x.s.id)}" data-name="${esc(x.s.name || 'Sin nombre')}" role="button" tabindex="0"><div class="num">${i + 1}</div><div class="grow"><strong>${esc(x.s.name || 'Sin nombre')}</strong><span class="muted">${esc(fv(t, x.v))} ${esc(t.unit)} · ${esc(shortDate(x.r.day))}${x.lv !== null ? ' · ' + LEVELS[x.lv] : ''}</span>${x.as ? '<span>' + asymPill(x.as) + '</span>' : ''}</div><span class="chev">${ICONS.chevron}</span></div>`).join('')}</div>` : '<p class="muted">Aún no hay resultados de este test.</p>'}
        ${flagged.length ? `<p class="muted">⚠️ ${flagged.length} con más de un 10 % de diferencia entre piernas.</p>` : ''}
        ${none.length && ranked.length ? `<p class="muted">Sin resultado: ${none.map((s) => esc(s.name || 'Sin nombre')).join(', ')}.</p>` : ''}</section>`;
    document.getElementById('tt-save').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const recs = [];
      for (const row of document.querySelectorAll('#tt-body .tt-row')) {
        const a = row.querySelector('[data-s="r"]').value.trim();
        const bEl = row.querySelector('[data-s="l"]');
        const b = bEl ? bEl.value.trim() : '';
        if (!a && !b) continue;
        const v = numOrNull(a), vl = t.sides ? numOrNull(b) : null;
        const nm = row.querySelector('strong').textContent;
        if (v === null || v <= 0 || (t.sides && (vl === null || vl <= 0))) return showMessage('tt-fmsg', 'Revisa el resultado de ' + nm + (t.sides ? ' (hacen falta las dos piernas).' : '.'));
        recs.push({ student_id: row.dataset.id, test_key: cur, day: document.getElementById('tt-date').value || localDate(), value: v, value_left: vl, created_by: me.id });
      }
      if (!recs.length) return showMessage('tt-fmsg', 'Escribe al menos un resultado.');
      setBusy(btn, true, 'Guardando…');
      const ins = await db.from('fitness_tests').insert(recs);
      if (ins.error) { setBusy(btn, false, 'Guardar resultados'); return showMessage('tt-fmsg', friendlyError(ins.error)); }
      load();
    });
    const open = (el) => { const r = el && el.closest('.student-row'); if (r) renderTests(r.dataset.id, r.dataset.name, () => renderTeamTests(cur)); };
    document.getElementById('tt-body').onclick = (e) => open(e.target);
    document.getElementById('tt-body').onkeydown = (e) => { if (e.key === 'Enter') open(e.target); };
  };
  document.querySelectorAll('#tt-chips .mchip').forEach((b) => b.addEventListener('click', () => { cur = b.dataset.k; load(); }));
  load();
}

// ---------- panel "Hoy" del entrenador ----------
async function loadCoachOverview() {
  const box = document.getElementById('today-panel');
  if (!box) return;
  const { data, error } = await db.rpc('coach_overview', { p_today: localDate() });
  if (!document.getElementById('today-panel')) return;
  if (error) { box.innerHTML = `<p class="muted">El panel «Hoy» aún no está activado.${esc(tplSqlHint)}</p>`; return; }
  const rows = data || [];
  if (!rows.length) { box.innerHTML = ''; return; }
  const today = localDate();
  const info = rows.map((r) => {
    const dates = r.dates || [];
    const last = dates.reduce((m, x) => (x > m ? x : m), '');
    return { ...r, st: computeStreak(dates, today), last, since: last ? dayNum(today) - dayNum(last) : null };
  });
  const doneToday = info.filter((i) => i.since === 0);
  const stale = info.filter((i) => i.since === null || i.since >= 4).sort((x, y) => (y.since === null ? 9999 : y.since) - (x.since === null ? 9999 : x.since));
  const risk = info.filter((i) => i.st.current > 0 && !i.st.trainedToday && i.st.daysLeft <= 1);
  const prs = info.flatMap((i) => (i.prs || []).map((p) => ({ ...p, id: i.id, name: i.name, avatar_url: i.avatar_url })));
  const row = (i, sub) => `<div class="list-row student-row" data-id="${esc(i.id)}" data-name="${esc(i.name || 'Sin nombre')}" role="button" tabindex="0">${avatarHtml(i.name, i.avatar_url)}<div class="grow"><strong>${esc(i.name || 'Sin nombre')}</strong><span class="muted">${sub}</span></div><span class="chev">${ICONS.chevron}</span></div>`;
  const sinceText = (i) => (i.since === null ? 'Aún no ha registrado ningún entreno' : `Lleva ${i.since} días sin entrenar · último ${esc(shortDate(i.last))}`);
  box.innerHTML = `
    <div class="tiles">
      <div class="tile"><b>${doneToday.length}<small>/${info.length}</small></b><span>Entrenaron hoy</span></div>
      <div class="tile ${stale.length ? 'warn' : ''}"><b>${stale.length}</b><span>Parados 4+ días</span></div>
      <div class="tile ${prs.length ? 'good' : ''}"><b>${prs.length}</b><span>Récords semana</span></div>
    </div>
    ${stale.length ? `<section><h2 class="sec">Atención: llevan días sin entrenar</h2><div class="list">${stale.map((i) => row(i, sinceText(i))).join('')}</div></section>` : ''}
    ${risk.length ? `<section><h2 class="sec">Racha en riesgo</h2><div class="list">${risk.map((i) => row(i, `Racha de ${i.st.current} días · hoy es su último día para mantenerla`)).join('')}</div></section>` : ''}
    ${prs.length ? `<section><h2 class="sec">Récords de la última semana</h2><div class="list">${prs.slice(0, 8).map((p) => row(p, `🏆 ${esc(p.exercise)}: ${esc(fmtNum(p.before))} → <strong>${esc(fmtNum(p.now))} kg</strong>`)).join('')}</div></section>` : ''}`;
  const open = (el) => { const r = el && el.closest('.student-row'); if (r) renderResults(r.dataset.id, r.dataset.name); };
  box.onclick = (e) => open(e.target);
  box.onkeydown = (e) => { if (e.key === 'Enter') open(e.target); };
}

async function renderCoach(profile) {
  const body = document.getElementById('body');
  body.innerHTML = `
    <div class="stats">
      <div class="stat"><b id="st-students">–</b><span>Alumnos</span></div>
      <div class="stat"><b id="st-plans">–</b><span>Planes</span></div>
    </div>
    <div id="today-panel" class="stack"></div>
    <div id="traffic-panel" class="stack"></div>
    <div id="notes-panel" class="stack"></div>
    <button type="button" class="primary big" id="new-plan">${ICONS.plus}Nuevo plan</button>
    <button type="button" class="secondary big" id="go-weekly">Resumen semanal</button>
    <button type="button" class="secondary big" id="go-tests">Tests físicos del equipo</button>
    <section>
      <h2 class="sec">Mis alumnos</h2>
      <div id="students" class="list"><p class="muted">Cargando…</p></div>
    </section>
    <details class="card invite">
      <summary>Invitar a un alumno</summary>
      <p class="muted">Pásale este enlace: al abrirlo, el código ya va puesto cuando cree su cuenta.</p>
      <button type="button" class="primary" id="share-invite">Compartir enlace de invitación</button>
      <p class="muted" style="margin-top:12px">Si prefieres, también puede escribir el código a mano:</p>
      <div class="code" id="coach-code">${esc(profile.id)}</div>
      <button type="button" class="secondary" id="copy">Copiar código</button>
    </details>
    <div id="gym-box"></div>
  `;
  loadGymBox();

  document.getElementById('new-plan').addEventListener('click', () => { draft = null; renderPlanEditor(); });
  loadCoachOverview();
  loadStudentNotesPanel();
  loadTrafficPanel();
  document.getElementById('go-weekly').addEventListener('click', renderWeekly);
  document.getElementById('go-tests').addEventListener('click', () => renderTeamTests());

  document.getElementById('share-invite').addEventListener('click', async (event) => {
    const url = location.origin + location.pathname + '?c=' + profile.id;
    const text = 'Te invito a entrenar conmigo en manappger. Crea tu cuenta aquí (mi código ya va puesto): ' + url;
    try { if (navigator.share) { await navigator.share({ title: 'manappger', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); event.target.textContent = 'Enlace copiado ✓ Pégalo en WhatsApp'; } catch (e) { event.target.textContent = url; }
  });
  document.getElementById('copy').addEventListener('click', async (event) => {
    try {
      await navigator.clipboard.writeText(profile.id);
      event.target.textContent = 'Copiado ✓';
    } catch (e) {
      event.target.textContent = 'Selecciona el código y cópialo a mano';
    }
  });

  db.from('plans').select('id').eq('coach_id', profile.id).neq('name', FREE_PLAN).then(({ data }) => {
    const el = document.getElementById('st-plans');
    if (el && data) el.textContent = data.length;
  });

  const { data, error } = await selectStudents(profile.id);
  const box = document.getElementById('students');
  if (!box) return;
  if (error) {
    box.innerHTML = '<p class="muted">No he podido cargar tus alumnos.</p>';
    return;
  }
  document.getElementById('st-students').textContent = data.length;
  if (!data.length) {
    box.innerHTML = `<div class="empty"><strong>Aún no tienes alumnos</strong><p class="muted">Abre “Invitar a un alumno” y comparte el enlace. Cuando se registre, aparecerá aquí.</p></div>`;
    return;
  }
  box.innerHTML = data.map((s) => `
    <div class="list-row student-row" data-id="${esc(s.id)}" data-name="${esc(s.name || 'Sin nombre')}" role="button" tabindex="0">
      ${avatarHtml(s.name, s.avatar_url)}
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
// ----- Colecciones: agrupan ejercicios por deporte o por utilidad (además de por músculo) -----
const blockNo = (ex) => parseInt(String(ex.block || ''), 10) || 0;
const HOME_MAT = new Set(['Peso corporal', 'Suelo / colchoneta', 'Banda', 'Comba', 'Fitball / rueda / deslizantes']);
const COLLECTIONS = [
  { key: 'crossfit', label: 'CrossFit', test: (e) => blockNo(e) === 10 },
  { key: 'hyrox', label: 'HYROX', test: (e) => blockNo(e) === 11 || ['E273', 'E283', 'E284', 'E289', 'E315', 'E316', 'E317', 'E318', 'E332'].includes(e.source_id) },
  { key: 'colectivos', label: 'Deportes colectivos', test: (e) => [12, 13, 14].includes(blockNo(e)) },
  { key: 'futbol', label: 'Fútbol', test: (e) => blockNo(e) === 13 || /nordic|copenhagen|sprint|cambio de direcci|frenada|adductor squeeze/i.test(e.name) },
  { key: 'voley', label: 'Vóley y baloncesto', test: (e) => blockNo(e) === 14 || /bloqueo|remate|approach jump|block jump|aterrizaje/i.test(e.name) },
  { key: 'pliometria', label: 'Pliometría y potencia', test: (e) => blockNo(e) === 12 || /salto|jump|pogo|\bhop|bound/i.test(e.name) },
  { key: 'halterofilia', label: 'Halterofilia', test: (e) => /clean|snatch|jerk|push press|overhead squat|thruster/i.test(e.name) },
  { key: 'calistenia', label: 'Calistenia', test: (e) => (e.material || []).some((m) => m === 'Paralelas / barra fija' || m === 'Anillas / TRX') || /pull-up|dominada|flexi[oó]n|fondos|\bdip\b|pistol|handstand|muscle-up|toes to|ring /i.test(e.name) },
  { key: 'casa', label: 'En casa / sin gimnasio', test: (e) => blockNo(e) !== 16 && (e.material || []).every((m) => HOME_MAT.has(m)) },
  { key: 'cardio', label: 'Cardio', test: (e) => blockNo(e) === 16 || /carrera|skierg|remo ergómetro|remo por intervalos|remo 2k|cinta|bicicleta|el[ií]ptica|escaladora/i.test(e.name) },
  { key: 'prevencion', label: 'Prevención y readaptación', test: (e) => blockNo(e) === 15 },
  { key: 'propios', label: 'Mis ejercicios', test: (e) => !!e.coach_id },
];
const PAGE_SIZE = 40;
let libraryCache = null;

function plain(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

async function loadLibrary() {
  if (libraryCache) return libraryCache;
  const { data, error } = await db
    .from('exercises')
    .select('id, source_id, coach_id, name, block, muscle_group, other_muscles, quality, material, record_type, alt_record_type, per_side, extra_load, variant, tip, warning')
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
  if (LUMBAR_IDS.has(ex.source_id)) return 'back';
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
// Ejercicios de zona lumbar (en la biblioteca están dentro de Core).
const LUMBAR_IDS = new Set(['E232', 'E243', 'E532', 'E605', 'E700', 'E701', 'E702', 'E703']);
function rankGroupsOf(ex) {
  const g = ex.muscle_group;
  if (g === 'Core' && LUMBAR_IDS.has(ex.source_id)) return ['Lumbar'];
  if (g === 'Espalda') return [TRAP_IDS.has(ex.source_id) ? 'Trapecios' : DORSAL_IDS.has(ex.source_id) ? 'Dorsales' : 'Espalda alta'];
  if (g === 'Piernas (general)') return ['Cuádriceps', 'Glúteos'];
  return [g];
}
function expandMuscle(name) {
  if (name === 'Espalda') return ['Espalda alta', 'Dorsales', 'Trapecios'];
  if (name === 'Piernas (general)') return ['Cuádriceps', 'Glúteos', 'Isquiosurales'];
  return [name];
}

const BODY = {"M":{"front":{"w":209,"h":460,"groups":{"_":["M103.6 6.5Q100 6.5 97.2 7.5Q94.5 8.5 93.2 9.4Q92 10.2 90.4 12.1Q88.8 14 87.6 16.6Q86.5 19.2 86.2 21.5Q86 23.8 86.2 28.9Q86.5 34 85.9 34.5Q85.2 35 84.8 34.5Q84.2 34 84.1 33.5Q84 33 83.6 32.9Q83.2 32.8 83.1 33.9Q83 35 83.6 37.8Q84.2 40.5 84.6 40.9Q85 41.2 86 41.2Q87 41.2 87.4 41.6Q87.8 42 88.6 45Q89.5 48 91 50.5Q92.5 53 94.4 54.8Q96.2 56.5 97.9 57.4Q99.5 58.2 101.2 58.8Q103 59.2 104.1 59.2Q105.2 59.2 106.8 58.8Q108.2 58.2 109.6 57.4Q111 56.5 113.8 53.6Q116.5 50.8 117.4 48.8Q118.2 46.8 118.9 44.1Q119.5 41.5 119.9 41.1Q120.2 40.8 121.2 41Q122.2 41.2 122.8 40.6Q123.2 40 123.6 36.8Q124 33.5 123.6 33.2Q123.2 33 122.6 33.5Q122 34 121.6 33.6Q121.2 33.2 121.2 26.8Q121.2 20.2 120.6 18.4Q120 16.5 119 14.6Q118 12.8 116.4 11.1Q114.8 9.5 112.9 8.5Q111 7.5 109.1 7Q107.2 6.5 103.6 6.5Z","M116.6 55.2Q116.5 54.5 116.2 54.5Q116 54.5 113.5 56.8Q111 59 108.5 60.1Q106 61.2 103.9 61.2Q101.8 61.2 100.2 60.8Q98.8 60.2 96.8 59Q94.8 57.8 93.2 56.4Q91.8 55 91.2 54.9Q90.8 54.8 91.4 57.4Q92 60 93.6 63.6Q95.2 67.2 95.2 67.8Q95.2 68.2 95.8 69Q96.2 69.8 96.2 70.2Q96.2 70.8 98.2 75Q100.2 79.2 100.2 79.8Q100.2 80.2 100.9 81.4Q101.5 82.5 101.8 84Q102 85.5 102.5 86.1Q103 86.8 103.8 86.8Q104.5 86.8 105 86Q105.5 85.2 105.5 84.2Q105.5 83.2 106 82.4Q106.5 81.5 106.5 80.8Q106.5 80 107.5 78.2Q108.5 76.5 108.5 75.8Q108.5 75 109 74.4Q109.5 73.8 109.5 73Q109.5 72.2 110.5 70.4Q111.5 68.5 111.5 67.8Q111.5 67 112 66.4Q112.5 65.8 112.5 65.1Q112.5 64.5 113 63.9Q113.5 63.2 113.5 62.6Q113.5 62 114 61.4Q114.5 60.8 114.5 60.1Q114.5 59.5 115.1 58.2Q115.8 57 116.2 56.5Q116.8 56 116.6 55.2Z","M117.8 59.6Q117.5 56.8 117 56.8Q116.5 56.8 116 57.9Q115.5 59 115.8 59.5Q116 60 116 61Q116 62 114.1 66.5Q112.2 71 112.2 71.5Q112.2 72 111.8 72.9Q111.2 73.8 111.2 74.4Q111.2 75 110.8 75.8Q110.2 76.5 109.8 78.2Q109.2 80 108.8 80.9Q108.2 81.8 108 82.6Q107.8 83.5 107.9 83.9Q108 84.2 108.8 83.9Q109.5 83.5 110.5 83.4Q111.5 83.2 112.4 82.8Q113.2 82.2 113.2 81.5Q113.2 80.8 114.6 77.1Q116 73.5 116 72.5Q116 71.5 116.6 70.4Q117.2 69.2 117.2 66.5Q117.2 63.8 117.6 63.1Q118 62.5 117.8 59.6Z","M10.6 223.8Q9 223.5 8.6 223.8Q8.2 224 8.2 229.2Q8.2 234.5 7.9 236.1Q7.5 237.8 7.4 240Q7.2 242.2 6.9 243.5Q6.5 244.8 6.5 246Q6.5 247.2 6.9 247.9Q7.2 248.5 7.9 251.2Q8.5 254 9.5 256.6Q10.5 259.2 12.5 261.4Q14.5 263.5 15.8 264.5Q17 265.5 17.5 265.5Q18 265.5 18 265Q18 264.5 15.6 260.2Q13.2 256 12.9 254.6Q12.5 253.2 12.5 250.4Q12.5 247.5 12.9 246.8Q13.2 246 13.2 245.4Q13.2 244.8 14 243.2Q14.8 241.8 15.6 241.2Q16.5 240.8 17.5 241.6Q18.5 242.5 19 243.5Q19.5 244.5 20 247.6Q20.5 250.8 21.1 251.1Q21.8 251.5 21.9 251Q22 250.5 21.4 247.4Q20.8 244.2 21 241.9Q21.2 239.5 21.1 238Q21 236.5 20.5 235.1Q20 233.8 17.6 229.9Q15.2 226 13.8 225Q12.2 224 10.6 223.8Z","M201.2 230.9Q201 224.2 199.2 224.4Q197.5 224.5 195.9 225.1Q194.2 225.8 193.4 227.6Q192.5 229.5 190.5 232.5Q188.5 235.5 188.5 240.4Q188.5 245.2 188 246.8Q187.5 248.2 187.5 250.2Q187.5 252.2 187.9 252.1Q188.2 252 188.8 251Q189.2 250 189.2 249Q189.2 248 189.8 246.2Q190.2 244.5 191.5 243Q192.8 241.5 193.4 241.5Q194 241.5 194.6 242.1Q195.2 242.8 195.9 244.1Q196.5 245.5 196.8 247Q197 248.5 196.8 251.8Q196.5 255 193.8 259.9Q191 264.8 191.1 265.1Q191.2 265.5 191.6 265.5Q192 265.5 193.6 264.2Q195.2 263 197.1 260.9Q199 258.8 199.6 257.5Q200.2 256.2 200.9 253.8Q201.5 251.2 202.2 249.4Q203 247.5 202.5 243.1Q202 238.8 201.8 238.1Q201.5 237.5 201.2 230.9Z","M53.5 421.5Q53.2 421.2 52.4 421.6Q51.5 422 50 423.1Q48.5 424.2 47.5 426Q46.5 427.8 46.1 429.5Q45.8 431.2 46.2 432.2Q46.8 433.2 48.5 432.4Q50.2 431.5 51.5 431.5Q52.8 431.5 53.8 432.1Q54.8 432.8 55.5 433.5Q56.2 434.2 56.6 435.2Q57 436.2 57.5 436.5Q58 436.8 59.1 434.4Q60.2 432 60.2 430.9Q60.2 429.8 59.6 428Q59 426.2 57.1 424.5Q55.2 422.8 54.8 422.6Q54.2 422.5 54 423.6Q53.8 424.8 53.2 424.8Q52.8 424.8 52.6 423.8Q52.5 422.8 52.9 422.2Q53.2 421.8 53.5 421.8Q53.8 421.8 53.5 421.5Z","M153.2 424.4Q153 423.8 152.8 423.8Q152.5 423.8 151.1 425Q149.8 426.2 149 427.4Q148.2 428.5 148 429.9Q147.8 431.2 148.1 432.9Q148.5 434.5 148.9 435Q149.2 435.5 149.9 435.1Q150.5 434.8 151.9 432.6Q153.2 430.5 153.4 427.8Q153.5 425 153.2 424.4Z","M156 421.9Q155.5 421.8 155.2 424.9Q155 428 154.5 428.6Q154 429.2 154 429.9Q154 430.5 154.5 431.1Q155 431.8 155.6 431.4Q156.2 431 156.8 431Q157.2 431 159.1 432.1Q161 433.2 161.5 433.1Q162 433 162.1 430.9Q162.2 428.8 161.6 427.4Q161 426 160.4 425.2Q159.8 424.5 158.1 423.2Q156.5 422 156 421.9Z","M58.1 439.8Q58 438 56.1 436.4Q54.2 434.8 53 434.1Q51.8 433.5 49.2 434.6Q46.8 435.8 46.1 436.4Q45.5 437 42.6 441.5Q39.8 446 38.5 447.2Q37.2 448.5 35.1 450Q33 451.5 32.6 452.4Q32.2 453.2 32.6 453.5Q33 453.8 38.2 453.9Q43.5 454 44.5 453.5Q45.5 453 46.9 453Q48.2 453 49.9 453.8Q51.5 454.5 54.4 454.4Q57.2 454.2 58.4 453.8Q59.5 453.2 60 452.8Q60.5 452.2 60.6 451Q60.8 449.8 60.5 448.4Q60.2 447 59.8 446.2Q59.2 445.5 59.2 444.6Q59.2 443.8 58.8 442.6Q58.2 441.5 58.1 439.8Z","M156.1 433Q154.5 432.8 152.6 435.6Q150.8 438.5 150.5 439.9Q150.2 441.2 148.9 444.5Q147.5 447.8 147.6 450.1Q147.8 452.5 148.4 453Q149 453.5 150.4 453.9Q151.8 454.2 156 454.2Q160.2 454.2 161.2 453.8Q162.2 453.2 163.1 453.2Q164 453.2 165.2 453.8Q166.5 454.2 170.6 454.2Q174.8 454.2 175.1 453.9Q175.5 453.5 175.4 452.8Q175.2 452 172.9 450.2Q170.5 448.5 169.2 447.2Q168 446 166.2 443.4Q164.5 440.8 163.1 438.1Q161.8 435.5 159.8 434.4Q157.8 433.2 156.1 433Z","M90.1 58Q89.2 57.8 89 61Q88.8 64.2 89.5 66.9Q90.2 69.5 90.2 70.9Q90.2 72.2 91.4 73.1Q92.5 74 92.6 74.6Q92.8 75.2 94 76.6Q95.2 78 95.9 79.5Q96.5 81 96.5 81.8Q96.5 82.5 97.1 83.1Q97.8 83.8 98.5 83.9Q99.2 84 99.4 83.6Q99.5 83.2 98.5 80.2Q97.5 77.2 96 74.1Q94.5 71 92.6 66Q90.8 61 90.9 59.6Q91 58.2 90.1 58Z","M58.9 117.2Q58.5 117.2 58.4 118.1Q58.2 119 58.5 120.4Q58.8 121.8 59 122Q59.2 122.2 60.8 122.2Q62.2 122.2 62.9 123Q63.5 123.8 63.9 123.8Q64.2 123.8 64.4 123.2Q64.5 122.8 61.9 120Q59.2 117.2 58.9 117.2Z","M75.2 196.6Q75 196.8 75 197Q75 197.2 76.6 198.9Q78.2 200.5 78.8 200.5Q79.2 200.5 79.4 200.1Q79.5 199.8 78.5 198.6Q77.5 197.5 76.5 197Q75.5 196.5 75.2 196.6Z","M133.5 196.9Q133.5 196.2 131.9 197Q130.2 197.8 130.2 199.2Q130.2 200.8 130.6 200.8Q131 200.8 132.2 199.1Q133.5 197.5 133.5 196.9Z"],"Trapecios":["M95.6 81.9Q96 81.5 95.4 79.8Q94.8 78 93.5 76.6Q92.2 75.2 91.4 74.9Q90.5 74.5 90.5 73.9Q90.5 73.2 90.1 72.8Q89.8 72.2 89.8 70.9Q89.8 69.5 89.4 68.6Q89 67.8 88.9 66.5Q88.8 65.2 88.2 64.8Q87.8 64.2 83.4 66.6Q79 69 76.5 70Q74 71 72.9 72.1Q71.8 73.2 71.5 74.1Q71.2 75 70.4 75.9Q69.5 76.8 69.9 77.4Q70.2 78 73 79Q75.8 80 83.1 80.6Q90.5 81.2 91.9 81.8Q93.2 82.2 94.2 82.2Q95.2 82.2 95.6 81.9Z","M119.9 64.4Q119.2 64.5 119.1 66.5Q119 68.5 117.8 70Q116.5 71.5 116.5 72.5Q116.5 73.5 115.1 77.1Q113.8 80.8 113.9 81.5Q114 82.2 118.4 81.8Q122.8 81.2 123.5 80.9Q124.2 80.5 126.8 80.5Q129.2 80.5 131.9 79.9Q134.5 79.2 134.4 78.9Q134.2 78.5 130 75.9Q125.8 73.2 124.9 72.4Q124 71.5 123.9 70.1Q123.8 68.8 123.5 68.4Q123.2 68 123.4 67.2Q123.5 66.5 122 65.4Q120.5 64.2 119.9 64.4Z","M124.8 67.6Q124.2 67.8 124.5 69.8Q124.8 71.8 125.9 72.8Q127 73.8 129.4 75Q131.8 76.2 133.5 77.5Q135.2 78.8 139.1 78.6Q143 78.5 143.9 78.2Q144.8 78 145 77.6Q145.2 77.2 145 76.9Q144.8 76.5 142.8 75.4Q140.8 74.2 133 70.9Q125.2 67.5 124.8 67.6Z","M71.2 73.2Q71.2 72.5 70.9 72.5Q70.5 72.5 66.6 74.4Q62.8 76.2 62.5 76.9Q62.2 77.5 64.1 78Q66 78.5 67.4 78.4Q68.8 78.2 69 77.2Q69.2 76.2 70.2 75.1Q71.2 74 71.2 73.2Z"],"Hombros":["M67.4 81.1Q67.2 80.8 63.8 80Q60.2 79.2 55.5 79.4Q50.8 79.5 47 81Q43.2 82.5 41.1 84.1Q39 85.8 38.1 86.6Q37.2 87.5 36 89.4Q34.8 91.2 34 92.8Q33.2 94.2 32.8 96Q32.2 97.8 32.2 103.8Q32.2 109.8 32.6 110.9Q33 112 32.9 113.2Q32.8 114.5 33.5 114.6Q34.2 114.8 36.8 112.6Q39.2 110.5 43.9 107.4Q48.5 104.2 50.8 102.4Q53 100.5 57.5 95.6Q62 90.8 64.2 87.4Q66.5 84 67 82.8Q67.5 81.5 67.4 81.1Z","M144 80Q140.2 80.8 140.8 82.4Q141.2 84 143.9 87.8Q146.5 91.5 150 95.4Q153.5 99.2 154.9 100.5Q156.2 101.8 164.1 107.2Q172 112.8 172.9 113.1Q173.8 113.5 174.1 113.2Q174.5 113 175 110.2Q175.5 107.5 175.5 103.9Q175.5 100.2 175 97.8Q174.5 95.2 173.4 92.6Q172.2 90 169.5 87.1Q166.8 84.2 165.2 83.2Q163.8 82.2 160 80.9Q156.2 79.5 152 79.4Q147.8 79.2 144 80Z"],"Pecho":["M71.5 81.4Q70.8 81.5 70.1 82.9Q69.5 84.2 68.4 85.5Q67.2 86.8 64.8 90.4Q62.2 94 60.4 96.2Q58.5 98.5 56.6 100.2Q54.8 102 55.5 104.5Q56.2 107 58.8 111.2Q61.2 115.5 63.2 117.6Q65.2 119.8 66.6 120.8Q68 121.8 70.8 123Q73.5 124.2 75.5 124.6Q77.5 125 84.1 125.2Q90.8 125.5 95.2 123.4Q99.8 121.2 101 119.5Q102.2 117.8 102.2 104.2Q102.2 90.8 101.8 89.6Q101.2 88.5 100.6 87.8Q100 87 98.2 86.1Q96.5 85.2 93.9 85Q91.2 84.8 89.6 84.1Q88 83.5 85.4 83.4Q82.8 83.2 81.9 82.9Q81 82.5 77.6 82.2Q74.2 82 73.2 81.6Q72.2 81.2 71.5 81.4Z","M137.4 82.4Q136.8 81.8 135.2 81.6Q133.8 81.5 132.9 82Q132 82.5 129.2 82.5Q126.5 82.5 125.2 83Q124 83.5 122.9 83.5Q121.8 83.5 120.4 84Q119 84.5 115.9 84.8Q112.8 85 111 85.5Q109.2 86 107.9 87Q106.5 88 105.9 89.2Q105.2 90.5 105.2 91.4Q105.2 92.2 105 92.6Q104.8 93 104.8 104.2Q104.8 115.5 105.1 116.4Q105.5 117.2 105.5 118Q105.5 118.8 107 120.4Q108.5 122 111 123.2Q113.5 124.5 114.9 124.6Q116.2 124.8 116.6 125Q117 125.2 122.2 125.2Q127.5 125.2 130.1 124.9Q132.8 124.5 134.5 124Q136.2 123.5 138.6 122.2Q141 121 143.8 118.4Q146.5 115.8 149 112.1Q151.5 108.5 152.5 106.1Q153.5 103.8 153.5 103.1Q153.5 102.5 149.2 98Q145 93.5 144.4 92.4Q143.8 91.2 142.1 89.4Q140.5 87.5 139.2 85.2Q138 83 137.4 82.4Z"],"Core":["M148 120.6Q147.8 120.2 146.6 120.5Q145.5 120.8 141.9 123.1Q138.2 125.5 138.4 126.5Q138.5 127.5 140 129Q141.5 130.5 142.2 130.6Q143 130.8 143.2 130.5Q143.5 130.2 144.5 130.2Q145.5 130.2 146.2 129.8Q147 129.2 146.9 128.4Q146.8 127.5 147.6 125.9Q148.5 124.2 148.4 122.6Q148.2 121 148 120.6Z","M102.5 128.8Q102.5 122.5 102 122.4Q101.5 122.2 99.9 123.2Q98.2 124.2 95.8 125.2Q93.2 126.2 92.2 126.1Q91.2 126 90.9 126.2Q90.5 126.5 89.6 126.5Q88.8 126.5 87.8 127Q86.8 127.5 84.8 127.8Q82.8 128 81.6 129.9Q80.5 131.8 80.4 132.6Q80.2 133.5 80.4 135.6Q80.5 137.8 81.1 139Q81.8 140.2 82.4 140.8Q83 141.2 83.8 141.2Q84.5 141.2 91.5 138.8Q98.5 136.2 99.5 136.2Q100.5 136.2 101.1 136Q101.8 135.8 102.1 135.4Q102.5 135 102.5 128.8Z","M105.6 122.4Q105 122.5 105 128.9Q105 135.2 105.2 135.6Q105.5 136 106 136.2Q106.5 136.5 108 136.6Q109.5 136.8 110.2 137.1Q111 137.5 111.8 137.5Q112.5 137.5 113.6 138Q114.8 138.5 115.4 138.5Q116 138.5 120.2 139.8Q124.5 141 125.4 140.6Q126.2 140.2 126.8 139.4Q127.2 138.5 127.2 135.5Q127.2 132.5 126.8 131.4Q126.2 130.2 125.1 129Q124 127.8 121.5 127.5Q119 127.2 118.5 126.9Q118 126.5 117 126.6Q116 126.8 115.6 126.5Q115.2 126.2 114.1 126.2Q113 126.2 110.8 125.2Q108.5 124.2 107.4 123.2Q106.2 122.2 105.6 122.4Z","M102.5 144.8Q102.5 138.5 100.8 138.5Q99 138.5 90.9 141.2Q82.8 144 82.6 148.6Q82.5 153.2 82.8 154.2Q83 155.2 83.8 155.8Q84.5 156.2 86.1 156.4Q87.8 156.5 90.9 155.9Q94 155.2 97.9 154.1Q101.8 153 102.1 152Q102.5 151 102.5 144.8Z","M105.4 138.5Q105 138.8 105.1 145.4Q105.2 152 105.6 152.6Q106 153.2 109.2 154.2Q112.5 155.2 114.1 155.2Q115.8 155.2 117.2 155.8Q118.8 156.2 121.2 156.2Q123.8 156.2 124.4 155.8Q125 155.2 125.2 153.8Q125.5 152.2 125.5 148.4Q125.5 144.5 125.1 144Q124.8 143.5 116.2 140.9Q107.8 138.2 106.8 138.2Q105.8 138.2 105.4 138.5Z","M60.5 122.9Q59.2 123 58.6 123.5Q58 124 57.6 125.4Q57.2 126.8 57.2 127.5Q57.2 128.2 57.8 128.9Q58.2 129.5 58.2 130.5Q58.2 131.5 60.8 136.9Q63.2 142.2 65.1 144.6Q67 147 67.6 148.2Q68.2 149.5 68.4 150.5Q68.5 151.5 68.9 152.1Q69.2 152.8 69.2 153.5Q69.2 154.2 69.8 155.4Q70.2 156.5 70.2 157.2Q70.2 158 71.4 160.8Q72.5 163.5 72.4 169.1Q72.2 174.8 71.2 179Q70.2 183.2 70.2 185.2Q70.2 187.2 70.8 189.1Q71.2 191 71.9 191.9Q72.5 192.8 75 194.1Q77.5 195.5 82.1 197.5Q86.8 199.5 87 199.1Q87.2 198.8 86.9 198.2Q86.5 197.8 86.5 196.8Q86.5 195.8 86.1 195.1Q85.8 194.5 85.6 193.5Q85.5 192.5 84.6 190.9Q83.8 189.2 83.6 188.2Q83.5 187.2 82.9 186.8Q82.2 186.2 82.4 183.4Q82.5 180.5 82 179.6Q81.5 178.8 81.5 172.1Q81.5 165.5 81.2 165Q81 164.5 81 160.6Q81 156.8 80.6 156.1Q80.2 155.5 80.5 154.9Q80.8 154.2 80.4 150.6Q80 147 80.2 144.6Q80.5 142.2 79.5 140.1Q78.5 138 78.5 135.1Q78.5 132.2 78.8 131.8Q79 131.2 78.8 129.6Q78.5 128 78 127.6Q77.5 127.2 75.1 126.9Q72.8 126.5 71.8 126Q70.8 125.5 70.2 125.5Q69.8 125.5 67.9 124.6Q66 123.8 65.6 123.8Q65.2 123.8 64.9 124.2Q64.5 124.8 64.1 124.8Q63.8 124.8 62.8 123.8Q61.8 122.8 60.5 122.9Z","M137.1 126Q136.8 125.8 133.1 126.6Q129.5 127.5 128.8 128Q128 128.5 128 129.1Q128 129.8 128.6 131.1Q129.2 132.5 129.2 134.9Q129.2 137.2 129 138.6Q128.8 140 128 141.2Q127.2 142.5 127.6 143.4Q128 144.2 128 146.5Q128 148.8 127.6 152.5Q127.2 156.2 126.9 156.9Q126.5 157.5 126.2 163.8Q126 170 125.6 171Q125.2 172 125 178.2Q124.8 184.5 124 186.5Q123.2 188.5 123.1 189.9Q123 191.2 122.6 191.9Q122.2 192.5 122.1 193.5Q122 194.5 121.1 196.5Q120.2 198.5 120.4 198.8Q120.5 199 123.4 198.2Q126.2 197.5 131 194.9Q135.8 192.2 136.6 191Q137.5 189.8 137.5 189.1Q137.5 188.5 137.9 187.8Q138.2 187 137.9 184Q137.5 181 136.6 177.4Q135.8 173.8 135.8 168.5Q135.8 163.2 136.1 162.6Q136.5 162 136.5 161.2Q136.5 160.5 137.4 158.8Q138.2 157 138.9 153.4Q139.5 149.8 140 149Q140.5 148.2 140.4 147.4Q140.2 146.5 141.6 145.4Q143 144.2 144.8 141.6Q146.5 139 147.9 135.9Q149.2 132.8 149.2 132.1Q149.2 131.5 149 131Q148.8 130.5 148.1 130.1Q147.5 129.8 146.5 130.2Q145.5 130.8 144.6 130.8Q143.8 130.8 143.4 131Q143 131.2 142.1 131.1Q141.2 131 140 129.9Q138.8 128.8 138.1 127.5Q137.5 126.2 137.1 126Z","M102.5 163.4Q102.5 155.8 102.1 155.5Q101.8 155.2 100.9 155.4Q100 155.5 95.4 156.9Q90.8 158.2 88.8 158.5Q86.8 158.8 85.2 158.6Q83.8 158.5 83.6 161.4Q83.5 164.2 83.9 167.8Q84.2 171.2 84.8 171.8Q85.2 172.2 86.6 172.9Q88 173.5 89.6 173.8Q91.2 174 93.5 174Q95.8 174 98.5 173.4Q101.2 172.8 101.9 171.9Q102.5 171 102.5 163.4Z","M105.9 155.4Q105 155.5 105 162Q105 168.5 105.2 170.2Q105.5 172 106.6 172.8Q107.8 173.5 109.1 173.5Q110.5 173.5 111.1 173.9Q111.8 174.2 114.4 174.2Q117 174.2 118.6 173.9Q120.2 173.5 121.8 172.6Q123.2 171.8 123.8 169Q124.2 166.2 124.1 162.5Q124 158.8 120.6 158.5Q117.2 158.2 115.9 157.8Q114.5 157.2 113.5 157.2Q112.5 157.2 109.6 156.2Q106.8 155.2 105.9 155.4Z","M85 174.6Q84.8 174.8 84.6 177.1Q84.5 179.5 84.9 180.8Q85.2 182 85.4 184.2Q85.5 186.5 85.9 187.1Q86.2 187.8 86.9 190.6Q87.5 193.5 88.6 196.2Q89.8 199 90.4 199.6Q91 200.2 92.2 200.8Q93.5 201.2 95.2 201.4Q97 201.5 98.2 201.9Q99.5 202.2 100.9 202.1Q102.2 202 102.4 188.9Q102.5 175.8 101.9 175.5Q101.2 175.2 98.6 175.9Q96 176.5 94 176.5Q92 176.5 88.6 175.5Q85.2 174.5 85 174.6Z","M123.1 176.4Q123 174.8 120.5 175.5Q118 176.2 114.5 176.2Q111 176.2 109.6 175.8Q108.2 175.2 106.8 175.2Q105.2 175.2 105.4 188.6Q105.5 202 107.8 202Q110 202 112.5 201.5Q115 201 116.2 200.4Q117.5 199.8 118.9 196.5Q120.2 193.2 120.4 192.1Q120.5 191 120.9 190.4Q121.2 189.8 121.2 188.5Q121.2 187.2 121.8 185.9Q122.2 184.5 122.4 182.1Q122.5 179.8 122.9 178.9Q123.2 178 123.1 176.4Z"],"Tríceps":["M40.4 114Q40.5 113.2 39.2 113.8Q38 114.2 36.4 115.8Q34.8 117.2 34.4 117.4Q34 117.5 33 117.1Q32 116.8 31.4 117.5Q30.8 118.2 29.5 120.6Q28.2 123 26.9 127.9Q25.5 132.8 25.2 138Q25 143.2 24.6 145.5Q24.2 147.8 24.2 150.2Q24.2 152.8 24.8 152.6Q25.2 152.5 25.4 151.9Q25.5 151.2 26.1 150.6Q26.8 150 27.5 148.6Q28.2 147.2 28.5 144.9Q28.8 142.5 29.1 141.9Q29.5 141.2 29.5 140.5Q29.5 139.8 30 138.8Q30.5 137.8 30.5 137.1Q30.5 136.5 31 135.5Q31.5 134.5 31.5 133.6Q31.5 132.8 32 132Q32.5 131.2 32.5 130.5Q32.5 129.8 32.9 129.2Q33.2 128.8 33.4 127.8Q33.5 126.8 34 126Q34.5 125.2 34.6 124.5Q34.8 123.8 37.5 119.2Q40.2 114.8 40.4 114Z","M28.9 159.4Q28.5 159.2 28.2 162.8Q28 166.2 28.1 167Q28.2 167.8 28.8 167.9Q29.2 168 31.1 166.5Q33 165 33.5 164.9Q34 164.8 34.1 164.4Q34.2 164 32.8 163.2Q31.2 162.5 30.4 161.5Q29.5 160.5 29.4 160Q29.2 159.5 28.9 159.4Z"],"Bíceps":["M53.6 106.1Q52.8 104.5 52 104.6Q51.2 104.8 49.1 106.2Q47 107.8 46.5 108.9Q46 110 44.1 112.2Q42.2 114.5 39.8 119Q37.2 123.5 36.2 126Q35.2 128.5 35.2 129Q35.2 129.5 34.8 130.4Q34.2 131.2 34.2 131.8Q34.2 132.2 33.8 133.2Q33.2 134.2 33.2 135Q33.2 135.8 32.2 138.4Q31.2 141 30.8 144.4Q30.2 147.8 29.9 148.8Q29.5 149.8 29.6 153.5Q29.8 157.2 31.1 159.2Q32.5 161.2 33.5 161.2Q34.5 161.2 35 161Q35.5 160.8 37.4 159Q39.2 157.2 42.2 152.2Q45.2 147.2 45.4 146.5Q45.5 145.8 47 142.6Q48.5 139.5 48.5 138.9Q48.5 138.2 49 137.5Q49.5 136.8 49.5 135.9Q49.5 135 50 134.4Q50.5 133.8 50.5 133.1Q50.5 132.5 51.4 130.2Q52.2 128 52.4 125.9Q52.5 123.8 53 122.6Q53.5 121.5 54.4 120.5Q55.2 119.5 55.2 115.1Q55.2 110.8 54.9 109.2Q54.5 107.8 53.6 106.1Z","M168.6 113.4Q167.5 113 167.4 113.5Q167.2 114 168.1 115.2Q169 116.5 171 120.5Q173 124.5 174.1 127.5Q175.2 130.5 175.2 131.1Q175.2 131.8 177.2 138.2Q179.2 144.8 179.4 148.9Q179.5 153 179.9 155.4Q180.2 157.8 180.6 157.9Q181 158 181.2 157.8Q181.5 157.5 181.6 154.9Q181.8 152.2 182.1 151.9Q182.5 151.5 183.2 151.4Q184 151.2 184.1 149.9Q184.2 148.5 183.9 147.5Q183.5 146.5 183.4 143.5Q183.2 140.5 182.9 139.5Q182.5 138.5 182.5 136.8Q182.5 135 182 133.4Q181.5 131.8 181.5 131Q181.5 130.2 181 129.4Q180.5 128.5 180.5 127.6Q180.5 126.8 179 123Q177.5 119.2 176.5 117.9Q175.5 116.5 174.5 116.5Q173.5 116.5 171.6 115.1Q169.8 113.8 168.6 113.4Z","M156.2 105.2Q155.8 105.2 154.8 107.6Q153.8 110 154 116.4Q154.2 122.8 154.8 123.9Q155.2 125 155.2 126.2Q155.2 127.5 155.6 128.1Q156 128.8 156.1 130.1Q156.2 131.5 156.8 132.5Q157.2 133.5 157.2 134.1Q157.2 134.8 160.4 141.6Q163.5 148.5 164.5 150.1Q165.5 151.8 166.9 153.4Q168.2 155 169.4 157Q170.5 159 172.4 160.6Q174.2 162.2 174.4 163.2Q174.5 164.2 175 164.9Q175.5 165.5 176.4 165.8Q177.2 166 178.2 166.9Q179.2 167.8 179.8 167.8Q180.2 167.8 180.5 167.5Q180.8 167.2 180.8 165.4Q180.8 163.5 181.1 162.5Q181.5 161.5 180 159.9Q178.5 158.2 178.5 154.4Q178.5 150.5 178.2 150.1Q178 149.8 177.8 147.5Q177.5 145.2 176 139.5Q174.5 133.8 173 129.8Q171.5 125.8 169.9 122.1Q168.2 118.5 165.6 114.8Q163 111 162.5 109.9Q162 108.8 159.4 107Q156.8 105.2 156.2 105.2Z"],"Antebrazo y agarre":["M170.5 161.8Q170 161.8 169.8 164.2Q169.5 166.8 169.8 167.1Q170 167.5 170.1 170.2Q170.2 173 170.9 173.2Q171.5 173.5 172.8 174.8Q174 176 175.8 178.2Q177.5 180.5 177.9 180.5Q178.2 180.5 178.2 179.8Q178.2 179 178.9 178.1Q179.5 177.2 179.5 176.6Q179.5 176 179.9 175.4Q180.2 174.8 180.2 173.6Q180.2 172.5 179.9 171.5Q179.5 170.5 176.6 167.4Q173.8 164.2 172.4 163Q171 161.8 170.5 161.8Z","M27.5 154.9Q27.2 153 26.6 153Q26 153 25.5 153.9Q25 154.8 23.8 155.1Q22.5 155.5 19.9 159.1Q17.2 162.8 15.4 166.8Q13.5 170.8 12.5 174.2Q11.5 177.8 11.5 180.4Q11.5 183 11 184.2Q10.5 185.5 10.5 196.2Q10.5 207 10.1 207.8Q9.8 208.5 9.6 212.2Q9.5 216 9 217Q8.5 218 8.4 219.2Q8.2 220.5 8.8 220.9Q9.2 221.2 11.4 221.1Q13.5 221 13.6 219.1Q13.8 217.2 14.6 214.4Q15.5 211.5 16.1 207.9Q16.8 204.2 18.4 199.9Q20 195.5 19.9 194.5Q19.8 193.5 22.4 186.9Q25 180.2 25.9 179.2Q26.8 178.2 27.5 178Q28.2 177.8 29.1 177.8Q30 177.8 31.1 178.2Q32.2 178.8 32.6 178.6Q33 178.5 35 176Q37 173.5 37.8 172.9Q38.5 172.2 38.5 170.4Q38.5 168.5 38.9 167.5Q39.2 166.5 39 163.9Q38.8 161.2 38 161.5Q37.2 161.8 35.5 163.8Q33.8 165.8 33.1 165.9Q32.5 166 31.5 167Q30.5 168 29.9 168.4Q29.2 168.8 28.9 168.8Q28.5 168.8 28.1 168.4Q27.8 168 27.8 162.4Q27.8 156.8 27.5 154.9Z","M181.8 172.8Q181.2 172.5 181 172.9Q180.8 173.2 180.4 175.4Q180 177.5 179.4 178.4Q178.8 179.2 178.8 180.6Q178.8 182 182.2 186.4Q185.8 190.8 186.2 191.8Q186.8 192.8 187.4 193.1Q188 193.5 188.1 192.6Q188.2 191.8 185.6 184.9Q183 178 182.9 176.1Q182.8 174.2 182.5 173.6Q182.2 173 181.8 172.8Z","M184.8 155.4Q184.2 155.2 183.8 155.9Q183.2 156.5 182.9 158.5Q182.5 160.5 181.9 162Q181.2 163.5 181.2 166.9Q181.2 170.2 182.1 171.9Q183 173.5 183.2 175.8Q183.5 178 186.1 184.9Q188.8 191.8 188.9 194Q189 196.2 189.5 196.8Q190 197.2 190.6 198.8Q191.2 200.2 191.4 201.6Q191.5 203 192.9 206.5Q194.2 210 194.2 210.8Q194.2 211.5 195.1 213.9Q196 216.2 196.4 218.6Q196.8 221 197.1 221.2Q197.5 221.5 198.9 221.4Q200.2 221.2 200.6 220.9Q201 220.5 200.6 219.2Q200.2 218 200.2 216.8Q200.2 215.5 199.9 214.6Q199.5 213.8 199.4 209.9Q199.2 206 198.9 205.4Q198.5 204.8 198.4 196Q198.2 187.2 197.9 185.8Q197.5 184.2 197.4 181.5Q197.2 178.8 196.4 175.9Q195.5 173 195 172.1Q194.5 171.2 194.5 170.8Q194.5 170.2 193.5 168.1Q192.5 166 189.9 161.8Q187.2 157.5 186.2 156.5Q185.2 155.5 184.8 155.4Z","M37.4 177.2Q37.2 175 36.9 175Q36.5 175 32 180.2Q27.5 185.5 25.8 188.5Q24 191.5 21.9 194.2Q19.8 197 19 198.9Q18.2 200.8 18.1 201.9Q18 203 17.6 203.6Q17.2 204.2 16.6 207.9Q16 211.5 15.1 214.4Q14.2 217.2 14.1 219.5Q14 221.8 14.4 222Q14.8 222.2 15.4 222.2Q16 222.2 16.4 222Q16.8 221.8 17.6 218.8Q18.5 215.8 19 215Q19.5 214.2 19.5 213.6Q19.5 213 20 212.2Q20.5 211.5 21 210Q21.5 208.5 28.5 196.6Q35.5 184.8 36.5 182.1Q37.5 179.5 37.4 177.2Z","M172 174.9Q171.5 174.8 171.5 177.1Q171.5 179.5 172.9 183.1Q174.2 186.8 176.4 190.5Q178.5 194.2 182.8 200.8Q187 207.2 189.1 211.9Q191.2 216.5 192.2 219.4Q193.2 222.2 193.6 222.5Q194 222.8 195.1 222.1Q196.2 221.5 195.9 218.9Q195.5 216.2 195.1 215.6Q194.8 215 194.2 212.5Q193.8 210 192.5 206.9Q191.2 203.8 191 202Q190.8 200.2 190.2 199.1Q189.8 198 186.8 193.4Q183.8 188.8 181.2 185.9Q178.8 183 176.8 180.2Q174.8 177.5 173.6 176.2Q172.5 175 172 174.9Z","M31.4 179.1Q31 178.8 30.4 178.5Q29.8 178.2 28.6 178.4Q27.5 178.5 26.2 179.9Q25 181.2 22.6 187.4Q20.2 193.5 20.4 194Q20.5 194.5 21 194.4Q21.5 194.2 24.2 189.9Q27 185.5 29.1 183.1Q31.2 180.8 31.5 180.1Q31.8 179.5 31.4 179.1Z"],"Cadera":["M70 196.5Q69.5 196.5 69 197.1Q68.5 197.8 68.5 198.8Q68.5 199.8 67.9 200.5Q67.2 201.2 67.2 202.1Q67.2 203 66.8 203.6Q66.2 204.2 66.2 204.9Q66.2 205.5 65.8 206.5Q65.2 207.5 65.2 208.4Q65.2 209.2 67.4 210Q69.5 210.8 72 213.2Q74.5 215.8 76.2 219.1Q78 222.5 79.1 225.9Q80.2 229.2 80.8 229.9Q81.2 230.5 81.5 230.5Q81.8 230.5 81.9 230Q82 229.5 82.4 229.2Q82.8 229 83.5 230.2Q84.2 231.5 84.9 232Q85.5 232.5 87 234.8Q88.5 237 88.5 237.4Q88.5 237.8 89.1 238.6Q89.8 239.5 89.8 240.1Q89.8 240.8 90.1 241.6Q90.5 242.5 91.2 243Q92 243.5 92.2 245Q92.5 246.5 93.2 247Q94 247.5 94.9 249.8Q95.8 252 96.1 252.1Q96.5 252.2 97 251.2Q97.5 250.2 97.5 248.9Q97.5 247.5 98 245.5Q98.5 243.5 98.6 240.6Q98.8 237.8 96.9 235.8Q95 233.8 93.4 229.8Q91.8 225.8 90.6 223.6Q89.5 221.5 84 212.5Q78.5 203.5 76.1 201.1Q73.8 198.8 72.1 197.6Q70.5 196.5 70 196.5Z","M127.5 200.6Q127.5 199.8 127.1 199.5Q126.8 199.2 122.2 201.2Q117.8 203.2 116.5 203.2Q115.2 203.2 114.6 203.6Q114 204 107.2 204.2Q100.5 204.5 97.9 204.2Q95.2 204 91.5 203Q87.8 202 84.6 200.8Q81.5 199.5 80.9 199.6Q80.2 199.8 80.1 201Q80 202.2 86.5 213Q93 223.8 94.6 227.8Q96.2 231.8 97 233Q97.8 234.2 99.2 235.4Q100.8 236.5 101.9 236.9Q103 237.2 103.9 237.2Q104.8 237.2 106.6 236.5Q108.5 235.8 109.6 234.4Q110.8 233 112.8 228.2Q114.8 223.5 119.6 215.8Q124.5 208 126 204.8Q127.5 201.5 127.5 200.6Z","M139.2 197.4Q138 195 137.4 195.4Q136.8 195.8 134.4 198.8Q132 201.8 131.5 201.9Q131 202 130.5 201.8Q130 201.5 129.6 201.8Q129.2 202 128.8 203.6Q128.2 205.2 122.9 214Q117.5 222.8 115.9 226.1Q114.2 229.5 114.1 230.5Q114 231.5 112.9 233.2Q111.8 235 110.4 236.4Q109 237.8 109.2 238.4Q109.5 239 109.4 241.4Q109.2 243.8 109.6 245.2Q110 246.8 110.1 249.1Q110.2 251.5 110.6 252.5Q111 253.5 111.5 253.5Q112 253.5 112.5 253.1Q113 252.8 113 251.5Q113 250.2 113.5 249.6Q114 249 114 248.5Q114 248 115 246.9Q116 245.8 116.4 245Q116.8 244.2 116.8 243.6Q116.8 243 117.8 240.9Q118.8 238.8 120.1 236.5Q121.5 234.2 123.2 232Q125 229.8 125.6 230Q126.2 230.2 126.2 232Q126.2 233.8 126.8 233.8Q127.2 233.8 128.5 228.6Q129.8 223.5 132.1 219Q134.5 214.5 136.1 212.9Q137.8 211.2 138.4 211Q139 210.8 139.6 210.1Q140.2 209.5 141.4 209.5Q142.5 209.5 142.9 209.2Q143.2 209 142.9 208.2Q142.5 207.5 142.5 206.6Q142.5 205.8 142 205Q141.5 204.2 141.5 203.4Q141.5 202.5 141 201.6Q140.5 200.8 140.5 200.2Q140.5 199.8 139.2 197.4Z"],"Cuádriceps":["M143.1 212.1Q141.8 211.2 141.1 211.5Q140.5 211.8 138.5 213.4Q136.5 215 135.1 217.1Q133.8 219.2 133.6 220Q133.5 220.8 132.4 222.9Q131.2 225 130.2 229.1Q129.2 233.2 128.8 234.2Q128.2 235.2 127.8 237.8Q127.2 240.2 127.2 242.4Q127.2 244.5 127.5 245.5Q127.8 246.5 128.4 247.5Q129 248.5 130.6 248.1Q132.2 247.8 134.2 248.6Q136.2 249.5 138 249.8Q139.8 250 140.2 249.5Q140.8 249 140.9 247.5Q141 246 141.6 245.4Q142.2 244.8 143 243Q143.8 241.2 144.9 240.2Q146 239.2 147.9 239Q149.8 238.8 149.6 236.6Q149.5 234.5 149.9 233.6Q150.2 232.8 150.2 230.8Q150.2 228.8 149.9 227.9Q149.5 227 149.5 226.2Q149.5 225.5 148.5 223Q147.5 220.5 147.5 219.9Q147.5 219.2 146 216.1Q144.5 213 143.1 212.1Z","M69.5 213.2Q67.5 211.8 66.8 211.8Q66 211.8 65.4 212.1Q64.8 212.5 63.5 214.5Q62.2 216.5 62.2 217.4Q62.2 218.2 61.8 218.9Q61.2 219.5 60.2 222.4Q59.2 225.2 58.6 228.5Q58 231.8 57.2 233.2Q56.5 234.8 57 235.5Q57.5 236.2 58.2 246.5Q59 256.8 59.4 257.4Q59.8 258 60.1 260Q60.5 262 60.8 262Q61 262 61.4 261.5Q61.8 261 62.2 259.8Q62.8 258.5 65.6 256.2Q68.5 254 69.6 251.1Q70.8 248.2 72.2 246.6Q73.8 245 74.5 243.8Q75.2 242.5 75.8 242.1Q76.2 241.8 77.4 241.9Q78.5 242 79 241.8Q79.5 241.5 80 240.4Q80.5 239.2 80.5 238.4Q80.5 237.5 79.5 234.4Q78.5 231.2 78.5 230.5Q78.5 229.8 78 228.8Q77.5 227.8 77.5 226.9Q77.5 226 76.9 225Q76.2 224 75.9 222.8Q75.5 221.5 73.5 218.1Q71.5 214.8 69.5 213.2Z","M81.1 242.8Q80.8 241.5 80.5 241.5Q80.2 241.5 79.6 242.2Q79 243 77.8 242.6Q76.5 242.2 75.6 243Q74.8 243.8 74.4 244.6Q74 245.5 72.5 247.1Q71 248.8 70.9 249.6Q70.8 250.5 70 252.1Q69.2 253.8 66.6 255.9Q64 258 63.2 259Q62.5 260 62.1 261Q61.8 262 61.1 262.2Q60.5 262.5 60.1 262.1Q59.8 261.8 59.5 259.9Q59.2 258 58.9 257.4Q58.5 256.8 57.8 247.8Q57 238.8 56.6 238.6Q56.2 238.5 55.9 239.2Q55.5 240 55.5 241.5Q55.5 243 55 244Q54.5 245 54.5 247.2Q54.5 249.5 54 250.8Q53.5 252 53.2 255.6Q53 259.2 52.8 259.8Q52.5 260.2 52.5 270.6Q52.5 281 53.4 286.9Q54.2 292.8 54.8 293.9Q55.2 295 55.2 296.1Q55.2 297.2 55.8 298.1Q56.2 299 56.2 299.9Q56.2 300.8 56.8 301.9Q57.2 303 57.2 304Q57.2 305 57.9 306.9Q58.5 308.8 59.4 308.2Q60.2 307.8 62.2 305Q64.2 302.2 65.5 299.8Q66.8 297.2 67 295.6Q67.2 294 67.6 293.8Q68 293.5 69 293.9Q70 294.2 70.2 292.6Q70.5 291 71.6 288.8Q72.8 286.5 73.1 285Q73.5 283.5 74 282.9Q74.5 282.2 74.6 281.2Q74.8 280.2 75.6 278.8Q76.5 277.2 77.1 274.9Q77.8 272.5 78.6 270.6Q79.5 268.8 79.6 267.6Q79.8 266.5 80.2 265.9Q80.8 265.2 80.8 264.1Q80.8 263 81.2 262.2Q81.8 261.5 81.8 260.8Q81.8 260 82.1 259.4Q82.5 258.8 82.5 255.9Q82.5 253 82 251.1Q81.5 249.2 81.5 246.6Q81.5 244 81.1 242.8Z","M151.8 234.8Q151 233.5 150.8 233.5Q150.5 233.5 150.2 234Q150 234.5 150.1 236.8Q150.2 239 149.9 239.4Q149.5 239.8 147.8 239.8Q146 239.8 145.1 240.5Q144.2 241.2 143.5 243Q142.8 244.8 142.2 245.2Q141.8 245.8 141.8 246.6Q141.8 247.5 141 248.9Q140.2 250.2 139.8 250.5Q139.2 250.8 137.8 250.4Q136.2 250 134.2 249.1Q132.2 248.2 130.5 248.8Q128.8 249.2 128.2 248.6Q127.8 248 127.4 248Q127 248 126.6 249.5Q126.2 251 126.2 256Q126.2 261 127.1 263.2Q128 265.5 128 266.1Q128 266.8 128.5 267.5Q129 268.2 129.4 270.2Q129.8 272.2 130.2 272.8Q130.8 273.2 131.4 275Q132 276.8 132.5 277.4Q133 278 133 278.8Q133 279.5 133.5 280.1Q134 280.8 134.1 281.5Q134.2 282.2 135.1 284Q136 285.8 136.4 287.5Q136.8 289.2 137.4 289.9Q138 290.5 138 291.1Q138 291.8 138.8 292.8Q139.5 293.8 140.4 294.2Q141.2 294.8 141.5 296.4Q141.8 298 142.2 298.5Q142.8 299 143.6 300.9Q144.5 302.8 146.9 305.4Q149.2 308 149.6 307.9Q150 307.8 150.6 304.4Q151.2 301 151.8 300Q152.2 299 152.2 297.9Q152.2 296.8 152.9 295.5Q153.5 294.2 153.5 292.8Q153.5 291.2 154 290.6Q154.5 290 154.5 288.9Q154.5 287.8 155 286.4Q155.5 285 155.5 281.1Q155.5 277.2 156 276.6Q156.5 276 156.6 275.2Q156.8 274.5 156.6 267.8Q156.5 261 156.1 259.1Q155.8 257.2 155.6 254.5Q155.5 251.8 154.5 245.9Q153.5 240 153.1 239.2Q152.8 238.5 152.6 237.2Q152.5 236 151.8 234.8Z","M90.2 280.6Q89.8 280.2 82.6 280.2Q75.5 280.2 75.2 281.4Q75 282.5 74.5 283.1Q74 283.8 74 284.2Q74 284.8 72.8 287.4Q71.5 290 71.4 291.6Q71.2 293.2 70.8 294.2Q70.2 295.2 70.2 297Q70.2 298.8 72.2 304.6Q74.2 310.5 75 311.9Q75.8 313.2 76.2 313.5Q76.8 313.8 78 312.9Q79.2 312 80.9 309.9Q82.5 307.8 83.5 305.2Q84.5 302.8 85.1 298.4Q85.8 294 87.9 289.6Q90 285.2 90 284.4Q90 283.5 90.4 282.2Q90.8 281 90.2 280.6Z","M119.8 280.2Q118 280.2 117.8 280.5Q117.5 280.8 117.5 281.2Q117.5 281.8 118 282.6Q118.5 283.5 118.5 284.6Q118.5 285.8 119.5 287.8Q120.5 289.8 120.5 290.8Q120.5 291.8 120.8 292.4Q121 293 121.9 294.1Q122.8 295.2 122.8 296.4Q122.8 297.5 123 299Q123.2 300.5 123.8 301.6Q124.2 302.8 124.2 303.6Q124.2 304.5 125.9 307.2Q127.5 310 129.2 311.4Q131 312.8 131.6 312.9Q132.2 313 132.9 312.5Q133.5 312 135.4 307.6Q137.2 303.2 137.5 301.4Q137.8 299.5 138.5 297.4Q139.2 295.2 139.2 294.6Q139.2 294 138.4 293Q137.5 292 137.5 291.4Q137.5 290.8 136.9 290Q136.2 289.2 136 287.9Q135.8 286.5 134.4 283.5Q133 280.5 132.2 280.2Q131.5 280 127.6 280.1Q123.8 280.2 123.4 280.6Q123 281 123 281.5Q123 282 122.6 282.2Q122.2 282.5 122 282.2Q121.8 282 121.6 281.1Q121.5 280.2 119.8 280.2Z","M68.8 300.2Q68.2 299.5 67.9 299.6Q67.5 299.8 64.8 304Q62 308.2 60.1 310.4Q58.2 312.5 58.2 313.8Q58.2 315 57.9 316.1Q57.5 317.2 57.5 319.6Q57.5 322 57 323Q56.5 324 56.5 327Q56.5 330 55 332.1Q53.5 334.2 53.9 334.8Q54.2 335.2 55.6 334.9Q57 334.5 62.1 334.6Q67.2 334.8 67.8 334.5Q68.2 334.2 69.1 334.6Q70 335 70.6 335Q71.2 335 72.2 334Q73.2 333 74.2 331.4Q75.2 329.8 77.4 325.1Q79.5 320.5 80.5 316.5Q81.5 312.5 81.1 312.2Q80.8 312 80.1 312.1Q79.5 312.2 78.5 313.2Q77.5 314.2 77 315.1Q76.5 316 76 316Q75.5 316 74.5 314.9Q73.5 313.8 73.5 313.4Q73.5 313 72.1 310.6Q70.8 308.2 70 304.6Q69.2 301 68.8 300.2Z","M140.8 299Q140.2 298.8 139.4 302.6Q138.5 306.5 137.9 307.4Q137.2 308.2 136.6 310Q136 311.8 135.1 313Q134.2 314.2 134.2 314.8Q134.2 315.2 133.8 315.8Q133.2 316.2 132.8 316.1Q132.2 316 130.9 314.8Q129.5 313.5 129.5 313Q129.5 312.5 128.9 311.8Q128.2 311 127.6 310.6Q127 310.2 126.6 310.4Q126.2 310.5 126.4 311.6Q126.5 312.8 126.9 313.2Q127.2 313.8 127.2 315Q127.2 316.2 128.2 319.4Q129.2 322.5 130.9 325.8Q132.5 329 134.4 332Q136.2 335 137.2 334.8Q138.2 334.5 146.2 334.5Q154.2 334.5 154.2 334Q154.2 333.5 153.9 333.1Q153.5 332.8 152.9 331.2Q152.2 329.8 152.2 328.2Q152.2 326.8 151.6 324.2Q151 321.8 150.6 317.1Q150.2 312.5 146.9 308.4Q143.5 304.2 142.4 302.1Q141.2 300 141.2 299.6Q141.2 299.2 140.8 299Z"],"Aductores":["M83.2 260.5Q83 260.2 82.6 260.4Q82.2 260.5 82.2 261.1Q82.2 261.8 81.8 262.5Q81.2 263.2 81.2 264.4Q81.2 265.5 80.8 266.1Q80.2 266.8 80.1 267.9Q80 269 79.1 270.8Q78.2 272.5 78.1 273.6Q78 274.8 77.5 275.5Q77 276.2 76.9 277.5Q76.8 278.8 77.5 279.2Q78.2 279.8 81.5 279.6Q84.8 279.5 84.9 279.2Q85 279 84.8 274.5Q84.5 270 84 267.6Q83.5 265.2 83.5 263Q83.5 260.8 83.2 260.5Z","M83 230.5Q82.8 230.5 82.6 232.2Q82.5 234 82.2 234.4Q82 234.8 82 236.2Q82 237.8 82.5 240.4Q83 243 83.1 245.9Q83.2 248.8 83.8 250.8Q84.2 252.8 84.4 256.4Q84.5 260 84.8 260.8Q85 261.5 85.5 266.5Q86 271.5 86 275.2Q86 279 86.2 279.2Q86.5 279.5 88.5 279.6Q90.5 279.8 91 279.2Q91.5 278.8 91.6 277.6Q91.8 276.5 92.2 275.5Q92.8 274.5 92.8 273.8Q92.8 273 93.2 271.8Q93.8 270.5 93.8 269.1Q93.8 267.8 94.1 267.1Q94.5 266.5 94.6 264.8Q94.8 263 95.1 262.2Q95.5 261.5 95.8 257.5Q96 253.5 95.6 253Q95.2 252.5 94.9 251Q94.5 249.5 93.1 247.9Q91.8 246.2 91.8 245.4Q91.8 244.5 91 243.9Q90.2 243.2 89.1 240.2Q88 237.2 86.4 234.8Q84.8 232.2 84 231.4Q83.2 230.5 83 230.5Z","M125.6 233Q125.5 231 125 231.1Q124.5 231.2 121.9 235Q119.2 238.8 117.6 243.2Q116 247.8 115.2 248.8Q114.5 249.8 114.5 250.4Q114.5 251 113.9 252.1Q113.2 253.2 112.5 253.9Q111.8 254.5 111.6 256.5Q111.5 258.5 111.9 259.8Q112.2 261 112.2 262.2Q112.2 263.5 112.8 264.8Q113.2 266 113.2 267.1Q113.2 268.2 114.2 271Q115.2 273.8 115.2 274.5Q115.2 275.2 115.8 276Q116.2 276.8 116.2 277.8Q116.2 278.8 116.8 279.2Q117.2 279.8 119.2 279.6Q121.2 279.5 121.5 279.2Q121.8 279 121.9 276.5Q122 274 122.5 273.2Q123 272.5 123.2 272.8Q123.5 273 123.5 276.2Q123.5 279.5 126.5 279.6Q129.5 279.8 130.8 279.2Q132 278.8 132 278.1Q132 277.5 131.5 276.1Q131 274.8 130.1 273.6Q129.2 272.5 128.9 270.4Q128.5 268.2 128 267.5Q127.5 266.8 127.5 266.1Q127.5 265.5 127 264.6Q126.5 263.8 126.1 261.8Q125.8 259.8 125.1 259.6Q124.5 259.5 124.1 259Q123.8 258.5 124.6 252Q125.5 245.5 125.5 243.5Q125.5 241.5 126 239Q126.5 236.5 126.1 235.8Q125.8 235 125.6 233Z"],"Gemelos y tobillo":["M54.4 337.6Q53.5 335.5 53.1 335.5Q52.8 335.5 52.1 336.2Q51.5 337 49 341.9Q46.5 346.8 45.9 349Q45.2 351.2 44.8 352.1Q44.2 353 44.2 353.9Q44.2 354.8 43.4 357.8Q42.5 360.8 42.5 367.1Q42.5 373.5 43 374.6Q43.5 375.8 43.5 378.4Q43.5 381 44 382Q44.5 383 44.5 383.5Q44.5 384 44.9 384.2Q45.2 384.5 45.8 384.4Q46.2 384.2 47.1 383.4Q48 382.5 49.6 379.1Q51.2 375.8 51.2 375Q51.2 374.2 52.2 371.6Q53.2 369 54.2 368.2Q55.2 367.5 55 366.5Q54.8 365.5 55.1 363.6Q55.5 361.8 55.5 359.5Q55.5 357.2 55.9 356.2Q56.2 355.2 56.2 351.2Q56.2 347.2 55.8 346.1Q55.2 345 55.2 342.4Q55.2 339.8 54.4 337.6Z","M69.5 335.5Q68.8 335 67.6 335.2Q66.5 335.5 61.9 335.2Q57.2 335 56.8 335.4Q56.2 335.8 56.2 336.4Q56.2 337 56.9 338.5Q57.5 340 57.9 344Q58.2 348 58.1 352.1Q58 356.2 57.6 358.1Q57.2 360 57.2 361.4Q57.2 362.8 56.9 363.4Q56.5 364 56.4 365.4Q56.2 366.8 55.6 368Q55 369.2 54.2 369.8Q53.5 370.2 52.9 371.8Q52.2 373.2 52.8 374.1Q53.2 375 52.9 375.5Q52.5 376 51.9 376.2Q51.2 376.5 50.9 378.1Q50.5 379.8 49.6 380.8Q48.8 381.8 48.8 382.9Q48.8 384 47.9 384.9Q47 385.8 46.1 385.5Q45.2 385.2 44.9 385.4Q44.5 385.5 44.9 389.4Q45.2 393.2 46.6 402.2Q48 411.2 48.2 416Q48.5 420.8 49 420.9Q49.5 421 50 420.8Q50.5 420.5 51.8 419Q53 417.5 53.2 416.8Q53.5 416 53.6 412.8Q53.8 409.5 54.1 408.1Q54.5 406.8 54.6 404.2Q54.8 401.8 55 401.5Q55.2 401.2 55.5 401.5Q55.8 401.8 55.5 410.5Q55.2 419.2 56.8 421.2Q58.2 423.2 58.8 422.9Q59.2 422.5 59.4 419Q59.5 415.5 60 413.6Q60.5 411.8 60.5 410.9Q60.5 410 61 409Q61.5 408 61.5 407.1Q61.5 406.2 62 405.2Q62.5 404.2 62.5 403.5Q62.5 402.8 63 401.8Q63.5 400.8 63.5 400.1Q63.5 399.5 65 395Q66.5 390.5 66.5 389.4Q66.5 388.2 65.5 386.5Q64.5 384.8 63.5 380.9Q62.5 377 62.1 374.9Q61.8 372.8 61.8 368.8Q61.8 364.8 61.4 364Q61 363.2 61 361.8Q61 360.2 61.2 359.6Q61.5 359 61.6 357.1Q61.8 355.2 62.6 352.1Q63.5 349 64 348Q64.5 347 64.5 346.4Q64.5 345.8 64.9 345.1Q65.2 344.5 65.2 343.6Q65.2 342.8 66.2 341.8Q67.2 340.8 68.8 338.4Q70.2 336 69.5 335.5Z","M74 337.9Q73.5 336.2 73 336.4Q72.5 336.5 71.5 337.8Q70.5 339 68.4 342.8Q66.2 346.5 64.8 351.8Q63.2 357 63.1 360.8Q63 364.5 63.2 368.6Q63.5 372.8 63.9 373.5Q64.2 374.2 64.2 375.4Q64.2 376.5 64.8 377.9Q65.2 379.2 65.4 380.6Q65.5 382 66.4 383.9Q67.2 385.8 67.8 385.8Q68.2 385.8 69.6 383.6Q71 381.5 72.6 377.8Q74.2 374 75.2 370.5Q76.2 367 76.2 358.5Q76.2 350 75.9 349.2Q75.5 348.5 75 344Q74.5 339.5 74 337.9Z","M135.4 337.8Q134.5 337.2 134 338.1Q133.5 339 133.2 342Q133 345 132.8 345.5Q132.5 346 132.5 347.8Q132.5 349.5 132 350.8Q131.5 352 131.5 358Q131.5 364 131.9 365Q132.2 366 132.2 366.9Q132.2 367.8 132.8 368.6Q133.2 369.5 133.2 370.4Q133.2 371.2 133.8 372Q134.2 372.8 134.2 373.5Q134.2 374.2 134.8 375.1Q135.2 376 135.2 376.5Q135.2 377 137.4 381.2Q139.5 385.5 140.1 386.2Q140.8 387 141 387Q141.2 387 141.5 386.4Q141.8 385.8 142.4 385.4Q143 385 143 384Q143 383 143.5 382.6Q144 382.2 143.9 381Q143.8 379.8 144 379Q144.2 378.2 144.8 377.8Q145.2 377.2 145.1 376.6Q145 376 145.6 374.5Q146.2 373 146 372.1Q145.8 371.2 145.9 364.1Q146 357 145.4 356.1Q144.8 355.2 144 352.5Q143.2 349.8 141.8 346.8Q140.2 343.8 138.2 341Q136.2 338.2 135.4 337.8Z","M145.8 335.1Q138.2 335 137.6 335.5Q137 336 139.5 339.6Q142 343.2 141.8 344.1Q141.5 345 142.5 345.8Q143.5 346.5 144.4 348Q145.2 349.5 145.8 351Q146.2 352.5 146.4 354.8Q146.5 357 146.9 357.6Q147.2 358.2 147.2 365.1Q147.2 372 146.8 372.9Q146.2 373.8 145.8 377.5Q145.2 381.2 144.1 384Q143 386.8 142.2 387.5Q141.5 388.2 141.5 389.2Q141.5 390.2 143.9 397.9Q146.2 405.5 146.2 406.1Q146.2 406.8 147.2 410.1Q148.2 413.5 148.2 414.8Q148.2 416 148.8 417.8Q149.2 419.5 149.2 421.4Q149.2 423.2 149.6 423.4Q150 423.5 150.8 422.8Q151.5 422 152.2 420.5Q153 419 153 415.8Q153 412.5 152.8 410.5Q152.5 408.5 152.5 406.8Q152.5 405 152.8 404.8Q153 404.5 153.5 405.1Q154 405.8 154.1 408.8Q154.2 411.8 154.8 413.2Q155.2 414.8 155.5 416.6Q155.8 418.5 156.9 419.8Q158 421 158.6 421Q159.2 421 159.2 417.4Q159.2 413.8 159.8 412.9Q160.2 412 160.5 407.6Q160.8 403.2 161.1 402.8Q161.5 402.2 161.5 399.6Q161.5 397 162 396Q162.5 395 163 391.5Q163.5 388 161.4 385.6Q159.2 383.2 159.2 382.4Q159.2 381.5 158.5 381Q157.8 380.5 157.8 380.1Q157.8 379.8 157.1 378.9Q156.5 378 155.5 373Q154.5 368 153.6 367.2Q152.8 366.5 152.8 365.8Q152.8 365 153 364.6Q153.2 364.2 152.5 363.4Q151.8 362.5 151.8 361.6Q151.8 360.8 152.2 359.9Q152.8 359 152.4 358.4Q152 357.8 152 356Q152 354.2 151.4 353.8Q150.8 353.2 150.6 347.2Q150.5 341.2 151.1 339.1Q151.8 337 152.8 336.4Q153.8 335.8 153.5 335.5Q153.2 335.2 145.8 335.1Z","M154.9 335.2Q154.5 335.2 154 336.4Q153.5 337.5 153.5 339.2Q153.5 341 153 342Q152.5 343 152.5 350.4Q152.5 357.8 152.9 358.4Q153.2 359 153.4 361.4Q153.5 363.8 154 364.6Q154.5 365.5 154.5 366.2Q154.5 367 155.4 370.5Q156.2 374 157.8 376.9Q159.2 379.8 159.5 381.4Q159.8 383 161 384.6Q162.2 386.2 162.8 386.4Q163.2 386.5 163.8 385.1Q164.2 383.8 164.2 381.8Q164.2 379.8 164.8 378.8Q165.2 377.8 165.2 368.8Q165.2 359.8 164.9 358.9Q164.5 358 164.5 357.1Q164.5 356.2 164 355.5Q163.5 354.8 163.5 353.6Q163.5 352.5 163 351.6Q162.5 350.8 162.5 350.2Q162.5 349.8 162 349.1Q161.5 348.5 161.5 347.9Q161.5 347.2 158.9 341.9Q156.2 336.5 155.8 335.9Q155.2 335.2 154.9 335.2Z"]},"lines":[],"knees":[]},"back":{"w":218,"h":460,"groups":{"_":["M102.4 7.2Q100.5 8 98.8 9.1Q97 10.2 96.1 11.1Q95.2 12 94.5 13.1Q93.8 14.2 92.6 16.9Q91.5 19.5 91.1 21.6Q90.8 23.8 91 28.8Q91.2 33.8 90.6 34.2Q90 34.8 89.2 33.9Q88.5 33 88.1 33.2Q87.8 33.5 88.1 34.8Q88.5 36 88.5 37.1Q88.5 38.2 89.1 39.9Q89.8 41.5 90 41.8Q90.2 42 91.2 41.9Q92.2 41.8 92.8 42.2Q93.2 42.8 94.2 46.4Q95.2 50 95.8 50Q96.2 50 99.6 48.2Q103 46.5 108.2 46.4Q113.5 46.2 115.1 46.6Q116.8 47 119.8 48.8Q122.8 50.5 124 46.6Q125.2 42.8 125.9 42.2Q126.5 41.8 127.1 41.8Q127.8 41.8 128 41.4Q128.2 41 129 37.8Q129.8 34.5 129.6 34Q129.5 33.5 128.6 33.8Q127.8 34 127.2 33.5Q126.8 33 127.1 29.9Q127.5 26.8 127.4 24.2Q127.2 21.8 126.8 19.9Q126.2 18 125.2 15.9Q124.2 13.8 122.2 11.6Q120.2 9.5 118.4 8.5Q116.5 7.5 115 7Q113.5 6.5 108.9 6.5Q104.2 6.5 102.4 7.2Z","M21 248.5Q20.8 248.5 20.8 249.4Q20.8 250.2 21.4 251.6Q22 253 22.1 252.1Q22.2 251.2 21.8 249.9Q21.2 248.5 21 248.5Z","M12.4 225.9Q9.5 225 9.1 225.4Q8.8 225.8 8.6 231.1Q8.5 236.5 8 238.5Q7.5 240.5 7.5 241.8Q7.5 243 7 245.6Q6.5 248.2 7.5 250.8Q8.5 253.2 8.5 254.1Q8.5 255 8.9 255.8Q9.2 256.5 9.4 257.6Q9.5 258.8 10.1 260.1Q10.8 261.5 12.5 263.4Q14.2 265.2 15.9 266.5Q17.5 267.8 18.2 267.9Q19 268 18.8 266.9Q18.5 265.8 15.9 261.1Q13.2 256.5 13.1 253.6Q13 250.8 13.2 249.4Q13.5 248 14.9 245.4Q16.2 242.8 17 242.8Q17.8 242.8 19 244.5Q20.2 246.2 20.6 246.4Q21 246.5 21.4 243.2Q21.8 240 21.5 238.4Q21.2 236.8 19.4 233.8Q17.5 230.8 17 229.2Q16.5 227.8 15.9 227.2Q15.2 226.8 12.4 225.9Z","M197.8 250.2Q198 248.2 197.8 248.2Q197.5 248.2 197.5 248.9Q197.5 249.5 197 250.4Q196.5 251.2 196.5 252.1Q196.5 253 197 252.6Q197.5 252.2 197.8 250.2Z","M209.5 225.4Q209.2 225.2 206 226.1Q202.8 227 202 228.9Q201.2 230.8 200.5 231.6Q199.8 232.5 198.6 234.5Q197.5 236.5 197.5 241.8Q197.5 247 197.9 247.1Q198.2 247.2 199.4 245.2Q200.5 243.2 201.4 242.8Q202.2 242.2 202.8 242.8Q203.2 243.2 203.9 244.5Q204.5 245.8 205.2 248.6Q206 251.5 206 253.2Q206 255 205.6 256.5Q205.2 258 202.9 262Q200.5 266 200.5 266.9Q200.5 267.8 200.9 267.8Q201.2 267.8 202.4 267Q203.5 266.2 205.6 264.2Q207.8 262.2 208.5 260.9Q209.2 259.5 209.9 256.9Q210.5 254.2 210.9 253.6Q211.2 253 211.6 251.1Q212 249.2 212 247.8Q212 246.2 211.8 245.9Q211.5 245.5 211.4 243.4Q211.2 241.2 210.8 239.5Q210.2 237.8 210 231.6Q209.8 225.5 209.5 225.4Z","M52.2 428.5Q52.2 426.2 50.6 426.6Q49 427 48.1 428.2Q47.2 429.5 47 430.6Q46.8 431.8 47.1 432.4Q47.5 433 47.6 434.6Q47.8 436.2 48.5 436Q49.2 435.8 50.4 434.2Q51.5 432.8 51.9 431.8Q52.2 430.8 52.2 428.5Z","M169.8 424.6Q169.2 424.5 169.1 425.4Q169 426.2 169.2 428.1Q169.5 430 170.5 431.9Q171.5 433.8 172.4 434.6Q173.2 435.5 173.5 435.5Q173.8 435.5 174 435.2Q174.2 435 174.1 432.1Q174 429.2 173.2 427.9Q172.5 426.5 171.4 425.6Q170.2 424.8 169.8 424.6Z","M59.1 425.4Q57 422.8 56.5 422.6Q56 422.5 55.8 422.9Q55.5 423.2 55.4 425.5Q55.2 427.8 54.9 428.4Q54.5 429 54.4 430.4Q54.2 431.8 52.8 434.2Q51.2 436.8 50 438Q48.8 439.2 47.5 439.2Q46.2 439.2 45.4 440.8Q44.5 442.2 42.9 444.1Q41.2 446 38.1 448.8Q35 451.5 35 452Q35 452.5 36.1 452.8Q37.2 453 42.1 452.8Q47 452.5 48.8 453.2Q50.5 454 54.9 454.1Q59.2 454.2 60.8 453.9Q62.2 453.5 63 452.9Q63.8 452.2 64 451.8Q64.2 451.2 64.2 450.1Q64.2 449 62.8 445.1Q61.2 441.2 60.8 438.1Q60.2 435 61 434.5Q61.8 434 62 433.4Q62.2 432.8 62.2 431.4Q62.2 430 61.8 429Q61.2 428 59.1 425.4Z","M163.2 425Q162 426 161.2 427.2Q160.5 428.5 160.5 431.2Q160.5 434 160.9 434.5Q161.2 435 161.5 435Q161.8 435 162.9 433.9Q164 432.8 164.4 432.8Q164.8 432.8 164.9 433.2Q165 433.8 163.6 436.1Q162.2 438.5 161.4 441.5Q160.5 444.5 159.6 446.5Q158.8 448.5 158.6 449.9Q158.5 451.2 158.8 451.9Q159 452.5 160.2 453.2Q161.5 454 163.5 454.1Q165.5 454.2 169 454.1Q172.5 454 173.8 453.4Q175 452.8 175.9 452.6Q176.8 452.5 179 452.8Q181.2 453 183.5 452.9Q185.8 452.8 186 452.5Q186.2 452.2 186.1 451.8Q186 451.2 182.2 448.1Q178.5 445 177.4 443.2Q176.2 441.5 172.8 437.6Q169.2 433.8 168.8 432.8Q168.2 431.8 168.6 430.2Q169 428.8 167.8 427.5Q166.5 426.2 166.1 425.1Q165.8 424 165.1 424Q164.5 424 163.2 425Z","M157.8 131.8Q158.2 129.8 157.8 129.8Q157.2 129.8 156.6 130.1Q156 130.5 155.5 132.4Q155 134.2 154.5 135.1Q154 136 154.1 136.2Q154.2 136.5 154.6 136.5Q155 136.5 155.5 135.5Q156 134.5 156.6 134.1Q157.2 133.8 157.8 131.8Z"],"Trapecios":["M112.8 48.6Q111 48.8 110.9 53.9Q110.8 59 111.2 59.1Q111.8 59.2 112.5 58.6Q113.2 58 114.1 58.1Q115 58.2 115.6 57.9Q116.2 57.5 117.6 57.5Q119 57.5 120 58.2Q121 59 121 59.5Q121 60 121.6 61.1Q122.2 62.2 123.1 62.2Q124 62.2 124.1 61.9Q124.2 61.5 123.4 59.5Q122.5 57.5 122.5 55.9Q122.5 54.2 122.2 53.5Q122 52.8 120.8 51.5Q119.5 50.2 118.2 49.8Q117 49.2 116.4 49.2Q115.8 49.2 115.1 48.9Q114.5 48.5 112.8 48.6Z","M108.2 54.1Q108 49 107.6 48.8Q107.2 48.5 105 48.5Q102.8 48.5 100.1 49.9Q97.5 51.2 96.8 52Q96 52.8 95.6 55.6Q95.2 58.5 94.4 60.1Q93.5 61.8 92.1 62.9Q90.8 64 84.1 67Q77.5 70 77 71Q76.5 72 76.8 72.8Q77 73.5 77.4 73.8Q77.8 74 78.5 73.5Q79.2 73 82.8 71.9Q86.2 70.8 87.5 71.2Q88.8 71.8 95.4 71.8Q102 71.8 103.1 72.9Q104.2 74 105.9 77.4Q107.5 80.8 109.1 81.2Q110.8 81.8 111 81.5Q111.2 81.2 111.8 77Q112.2 72.8 111.5 70.9Q110.8 69 109.9 68.8Q109 68.5 108.6 67.8Q108.2 67 108.4 63.1Q108.5 59.2 108.2 54.1Z","M78.8 73.9Q78.2 74.2 78 74.8Q77.8 75.2 78 75.6Q78.2 76 78.1 77.2Q78 78.5 78.2 78.9Q78.5 79.2 80.9 79.6Q83.2 80 84 80.5Q84.8 81 85.5 81Q86.2 81 88.6 82Q91 83 93.1 83.4Q95.2 83.8 96.6 84.9Q98 86 98.5 86.8Q99 87.5 98.9 88.1Q98.8 88.8 99.8 91.2Q100.8 93.8 101.4 97.5Q102 101.2 102.4 101.5Q102.8 101.8 103.5 100.1Q104.2 98.5 105.8 97.4Q107.2 96.2 107.1 88.4Q107 80.5 105.9 78.1Q104.8 75.8 103.8 74.2Q102.8 72.8 102.4 72.5Q102 72.2 95.4 72.2Q88.8 72.2 87.5 71.8Q86.2 71.2 82.8 72.4Q79.2 73.5 78.8 73.9Z","M119.5 58.6Q118.5 58 117.8 58Q117 58 116.4 58.4Q115.8 58.8 114.4 58.8Q113 58.8 112.5 59.1Q112 59.5 111.6 60.5Q111.2 61.5 111.2 65.4Q111.2 69.2 112 71Q112.8 72.8 112.2 77Q111.8 81.2 111.2 82.5Q110.8 83.8 111 107.8Q111.2 131.8 111.8 131.6Q112.2 131.5 112.4 130.8Q112.5 130 113 129.2Q113.5 128.5 114 125.9Q114.5 123.2 115 122.2Q115.5 121.2 115.4 112.9Q115.2 104.5 115.5 103.6Q115.8 102.8 116.4 102.2Q117 101.8 117.2 101.1Q117.5 100.5 117.6 98.6Q117.8 96.8 118.1 96Q118.5 95.2 118.6 93.8Q118.8 92.2 119 91.8Q119.2 91.2 119 90.2Q118.8 89.2 119.6 87.8Q120.5 86.2 121.9 84.9Q123.2 83.5 125 82.6Q126.8 81.8 127.9 81.6Q129 81.5 129.5 81.1Q130 80.8 131.8 80.9Q133.5 81 134.4 80.4Q135.2 79.8 138 79.8Q140.8 79.8 141.2 79.4Q141.8 79 145.8 78.8Q149.8 78.5 150.9 78Q152 77.5 151.6 76.9Q151.2 76.2 148.9 74.9Q146.5 73.5 137.8 69.2Q129 65 127.1 63.8Q125.2 62.5 124.4 62.9Q123.5 63.2 122.9 63Q122.2 62.8 121.8 62.2Q121.2 61.8 120.9 60.5Q120.5 59.2 119.5 58.6Z","M104.6 106.4Q104.5 102.8 104.1 103Q103.8 103.2 103.6 112.8Q103.5 122.2 104 122Q104.5 121.8 104.5 120.8Q104.5 119.8 105 118.9Q105.5 118 106.8 118Q108 118 108 116.2Q108 114.5 108.2 114Q108.5 113.5 108.4 113Q108.2 112.5 107.2 112.2Q106.2 112 105.5 111Q104.8 110 104.6 106.4Z","M39.2 108.1Q37.5 106.5 37.1 106.5Q36.8 106.5 36.1 107Q35.5 107.5 35.5 109.6Q35.5 111.8 35.9 112.4Q36.2 113 37 112.9Q37.8 112.8 39.4 111.5Q41 110.2 41 110Q41 109.8 39.2 108.1Z","M77.6 76.9Q77.8 76.2 76.9 74.1Q76 72 75.6 71.6Q75.2 71.2 70.4 73.8Q65.5 76.2 65.2 76.9Q65 77.5 66.2 77.9Q67.5 78.2 72.1 78.1Q76.8 78 77.1 77.8Q77.5 77.5 77.6 76.9Z","M108.2 104.1Q108 97 107 97.2Q106 97.5 105.2 98.2Q104.5 99 104.1 99.9Q103.8 100.8 104.4 101.6Q105 102.5 105 106.2Q105 110 105.9 110.9Q106.8 111.8 107.6 111.5Q108.5 111.2 108.2 104.1Z","M107 118.9Q105.8 118.2 105.4 118.6Q105 119 104.9 121.6Q104.8 124.2 105.2 126Q105.8 127.8 107 128.5Q108.2 129.2 108.2 124.4Q108.2 119.5 107 118.9Z"],"Hombros":["M148.2 81.6Q147.5 82.5 147.5 84.4Q147.5 86.2 148.1 87.5Q148.8 88.8 149.9 90.2Q151 91.8 152.8 93.4Q154.5 95 154.8 95Q155 95 155 94.4Q155 93.8 153.8 92Q152.5 90.2 152.4 89.6Q152.2 89 152.9 88.2Q153.5 87.5 155.5 86.1Q157.5 84.8 158.8 84.6Q160 84.5 161.2 86Q162.5 87.5 165.2 88.2Q168 89 169.5 88.8Q171 88.5 172.4 87.8Q173.8 87 174 86.5Q174.2 86 173.5 85Q172.8 84 171.4 83.1Q170 82.2 169.5 82.2Q169 82.2 168.2 81.8Q167.5 81.2 166 80.8Q164.5 80.2 162.6 79.9Q160.8 79.5 156.2 79.6Q151.8 79.8 150.4 80.2Q149 80.8 148.2 81.6Z","M71.1 81.4Q70.8 80.8 70.4 80.5Q70 80.2 67.4 80.1Q64.8 80 64 79.6Q63.2 79.2 59.9 79.2Q56.5 79.2 55.1 79.8Q53.8 80.2 53.1 80.2Q52.5 80.2 49 81.8Q45.5 83.2 43 85.6Q40.5 88 38.4 91.9Q36.2 95.8 36.2 96.5Q36.2 97.2 35.9 97.9Q35.5 98.5 35.5 102.1Q35.5 105.8 36.8 106Q38 106.2 39.1 107.5Q40.2 108.8 41.1 109.1Q42 109.5 49.8 104.6Q57.5 99.8 61.2 96.8Q65 93.8 67.1 91.4Q69.2 89 70.4 87Q71.5 85 71.5 83.5Q71.5 82 71.1 81.4Z","M155.6 86.9Q153 88.8 152.9 89.2Q152.8 89.8 153.9 91.1Q155 92.5 155.5 93.6Q156 94.8 156 95.4Q156 96 156.5 96.6Q157 97.2 166.5 103.9Q176 110.5 178.1 111.8Q180.2 113 180.8 112.9Q181.2 112.8 181.5 110.6Q181.8 108.5 181.6 103.1Q181.5 97.8 181 96.9Q180.5 96 180.5 95.2Q180.5 94.5 179.9 93.1Q179.2 91.8 177.4 89.2Q175.5 86.8 175 86.8Q174.5 86.8 174 87.2Q173.5 87.8 172.2 88.4Q171 89 169.4 89.2Q167.8 89.5 165.4 88.9Q163 88.2 162.1 87.6Q161.2 87 160.8 86.1Q160.2 85.2 159.2 85.1Q158.2 85 155.6 86.9Z"],"Espalda alta":["M79.2 81Q72.2 80.5 72 80.6Q71.8 80.8 71.9 82.9Q72 85 70.9 87Q69.8 89 67.4 91.6Q65 94.2 61.1 97.4Q57.2 100.5 57 101.8Q56.8 103 58 105.4Q59.2 107.8 60.2 111.9Q61.2 116 64.2 120.8Q67.2 125.5 70.6 128.9Q74 132.2 74.9 132.8Q75.8 133.2 78.5 134.1Q81.2 135 83.5 135Q85.8 135 89 133.4Q92.2 131.8 94.6 130.1Q97 128.5 97.6 127.9Q98.2 127.2 99.9 124.4Q101.5 121.5 101.5 120.4Q101.5 119.2 102 118.1Q102.5 117 102.4 110.1Q102.2 103.2 101.9 102.5Q101.5 101.8 101.5 100.8Q101.5 99.8 101.1 99Q100.8 98.2 100.5 96Q100.2 93.8 99.5 91.8Q98.8 89.8 98 88.5Q97.2 87.2 96.5 86.4Q95.8 85.5 94.6 84.9Q93.5 84.2 89.9 82.9Q86.2 81.5 79.2 81Z","M147.5 80.6Q147.2 80.5 144 80.5Q140.8 80.5 139.9 81Q139 81.5 135.9 81.5Q132.8 81.5 132.1 81.9Q131.5 82.2 130.1 82.4Q128.8 82.5 126.5 83.6Q124.2 84.8 123.2 85.6Q122.2 86.5 121.4 87.8Q120.5 89 119.9 90.6Q119.2 92.2 119.1 93.8Q119 95.2 118.6 96Q118.2 96.8 118.1 98.6Q118 100.5 117.2 102.6Q116.5 104.8 116.5 110.9Q116.5 117 116.9 117.9Q117.2 118.8 117.2 119.4Q117.2 120 117.9 121.6Q118.5 123.2 119.6 125.1Q120.8 127 121.9 127.8Q123 128.5 124.6 130.2Q126.2 132 127.6 132.6Q129 133.2 129.8 133.9Q130.5 134.5 133.8 135Q137 135.5 139.5 134.6Q142 133.8 144.4 132.2Q146.8 130.8 148.6 128.8Q150.5 126.8 153.4 122.6Q156.2 118.5 156.9 117Q157.5 115.5 158 113.1Q158.5 110.8 160 107.4Q161.5 104 161.4 103.5Q161.2 103 159.4 101.4Q157.5 99.8 157.4 98.9Q157.2 98 154.1 95.2Q151 92.5 149 89.5Q147 86.5 147 84.5Q147 82.5 147.4 82Q147.8 81.5 147.8 81.1Q147.8 80.8 147.5 80.6Z"],"Tríceps":["M45.5 111.2Q45.5 110.8 45 110.8Q44.5 110.8 43.1 111.5Q41.8 112.2 39.8 114.1Q37.8 116 36.2 116.4Q34.8 116.8 33 119.9Q31.2 123 30.8 124.4Q30.2 125.8 30.2 126.4Q30.2 127 29.8 127.8Q29.2 128.5 29.2 129.2Q29.2 130 28.8 131.1Q28.2 132.2 27.9 134.1Q27.5 136 26.9 143.2Q26.2 150.5 26.4 152.5Q26.5 154.5 27.1 154.2Q27.8 154 29.6 151.1Q31.5 148.2 32 146.4Q32.5 144.5 32.5 143.1Q32.5 141.8 33 141Q33.5 140.2 33.5 139.4Q33.5 138.5 34 137.6Q34.5 136.8 34.5 135.9Q34.5 135 35 134.2Q35.5 133.5 35.5 132.8Q35.5 132 36 131.2Q36.5 130.5 36.5 129.6Q36.5 128.8 37 128.1Q37.5 127.5 37.5 126.9Q37.5 126.2 37.9 125.9Q38.2 125.5 39 123.6Q39.8 121.8 42.6 116.8Q45.5 111.8 45.5 111.2Z","M55.1 104.9Q54.8 104.5 54.4 104.5Q54 104.5 52.9 105.2Q51.8 106 51.5 106.6Q51.2 107.2 48.9 110.1Q46.5 113 43.8 118.2Q41 123.5 38.1 131.2Q35.2 139 34.1 144.8Q33 150.5 33 153.2Q33 156 32.5 156.6Q32 157.2 32 158.1Q32 159 32.5 160Q33 161 33 161.6Q33 162.2 34.1 163.4Q35.2 164.5 35.5 164.5Q35.8 164.5 36.8 163.2Q37.8 162 39.1 161.1Q40.5 160.2 43.9 155.1Q47.2 150 49.9 144.5Q52.5 139 53.5 136.1Q54.5 133.2 55 130.8Q55.5 128.2 56.1 127.2Q56.8 126.2 57 125.2Q57.2 124.2 57.6 123.9Q58 123.5 58.1 118.4Q58.2 113.2 57.9 111.5Q57.5 109.8 56.5 107.5Q55.5 105.2 55.1 104.9Z","M164.4 105.4Q163.8 105.2 163.1 106Q162.5 106.8 161.5 109.2Q160.5 111.8 160.2 115.5Q160 119.2 160.5 120Q161 120.8 161.1 122.2Q161.2 123.8 161.8 124.5Q162.2 125.2 162.2 126.8Q162.2 128.2 162.8 129.4Q163.2 130.5 163.2 131.4Q163.2 132.2 163.8 133.2Q164.2 134.2 164.2 134.8Q164.2 135.2 164.8 136Q165.2 136.8 165.2 137.2Q165.2 137.8 165.8 138.4Q166.2 139 166.2 139.8Q166.2 140.5 168.9 146Q171.5 151.5 173.6 154.2Q175.8 157 176.6 158.5Q177.5 160 179.4 161.5Q181.2 163 181.9 163Q182.5 163 183.6 162.2Q184.8 161.5 185 161.8Q185.2 162 185.2 162.6Q185.2 163.2 185.9 163.5Q186.5 163.8 187.5 163Q188.5 162.2 188.9 161.5Q189.2 160.8 189.2 158.9Q189.2 157 188.4 155.5Q187.5 154 186.4 152.9Q185.2 151.8 185 149.9Q184.8 148 184.1 146.4Q183.5 144.8 183.5 144Q183.5 143.2 183 142.2Q182.5 141.2 181 136Q179.5 130.8 176.4 123.6Q173.2 116.5 171 113Q168.8 109.5 168.8 108.8Q168.8 108 166.9 106.8Q165 105.5 164.4 105.4Z","M175.8 112.6Q173 111 172.8 111.1Q172.5 111.2 172.5 111.6Q172.5 112 174.2 115Q176 118 176.2 118.9Q176.5 119.8 177.2 120.8Q178 121.8 179.1 124.2Q180.2 126.8 180.2 127.5Q180.2 128.2 180.8 129Q181.2 129.8 181.8 132Q182.2 134.2 182.8 135Q183.2 135.8 183.2 136.5Q183.2 137.2 183.9 138.4Q184.5 139.5 184.5 140.2Q184.5 141 185 141.8Q185.5 142.5 185.5 144.2Q185.5 146 185.9 147.2Q186.2 148.5 188.1 151.9Q190 155.2 190.6 155.5Q191.2 155.8 191.4 152.4Q191.5 149 191.4 148Q191.2 147 190.9 146.2Q190.5 145.5 190.5 142.4Q190.5 139.2 190 138.4Q189.5 137.5 189.5 135.9Q189.5 134.2 188 129.1Q186.5 124 185.4 121.5Q184.2 119 183.2 117.8Q182.2 116.5 181.1 116.1Q180 115.8 179.2 115Q178.5 114.2 175.8 112.6Z","M40.2 163.5Q39.8 163.2 38.5 164.5Q37.2 165.8 37.2 166.2Q37.2 166.8 38.9 167.9Q40.5 169 40.6 166.4Q40.8 163.8 40.2 163.5Z"],"Dorsales":["M61 126.9Q60.5 128 60.5 128.4Q60.5 128.8 61.2 129.4Q62 130 62.1 130.9Q62.2 131.8 62.8 132.6Q63.2 133.5 63.2 134Q63.2 134.5 64.2 137Q65.2 139.5 67.2 143.4Q69.2 147.2 70.1 148.2Q71 149.2 73.4 150.2Q75.8 151.2 76.6 151.2Q77.5 151.2 78.4 150.9Q79.2 150.5 82.8 147.9Q86.2 145.2 88.9 142.2Q91.5 139.2 93.9 135.6Q96.2 132 96.2 131.5Q96.2 131 95.8 131Q95.2 131 94.2 131.9Q93.2 132.8 89.8 134.1Q86.2 135.5 83.8 135.5Q81.2 135.5 79.5 135.1Q77.8 134.8 76.1 133.9Q74.5 133 73.4 132.9Q72.2 132.8 71.4 132.2Q70.5 131.8 67.9 129.1Q65.2 126.5 63.9 124.6Q62.5 122.8 62 123Q61.5 123.2 61.5 124.5Q61.5 125.8 61 126.9Z","M156.2 127.6Q156.5 125.5 156.2 125.1Q156 124.8 155.5 124.9Q155 125 154.4 126Q153.8 127 151.6 129.1Q149.5 131.2 147.4 132.6Q145.2 134 144.1 133.9Q143 133.8 140 134.9Q137 136 133.8 135.5Q130.5 135 128.8 134.4Q127 133.8 125.1 132.2Q123.2 130.8 122.9 130.8Q122.5 130.8 122.5 131.1Q122.5 131.5 123 132Q123.5 132.5 125 135.2Q126.5 138 130.1 142.1Q133.8 146.2 136.1 147.9Q138.5 149.5 139.9 150Q141.2 150.5 143 150.5Q144.8 150.5 146.5 149.5Q148.2 148.5 149.2 147.5Q150.2 146.5 151.4 144.5Q152.5 142.5 153.4 140.2Q154.2 138 153.9 137Q153.5 136 154.8 132.9Q156 129.8 156.2 127.6Z","M83.8 151.1Q83.8 150.2 82.8 150.4Q81.8 150.5 79.9 151.8Q78 153 77 153Q76 153 74.2 152.1Q72.5 151.2 72 151.5Q71.5 151.8 72.9 155.4Q74.2 159 74.8 161.9Q75.2 164.8 75.8 165.8Q76.2 166.8 76.4 168.4Q76.5 170 76.4 174.1Q76.2 178.2 75.8 179.5Q75.2 180.8 75.2 181.9Q75.2 183 74.9 184.1Q74.5 185.2 74.6 189.9Q74.8 194.5 76.2 194.4Q77.8 194.2 78.1 194Q78.5 193.8 80.9 193.8Q83.2 193.8 84.5 194.1Q85.8 194.5 87.4 194.5Q89 194.5 92.9 191Q96.8 187.5 97.4 186.8Q98 186 98.2 185.2Q98.5 184.5 98.5 182Q98.5 179.5 98 177.1Q97.5 174.8 97.6 173.4Q97.8 172 96.8 171.2Q95.8 170.5 93 165.1Q90.2 159.8 88.4 157.1Q86.5 154.5 85.1 153.2Q83.8 152 83.8 151.1Z","M148.1 150Q147.8 149.8 147.2 149.9Q146.8 150 145.9 150.9Q145 151.8 144.2 152.1Q143.5 152.5 142.4 152.5Q141.2 152.5 139.5 151.6Q137.8 150.8 137 151Q136.2 151.2 134.6 153Q133 154.8 132.5 155.8Q132 156.8 130.8 158.2Q129.5 159.8 127.8 162.9Q126 166 125.1 167Q124.2 168 123.9 168.1Q123.5 168.2 123.6 169.1Q123.8 170 123.2 170.2Q122.8 170.5 122.9 171.5Q123 172.5 122.6 173Q122.2 173.5 122.2 174.4Q122.2 175.2 121.5 176.9Q120.8 178.5 121 179.1Q121.2 179.8 121.2 181.9Q121.2 184 121.6 185Q122 186 122.8 187Q123.5 188 126 190.5Q128.5 193 129.5 193.6Q130.5 194.2 136.4 194Q142.2 193.8 143.2 194.1Q144.2 194.5 145.1 194.5Q146 194.5 146.2 194.2Q146.5 194 146.4 190.6Q146.2 187.2 145.9 185Q145.5 182.8 145.1 182.1Q144.8 181.5 144.6 180.1Q144.5 178.8 144 177.2Q143.5 175.8 143.5 172.6Q143.5 169.5 144.5 164.5Q145.5 159.5 146.1 157.5Q146.8 155.5 147.6 153.8Q148.5 152 148.5 151.1Q148.5 150.2 148.1 150Z"],"Lumbar":["M103.6 123.4Q103 123.2 102.2 124Q101.5 124.8 98.6 130.5Q95.8 136.2 92 140.9Q88.2 145.5 86.5 146.9Q84.8 148.2 84.6 149.1Q84.5 150 88.1 154.5Q91.8 159 93.2 161.5Q94.8 164 96.4 167.6Q98 171.2 98 172.9Q98 174.5 98.5 175.2Q99 176 99.5 177.6Q100 179.2 99.9 181.9Q99.8 184.5 99 185.5Q98.2 186.5 95.1 189.5Q92 192.5 91.5 194Q91 195.5 94.2 197.1Q97.5 198.8 98.2 199.5Q99 200.2 100.1 200.9Q101.2 201.5 104.5 204.8Q107.8 208 108.1 207.8Q108.5 207.5 108.5 174.4Q108.5 141.2 108.2 139.5Q108 137.8 108.2 135.5Q108.5 133.2 108.2 131.9Q108 130.5 106.6 129.2Q105.2 128 104.8 125.8Q104.2 123.5 103.6 123.4Z","M116.5 123.6Q115.8 123 115.4 123.1Q115 123.2 114.5 125.9Q114 128.5 113.5 129.2Q113 130 113 130.5Q113 131 112.4 132Q111.8 133 111 133.5Q110.2 134 110.2 135.2Q110.2 136.5 110.5 137Q110.8 137.5 110.5 160.2Q110.2 183 110.4 194.9Q110.5 206.8 110.9 207.2Q111.2 207.8 111.8 207.8Q112.2 207.8 115.2 204.6Q118.2 201.5 122 199.1Q125.8 196.8 126.8 196.5Q127.8 196.2 128.8 195.6Q129.8 195 129.8 194.6Q129.8 194.2 126.6 191.5Q123.5 188.8 122.5 187.4Q121.5 186 121.4 185.5Q121.2 185 120.6 184.4Q120 183.8 120 182Q120 180.2 120.5 178.5Q121 176.8 120.8 175.5Q120.5 174.2 121.9 170.8Q123.2 167.2 124.5 164.9Q125.8 162.5 128.4 158.8Q131 155 133 152.6Q135 150.2 135 149.9Q135 149.5 131.9 146.4Q128.8 143.2 126.9 141Q125 138.8 123 135.5Q121 132.2 119.1 128.2Q117.2 124.2 116.5 123.6Z"],"Antebrazo y agarre":["M39 168.8Q38.5 168 38 167.8Q37.5 167.5 36.9 167.6Q36.2 167.8 34.8 169.1Q33.2 170.5 31.6 171.5Q30 172.5 28.2 172.5Q26.5 172.5 26.5 174.9Q26.5 177.2 26 177.9Q25.5 178.5 24.2 182.9Q23 187.2 22.8 188.9Q22.5 190.5 21.9 192.2Q21.2 194 21.2 194.5Q21.2 195 21.5 195.2Q21.8 195.5 22.2 195.4Q22.8 195.2 27.2 189Q31.8 182.8 35.6 178.1Q39.5 173.5 39.5 171.5Q39.5 169.5 39 168.8Z","M179.2 164.2Q178.2 163.8 178.2 166.4Q178.2 169 178.6 169.6Q179 170.2 179.1 172.1Q179.2 174 185.6 181.6Q192 189.2 194.2 192.9Q196.5 196.5 197.1 197.2Q197.8 198 198 198Q198.2 198 198.4 196.8Q198.5 195.5 196.2 187.8Q194 180 193.8 178Q193.5 176 193 175.2Q192.5 174.5 192.5 172.8Q192.5 171 192.1 170.9Q191.8 170.8 191.5 171.4Q191.2 172 190.8 172.4Q190.2 172.8 188.4 172.4Q186.5 172 185 172Q183.5 172 183.2 171.6Q183 171.2 183.4 170.1Q183.8 169 183.6 168.6Q183.5 168.2 181.9 166.5Q180.2 164.8 179.2 164.2Z","M31.4 156.1Q31.2 153.2 31 153.2Q30.8 153.2 28.8 155.2Q26.8 157.2 25.6 157.4Q24.5 157.5 23.5 158.5Q22.5 159.5 19.5 164.2Q16.5 169 15.5 171.2Q14.5 173.5 14.4 174.5Q14.2 175.5 13.8 176.2Q13.2 177 13.2 178.4Q13.2 179.8 12.9 180.4Q12.5 181 12.2 185.1Q12 189.2 11.8 189.6Q11.5 190 11.2 200.6Q11 211.2 10.8 211.6Q10.5 212 10.4 214.6Q10.2 217.2 9.8 218.6Q9.2 220 9.2 220.9Q9.2 221.8 9.6 222Q10 222.2 11.5 222.2Q13 222.2 13.4 221.9Q13.8 221.5 14.1 220.4Q14.5 219.2 14.8 217.2Q15 215.2 16.6 210.6Q18.2 206 18.4 204.8Q18.5 203.5 19.8 200.9Q21 198.2 20.9 196.1Q20.8 194 22.9 186.1Q25 178.2 25.5 177.6Q26 177 26 174.1Q26 171.2 26.4 170.9Q26.8 170.5 27.4 171.1Q28 171.8 29.5 171.5Q31 171.2 32.1 170.6Q33.2 170 34.6 168.8Q36 167.5 35.9 166.5Q35.8 165.5 34.8 164.8Q33.8 164 33.1 163.1Q32.5 162.2 32.5 161.6Q32.5 161 32 160Q31.5 159 31.4 156.1Z","M194.9 159.8Q193 157.8 192.6 158Q192.2 158.2 192.2 161.1Q192.2 164 191.9 164.5Q191.5 165 191.1 164.8Q190.8 164.5 190.6 162.1Q190.5 159.8 190.1 159.9Q189.8 160 189.4 161.1Q189 162.2 188.4 162.9Q187.8 163.5 186.9 164Q186 164.5 185.1 164.4Q184.2 164.2 183.9 164.9Q183.5 165.5 184.1 166.4Q184.8 167.2 184.9 167.9Q185 168.5 184.5 169Q184 169.5 183.8 170.4Q183.5 171.2 185.9 171.5Q188.2 171.8 188.8 171.4Q189.2 171 189.9 171Q190.5 171 191.2 170.4Q192 169.8 192.5 170Q193 170.2 193 172.2Q193 174.2 193.6 175.2Q194.2 176.2 194.4 178.1Q194.5 180 196.8 187.8Q199 195.5 199 196.6Q199 197.8 198.2 198.6Q197.5 199.5 197.5 200Q197.5 200.5 199.1 204.4Q200.8 208.2 201.5 208.9Q202.2 209.5 203.2 213.6Q204.2 217.8 204.6 218.4Q205 219 205.1 220.8Q205.2 222.5 205.8 222.6Q206.2 222.8 207.6 222.4Q209 222 209.1 221.4Q209.2 220.8 208.9 219.8Q208.5 218.8 208.4 215.9Q208.2 213 207.9 212.1Q207.5 211.2 207.4 207.6Q207.2 204 206.9 202.8Q206.5 201.5 206.4 194.2Q206.2 187 205.9 186.4Q205.5 185.8 205.4 182.8Q205.2 179.8 204.9 178.9Q204.5 178 204.5 177.4Q204.5 176.8 204 176Q203.5 175.2 203.5 174.6Q203.5 174 202 170.6Q200.5 167.2 198.6 164.5Q196.8 161.8 194.9 159.8Z","M38.9 178.2Q39.2 175.2 38.8 175.4Q38.2 175.5 31.2 184.5Q24.2 193.5 22.1 197.1Q20 200.8 18.5 206.2Q17 211.8 16.2 213.5Q15.5 215.2 15.2 217.2Q15 219.2 14.5 221Q14 222.8 15 223.4Q16 224 16.6 223.8Q17.2 223.5 19.2 218.2Q21.2 213 23 209.8Q24.8 206.5 28.5 200.9Q32.2 195.2 34.4 191.2Q36.5 187.2 36.5 186.8Q36.5 186.2 37 185.5Q37.5 184.8 37.5 184.1Q37.5 183.5 38 182.4Q38.5 181.2 38.9 178.2Z","M180.2 176.1Q179.8 176 179.6 177.5Q179.5 179 179.9 179.9Q180.2 180.8 180.2 181.4Q180.2 182 182.4 186.8Q184.5 191.5 190.2 200.6Q196 209.8 198.6 215.5Q201.2 221.2 201.2 222.1Q201.2 223 201.9 223.5Q202.5 224 203.6 223.4Q204.8 222.8 204.8 221.6Q204.8 220.5 203.9 217.8Q203 215 202.9 213.8Q202.8 212.5 202.2 211.1Q201.8 209.8 201 209.1Q200.2 208.5 199.4 206Q198.5 203.5 197.2 201Q196 198.5 196.1 197.8Q196.2 197 196 196.4Q195.8 195.8 194.2 193.8Q192.8 191.8 192.6 191.2Q192.5 190.8 188 185.4Q183.5 180 182.9 178.9Q182.2 177.8 181.5 177Q180.8 176.2 180.2 176.1Z"],"Glúteos":["M73.2 198.4Q72.5 199.2 72.4 200.1Q72.2 201 71.8 201.9Q71.2 202.8 70.8 204.9Q70.2 207 68.2 212.6Q66.2 218.2 66.2 219.1Q66.2 220 65.9 220.9Q65.5 221.8 65.4 224.4Q65.2 227 66 230.1Q66.8 233.2 68.2 236.4Q69.8 239.5 71.6 241.6Q73.5 243.8 75.9 245.1Q78.2 246.5 81.5 247.4Q84.8 248.2 87.5 248.2Q90.2 248.2 93.5 247.4Q96.8 246.5 99.4 244.9Q102 243.2 103.6 241.6Q105.2 240 106.4 238Q107.5 236 107.5 235.6Q107.5 235.2 108.1 234.5Q108.8 233.8 108.5 230.6Q108.2 227.5 108.4 224Q108.5 220.5 108.9 220Q109.2 219.5 109.8 219.5Q110.2 219.5 110.9 220.5Q111.5 221.5 111.5 226.6Q111.5 231.8 113 235.4Q114.5 239 116.4 241.1Q118.2 243.2 121.2 244.9Q124.2 246.5 127.5 247.4Q130.8 248.2 132.2 248.4Q133.8 248.5 135.9 248.4Q138 248.2 139.6 247.8Q141.2 247.2 144.2 245.5Q147.2 243.8 148.9 242Q150.5 240.2 152 237.5Q153.5 234.8 154.2 231.5Q155 228.2 154.8 224Q154.5 219.8 151.4 210Q148.2 200.2 147.8 199.2Q147.2 198.2 145.8 197.2Q144.2 196.2 138.9 196.2Q133.5 196.2 130 197.4Q126.5 198.5 123.2 200.8Q120 203 117.9 205Q115.8 207 114.5 208.8Q113.2 210.5 112.2 212.9Q111.2 215.2 111.2 216.2Q111.2 217.2 110.9 217.9Q110.5 218.5 110 218.5Q109.5 218.5 109.2 218.2Q109 218 108.8 216.5Q108.5 215 108 214.2Q107.5 213.5 107.5 212.9Q107.5 212.2 105.4 209.1Q103.2 206 98.2 202.2Q93.2 198.5 89.5 197.4Q85.8 196.2 81.4 196.2Q77 196.2 75.5 196.9Q74 197.5 73.2 198.4Z"],"Isquiosurales":["M66 237.2Q65.8 237.2 65.2 240.1Q64.8 243 65.1 249.5Q65.5 256 65.9 257.4Q66.2 258.8 66.4 260.9Q66.5 263 67.4 263.8Q68.2 264.5 68.2 265.2Q68.2 266 68.9 266.2Q69.5 266.5 70 265.9Q70.5 265.2 70.6 263.9Q70.8 262.5 71.1 261.8Q71.5 261 71.6 259.2Q71.8 257.5 72.1 256.9Q72.5 256.2 72.5 255.4Q72.5 254.5 73 252.9Q73.5 251.2 73.5 249.6Q73.5 248 70.6 245.1Q67.8 242.2 67.4 240.2Q67 238.2 66.6 237.8Q66.2 237.2 66 237.2Z","M156.9 231.8Q156.8 229.5 156.4 229.8Q156 230 155.9 231.9Q155.8 233.8 154.6 236.4Q153.5 239 153.5 240.1Q153.5 241.2 152.2 243.1Q151 245 150.1 245.9Q149.2 246.8 149 247.4Q148.8 248 148.8 249.1Q148.8 250.2 150 255Q151.2 259.8 151.2 263.6Q151.2 267.5 152.1 268.6Q153 269.8 153.4 269.6Q153.8 269.5 153.8 267.5Q153.8 265.5 154.8 258.4Q155.8 251.2 155.9 246.2Q156 241.2 156.2 240.5Q156.5 239.8 156.2 238Q156 236.2 156.5 235.1Q157 234 156.9 231.8Z","M64.2 230.4Q64 230 63.6 230.1Q63.2 230.2 62.2 233.8Q61.2 237.2 61.2 238.6Q61.2 240 60.4 242.4Q59.5 244.8 59.4 247.2Q59.2 249.8 58.4 252.2Q57.5 254.8 57.4 257.5Q57.2 260.2 56.4 263Q55.5 265.8 55.4 267.8Q55.2 269.8 55.4 280.1Q55.5 290.5 55.9 291.2Q56.2 292 56.2 293.2Q56.2 294.5 56.8 296.9Q57.2 299.2 58.4 302.5Q59.5 305.8 60 309.8Q60.5 313.8 61 313.6Q61.5 313.5 61.5 312.5Q61.5 311.5 62.1 310.6Q62.8 309.8 62.8 308.9Q62.8 308 63.1 307Q63.5 306 63.8 303Q64 300 64.4 299Q64.8 298 64.9 295Q65 292 65.4 291.2Q65.8 290.5 65.8 289.4Q65.8 288.2 66 287.8Q66.2 287.2 66.4 276.1Q66.5 265 65.5 257.9Q64.5 250.8 64.4 246.5Q64.2 242.2 64.6 240.9Q65 239.5 65 236.8Q65 234 64.8 232.4Q64.5 230.8 64.2 230.4Z","M89.2 252.1Q88.8 251.8 85.1 251.6Q81.5 251.5 80 251Q78.5 250.5 77 249.6Q75.5 248.8 74.9 248.8Q74.2 248.8 72.6 257Q71 265.2 70.2 266.2Q69.5 267.2 68.6 266.9Q67.8 266.5 67.4 266.6Q67 266.8 67.1 271.5Q67.2 276.2 67 281.8Q66.8 287.2 66.5 287.8Q66.2 288.2 66.2 289.4Q66.2 290.5 65.9 291.2Q65.5 292 65.4 295Q65.2 298 64.9 299Q64.5 300 64.2 303Q64 306 63.6 307Q63.2 308 63.1 309.4Q63 310.8 62.5 311.4Q62 312 61.9 316.1Q61.8 320.2 61 320.8Q60.2 321.2 59.9 322.9Q59.5 324.5 59.8 325Q60 325.5 60.6 325.4Q61.2 325.2 61.5 323.9Q61.8 322.5 65.6 317.4Q69.5 312.2 71.1 309Q72.8 305.8 73.6 305.1Q74.5 304.5 74.4 303.8Q74.2 303 74.5 302.1Q74.8 301.2 75.2 300.6Q75.8 300 76.2 300.2Q76.8 300.5 76.8 302.8Q76.8 305 77 306.2Q77.2 307.5 77.6 307.6Q78 307.8 79.1 307.1Q80.2 306.5 80 305Q79.8 303.5 80.8 301.4Q81.8 299.2 82.1 297.6Q82.5 296 83 295.2Q83.5 294.5 83.5 293.5Q83.5 292.5 85.9 287.2Q88.2 282 88.2 280.6Q88.2 279.2 88.8 278.4Q89.2 277.5 89.2 276.5Q89.2 275.5 89.8 274.2Q90.2 273 90.2 272Q90.2 271 91 269.9Q91.8 268.8 91.6 263.9Q91.5 259 91.1 258.4Q90.8 257.8 90.8 256.9Q90.8 256 90.5 255.8Q90.2 255.5 90 254Q89.8 252.5 89.2 252.1Z","M135.9 251.6Q131.2 251.8 130.9 252.1Q130.5 252.5 130 253.8Q129.5 255 129.5 263.8Q129.5 272.5 129.6 272.9Q129.8 273.2 130.5 273.9Q131.2 274.5 132.2 276.4Q133.2 278.2 133.4 279.6Q133.5 281 134.4 282.6Q135.2 284.2 135.8 285.9Q136.2 287.5 136.8 288.1Q137.2 288.8 137.2 289.2Q137.2 289.8 137.8 290.4Q138.2 291 138.2 291.6Q138.2 292.2 139 293.8Q139.8 295.2 139.5 296.2Q139.2 297.2 140.4 298.6Q141.5 300 141.4 300.6Q141.2 301.2 142 303Q142.8 304.8 143.6 304.1Q144.5 303.5 144.5 304.2Q144.5 305 144.9 305.1Q145.2 305.2 145.4 304.8Q145.5 304.2 145.2 303.8Q145 303.2 145.2 302.8Q145.5 302.2 145.2 301.9Q145 301.5 145 300.9Q145 300.2 145.4 299.9Q145.8 299.5 146.2 299.9Q146.8 300.2 146.6 301.1Q146.5 302 148.1 304.1Q149.8 306.2 150.8 308.9Q151.8 311.5 152.5 312.5Q153.2 313.5 154 313.9Q154.8 314.2 156.9 317.9Q159 321.5 160 322.6Q161 323.8 161.5 323.9Q162 324 162.4 323.6Q162.8 323.2 162.5 321.1Q162.2 319 161 315.9Q159.8 312.8 159.6 311.2Q159.5 309.8 158.9 308.5Q158.2 307.2 157.8 304Q157.2 300.8 156.4 298.1Q155.5 295.5 155.4 293.2Q155.2 291 154.8 290.1Q154.2 289.2 154.2 286.1Q154.2 283 153.9 282.4Q153.5 281.8 153.6 278.6Q153.8 275.5 153 275Q152.2 274.5 152.2 272.1Q152.2 269.8 151.5 268.9Q150.8 268 150.8 263.9Q150.8 259.8 150.2 258.4Q149.8 257 149.6 255.5Q149.5 254 148.9 252.1Q148.2 250.2 148.2 249.4Q148.2 248.5 147.9 248.2Q147.5 248 146 249Q144.5 250 142.5 250.8Q140.5 251.5 135.9 251.6Z","M158 234.4Q157.5 234.2 157 235.2Q156.5 236.2 156.5 237.1Q156.5 238 156.8 238.4Q157 238.8 156.8 240Q156.5 241.2 156.5 244.8Q156.5 248.2 155.4 256.9Q154.2 265.5 154.1 273.6Q154 281.8 154.4 282.4Q154.8 283 154.8 286.1Q154.8 289.2 155.2 290.1Q155.8 291 156 293.9Q156.2 296.8 157 298.8Q157.8 300.8 158 302.9Q158.2 305 158.5 305.4Q158.8 305.8 158.8 306.5Q158.8 307.2 159.4 308.5Q160 309.8 160.1 311.2Q160.2 312.8 160.6 313.5Q161 314.2 161.4 314.4Q161.8 314.5 162.1 313.5Q162.5 312.5 162.5 310.9Q162.5 309.2 162.9 308.5Q163.2 307.8 163.2 306.1Q163.2 304.5 163.8 303.6Q164.2 302.8 164.5 299.1Q164.8 295.5 165 295Q165.2 294.5 165.2 292.6Q165.2 290.8 165.8 289.8Q166.2 288.8 166.2 280.4Q166.2 272 165.9 271.1Q165.5 270.2 165.5 268.4Q165.5 266.5 165.1 265.4Q164.8 264.2 164.6 262.1Q164.5 260 164.1 259Q163.8 258 163.5 255.5Q163.2 253 162.9 252.4Q162.5 251.8 162.5 250.6Q162.5 249.5 162 248.4Q161.5 247.2 161.5 246.2Q161.5 245.2 161 244Q160.5 242.8 160.5 241.9Q160.5 241 160 240.2Q159.5 239.5 159.5 238.6Q159.5 237.8 159 236.8Q158.5 235.8 158.5 235.1Q158.5 234.5 158 234.4Z","M100.8 265.2Q100.8 262 100 262.5Q99.2 263 98.4 264.9Q97.5 266.8 95.8 268.5Q94 270.2 93.8 271.1Q93.5 272 92.5 273.2Q91.5 274.5 91.4 276.4Q91.2 278.2 89.6 282.8Q88 287.2 86.5 290.5Q85 293.8 85 294.2Q85 294.8 84 295.5Q83 296.2 82.8 297.1Q82.5 298 82.8 298.8Q83 299.5 82.6 300Q82.2 300.5 82.2 301Q82.2 301.5 82 302Q81.8 302.5 81 303Q80.2 303.5 80.5 305Q80.8 306.5 80 308Q79.2 309.5 79.4 311.9Q79.5 314.2 79.9 315.2Q80.2 316.2 80.2 318.5Q80.2 320.8 79.8 321.1Q79.2 321.5 78.8 320.8Q78.2 320 77.8 314.9Q77.2 309.8 77 309.2Q76.8 308.8 76.5 306.2Q76.2 303.8 75.9 303.5Q75.5 303.2 73.4 307.9Q71.2 312.5 69.2 315.5Q67.2 318.5 63.9 322.8Q60.5 327 60.5 327.4Q60.5 327.8 61.6 327.9Q62.8 328 64.2 327.6Q65.8 327.2 67.6 327.5Q69.5 327.8 71.4 327.6Q73.2 327.5 73.9 327.8Q74.5 328 75.5 327.8Q76.5 327.5 79.1 327.8Q81.8 328 82.1 327.8Q82.5 327.5 84 323.4Q85.5 319.2 85.5 318.6Q85.5 318 85.9 317.1Q86.2 316.2 86.4 313.8Q86.5 311.2 87 310.2Q87.5 309.2 87.5 308.4Q87.5 307.5 88 306.5Q88.5 305.5 88.5 304.9Q88.5 304.2 89 303.4Q89.5 302.5 89.5 301.5Q89.5 300.5 90 299.9Q90.5 299.2 90.5 298.8Q90.5 298.2 91 297.4Q91.5 296.5 91.5 295.6Q91.5 294.8 91.9 294.4Q92.2 294 92.4 293Q92.5 292 93 291.4Q93.5 290.8 93.5 289.8Q93.5 288.8 94.5 287Q95.5 285.2 95.5 284.6Q95.5 284 96 283.1Q96.5 282.2 96.5 280.9Q96.5 279.5 97.5 277.9Q98.5 276.2 98.6 275Q98.8 273.8 99.8 271.1Q100.8 268.5 100.8 265.2Z","M121.1 263.2Q120.5 263 120.5 265.1Q120.5 267.2 121.4 269.5Q122.2 271.8 122.2 272.4Q122.2 273 122.8 273.9Q123.2 274.8 123.2 275.6Q123.2 276.5 123.8 277.1Q124.2 277.8 124.2 278.6Q124.2 279.5 124.8 280.1Q125.2 280.8 125.2 281.5Q125.2 282.2 126.2 284.5Q127.2 286.8 127.8 288.8Q128.2 290.8 128.8 291.5Q129.2 292.2 129.8 294.4Q130.2 296.5 130.8 297.2Q131.2 298 131.2 298.8Q131.2 299.5 131.8 300.2Q132.2 301 132.2 302Q132.2 303 132.8 303.8Q133.2 304.5 133.4 305.2Q133.5 306 133.9 306.4Q134.2 306.8 134.2 307.8Q134.2 308.8 135 310.9Q135.8 313 135.8 313.9Q135.8 314.8 136.5 317.2Q137.2 319.8 137.2 320.5Q137.2 321.2 138.4 324Q139.5 326.8 140 327.4Q140.5 328 142.1 328.1Q143.8 328.2 145.1 327.6Q146.5 327 147.6 327Q148.8 327 149 326.8Q149.2 326.5 150.6 327.1Q152 327.8 157 327.6Q162 327.5 162.1 327Q162.2 326.5 162 326Q161.8 325.5 158.2 321.2Q154.8 317 154.1 315.6Q153.5 314.2 151.6 311.9Q149.8 309.5 148.5 307.1Q147.2 304.8 146.8 304.5Q146.2 304.2 145.9 305.4Q145.5 306.5 144.5 307.4Q143.5 308.2 143.1 308Q142.8 307.8 142.8 307Q142.8 306.2 141.8 303.8Q140.8 301.2 140.8 300.6Q140.8 300 139.8 298.6Q138.8 297.2 139 296.6Q139.2 296 139 294.9Q138.8 293.8 138 293Q137.2 292.2 137.2 291.6Q137.2 291 136.5 290.6Q135.8 290.2 135.1 289.1Q134.5 288 133.1 284.4Q131.8 280.8 131.2 280.1Q130.8 279.5 130.5 278Q130.2 276.5 129.4 274.2Q128.5 272 125.1 267.8Q121.8 263.5 121.1 263.2Z"],"Aductores":["M101.9 248.8Q101.5 248.5 98 250Q94.5 251.5 92.9 251.6Q91.2 251.8 90.8 252.2Q90.2 252.8 90.6 253.4Q91 254 91.1 255.9Q91.2 257.8 91.6 258.4Q92 259 92.1 265.4Q92.2 271.8 92.8 271.6Q93.2 271.5 93.4 270.9Q93.5 270.2 95.2 268.5Q97 266.8 97.9 264.9Q98.8 263 100.1 261.1Q101.5 259.2 101.5 258.4Q101.5 257.5 101.9 256.6Q102.2 255.8 102.2 252.4Q102.2 249 101.9 248.8Z","M121.5 249.6Q119.5 248.8 119 249.1Q118.5 249.5 118.5 252.2Q118.5 255 118.8 255.4Q119 255.8 119.1 257.6Q119.2 259.5 122.5 263.9Q125.8 268.2 127.1 269.8Q128.5 271.2 128.8 271.2Q129 271.2 128.9 261.9Q128.8 252.5 128 252Q127.2 251.5 125.4 251Q123.5 250.5 121.5 249.6Z"],"Gemelos y tobillo":["M81 328.6Q80.5 328.2 73.5 328.2Q66.5 328.2 65.9 328Q65.2 327.8 63.9 328.2Q62.5 328.8 62.5 329.5Q62.5 330.2 62.9 331.1Q63.2 332 63.4 343.2Q63.5 354.5 63.2 356.2Q63 358 62.5 359.2Q62 360.5 61 361.8Q60 363 60 363.5Q60 364 59.1 366.2Q58.2 368.5 58.2 370.5Q58.2 372.5 56.6 375.6Q55 378.8 54 379.4Q53 380 53 380.8Q53 381.5 52.1 382.6Q51.2 383.8 50.5 383.9Q49.8 384 49 384.5Q48.2 385 47.5 385Q46.8 385 46.4 385.4Q46 385.8 46.1 388.1Q46.2 390.5 46.8 391.9Q47.2 393.2 47.2 395.6Q47.2 398 47.9 399.4Q48.5 400.8 48.5 404.2Q48.5 407.8 48.8 408.1Q49 408.5 49.1 416.4Q49.2 424.2 50 424.2Q50.8 424.2 51.1 424Q51.5 423.8 52.5 422.5Q53.5 421.2 54.1 419.8Q54.8 418.2 55.2 414.9Q55.8 411.5 56.1 411Q56.5 410.5 56.8 410.6Q57 410.8 56.9 414.9Q56.8 419 58.4 421.1Q60 423.2 60.1 423.8Q60.2 424.2 60.6 424.4Q61 424.5 61.4 421Q61.8 417.5 62 417Q62.2 416.5 62.2 414.9Q62.2 413.2 62.9 412.2Q63.5 411.2 65 405.6Q66.5 400 68.4 394.8Q70.2 389.5 70.2 388.4Q70.2 387.2 69.6 386.5Q69 385.8 68.1 383.8Q67.2 381.8 67.1 380.1Q67 378.5 67.2 377.9Q67.5 377.2 67.1 376.1Q66.8 375 66 373.9Q65.2 372.8 65.4 369Q65.5 365.2 65.1 364.8Q64.8 364.2 64.8 363Q64.8 361.8 65.1 361.2Q65.5 360.8 65.4 355.6Q65.2 350.5 66 349.6Q66.8 348.8 67.1 347.4Q67.5 346 67.1 344.9Q66.8 343.8 67.5 343.2Q68.2 342.8 67.9 341.5Q67.5 340.2 68.1 339.5Q68.8 338.8 68.6 338.1Q68.5 337.5 70.1 333.8Q71.8 330 72.1 329.8Q72.5 329.5 73.9 329.8Q75.2 330 76.2 331.5Q77.2 333 77.4 333.9Q77.5 334.8 77.9 334.9Q78.2 335 79.9 332.4Q81.5 329.8 81.5 329.4Q81.5 329 81 328.6Z","M154.2 328.1Q151.5 328.2 151.1 328.6Q150.8 329 150.9 329.6Q151 330.2 152 332.2Q153 334.2 153.6 336.5Q154.2 338.8 154.6 339.1Q155 339.5 155.5 340.9Q156 342.2 155.6 343.1Q155.2 344 155.6 344.9Q156 345.8 156 346.5Q156 347.2 157.2 349.1Q158.5 351 158.5 360.4Q158.5 369.8 157.2 372.5Q156 375.2 156.5 376.1Q157 377 156.2 378Q155.5 379 155.9 379.6Q156.2 380.2 156.2 380.9Q156.2 381.5 155.1 384.1Q154 386.8 153.2 387.5Q152.5 388.2 152.5 388.8Q152.5 389.2 153.4 391.4Q154.2 393.5 154.2 394.1Q154.2 394.8 154.8 395.4Q155.2 396 155.2 397Q155.2 398 156.2 400.8Q157.2 403.5 157.2 404.5Q157.2 405.5 157.8 406.5Q158.2 407.5 158.2 408Q158.2 408.5 158.8 409.2Q159.2 410 159.2 411.5Q159.2 413 160 414.8Q160.8 416.5 160.8 418Q160.8 419.5 161.1 421.1Q161.5 422.8 162.2 422.8Q163 422.8 164 420.9Q165 419 164.8 413.2Q164.5 407.5 164.9 407.2Q165.2 407 165.6 407.5Q166 408 166.6 412.5Q167.2 417 167.6 418.2Q168 419.5 169.6 421.4Q171.2 423.2 171.6 423.2Q172 423.2 172.1 416Q172.2 408.8 172.9 407Q173.5 405.2 173.5 403.1Q173.5 401 174 399.6Q174.5 398.2 174.5 396.1Q174.5 394 175 392.2Q175.5 390.5 175.5 388.8Q175.5 387 173.4 385.4Q171.2 383.8 169.8 381.9Q168.2 380 166.9 377.2Q165.5 374.5 165.5 374Q165.5 373.5 165 372.6Q164.5 371.8 164.5 371.1Q164.5 370.5 164 369.6Q163.5 368.8 163.6 367.4Q163.8 366 163.2 365.5Q162.8 365 162.5 364Q162.2 363 162.4 361.2Q162.5 359.5 162.1 358.4Q161.8 357.2 161.8 355.5Q161.8 353.8 161.2 351.1Q160.8 348.5 160.9 343.9Q161 339.2 160.5 338.6Q160 338 160 337Q160 336 160.8 335.4Q161.5 334.8 161.5 334.2Q161.5 333.8 161 333.1Q160.5 332.5 160.6 330.5Q160.8 328.5 158.9 328.2Q157 328 154.2 328.1Z","M147.6 328Q147.2 327.5 145.6 328.1Q144 328.8 142.6 328.8Q141.2 328.8 141.2 329.2Q141.2 329.8 142.6 332.5Q144 335.2 144.4 335.1Q144.8 335 145.1 333.8Q145.5 332.5 146.2 331Q147 329.5 147.5 329Q148 328.5 147.6 328Z","M61.2 331.8Q60.8 331.2 59.8 331.6Q58.8 332 56.2 335.8Q53.8 339.5 51.5 343.8Q49.2 348 49.2 348.5Q49.2 349 48.8 349.6Q48.2 350.2 48.2 350.9Q48.2 351.5 47.2 353.4Q46.2 355.2 46.2 355.9Q46.2 356.5 45.9 357.1Q45.5 357.8 45.4 359.2Q45.2 360.8 44.8 362.6Q44.2 364.5 44.4 371.6Q44.5 378.8 44.9 379.4Q45.2 380 45.2 381.8Q45.2 383.5 45.8 384Q46.2 384.5 47.2 384.5Q48.2 384.5 48.9 384.1Q49.5 383.8 51 382Q52.5 380.2 54.4 376.5Q56.2 372.8 57.1 371.9Q58 371 57.9 369.8Q57.8 368.5 58.6 366.2Q59.5 364 59.5 363.5Q59.5 363 60.1 361.9Q60.8 360.8 61.1 360.5Q61.5 360.2 62 359.1Q62.5 358 62.8 356.2Q63 354.5 63 348Q63 341.5 62.5 340.9Q62 340.2 61.8 337.2Q61.5 334.2 61.6 333.2Q61.8 332.2 61.2 331.8Z","M74.6 332.4Q73.8 331.2 73.1 331.6Q72.5 332 71 335.9Q69.5 339.8 68.4 344.2Q67.2 348.8 66.5 349.8Q65.8 350.8 65.8 361.5Q65.8 372.2 66.5 372.8Q67.2 373.2 67.2 374.4Q67.2 375.5 67.8 376.6Q68.2 377.8 68 378.9Q67.8 380 68 381.6Q68.2 383.2 68.8 384.2Q69.2 385.2 69.9 385.8Q70.5 386.2 71.5 385.6Q72.5 385 74.5 380.9Q76.5 376.8 76.5 376.4Q76.5 376 77 375.2Q77.5 374.5 77.5 373.9Q77.5 373.2 78 372.4Q78.5 371.5 78.5 370.6Q78.5 369.8 79 368.9Q79.5 368 79.5 367.4Q79.5 366.8 79.9 365.9Q80.2 365 80.2 359.4Q80.2 353.8 79.9 352.8Q79.5 351.8 79.5 350.8Q79.5 349.8 79 349Q78.5 348.2 78.5 345.6Q78.5 343 77 338.2Q75.5 333.5 74.6 332.4Z","M149.5 332.5Q148.8 332 148.2 332.2Q147.8 332.5 147 334Q146.2 335.5 145.2 338.9Q144.2 342.2 144.1 344.6Q144 347 143.2 349.4Q142.5 351.8 142.5 357.8Q142.5 363.8 142.9 364.4Q143.2 365 143.2 366.8Q143.2 368.5 143.8 369.5Q144.2 370.5 144.2 371.1Q144.2 371.8 144.8 372.6Q145.2 373.5 145.2 374Q145.2 374.5 146.2 376.6Q147.2 378.8 147.2 379.2Q147.2 379.8 148.9 382.5Q150.5 385.2 151.2 386.1Q152 387 152.2 387Q152.5 387 153.4 386Q154.2 385 154.1 384Q154 383 154.4 381.1Q154.8 379.2 155.1 378.5Q155.5 377.8 155.5 376.5Q155.5 375.2 156 374.2Q156.5 373.2 156.5 371.8Q156.5 370.2 157.2 369.8Q158 369.2 158 360.1Q158 351 157 349.9Q156 348.8 155.8 347.2Q155.5 345.8 155 344.9Q154.5 344 154.5 343.2Q154.5 342.5 153.5 340Q152.5 337.5 151.4 335.2Q150.2 333 149.5 332.5Z","M163 331Q162.5 330.8 162 333.8Q161.5 336.8 161.4 342.6Q161.2 348.5 161.8 351.1Q162.2 353.8 162.2 355.5Q162.2 357.2 162.6 358.4Q163 359.5 162.9 361.2Q162.8 363 164.5 366.6Q166.2 370.2 166.6 372Q167 373.8 168 375.9Q169 378 169.6 380.1Q170.2 382.2 171.9 383.8Q173.5 385.2 174.4 385.6Q175.2 386 175.9 385.4Q176.5 384.8 176.6 382.5Q176.8 380.2 177.1 378.9Q177.5 377.5 177.6 371.6Q177.8 365.8 177.2 362.9Q176.8 360 176.1 358.9Q175.5 357.8 175.5 356.8Q175.5 355.8 173.5 350.6Q171.5 345.5 170.6 344.2Q169.8 343 169.2 341.6Q168.8 340.2 166.1 335.8Q163.5 331.2 163 331Z"]},"lines":[],"knees":[]},"side":{"w":107,"h":466,"groups":{"Pecho":["M53.1 81.2Q52.5 81.2 52.2 81.5Q52 81.8 52 82.4Q52 83 52.6 84.6Q53.2 86.2 53.2 89.2Q53.2 92.2 52.9 93Q52.5 93.8 52.5 94.5Q52.5 95.2 51.2 97.5Q50 99.8 49.9 100.6Q49.8 101.5 50.6 102.9Q51.5 104.2 52.4 106.5Q53.2 108.8 55.1 111.2Q57 113.8 59.2 116Q61.5 118.2 63.9 120Q66.2 121.8 69 123Q71.8 124.2 74.5 124.2Q77.2 124.2 78.2 124Q79.2 123.8 80.1 122.5Q81 121.2 81 120.6Q81 120 81.6 118.5Q82.2 117 82.4 115.4Q82.5 113.8 82 111.9Q81.5 110 81.5 109.1Q81.5 108.2 79.4 104.4Q77.2 100.5 74.9 97.6Q72.5 94.8 68.9 91.4Q65.2 88 62.1 85.9Q59 83.8 56.4 82.5Q53.8 81.2 53.1 81.2Z"],"Cuádriceps":["M57.1 215.9Q56 215.5 55.4 215.6Q54.8 215.8 54.6 216.1Q54.5 216.5 55 217.4Q55.5 218.2 55.5 219.6Q55.5 221 56.4 224.1Q57.2 227.2 57.4 241Q57.5 254.8 56.6 255.8Q55.8 256.8 55.8 260.8Q55.8 264.8 55.2 265.6Q54.8 266.5 54.8 272.1Q54.8 277.8 54.4 278.4Q54 279 53.6 282.5Q53.2 286 53.2 290.2Q53.2 294.5 52.8 296.6Q52.2 298.8 52.2 299.9Q52.2 301 51.8 302Q51.2 303 51.2 303.5Q51.2 304 51.8 303.9Q52.2 303.8 56.2 299Q60.2 294.2 61.1 293Q62 291.8 62.9 289.6Q63.8 287.5 64.6 286.1Q65.5 284.8 65.5 283Q65.5 281.2 66.4 279.5Q67.2 277.8 67.4 275.4Q67.5 273 68.4 270.5Q69.2 268 69.4 265.1Q69.5 262.2 70 261.1Q70.5 260 70.5 258.1Q70.5 256.2 70.9 255.6Q71.2 255 71.2 254.6Q71.2 254.2 69.4 251Q67.5 247.8 67 245.8Q66.5 243.8 65.5 242Q64.5 240.2 63.5 237.6Q62.5 235 62 233.1Q61.5 231.2 61.4 226.8Q61.2 222.2 60.1 219.6Q59 217 58.6 216.6Q58.2 216.2 57.1 215.9Z","M55.8 223.5Q54.8 219.8 53 221Q51.2 222.2 49.8 225.4Q48.2 228.5 46.4 234.6Q44.5 240.8 44.5 243Q44.5 245.2 44 246.1Q43.5 247 43.5 249.1Q43.5 251.2 43 252.1Q42.5 253 42.4 256.9Q42.2 260.8 41.9 261.4Q41.5 262 41.4 266.9Q41.2 271.8 40.9 272.4Q40.5 273 40.4 288.9Q40.2 304.8 40.9 306.9Q41.5 309 42.5 310Q43.5 311 44.1 311Q44.8 311 47.6 308.2Q50.5 305.5 50.5 304.5Q50.5 303.5 51.1 302.2Q51.8 301 51.8 299.9Q51.8 298.8 52.1 297.8Q52.5 296.8 52.8 294.2Q53 291.8 52.9 288.9Q52.8 286 53.1 282.5Q53.5 279 53.9 278.4Q54.2 277.8 54.2 272.1Q54.2 266.5 54.8 265.6Q55.2 264.8 55.2 260.6Q55.2 256.5 56.1 255.5Q57 254.5 56.9 240.9Q56.8 227.2 55.8 223.5Z","M52 215.8Q51.5 215.2 50.9 215.4Q50.2 215.5 48.5 216.6Q46.8 217.8 44.1 220.6Q41.5 223.5 39.4 227Q37.2 230.5 37.2 230.9Q37.2 231.2 34.8 236.2Q32.2 241.2 32 242.8Q31.8 244.2 30.9 245.9Q30 247.5 30 248.2Q30 249 30.6 249.8Q31.2 250.5 31 251.2Q30.8 252 31.4 254Q32 256 31.9 257.5Q31.8 259 32.4 261.4Q33 263.8 33.1 265.5Q33.2 267.2 33.8 268.8Q34.2 270.2 34.2 273Q34.2 275.8 34.6 277Q35 278.2 35.1 282.5Q35.2 286.8 35.5 287.1Q35.8 287.5 35.9 288.8Q36 290 36.6 290.6Q37.2 291.2 37.6 292.1Q38 293 38 294.9Q38 296.8 37.6 298.1Q37.2 299.5 37.8 300.9Q38.2 302.2 38.8 302.2Q39.2 302.2 39.5 301.9Q39.8 301.5 39.9 287.2Q40 273 40.4 272.4Q40.8 271.8 40.9 266.9Q41 262 41.4 261.4Q41.8 260.8 41.9 256.9Q42 253 42.2 252.6Q42.5 252.2 42.2 251Q42 249.8 42.5 249.1Q43 248.5 43.1 247.6Q43.2 246.8 43 245.1Q42.8 243.5 43.4 242.8Q44 242 44.1 240.9Q44.2 239.8 45.5 235.5Q46.8 231.2 47.8 229.1Q48.8 227 48.8 226.5Q48.8 226 49.6 224.5Q50.5 223 50.5 222.4Q50.5 221.8 51.9 220.8Q53.2 219.8 52.9 218.8Q52.5 217.8 52.5 217Q52.5 216.2 52 215.8Z","M34.1 279.9Q33.8 279.8 33 281Q32.2 282.2 32 283.8Q31.8 285.2 31.4 285.6Q31 286 30.2 286.1Q29.5 286.2 29 287Q28.5 287.8 28 287.6Q27.5 287.5 27.2 287.8Q27 288 27.1 290.2Q27.2 292.5 27.8 293.1Q28.2 293.8 28.2 295.4Q28.2 297 29.2 300Q30.2 303 30.2 303.9Q30.2 304.8 31.1 306.4Q32 308 32 308.5Q32 309 31.6 309.5Q31.2 310 31.2 312.1Q31.2 314.2 30.8 316.5Q30.2 318.8 30.2 320Q30.2 321.2 29.2 324.6Q28.2 328 28.2 328.8Q28.2 329.5 27.8 330.1Q27.2 330.8 25.9 333.8Q24.5 336.8 24.4 337.8Q24.2 338.8 27.1 337.5Q30 336.2 30.4 336.2Q30.8 336.2 31.1 336.6Q31.5 337 31.6 337.5Q31.8 338 32.6 339Q33.5 340 33.8 340.9Q34 341.8 35.1 342.6Q36.2 343.5 36.8 344.8Q37.2 346 37.4 347.4Q37.5 348.8 37.9 349.5Q38.2 350.2 38.2 351.9Q38.2 353.5 38 354.4Q37.8 355.2 38.1 356Q38.5 356.8 38.9 356.9Q39.2 357 39.5 356.4Q39.8 355.8 40.5 355.2Q41.2 354.8 40.9 353.5Q40.5 352.2 40.9 351.6Q41.2 351 41.4 349.6Q41.5 348.2 42.6 345.8Q43.8 343.2 44 343Q44.2 342.8 44.9 342.8Q45.5 342.8 46.1 343.5Q46.8 344.2 47.2 344.1Q47.8 344 47.8 343.4Q47.8 342.8 48.5 341Q49.2 339.2 49.4 337.8Q49.5 336.2 50.1 335.5Q50.8 334.8 52.6 331Q54.5 327.2 55.5 323.4Q56.5 319.5 56.2 317.5Q56 315.5 58.2 310.5Q60.5 305.5 60.5 304.8Q60.5 304 61 302.6Q61.5 301.2 61.5 300.1Q61.5 299 62 297.4Q62.5 295.8 62.1 295.5Q61.8 295.2 58.4 299.5Q55 303.8 49.6 309Q44.2 314.2 42.8 316.8Q41.2 319.2 40.8 321Q40.2 322.8 39.8 323.4Q39.2 324 38.5 326.1Q37.8 328.2 36.1 329.6Q34.5 331 34 331.1Q33.5 331.2 33.5 330.5Q33.5 329.8 34.8 328.6Q36 327.5 36.4 326.5Q36.8 325.5 37.5 324.6Q38.2 323.8 39 321Q39.8 318.2 40.9 316.2Q42 314.2 42 313.8Q42 313.2 40.8 311.5Q39.5 309.8 38.9 308.1Q38.2 306.5 38.2 304.9Q38.2 303.2 37.5 301.4Q36.8 299.5 37 298.5Q37.2 297.5 36.4 295.2Q35.5 293 35.5 291Q35.5 289 35 287Q34.5 285 34.5 282.5Q34.5 280 34.1 279.9Z"],"Trapecios":["M45.9 48Q45.8 47 44.9 47.4Q44 47.8 42.4 49.8Q40.8 51.8 38.6 53Q36.5 54.2 34.8 54.5Q33 54.8 32.6 55.1Q32.2 55.5 32.2 58.2Q32.2 61 31.9 62.5Q31.5 64 30.9 65Q30.2 66 29.8 67.5Q29.2 69 25.8 72.6Q22.2 76.2 22.4 76.6Q22.5 77 24.1 76.4Q25.8 75.8 26.4 75.2Q27 74.8 30.1 74.1Q33.2 73.5 34.5 73.6Q35.8 73.8 36.4 73.2Q37 72.8 38.4 70.8Q39.8 68.8 40.4 67.2Q41 65.8 42 64.5Q43 63.2 43 61.8Q43 60.2 43.4 59.6Q43.8 59 43.8 58.4Q43.8 57.8 44.6 56.2Q45.5 54.8 45.2 52.6Q45 50.5 45.5 49.8Q46 49 45.9 48Z"],"Hombros":["M32.5 75.4Q31.8 75.2 29.5 76.1Q27.2 77 26.8 77Q26.2 77 23.8 78.5Q21.2 80 20.1 81.9Q19 83.8 18.8 85.8Q18.5 87.8 19.4 90.1Q20.2 92.5 20.2 94Q20.2 95.5 20.6 96.9Q21 98.2 21.6 99.4Q22.2 100.5 24.1 102.9Q26 105.2 27.8 106.6Q29.5 108 32.1 110.6Q34.8 113.2 35.1 113.4Q35.5 113.5 40.9 107.6Q46.2 101.8 47.2 100.1Q48.2 98.5 49.8 95Q51.2 91.5 51.2 88.9Q51.2 86.2 50.8 85Q50.2 83.8 48.2 81.4Q46.2 79 44.4 77.8Q42.5 76.5 41.5 76.1Q40.5 75.8 39 75.6Q37.5 75.5 35.9 76.1Q34.2 76.8 33.8 76.1Q33.2 75.5 32.5 75.4Z","M17.4 89.4Q17 89.2 16.2 91.8Q15.5 94.2 15.4 98.9Q15.2 103.5 15.8 106.9Q16.2 110.2 16.8 111.2Q17.2 112.2 17.9 112.5Q18.5 112.8 19.2 109.5Q20 106.2 19.9 104.6Q19.8 103 20 102.5Q20.2 102 20.2 101Q20.2 100 19.6 99.1Q19 98.2 19.2 96.8Q19.5 95.2 18.8 93.6Q18 92 17.9 90.8Q17.8 89.5 17.4 89.4Z"],"Antebrazo y agarre":["M41.2 147.6Q40.2 147.2 39.8 148.2Q39.2 149.2 39.1 154Q39 158.8 38.5 159.4Q38 160 38.9 161.2Q39.8 162.5 39.9 163.1Q40 163.8 39.5 164Q39 164.2 37.1 162Q35.2 159.8 33.6 158.2Q32 156.8 31.6 156.9Q31.2 157 31.2 161.4Q31.2 165.8 32.2 168.6Q33.2 171.5 35 174.8Q36.8 178 37.4 178.6Q38 179.2 39.8 182.2Q41.5 185.2 43.4 187.5Q45.2 189.8 45.9 190.9Q46.5 192 49 192Q51.5 192 52.4 192.8Q53.2 193.5 54.5 195.6Q55.8 197.8 55.9 198.4Q56 199 57.2 199.9Q58.5 200.8 59.6 202.6Q60.8 204.5 61.4 205.1Q62 205.8 63.1 207.9Q64.2 210 64.8 211.6Q65.2 213.2 66.1 213.4Q67 213.5 67.8 212.9Q68.5 212.2 68.5 211.2Q68.5 210.2 68 209.5Q67.5 208.8 67.5 208.1Q67.5 207.5 67 205.9Q66.5 204.2 66 203.5Q65.5 202.8 64.5 198.8Q63.5 194.8 63 193.6Q62.5 192.5 62.5 191.8Q62.5 191 62 189.8Q61.5 188.5 61.5 187.2Q61.5 186 61.1 184.6Q60.8 183.2 60.5 180.1Q60.2 177 59.9 176Q59.5 175 59.4 172.9Q59.2 170.8 58.4 168.8Q57.5 166.8 57.5 166.2Q57.5 165.8 57 165Q56.5 164.2 56.5 163.8Q56.5 163.2 54.5 159.9Q52.5 156.5 50.8 154.6Q49 152.8 45.6 150.4Q42.2 148 41.2 147.6Z","M35.1 183.8Q34.5 183.5 34.4 184.5Q34.2 185.5 33.9 186.1Q33.5 186.8 32.9 189.1Q32.2 191.5 32.2 192.2Q32.2 193 34.5 193Q36.8 193 38 193.2Q39.2 193.5 40.4 193.4Q41.5 193.2 41.6 192.9Q41.8 192.5 38.8 188.2Q35.8 184 35.1 183.8Z","M50 192.8Q48.2 192.8 48 193.1Q47.8 193.5 48 194.1Q48.2 194.8 50.2 197.6Q52.2 200.5 53.1 201.4Q54 202.2 57.6 207.8Q61.2 213.2 62 214.1Q62.8 215 63.5 215Q64.2 215 64.5 214.6Q64.8 214.2 64.5 212.8Q64.2 211.2 63 208.8Q61.8 206.2 59.8 203.5Q57.8 200.8 57.2 200.6Q56.8 200.5 56.2 200Q55.8 199.5 54.9 197.5Q54 195.5 52.9 194.1Q51.8 192.8 50 192.8Z"],"Isquiosurales":["M25.5 260.6Q25 260.5 24.6 262.1Q24.2 263.8 24.1 268.9Q24 274 24.6 279.2Q25.2 284.5 25.6 285.8Q26 287 26.4 287.1Q26.8 287.2 27.1 286.6Q27.5 286 28 286Q28.5 286 28.9 285.5Q29.2 285 30.1 285.1Q31 285.2 31.4 284.5Q31.8 283.8 31.8 283Q31.8 282.2 32.5 280.8Q33.2 279.2 33.2 273.6Q33.2 268 32.8 266.4Q32.2 264.8 31 264.8Q29.8 264.8 28.8 264Q27.8 263.2 27.5 262.6Q27.2 262 26.6 261.4Q26 260.8 25.5 260.6Z","M28.1 248.4Q27 248.2 26.6 248.6Q26.2 249 26.2 251Q26.2 253 25.9 253.9Q25.5 254.8 25.8 257.4Q26 260 27.2 261.6Q28.5 263.2 29.4 263.9Q30.2 264.5 30.6 264.5Q31 264.5 31.5 263.4Q32 262.2 31.6 260.6Q31.2 259 31.4 257.5Q31.5 256 31.1 255.1Q30.8 254.2 30.8 253.5Q30.8 252.8 30.4 252.1Q30 251.5 30.1 251Q30.2 250.5 29.8 249.5Q29.2 248.5 28.1 248.4Z"],"Gemelos y tobillo":["M32.1 339.1Q31.2 338.2 29.8 338.5Q28.2 338.8 25.6 340.5Q23 342.2 21.6 343.6Q20.2 345 18.2 348.8Q16.2 352.5 14.8 357Q13.2 361.5 13.2 367.6Q13.2 373.8 13.8 375.5Q14.2 377.2 15.2 379.5Q16.2 381.8 17.8 383Q19.2 384.2 20.5 384.8Q21.8 385.2 22.4 385.2Q23 385.2 24 384.8Q25 384.2 26.9 382.2Q28.8 380.2 30.1 377.9Q31.5 375.5 33.5 370.4Q35.5 365.2 36.2 364.2Q37 363.2 36.8 357.4Q36.5 351.5 36 350.4Q35.5 349.2 35.5 347.9Q35.5 346.5 34.2 343.2Q33 340 32.1 339.1Z","M46.4 346.1Q45 345.8 44.6 346Q44.2 346.2 43.6 348.1Q43 350 42.5 350.8Q42 351.5 42 352.9Q42 354.2 41.2 357Q40.5 359.8 40 372Q39.5 384.2 40.4 384.2Q41.2 384.2 42.4 385.5Q43.5 386.8 43.8 386.8Q44 386.8 44.4 386.1Q44.8 385.5 45.8 379Q46.8 372.5 47.2 371.8Q47.8 371 47.8 365.8Q47.8 360.5 48 359Q48.2 357.5 48 352Q47.8 346.5 46.4 346.1Z","M38.5 360.5Q38.2 360.2 37.8 360.4Q37.2 360.5 37.2 362.8Q37.2 365 36.4 365.8Q35.5 366.5 34.8 368.2Q34 370 34 370.5Q34 371 33.5 371.8Q33 372.5 33 374.1Q33 375.8 32.6 376.4Q32.2 377 31.5 377.5Q30.8 378 30.5 379.4Q30.2 380.8 29.1 382.2Q28 383.8 26.6 385Q25.2 386.2 24.5 386.6Q23.8 387 22.9 387Q22 387 21.5 386.2Q21 385.5 20.4 385.6Q19.8 385.8 19.4 385.1Q19 384.5 18.4 384.5Q17.8 384.5 19.9 394.6Q22 404.8 22.8 409.9Q23.5 415 23.9 415.6Q24.2 416.2 24.4 421Q24.5 425.8 24.9 426.8Q25.2 427.8 26.2 428.6Q27.2 429.5 28.2 430Q29.2 430.5 29.9 430.4Q30.5 430.2 31.1 429.5Q31.8 428.8 32.1 427.5Q32.5 426.2 33.5 424.5Q34.5 422.8 34.5 422.1Q34.5 421.5 34.9 420.8Q35.2 420 35.4 413.5Q35.5 407 35.9 406.1Q36.2 405.2 36.4 398.1Q36.5 391 36.9 390.1Q37.2 389.2 37.4 383.2Q37.5 377.2 38.4 376.9Q39.2 376.5 39.5 372.1Q39.8 367.8 39.2 367.1Q38.8 366.5 38.8 363.6Q38.8 360.8 38.5 360.5Z","M41.2 385.2Q40.8 385 40.1 386.4Q39.5 387.8 39.5 389.4Q39.5 391 39 392Q38.5 393 38.4 399.4Q38.2 405.8 37.9 406.9Q37.5 408 37.5 414.1Q37.5 420.2 38.2 420.5Q39 420.8 39.6 421.8Q40.2 422.8 40.8 422.9Q41.2 423 41.4 422.5Q41.5 422 41.1 418.4Q40.8 414.8 41 413.6Q41.2 412.5 41.4 406.8Q41.5 401 41.9 400.4Q42.2 399.8 42.4 397.2Q42.5 394.8 42.8 394.1Q43 393.5 43 390.4Q43 387.2 42.4 386.4Q41.8 385.5 41.2 385.2Z"],"_":["M47.1 44.2Q46.8 44 46.6 46.5Q46.5 49 46 49.8Q45.5 50.5 45.9 52.6Q46.2 54.8 45.2 56.2Q44.2 57.8 44.2 58.4Q44.2 59 43.9 59.6Q43.5 60.2 43.5 61.8Q43.5 63.2 42.9 64.4Q42.2 65.5 41.8 65.9Q41.2 66.2 40.8 67.5Q40.2 68.8 38.9 70.8Q37.5 72.8 37.9 73.1Q38.2 73.5 39.4 73.6Q40.5 73.8 40.9 74Q41.2 74.2 42.5 74.2Q43.8 74.2 44.9 75.1Q46 76 48.2 76.6Q50.5 77.2 51.8 78.1Q53 79 53.5 79Q54 79 53.8 77.2Q53.5 75.5 52.6 75.2Q51.8 75 51.4 74.5Q51 74 50 71.2Q49 68.5 49.1 66.8Q49.2 65 48.5 62.4Q47.8 59.8 47.8 58.6Q47.8 57.5 48.2 56.8Q48.8 56 48.8 54.6Q48.8 53.2 49.2 53.1Q49.8 53 51.1 54.4Q52.5 55.8 54.1 56.8Q55.8 57.8 56.5 58Q57.2 58.2 57.5 57.9Q57.8 57.5 56.2 56.8Q54.8 56 52.5 54Q50.2 52 49.2 50.5Q48.2 49 47.9 46.8Q47.5 44.5 47.1 44.2Z","M36.9 8.5Q34.8 9.5 32.6 11.5Q30.5 13.5 29.1 15.8Q27.8 18 27.1 19.9Q26.5 21.8 26.2 24.1Q26 26.5 26.2 30.9Q26.5 35.2 26.9 35.9Q27.2 36.5 27.4 37.4Q27.5 38.2 29.5 42.4Q31.5 46.5 32.1 49.1Q32.8 51.8 33.1 52.1Q33.5 52.5 35.9 51.9Q38.2 51.2 39.6 50.5Q41 49.8 42.4 48.2Q43.8 46.8 44.2 44.6Q44.8 42.5 43.1 40.1Q41.5 37.8 41.2 36.1Q41 34.5 41.4 33.1Q41.8 31.8 42.6 30.9Q43.5 30 44.4 29.9Q45.2 29.8 46.1 30.5Q47 31.2 46.8 31.5Q46.5 31.8 45.5 31.8Q44.5 31.8 44.1 32.1Q43.8 32.5 43.6 34.8Q43.5 37 44.1 38.2Q44.8 39.5 45.5 40.2Q46.2 41 47.1 41.2Q48 41.5 48.5 42Q49 42.5 49.8 45.5Q50.5 48.5 51.4 49.9Q52.2 51.2 53.2 52.2Q54.2 53.2 58.1 55.2Q62 57.2 64.9 57.2Q67.8 57.2 68 56.9Q68.2 56.5 68.4 55.1Q68.5 53.8 68.9 53.1Q69.2 52.5 69.2 50.8Q69.2 49 69.9 47.8Q70.5 46.5 70.5 45.1Q70.5 43.8 71.9 42.6Q73.2 41.5 73.2 40.8Q73.2 40 71.4 35.9Q69.5 31.8 69.9 30.5Q70.2 29.2 70.2 27.6Q70.2 26 69.8 24.5Q69.2 23 69.2 22.2Q69.2 21.5 67.8 18.5Q66.2 15.5 64.4 13.5Q62.5 11.5 61 10.5Q59.5 9.5 57 8.5Q54.5 7.5 52.1 7Q49.8 6.5 46.4 6.5Q43 6.5 41 7Q39 7.5 36.9 8.5Z","M50 54.1Q49.5 54 49.4 55Q49.2 56 48.8 56.9Q48.2 57.8 48.2 58.8Q48.2 59.8 48.6 60.6Q49 61.5 49.1 62.9Q49.2 64.2 49.6 64.9Q50 65.5 50.1 66.9Q50.2 68.2 50.6 68.9Q51 69.5 51 70.2Q51 71 51.4 71.6Q51.8 72.2 51.8 73.1Q51.8 74 52 74.1Q52.2 74.2 52.8 73.9Q53.2 73.5 53.2 71Q53.2 68.5 53.9 67.2Q54.5 66 54.5 65Q54.5 64 55.8 61.8Q57 59.5 57 59.1Q57 58.8 55.2 57.9Q53.5 57 52 55.6Q50.5 54.2 50 54.1Z","M69.8 215.2Q69 215 67.1 215.9Q65.2 216.8 64.9 217.1Q64.5 217.5 64.5 218.1Q64.5 218.8 64 219.6Q63.5 220.5 63.5 221.2Q63.5 222 64.1 222.5Q64.8 223 65 223.8Q65.2 224.5 65.4 227.4Q65.5 230.2 65.9 230.9Q66.2 231.5 66.9 234Q67.5 236.5 68.9 239.1Q70.2 241.8 70.9 243.8Q71.5 245.8 72 245.6Q72.5 245.5 72 243.5Q71.5 241.5 72.1 241.2Q72.8 241 73.4 241.9Q74 242.8 74.6 245.2Q75.2 247.8 75.6 247.9Q76 248 76.2 246.8Q76.5 245.5 76.1 243.5Q75.8 241.5 76.4 241Q77 240.5 77.4 240.9Q77.8 241.2 78.4 244.5Q79 247.8 79.1 250.8Q79.2 253.8 79.6 253.9Q80 254 80.4 253.2Q80.8 252.5 80.8 250Q80.8 247.5 79.9 243.2Q79 239 79.2 238.4Q79.5 237.8 79.4 235.9Q79.2 234 74.9 224.8Q70.5 215.5 69.8 215.2Z","M21.1 446.2Q20.8 448 21.1 450.2Q21.5 452.5 22.2 453Q23 453.5 24.4 453.9Q25.8 454.2 30.9 454.2Q36 454.2 37.8 453.8Q39.5 453.2 43.5 453.2Q47.5 453.2 50.6 453.8Q53.8 454.2 60.6 454.4Q67.5 454.5 74.4 454Q81.2 453.5 81.8 453.1Q82.2 452.8 82.2 452.2Q82.2 451.8 81.6 451.2Q81 450.8 77 450Q73 449.2 69.4 447.9Q65.8 446.5 55 440.4Q44.2 434.2 43.2 432.6Q42.2 431 42.2 430.4Q42.2 429.8 41.6 428.1Q41 426.5 39.2 424.5Q37.5 422.5 37.1 422.6Q36.8 422.8 36.5 423.8Q36.2 424.8 34.4 428.1Q32.5 431.5 32.1 433.1Q31.8 434.8 31.9 436.2Q32 437.8 32.4 438.9Q32.8 440 32.6 440.5Q32.5 441 32 441.2Q31.5 441.5 31 441.1Q30.5 440.8 30 439.6Q29.5 438.5 29.4 436.9Q29.2 435.2 28.9 434.1Q28.5 433 27.2 432Q26 431 25.5 431Q25 431 24.8 431.2Q24.5 431.5 24.5 433.8Q24.5 436 23 440.2Q21.5 444.5 21.1 446.2Z"],"Bíceps":["M48.5 104.6Q48 103.5 47.8 103.5Q47.5 103.5 45.8 105.4Q44 107.2 41.5 110.4Q39 113.5 38.4 117Q37.8 120.5 37.8 121.2Q37.8 122 38.1 122.9Q38.5 123.8 38.5 125.8Q38.5 127.8 38.9 128.4Q39.2 129 39.4 133Q39.5 137 39.9 137.6Q40.2 138.2 40.2 140.8Q40.2 143.2 40.8 144Q41.2 144.8 43.9 146.8Q46.5 148.8 47 148.8Q47.5 148.8 47.8 148.4Q48 148 48.2 146.6Q48.5 145.2 48.9 144.6Q49.2 144 49.2 143.1Q49.2 142.2 49.9 141Q50.5 139.8 50.5 138.9Q50.5 138 51 136.8Q51.5 135.5 51.5 128.5Q51.5 121.5 51 117.6Q50.5 113.8 49.6 111.1Q48.8 108.5 48.9 107.1Q49 105.8 48.5 104.6Z"],"Tríceps":["M23 105Q22.5 105 22 106Q21.5 107 21.4 109Q21.2 111 20.9 112Q20.5 113 20.5 119.1Q20.5 125.2 21.4 127.8Q22.2 130.2 23.2 132.1Q24.2 134 25.2 137Q26.2 140 27.2 142Q28.2 144 28.8 146.2Q29.2 148.5 30.4 150Q31.5 151.5 32 153Q32.5 154.5 34.2 156.2Q36 158 36.1 158.4Q36.2 158.8 36.6 158.9Q37 159 37.2 153.8Q37.5 148.5 37.9 147.6Q38.2 146.8 38.2 145.1Q38.2 143.5 37.9 140.9Q37.5 138.2 37.4 134.1Q37.2 130 36.9 128.9Q36.5 127.8 36.4 125.8Q36.2 123.8 35.8 122.6Q35.2 121.5 34.9 119.8Q34.5 118 33.8 116.6Q33 115.2 33 114.8Q33 114.2 28.2 109.6Q23.5 105 23 105Z"],"Core":["M58 131.1Q56.8 131 56.1 131.6Q55.5 132.2 55.2 134.9Q55 137.5 54.6 138.1Q54.2 138.8 53.1 143.9Q52 149 53.9 151.2Q55.8 153.5 58.5 159.1Q61.2 164.8 62.4 168.4Q63.5 172 64 176.8Q64.5 181.5 65.2 185.8Q66 190 66.4 191.2Q66.8 192.5 68 193.6Q69.2 194.8 69.8 194.9Q70.2 195 70.4 193.1Q70.5 191.2 70.4 187.2Q70.2 183.2 70 182.8Q69.8 182.2 69.6 176.2Q69.5 170.2 69 168.8Q68.5 167.2 68.9 166.4Q69.2 165.5 69.2 160.4Q69.2 155.2 69 153.9Q68.8 152.5 69.1 152Q69.5 151.5 69.4 149.9Q69.2 148.2 69.5 143.5Q69.8 138.8 69.6 138.2Q69.5 137.8 68.9 137Q68.2 136.2 66.6 135.1Q65 134 62.1 132.6Q59.2 131.2 58 131.1Z","M56.2 117.1Q55.8 117 55.8 122.6Q55.8 128.2 56 129.1Q56.2 130 56.8 130.4Q57.2 130.8 58.4 130.8Q59.5 130.8 61.8 132Q64 133.2 64.9 133.5Q65.8 133.8 66.2 134.2Q66.8 134.8 67.6 135Q68.5 135.2 69.1 133.9Q69.8 132.5 69.8 131.6Q69.8 130.8 70.8 129.2Q71.8 127.8 71.8 127.4Q71.8 127 70.4 126.5Q69 126 65.5 124.1Q62 122.2 59.4 119.8Q56.8 117.2 56.2 117.1Z","M77.5 127.8Q76.8 126.8 75.8 126.9Q74.8 127 73.6 128.2Q72.5 129.5 72 130.5Q71.5 131.5 71.2 133.9Q71 136.2 71.6 138.1Q72.2 140 72.6 140.2Q73 140.5 74.8 140.5Q76.5 140.5 77.2 140.1Q78 139.8 78.5 139.1Q79 138.5 79 136.2Q79 134 78.8 133.4Q78.5 132.8 78.4 130.8Q78.2 128.8 77.5 127.8Z","M78.6 143.1Q78.5 142 76.8 142.5Q75 143 73.9 143Q72.8 143 72.2 143.4Q71.8 143.8 71.5 144.8Q71.2 145.8 71.2 149.2Q71.2 152.8 71.6 153.1Q72 153.5 74 153.8Q76 154 76.6 153.6Q77.2 153.2 77.8 152.1Q78.2 151 78.5 147.6Q78.8 144.2 78.6 143.1Z","M72.6 156.2Q71.8 156 71.5 156.9Q71.2 157.8 71.2 163.1Q71.2 168.5 71.6 169Q72 169.5 73.5 170.4Q75 171.2 75.5 171.2Q76 171.2 76.6 169Q77.2 166.8 77.2 161.6Q77.2 156.5 75.4 156.5Q73.5 156.5 72.6 156.2Z","M72.4 172.1Q71.8 172 71.6 175.9Q71.5 179.8 72 184.1Q72.5 188.5 72.5 191.5Q72.5 194.5 72.2 195.5Q72 196.5 72.8 197.5Q73.5 198.5 73.9 198.5Q74.2 198.5 74.8 197.1Q75.2 195.8 75.2 194.2Q75.2 192.8 75.8 191.2Q76.2 189.8 76.4 183.5Q76.5 177.2 76.2 175.8Q76 174.2 74.5 173.2Q73 172.2 72.4 172.1Z"],"Glúteos":["M40.2 195.8Q39.2 195.2 35.9 195.4Q32.5 195.5 31.1 196.2Q29.8 197 28.4 198.4Q27 199.8 25.2 202.2Q23.5 204.8 22.5 206.8Q21.5 208.8 20.4 212.1Q19.2 215.5 18.8 218.8Q18.2 222 18.4 225.6Q18.5 229.2 19 230.4Q19.5 231.5 19.5 232.4Q19.5 233.2 21 237Q22.5 240.8 23.9 242.4Q25.2 244 26.4 244.6Q27.5 245.2 28.2 244.9Q29 244.5 29.1 243.8Q29.2 243 29.9 242Q30.5 241 31.5 238.4Q32.5 235.8 34.6 231.6Q36.8 227.5 39.1 224.1Q41.5 220.8 44.6 217.9Q47.8 215 49.5 214.2Q51.2 213.5 53 213.6Q54.8 213.8 55.1 213.5Q55.5 213.2 55.5 212.8Q55.5 212.2 54.5 210.4Q53.5 208.5 49.5 203.4Q45.5 198.2 43.9 197.2Q42.2 196.2 41.8 196.2Q41.2 196.2 40.2 195.8Z"]},"lines":[],"knees":[]}},"F":{"front":{"w":203,"h":423,"groups":{"_":["M113.6 10Q112.8 9.2 110.8 8.2Q108.8 7.2 106.1 6.6Q103.5 6 102.9 5.5Q102.2 5 101.6 5Q101 5 100.1 5.5Q99.2 6 97.8 6.1Q96.2 6.2 94.6 6.9Q93 7.5 90.6 9Q88.2 10.5 87 11.9Q85.8 13.2 83.5 17.4Q81.2 21.5 80.8 24.4Q80.2 27.2 78.8 29.8Q77.2 32.2 76.8 34Q76.2 35.8 76 38.5Q75.8 41.2 76 43.4Q76.2 45.5 76.6 46.4Q77 47.2 77.1 48.4Q77.2 49.5 77.6 50.1Q78 50.8 78 51.8Q78 52.8 77.8 53.1Q77.5 53.5 77.4 54.6Q77.2 55.8 76.6 57Q76 58.2 75 59.5Q74 60.8 74.2 61.1Q74.5 61.5 76.4 61.8Q78.2 62 80.9 59.8Q83.5 57.5 84.5 55.9Q85.5 54.2 85.5 53.8Q85.5 53.2 83.9 49.6Q82.2 46 82.4 45Q82.5 44 81.6 42.2Q80.8 40.5 80.8 38.1Q80.8 35.8 81.4 35.1Q82 34.5 82.8 35.4Q83.5 36.2 83 37Q82.5 37.8 82.6 39Q82.8 40.2 83.2 40.2Q83.8 40.2 83.8 39.2Q83.8 38.2 84.1 38Q84.5 37.8 84.9 38.2Q85.2 38.8 85.2 40.1Q85.2 41.5 85.8 42.2Q86.2 43 86.9 45.1Q87.5 47.2 88.6 49.6Q89.8 52 90.6 53.2Q91.5 54.5 93.2 56.2Q95 58 97.1 59.1Q99.2 60.2 101.2 60.2Q103.2 60.2 105 59.2Q106.8 58.2 108.9 56.2Q111 54.2 112.6 51.6Q114.2 49 115 46.4Q115.8 43.8 117.1 43Q118.5 42.2 119 40.9Q119.5 39.5 119.5 38.4Q119.5 37.2 118.4 36.1Q117.2 35 116.9 31.6Q116.5 28.2 115.1 25.1Q113.8 22 114 21.2Q114.2 20.5 113.9 19.8Q113.5 19 113.9 18.4Q114.2 17.8 114.4 16.4Q114.5 15 114.9 14.4Q115.2 13.8 114.9 13.1Q114.5 12.5 114.5 11.6Q114.5 10.8 113.6 10Z","M121.5 23Q121 22.8 120.8 23Q120.5 23.2 120.6 26.5Q120.8 29.8 121.2 31.1Q121.8 32.5 122.6 33.8Q123.5 35 123.5 37.6Q123.5 40.2 122.5 42.4Q121.5 44.5 120.4 46.1Q119.2 47.8 118.5 50.1Q117.8 52.5 117.1 53.6Q116.5 54.8 118.9 57.1Q121.2 59.5 123.2 60.5Q125.2 61.5 126.2 61.5Q127.2 61.5 127.6 61.2Q128 61 128 60.6Q128 60.2 126.8 58.2Q125.5 56.2 125.5 55.1Q125.5 54 125.9 53.5Q126.2 53 126.2 52.4Q126.2 51.8 125.9 51.2Q125.5 50.8 125.5 49.6Q125.5 48.5 126 47.2Q126.5 46 126.5 40.1Q126.5 34.2 126 33.4Q125.5 32.5 125.4 31.8Q125.2 31 123.9 28.9Q122.5 26.8 122.5 25.5Q122.5 24.2 122.2 23.8Q122 23.2 121.5 23Z","M96.1 63.1Q93 61.8 92.6 62Q92.2 62.2 92.2 63.2Q92.2 64.2 92.8 65.1Q93.2 66 93.2 66.6Q93.2 67.2 93.8 68.2Q94.2 69.2 94.2 70Q94.2 70.8 94.8 71.6Q95.2 72.5 95.2 73.1Q95.2 73.8 96.2 76Q97.2 78.2 97.2 78.8Q97.2 79.2 97.8 80Q98.2 80.8 98.2 81.5Q98.2 82.2 99.1 84.4Q100 86.5 100.1 87.5Q100.2 88.5 100.6 88.9Q101 89.2 101.4 89.2Q101.8 89.2 102.2 88.5Q102.8 87.8 102.8 87.2Q102.8 86.8 104.6 81.8Q106.5 76.8 107.5 72.4Q108.5 68 109.1 66.5Q109.8 65 110.4 64.6Q111 64.2 110.5 63.1Q110 62 109.5 62Q109 62 106.6 63.2Q104.2 64.5 101.8 64.5Q99.2 64.5 96.1 63.1Z","M112.4 66.9Q112.2 66 111.9 66.2Q111.5 66.5 111.5 67.4Q111.5 68.2 110.9 68.8Q110.2 69.2 109.1 73.5Q108 77.8 106.6 81.1Q105.2 84.5 105.2 85.4Q105.2 86.2 105.5 86.4Q105.8 86.5 106.8 86Q107.8 85.5 110.8 84.9Q113.8 84.2 113.1 81.6Q112.5 79 112.8 76.8Q113 74.5 112.9 72.4Q112.8 70.2 113 69.6Q113.2 69 112.9 68.4Q112.5 67.8 112.4 66.9Z","M12 211.1Q10.5 210.8 10 212.9Q9.5 215 9.4 216.9Q9.2 218.8 8.4 221.6Q7.5 224.5 7.5 225.5Q7.5 226.5 7 227.9Q6.5 229.2 6.4 230.6Q6.2 232 6.8 233.4Q7.2 234.8 7.4 236.2Q7.5 237.8 7.9 238.5Q8.2 239.2 8.4 240.4Q8.5 241.5 9.1 242.8Q9.8 244 12.1 246.2Q14.5 248.5 15.2 248.8Q16 249 16 248.4Q16 247.8 13.8 243.5Q11.5 239.2 11.4 235.9Q11.2 232.5 12 230.6Q12.8 228.8 13.5 228Q14.2 227.2 14.8 227.2Q15.2 227.2 16 228.5Q16.8 229.8 17.4 229.8Q18 229.8 18.2 225.4Q18.5 221 17 217Q15.5 213 14.5 212.2Q13.5 211.5 12 211.1Z","M194.4 217.5Q193.2 210.5 191.5 210.9Q189.8 211.2 189 211.9Q188.2 212.5 187.9 213.9Q187.5 215.2 186.1 218.2Q184.8 221.2 184.8 222.8Q184.8 224.2 185 224.8Q185.2 225.2 185.5 228.1Q185.8 231 186 231Q186.2 231 186.8 229.6Q187.2 228.2 187.6 227.9Q188 227.5 188.6 227.4Q189.2 227.2 190.1 228Q191 228.8 191.5 229.6Q192 230.5 192.4 232.1Q192.8 233.8 192.6 236.1Q192.5 238.5 191.2 241Q190 243.5 188.8 245.4Q187.5 247.2 187.2 247.9Q187 248.5 187.1 248.8Q187.2 249 188.8 248.2Q190.2 247.5 191.8 246.1Q193.2 244.8 194.2 242.6Q195.2 240.5 195.2 239.6Q195.2 238.8 196.2 235.6Q197.2 232.5 197.2 231.2Q197.2 230 196.4 227.2Q195.5 224.5 194.4 217.5Z","M50.1 392.4Q48.8 393.5 48.1 394.6Q47.5 395.8 47.6 397.9Q47.8 400 48.2 399.9Q48.8 399.8 49.2 399.1Q49.8 398.5 50.6 398Q51.5 397.5 52.2 397.5Q53 397.5 54.9 399Q56.8 400.5 57.2 400.4Q57.8 400.2 57.9 398.1Q58 396 57.6 395Q57.2 394 56.1 392.8Q55 391.5 54.5 391.4Q54 391.2 53.5 391.9Q53 392.5 52.5 391.9Q52 391.2 51.8 391.2Q51.5 391.2 50.1 392.4Z","M148.5 392.2Q147.5 391.8 146.9 392.4Q146.2 393 145.4 395.2Q144.5 397.5 144.5 398.1Q144.5 398.8 145.1 400.5Q145.8 402.2 146 402.2Q146.2 402.2 147.5 400.9Q148.8 399.5 149.1 399.5Q149.5 399.5 149.6 400Q149.8 400.5 148.1 402.6Q146.5 404.8 146 406.9Q145.5 409 144.5 411.4Q143.5 413.8 143.6 415Q143.8 416.2 144.5 416.8Q145.2 417.2 148.6 417.4Q152 417.5 152.8 417.1Q153.5 416.8 154.8 417Q156 417.2 160 417.1Q164 417 164.2 416.4Q164.5 415.8 164.1 415.1Q163.8 414.5 161.1 411.8Q158.5 409 156.8 405.9Q155 402.8 153.4 401.4Q151.8 400 151.9 399.5Q152 399 152.4 399Q152.8 399 153.6 399.6Q154.5 400.2 154.9 400.1Q155.2 400 155.2 398.2Q155.2 396.5 154.5 395Q153.8 393.5 152.4 392.5Q151 391.5 150.8 391.5Q150.5 391.5 150 392.1Q149.5 392.8 148.5 392.2Z","M56.8 405.4Q56.2 402.5 54.8 401Q53.2 399.5 52.5 399.5Q51.8 399.5 49.5 401.5Q47.2 403.5 45.2 406.9Q43.2 410.2 40.9 412.5Q38.5 414.8 38.4 415.4Q38.2 416 39 416.4Q39.8 416.8 45 416.6Q50.2 416.5 51.5 417Q52.8 417.5 54.6 417.5Q56.5 417.5 57.4 417.2Q58.2 417 58.8 416.4Q59.2 415.8 59.2 414.5Q59.2 413.2 58.2 410.8Q57.2 408.2 56.8 405.4Z","M115.8 12.1Q115.2 12 115.5 13Q115.8 14 115.4 14.5Q115 15 115 16Q115 17 114.6 17.8Q114.2 18.5 114.5 19.5Q114.8 20.5 114.6 21.5Q114.5 22.5 115.4 24.2Q116.2 26 116.6 27.5Q117 29 117.4 29.1Q117.8 29.2 117.9 28.1Q118 27 117.1 23.6Q116.2 20.2 116.2 19.2Q116.2 18.2 116.5 18Q116.8 17.8 117.2 17.9Q117.8 18 118.9 19.4Q120 20.8 120.4 20.2Q120.8 19.8 119 16.6Q117.2 13.5 116.8 12.9Q116.2 12.2 115.8 12.1Z","M91.9 71Q91.2 70.8 91.2 73Q91.2 75.2 91.6 76Q92 76.8 92 77.5Q92 78.2 92.6 80.4Q93.2 82.5 93.1 83.6Q93 84.8 94.9 85.5Q96.8 86.2 96.6 84.2Q96.5 82.2 96 80.8Q95.5 79.2 95 78.5Q94.5 77.8 94.5 77.1Q94.5 76.5 94 75.4Q93.5 74.2 93 73.6Q92.5 73 92.5 72.1Q92.5 71.2 91.9 71Z"],"Trapecios":["M90.6 72.5Q90.5 69.8 90 69.5Q89.5 69.2 88.1 70.4Q86.8 71.5 83.1 73.2Q79.5 75 79.4 75.4Q79.2 75.8 79.8 76.1Q80.2 76.5 80.2 76.8Q80.2 77 78.4 78.1Q76.5 79.2 76.1 80Q75.8 80.8 76 81Q76.2 81.2 77.5 81.2Q78.8 81.2 79.9 81.8Q81 82.2 81.6 82.2Q82.2 82.2 83.4 82.8Q84.5 83.2 86.8 83.8Q89 84.2 90.5 84.2Q92 84.2 92.4 83.9Q92.8 83.5 92.8 83Q92.8 82.5 92.1 80.4Q91.5 78.2 91.5 77.5Q91.5 76.8 91.1 76Q90.8 75.2 90.6 72.5Z","M113.6 70.5Q113.2 70.8 113.5 71.8Q113.8 72.8 113.5 76.1Q113.2 79.5 113.5 80.9Q113.8 82.2 114.1 82.6Q114.5 83 115.1 83.2Q115.8 83.5 117.9 83.4Q120 83.2 123.2 82.4Q126.5 81.5 127.9 81.5Q129.2 81.5 130.1 81Q131 80.5 131.9 80.5Q132.8 80.5 133.1 80.2Q133.5 80 133.2 79.5Q133 79 130.9 78.5Q128.8 78 124.5 76.1Q120.2 74.2 118.4 73.2Q116.5 72.2 115.2 71.2Q114 70.2 113.6 70.5Z","M78.9 76.9Q79 76.5 78.8 76.2Q78.5 76 77.9 76Q77.2 76 73.5 77.4Q69.8 78.8 69.4 79.4Q69 80 69.8 80.2Q70.5 80.5 72.1 80.5Q73.8 80.5 76.2 78.9Q78.8 77.2 78.9 76.9Z"],"Hombros":["M71.6 83.6Q71.8 82.8 68.9 81.8Q66 80.8 60.8 81Q55.5 81.2 52.9 82.4Q50.2 83.5 48.4 84.9Q46.5 86.2 45.6 87.2Q44.8 88.2 44 89.6Q43.2 91 42 95.5Q40.8 100 40.8 102Q40.8 104 41.1 107Q41.5 110 42.1 110.1Q42.8 110.2 46 107.9Q49.2 105.5 52.5 103.5Q55.8 101.5 58.4 99.4Q61 97.2 65.2 92.6Q69.5 88 70.5 86.2Q71.5 84.5 71.6 83.6Z","M133.4 82Q131.5 82.8 131.4 83.6Q131.2 84.5 131.8 85.5Q132.2 86.5 134 88.9Q135.8 91.2 138 93.8Q140.2 96.2 142.9 98.4Q145.5 100.5 151.8 104.8Q158 109 158.4 109.5Q158.8 110 159.5 110.4Q160.2 110.8 160.8 110.6Q161.2 110.5 161.8 106.2Q162.2 102 161.9 99.6Q161.5 97.2 161.1 96.5Q160.8 95.8 160.6 94.6Q160.5 93.5 159.8 92Q159 90.5 157 87.9Q155 85.2 153.5 84.2Q152 83.2 149.2 82.2Q146.5 81.2 140.9 81.2Q135.2 81.2 133.4 82Z"],"Pecho":["M61.2 99.6Q60 101 60.2 103.1Q60.5 105.2 62.1 108.1Q63.8 111 64.5 111.9Q65.2 112.8 68.8 115.1Q72.2 117.5 75.4 118.4Q78.5 119.2 81.4 119.2Q84.2 119.2 85.9 118.9Q87.5 118.5 88.2 117.9Q89 117.2 90.1 116.8Q91.2 116.2 92.2 116.2Q93.2 116.2 95.5 114.5Q97.8 112.8 98.4 112.5Q99 112.2 99.5 111.8Q100 111.2 100.1 110.8Q100.2 110.2 100.4 102.2Q100.5 94.2 100.1 93Q99.8 91.8 98.5 90.2Q97.2 88.8 93.6 87.5Q90 86.2 87.4 86.1Q84.8 86 84.1 85.6Q83.5 85.2 82.2 85.2Q81 85.2 80.2 84.8Q79.5 84.2 76.4 83.8Q73.2 83.2 73 83.4Q72.8 83.5 72.9 84.5Q73 85.5 71.4 88.2Q69.8 91 68.1 93Q66.5 95 64.5 96.6Q62.5 98.2 61.2 99.6Z","M141.9 103.4Q142.2 101 138.8 97.5Q135.2 94 134.1 91.9Q133 89.8 130.6 86.6Q128.2 83.5 125 84Q121.8 84.5 121.1 84.9Q120.5 85.2 119.1 85.2Q117.8 85.2 116.6 85.8Q115.5 86.2 114.8 86.2Q114 86.2 112.5 86.8Q111 87.2 110.1 87.2Q109.2 87.2 107.6 87.9Q106 88.5 105 89.2Q104 90 103.2 91.8Q102.5 93.5 102.4 100.8Q102.2 108 102.5 109.4Q102.8 110.8 103.1 111.6Q103.5 112.5 104 113Q104.5 113.5 108.1 115.5Q111.8 117.5 114.5 118.1Q117.2 118.8 121.2 118.6Q125.2 118.5 126.9 118Q128.5 117.5 131.9 115.8Q135.2 114 137.5 111.8Q139.8 109.5 140.6 107.6Q141.5 105.8 141.9 103.4Z","M63 112.2Q62.8 112.5 63.8 115.2Q64.8 118 66.5 120Q68.2 122 69.8 123.1Q71.2 124.2 74.1 125.1Q77 126 80.2 126Q83.5 126 86.8 125.1Q90 124.2 92.2 123Q94.5 121.8 95.8 120.4Q97 119 97.5 118Q98 117 98 116Q98 115 97.5 114.9Q97 114.8 95.1 115.8Q93.2 116.8 91.8 117Q90.2 117.2 89 118.1Q87.8 119 86 119.4Q84.2 119.8 81.4 119.8Q78.5 119.8 75.4 118.9Q72.2 118 70.5 117Q68.8 116 66.5 114.1Q64.2 112.2 63.8 112.1Q63.2 112 63 112.2Z","M139.5 112.6Q140 110.8 139.5 110.8Q139 110.8 136.5 113Q134 115.2 131.2 116.6Q128.5 118 126.1 118.6Q123.8 119.2 119.6 119.1Q115.5 119 114.8 118.6Q114 118.2 112.9 118.1Q111.8 118 109.2 116.5Q106.8 115 105.9 115Q105 115 104.8 115.5Q104.5 116 104.9 116.9Q105.2 117.8 106.6 119.5Q108 121.2 111.8 123.1Q115.5 125 117.9 125.2Q120.2 125.5 123.8 125.4Q127.2 125.2 129.6 124.4Q132 123.5 133.6 122.1Q135.2 120.8 137.1 117.6Q139 114.5 139.5 112.6Z"],"Bíceps":["M58 103.6Q57.8 103.2 57.2 103.2Q56.8 103.2 55.6 104.1Q54.5 105 53.4 105.5Q52.2 106 51.8 106.8Q51.2 107.5 49.4 108.5Q47.5 109.5 45.4 111Q43.2 112.5 42.2 112.5Q41.2 112.5 39.8 114.9Q38.2 117.2 37.2 119.6Q36.2 122 36.2 122.6Q36.2 123.2 35.8 124Q35.2 124.8 35.2 125.5Q35.2 126.2 34.8 127.4Q34.2 128.5 33.8 132.1Q33.2 135.8 32.8 136.6Q32.2 137.5 32.2 139.1Q32.2 140.8 31.9 141.4Q31.5 142 31.5 143.9Q31.5 145.8 32.4 145.8Q33.2 145.8 33.6 146.1Q34 146.5 34.1 152.1Q34.2 157.8 34.6 157.8Q35 157.8 38.2 154.8Q41.5 151.8 45.4 145.5Q49.2 139.2 51.9 133.6Q54.5 128 55.5 125.2Q56.5 122.5 56.5 121.9Q56.5 121.2 57 120.4Q57.5 119.5 57.5 118.9Q57.5 118.2 58.4 117.5Q59.2 116.8 59.1 113.6Q59 110.5 58.6 107.2Q58.2 104 58 103.6Z","M145.8 103.9Q145 103.8 144.2 107.1Q143.5 110.5 143.5 112.9Q143.5 115.2 144.2 117.2Q145 119.2 145.6 120Q146.2 120.8 146.2 122Q146.2 123.2 147.2 125.4Q148.2 127.5 148.2 128Q148.2 128.5 149.2 130.2Q150.2 132 150.2 132.6Q150.2 133.2 152.9 138.2Q155.5 143.2 158.4 147.8Q161.2 152.2 163 153.6Q164.8 155 165.8 155Q166.8 155 167.2 154.8Q167.8 154.5 168.1 153.9Q168.5 153.2 168.6 150.4Q168.8 147.5 169.1 147.1Q169.5 146.8 170.2 146.8Q171 146.8 171.2 145.1Q171.5 143.5 171.1 142.6Q170.8 141.8 170.6 139.8Q170.5 137.8 170.1 136.6Q169.8 135.5 169.1 131.5Q168.5 127.5 167.5 125.5Q166.5 123.5 166.5 122.9Q166.5 122.2 166 121.5Q165.5 120.8 165 119Q164.5 117.2 163.2 115.2Q162 113.2 160.8 113.1Q159.5 113 158 111.8Q156.5 110.5 155.2 110.5Q154 110.5 152.5 108.6Q151 106.8 148.8 105.4Q146.5 104 145.8 103.9Z"],"Core":["M100.2 122.2Q100 122 98.5 122.5Q97 123 92.9 125.4Q88.8 127.8 86.5 128.4Q84.2 129 83.4 131.2Q82.5 133.5 82.5 135.1Q82.5 136.8 82.9 137.5Q83.2 138.2 83.4 139.2Q83.5 140.2 83.9 140.8Q84.2 141.2 85.9 141.4Q87.5 141.5 90.1 140.5Q92.8 139.5 93.5 139.5Q94.2 139.5 95.1 139Q96 138.5 97 138.4Q98 138.2 99 137.6Q100 137 100.2 133.1Q100.5 129.2 100.5 125.9Q100.5 122.5 100.2 122.2Z","M105 122.9Q103 122.2 102.8 123Q102.5 123.8 102.5 130.4Q102.5 137 104 137.8Q105.5 138.5 106.2 138.5Q107 138.5 107.9 139Q108.8 139.5 109.4 139.5Q110 139.5 112.4 140.4Q114.8 141.2 116.6 141.2Q118.5 141.2 118.9 140.9Q119.2 140.5 119.6 138.4Q120 136.2 119.8 133.4Q119.5 130.5 119.1 129.8Q118.8 129 115.1 127.8Q111.5 126.5 109.2 125Q107 123.5 105 122.9Z","M100.2 141Q100 140 96.6 140.6Q93.2 141.2 92.2 141.8Q91.2 142.2 90.6 142.2Q90 142.2 89.2 142.8Q88.5 143.2 86.4 143.8Q84.2 144.2 84.4 149.2Q84.5 154.2 84.9 155Q85.2 155.8 85.2 156.9Q85.2 158 85.6 158.5Q86 159 87.4 159.8Q88.8 160.5 90.2 160.5Q91.8 160.5 93.9 160Q96 159.5 97 159.5Q98 159.5 99.1 158.6Q100.2 157.8 100.4 149.9Q100.5 142 100.2 141Z","M104.6 140Q103 139.8 102.8 140Q102.5 140.2 102.5 148.4Q102.5 156.5 102.8 157.2Q103 158 104.4 158.8Q105.8 159.5 110.6 159.5Q115.5 159.5 116.4 158.9Q117.2 158.2 117.4 157.1Q117.5 156 117.9 155.2Q118.2 154.5 118.2 149.5Q118.2 144.5 117.5 144Q116.8 143.5 115.4 143.4Q114 143.2 111.8 142.2Q109.5 141.2 108.8 141.2Q108 141.2 107.1 140.8Q106.2 140.2 104.6 140Z","M69.1 126.2Q65.8 124.5 65.2 124.9Q64.8 125.2 65 127.1Q65.2 129 65.8 129.8Q66.2 130.5 66.2 131.1Q66.2 131.8 67.4 134.4Q68.5 137 70 139.1Q71.5 141.2 72 143.9Q72.5 146.5 73 148.1Q73.5 149.8 73.9 150.2Q74.2 150.8 74.2 152.4Q74.2 154 74.8 155.1Q75.2 156.2 75.2 160.5Q75.2 164.8 73.8 169.6Q72.2 174.5 72.2 175.8Q72.2 177 74 178.6Q75.8 180.2 80.8 183Q85.8 185.8 86.6 185.9Q87.5 186 87.5 184.8Q87.5 183.5 86.6 181.9Q85.8 180.2 85.5 177.5Q85.2 174.8 84.9 174.1Q84.5 173.5 84.5 172.8Q84.5 172 83.4 170.6Q82.2 169.2 82.5 168.4Q82.8 167.5 82.6 159.6Q82.5 151.8 82.1 150.8Q81.8 149.8 81.6 145.2Q81.5 140.8 81 140.1Q80.5 139.5 80.4 134.4Q80.2 129.2 79.9 129Q79.5 128.8 76 128.4Q72.5 128 69.1 126.2Z","M138.5 124.1Q138.5 122.8 134.4 125.1Q130.2 127.5 128 128.1Q125.8 128.8 124.8 128.8Q123.8 128.8 123.4 129.1Q123 129.5 123.2 130.1Q123.5 130.8 123.5 131.9Q123.5 133 122.8 133.9Q122 134.8 122 136.5Q122 138.2 121.5 140Q121 141.8 121 144.9Q121 148 120.6 149.6Q120.2 151.2 120.1 154.5Q120 157.8 119.5 158.4Q119 159 119 164.4Q119 169.8 118.6 170.8Q118.2 171.8 118.2 172.6Q118.2 173.5 117.9 174.1Q117.5 174.8 117.2 176.9Q117 179 116.6 179.6Q116.2 180.2 116.1 181.5Q116 182.8 115.2 184.2Q114.5 185.8 114.6 186Q114.8 186.2 116.2 185.9Q117.8 185.5 120.1 184.1Q122.5 182.8 124.2 182.1Q126 181.5 128.2 179.6Q130.5 177.8 130.5 176.4Q130.5 175 129 170Q127.5 165 127.5 160.6Q127.5 156.2 128 155Q128.5 153.8 128.5 152.8Q128.5 151.8 129 150.4Q129.5 149 129.6 147.5Q129.8 146 130.1 145.4Q130.5 144.8 130.5 143.6Q130.5 142.5 132.8 139Q135 135.5 136.8 130.5Q138.5 125.5 138.5 124.1Z","M86.4 161.5Q85.8 161.5 85.6 165.5Q85.5 169.5 85.9 170.5Q86.2 171.5 86.2 172.9Q86.2 174.2 86.8 175Q87.2 175.8 87.4 176.9Q87.5 178 89 182.2Q90.5 186.5 92.5 187.4Q94.5 188.2 97.4 188.5Q100.2 188.8 100.4 175Q100.5 161.2 98.1 161.2Q95.8 161.2 95.1 161.6Q94.5 162 91.5 162.1Q88.5 162.2 87.8 161.9Q87 161.5 86.4 161.5Z","M116.9 161.5Q116.5 161.2 115.1 161.4Q113.8 161.5 113.4 161.8Q113 162 110.9 162Q108.8 162 107.9 161.6Q107 161.2 106 161.2Q105 161.2 104.5 161Q104 160.8 103.5 160.9Q103 161 102.6 163.5Q102.2 166 102.4 177.2Q102.5 188.5 102.9 188.8Q103.2 189 103.8 188.8Q104.2 188.5 106.2 188.4Q108.2 188.2 109.8 187.8Q111.2 187.2 112.2 185.6Q113.2 184 113.2 183.4Q113.2 182.8 113.8 182Q114.2 181.2 114.2 180.6Q114.2 180 114.8 179.1Q115.2 178.2 115.4 176.9Q115.5 175.5 115.9 174.6Q116.2 173.8 116.2 172Q116.2 170.2 116.8 167.2Q117.2 164.2 117.2 163Q117.2 161.8 116.9 161.5Z"],"Antebrazo y agarre":["M42.4 155.2Q42.2 154.8 41.5 154.8Q40.8 154.8 39.8 155.8Q38.8 156.8 37.4 157.4Q36 158 34.4 158.2Q32.8 158.5 32.4 162.2Q32 166 33 167Q34 168 34.1 168.6Q34.2 169.2 34.8 169.2Q35.2 169.2 37.8 166.6Q40.2 164 40.8 162.5Q41.2 161 41.4 159.4Q41.5 157.8 42 156.8Q42.5 155.8 42.4 155.2Z","M163.6 156.4Q161.2 155 160.9 155.9Q160.5 156.8 160.9 157.5Q161.2 158.2 161.4 160Q161.5 161.8 161.9 162.8Q162.2 163.8 164.8 166.4Q167.2 169 167.6 169Q168 169 168.4 167.5Q168.8 166 169.6 164.8Q170.5 163.5 170.2 160.1Q170 156.8 169 156.4Q168 156 167.2 156.9Q166.5 157.8 166.2 157.8Q166 157.8 163.6 156.4Z","M31.5 148.8Q31.2 148.5 30.8 148.5Q30.2 148.5 29.6 149Q29 149.5 26.6 152.5Q24.2 155.5 23 157.4Q21.8 159.2 20 163Q18.2 166.8 18.2 168.4Q18.2 170 17.8 170.8Q17.2 171.5 17.2 172.2Q17.2 173 16.9 173.9Q16.5 174.8 16.4 177.8Q16.2 180.8 15.8 182Q15.2 183.2 14.8 188.2Q14.2 193.2 13.9 194.1Q13.5 195 13.4 196.8Q13.2 198.5 12.9 199.2Q12.5 200 12.4 201.4Q12.2 202.8 11.5 205.1Q10.8 207.5 11.1 208Q11.5 208.5 12.5 208.6Q13.5 208.8 13.9 208.5Q14.2 208.2 14.5 206.5Q14.8 204.8 16.1 201.4Q17.5 198 17.5 197.5Q17.5 197 18.8 194.4Q20 191.8 20.8 189.4Q21.5 187 22.8 184.9Q24 182.8 24 181.6Q24 180.5 24.4 179.4Q24.8 178.2 26.5 174.6Q28.2 171 29.2 166.4Q30.2 161.8 31.2 161.2Q32.2 160.8 32.2 156.5Q32.2 152.2 32 151.6Q31.8 151 31.8 150Q31.8 149 31.5 148.8Z","M172.1 162.6Q171.8 162.5 170.5 164.2Q169.2 166 168.8 167.9Q168.2 169.8 168.4 170.1Q168.5 170.5 172 174.1Q175.5 177.8 176.4 179Q177.2 180.2 177.9 180.5Q178.5 180.8 178.6 180.1Q178.8 179.5 178.4 178.9Q178 178.2 178 177.8Q178 177.2 177.4 176.4Q176.8 175.5 176.6 174.8Q176.5 174 175.8 172.5Q175 171 173.8 166.9Q172.5 162.8 172.1 162.6Z","M172.6 149Q171.8 148.8 171.1 151.5Q170.5 154.2 170.6 156.5Q170.8 158.8 171.8 159.8Q172.8 160.8 172.9 162.1Q173 163.5 174.1 166.4Q175.2 169.2 175.4 170.1Q175.5 171 177.4 175.2Q179.2 179.5 179.2 180.9Q179.2 182.2 180.2 183.5Q181.2 184.8 181.4 185.9Q181.5 187 183.4 190.6Q185.2 194.2 187.6 201.1Q190 208 190.4 208.2Q190.8 208.5 191.4 208.5Q192 208.5 192.4 208.1Q192.8 207.8 192.6 206.6Q192.5 205.5 192 204.5Q191.5 203.5 191.5 202.5Q191.5 201.5 191 200.2Q190.5 199 190.5 198.1Q190.5 197.2 190 196.2Q189.5 195.2 189.4 193.5Q189.2 191.8 188.4 188.6Q187.5 185.5 187.4 182.2Q187.2 179 186.9 178.4Q186.5 177.8 186.4 175.2Q186.2 172.8 185.2 169.2Q184.2 165.8 182.8 162.8Q181.2 159.8 178.9 156.2Q176.5 152.8 175 151Q173.5 149.2 172.6 149Z","M39.1 168.8Q39 166.5 38.5 166.6Q38 166.8 36.4 168.4Q34.8 170 30.5 175Q26.2 180 24.9 182Q23.5 184 22.2 186.6Q21 189.2 20.8 190.5Q20.5 191.8 19.2 194.4Q18 197 18 197.5Q18 198 16.6 201.4Q15.2 204.8 15 206.9Q14.8 209 15.1 209.4Q15.5 209.8 16.1 209.8Q16.8 209.8 17.1 209.4Q17.5 209 18.5 206.2Q19.5 203.5 21.2 200.1Q23 196.8 24.6 194.4Q26.2 192 26.2 191.6Q26.2 191.2 28.5 188.4Q30.8 185.5 31.1 184.6Q31.5 183.8 32.2 183Q33 182.2 34.5 179.9Q36 177.5 37.6 174.2Q39.2 171 39.1 168.8Z","M163 165.4Q162.5 165.2 162.9 167.4Q163.2 169.5 164.2 172Q165.2 174.5 168.2 179.2Q171.2 184 174 187.5Q176.8 191 179.4 195.2Q182 199.5 184.2 204.4Q186.5 209.2 186.9 209.5Q187.2 209.8 188.4 209Q189.5 208.2 189.5 207.8Q189.5 207.2 188.1 204Q186.8 200.8 185.8 197.5Q184.8 194.2 184.4 193.9Q184 193.5 182.5 190.2Q181 187 180.9 186Q180.8 185 177.9 181.4Q175 177.8 169.2 171.6Q163.5 165.5 163 165.4Z","M31.5 163.6Q31.2 163.2 30.9 163.4Q30.5 163.5 29.6 167.2Q28.8 171 27 174.6Q25.2 178.2 25.1 179.5Q25 180.8 29.5 175.5Q34 170.2 33.6 169.1Q33.2 168 32.4 167.1Q31.5 166.2 31.6 165.1Q31.8 164 31.5 163.6Z"],"Cadera":["M71.6 180Q71.2 180 70.9 180.4Q70.5 180.8 70.5 181.5Q70.5 182.2 70 182.8Q69.5 183.2 68.4 185.6Q67.2 188 67.2 188.5Q67.2 189 66.8 189.8Q66.2 190.5 66.2 191.1Q66.2 191.8 66.6 192Q67 192.2 68.1 192.4Q69.2 192.5 71 193.9Q72.8 195.2 75.1 197.8Q77.5 200.2 79.6 204Q81.8 207.8 82.1 209.2Q82.5 210.8 83.1 211.5Q83.8 212.2 84.4 212.2Q85 212.2 87.1 214.9Q89.2 217.5 89.5 218.2Q89.8 219 90.4 219.8Q91 220.5 91.4 221.9Q91.8 223.2 92.4 223.8Q93 224.2 93.2 226.1Q93.5 228 94 228.2Q94.5 228.5 95 227.4Q95.5 226.2 95.5 225Q95.5 223.8 96 221.2Q96.5 218.8 94.6 216.4Q92.8 214 92.6 213Q92.5 212 88.4 204.2Q84.2 196.5 80.9 191.1Q77.5 185.8 75.8 183.5Q74 181.2 73 180.6Q72 180 71.6 180Z","M79.6 185.2Q79.5 185.5 85.2 195.2Q91 205 93.2 209.8Q95.5 214.5 96.5 215.8Q97.5 217 99 217.6Q100.5 218.2 101.4 218.2Q102.2 218.2 103.4 217.9Q104.5 217.5 105.8 216.4Q107 215.2 110.4 208.5Q113.8 201.8 117.2 195.8Q120.8 189.8 122.1 187.9Q123.5 186 123.5 185.5Q123.5 185 123.1 185Q122.8 185 121 186.1Q119.2 187.2 118.8 187.2Q118.2 187.2 116.2 188.1Q114.2 189 113.1 189.1Q112 189.2 110.9 189.9Q109.8 190.5 108.2 190.5Q106.8 190.5 105.4 190.9Q104 191.2 101.6 191.2Q99.2 191.2 98.1 190.9Q97 190.5 94.8 190.5Q92.5 190.5 91.5 189.9Q90.5 189.2 90 189.2Q89.5 189.2 85.9 187.8Q82.2 186.2 81.4 185.6Q80.5 185 80.1 185Q79.8 185 79.6 185.2Z","M132.2 181.6Q131.2 180.5 130.2 180.9Q129.2 181.2 127.4 183.4Q125.5 185.5 122.6 190Q119.8 194.5 115.5 202.5Q111.2 210.5 110.6 212.2Q110 214 108.8 215.9Q107.5 217.8 106.9 218.2Q106.2 218.8 106.2 219.4Q106.2 220 106.6 220.6Q107 221.2 107.2 225.2Q107.5 229.2 107.9 229.4Q108.2 229.5 110.2 225.2Q112.2 221 112.9 220.4Q113.5 219.8 113.6 219.1Q113.8 218.5 115.8 215.8Q117.8 213 118.4 213.2Q119 213.5 119 214.6Q119 215.8 118.6 216.4Q118.2 217 118.1 224Q118 231 118.1 232.2Q118.2 233.5 118.5 233.9Q118.8 234.2 119.1 234.1Q119.5 234 119.8 232Q120 230 120 223Q120 216 120.2 215.6Q120.5 215.2 120.6 213.8Q120.8 212.2 121.2 210.6Q121.8 209 123 206Q124.2 203 125.9 200.8Q127.5 198.5 129.9 196.1Q132.2 193.8 133.6 193Q135 192.2 135.9 192.2Q136.8 192.2 137.1 191.9Q137.5 191.5 135.4 187.1Q133.2 182.8 132.2 181.6Z"],"Cuádriceps":["M70.4 195.8Q68.2 194.2 67.4 194.2Q66.5 194.2 65.8 194.6Q65 195 64.1 196.1Q63.2 197.2 62.8 198.4Q62.2 199.5 62.2 200.2Q62.2 201 61.8 201.6Q61.2 202.2 60.8 204Q60.2 205.8 58.9 208.8Q57.5 211.8 57.4 212.9Q57.2 214 56.8 214.8Q56.2 215.5 55.2 219.5Q54.2 223.5 53.2 230.2Q52.2 237 52.2 242.9Q52.2 248.8 53.1 255.5Q54 262.2 54.6 264.9Q55.2 267.5 55.8 268.1Q56.2 268.8 56.2 270.1Q56.2 271.5 56.9 272.5Q57.5 273.5 57.5 274.1Q57.5 274.8 58 275.9Q58.5 277 59.4 282.6Q60.2 288.2 60.9 288.1Q61.5 288 63.9 284.9Q66.2 281.8 67.1 281Q68 280.2 68.2 278.8Q68.5 277.2 69.9 275.1Q71.2 273 72.4 270.4Q73.5 267.8 73.5 267.2Q73.5 266.8 74 265.9Q74.5 265 74.6 264.1Q74.8 263.2 77.8 254.8Q80.8 246.2 81.6 244.9Q82.5 243.5 82.9 243.8Q83.2 244 83.4 245Q83.5 246 83.9 245.8Q84.2 245.5 84.4 240.8Q84.5 236 84.9 235.4Q85.2 234.8 85.4 229.8Q85.5 224.8 86.1 223.8Q86.8 222.8 87 221.5Q87.2 220.2 87.8 219.5Q88.2 218.8 88.2 218Q88.2 217.2 87.9 216.5Q87.5 215.8 86.2 214.4Q85 213 84.4 213Q83.8 213 83.5 213.2Q83.2 213.5 83.2 214.8Q83.2 216 83 216.2Q82.8 216.5 82.4 216.4Q82 216.2 81.2 213.1Q80.5 210 78.6 206.2Q76.8 202.5 74.6 199.9Q72.5 197.2 70.4 195.8Z","M135.9 194.2Q135 194.2 133.9 195Q132.8 195.8 130.5 198.1Q128.2 200.5 126.9 202.5Q125.5 204.5 124.4 207.1Q123.2 209.8 123.2 210.4Q123.2 211 122.8 212Q122.2 213 122.2 214Q122.2 215 121.2 218.1Q120.2 221.2 120.2 229.4Q120.2 237.5 119.9 238.6Q119.5 239.8 121.4 244.5Q123.2 249.2 123.5 250.6Q123.8 252 124.4 253.1Q125 254.2 127.1 260Q129.2 265.8 130.9 269Q132.5 272.2 132.8 273.4Q133 274.5 134.1 275.4Q135.2 276.2 135.8 277.9Q136.2 279.5 137.6 281.9Q139 284.2 139.9 285.2Q140.8 286.2 140.9 287.1Q141 288 141.4 288.4Q141.8 288.8 142.4 288.9Q143 289 143.4 288.5Q143.8 288 143.8 286.4Q143.8 284.8 144.1 284Q144.5 283.2 145.1 279.5Q145.8 275.8 146.6 272.9Q147.5 270 147.6 268.4Q147.8 266.8 148.1 266Q148.5 265.2 148.6 263.4Q148.8 261.5 149.1 260.4Q149.5 259.2 150.1 251.9Q150.8 244.5 150.6 239.4Q150.5 234.2 149.5 228Q148.5 221.8 148.2 221.4Q148 221 147.6 221Q147.2 221 146.9 221.4Q146.5 221.8 146.5 226.4Q146.5 231 145.9 232.2Q145.2 233.5 145.2 235.4Q145.2 237.2 144.8 238.1Q144.2 239 143.9 238.6Q143.5 238.2 143.5 234.1Q143.5 230 143.9 227.8Q144.2 225.5 144.2 219Q144.2 212.5 143.9 211.5Q143.5 210.5 143.5 209.8Q143.5 209 143.9 208.4Q144.2 207.8 141.8 202.1Q139.2 196.5 138.5 195.6Q137.8 194.8 137.2 194.5Q136.8 194.2 135.9 194.2Z","M121.5 278.2Q120.2 278.8 120.2 279.5Q120.2 280.2 120.6 280.9Q121 281.5 121.1 282.4Q121.2 283.2 121.8 283.9Q122.2 284.5 122.2 285.5Q122.2 286.5 122.8 287.1Q123.2 287.8 123.4 289.8Q123.5 291.8 124.8 292.5Q126 293.2 126.5 293.2Q127 293.2 127.9 291.9Q128.8 290.5 129.1 288.8Q129.5 287 130.9 283.6Q132.2 280.2 132.2 279.5Q132.2 278.8 131 278.4Q129.8 278 126.8 278.1Q123.8 278.2 123.2 278Q122.8 277.8 121.5 278.2Z","M76.9 278.2Q71.5 278.2 71.2 279.8Q71 281.2 72 282.5Q73 283.8 74.2 287.5Q75.5 291.2 76 291.8Q76.5 292.2 77.1 292.2Q77.8 292.2 78.5 291.8Q79.2 291.2 80.4 288.8Q81.5 286.2 81.5 284.9Q81.5 283.5 82 282.8Q82.5 282 82.8 280.4Q83 278.8 82.6 278.5Q82.2 278.2 76.9 278.2Z","M70.5 281.4Q69.8 280 69.1 280.2Q68.5 280.5 66.9 283.2Q65.2 286 62.8 288.6Q60.2 291.2 60.2 292.4Q60.2 293.5 59.8 294.9Q59.2 296.2 58.9 300.5Q58.5 304.8 57.6 307.2Q56.8 309.8 56.8 310.9Q56.8 312 57 312.2Q57.2 312.5 61.2 312.5Q65.2 312.5 67.9 312.8Q70.5 313 71.2 312.8Q72 312.5 74.2 308Q76.5 303.5 76.5 303Q76.5 302.5 77.5 300Q78.5 297.5 78.8 295.6Q79 293.8 78.8 293.4Q78.5 293 76.9 293.1Q75.2 293.2 74.8 292.8Q74.2 292.2 73 289Q71.8 285.8 71.9 284.5Q72 283.2 71.6 283Q71.2 282.8 70.5 281.4Z","M134.5 279.8Q134 279.5 133.6 280.4Q133.2 281.2 133.2 281.9Q133.2 282.5 132.6 283Q132 283.5 132 284.1Q132 284.8 131.4 285.2Q130.8 285.8 130.9 287Q131 288.2 130.6 288.9Q130.2 289.5 129.9 291.1Q129.5 292.8 128.8 293.4Q128 294 126.9 293.8Q125.8 293.5 125 293.6Q124.2 293.8 124.4 295.1Q124.5 296.5 124.9 297.2Q125.2 298 125.2 298.8Q125.2 299.5 125.8 300.4Q126.2 301.2 126.2 301.9Q126.2 302.5 128.4 306.6Q130.5 310.8 131.4 311.9Q132.2 313 132.9 313Q133.5 313 133.9 312.8Q134.2 312.5 134.9 312.6Q135.5 312.8 136 312.5Q136.5 312.2 137.2 312.5Q138 312.8 142.8 312.6Q147.5 312.5 147.6 312.2Q147.8 312 147.1 310.9Q146.5 309.8 146.5 309Q146.5 308.2 146 306.6Q145.5 305 144.9 304.1Q144.2 303.2 143.9 297.6Q143.5 292 142.6 290.6Q141.8 289.2 139.8 287.1Q137.8 285 136.4 282.5Q135 280 134.5 279.8Z","M144.5 209.5Q144.2 209.5 144.1 210Q144 210.5 144.4 211.5Q144.8 212.5 144.8 219Q144.8 225.5 144.4 229.1Q144 232.8 144.4 232.9Q144.8 233 145.4 231.9Q146 230.8 146 226.1Q146 221.5 146.5 220.9Q147 220.2 147 218.4Q147 216.5 146.2 213.5Q145.5 210.5 145.1 210Q144.8 209.5 144.5 209.5Z"],"Aductores":["M88.9 219.6Q88.5 219.5 88.1 219.9Q87.8 220.2 87.5 221.6Q87.2 223 86.6 223.9Q86 224.8 85.8 235.4Q85.5 246 86.2 249Q87 252 88.2 253.2Q89.5 254.5 89.8 254.5Q90 254.5 90.8 252.5Q91.5 250.5 91.6 249.2Q91.8 248 92.1 247.4Q92.5 246.8 92.6 245.1Q92.8 243.5 93.1 242.8Q93.5 242 93.8 236Q94 230 93.5 229Q93 228 93 227.1Q93 226.2 92.1 225.4Q91.2 224.5 91.1 223.2Q91 222 90.2 221.4Q89.5 220.8 89.4 220.2Q89.2 219.8 88.9 219.6Z","M85.4 248.9Q85 248.8 84.6 249.5Q84.2 250.2 84.2 251.2Q84.2 252.2 84.5 252.6Q84.8 253 85 255.2Q85.2 257.5 85.2 262.6Q85.2 267.8 85.6 267.9Q86 268 86.4 267.6Q86.8 267.2 86.8 266.5Q86.8 265.8 87.4 264.8Q88 263.8 88 262.4Q88 261 88.2 259.8Q88.5 258.5 88.9 257.9Q89.2 257.2 89.2 256.2Q89.2 255.2 88.5 254.1Q87.8 253 87.1 252.5Q86.5 252 86.1 250.5Q85.8 249 85.4 248.9Z","M118.1 213.9Q117.8 213.8 115.9 216.4Q114 219 114 219.5Q114 220 113.2 220.8Q112.5 221.5 110.6 225.8Q108.8 230 108.5 232.1Q108.2 234.2 108.8 236.1Q109.2 238 109.2 239.6Q109.2 241.2 109.8 242.2Q110.2 243.2 110.2 244.2Q110.2 245.2 110.8 246.6Q111.2 248 111.4 249.5Q111.5 251 112.4 253.1Q113.2 255.2 113.2 256Q113.2 256.8 113.8 257.4Q114.2 258 114.2 259Q114.2 260 114.8 260.8Q115.2 261.5 115.2 262.2Q115.2 263 115.8 263.9Q116.2 264.8 116.2 265.6Q116.2 266.5 116.6 267.1Q117 267.8 117.1 268.6Q117.2 269.5 118 270.2Q118.8 271 119.1 274Q119.5 277 120 277.4Q120.5 277.8 121.6 277.5Q122.8 277.2 123.2 277.5Q123.8 277.8 127.9 277.8Q132 277.8 132.4 277.5Q132.8 277.2 132.9 276.6Q133 276 132.8 274.8Q132.5 273.5 130.2 268.8Q128 264 127.2 261.6Q126.5 259.2 124.9 255.6Q123.2 252 123 250.6Q122.8 249.2 122.2 248.4Q121.8 247.5 121.4 246Q121 244.5 120.2 244.1Q119.5 243.8 119.8 242.9Q120 242 119.2 241.5Q118.5 241 118.5 238Q118.5 235 118.1 234.2Q117.8 233.5 117.6 232.2Q117.5 231 117.6 224Q117.8 217 118.1 216.4Q118.5 215.8 118.5 214.9Q118.5 214 118.1 213.9Z","M82.9 246.2Q82.5 245.8 82 245.9Q81.5 246 80.8 247.6Q80 249.2 80 249.9Q80 250.5 78.1 255.4Q76.2 260.2 75.1 264Q74 267.8 73 270.1Q72 272.5 71.4 273.4Q70.8 274.2 70.6 275.2Q70.5 276.2 70.8 277Q71 277.8 76.9 277.8Q82.8 277.8 83.2 277.4Q83.8 277 84 275.1Q84.2 273.2 84.8 272Q85.2 270.8 84.9 269.9Q84.5 269 84.8 266.2Q85 263.5 84.6 258.2Q84.2 253 83.8 252Q83.2 251 83.2 248.9Q83.2 246.8 82.9 246.2Z"],"Gemelos y tobillo":["M55.8 314.8Q55.2 313.2 55 313.2Q54.8 313.2 54.1 314Q53.5 314.8 51.4 318.4Q49.2 322 48.2 324.1Q47.2 326.2 47.2 326.8Q47.2 327.2 46.8 328Q46.2 328.8 46.2 329.2Q46.2 329.8 45.8 330.6Q45.2 331.5 45.2 332.4Q45.2 333.2 44.4 335.5Q43.5 337.8 43.2 339.9Q43 342 43.1 345.4Q43.2 348.8 43.6 350.1Q44 351.5 44.1 353.6Q44.2 355.8 44.9 357Q45.5 358.2 45.8 358.2Q46 358.2 46.1 357.6Q46.2 357 47.6 355.8Q49 354.5 49.8 353.2Q50.5 352 51.1 351.6Q51.8 351.2 51.8 350.5Q51.8 349.8 52.6 347.8Q53.5 345.8 54.5 342.4Q55.5 339 55.5 337.9Q55.5 336.8 55.9 336.1Q56.2 335.5 56.2 325.9Q56.2 316.2 55.8 314.8Z","M71.9 313.8Q72 313.2 64 313.2Q56 313.2 56.1 314.2Q56.2 315.2 57.2 316.1Q58.2 317 58.2 317.9Q58.2 318.8 57.5 319.4Q56.8 320 56.8 327.8Q56.8 335.5 56.4 336.1Q56 336.8 56 337.9Q56 339 55.2 341.1Q54.5 343.2 54.9 344.1Q55.2 345 54.2 346.1Q53.2 347.2 52.8 348.5Q52.2 349.8 52.2 350.6Q52.2 351.5 51.1 352.5Q50 353.5 49.5 354.2Q49 355 48.9 355.9Q48.8 356.8 47.2 358Q45.8 359.2 46.1 363.6Q46.5 368 47.2 371.4Q48 374.8 48.4 381.2Q48.8 387.8 49 388.9Q49.2 390 49.8 389.9Q50.2 389.8 51.2 388.8Q52.2 387.8 52.5 386.5Q52.8 385.2 53.1 384.8Q53.5 384.2 53.9 384.5Q54.2 384.8 54.4 386Q54.5 387.2 55.4 388.8Q56.2 390.2 56.9 390.5Q57.5 390.8 57.8 390.2Q58 389.8 58.8 385Q59.5 380.2 61 375.2Q62.5 370.2 63 369.5Q63.5 368.8 63.5 368.1Q63.5 367.5 64 366.8Q64.5 366 64.5 365.4Q64.5 364.8 65.2 363Q66 361.2 66 360.4Q66 359.5 64.2 357.6Q62.5 355.8 62.1 354.8Q61.8 353.8 61.6 352.2Q61.5 350.8 61.1 350Q60.8 349.2 60.8 347.4Q60.8 345.5 61.2 344.9Q61.8 344.2 61.8 341.4Q61.8 338.5 61.1 337.8Q60.5 337 60.4 336Q60.2 335 60.8 333.6Q61.2 332.2 61.4 331.1Q61.5 330 62 329.2Q62.5 328.5 62.5 327.8Q62.5 327 63 326.2Q63.5 325.5 63.5 324.9Q63.5 324.2 64.5 321.9Q65.5 319.5 67.8 317Q70 314.5 70.9 314.4Q71.8 314.2 71.9 313.8Z","M135 313.2Q134 313.2 133.8 313.6Q133.5 314 135.8 317.1Q138 320.2 138.1 320.8Q138.2 321.2 138 321.9Q137.8 322.5 138.1 322.9Q138.5 323.2 138.6 324.6Q138.8 326 139.2 326.8Q139.8 327.5 139.8 328.1Q139.8 328.8 140.4 329.8Q141 330.8 141 331.5Q141 332.2 141.4 333Q141.8 333.8 141.8 340.2Q141.8 346.8 141.5 347.1Q141.2 347.5 141.4 350.2Q141.5 353 140.8 355.1Q140 357.2 138.4 358.6Q136.8 360 136.8 360.5Q136.8 361 137.4 362.4Q138 363.8 139.1 367.6Q140.2 371.5 140.8 372.4Q141.2 373.2 141.2 374Q141.2 374.8 141.8 375.8Q142.2 376.8 142.2 377.6Q142.2 378.5 142.8 379.9Q143.2 381.2 143.2 382Q143.2 382.8 143.8 383.8Q144.2 384.8 144.6 387.1Q145 389.5 145.5 389.8Q146 390 146.9 389.2Q147.8 388.5 148 388Q148.2 387.5 148.2 386.5Q148.2 385.5 148.8 385Q149.2 384.5 149.6 384.9Q150 385.2 150.4 386.6Q150.8 388 151.6 389Q152.5 390 153 390.1Q153.5 390.2 154 389.4Q154.5 388.5 154.5 383.6Q154.5 378.8 156 370.1Q157.5 361.5 157.5 359.5Q157.5 357.5 156.9 357.2Q156.2 357 154.6 355Q153 353 151.4 349.6Q149.8 346.2 149.6 345.5Q149.5 344.8 148.8 344Q148 343.2 147.2 341.8Q146.5 340.2 146.5 336.4Q146.5 332.5 146.2 332.1Q146 331.8 146.1 324.1Q146.2 316.5 146 316Q145.8 315.5 146 314.5Q146.2 313.5 145.8 313.2Q145.2 313 141.6 313.1Q138 313.2 137.5 313Q137 312.8 136.5 313Q136 313.2 135 313.2Z","M148.5 313.5Q148 313.2 147.2 315.5Q146.5 317.8 146.5 324.8Q146.5 331.8 146.8 332.1Q147 332.5 146.9 335.9Q146.8 339.2 147.2 340.5Q147.8 341.8 148.5 342.4Q149.2 343 149.8 344.6Q150.2 346.2 151.9 349.6Q153.5 353 154.9 354.8Q156.2 356.5 156.9 356.6Q157.5 356.8 158 356.2Q158.5 355.8 159 352.9Q159.5 350 159.4 343.9Q159.2 337.8 158.9 336.9Q158.5 336 158.5 335.4Q158.5 334.8 158 333.9Q157.5 333 157.5 332.2Q157.5 331.5 157 330.6Q156.5 329.8 156.5 329.1Q156.5 328.5 155.5 326.1Q154.5 323.8 151.8 318.8Q149 313.8 148.5 313.5Z","M72.4 317.4Q72.2 315 71.6 315.4Q71 315.8 69.1 318.1Q67.2 320.5 66.8 321.5Q66.2 322.5 66.2 323Q66.2 323.5 65.2 325Q64.2 326.5 63.8 328.2Q63.2 330 63.2 331Q63.2 332 62.8 333Q62.2 334 62.2 340.8Q62.2 347.5 62.4 348.2Q62.5 349 63 349.9Q63.5 350.8 63.5 352.4Q63.5 354 64.4 356.1Q65.2 358.2 65.8 358.6Q66.2 359 66.9 358.8Q67.5 358.5 69 355.6Q70.5 352.8 71.9 348.9Q73.2 345 74.1 343.6Q75 342.2 74.9 337.6Q74.8 333 74.2 330Q73.8 327 73.8 325Q73.8 323 73.1 321.4Q72.5 319.8 72.4 317.4Z","M131.5 315.1Q131 315 130.8 315.5Q130.5 316 130.5 319.1Q130.5 322.2 130 323.1Q129.5 324 129.5 329.1Q129.5 334.2 129.1 335.4Q128.8 336.5 128.8 337.4Q128.8 338.2 129 338.6Q129.2 339 129.2 341Q129.2 343 129.8 344.2Q130.2 345.5 130.2 346.1Q130.2 346.8 130.8 347.5Q131.2 348.2 131.2 349Q131.2 349.8 131.8 350.5Q132.2 351.2 132.2 351.8Q132.2 352.2 133.8 355.2Q135.2 358.2 136 358.8Q136.8 359.2 137.1 359.1Q137.5 359 137.9 358.2Q138.2 357.5 139.1 356.8Q140 356 140.5 354.5Q141 353 140.9 350.2Q140.8 347.5 141 347.1Q141.2 346.8 141.2 340.2Q141.2 333.8 140.9 333Q140.5 332.2 140.5 331.5Q140.5 330.8 139.9 329.8Q139.2 328.8 139.2 328.1Q139.2 327.5 138.8 326.8Q138.2 326 138.2 325.5Q138.2 325 137.2 322.8Q136.2 320.5 134.1 317.9Q132 315.2 131.5 315.1Z"]},"lines":[],"knees":[]},"back":{"w":193,"h":420,"groups":{"_":["M79.6 7.2Q77.8 6.2 76.1 6.2Q74.5 6.2 73.2 6.8Q72 7.2 71 7.9Q70 8.5 68.8 9.8Q67.5 11 64.5 15.8Q61.5 20.5 59.9 24.5Q58.2 28.5 58.2 29.2Q58.2 30 57.8 31.4Q57.2 32.8 57.1 35.4Q57 38 57.1 39.9Q57.2 41.8 57.8 42.9Q58.2 44 58.2 44.9Q58.2 45.8 58.8 46.6Q59.2 47.5 59.2 48.1Q59.2 48.8 59.8 49.5Q60.2 50.2 60.2 51Q60.2 51.8 60.8 52.5Q61.2 53.2 61.4 56.2Q61.5 59.2 61.4 60.1Q61.2 61 60.5 62.4Q59.8 63.8 60 64.1Q60.2 64.5 60.6 64.5Q61 64.5 62.9 63.5Q64.8 62.5 66.1 61Q67.5 59.5 67.5 59Q67.5 58.5 68 57.8Q68.5 57 68.5 48.1Q68.5 39.2 69 38.2Q69.5 37.2 69.5 35.9Q69.5 34.5 71.5 29.8Q73.5 25 75.5 22.5Q77.5 20 77.5 19.4Q77.5 18.8 78 17.6Q78.5 16.5 80.6 13.5Q82.8 10.5 82.1 9.4Q81.5 8.2 79.6 7.2Z","M86.2 12.6Q85.2 13 83.8 14.9Q82.2 16.8 81.2 20Q80.2 23.2 80.2 28.2Q80.2 33.2 80.8 34.6Q81.2 36 81.2 36.6Q81.2 37.2 82.4 39.4Q83.5 41.5 86.4 44.8Q89.2 48 89.5 51.2Q89.8 54.5 91.4 53.9Q93 53.2 95 53.1Q97 53 99.2 53.2Q101.5 53.5 102.8 54.2Q104 55 104.4 55Q104.8 55 104.8 52.6Q104.8 50.2 104.1 48.4Q103.5 46.5 103.5 45.8Q103.5 45 103.9 44.2Q104.2 43.5 104.8 44Q105.2 44.5 105.4 45.5Q105.5 46.5 106.1 47.9Q106.8 49.2 108.2 50.8Q109.8 52.2 111.4 53.2Q113 54.2 113.5 54.2Q114 54.2 115 54.8Q116 55.2 117.4 55.2Q118.8 55.2 119.1 54.8Q119.5 54.2 119.5 53.5Q119.5 52.8 120.4 50Q121.2 47.2 121.4 45.2Q121.5 43.2 122.5 41.9Q123.5 40.5 123.6 39.9Q123.8 39.2 122.4 36.1Q121 33 121.1 29.1Q121.2 25.2 120.8 24.1Q120.2 23 120.2 22.2Q120.2 21.5 118.8 18.8Q117.2 16 116 14.6Q114.8 13.2 113 11.9Q111.2 10.5 107.5 9.4Q103.8 8.2 101.1 8.1Q98.5 8 96.2 8.2Q94 8.5 91.6 9.5Q89.2 10.5 88.2 11.4Q87.2 12.2 86.2 12.6Z","M11.8 209Q10.2 208.5 9.9 208.8Q9.5 209 9.5 211.4Q9.5 213.8 9 215.2Q8.5 216.8 8 220Q7.5 223.2 7 224.5Q6.5 225.8 6.2 227.9Q6 230 6.2 231.2Q6.5 232.5 6.9 233.1Q7.2 233.8 7.9 236.9Q8.5 240 9.1 241.2Q9.8 242.5 11.1 244Q12.5 245.5 13.8 246.5Q15 247.5 15.5 247.5Q16 247.5 16.1 246.9Q16.2 246.2 14.4 243.1Q12.5 240 11.5 237.5Q10.5 235 10.5 232.9Q10.5 230.8 11 229.4Q11.5 228 12.8 226.5Q14 225 14.4 224.9Q14.8 224.8 15.6 225.6Q16.5 226.5 16.9 226.4Q17.2 226.2 17.6 224.8Q18 223.2 18 221.9Q18 220.5 16.8 217Q15.5 213.5 15.4 212.4Q15.2 211.2 14.2 210.4Q13.2 209.5 11.8 209Z","M183.1 209.2Q182.8 209 180.6 209.9Q178.5 210.8 178 212.4Q177.5 214 176.4 216.2Q175.2 218.5 175.5 222.8Q175.8 227 176.2 227.2Q176.8 227.5 177.6 226.4Q178.5 225.2 179 225.1Q179.5 225 180.4 226Q181.2 227 181.9 228.9Q182.5 230.8 182.4 233.9Q182.2 237 179.8 241.4Q177.2 245.8 177.2 246.6Q177.2 247.5 177.9 247.4Q178.5 247.2 179.8 246.2Q181 245.2 182.5 243.5Q184 241.8 185.1 238.9Q186.2 236 186.4 234.5Q186.5 233 187 231.6Q187.5 230.2 185.9 224Q184.2 217.8 184.2 216.8Q184.2 215.8 183.9 214.5Q183.5 213.2 183.5 211.4Q183.5 209.5 183.1 209.2Z","M60.6 391.6Q59 389.5 58.6 389.8Q58.2 390 58.1 391.6Q58 393.2 57.2 395.5Q56.5 397.8 54.9 399.5Q53.2 401.2 52 401.4Q50.8 401.5 49 403.9Q47.2 406.2 45.8 407.8Q44.2 409.2 42.1 410.8Q40 412.2 39.9 412.8Q39.8 413.2 45 413.2Q50.2 413.2 51.5 413.8Q52.8 414.2 53.9 414.4Q55 414.5 58.5 414.4Q62 414.2 62.6 413.8Q63.2 413.2 63.2 410.9Q63.2 408.5 62.9 407.9Q62.5 407.2 61.9 404.9Q61.2 402.5 61.2 400.8Q61.2 399 61.8 398.1Q62.2 397.2 62.2 395.5Q62.2 393.8 60.6 391.6Z","M141 391.5Q139 389.8 138.8 391.1Q138.5 392.5 137.9 393.2Q137.2 394 137.1 395.6Q137 397.2 135.6 399.5Q134.2 401.8 133.4 404.2Q132.5 406.8 132.5 407.5Q132.5 408.2 132 409.4Q131.5 410.5 131.6 411.9Q131.8 413.2 132.4 413.8Q133 414.2 137.6 414.4Q142.2 414.5 143.4 413.9Q144.5 413.2 147.4 413.5Q150.2 413.8 152.2 413.6Q154.2 413.5 154.4 413.1Q154.5 412.8 150.9 409.8Q147.2 406.8 145.4 404Q143.5 401.2 142 399.9Q140.5 398.5 140.4 397.9Q140.2 397.2 140.5 397Q140.8 396.8 141.6 397.5Q142.5 398.2 143 398.1Q143.5 398 143.6 396.4Q143.8 394.8 143.4 394Q143 393.2 141 391.5Z","M136.6 392.6Q136.5 389.8 136.1 389.8Q135.8 389.8 134.8 390.8Q133.8 391.8 133.1 392.9Q132.5 394 132.5 395.6Q132.5 397.2 133 398.2Q133.5 399.2 134.1 399Q134.8 398.8 135.8 397.1Q136.8 395.5 136.6 392.6Z","M55.6 392.8Q55.8 390.5 54.9 390.9Q54 391.2 52.8 392.4Q51.5 393.5 51.1 394.5Q50.8 395.5 51.1 397.4Q51.5 399.2 52 399.1Q52.5 399 53.4 398.1Q54.2 397.2 54.9 396.1Q55.5 395 55.6 392.8Z"],"Hombros":["M69.4 82.5Q69.2 81 68.2 80.2Q67.2 79.5 65.8 79Q64.2 78.5 59.9 78.5Q55.5 78.5 53.1 79.4Q50.8 80.2 49.1 81.2Q47.5 82.2 45.9 84Q44.2 85.8 42.8 88.8Q41.2 91.8 41.2 92.6Q41.2 93.5 40.9 94.1Q40.5 94.8 40.5 101.2Q40.5 107.8 41.1 107.9Q41.8 108 42.9 107.1Q44 106.2 44.8 106Q45.5 105.8 47.2 104.1Q49 102.5 51.6 101.1Q54.2 99.8 58.1 97Q62 94.2 63.4 92.9Q64.8 91.5 66.6 89Q68.5 86.5 69 85.2Q69.5 84 69.4 82.5Z","M125 79.6Q124.2 80.2 124.4 82Q124.5 83.8 125.6 86Q126.8 88.2 127.9 89.6Q129 91 132.2 94Q135.5 97 137.5 98.1Q139.5 99.2 140.6 100.2Q141.8 101.2 142.9 101.8Q144 102.2 147.2 104.9Q150.5 107.5 151.2 107.6Q152 107.8 152.6 106.4Q153.2 105 153.2 100.9Q153.2 96.8 152.4 93.5Q151.5 90.2 150.4 88.1Q149.2 86 148.4 85Q147.5 84 145.5 82.4Q143.5 80.8 140.4 79.5Q137.2 78.2 134.4 78.1Q131.5 78 130 78.5Q128.5 79 127.1 79Q125.8 79 125 79.6Z"],"Espalda alta":["M75 81.5Q70.8 80.5 70.4 80.8Q70 81 70 82.5Q70 84 69.1 85.9Q68.2 87.8 65.9 90.5Q63.5 93.2 63.2 94.5Q63 95.8 61.1 97.4Q59.2 99 59.1 99.4Q59 99.8 59.2 100.2Q59.5 100.8 59.5 101.6Q59.5 102.5 60.8 106.9Q62 111.2 63.6 113.5Q65.2 115.8 68.5 118.9Q71.8 122 72.9 122.8Q74 123.5 75.2 123.6Q76.5 123.8 78.4 123.5Q80.2 123.2 80.9 122.9Q81.5 122.5 82.1 122.5Q82.8 122.5 85.5 121Q88.2 119.5 89.4 117.9Q90.5 116.2 90.4 110.1Q90.2 104 89.9 103.2Q89.5 102.5 89.4 99.1Q89.2 95.8 88.4 92.6Q87.5 89.5 86.9 88.2Q86.2 87 85.5 86.1Q84.8 85.2 82 83.9Q79.2 82.5 75 81.5Z","M123.4 80.8Q123 80.5 122.6 80.5Q122.2 80.5 121.5 81Q120.8 81.5 118.6 81.5Q116.5 81.5 112.8 83Q109 84.5 107.8 86.1Q106.5 87.8 105.5 90.2Q104.5 92.8 104.4 95.2Q104.2 97.8 103.9 98.4Q103.5 99 103.5 107.4Q103.5 115.8 104 116.9Q104.5 118 105.2 118.8Q106 119.5 109.2 121.5Q112.5 123.5 116 123.8Q119.5 124 120.9 123.4Q122.2 122.8 123.5 121.8Q124.8 120.8 126.1 119.2Q127.5 117.8 130 113.6Q132.5 109.5 132.9 108.2Q133.2 107 133.2 106.1Q133.2 105.2 133.8 104.2Q134.2 103.2 134.2 102.1Q134.2 101 134.6 100.2Q135 99.5 134.8 98.9Q134.5 98.2 134.6 97.8Q134.8 97.2 130.8 93.1Q126.8 89 125.4 86.4Q124 83.8 123.9 82.4Q123.8 81 123.4 80.8Z"],"Trapecios":["M98.2 112.8Q97.8 112.5 97.8 116.9Q97.8 121.2 98 121.5Q98.2 121.8 100.9 121.6Q103.5 121.5 103.8 121.1Q104 120.8 103.8 120.1Q103.5 119.5 101.6 118.4Q99.8 117.2 99.5 116.8Q99.2 116.2 99.2 115.1Q99.2 114 99 113.5Q98.8 113 98.2 112.8Z","M101.5 55.9Q98.5 54.2 98 54.6Q97.5 55 97.5 61.9Q97.5 68.8 97.8 71.2Q98 73.8 97.5 74.4Q97 75 96.4 75.2Q95.8 75.5 95.5 76.9Q95.2 78.2 95 78.2Q94.8 78.2 94.4 77.6Q94 77 94.6 76.2Q95.2 75.5 95.6 73.4Q96 71.2 96 64.1Q96 57 95.9 56Q95.8 55 95.4 54.6Q95 54.2 93.4 54.9Q91.8 55.5 90.6 56.4Q89.5 57.2 89 58.1Q88.5 59 88.5 60Q88.5 61 87.2 63.2Q86 65.5 84.5 66.9Q83 68.2 76 71.6Q69 75 68.2 75.1Q67.5 75.2 66.6 75.9Q65.8 76.5 65.8 76.9Q65.8 77.2 70.8 78.5Q75.8 79.8 76.2 80.5Q76.8 81.2 78.9 82Q81 82.8 82.9 83.8Q84.8 84.8 85.8 85.9Q86.8 87 87.4 88.2Q88 89.5 88.8 92.2Q89.5 95 89.9 95.1Q90.2 95.2 90.6 94.8Q91 94.2 91.4 94.2Q91.8 94.2 92.9 95.5Q94 96.8 94.2 97.2Q94.5 97.8 94.6 99.6Q94.8 101.5 94.5 105.8Q94.2 110 93.4 111Q92.5 112 92.2 114.5Q92 117 91 118.6Q90 120.2 90 120.6Q90 121 90.4 121.2Q90.8 121.5 93.6 121.5Q96.5 121.5 96.5 114.4Q96.5 107.2 97.4 106.9Q98.2 106.5 98.2 104.5Q98.2 102.5 98.8 101.6Q99.2 100.8 99.4 97.6Q99.5 94.5 100.5 93Q101.5 91.5 102 91.4Q102.5 91.2 103.1 91.6Q103.8 92 104.1 91.9Q104.5 91.8 104.9 90.8Q105.2 89.8 105 88.9Q104.8 88 105.8 86.4Q106.8 84.8 107.9 83.9Q109 83 109.8 82.9Q110.5 82.8 111.1 82.2Q111.8 81.8 112.2 81.8Q112.8 81.8 113.4 81.2Q114 80.8 115.2 80.9Q116.5 81 117.4 80.2Q118.2 79.5 119.9 79Q121.5 78.5 123.5 78.4Q125.5 78.2 126.6 77.8Q127.8 77.2 127.6 76.9Q127.5 76.5 118.9 72.4Q110.2 68.2 108.4 66.4Q106.5 64.5 106 61.8Q105.5 59 105 58.2Q104.5 57.5 101.5 55.9Z","M102.5 92.4Q102 92 101 93.4Q100 94.8 99.9 97.1Q99.8 99.5 100.8 101.1Q101.8 102.8 101.8 107Q101.8 111.2 102.2 111.5Q102.8 111.8 103 103.4Q103.2 95 103.1 93.9Q103 92.8 102.5 92.4Z","M91.5 95.5Q91 95.5 90.8 96.9Q90.5 98.2 90.5 101Q90.5 103.8 90.8 104.9Q91 106 91 110Q91 114 91.4 114.2Q91.8 114.5 92.2 111.9Q92.8 109.2 93.4 108.4Q94 107.5 94.1 104.5Q94.2 101.5 94.1 99.8Q94 98 93.6 97.2Q93.2 96.5 92.6 96Q92 95.5 91.5 95.5Z","M99.9 101.5Q99.5 101.5 99.1 102Q98.8 102.5 98.8 107.4Q98.8 112.2 99.2 113.1Q99.8 114 99.9 115.2Q100 116.5 100.5 116.8Q101 117 101.1 109.9Q101.2 102.8 100.8 102.1Q100.2 101.5 99.9 101.5Z"],"Lumbar":["M92.2 122Q91.8 121.8 90.5 122.1Q89.2 122.5 88.1 125Q87 127.5 84.6 130.2Q82.2 133 79.2 135.8Q76.2 138.5 76.2 138.8Q76.2 139 79.1 142.4Q82 145.8 84.5 149.8Q87 153.8 87.5 155.2Q88 156.8 88 157.6Q88 158.5 89 160.4Q90 162.2 90.2 163.4Q90.5 164.5 90.4 166Q90.2 167.5 89.2 169.5Q88.2 171.5 85.6 173.6Q83 175.8 81.8 176.1Q80.5 176.5 80.4 177Q80.2 177.5 84.6 179.5Q89 181.5 91.1 183.5Q93.2 185.5 94.1 187Q95 188.5 95.6 188.9Q96.2 189.2 96.5 186.2Q96.8 183.2 96.8 165.8Q96.8 148.2 96.4 138.5Q96 128.8 96.4 128.4Q96.8 128 97.2 128Q97.8 128 98 128.4Q98.2 128.8 98 147.5Q97.8 166.2 98 172.9Q98.2 179.5 98.1 184.4Q98 189.2 98.4 189.5Q98.8 189.8 99.2 189.4Q99.8 189 101.1 186.8Q102.5 184.5 103.2 183.8Q104 183 105.8 181.8Q107.5 180.5 109.5 179.5Q111.5 178.5 112.9 178.1Q114.2 177.8 114.6 177.4Q115 177 115 176.8Q115 176.5 114.5 176.1Q114 175.8 113.1 175.8Q112.2 175.8 111.5 175.4Q110.8 175 109.2 173.6Q107.8 172.2 106.8 170.6Q105.8 169 106 167Q106.2 165 106 164.2Q105.8 163.5 105.9 162.8Q106 162 106.6 161.2Q107.2 160.5 107.1 159.1Q107 157.8 107.8 155.8Q108.5 153.8 109.5 152.2Q110.5 150.8 111.1 149.2Q111.8 147.8 114.9 144Q118 140.2 118.1 139.4Q118.2 138.5 116.8 137.4Q115.2 136.2 112.8 133.8Q110.2 131.2 108.4 128.8Q106.5 126.2 106.5 125.9Q106.5 125.5 105.4 123.8Q104.2 122 101.4 122.1Q98.5 122.2 97.8 123.2Q97 124.2 96.5 123.4Q96 122.5 94.4 122.4Q92.8 122.2 92.2 122Z"],"Tríceps":["M56.9 101.8Q56.5 101.2 55.8 101.4Q55 101.5 52.6 103Q50.2 104.5 50.1 105.2Q50 106 48.6 108.4Q47.2 110.8 44.4 116.8Q41.5 122.8 41.1 122.5Q40.8 122.2 41.1 120.5Q41.5 118.8 42.6 116.1Q43.8 113.5 45.1 111.4Q46.5 109.2 46.6 108.5Q46.8 107.8 46.1 107.8Q45.5 107.8 44 108.6Q42.5 109.5 41.5 109.5Q40.5 109.5 38.4 113.5Q36.2 117.5 34.2 123.9Q32.2 130.2 31.4 136.8Q30.5 143.2 31.4 143Q32.2 142.8 32.8 143Q33.2 143.2 33 145.9Q32.8 148.5 32.9 148.9Q33 149.2 34.4 150.5Q35.8 151.8 36.1 152.8Q36.5 153.8 37 153.6Q37.5 153.5 37.6 152.8Q37.8 152 39.4 150.4Q41 148.8 43.6 144.8Q46.2 140.8 47.4 138.4Q48.5 136 48.5 135.5Q48.5 135 48.9 134.6Q49.2 134.2 50.9 130.6Q52.5 127 53 125.2Q53.5 123.5 54 122.6Q54.5 121.8 54.5 121Q54.5 120.2 55.2 118.6Q56 117 56.9 115.9Q57.8 114.8 58 113.9Q58.2 113 58.2 109.5Q58.2 106 57.8 104.1Q57.2 102.2 56.9 101.8Z","M139.5 102Q137.8 101 137.1 101.5Q136.5 102 135.6 105.5Q134.8 109 134.8 110.2Q134.8 111.5 135.4 112.5Q136 113.5 136.6 116Q137.2 118.5 137.8 119.2Q138.2 120 138.2 121Q138.2 122 141.9 130.6Q145.5 139.2 148.6 144.5Q151.8 149.8 153.2 150.9Q154.8 152 154.9 153Q155 154 155.4 154.4Q155.8 154.8 156.2 154.8Q156.8 154.8 157.2 154.1Q157.8 153.5 157.5 152.8Q157.2 152 157.5 147.5Q157.8 143 157.6 142.1Q157.5 141.2 157 140.2Q156.5 139.2 156.5 138.6Q156.5 138 156 137.2Q155.5 136.5 155.1 135.2Q154.8 134 155 133.4Q155.2 132.8 155.6 133Q156 133.2 157.1 136.9Q158.2 140.5 159.5 142Q160.8 143.5 161.1 143.4Q161.5 143.2 161.5 142Q161.5 140.8 161 138.8Q160.5 136.8 160.5 135.4Q160.5 134 160 132.4Q159.5 130.8 159.5 129.5Q159.5 128.2 158.4 125Q157.2 121.8 157.2 121.1Q157.2 120.5 156.9 119.9Q156.5 119.2 156.5 118.6Q156.5 118 154.4 113.4Q152.2 108.8 151 108.1Q149.8 107.5 146.9 105.2Q144 103 143.2 102.9Q142.5 102.8 142.5 103.1Q142.5 103.5 143.5 104.5Q144.5 105.5 146.9 109.8Q149.2 114 149.2 114.6Q149.2 115.2 149.5 115.5Q149.8 115.8 149.8 116.1Q149.8 116.5 149.5 116.6Q149.2 116.8 148.6 116Q148 115.2 145.9 111Q143.8 106.8 142.8 105.6Q141.8 104.5 141.5 103.8Q141.2 103 139.5 102Z"],"Dorsales":["M62 113.2Q61 113.2 60.8 114.1Q60.5 115 61.4 117Q62.2 119 62.2 119.8Q62.2 120.5 62.9 121.5Q63.5 122.5 63.5 123.8Q63.5 125 63.9 125.6Q64.2 126.2 64.2 126.8Q64.2 127.2 65.9 130.8Q67.5 134.2 68.4 135.2Q69.2 136.2 70.2 136.8Q71.2 137.2 72.8 137.5Q74.2 137.8 76 136.6Q77.8 135.5 81.1 131.8Q84.5 128 86 125.5Q87.5 123 87.4 122.6Q87.2 122.2 86.5 122.2Q85.8 122.2 84.4 123.1Q83 124 81 124.4Q79 124.8 78.4 124.4Q77.8 124 76.1 124.1Q74.5 124.2 72.5 122.9Q70.5 121.5 67.5 118.5Q64.5 115.5 63.8 114.4Q63 113.2 62 113.2Z","M133.2 121Q133.2 120 132.8 119.1Q132.2 118.2 132.2 117.4Q132.2 116.5 131.9 116.4Q131.5 116.2 129 118.9Q126.5 121.5 125.4 121.6Q124.2 121.8 121.5 123.4Q118.8 125 116.5 125Q114.2 125 112.5 124.4Q110.8 123.8 109.1 122.8Q107.5 121.8 107.1 121.8Q106.8 121.8 106.6 122Q106.5 122.2 108.8 125.9Q111 129.5 113.6 132.2Q116.2 135 118 136.1Q119.8 137.2 120.9 137.4Q122 137.5 123.6 136.9Q125.2 136.2 126.2 135.4Q127.2 134.5 128.9 130.6Q130.5 126.8 130.5 126Q130.5 125.2 131.9 123.6Q133.2 122 133.2 121Z","M72.9 138.6Q72.2 138.5 71.2 139.1Q70.2 139.8 70.2 140.4Q70.2 141 70.8 141.8Q71.2 142.5 71.2 143.2Q71.2 144 71.8 144.8Q72.2 145.5 72.2 146.1Q72.2 146.8 72.8 147.4Q73.2 148 73.2 149.5Q73.2 151 74.1 153.9Q75 156.8 75 159Q75 161.2 74.6 162.1Q74.2 163 74.2 163.8Q74.2 164.5 73.9 165.1Q73.5 165.8 73.2 167.4Q73 169 72.6 169.6Q72.2 170.2 72.2 171.1Q72.2 172 71.8 173Q71.2 174 71.1 175.4Q71 176.8 74 176.8Q77 176.8 77.9 177Q78.8 177.2 80 176.4Q81.2 175.5 82.1 175.4Q83 175.2 84.9 173.8Q86.8 172.2 86.6 171.8Q86.5 171.2 86.8 170.8Q87 170.2 88.1 169.4Q89.2 168.5 89.5 168Q89.8 167.5 89.9 166Q90 164.5 89.8 163.4Q89.5 162.2 88.8 161.6Q88 161 86.1 156.8Q84.2 152.5 82 148.9Q79.8 145.2 79.9 144.9Q80 144.5 79.8 144Q79.5 143.5 78.2 142.5Q77 141.5 76.8 140.8Q76.5 140 75.5 139.9Q74.5 139.8 74 139.2Q73.5 138.8 72.9 138.6Z","M124.5 138.6Q123.8 138.5 122 139.4Q120.2 140.2 116.9 143.8Q113.5 147.2 112.9 147.5Q112.2 147.8 112 148.4Q111.8 149 111.9 149.9Q112 150.8 110.1 154.2Q108.2 157.8 107.4 161.9Q106.5 166 106.8 167Q107 168 107.6 168.9Q108.2 169.8 108.4 171Q108.5 172.2 109.6 173.4Q110.8 174.5 111.2 174.8Q111.8 175 112.6 175Q113.5 175 114.8 175.6Q116 176.2 119.1 176.2Q122.2 176.2 123.5 176.8Q124.8 177.2 125.1 177Q125.5 176.8 125.5 175.9Q125.5 175 125 174.1Q124.5 173.2 124.5 172.6Q124.5 172 124 171.2Q123.5 170.5 123 168.4Q122.5 166.2 122 165.6Q121.5 165 121.4 163.4Q121.2 161.8 121.4 157.1Q121.5 152.5 122 151.1Q122.5 149.8 122.5 148.8Q122.5 147.8 123 146.8Q123.5 145.8 123.5 144.9Q123.5 144 124 143.2Q124.5 142.5 124.9 141.2Q125.2 140 125.2 139.4Q125.2 138.8 124.5 138.6Z"],"Antebrazo y agarre":["M41.4 154Q41.2 151.8 40.8 151.9Q40.2 152 39.5 152.8Q38.8 153.5 37.8 155.1Q36.8 156.8 35.1 158.1Q33.5 159.5 32.1 160.2Q30.8 161 28.1 167.6Q25.5 174.2 25.5 174.8Q25.5 175.2 25 176.2Q24.5 177.2 24.6 177.6Q24.8 178 25.4 177.8Q26 177.5 32.1 170.1Q38.2 162.8 39.4 161.9Q40.5 161 41 158.6Q41.5 156.2 41.4 154Z","M32.4 147.4Q32.2 145.5 31 145.8Q29.8 146 27.6 148.4Q25.5 150.8 23.1 154.5Q20.8 158.2 19.5 161.2Q18.2 164.2 17.8 166Q17.2 167.8 17.2 169.2Q17.2 170.8 16.8 172.1Q16.2 173.5 16.2 175.4Q16.2 177.2 15.8 178.9Q15.2 180.5 15.1 182.9Q15 185.2 14.6 186Q14.2 186.8 14.2 187.8Q14.2 188.8 13.9 189.4Q13.5 190 13.4 192Q13.2 194 12.8 195.2Q12.2 196.5 12.2 197.5Q12.2 198.5 11.9 199.2Q11.5 200 11.4 201.2Q11.2 202.5 10.9 203.1Q10.5 203.8 10.5 204.4Q10.5 205 11.6 205.6Q12.8 206.2 13.2 205.9Q13.8 205.5 13.8 204.9Q13.8 204.2 14.6 202.4Q15.5 200.5 16 198.4Q16.5 196.2 17 195.5Q17.5 194.8 18.1 192.6Q18.8 190.5 19.9 188.5Q21 186.5 21.2 185.2Q21.5 184 22.8 182Q24 180 24 178.6Q24 177.2 25.2 174.2Q26.5 171.2 27.6 167.4Q28.8 163.5 29.2 163Q29.8 162.5 30 161.6Q30.2 160.8 30.6 160.4Q31 160 32.2 159.5Q33.5 159 35.2 157.2Q37 155.5 37 155.1Q37 154.8 35.8 153.6Q34.5 152.5 34.5 151.8Q34.5 151 33.5 150.1Q32.5 149.2 32.4 147.4Z","M157.2 159.1Q156.5 159.2 156.1 160.1Q155.8 161 156 161.8Q156.2 162.5 156 163Q155.8 163.5 156 164.1Q156.2 164.8 161.6 171.4Q167 178 167.5 178.1Q168 178.2 168.2 177.9Q168.5 177.5 168.4 176.4Q168.2 175.2 166.6 171.1Q165 167 164.6 164.8Q164.2 162.5 163.6 161.6Q163 160.8 163 160Q163 159.2 162.6 159.1Q162.2 159 161.6 159.4Q161 159.8 159.5 159.4Q158 159 157.2 159.1Z","M161.4 146Q159.5 145.2 159.4 148.2Q159.2 151.2 158.9 152.2Q158.5 153.2 157.6 154.4Q156.8 155.5 156.4 155.5Q156 155.5 154.5 154.1Q153 152.8 152.4 152.8Q151.8 152.8 151.9 156.2Q152 159.8 153.1 160.9Q154.2 162 154.8 162.1Q155.2 162.2 155.4 161Q155.5 159.8 156.1 159.1Q156.8 158.5 158.4 158.9Q160 159.2 161.4 158.9Q162.8 158.5 163.1 158.9Q163.5 159.2 163.5 159.9Q163.5 160.5 164.1 161.5Q164.8 162.5 165.1 164.8Q165.5 167 166.5 169.1Q167.5 171.2 167.5 172Q167.5 172.8 168.4 175Q169.2 177.2 168.8 178.2Q168.2 179.2 169.9 181.2Q171.5 183.2 171.5 184.4Q171.5 185.5 172.9 188Q174.2 190.5 174.4 191.2Q174.5 192 175.2 193.4Q176 194.8 178.2 200.5Q180.5 206.2 181.1 206.2Q181.8 206.2 182.1 206Q182.5 205.8 182.5 205Q182.5 204.2 181.6 201.6Q180.8 199 180.6 197.8Q180.5 196.5 180 195.5Q179.5 194.5 179.5 193.5Q179.5 192.5 179 191.5Q178.5 190.5 178.5 189.4Q178.5 188.2 178 187Q177.5 185.8 177.5 184.6Q177.5 183.5 177.1 182.4Q176.8 181.2 176.6 177.5Q176.5 173.8 176 171.4Q175.5 169 174.5 166.5Q173.5 164 173.5 163.4Q173.5 162.8 172.4 160.4Q171.2 158 168.9 154.2Q166.5 150.5 164.9 148.6Q163.2 146.8 161.4 146Z","M39.5 164.4Q39.5 162.8 38.6 163.4Q37.8 164 33.9 168.4Q30 172.8 26.6 177.1Q23.2 181.5 22.6 182.8Q22 184 21.8 185.2Q21.5 186.5 20.4 188.5Q19.2 190.5 18.6 192.6Q18 194.8 17.5 195.5Q17 196.2 16.5 198.4Q16 200.5 15.1 202.4Q14.2 204.2 14.1 205.6Q14 207 14.4 207.5Q14.8 208 15.2 208Q15.8 208 16.1 207.6Q16.5 207.2 20.1 199.8Q23.8 192.2 30 182.8Q36.2 173.2 37.9 169.6Q39.5 166 39.5 164.4Z","M154.4 163.1Q153.5 162.5 153.4 164.5Q153.2 166.5 154.9 170Q156.5 173.5 163.9 185Q171.2 196.5 173.9 202Q176.5 207.5 177.1 208Q177.8 208.5 178.1 208.4Q178.5 208.2 179.1 207.6Q179.8 207 179.8 206.4Q179.8 205.8 177.8 201Q175.8 196.2 175.6 195.5Q175.5 194.8 174.8 193.4Q174 192 173.9 191.2Q173.8 190.5 172.4 188Q171 185.5 170.9 184.1Q170.8 182.8 169.5 181.5Q168.2 180.2 161.8 172Q155.2 163.8 154.4 163.1Z"],"Glúteos":["M66.5 186Q66.5 186.5 71 184Q75.5 181.5 79 181.4Q82.5 181.2 82.5 180.9Q82.5 180.5 80.5 179.9Q78.5 179.2 74.5 179.4Q70.5 179.5 69.6 180.2Q68.8 181 67.6 183.2Q66.5 185.5 66.5 186Z","M135.5 201.8Q135.5 197.5 134.5 195Q133.5 192.5 132.4 190.6Q131.2 188.8 128.9 186.9Q126.5 185 126.9 184.9Q127.2 184.8 128.1 185.6Q129 186.5 129.5 186.5Q130 186.5 130.1 186.2Q130.2 186 129.2 183.8Q128.2 181.5 127.5 180.8Q126.8 180 124.4 179.5Q122 179 118.9 179.1Q115.8 179.2 114.1 179.8Q112.5 180.2 109.8 181.9Q107 183.5 104.5 185.9Q102 188.2 101.8 189.1Q101.5 190 100.9 190.8Q100.2 191.5 99.6 194.4Q99 197.2 98.8 197.5Q98.5 197.8 97.6 197Q96.8 196.2 95.5 193.1Q94.2 190 92.2 187.5Q90.2 185 87.8 183.6Q85.2 182.2 82.2 182Q79.2 181.8 78.4 182.4Q77.5 183 76.2 183Q75 183 74.4 183.6Q73.8 184.2 72.6 184.8Q71.5 185.2 69.6 186.6Q67.8 188 66.6 188Q65.5 188 65.5 188.8Q65.5 189.5 64.4 191.5Q63.2 193.5 62.4 195.9Q61.5 198.2 61.2 199.4Q61 200.5 61 202.8Q61 205 61.8 208.2Q62.5 211.5 63.5 213.5Q64.5 215.5 66.1 217.5Q67.8 219.5 68.9 220.4Q70 221.2 72.1 222.2Q74.2 223.2 76.2 223.8Q78.2 224.2 80.4 224.2Q82.5 224.2 84.2 223.8Q86 223.2 88 222.2Q90 221.2 91.5 219.9Q93 218.5 93.6 217.5Q94.2 216.5 95.2 214.1Q96.2 211.8 96.2 206.1Q96.2 200.5 96.4 200.1Q96.5 199.8 97 199.5Q97.5 199.2 97.9 199.6Q98.2 200 98.2 205.1Q98.2 210.2 99 211Q99.8 211.8 100.5 214Q101.2 216.2 101.9 217.2Q102.5 218.2 104.1 219.8Q105.8 221.2 108.1 222.4Q110.5 223.5 112.5 223.9Q114.5 224.2 116.4 224.2Q118.2 224.2 120.1 223.8Q122 223.2 124 222.2Q126 221.2 127.2 220.2Q128.5 219.2 130.4 216.9Q132.2 214.5 133.4 212.2Q134.5 210 135 208Q135.5 206 135.5 201.8Z"],"Isquiosurales":["M135.9 215.6Q135.8 213.2 133.5 216.1Q131.2 219 129.6 220.5Q128 222 128.1 222.2Q128.2 222.5 129 222.5Q129.8 222.5 130.4 223.5Q131 224.5 131.2 229.5Q131.5 234.5 131.8 235.4Q132 236.2 132.2 236.2Q132.5 236.2 132.9 235.8Q133.2 235.2 133.5 233.6Q133.8 232 134.5 230.6Q135.2 229.2 135.6 223.6Q136 218 135.9 215.6Z","M61.9 215.5Q61.2 215.2 61.4 220.5Q61.5 225.8 61.9 226.5Q62.2 227.2 62.5 230.6Q62.8 234 63.4 235.1Q64 236.2 64 237.5Q64 238.8 64.6 239.6Q65.2 240.5 65.6 244.6Q66 248.8 66.6 249.2Q67.2 249.8 67.2 252.6Q67.2 255.5 67.6 256.1Q68 256.8 68.5 260.6Q69 264.5 69.6 264.9Q70.2 265.2 70.6 266Q71 266.8 70.9 268.5Q70.8 270.2 71.2 271.1Q71.8 272 71.8 274.1Q71.8 276.2 72.1 277Q72.5 277.8 72.5 278.9Q72.5 280 73.1 280.2Q73.8 280.5 74.8 277.5Q75.8 274.5 77.6 270.6Q79.5 266.8 80.5 264Q81.5 261.2 82.1 258.5Q82.8 255.8 83.1 255.1Q83.5 254.5 83.5 253.9Q83.5 253.2 84.6 252Q85.8 250.8 86.6 246.4Q87.5 242 86.9 240.8Q86.2 239.5 86.2 237.6Q86.2 235.8 86 235.4Q85.8 235 85.6 233.5Q85.5 232 85 231.2Q84.5 230.5 84.2 229.5Q84 228.5 83.2 228Q82.5 227.5 79.9 227.6Q77.2 227.8 75.6 227.1Q74 226.5 72.9 225.4Q71.8 224.2 69.8 223.1Q67.8 222 66 220.2Q64.2 218.5 63.4 217.1Q62.5 215.8 61.9 215.5Z","M128 223Q126.5 223 125.1 224Q123.8 225 123 225.2Q122.2 225.5 121.2 226.4Q120.2 227.2 116.6 227.5Q113 227.8 112.1 228.2Q111.2 228.8 110.8 232.2Q110.2 235.8 110.2 240.4Q110.2 245 110.6 247.2Q111 249.5 111.8 251.2Q112.5 253 112.9 254.9Q113.2 256.8 116.4 265Q119.5 273.2 120 273.5Q120.5 273.8 120.9 272.5Q121.2 271.2 123.1 270.2Q125 269.2 125.2 269.5Q125.5 269.8 125.5 270.5Q125.5 271.2 126.4 272.9Q127.2 274.5 127.5 276.4Q127.8 278.2 128.2 278.6Q128.8 279 129.4 278.5Q130 278 129.9 277Q129.8 276 130.2 274.9Q130.8 273.8 130.8 270.6Q130.8 267.5 130.1 266.2Q129.5 265 129.5 263Q129.5 261 128.9 260Q128.2 259 128.2 256.8Q128.2 254.5 129.2 252.2Q130.2 250 131.2 245.5Q132.2 241 131.5 237.1Q130.8 233.2 130.9 232Q131 230.8 130.8 227.6Q130.5 224.5 130 223.8Q129.5 223 128 223Z","M137.9 204Q137.2 203.8 137.1 206.1Q137 208.5 136.8 209.1Q136.5 209.8 136.6 211.8Q136.8 213.8 136.2 221.9Q135.8 230 135 231Q134.2 232 133.8 234.9Q133.2 237.8 132.9 238.5Q132.5 239.2 132.6 240.4Q132.8 241.5 131.8 245.8Q130.8 250 129.8 252.2Q128.8 254.5 128.8 256.8Q128.8 259 129.4 260Q130 261 130 263Q130 265 130.6 266.2Q131.2 267.5 131.2 270.6Q131.2 273.8 130.9 274.5Q130.5 275.2 130.5 276.1Q130.5 277 132.1 278.5Q133.8 280 135 280.1Q136.2 280.2 137 280.8Q137.8 281.2 138.1 280.6Q138.5 280 138.6 278.4Q138.8 276.8 139.6 274Q140.5 271.2 141.1 267.5Q141.8 263.8 142.2 262.1Q142.8 260.5 142.8 259.1Q142.8 257.8 143.2 255.5Q143.8 253.2 143.9 244.9Q144 236.5 143.8 234.4Q143.5 232.2 143.5 229Q143.5 225.8 142.5 220.4Q141.5 215 141 213.5Q140.5 212 140.5 211Q140.5 210 140 209.1Q139.5 208.2 139.5 207.6Q139.5 207 139 205.6Q138.5 204.2 137.9 204Z","M59 206.4Q58.5 206 57.9 206.9Q57.2 207.8 57.2 209.1Q57.2 210.5 56.8 211.6Q56.2 212.8 56.2 214.1Q56.2 215.5 55.8 216.6Q55.2 217.8 55.2 219.2Q55.2 220.8 54.8 222Q54.2 223.2 54.2 225.4Q54.2 227.5 53.8 229.9Q53.2 232.2 53.2 235Q53.2 237.8 53 238.1Q52.8 238.5 53.1 247.6Q53.5 256.8 53.9 257.6Q54.2 258.5 54.2 260Q54.2 261.5 54.8 263Q55.2 264.5 55.2 265.8Q55.2 267 55.8 268.6Q56.2 270.2 56.2 271.2Q56.2 272.2 56.8 273.5Q57.2 274.8 57.2 275.6Q57.2 276.5 57.8 277.2Q58.2 278 58.2 279.5Q58.2 281 58.8 282Q59.2 283 59.2 283.8Q59.2 284.5 60 284.5Q60.8 284.5 61.6 284.9Q62.5 285.2 63.5 286.1Q64.5 287 64.8 287.8Q65 288.5 65.4 288.6Q65.8 288.8 66 288.4Q66.2 288 66.1 287.4Q66 286.8 66.6 286.4Q67.2 286 67 285Q66.8 284 67.5 283.1Q68.2 282.2 68.2 281.6Q68.2 281 68.9 279.9Q69.5 278.8 69.9 278.5Q70.2 278.2 71 278.5Q71.8 278.8 71.9 278.2Q72 277.8 71.5 276.8Q71 275.8 71.1 273.9Q71.2 272 70.8 271.1Q70.2 270.2 70.4 268.5Q70.5 266.8 69.5 265.8Q68.5 264.8 68 260.8Q67.5 256.8 67.1 256.1Q66.8 255.5 66.9 253.2Q67 251 66.2 250Q65.5 249 65.1 244.9Q64.8 240.8 64.1 240.1Q63.5 239.5 63.5 238Q63.5 236.5 62.9 235.2Q62.2 234 62 230.6Q61.8 227.2 61.4 226.5Q61 225.8 60.8 220Q60.5 214.2 60.8 213.5Q61 212.8 60.4 211.8Q59.8 210.8 59.6 208.8Q59.5 206.8 59 206.4Z","M91.8 240.1Q91.2 239 90.4 239.2Q89.5 239.5 88.9 240.1Q88.2 240.8 87.2 245.8Q86.2 250.8 85.9 251.5Q85.5 252.2 84.8 252.9Q84 253.5 83.5 255.8Q83 258 82.6 258.6Q82.2 259.2 82.1 260.2Q82 261.2 81 264Q80 266.8 78.1 270.6Q76.2 274.5 75.2 277.9Q74.2 281.2 73.5 282.2Q72.8 283.2 73.5 284.4Q74.2 285.5 73.9 287.2Q73.5 289 73.9 290.1Q74.2 291.2 74.4 293.2Q74.5 295.2 75.4 296Q76.2 296.8 76.2 297.6Q76.2 298.5 76.8 299.2Q77.2 300 77.6 299.9Q78 299.8 78.2 299.1Q78.5 298.5 78.5 297.4Q78.5 296.2 79 294.9Q79.5 293.5 79.5 292.2Q79.5 291 80 290.1Q80.5 289.2 81 286.2Q81.5 283.2 82 282.1Q82.5 281 82.5 280Q82.5 279 83 278.1Q83.5 277.2 83.5 276.2Q83.5 275.2 84 274.5Q84.5 273.8 84.5 272.9Q84.5 272 85.4 270Q86.2 268 86.4 266.2Q86.5 264.5 87 263.6Q87.5 262.8 87.5 262.1Q87.5 261.5 88.1 260.5Q88.8 259.5 88.8 258.5Q88.8 257.5 89.1 256.6Q89.5 255.8 90.1 251.1Q90.8 246.5 91.5 245Q92.2 243.5 92.2 242.4Q92.2 241.2 91.8 240.1Z","M109.6 233.9Q109.2 233.8 108.4 234.9Q107.5 236 106.8 236.4Q106 236.8 105.4 238.4Q104.8 240 105 244.5Q105.2 249 105.8 250.1Q106.2 251.2 106.2 252.4Q106.2 253.5 106.6 254.5Q107 255.5 107.6 259.5Q108.2 263.5 109.6 267.9Q111 272.2 111.1 273.6Q111.2 275 112.1 277.6Q113 280.2 113 281.2Q113 282.2 113.5 283.2Q114 284.2 115 287.9Q116 291.5 116.6 295.5Q117.2 299.5 117.6 300Q118 300.5 118.2 300.5Q118.5 300.5 118.9 300Q119.2 299.5 119.4 298.4Q119.5 297.2 120.1 296.8Q120.8 296.2 121.5 293.9Q122.2 291.5 122 290.2Q121.8 289 121.8 286.1Q121.8 283.2 122.2 282.2Q122.8 281.2 122.8 280.5Q122.8 279.8 122 279.2Q121.2 278.8 120.5 277.1Q119.8 275.5 119.2 273.8Q118.8 272 116.8 267.4Q114.8 262.8 113.4 257.9Q112 253 111.2 251.2Q110.5 249.5 110.1 247.2Q109.8 245 109.9 239.5Q110 234 109.6 233.9Z","M131.1 278.6Q130.2 278.5 129.4 279.2Q128.5 280 128.5 280.6Q128.5 281.2 129.4 283Q130.2 284.8 130.2 285.4Q130.2 286 130.8 286.8Q131.2 287.5 131.2 287.9Q131.2 288.2 132.6 290.8Q134 293.2 134.5 295Q135 296.8 135.8 297.2Q136.5 297.8 136.6 291.8Q136.8 285.8 137 285.4Q137.2 285 137.2 284Q137.2 283 136.8 282Q136.2 281 135.1 280.9Q134 280.8 133 279.8Q132 278.8 131.1 278.6Z","M71.4 281.4Q70.5 279.2 70 279.5Q69.5 279.8 68.9 282.4Q68.2 285 67.8 286.2Q67.2 287.5 66 289.5Q64.8 291.5 63.9 293.8Q63 296 61.6 298.1Q60.2 300.2 59.8 301.8Q59.2 303.2 59.2 304.4Q59.2 305.5 59.6 305.8Q60 306 61.4 305.8Q62.8 305.5 65.2 305.8Q67.8 306 71.4 305.9Q75 305.8 75.8 305Q76.5 304.2 76.9 302.8Q77.2 301.2 75.8 299Q74.2 296.8 73.9 293.2Q73.5 289.8 72.9 288.6Q72.2 287.5 72.2 285.5Q72.2 283.5 71.4 281.4Z","M125.8 279.9Q125.2 279.8 124.8 280.5Q124.2 281.2 123.8 285.8Q123.2 290.2 122.8 291.2Q122.2 292.2 121.8 294.4Q121.2 296.5 120.5 297.2Q119.8 298 119.8 298.8Q119.8 299.5 119.1 300.6Q118.5 301.8 119 303.2Q119.5 304.8 120.2 305.4Q121 306 121.9 305.8Q122.8 305.5 123.5 305.8Q124.2 306 127.6 305.8Q131 305.5 134.1 305.6Q137.2 305.8 137.4 305Q137.5 304.2 137 302.6Q136.5 301 134 297.1Q131.5 293.2 129.9 289.9Q128.2 286.5 127.2 283.2Q126.2 280 125.8 279.9Z","M62.9 286.4Q61.5 285.2 60.9 285.2Q60.2 285.2 59.9 285.8Q59.5 286.2 59.5 286.9Q59.5 287.5 59.8 287.9Q60 288.2 60.1 292.1Q60.2 296 60.8 295.8Q61.2 295.5 62.9 292.2Q64.5 289 64.4 288.2Q64.2 287.5 62.9 286.4Z","M125.6 272.1Q124.8 270.5 123.8 270.6Q122.8 270.8 122.1 271.2Q121.5 271.8 121.4 273.2Q121.2 274.8 121 275.1Q120.8 275.5 121.1 276.8Q121.5 278 122.4 278.6Q123.2 279.2 123.4 279.9Q123.5 280.5 123.8 280.5Q124 280.5 124.5 279.9Q125 279.2 126.1 278.8Q127.2 278.2 127.1 277.4Q127 276.5 126.1 276.1Q125.2 275.8 125.9 274.8Q126.5 273.8 125.6 272.1Z"],"Aductores":["M91.1 231.8Q91 225.8 90 225.9Q89 226 87 227.1Q85 228.2 84.9 229Q84.8 229.8 85.4 230.8Q86 231.8 86.1 233.4Q86.2 235 86.5 235.4Q86.8 235.8 86.8 237.5Q86.8 239.2 87 239.6Q87.2 240 87.8 240Q88.2 240 89.8 238.9Q91.2 237.8 91.1 231.8Z","M108 226.4Q106 225.5 105.2 225.6Q104.5 225.8 104.6 231.5Q104.8 237.2 105 237.2Q105.2 237.2 105.8 236.5Q106.2 235.8 106.8 235.6Q107.2 235.5 108.8 233.9Q110.2 232.2 110.5 230.1Q110.8 228 110.4 227.6Q110 227.2 108 226.4Z"],"Gemelos y tobillo":["M59.1 309.8Q58.8 309.5 58 309.9Q57.2 310.2 54.9 314.1Q52.5 318 50.9 321.2Q49.2 324.5 49.2 325Q49.2 325.5 48.2 327.6Q47.2 329.8 47.2 330.5Q47.2 331.2 46.4 333.5Q45.5 335.8 45.5 341.2Q45.5 346.8 45.9 347.4Q46.2 348 46.2 349.1Q46.2 350.2 46.8 351.5Q47.2 352.8 47.6 353.1Q48 353.5 48.9 353.4Q49.8 353.2 51.1 351.8Q52.5 350.2 53.5 348Q54.5 345.8 55.5 345Q56.5 344.2 57.9 340.1Q59.2 336 59 335.5Q58.8 335 58.8 333.5Q58.8 332 59.5 329.5Q60.2 327 60.2 319.9Q60.2 312.8 59.9 311.4Q59.5 310 59.1 309.8Z","M70.5 308.8Q70 308.8 68.4 311Q66.8 313.2 66.9 314.9Q67 316.5 66.6 317.2Q66.2 318 66.2 319.1Q66.2 320.2 65.9 320.9Q65.5 321.5 65.5 323.2Q65.5 325 65 325.8Q64.5 326.5 64.5 333.8Q64.5 341 64.9 341.9Q65.2 342.8 65.2 343.5Q65.2 344.2 65.8 345.1Q66.2 346 66.2 346.8Q66.2 347.5 66.9 348.6Q67.5 349.8 67.9 351.1Q68.2 352.5 69 353.5Q69.8 354.5 70.2 354.6Q70.8 354.8 71.5 354.1Q72.2 353.5 73.4 351Q74.5 348.5 75.4 345.2Q76.2 342 76.5 338.5Q76.8 335 76.5 334.6Q76.2 334.2 76.2 331Q76.2 327.8 75 323.4Q73.8 319 73.4 315.2Q73 311.5 72.4 311Q71.8 310.5 71.8 310Q71.8 309.5 71.4 309.1Q71 308.8 70.5 308.8Z","M126.4 309.2Q125.8 308.8 125.1 309.1Q124.5 309.5 124 310.4Q123.5 311.2 122.5 314Q121.5 316.8 121.5 318.6Q121.5 320.5 120.5 323.1Q119.5 325.8 119.5 328Q119.5 330.2 119 331.1Q118.5 332 118.5 335.2Q118.5 338.5 118.9 339.8Q119.2 341 119.2 342Q119.2 343 119.8 344Q120.2 345 120.2 345.6Q120.2 346.2 120.8 347Q121.2 347.8 121.2 348.5Q121.2 349.2 122.2 351.6Q123.2 354 124 355.1Q124.8 356.2 125.4 356.2Q126 356.2 126.8 355.8Q127.5 355.2 129.1 351.8Q130.8 348.2 130.8 345.4Q130.8 342.5 131.1 341.4Q131.5 340.2 131.6 336.2Q131.8 332.2 131.6 328.8Q131.5 325.2 131 323.9Q130.5 322.5 130.5 321.4Q130.5 320.2 130.1 319.5Q129.8 318.8 129.9 316.8Q130 314.8 129.2 314Q128.5 313.2 127.8 311.5Q127 309.8 126.4 309.2Z","M137.5 309.2Q137.2 309.2 136.9 310Q136.5 310.8 136.5 319.9Q136.5 329 137.4 331.9Q138.2 334.8 138.2 335.9Q138.2 337 139.2 339.5Q140.2 342 140.2 342.5Q140.2 343 141.6 346Q143 349 143 350.1Q143 351.2 143.4 352Q143.8 352.8 144.9 353.8Q146 354.8 147 355Q148 355.2 148.2 354.9Q148.5 354.5 148.5 353.4Q148.5 352.2 148.9 351.6Q149.2 351 149.4 350.1Q149.5 349.2 149.5 342Q149.5 334.8 149 333.5Q148.5 332.2 148.5 331.6Q148.5 331 148 330.2Q147.5 329.5 147.5 328.9Q147.5 328.2 147 327.5Q146.5 326.8 146.5 326.2Q146.5 325.8 144.5 321.6Q142.5 317.5 142.5 317.1Q142.5 316.8 140.9 313.9Q139.2 311 138.5 310.1Q137.8 309.2 137.5 309.2Z","M73 306.4Q72 306.5 72 307.4Q72 308.2 72.6 308.8Q73.2 309.2 73.8 309.1Q74.2 309 74.4 307.9Q74.5 306.8 74.2 306.5Q74 306.2 73 306.4Z","M67.9 306.5Q67.5 306.2 64.6 306.2Q61.8 306.2 61.4 306.5Q61 306.8 61 307.9Q61 309 60.5 309.6Q60 310.2 60.4 311.5Q60.8 312.8 60.8 319.9Q60.8 327 60.5 327.6Q60.2 328.2 60.5 329Q60.8 329.8 60 330.9Q59.2 332 59.6 333.2Q60 334.5 59.8 334.9Q59.5 335.2 59.6 335.8Q59.8 336.2 58.5 340Q57.2 343.8 56.9 344.5Q56.5 345.2 55.4 346.2Q54.2 347.2 54 348.6Q53.8 350 53.4 350.2Q53 350.5 52.5 351.8Q52 353 51.1 353.9Q50.2 354.8 49.8 354.9Q49.2 355 48.8 354.6Q48.2 354.2 47.9 354.4Q47.5 354.5 47.9 357.8Q48.2 361 48.9 362.6Q49.5 364.2 49.5 365.9Q49.5 367.5 49.9 368.2Q50.2 369 50.2 370.2Q50.2 371.5 50.8 372.9Q51.2 374.2 51.4 377Q51.5 379.8 52 380.8Q52.5 381.8 52.6 385.5Q52.8 389.2 53.2 389.1Q53.8 389 54.4 388.4Q55 387.8 55.9 386.4Q56.8 385 57.2 382.4Q57.8 379.8 57.8 378Q57.8 376.2 58 376Q58.2 375.8 58.5 376Q58.8 376.2 58.9 377.1Q59 378 58.9 381.6Q58.8 385.2 60 387.2Q61.2 389.2 61.6 389.1Q62 389 62.2 387.8Q62.5 386.5 62.5 384.2Q62.5 382 63.5 379.1Q64.5 376.2 64.5 375.1Q64.5 374 64.9 373.4Q65.2 372.8 65.4 371.8Q65.5 370.8 66 369.8Q66.5 368.8 66.5 368Q66.5 367.2 67 366.4Q67.5 365.5 67.5 365Q67.5 364.5 68 363.6Q68.5 362.8 68.5 362.1Q68.5 361.5 69.4 359.4Q70.2 357.2 70.2 356.2Q70.2 355.2 69.5 354.8Q68.8 354.2 68.1 352.9Q67.5 351.5 66.6 351Q65.8 350.5 66 349.4Q66.2 348.2 65.1 344.6Q64 341 64 333.6Q64 326.2 64.5 325.5Q65 324.8 65 323.1Q65 321.5 65.4 320.9Q65.8 320.2 65.2 319.2Q64.8 318.2 65.6 317.4Q66.5 316.5 66.2 315.9Q66 315.2 66.1 313.6Q66.2 312 67.2 309.8Q68.2 307.5 68.2 307.1Q68.2 306.8 67.9 306.5Z","M124.5 306.5Q121 306.5 120.8 307Q120.5 307.5 121 308.4Q121.5 309.2 122 309.1Q122.5 309 123 308.5Q123.5 308 124.9 308.1Q126.2 308.2 126.8 308.8Q127.2 309.2 127.9 310.6Q128.5 312 129.4 312.8Q130.2 313.5 130.2 316.1Q130.2 318.8 131.2 319.6Q132.2 320.5 131.8 321.9Q131.2 323.2 132.2 324.6Q133.2 326 133.2 326.6Q133.2 327.2 132.6 328.1Q132 329 132 334.6Q132 340.2 131.6 341.4Q131.2 342.5 131.4 344.9Q131.5 347.2 129.5 351.8Q127.5 356.2 126.6 357.2Q125.8 358.2 126 359.5Q126.2 360.8 126.8 361.8Q127.2 362.8 127.2 363.6Q127.2 364.5 127.8 365.5Q128.2 366.5 128.2 367.4Q128.2 368.2 128.8 369.2Q129.2 370.2 129.2 371.4Q129.2 372.5 130.1 375Q131 377.5 132 383.1Q133 388.8 133.6 388.8Q134.2 388.8 135.2 387.2Q136.2 385.8 136.5 383.8Q136.8 381.8 137.1 381.5Q137.5 381.2 137.8 381.5Q138 381.8 138.1 383Q138.2 384.2 138.8 385.4Q139.2 386.5 140.2 387.9Q141.2 389.2 141.9 389.4Q142.5 389.5 143 388.8Q143.5 388 143.2 387Q143 386 143.2 384.6Q143.5 383.2 143.5 380.5Q143.5 377.8 144 376.2Q144.5 374.8 144.5 373.5Q144.5 372.2 145 370.6Q145.5 369 146.1 364.9Q146.8 360.8 147 360.4Q147.2 360 147.2 358Q147.2 356 145.6 354.8Q144 353.5 143.2 352.4Q142.5 351.2 142.5 350.1Q142.5 349 141.6 347.2Q140.8 345.5 140.8 345Q140.8 344.5 140.1 343.1Q139.5 341.8 138.8 341.4Q138 341 138.2 339.9Q138.5 338.8 138.1 337.9Q137.8 337 137.6 335.5Q137.5 334 136.8 333.5Q136 333 136.1 332.2Q136.2 331.5 135.8 330.6Q135.2 329.8 135.4 322Q135.5 314.2 135.1 313.8Q134.8 313.2 134.8 311.1Q134.8 309 135.2 307.9Q135.8 306.8 135.6 306.5Q135.5 306.2 133.6 306.1Q131.8 306 129.9 306.2Q128 306.5 124.5 306.5Z"]},"lines":[],"knees":[]}}};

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
      <div class="xinfo"><strong>${esc(ex.name)}</strong><span>${esc(ex.muscle_group)}${esc(mat)}${ex.coach_id ? ' · Propio' : ''}</span></div>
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
  pressBanca: { ids: ['E001', 'E002', 'E003', 'E016', 'E017', 'E018', 'E504', 'E556'], cue: 'Baja la barra al pecho con control y empuja hasta estirar los brazos.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: barOver },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [3, -15], eq: () => mBench(66, 152, 118), wt: barOver } },
  pressManc: { ids: ['E004', 'E021', 'E618'], cue: 'Baja las mancuernas a los lados del pecho y sube juntándolas arriba.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: dbs },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [5, -6], eq: () => mBench(66, 152, 118), wt: dbs } },
  flexiones: { ids: ['E010', 'E011', 'E012', 'E013', 'E110', 'E024', 'E025', 'E026', 'E027'], cue: 'Cuerpo recto como una tabla. Baja el pecho hacia el suelo y empuja.',
    a: { hip: [102, 108], tor: -82, foot: [160, 144], ft: [5, 6], ha: [62, 146], es: -1 },
    b: { hip: [93, 134], tor: -88, foot: [160, 144], ft: [5, 6], ha: [62, 146], es: -1 } },
  aperturas: { ids: ['E006'], cue: 'Brazos casi estirados, ábrelos en arco hasta notar el pecho y ciérralos arriba.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [8, 34], eq: () => mBench(66, 152, 118), wt: dbs },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], hr: [0, -46], eq: () => mBench(66, 152, 118), wt: dbs } },
  dominadas: { ids: ['E030', 'E031', 'E032', 'E052', 'E277', 'E528', 'E049', 'E050'], cue: 'Desde colgado, sube llevando el pecho a la barra y baja controlando.',
    a: { vb: HANG, hang: 1, hip: [95, 100], tor: 0, foot: [92, 166], ha: [95, 11], eq: () => mLine([55, 11], [135, 11], 4) },
    b: { vb: HANG, hang: 1, hip: [95, 72], tor: -6, foot: [88, 138], ha: [95, 11], es: -1, eq: () => mLine([55, 11], [135, 11], 4) } },
  jalon: { ids: [], cue: 'Tira de la barra hacia la parte alta del pecho llevando los codos abajo.',
    a: { hip: [95, 118], tor: -12, foot: [138, 147], ha: [100, 30], eq: (J) => mLine([70, 124], [112, 124], 6) + mLine([100, 2], J.hand, 2) + mLine([92, 30], [112, 30], 4, '#C6F135') },
    b: { hip: [95, 118], tor: -12, foot: [138, 147], ha: [112, 76], eq: (J) => mLine([70, 124], [112, 124], 6) + mLine([100, 2], J.hand, 2) + mLine([104, 76], [124, 76], 4, '#C6F135') } },
  remoBarra: { ids: ['E036', 'E037', 'E055', 'E056', 'E520', 'E521'], cue: 'Espalda recta e inclinada. Lleva la barra al abdomen sin balancear el cuerpo.',
    a: { hip: [92, 92], tor: 58, foot: [88, 147], ha: [128, 112], wt: barOver },
    b: { hip: [92, 92], tor: 58, foot: [88, 147], ha: [112, 92], wt: barOver } },
  remoSentado: { ids: ['E039', 'E041', 'E060', 'E514', 'E515', 'E516', 'E517', 'E518', 'E522', 'E523', 'E524', 'E525'], cue: 'Pecho alto. Lleva las manos al abdomen juntando los omóplatos.',
    a: { hip: [90, 118], tor: 0, foot: [138, 147], ha: [128, 84], eq: (J) => mLine([66, 124], [108, 124], 6) + mLine(J.hand, [182, 96], 2) },
    b: { hip: [90, 118], tor: 0, foot: [138, 147], ha: [96, 100], eq: (J) => mLine([66, 124], [108, 124], 6) + mLine(J.hand, [182, 96], 2) } },
  pesoMuerto: { ids: ['E044', 'E045', 'E046', 'E183'], cue: 'Empuja el suelo con las piernas, espalda neutra y extiende la cadera arriba.',
    a: { hip: [88, 108], tor: 70, foot: [82, 147], ha: [112, 141], wt: (J) => mPlate([112, 141], 9) },
    b: { hip: [92, 82], tor: 3, foot: [88, 147], ha: [96, 86], wt: (J) => mPlate(J.hand, 9) } },
  facePull: { ids: ['E047'], cue: 'Tira de la cuerda hacia la cara abriendo los codos hacia fuera y arriba.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [146, 42], eq: (J) => mLine(J.hand, [178, 34], 2) },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [112, 32], es: -1, eq: (J) => mLine(J.hand, [178, 34], 2) } },
  pressMilitar: { ids: ['E064'], cue: 'Aprieta glúteos y abdomen. Empuja la barra por encima de la cabeza.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [105, 36], wt: barOver },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [101, -6], wt: barOver } },
  extTrasNuca: { ids: ['E108', 'E561', 'E647'], cue: 'Codos fijos apuntando arriba. Estira los brazos subiendo la mancuerna.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [93, 30], es: 1, wt: dbs },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [101, -6], wt: dbs } },
  curlBarra: { ids: ['E094', 'E100'], cue: 'Codos pegados al cuerpo. Sube la barra hacia los hombros sin balancearte.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [103, 88], wt: barOver },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [120, 36], wt: barOver } },
  curlMancuerna: { ids: ['E095', 'E096', 'E116', 'E643'], cue: 'Codos pegados al cuerpo. Sube la mancuerna controlando también la bajada.',
    a: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [103, 88], wt: dbs },
    b: { hip: [100, 80], tor: 0, foot: [100, 147], ha: [120, 36], wt: dbs } },
  pressFrances: { ids: ['E106', 'E120', 'E121', 'E122', 'E646', 'E648', 'E649'], cue: 'Codos quietos apuntando arriba. Baja la barra hacia la frente y estira.',
    a: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [92, 63], eq: () => mBench(66, 152, 118), wt: barOver },
    b: { hip: [132, 112], tor: -90, foot: [150, 147], ha: [78, 70], eq: () => mBench(66, 152, 118), wt: barOver } },
  tricepsPolea: { ids: ['E107', 'E118', 'E553', 'E559', 'E560'], cue: 'Codos pegados a las costillas. Estira los brazos hacia abajo.',
    a: { hip: [100, 80], tor: 6, foot: [100, 147], ha: [122, 64], eq: (J) => mLine(J.hand, [128, -10], 2) },
    b: { hip: [100, 80], tor: 6, foot: [100, 147], ha: [106, 88], eq: (J) => mLine(J.hand, [128, -10], 2) } },
  fondosBanco: { ids: ['E109'], cue: 'Manos en el banco, codos hacia atrás. Baja la cadera y empuja arriba.',
    a: { hip: [100, 103], tor: -8, foot: [150, 147], ha: [80, 110], eq: () => mBench(60, 92, 112) },
    b: { hip: [100, 128], tor: -8, foot: [150, 147], ha: [80, 110], eq: () => mBench(60, 92, 112) } },
  sentadilla: { ids: ['E125', 'E126', 'E141', 'E142', 'E143', 'E144', 'E145', 'E146', 'E564', 'E575', 'E589', 'E573'], cue: 'Rodillas hacia fuera, espalda firme. Baja controlado y empuja el suelo.',
    a: { hip: [100, 82], tor: 4, foot: [100, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) },
    b: { hip: [84, 126], tor: 40, foot: [100, 147], hr: [-6, -4], wt: (J) => mPlate(mOff(J.sh, -3, -3), 8) } },
  goblet: { ids: ['E127', 'E269'], cue: 'Mancuerna pegada al pecho, torso erguido. Baja entre las rodillas.',
    a: { hip: [100, 82], tor: 2, foot: [100, 147], hr: [14, 4], wt: dbs },
    b: { hip: [86, 124], tor: 22, foot: [100, 147], hr: [14, 2], wt: dbs } },
  prensa: { ids: ['E129', 'E147', 'E148', 'E568', 'E569', 'E570'], cue: 'Espalda pegada al respaldo. Baja hasta unos 90° y empuja sin bloquear las rodillas.',
    a: { hip: [70, 118], tor: -45, foot: [125, 78], ha: [84, 104], eq: (J) => mLine(mOff(J.hip, -22, 22), mOff(J.sh, -8, -8), 5) + mLine(mOff(J.foot, 4, 22), mOff(J.foot, 14, -2), 6) },
    b: { hip: [70, 118], tor: -45, foot: [100, 100], ha: [84, 104], eq: (J) => mLine(mOff(J.hip, -22, 22), mOff(J.sh, -8, -8), 5) + mLine(mOff(J.foot, 3, 16), mOff(J.foot, 13, -6), 6) } },
  bulgara: { ids: ['E131', 'E572', 'E151', 'E152'], cue: 'Pie de atrás en el banco. Baja en vertical con el torso firme.',
    a: { hip: [92, 84], tor: 4, foot: [120, 147], foot2: [64, 111], ks2: -1, hr: [2, 46], eq: () => mBench(40, 76, 116), wt: dbs },
    b: { hip: [98, 112], tor: 8, foot: [122, 147], foot2: [64, 111], ks2: -1, hr: [2, 46], eq: () => mBench(40, 76, 116), wt: dbs } },
  zancada: { ids: ['E132', 'E133', 'E134', 'E571'], cue: 'Da un paso largo y baja la rodilla de atrás hacia el suelo.',
    a: { hip: [100, 82], tor: 0, foot: [100, 147], hr: [2, 46], wt: dbs },
    b: { hip: [98, 114], tor: 0, foot: [128, 147], foot2: [68, 147], ft: [5, 6], ks2: -1, hr: [2, 46], wt: dbs } },
  rumano: { ids: ['E156', 'E157', 'E167', 'E580', 'E581', 'E651'], cue: 'Empuja la cadera hacia atrás con la espalda recta. La barra roza las piernas.',
    a: { hip: [100, 82], tor: 0, foot: [98, 147], ha: [104, 86], wt: barOver },
    b: { hip: [78, 86], tor: 75, foot: [98, 147], ha: [112, 118], wt: barOver } },
  curlFemoral: { ids: ['E158', 'E577', 'E582', 'E652', 'E653'], cue: 'Cadera pegada al banco. Lleva los talones hacia los glúteos.',
    a: { hip: [120, 114], tor: -90, foot: [186, 112], ft: [3, 6], ha: [62, 116], eq: () => mBench(60, 152, 121) },
    b: { hip: [120, 114], tor: -90, foot: [150, 78], ft: [3, 6], ks: 1, ha: [62, 116], eq: () => mBench(60, 152, 121) } },
  hipThrust: { ids: ['E174', 'E190', 'E175', 'E191', 'E583', 'E584', 'E660'], cue: 'Sube la cadera apretando glúteos hasta alinear rodillas, cadera y hombros.',
    a: { hip: [100, 138], tor: -50, foot: [135, 147], ha: [100, 128], eq: () => mBench(34, 76, 114), wt: (J) => mPlate(mOff(J.hip, 0, -7), 8) },
    b: { hip: [100, 112], tor: -90, foot: [135, 147], ha: [100, 106], eq: () => mBench(34, 76, 114), wt: (J) => mPlate(mOff(J.hip, 0, -7), 8) } },
  gemelos: { ids: ['E205', 'E207', 'E217', 'E218', 'E380', 'E406', 'E407', 'E443', 'E475', 'E594', 'E595', 'E661', 'E662', 'E663'], cue: 'Sube todo lo que puedas sobre las puntas y baja despacio hasta estirar.',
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
  /* NUEVOS:INI */
  curlPolea: { ids: ['E099', 'E117', 'E550', 'E551', 'E642'], cue: "Codos pegados al cuerpo. Sube la polea sin balancear el tronco." },
  curlBayesiano: { ids: ['E640'], cue: "Brazo por detrás del cuerpo. Sube la mano sin mover el codo y nota el bíceps estirado abajo." },
  curlInclinado: { ids: ['E098'], cue: "Tumbado en el banco inclinado, brazos colgando rectos hacia el suelo. Sube sin mover los codos." },
  curlPredicador: { ids: ['E097', 'E544', 'E545', 'E546', 'E547'], cue: "Brazo apoyado en el pupitre. Sube sin despegar el codo y baja controlando hasta casi estirar." },
  curlConcentracion: { ids: ['E115'], cue: "Sentado, codo apoyado en el muslo. Sube la mancuerna despacio y baja sin soltar la tensión." },
  curlSpider: { ids: ['E114', 'E641'], cue: "Pecho apoyado en el banco inclinado, brazos colgando rectos. Sube sin balancear." },
  curlFemoralSentado: { ids: ['E159', 'E160', 'E578'], cue: "Espalda pegada al respaldo. Lleva los talones hacia abajo y atrás y vuelve controlando." },
  nordic: { ids: ['E153', 'E162', 'E170', 'E171', 'E172', 'E378'], cue: "Rodillas apoyadas y tobillos sujetos. Baja el cuerpo recto, frenando con los isquios, y vuelve." },
  gemeloSentado: { ids: ['E206', 'E219', 'E597'], cue: "Rodillas dobladas a 90°. Sube los talones todo lo que puedas y baja despacio." },
  puenteGluteo: { ids: ['E176', 'E193', 'E192', 'E655'], cue: "Tumbado boca arriba, pies apoyados. Sube la cadera apretando glúteos y baja sin tocar el suelo del todo." },
  curlFemoralPuente: { ids: ['E165', 'E161', 'E168', 'E169', 'E656', 'E657', 'E658'], cue: "Cadera arriba y firme. Desliza los talones hacia los glúteos y vuelve estirando sin bajar la cadera." },
  extensionRodilla: { ids: ['E130', 'E149', 'E150', 'E574'], cue: "Espalda pegada al respaldo. Estira las rodillas sin bloquearlas y baja despacio." },
  sentadillaHack: { ids: ['E128', 'E565', 'E566', 'E567', 'E650'], cue: "Espalda y cabeza pegadas al respaldo. Baja controlado hasta unos 90° y empuja la plataforma." },
  stepUp: { ids: ['E135', 'E323', 'E198', 'E136', 'E440', 'E472', 'E473'], cue: "Pisa el cajón entero con el pie. Empuja con esa pierna para subir y baja controlado." },
  pressInclinado: { ids: ['E005', 'E505', 'E619', 'E502'], cue: "Banco inclinado, omóplatos juntos. Baja hasta la parte alta del pecho y empuja en vertical." },
  pressMaquina: { ids: ['E015', 'E501', 'E503', 'E624', 'E508', 'E022'], cue: "Espalda pegada al respaldo. Empuja las asas al frente sin bloquear los codos y vuelve despacio." },
  fondosParalelas: { ids: ['E014', 'E028', 'E302', 'E506', 'E554', 'E555'], cue: "Brazos estirados, hombros lejos de las orejas. Baja con control hasta unos 90° en el codo y empuja." },
  patadaTriceps: { ids: ['E557', 'E558'], cue: "Torso inclinado y codo fijo pegado al cuerpo. Estira el brazo hacia atrás y vuelve." },
  rumanoUnaPierna: { ids: ['E166', 'E464'], cue: "Apoyado en una pierna, la otra va atrás en línea con el torso. Baja con la espalda recta y vuelve apretando el glúteo." },
  hiperextension: { ids: ['E164', 'E532', 'E659', 'E243', 'E605', 'E701', 'E703'], cue: "Cadera apoyada en la almohadilla. Sube el torso hasta quedar en línea con las piernas, sin pasarte." },
  remoMancuerna: { ids: ['E038', 'E629'], cue: "Una mano apoyada en el banco, espalda plana. Lleva la mancuerna hacia la cadera con el codo pegado." },
  remoInvertido: { ids: ['E058', 'E059', 'E301'], cue: "Cuerpo recto como una tabla. Lleva el pecho a la barra juntando los omóplatos y baja controlado." },
  pullover: { ids: ['E043', 'E626', 'E526'], cue: "Brazos casi estirados. Lleva la mancuerna por detrás de la cabeza hasta notar el estiramiento y vuelve en arco." },
  sitUp: { ids: ['E240'], cue: "Pies sujetos, manos al pecho o tras la nuca sin tirar del cuello. Sube el tronco despacio y baja controlado." },
  crunchPolea: { ids: ['E236', 'E598', 'E603', 'E664'], cue: "Cuerda a la altura de la cabeza. Redondea el tronco llevando los codos a las rodillas, sin tirar con los brazos." },
  ruedaAbdominal: { ids: ['E238'], cue: "Rodillas apoyadas, espalda neutra. Rueda hacia delante sin hundir la zona lumbar y vuelve con el abdomen." },
  rodillasColgado: { ids: ['E189', 'E601', 'E602', 'E204'], cue: "Colgado sin balancearte. Sube las rodillas hacia el pecho curvando la pelvis y baja despacio." },
  toesToBar: { ids: ['E274', 'E303', 'E253', 'E275', 'E252'], cue: "Piernas casi rectas. Lleva los pies a la barra controlando el balanceo y baja sin soltar la tensión." },
  patadaGluteo: { ids: ['E177', 'E194', 'E585', 'E586', 'E593'], cue: "Apoyado y con el tronco firme. Lleva la pierna hacia atrás apretando el glúteo, sin arquear la espalda." },
  pressHombroSentado: { ids: ['E065', 'E066', 'E083', 'E534', 'E535'], cue: "Espalda apoyada y abdomen firme. Empuja hacia arriba sin arquear la zona lumbar y baja hasta la altura de las orejas." },
  pressHombroUna: { ids: ['E543', 'E667', 'E082', 'E081'], cue: "Aprieta glúteos y abdomen. Empuja la mancuerna arriba con un brazo sin inclinar el tronco." },
  elevacionLateral: { ids: ['E067', 'E068', 'E069', 'E084', 'E085', 'E086', 'E537'], cue: "Codos ligeramente flexionados. Sube los brazos hacia los lados hasta la altura de los hombros y baja despacio." },
  elevacionLateralUna: { ids: ['E632', 'E633'], cue: "Codo ligeramente flexionado. Sube el brazo hacia el lado hasta la altura del hombro y baja controlado." },
  remoAlMenton: { ids: ['E071', 'E540'], cue: "Agarre algo más ancho que los hombros. Sube la barra pegada al cuerpo con los codos por encima de las manos." },
  crucePolasAltoBajo: { ids: ['E007'], cue: "Ligera inclinación al frente, codos algo flexionados. Cierra los brazos en arco hasta cruzar las manos delante y vuelve sin soltar la tensión." },
  crucePolasBajoAlto: { ids: ['E008'], cue: "Poleas bajas, pecho alto. Sube los brazos en arco hasta juntar las manos a la altura del pecho y baja controlado." },
  crucePolasPecho: { ids: ['E507', 'E029'], cue: "Poleas a la altura del pecho. Junta las manos al frente con los codos ligeramente flexionados y abre despacio." },
  crucePolasUna: { ids: ['E621', 'E622'], cue: "Un brazo cada vez, tronco estable. Lleva la mano en arco hacia el centro y vuelve controlando." },
  aperturasContractor: { ids: ['E009', 'E623'], cue: "Espalda pegada al respaldo, codos ligeramente flexionados. Junta los brazos al frente apretando el pecho y abre despacio." },
  jalonAncho: { ids: ['E033', 'E509', 'E512', 'E053'], cue: "Agarre ancho. Lleva la barra a la parte alta del pecho bajando los codos hacia las costillas, sin balancear el tronco." },
  jalonEstrecho: { ids: ['E034', 'E511', 'E513'], cue: "Agarre estrecho: las manos casi juntas. Baja la barra al pecho con los codos hacia delante y pegados al cuerpo." },
  jalonUna: { ids: ['E035', 'E510', 'E625'], cue: "Un brazo cada vez, tronco quieto. Lleva el codo hacia la cadera y vuelve estirando despacio." },
  plancha: { ids: ['E245'], cue: "Cuerpo recto de cabeza a talones. Aprieta glúteos y abdomen, sin hundir ni subir la cadera; respira y mantén." },
  planchaToque: { ids: ['E246'], cue: "Plancha alta con pies algo abiertos. Toca el hombro contrario sin girar la cadera y alterna." },
  birdDog: { ids: ['E232'], cue: "A cuatro apoyos con la espalda plana. Estira brazo y pierna contrarios sin girar la cadera y vuelve controlando." },
  hollow: { ids: ['E241', 'E251'], cue: "Zona lumbar pegada al suelo. Eleva hombros y piernas estiradas formando una \"banana\" y mantén sin soltar el abdomen." },
  superman: { ids: ['E700'], cue: "Boca abajo, brazos estirados. Eleva a la vez brazos, pecho y piernas sin forzar el cuello y baja despacio." },
  kbSwing: { ids: ['E267', 'E665'], cue: "Bisagra de cadera, no sentadilla. El impulso sale de los glúteos: lanza la pesa hasta el pecho con los brazos relajados." },
  kbSwingAmericano: { ids: ['E268'], cue: "Mismo impulso de cadera, pero la pesa sube por encima de la cabeza con los brazos estirados. Cuida no arquear la espalda arriba." },
  elevacionFrontal: { ids: ['E070', 'E634'], cue: "De pie, tronco quieto. Sube el brazo estirado al frente hasta la altura del hombro y baja controlando, sin balanceo." },
  elevacionFrontalPolea: { ids: ['E538', 'E539'], cue: "De espaldas a la polea baja. Sube el brazo estirado al frente hasta el hombro con el tronco firme." },
  carrySuitcase: { ids: ['E242'], cue: "Un solo peso al costado, tronco recto sin inclinarte. Camina con pasos cortos y controla el equilibrio." },
  carryRack: { ids: ['E256'], cue: "Peso en la posición de rack, codos pegados. Camina erguido apretando el abdomen sin arquear la espalda." },
  carryOverhead: { ids: ['E257'], cue: "Peso arriba con el brazo bloqueado y la costilla abajo. Camina despacio con el hombro estable." },
  pistol: { ids: ['E279'], cue: "Una pierna apoyada, la otra estirada al frente. Baja controlado con el talón en el suelo y sube sin impulso." },
  pistolAsistida: { ids: ['E465'], cue: "Agarrado a las asas, ayúdate lo justo con los brazos. Baja a una pierna con control y sube empujando con la pierna." },
  wallSit: { ids: ['E138'], cue: "Espalda pegada a la pared y muslos paralelos al suelo, rodillas sobre los tobillos. Mantén sin apoyar las manos en las piernas." },
  tibialis: { ids: ['E209', 'E222', 'E223'], cue: "Espalda y glúteos contra la pared, pies adelantados. Sube las puntas de los pies hacia las espinillas y baja despacio." },
  sledPush: { ids: ['E283', 'E319', 'E334'], cue: "Cuerpo inclinado, brazos estirados sobre el trineo. Pasos potentes y cortos empujando el suelo con la espalda firme." },
  pulloverPolea: { ids: ['E042', 'E061', 'E527'], cue: "Brazos casi estirados y tronco ligeramente inclinado. Lleva la barra o cuerda en arco hasta los muslos sintiendo el dorsal." },
  pullThrough: { ids: ['E173', 'E654'], cue: "De espaldas a la polea, cuerda entre las piernas. Bisagra de cadera con espalda neutra y vuelve a ponerte de pie empujando la cadera al frente." },
  saltoVertical: { ids: ['E336', 'E337', 'E357', 'E358', 'E359', 'E360', 'E361', 'E467', 'E424'], cue: "Flexiona cadera y rodillas, impulsa los brazos arriba y salta lo más alto posible. Aterriza suave con las rodillas flexionadas." },
  aterrizaje: { ids: ['E381', 'E416', 'E492', 'E493', 'E466', 'E416'], cue: "Aterriza sobre el antepié y baja a media sentadilla absorbiendo el impacto: rodillas sobre los pies, pecho alto, sin que se junten." },
  pogo: { ids: ['E216', 'E342', 'E343', 'E362', 'E363'], cue: "Rodillas casi estiradas. Rebota con los tobillos, contactos muy breves y rápidos, tronco firme." },
  tuckJump: { ids: ['E373'], cue: "Salta explosivo y lleva las rodillas al pecho en el aire. Aterriza suave y repite con control." },
  boxJump: { ids: ['E272', 'E339', 'E299'], cue: "Salta con los dos pies a la vez y cae sobre el cajón en media sentadilla. Sube erguido y baja caminando." },
  saltoHorizontal: { ids: ['E338', 'E348', 'E366', 'E367'], cue: "Balancea los brazos atrás, extiende cadera y rodillas y salta lo más lejos posible. Aterriza estable con la cadera atrás." },
  sprint: { ids: ['E352', 'E353', 'E389', 'E390', 'E399', 'E400', 'E423', 'E418', 'E409'], cue: "Inclinación al frente, rodilla alta y empuje potente. Brazos a 90° golpeando atrás y adelante, contacto con el antepié." },
  carrera: { ids: ['E317', 'E321', 'E328', 'E329', 'E330', 'E388', 'E349'], cue: "Tronco erguido y relajado, paso corto y rápido, aterrizando bajo el cuerpo. Brazos sueltos a 90°." },
  cinta: { ids: ['E607', 'E608'], cue: "Mira al frente y no te agarres a la barra. Pisa en el centro de la cinta con pasos ligeros y regulares." },
  thruster: { ids: ['E259'], cue: "Sentadilla frontal profunda y, al subir, usa la inercia para empujar la barra por encima de la cabeza hasta bloquear los codos." },
  pushPress: { ids: ['E265', 'E266', 'E666'], cue: "Flexiona un poco las rodillas con el tronco vertical y empuja con las piernas para lanzar la barra arriba, bloqueando los codos." },
  ohSquat: { ids: ['E295'], cue: "Barra sobre la cabeza con brazos bloqueados. Baja profundo con el pecho abierto y las rodillas siguiendo los pies." },
  cleanPull: { ids: ['E292', 'E293'], cue: "Barra pegada a las piernas. Empuja el suelo, extiende cadera y rodillas con fuerza y encoge los hombros al final, con los brazos largos." },
  powerClean: { ids: ['E260', 'E290', 'E308'], cue: "Tira de la barra pegada al cuerpo, extiende explosivo y baja bajo ella para recibirla en el rack con los codos adelantados." },
  powerSnatch: { ids: ['E262', 'E294', 'E309', 'E296'], cue: "Agarre ancho. Extiende explosivo y lleva la barra arriba de un solo gesto, recibiéndola con los brazos bloqueados." },
  wallBall: { ids: ['E273'], cue: "Sentadilla con el balón al pecho y, al subir, lánzalo a la marca de la pared. Recíbelo y baja de nuevo sin pausa." },
  balonPecho: { ids: ['E354', 'E421'], cue: "Balón al pecho, paso firme y empuje explosivo hacia delante extendiendo codos y cadera a la vez." },
  balonSobreCabeza: { ids: ['E356', 'E422'], cue: "Balón tras la cabeza con el abdomen firme. Lleva los brazos adelante y lánzalo con todo el tronco, sin arquear la espalda." },
  balonScoop: { ids: ['E376'], cue: "Bisagra de cadera con el balón entre las piernas. Extiende cadera y rodillas con fuerza y lánzalo hacia arriba y atrás." },
  remoErgometro: { ids: ['E316', 'E616', 'E326', 'E327'], cue: "Empuja primero con las piernas, después inclina el tronco y termina tirando con los brazos. Recupera en orden inverso, controlando." },
  skiErg: { ids: ['E315', 'E324', 'E325'], cue: "Brazos arriba, baja las manos hacia las caderas con un movimiento de bisagra de cadera y rodillas. Tira con dorsales y core, no solo con los brazos." },
  prensaGemelos: { ids: ['E208', 'E220'], cue: "Solo la parte delantera del pie en la plataforma, rodillas casi estiradas. Sube todo lo que puedas sobre las puntas y baja estirando el gemelo." },
  colgado: { ids: ['E105', 'E051'], cue: "Agarre firme, cuerpo colgado. Deprime los omóplatos alejando los hombros de las orejas sin doblar los codos y suelta despacio." },
  /* NUEVOS:FIN */
};

const MOVE_BY_ID = {};
Object.keys(MOVES).forEach((k) => MOVES[k].ids.forEach((id) => { MOVE_BY_ID[id] = MOVES[k]; }));
const MOVE_KEY_BY_ID = {};
Object.keys(MOVES).forEach((k) => MOVES[k].ids.forEach((id) => { MOVE_KEY_BY_ID[id] = k; }));
const moveOf = (ex) => (ex && MOVE_BY_ID[ex.source_id || ex.id]) || null;

const _dibWait = {};
function loadDibChunk(file, cb) {
  if (_dibWait[file] === 'ok') return cb();
  if (_dibWait[file]) { _dibWait[file].push(cb); return; }
  _dibWait[file] = [cb];
  window.dibLoaded = (f) => { const l = _dibWait[f]; if (!l || l === 'ok') return; _dibWait[f] = 'ok'; l.forEach((fn) => fn()); };
  const sc = document.createElement('script');
  sc.src = './' + file;
  sc.onerror = () => { const l = _dibWait[file]; _dibWait[file] = null; document.querySelectorAll('[data-dkey] .muted').forEach((p) => { p.textContent = 'No se ha podido cargar el dibujo.'; }); };
  document.head.appendChild(sc);
}
function moveHtml(ex) {
  const m = moveOf(ex);
  if (!m) return '';
  // Dibujos nuevos (muñeco articulado, archivo dibujos.js). Si no hay dibujo nuevo, se usa el antiguo.
  const mkey = MOVE_KEY_BY_ID[ex.source_id || ex.id];
  const art = window.DIBUJOS && window.DIBUJOS[mkey];
  if (!art && window.DIB_CHUNK && window.DIB_CHUNK[mkey]) {
    // El dibujo está en un trozo aparte: se descarga solo cuando se necesita.
    loadDibChunk(window.DIB_CHUNK[mkey], () => {
      document.querySelectorAll('[data-dkey="' + mkey + '"]').forEach((el) => { const t = document.createElement('div'); t.innerHTML = moveHtml(ex); el.replaceWith(...t.childNodes); });
    });
    return `<div class="artbox" data-dkey="${esc(mkey)}"><div class="artstage single"><p class="muted" style="text-align:center;padding:60px 0">Cargando dibujo…</p></div></div>`;
  }
  if (art && art.svg) {
    // Muñeco articulado animado: un solo dibujo cuyas articulaciones se mueven del inicio al final.
    return `<div class="artbox"><div class="artstage${art.single ? ' single' : ''}"><div class="fr">${art.svg}</div></div><p class="artview">Vista ${esc(art.v)}${art.single ? ' · posición' : ' · movimiento'}</p></div><p class="mcue">${esc(m.cue)}</p>`;
  }
  if (art) {
    return `<div class="artbox"><div class="artstage${art.single ? ' single' : ''}"><div class="fr fa">${art.a}</div>${art.single ? '' : `<div class="fr fb">${art.b}</div>`}</div><p class="artview">Vista ${esc(art.v)}${art.single ? ' · posición' : ' · inicio y final'}</p></div><p class="mcue">${esc(m.cue)}</p>`;
  }
  const panel = (p, label) => `<div class="mpanel">${moveFigure(p)}<span>${label}</span></div>`;
  return `<div class="moves${m.single ? ' single' : ''}">${panel(m.a, m.single ? 'Posición' : '1 · Inicio')}${m.single ? '' : panel(m.b, '2 · Final')}</div><p class="mcue">${esc(m.cue)}</p>`;
}

function closeSheet() {
  const old = document.getElementById('sheet');
  if (old) old.remove();
  document.body.classList.remove('sheet-open');
}

function openCreateExercise(groups, materials, onCreated) {
  closeSheet();
  const bg = document.createElement('div');
  bg.id = 'sheet'; bg.className = 'sheet-bg';
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Crear ejercicio">
      <button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
      <h2 class="sheet-title">Crear ejercicio</h2>
      <p class="muted">Solo lo verás tú${me && me.role === 'student' ? ' y tu entrenador' : ' y tus alumnos'}.</p>
      <form id="cx-form" class="stack" novalidate>
        <label>Nombre<input type="text" id="cx-name" maxlength="80" placeholder="Ej. Press de banca con pausa" required></label>
        <label>Músculo principal<select id="cx-group">${groups.map((g) => `<option>${esc(g)}</option>`).join('')}</select></label>
        <label>Material<select id="cx-mat"><option value="">Sin material / peso corporal</option>${materials.map((m) => `<option>${esc(m)}</option>`).join('')}</select></label>
        <label>Se registra<select id="cx-rec">
          <option value="kg_reps">Kilos y repeticiones</option><option value="reps">Repeticiones</option>
          <option value="tiempo">Tiempo</option><option value="distancia">Distancia</option></select></label>
        <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="cx-side"> Se hace por cada lado</label>
        <label>Consejo de técnica (opcional)<textarea id="cx-tip" rows="2" maxlength="300"></textarea></label>
        <div id="cx-msg" class="msg hidden"></div>
        <button type="submit" class="primary big" id="cx-save">Guardar ejercicio</button>
      </form>
    </div>`;
  document.body.appendChild(bg); document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  bg.querySelector('#cx-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = bg.querySelector('#cx-name').value.trim();
    if (name.length < 3) return showMessage('cx-msg', 'Escribe un nombre (mínimo 3 letras).');
    const btn = bg.querySelector('#cx-save'); setBusy(btn, true, 'Guardando…');
    const r = await db.rpc('create_custom_exercise', {
      p_name: name, p_group: bg.querySelector('#cx-group').value, p_material: bg.querySelector('#cx-mat').value,
      p_record: bg.querySelector('#cx-rec').value, p_per_side: bg.querySelector('#cx-side').checked, p_tip: bg.querySelector('#cx-tip').value.trim(),
    });
    if (r.error || !r.data) { setBusy(btn, false, 'Guardar ejercicio'); return showMessage('cx-msg', friendlyError(r.error || {}) + ' (¿has ejecutado ejercicios-propios.sql en Supabase?)'); }
    const g = await db.from('exercises').select('id, source_id, coach_id, name, block, muscle_group, other_muscles, quality, material, record_type, alt_record_type, per_side, extra_load, variant, tip, warning').eq('id', r.data).single();
    setBusy(btn, false, 'Guardar ejercicio');
    if (g.error || !g.data) return showMessage('cx-msg', friendlyError(g.error || {}));
    closeSheet(); onCreated(g.data);
  });
}

let guiasPromise = null;
function loadGuias() {
  if (window.GUIAS) return Promise.resolve(window.GUIAS);
  if (!guiasPromise) guiasPromise = new Promise((resolve) => {
    const sc = document.createElement('script'); sc.src = './guias.js?v=' + APP_BUILD;
    sc.onload = () => resolve(window.GUIAS || {}); sc.onerror = () => { guiasPromise = null; resolve({}); };
    document.head.appendChild(sc);
  });
  return guiasPromise;
}
function guiaHtml(g) {
  return `<details class="guide" open><summary>Cómo se hace</summary>
    <p class="g-res">${esc(g[0])}</p>
    <ol class="g-steps">${g[1].map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
    <p class="g-err"><strong>Errores típicos:</strong> ${esc(g[2])}</p></details>`;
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
      <div id="sheet-guide"></div>
      ${picking ? '<button type="button" class="primary big" id="sheet-add">Añadir al día</button>' : ''}
      ${me && ex.coach_id && ex.coach_id === me.id ? '<button type="button" class="secondary" id="sheet-del" style="margin-top:10px">Borrar mi ejercicio</button><div id="sheet-del-msg" class="msg hidden"></div>' : ''}
    </div>`;
  document.body.appendChild(bg);
  document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  if (ex.source_id) loadGuias().then((G) => {
    const g = G[ex.source_id]; const box = document.getElementById('sheet-guide');
    if (g && box) box.innerHTML = guiaHtml(g);
  });
  const del = bg.querySelector('#sheet-del');
  if (del) del.addEventListener('click', async () => {
    if (!confirm('¿Borrar "' + ex.name + '"? No se puede deshacer.')) return;
    const r = await db.rpc('delete_custom_exercise', { p_id: ex.id });
    if (r.error) return showMessage('sheet-del-msg', friendlyError(r.error));
    libraryCache = null; closeSheet(); renderLibrary(window.__libOpts);
  });
  const add = bg.querySelector('#sheet-add');
  if (add) add.addEventListener('click', () => { onAdd(); add.textContent = 'Añadido ✓'; setTimeout(closeSheet, 450); });
}

// options.pick(ex): modo selección para el plan. options.onDone(): volver al plan.
async function renderLibrary(options) {
  const opts = options || {};
  window.__libOpts = options;
  const picking = typeof opts.pick === 'function';
  if (picking) hideNav(); else showNav('library');
  document.body.classList.toggle('has-bar', picking);
  root.innerHTML = `
    <div class="top"><h1>${picking ? 'Añadir ejercicios' : 'Biblioteca'}</h1><button type="button" class="secondary" id="new-ex" style="min-height:38px;padding:0 14px">+ Crear</button></div>
    <div class="lib-head">
      <input type="search" id="q" placeholder="Busca un ejercicio…" autocomplete="off" aria-label="Buscar ejercicio">
      <div class="chips cols" id="cols" role="group" aria-label="Filtrar por deporte o uso"></div>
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
  let col = '';
  const colsBox = document.getElementById('cols');
  function drawCols() {
    const list = COLLECTIONS.map((c) => ({ ...c, n: all.filter(c.test).length })).filter((c) => c.n > 0);
    colsBox.innerHTML = ['', ...list.map((c) => c.key)].map((k) => {
      const c = list.find((x) => x.key === k);
      return `<button type="button" class="chip col ${k === col ? 'on' : ''}" data-c="${esc(k)}">${c ? esc(c.label) + ' <small>' + c.n + '</small>' : 'Todo'}</button>`;
    }).join('');
  }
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
    const colTest = col ? (COLLECTIONS.find((c) => c.key === col) || {}).test : null;
    filtered = searchable
      .filter(({ e, text }) => (
        (!group || e.muscle_group === group) &&
        (!colTest || colTest(e)) &&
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

  document.getElementById('new-ex').addEventListener('click', () => openCreateExercise(groups, materials, async (ex) => {
    all.push(ex); searchable.push({ e: ex, text: plain(ex.name) }); byId.set(ex.id, ex);
    document.getElementById('q').value = ex.name; drawCols(); apply(true);
    if (picking) doAdd(ex, null);
  }));
  drawCols();
  colsBox.addEventListener('click', (event) => {
    const b = event.target.closest('.chip');
    if (!b) return;
    col = b.dataset.c; drawCols(); apply(true);
  });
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


// ---------- calendario semanal ----------
const WD_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const WD_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const todayWd = () => ((new Date().getDay() + 6) % 7) + 1; // 1 = lunes ... 7 = domingo
const wdText = (arr) => (arr || []).slice().sort((x, y) => x - y).map((n) => WD_SHORT[n - 1]).join(' · ');
// Pide los planes con el calendario; si la columna aún no existe, cae a la consulta sin ella.
async function queryPlansWithFallback(build) {
  let r = await build(true);
  if (r.error) r = await build(false);
  return r;
}

function newDraft() {
  return { name: '', studentId: '', students: null, active: 0, days: [{ title: '', items: [], weekdays: [] }] };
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
      <div class="wd-pick"><span class="muted">Días de la semana (opcional)</span>
        <div class="wd-chips" id="wd-chips">${WD_SHORT.map((l, i) => `<button type="button" class="wd-chip${(day.weekdays || []).includes(i + 1) ? ' on' : ''}" data-wd="${i + 1}" aria-pressed="${(day.weekdays || []).includes(i + 1)}" aria-label="${esc(WD_LONG[i])}">${l}</button>`).join('')}</div>
      </div>
      <div id="items"></div>
      <button type="button" class="secondary" id="add-ex">+ Añadir ejercicios</button>
      ${draft.days.length > 1 ? '<button type="button" class="secondary" id="remove-day">Eliminar este día</button>' : ''}
    </div>
    <button type="button" class="primary" id="save-plan">Guardar plan</button>
    <button type="button" class="secondary" id="save-tpl">Guardar como plantilla (sin alumno)</button>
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
  document.getElementById('wd-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-wd]'); if (!b) return;
    const d = draft.days[draft.active]; const n = Number(b.dataset.wd);
    d.weekdays = (d.weekdays || []).includes(n) ? d.weekdays.filter((x) => x !== n) : [...(d.weekdays || []), n];
    b.classList.toggle('on'); b.setAttribute('aria-pressed', String(b.classList.contains('on')));
  });

  root.querySelectorAll('[data-day]').forEach((b) => {
    b.addEventListener('click', () => { draft.active = Number(b.dataset.day); renderPlanEditor(); });
  });
  document.getElementById('add-day').addEventListener('click', () => {
    draft.days.push({ title: '', items: [], weekdays: [] });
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
  document.getElementById('save-tpl').addEventListener('click', async (event) => {
    const name = draft.name.trim();
    if (!name) return showMessage('plan-msg', 'Ponle un nombre a la plantilla.');
    if (draft.days.some((d) => !d.items.length)) return showMessage('plan-msg', 'Algún día no tiene ejercicios. Añade alguno o elimina el día.');
    const btn = event.currentTarget;
    setBusy(btn, true, 'Guardando…');
    const data = { days: draft.days.map((d, i) => ({ title: d.title.trim() || 'Día ' + (i + 1), weekdays: d.weekdays || [], items: d.items.map((it) => ({
      exercise_id: it.ex.id, name: it.ex.name, method: it.method, sets: toInt(it.sets, 3), reps: String(it.reps || '').trim() || '10', rest_seconds: toInt(it.rest, null), note: String(it.note || '').trim() || null,
    })) })) };
    const err = await saveTemplate(name, data);
    setBusy(btn, false, 'Guardar como plantilla (sin alumno)');
    if (err) return showMessage('plan-msg', friendlyError(err) + tplSqlHint);
    draft = null;
    await renderPlans('Plantilla «' + name + '» guardada ✓');
  });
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

    const dayRows = draft.days.map((d, i) => ({ plan_id: planId, position: i + 1, title: d.title.trim() || 'Día ' + (i + 1), ...(d.weekdays && d.weekdays.length ? { weekdays: [...d.weekdays].sort((x, y) => x - y) } : {}) }));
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
      .insert(days.map((d) => ({ plan_id: planId, position: d.position, title: d.title, ...(d.weekdays && d.weekdays.length ? { weekdays: d.weekdays } : {}) }))).select('id, position');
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

async function openCopySheet(plan, opts = {}) {
  closeSheet();
  const bg = document.createElement('div');
  bg.id = 'sheet';
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
    <h2 class="sheet-title">${esc(opts.heading || 'Copiar')} «${esc(plan.name)}»</h2>
    <p class="muted">Elige a quién quieres darle una copia. Después puedes cambiar lo que quieras en cada una.</p>
    <div id="copy-msg" class="msg hidden"></div>
    <div class="copy-list" id="copy-list"><p class="muted">Cargando alumnos…</p></div>
    <button type="button" class="primary big" id="copy-go" disabled>${esc(opts.btn || 'Copiar')}</button></div>`;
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
    setBusy(go, true, 'Guardando…');
    for (const id of chosen) {
      const err = await copyPlanTo(plan, id);
      if (err) { showMessage('copy-msg', 'No he podido copiarlo. ' + friendlyError(err)); setBusy(go, false, opts.btn || 'Copiar'); return; }
    }
    closeSheet();
    await renderPlans('Plan asignado a ' + chosen.length + (chosen.length === 1 ? ' alumno.' : ' alumnos.'));
  });
}


// ---------- plantillas de plan ----------
const tplSqlHint = ' (¿has ejecutado el archivo plantillas-y-panel.sql en Supabase?)';
function planToTemplateData(plan) {
  const days = [...(plan.plan_days || [])].sort((x, y) => x.position - y.position);
  return { days: days.map((d) => ({ title: d.title, weekdays: d.weekdays || [], items: [...(d.plan_exercises || [])].sort((x, y) => x.position - y.position).map((it) => ({
    exercise_id: it.exercise_id, name: it.exercises ? it.exercises.name : '', method: it.method, sets: it.sets, reps: it.reps, rest_seconds: it.rest_seconds, note: it.note,
  })) })) };
}
function templateToPlan(t) {
  const days = (t.data && t.data.days) || [];
  return { name: t.name, plan_days: days.map((d, i) => ({ position: i + 1, title: d.title, weekdays: d.weekdays || [], plan_exercises: (d.items || []).map((it, j) => ({
    position: j + 1, exercise_id: it.exercise_id, method: it.method, sets: it.sets, reps: it.reps, rest_seconds: it.rest_seconds, note: it.note,
  })) })) };
}
async function saveTemplate(name, data) {
  const { error } = await db.from('plan_templates').insert({ coach_id: me.id, name, data });
  return error;
}
async function templateToDraft(t) {
  const days = (t.data && t.data.days) || [];
  const ids = [...new Set(days.flatMap((d) => (d.items || []).map((it) => it.exercise_id)))];
  const { data: exs, error } = ids.length ? await db.from('exercises').select('*').in('id', ids) : { data: [], error: null };
  if (error) throw error;
  const by = new Map((exs || []).map((e) => [e.id, e]));
  const d = newDraft();
  d.name = t.name;
  d.days = days.map((day) => ({ title: day.title || '', weekdays: day.weekdays || [], items: (day.items || []).filter((it) => by.has(it.exercise_id)).map((it) => ({
    ex: by.get(it.exercise_id), method: it.method || 'Normal', sets: String(it.sets ?? 3), reps: String(it.reps ?? '10'), rest: it.rest_seconds ? String(it.rest_seconds) : '', note: it.note || '',
  })) }));
  if (!d.days.length) d.days = [{ title: '', items: [], weekdays: [] }];
  return d;
}
async function loadTemplates() {
  const box = document.getElementById('tpls');
  if (!box) return;
  const { data, error } = await db.from('plan_templates').select('id, name, data, created_at').eq('coach_id', me.id).order('created_at', { ascending: false });
  if (!document.getElementById('tpls')) return;
  if (error) { box.innerHTML = `<p class="muted">Las plantillas aún no están activadas.${esc(tplSqlHint)}</p>`; return; }
  if (!data.length) { box.innerHTML = '<p class="muted">Aún no tienes plantillas. Abre un plan y pulsa «Guardar como plantilla», o créala desde el editor.</p>'; return; }
  box.innerHTML = data.map((t) => {
    const days = (t.data && t.data.days) || [];
    const n = days.reduce((s, d) => s + (d.items || []).length, 0);
    return `<details class="ex"><summary><span class="ex-name">${esc(t.name)}</span><span class="pill">${days.length} ${days.length === 1 ? 'día' : 'días'} · ${n} ej.</span></summary>
      <div class="ex-body">
        ${days.map((d, i) => `<div><strong>Día ${i + 1} · ${esc(d.title || '')}</strong>${d.weekdays && d.weekdays.length ? ` <span class="pill">${esc(wdText(d.weekdays))}</span>` : ''}${(d.items || []).map((it) => `<p>• ${esc(it.name)} — ${esc(it.sets)} × ${esc(it.reps)}${it.method && it.method !== 'Normal' ? ' · ' + esc(it.method) : ''}</p>`).join('')}</div>`).join('')}
        <button type="button" class="primary" data-tpl="assign" data-id="${esc(t.id)}">Asignar a alumnos</button>
        <button type="button" class="secondary" data-tpl="edit" data-id="${esc(t.id)}">Editar antes de asignar</button>
        <button type="button" class="secondary" data-tpl="del" data-id="${esc(t.id)}">Borrar plantilla</button>
      </div></details>`;
  }).join('');
  box.onclick = async (event) => {
    const b = event.target.closest('[data-tpl]');
    if (!b) return;
    const t = data.find((x) => x.id === b.dataset.id);
    if (!t) return;
    if (b.dataset.tpl === 'assign') return openCopySheet(templateToPlan(t), { heading: 'Asignar', btn: 'Asignar' });
    if (b.dataset.tpl === 'edit') {
      setBusy(b, true, 'Abriendo…');
      try { draft = await templateToDraft(t); renderPlanEditor(); } catch (e) { setBusy(b, false, 'Editar antes de asignar'); showMessage('plans-msg', friendlyError(e)); }
      return;
    }
    if (!window.confirm('¿Borrar esta plantilla? Los planes ya asignados no se tocan.')) return;
    const { error: delError } = await db.from('plan_templates').delete().eq('id', t.id);
    if (delError) return showMessage('plans-msg', friendlyError(delError));
    loadTemplates();
  };
}

// ---------- programas listos por deporte ----------
// c = código del ejercicio, x = nombre, s = series, r = repeticiones, rest = descanso (s), n = nota
const PROGRAMAS = [{"cat":"Fútbol","name":"Fútbol · Pretemporada: fuerza, velocidad y prevención","level":"Intermedio · 3 días","desc":"Base de fuerza y velocidad para empezar la pretemporada, con trabajo de isquios, aductores y tobillo para reducir lesiones.","days":[{"title":"Fuerza de piernas","items":[{"c":"E126","s":4,"r":"5","rest":150,"n":"","x":"Sentadilla frontal"},{"c":"E156","s":3,"r":"8","rest":120,"n":"","x":"Peso muerto rumano"},{"c":"E131","s":3,"r":"8/pierna","rest":90,"n":"","x":"Sentadilla búlgara"},{"c":"E378","s":3,"r":"5","rest":90,"n":"Empieza con pocas repeticiones y baja despacio.","x":"Nordic hamstring"},{"c":"E406","s":3,"r":"10","rest":75,"n":"","x":"Calf raise pesado rodilla extendida"},{"c":"E379","s":3,"r":"20 s/lado","rest":45,"n":"","x":"Copenhagen plank"}]},{"title":"Velocidad y agilidad","items":[{"c":"E352","s":6,"r":"1","rest":90,"n":"Descanso completo entre series.","x":"Aceleración 5–10–20 m"},{"c":"E399","s":5,"r":"1","rest":90,"n":"","x":"Sprint 10 m desde salida caída"},{"c":"E383","s":4,"r":"1/lado","rest":75,"n":"","x":"Cambio de dirección 45°"},{"c":"E345","s":3,"r":"8","rest":75,"n":"","x":"Skater jumps"},{"c":"E337","s":3,"r":"5","rest":90,"n":"","x":"Salto squat jump"},{"c":"E381","s":3,"r":"6","rest":60,"n":"","x":"Aterrizaje desde salto"}]},{"title":"Tren superior y core","items":[{"c":"E004","s":3,"r":"8","rest":90,"n":"","x":"Press con mancuernas plano"},{"c":"E033","s":3,"r":"10","rest":90,"n":"","x":"Jalón al pecho"},{"c":"E065","s":3,"r":"8","rest":90,"n":"","x":"Press militar sentado"},{"c":"E039","s":3,"r":"10","rest":75,"n":"","x":"Remo sentado"},{"c":"E233","s":3,"r":"10/lado","rest":45,"n":"","x":"Pallof press"},{"c":"E230","s":3,"r":"30 s/lado","rest":45,"n":"","x":"Plancha lateral"}]}]},{"cat":"Fútbol","name":"Fútbol · Temporada: mantenimiento y prevención","level":"Intermedio · 2 días","desc":"Dos sesiones cortas para mantener fuerza y prevenir lesiones durante la competición, sin acumular fatiga.","days":[{"title":"Fuerza y prevención","items":[{"c":"E125","s":3,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E174","s":3,"r":"8","rest":90,"n":"","x":"Hip thrust con barra"},{"c":"E158","s":3,"r":"8","rest":90,"n":"","x":"Curl femoral tumbado"},{"c":"E378","s":2,"r":"5","rest":90,"n":"","x":"Nordic hamstring"},{"c":"E408","s":3,"r":"20 s","rest":45,"n":"","x":"Adductor squeeze"},{"c":"E392","s":2,"r":"5/lado","rest":45,"n":"","x":"Y-Balance / Star excursion"}]},{"title":"Potencia y agilidad","items":[{"c":"E336","s":4,"r":"4","rest":90,"n":"","x":"Salto vertical con contramovimiento (CMJ)"},{"c":"E384","s":4,"r":"1/lado","rest":75,"n":"","x":"Cambio de dirección 90°"},{"c":"E387","s":4,"r":"1","rest":90,"n":"","x":"Shuttle 5-10-5"},{"c":"E391","s":3,"r":"5/pierna","rest":60,"n":"","x":"Salto unipodal y estabilización"},{"c":"E397","s":2,"r":"30 s","rest":30,"n":"","x":"FIFA 11+ equilibrio"},{"c":"E390","s":1,"r":"6 sprints","rest":120,"n":"","x":"Sprint repetido"}]}]},{"cat":"Vóley","name":"Vóley · Salto y hombro sano","level":"Intermedio · 3 días","desc":"Fuerza de piernas, trabajo de salto y aterrizaje, y hombro y escápula fuertes para soportar el remate.","days":[{"title":"Fuerza de piernas","items":[{"c":"E125","s":4,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E045","s":3,"r":"5","rest":150,"n":"","x":"Peso muerto con trap bar"},{"c":"E131","s":3,"r":"8/pierna","rest":90,"n":"","x":"Sentadilla búlgara"},{"c":"E217","s":3,"r":"12","rest":60,"n":"","x":"Gemelo de pie con rodilla extendida"},{"c":"E241","s":3,"r":"20 s","rest":45,"n":"","x":"Hollow hold"}]},{"title":"Salto y aterrizaje","items":[{"c":"E336","s":4,"r":"4","rest":90,"n":"","x":"Salto vertical con contramovimiento (CMJ)"},{"c":"E411","s":4,"r":"5","rest":90,"n":"","x":"Salto de remate con carrera"},{"c":"E410","s":3,"r":"6","rest":75,"n":"","x":"Salto de bloqueo repetido"},{"c":"E416","s":3,"r":"5","rest":60,"n":"","x":"Drop landing"},{"c":"E421","s":3,"r":"6","rest":60,"n":"","x":"Lanzamiento balón medicinal desde pecho"}]},{"title":"Hombro y core","items":[{"c":"E030","s":3,"r":"6","rest":120,"n":"","x":"Dominadas pronas"},{"c":"E036","s":3,"r":"8","rest":90,"n":"","x":"Remo con barra"},{"c":"E074","s":3,"r":"15","rest":45,"n":"","x":"Rotación externa de hombro"},{"c":"E047","s":3,"r":"15","rest":45,"n":"","x":"Face pull"},{"c":"E077","s":3,"r":"12","rest":45,"n":"","x":"Elevación en plano escapular (scaption)"},{"c":"E233","s":3,"r":"10/lado","rest":45,"n":"","x":"Pallof press"}]}]},{"cat":"Vóley","name":"Vóley · Temporada: potencia y prevención","level":"Intermedio · 2 días","desc":"Dos días para mantener potencia y proteger hombros y rodillas durante la competición.","days":[{"title":"Fuerza y potencia","items":[{"c":"E125","s":3,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E174","s":3,"r":"8","rest":90,"n":"","x":"Hip thrust con barra"},{"c":"E030","s":3,"r":"6","rest":120,"n":"","x":"Dominadas pronas"},{"c":"E064","s":3,"r":"6","rest":90,"n":"","x":"Press militar de pie"},{"c":"E336","s":3,"r":"4","rest":90,"n":"","x":"Salto vertical con contramovimiento (CMJ)"}]},{"title":"Salto y prevención","items":[{"c":"E412","s":4,"r":"4","rest":90,"n":"","x":"Approach jump"},{"c":"E429","s":3,"r":"15 s","rest":90,"n":"","x":"Repeated block jumps 15 s"},{"c":"E466","s":3,"r":"5/pierna","rest":60,"n":"","x":"Aterrizaje unipodal con pausa"},{"c":"E456","s":3,"r":"30 s","rest":45,"n":"","x":"Isométrico de rotadores externos"},{"c":"E457","s":3,"r":"12","rest":45,"n":"","x":"Wall slide con banda"},{"c":"E258","s":3,"r":"8","rest":45,"n":"","x":"McGill curl-up"}]}]},{"cat":"Baloncesto","name":"Baloncesto · Explosividad y rodillas fuertes","level":"Intermedio · 3 días","desc":"Fuerza de piernas, saltos y cambios de dirección, con trabajo de rodilla y tobillo para prevenir lesiones.","days":[{"title":"Fuerza de piernas","items":[{"c":"E126","s":4,"r":"5","rest":150,"n":"","x":"Sentadilla frontal"},{"c":"E156","s":3,"r":"8","rest":120,"n":"","x":"Peso muerto rumano"},{"c":"E135","s":3,"r":"8/pierna","rest":90,"n":"","x":"Step-up"},{"c":"E380","s":3,"r":"10","rest":60,"n":"","x":"Elevación de gemelo unilateral"},{"c":"E440","s":3,"r":"8/pierna","rest":60,"n":"","x":"Step-down excéntrico"}]},{"title":"Salto y cambios de dirección","items":[{"c":"E357","s":4,"r":"4","rest":90,"n":"","x":"CMJ con manos en caderas"},{"c":"E414","s":4,"r":"15 s","rest":75,"n":"","x":"Defensive shuffle"},{"c":"E415","s":4,"r":"1","rest":75,"n":"","x":"Close-out defensivo"},{"c":"E433","s":3,"r":"1/lado","rest":75,"n":"","x":"Eurostep y frenada"},{"c":"E434","s":4,"r":"1","rest":90,"n":"","x":"Lay-up tras sprint"},{"c":"E416","s":3,"r":"5","rest":60,"n":"","x":"Drop landing"}]},{"title":"Tren superior y core","items":[{"c":"E001","s":3,"r":"6","rest":120,"n":"","x":"Press banca plano"},{"c":"E036","s":3,"r":"8","rest":90,"n":"","x":"Remo con barra"},{"c":"E065","s":3,"r":"8","rest":90,"n":"","x":"Press militar sentado"},{"c":"E034","s":3,"r":"10","rest":75,"n":"","x":"Jalón agarre estrecho"},{"c":"E229","s":3,"r":"40 s","rest":45,"n":"","x":"Plancha frontal"},{"c":"E233","s":3,"r":"10/lado","rest":45,"n":"","x":"Pallof press"}]}]},{"cat":"Baloncesto","name":"Baloncesto · Temporada: mantenimiento","level":"Intermedio · 2 días","desc":"Dos sesiones para mantener fuerza y explosividad sin cargar de más los partidos.","days":[{"title":"Fuerza","items":[{"c":"E125","s":3,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E174","s":3,"r":"8","rest":90,"n":"","x":"Hip thrust con barra"},{"c":"E001","s":3,"r":"6","rest":120,"n":"","x":"Press banca plano"},{"c":"E036","s":3,"r":"8","rest":90,"n":"","x":"Remo con barra"},{"c":"E378","s":2,"r":"5","rest":90,"n":"","x":"Nordic hamstring"}]},{"title":"Potencia y movilidad","items":[{"c":"E432","s":3,"r":"6","rest":75,"n":"","x":"Rebote con salto y contacto controlado"},{"c":"E336","s":3,"r":"4","rest":90,"n":"","x":"Salto vertical con contramovimiento (CMJ)"},{"c":"E430","s":3,"r":"20 s","rest":75,"n":"","x":"Defensive slide con cambio de dirección"},{"c":"E391","s":3,"r":"5/pierna","rest":60,"n":"","x":"Salto unipodal y estabilización"},{"c":"E451","s":2,"r":"5/lado","rest":30,"n":"","x":"World's greatest stretch"},{"c":"E447","s":2,"r":"10/lado","rest":30,"n":"","x":"Movilidad dorsiflexión rodilla a pared"}]}]},{"cat":"HYROX","name":"HYROX · Base: correr y estaciones","level":"Principiante · 3 días","desc":"Construye la base aeróbica y aprende las estaciones (SkiErg, trineo, remo, farmers y wall balls) antes de competir.","days":[{"title":"Carrera y fuerza","items":[{"c":"E329","s":1,"r":"35 min suave","rest":0,"n":"","x":"Carrera en zona aeróbica"},{"c":"E323","s":3,"r":"10/pierna","rest":75,"n":"","x":"Step-up con carga"},{"c":"E318","s":3,"r":"20 m","rest":75,"n":"","x":"Lunges con saco"},{"c":"E229","s":3,"r":"40 s","rest":45,"n":"","x":"Plancha frontal"}]},{"title":"Estaciones","items":[{"c":"E315","s":4,"r":"500 m","rest":120,"n":"","x":"SkiErg"},{"c":"E319","s":4,"r":"25 m","rest":120,"n":"","x":"Sled push HYROX"},{"c":"E320","s":4,"r":"25 m","rest":120,"n":"","x":"Sled pull HYROX"},{"c":"E316","s":3,"r":"500 m","rest":120,"n":"","x":"Remo ergómetro"},{"c":"E333","s":3,"r":"20 m","rest":90,"n":"","x":"Burpee broad jump por distancia"}]},{"title":"Fuerza y resistencia muscular","items":[{"c":"E125","s":3,"r":"6","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E332","s":4,"r":"40 m","rest":90,"n":"","x":"Farmers carry pesado"},{"c":"E331","s":3,"r":"20 m","rest":90,"n":"","x":"Lunges caminando con sandbag"},{"c":"E273","s":4,"r":"15","rest":75,"n":"","x":"Wall ball"},{"c":"E044","s":3,"r":"5","rest":150,"n":"","x":"Peso muerto convencional"}]}]},{"cat":"HYROX","name":"HYROX · Específico de competición","level":"Avanzado · 3 días","desc":"Intervalos de carrera, una simulación parcial de la carrera y fuerza específica. Para quien ya tiene base.","days":[{"title":"Intervalos de carrera","items":[{"c":"E330","s":8,"r":"1 (400 m)","rest":90,"n":"Ritmo algo más rápido que el de competición.","x":"Intervalos 400 m"},{"c":"E328","s":1,"r":"20 min","rest":0,"n":"","x":"Carrera tempo"},{"c":"E334","s":4,"r":"25 m","rest":90,"n":"","x":"Sled push intervalos"}]},{"title":"Simulación parcial","items":[{"c":"E315","s":1,"r":"1000 m","rest":90,"n":"","x":"SkiErg"},{"c":"E319","s":1,"r":"50 m","rest":90,"n":"","x":"Sled push HYROX"},{"c":"E333","s":1,"r":"80 m","rest":90,"n":"","x":"Burpee broad jump por distancia"},{"c":"E316","s":1,"r":"1000 m","rest":90,"n":"","x":"Remo ergómetro"},{"c":"E318","s":1,"r":"100 m","rest":90,"n":"","x":"Lunges con saco"},{"c":"E273","s":1,"r":"50","rest":0,"n":"Hazlo como circuito: apunta el tiempo total.","x":"Wall ball"}]},{"title":"Fuerza y potencia","items":[{"c":"E126","s":4,"r":"5","rest":150,"n":"","x":"Sentadilla frontal"},{"c":"E044","s":3,"r":"4","rest":180,"n":"","x":"Peso muerto convencional"},{"c":"E332","s":4,"r":"40 m","rest":90,"n":"","x":"Farmers carry pesado"},{"c":"E322","s":1,"r":"30 min","rest":0,"n":"","x":"Rucking / marcha lastrada"},{"c":"E241","s":3,"r":"30 s","rest":45,"n":"","x":"Hollow hold"}]}]},{"cat":"CrossFit","name":"CrossFit · Técnica y base","level":"Principiante · 3 días","desc":"Tres días para aprender los movimientos básicos con buena técnica: levantamientos, gimnásticos y un metcon corto.","days":[{"title":"Halterofilia y fuerza","items":[{"c":"E290","s":5,"r":"3","rest":120,"n":"Técnica primero: carga ligera.","x":"Hang power clean"},{"c":"E265","s":4,"r":"5","rest":120,"n":"","x":"Push press"},{"c":"E269","s":3,"r":"10","rest":75,"n":"","x":"Goblet squat"},{"c":"E303","s":3,"r":"6","rest":90,"n":"","x":"Strict toes-to-bar"}]},{"title":"Gimnásticos","items":[{"c":"E050","s":4,"r":"5","rest":90,"n":"","x":"Dominada asistida"},{"c":"E302","s":3,"r":"6","rest":90,"n":"","x":"Ring dip"},{"c":"E010","s":3,"r":"12","rest":60,"n":"","x":"Flexiones"},{"c":"E281","s":3,"r":"20 m","rest":60,"n":"","x":"Bear crawl"},{"c":"E280","s":4,"r":"30","rest":60,"n":"","x":"Double unders"}]},{"title":"Metcon","items":[{"c":"E267","s":5,"r":"15","rest":60,"n":"Haz estos tres como circuito de 5 rondas, apunta el tiempo.","x":"Kettlebell swing"},{"c":"E270","s":5,"r":"10","rest":60,"n":"","x":"Burpee"},{"c":"E273","s":5,"r":"12","rest":60,"n":"","x":"Wall ball"},{"c":"E316","s":3,"r":"500 m","rest":90,"n":"","x":"Remo ergómetro"}]}]},{"cat":"CrossFit","name":"CrossFit · Fuerza y metcon","level":"Intermedio · 3 días","desc":"Fuerza básica con barra combinada con metcons más exigentes. Para quien ya domina la técnica.","days":[{"title":"Sentadilla y thruster","items":[{"c":"E125","s":5,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E259","s":4,"r":"8","rest":120,"n":"","x":"Thruster"},{"c":"E274","s":3,"r":"10","rest":75,"n":"","x":"Toes to bar"},{"c":"E241","s":3,"r":"30 s","rest":45,"n":"","x":"Hollow hold"}]},{"title":"Peso muerto y press","items":[{"c":"E044","s":4,"r":"4","rest":180,"n":"","x":"Peso muerto convencional"},{"c":"E265","s":4,"r":"5","rest":120,"n":"","x":"Push press"},{"c":"E276","s":4,"r":"8","rest":90,"n":"","x":"Pull-up kipping"},{"c":"E318","s":3,"r":"20 m","rest":75,"n":"","x":"Lunges con saco"},{"c":"E232","s":3,"r":"10/lado","rest":45,"n":"","x":"Bird dog"}]},{"title":"Metcon largo","items":[{"c":"E287","s":4,"r":"8","rest":75,"n":"Circuito de 4 rondas: apunta el tiempo.","x":"Devil press"},{"c":"E272","s":4,"r":"12","rest":75,"n":"","x":"Box jump"},{"c":"E267","s":4,"r":"20","rest":75,"n":"","x":"Kettlebell swing"},{"c":"E613","s":4,"r":"12 cal","rest":90,"n":"","x":"Bicicleta de aire (assault bike)"}]}]},{"cat":"Calistenia","name":"Calistenia · Cuerpo completo para empezar","level":"Principiante · 3 días","desc":"Tres días de cuerpo completo con tu peso corporal, con regresiones para aprender las dominadas y los fondos.","days":[{"title":"Día A","items":[{"c":"E010","s":4,"r":"8","rest":75,"n":"","x":"Flexiones"},{"c":"E058","s":4,"r":"8","rest":75,"n":"","x":"Remo invertido"},{"c":"E132","s":3,"r":"10/pierna","rest":60,"n":"","x":"Zancada hacia delante"},{"c":"E229","s":3,"r":"30 s","rest":45,"n":"","x":"Plancha frontal"},{"c":"E176","s":3,"r":"15","rest":45,"n":"","x":"Glute bridge"}]},{"title":"Día B","items":[{"c":"E050","s":4,"r":"5","rest":90,"n":"","x":"Dominada asistida"},{"c":"E109","s":3,"r":"10","rest":60,"n":"","x":"Fondos en banco"},{"c":"E131","s":3,"r":"8/pierna","rest":75,"n":"","x":"Sentadilla búlgara"},{"c":"E231","s":3,"r":"8/lado","rest":45,"n":"","x":"Dead bug"},{"c":"E230","s":3,"r":"20 s/lado","rest":45,"n":"","x":"Plancha lateral"}]},{"title":"Día C","items":[{"c":"E011","s":3,"r":"8","rest":75,"n":"","x":"Flexiones con pies elevados"},{"c":"E059","s":3,"r":"8","rest":75,"n":"","x":"Remo en anillas"},{"c":"E166","s":3,"r":"8/pierna","rest":60,"n":"","x":"Peso muerto rumano a una pierna"},{"c":"E232","s":3,"r":"10/lado","rest":45,"n":"","x":"Bird dog"},{"c":"E207","s":3,"r":"12","rest":45,"n":"","x":"Gemelo unilateral en escalón"}]}]},{"cat":"Calistenia","name":"Calistenia · Empuje, tirón y pierna","level":"Intermedio · 3 días","desc":"Reparto clásico empuje / tirón / pierna con dominadas, fondos y progresión a una pierna.","days":[{"title":"Tirón","items":[{"c":"E030","s":5,"r":"5","rest":120,"n":"","x":"Dominadas pronas"},{"c":"E031","s":4,"r":"6","rest":90,"n":"","x":"Dominadas supinas"},{"c":"E058","s":4,"r":"8","rest":75,"n":"","x":"Remo invertido"},{"c":"E105","s":3,"r":"30 s","rest":60,"n":"","x":"Dead hang"},{"c":"E239","s":3,"r":"8","rest":60,"n":"","x":"Elevación de piernas colgado"}]},{"title":"Empuje","items":[{"c":"E011","s":4,"r":"10","rest":75,"n":"","x":"Flexiones con pies elevados"},{"c":"E028","s":4,"r":"6","rest":90,"n":"","x":"Fondos en paralelas asistidos"},{"c":"E110","s":3,"r":"10","rest":60,"n":"","x":"Flexiones diamante"},{"c":"E278","s":3,"r":"4","rest":120,"n":"","x":"Handstand push-up"},{"c":"E246","s":3,"r":"20 s","rest":45,"n":"","x":"Plancha con toque de hombro"}]},{"title":"Pierna y core","items":[{"c":"E131","s":4,"r":"8/pierna","rest":90,"n":"","x":"Sentadilla búlgara"},{"c":"E465","s":3,"r":"5/pierna","rest":90,"n":"","x":"Sentadilla a una pierna asistida"},{"c":"E166","s":3,"r":"8/pierna","rest":75,"n":"","x":"Peso muerto rumano a una pierna"},{"c":"E176","s":3,"r":"15","rest":45,"n":"","x":"Glute bridge"},{"c":"E241","s":3,"r":"30 s","rest":45,"n":"","x":"Hollow hold"}]}]},{"cat":"En casa","name":"En casa · Sin material","level":"Principiante · 3 días","desc":"Para entrenar donde sea, sin ningún material. Usa una silla o el sofá para algunos ejercicios.","days":[{"title":"Día 1","items":[{"c":"E010","s":4,"r":"10","rest":60,"n":"","x":"Flexiones"},{"c":"E131","s":3,"r":"10/pierna","rest":60,"n":"Apoya el pie de atrás en una silla.","x":"Sentadilla búlgara"},{"c":"E176","s":3,"r":"15","rest":45,"n":"","x":"Glute bridge"},{"c":"E229","s":3,"r":"30 s","rest":45,"n":"","x":"Plancha frontal"},{"c":"E270","s":3,"r":"10","rest":60,"n":"","x":"Burpee"}]},{"title":"Día 2","items":[{"c":"E011","s":3,"r":"8","rest":60,"n":"Pies sobre una silla o escalón.","x":"Flexiones con pies elevados"},{"c":"E132","s":3,"r":"10/pierna","rest":60,"n":"","x":"Zancada hacia delante"},{"c":"E166","s":3,"r":"8/pierna","rest":60,"n":"","x":"Peso muerto rumano a una pierna"},{"c":"E230","s":3,"r":"20 s/lado","rest":45,"n":"","x":"Plancha lateral"},{"c":"E232","s":3,"r":"10/lado","rest":45,"n":"","x":"Bird dog"}]},{"title":"Día 3","items":[{"c":"E109","s":3,"r":"10","rest":60,"n":"Con las manos en una silla estable.","x":"Fondos en banco"},{"c":"E138","s":3,"r":"40 s","rest":60,"n":"","x":"Wall sit"},{"c":"E655","s":3,"r":"10/pierna","rest":45,"n":"","x":"Glute bridge a una pierna"},{"c":"E231","s":3,"r":"8/lado","rest":45,"n":"","x":"Dead bug"},{"c":"E207","s":3,"r":"15","rest":45,"n":"","x":"Gemelo unilateral en escalón"}]}]},{"cat":"En casa","name":"En casa · Con mancuernas y banda elástica","level":"Principiante · 3 días","desc":"Con un par de mancuernas y una banda elástica tienes para un cuerpo completo.","days":[{"title":"Día 1","items":[{"c":"E127","s":4,"r":"10","rest":75,"n":"","x":"Sentadilla goblet"},{"c":"E023","s":3,"r":"10","rest":75,"n":"","x":"Press en suelo (floor press)"},{"c":"E038","s":3,"r":"10/lado","rest":60,"n":"","x":"Remo con mancuerna a una mano"},{"c":"E179","s":3,"r":"15","rest":45,"n":"","x":"Abducción con minibanda"},{"c":"E229","s":3,"r":"30 s","rest":45,"n":"","x":"Plancha frontal"}]},{"title":"Día 2","items":[{"c":"E157","s":4,"r":"10","rest":75,"n":"","x":"Peso muerto rumano con mancuernas"},{"c":"E067","s":3,"r":"12","rest":45,"n":"","x":"Elevación lateral"},{"c":"E132","s":3,"r":"10/pierna","rest":60,"n":"","x":"Zancada hacia delante"},{"c":"E096","s":3,"r":"10","rest":45,"n":"","x":"Curl martillo"},{"c":"E231","s":3,"r":"8/lado","rest":45,"n":"","x":"Dead bug"}]},{"title":"Día 3","items":[{"c":"E131","s":3,"r":"8/pierna","rest":75,"n":"","x":"Sentadilla búlgara"},{"c":"E010","s":3,"r":"10","rest":60,"n":"","x":"Flexiones"},{"c":"E038","s":3,"r":"10/lado","rest":60,"n":"","x":"Remo con mancuerna a una mano"},{"c":"E176","s":3,"r":"15","rest":45,"n":"","x":"Glute bridge"},{"c":"E230","s":3,"r":"20 s/lado","rest":45,"n":"","x":"Plancha lateral"}]}]},{"cat":"Fuerza y gimnasio","name":"Fuerza general · Cuerpo completo","level":"Principiante · 3 días","desc":"El esquema clásico de tres días con los básicos: sentadilla, banca, peso muerto, press y remo.","days":[{"title":"Día A","items":[{"c":"E125","s":3,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E001","s":3,"r":"5","rest":150,"n":"","x":"Press banca plano"},{"c":"E036","s":3,"r":"8","rest":90,"n":"","x":"Remo con barra"},{"c":"E229","s":3,"r":"40 s","rest":45,"n":"","x":"Plancha frontal"}]},{"title":"Día B","items":[{"c":"E044","s":3,"r":"5","rest":180,"n":"","x":"Peso muerto convencional"},{"c":"E065","s":3,"r":"6","rest":120,"n":"","x":"Press militar sentado"},{"c":"E033","s":3,"r":"10","rest":90,"n":"","x":"Jalón al pecho"},{"c":"E132","s":3,"r":"8/pierna","rest":75,"n":"","x":"Zancada hacia delante"}]},{"title":"Día C","items":[{"c":"E126","s":3,"r":"6","rest":150,"n":"","x":"Sentadilla frontal"},{"c":"E002","s":3,"r":"8","rest":90,"n":"","x":"Press banca inclinado"},{"c":"E037","s":3,"r":"8","rest":90,"n":"","x":"Remo Pendlay"},{"c":"E174","s":3,"r":"8","rest":90,"n":"","x":"Hip thrust con barra"},{"c":"E233","s":3,"r":"10/lado","rest":45,"n":"","x":"Pallof press"}]}]},{"cat":"Fuerza y gimnasio","name":"Hipertrofia · Torso y pierna","level":"Intermedio · 4 días","desc":"Cuatro días repartidos en dos de torso y dos de pierna, con volumen moderado para ganar masa muscular.","days":[{"title":"Torso 1","items":[{"c":"E001","s":4,"r":"6-8","rest":120,"n":"","x":"Press banca plano"},{"c":"E036","s":4,"r":"8","rest":90,"n":"","x":"Remo con barra"},{"c":"E065","s":3,"r":"8-10","rest":90,"n":"","x":"Press militar sentado"},{"c":"E033","s":3,"r":"10","rest":75,"n":"","x":"Jalón al pecho"},{"c":"E067","s":3,"r":"12-15","rest":45,"n":"","x":"Elevación lateral"},{"c":"E107","s":3,"r":"12","rest":45,"n":"","x":"Extensión de tríceps en polea"},{"c":"E094","s":3,"r":"10-12","rest":45,"n":"","x":"Curl de bíceps con barra"}]},{"title":"Pierna 1","items":[{"c":"E125","s":4,"r":"6-8","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E156","s":3,"r":"8-10","rest":120,"n":"","x":"Peso muerto rumano"},{"c":"E129","s":3,"r":"10-12","rest":90,"n":"","x":"Prensa inclinada"},{"c":"E159","s":3,"r":"10-12","rest":75,"n":"","x":"Curl femoral sentado"},{"c":"E205","s":4,"r":"12-15","rest":45,"n":"","x":"Elevación de gemelos de pie"}]},{"title":"Torso 2","items":[{"c":"E030","s":4,"r":"6-8","rest":120,"n":"","x":"Dominadas pronas"},{"c":"E004","s":3,"r":"8-10","rest":90,"n":"","x":"Press con mancuernas plano"},{"c":"E039","s":3,"r":"10","rest":75,"n":"","x":"Remo sentado"},{"c":"E068","s":3,"r":"12-15","rest":45,"n":"","x":"Elevación lateral en polea"},{"c":"E047","s":3,"r":"15","rest":45,"n":"","x":"Face pull"},{"c":"E106","s":3,"r":"10","rest":60,"n":"","x":"Press francés"},{"c":"E096","s":3,"r":"10","rest":45,"n":"","x":"Curl martillo"}]},{"title":"Pierna 2","items":[{"c":"E131","s":3,"r":"8-10/pierna","rest":90,"n":"","x":"Sentadilla búlgara"},{"c":"E174","s":4,"r":"8-10","rest":90,"n":"","x":"Hip thrust con barra"},{"c":"E130","s":3,"r":"12","rest":60,"n":"","x":"Extensión de rodilla"},{"c":"E158","s":3,"r":"10-12","rest":60,"n":"","x":"Curl femoral tumbado"},{"c":"E206","s":4,"r":"12-15","rest":45,"n":"","x":"Elevación de gemelos sentado"}]}]},{"cat":"Pliometría y potencia","name":"Pliometría · Iniciación","level":"Principiante · 2 días","desc":"Primeros saltos y lanzamientos con buena técnica de aterrizaje. Pocas repeticiones y descansos largos.","days":[{"title":"Día 1","items":[{"c":"E381","s":3,"r":"6","rest":60,"n":"Aprende a aterrizar suave y estable.","x":"Aterrizaje desde salto"},{"c":"E342","s":3,"r":"20","rest":60,"n":"","x":"Pogos bilaterales"},{"c":"E337","s":3,"r":"5","rest":75,"n":"","x":"Salto squat jump"},{"c":"E338","s":3,"r":"4","rest":90,"n":"","x":"Salto horizontal (broad jump)"},{"c":"E354","s":3,"r":"6","rest":60,"n":"","x":"Lanzamiento balón medicinal al frente"}]},{"title":"Día 2","items":[{"c":"E345","s":3,"r":"8","rest":75,"n":"","x":"Skater jumps"},{"c":"E339","s":4,"r":"4","rest":90,"n":"","x":"Salto a cajón"},{"c":"E347","s":3,"r":"20 m","rest":90,"n":"","x":"Bounds alternos"},{"c":"E354","s":3,"r":"6","rest":60,"n":"","x":"Lanzamiento balón medicinal al frente"},{"c":"E229","s":3,"r":"30 s","rest":45,"n":"","x":"Plancha frontal"}]}]},{"cat":"Pliometría y potencia","name":"Pliometría · Potencia avanzada","level":"Avanzado · 2 días","desc":"Saltos reactivos y de mayor impacto. Solo con buena base de fuerza y técnica de aterrizaje.","days":[{"title":"Día 1","items":[{"c":"E340","s":4,"r":"5","rest":120,"n":"","x":"Drop jump"},{"c":"E364","s":4,"r":"5","rest":90,"n":"","x":"Hurdle hops"},{"c":"E372","s":3,"r":"5/pierna","rest":90,"n":"","x":"Split squat jump"},{"c":"E374","s":3,"r":"5","rest":90,"n":"","x":"Jump squat con carga ligera"},{"c":"E376","s":3,"r":"6","rest":60,"n":"","x":"Lanzamiento scoop toss"}]},{"title":"Día 2","items":[{"c":"E341","s":3,"r":"4","rest":150,"n":"Cajón de altura moderada.","x":"Depth jump"},{"c":"E371","s":3,"r":"8","rest":90,"n":"","x":"Lateral bound continuo"},{"c":"E349","s":4,"r":"3","rest":90,"n":"","x":"Salto con carrera de aproximación"},{"c":"E360","s":2,"r":"10 s","rest":120,"n":"","x":"Repeated CMJ 10 s"},{"c":"E356","s":3,"r":"6","rest":60,"n":"","x":"Lanzamiento por encima de cabeza"}]}]},{"cat":"Halterofilia","name":"Halterofilia · Iniciación técnica","level":"Principiante · 3 días","desc":"Aprende arrancada y dos tiempos con cargas ligeras y mucho trabajo de técnica.","days":[{"title":"Cargada","items":[{"c":"E292","s":4,"r":"3","rest":90,"n":"","x":"Clean pull"},{"c":"E290","s":5,"r":"3","rest":120,"n":"","x":"Hang power clean"},{"c":"E295","s":3,"r":"5","rest":90,"n":"","x":"Overhead squat"},{"c":"E126","s":4,"r":"4","rest":150,"n":"","x":"Sentadilla frontal"}]},{"title":"Arrancada","items":[{"c":"E293","s":4,"r":"3","rest":90,"n":"","x":"Snatch pull"},{"c":"E294","s":5,"r":"3","rest":120,"n":"","x":"Hang power snatch"},{"c":"E295","s":3,"r":"5","rest":90,"n":"","x":"Overhead squat"},{"c":"E125","s":4,"r":"4","rest":150,"n":"","x":"Sentadilla trasera"}]},{"title":"Dos tiempos","items":[{"c":"E264","s":5,"r":"2","rest":120,"n":"","x":"Clean and jerk"},{"c":"E266","s":4,"r":"3","rest":120,"n":"","x":"Push jerk"},{"c":"E265","s":3,"r":"5","rest":90,"n":"","x":"Push press"},{"c":"E126","s":3,"r":"5","rest":150,"n":"","x":"Sentadilla frontal"}]}]},{"cat":"Halterofilia","name":"Halterofilia · Fuerza y potencia","level":"Intermedio · 3 días","desc":"Levantamientos completos con fuerza de apoyo. Para quien ya tiene buena técnica.","days":[{"title":"Cargada y sentadilla","items":[{"c":"E260","s":5,"r":"3","rest":150,"n":"","x":"Power clean"},{"c":"E125","s":5,"r":"5","rest":150,"n":"","x":"Sentadilla trasera"},{"c":"E036","s":3,"r":"8","rest":90,"n":"","x":"Remo con barra"}]},{"title":"Arrancada y frontal","items":[{"c":"E262","s":5,"r":"3","rest":150,"n":"","x":"Power snatch"},{"c":"E126","s":4,"r":"4","rest":150,"n":"","x":"Sentadilla frontal"},{"c":"E030","s":3,"r":"6","rest":120,"n":"","x":"Dominadas pronas"}]},{"title":"Dos tiempos y peso muerto","items":[{"c":"E264","s":5,"r":"2","rest":150,"n":"","x":"Clean and jerk"},{"c":"E064","s":3,"r":"6","rest":90,"n":"","x":"Press militar de pie"},{"c":"E156","s":3,"r":"8","rest":120,"n":"","x":"Peso muerto rumano"},{"c":"E241","s":3,"r":"30 s","rest":45,"n":"","x":"Hollow hold"}]}]},{"cat":"Prevención y readaptación","name":"Prevención · Rodilla y tobillo","level":"Todos los niveles · 3 días","desc":"Rutina suave de fortalecimiento, equilibrio y movilidad. No sustituye a un fisioterapeuta: si hay dolor, consulta antes.","days":[{"title":"Día 1","items":[{"c":"E439","s":3,"r":"15","rest":45,"n":"","x":"Extensión terminal de rodilla (TKE)"},{"c":"E440","s":3,"r":"8/pierna","rest":60,"n":"","x":"Step-down excéntrico"},{"c":"E461","s":3,"r":"30 s/pie","rest":30,"n":"","x":"Short foot exercise"},{"c":"E445","s":3,"r":"30 s/pierna","rest":30,"n":"","x":"Equilibrio sobre superficie inestable"},{"c":"E176","s":3,"r":"15","rest":45,"n":"","x":"Glute bridge"}]},{"title":"Día 2","items":[{"c":"E475","s":3,"r":"10/pierna","rest":60,"n":"","x":"Excéntrico de gemelo unilateral"},{"c":"E438","s":3,"r":"30 s","rest":30,"n":"","x":"Isométrico de cuádriceps (quad set)"},{"c":"E447","s":2,"r":"10/lado","rest":30,"n":"","x":"Movilidad dorsiflexión rodilla a pared"},{"c":"E482","s":2,"r":"10/lado","rest":30,"n":"","x":"Movilidad soleus rocks"},{"c":"E495","s":3,"r":"10 pasos/lado","rest":45,"n":"","x":"Caminata lateral monster walk en tobillos"}]},{"title":"Día 3","items":[{"c":"E473","s":3,"r":"8/pierna","rest":60,"n":"","x":"Step-down frontal"},{"c":"E464","s":3,"r":"8/pierna","rest":60,"n":"","x":"Single-leg RDL reach"},{"c":"E466","s":3,"r":"5/pierna","rest":45,"n":"","x":"Aterrizaje unipodal con pausa"},{"c":"E451","s":2,"r":"5/lado","rest":30,"n":"","x":"World's greatest stretch"},{"c":"E448","s":2,"r":"8/lado","rest":30,"n":"","x":"Movilidad 90/90 de cadera"}]}]},{"cat":"Prevención y readaptación","name":"Prevención · Hombro y espalda","level":"Todos los niveles · 3 días","desc":"Fortalecimiento de hombro, escápula y core para cuidar la espalda. No sustituye a un fisioterapeuta: si hay dolor, consulta antes.","days":[{"title":"Día 1","items":[{"c":"E074","s":3,"r":"15","rest":45,"n":"","x":"Rotación externa de hombro"},{"c":"E457","s":3,"r":"12","rest":45,"n":"","x":"Wall slide con banda"},{"c":"E458","s":3,"r":"10","rest":45,"n":"","x":"Y-T-W escapular"},{"c":"E453","s":2,"r":"10","rest":30,"n":"","x":"Cat-camel"},{"c":"E231","s":3,"r":"8/lado","rest":45,"n":"","x":"Dead bug"}]},{"title":"Día 2","items":[{"c":"E077","s":3,"r":"12","rest":45,"n":"","x":"Elevación en plano escapular (scaption)"},{"c":"E047","s":3,"r":"15","rest":45,"n":"","x":"Face pull"},{"c":"E497","s":3,"r":"10","rest":45,"n":"","x":"Scapular push-up"},{"c":"E232","s":3,"r":"10/lado","rest":45,"n":"","x":"Bird dog"},{"c":"E258","s":3,"r":"8","rest":45,"n":"","x":"McGill curl-up"}]},{"title":"Día 3","items":[{"c":"E091","s":3,"r":"12","rest":45,"n":"","x":"Serratus punch"},{"c":"E456","s":3,"r":"30 s","rest":30,"n":"","x":"Isométrico de rotadores externos"},{"c":"E452","s":2,"r":"8/lado","rest":30,"n":"","x":"Rotación torácica en cuadrupedia"},{"c":"E487","s":2,"r":"8/lado","rest":30,"n":"","x":"Thoracic open book"},{"c":"E230","s":3,"r":"20 s/lado","rest":45,"n":"","x":"Plancha lateral"}]}]},{"cat":"Cardio","name":"Cardio · Base aeróbica","level":"Principiante · 3 días","desc":"Tres sesiones para mejorar la resistencia en cinta, bici y remo, a un ritmo en el que puedas hablar.","days":[{"title":"Carrera suave","items":[{"c":"E607","s":1,"r":"30 min suave","rest":0,"n":"Ritmo en el que puedas hablar.","x":"Cinta de correr"}]},{"title":"Bici","items":[{"c":"E610","s":1,"r":"40 min","rest":0,"n":"","x":"Bicicleta estática"}]},{"title":"Remo y elíptica","items":[{"c":"E616","s":1,"r":"15 min","rest":0,"n":"","x":"Máquina de remo (cardio)"},{"c":"E614","s":1,"r":"15 min","rest":0,"n":"","x":"Elíptica"}]}]},{"cat":"Cardio","name":"Cardio · Intervalos","level":"Intermedio · 3 días","desc":"Sesiones de intervalos para mejorar la capacidad aeróbica y la velocidad. Calienta 10 minutos antes.","days":[{"title":"Carrera","items":[{"c":"E330","s":6,"r":"1 (400 m)","rest":90,"n":"","x":"Intervalos 400 m"},{"c":"E609","s":6,"r":"20 s","rest":90,"n":"","x":"Cinta curva (sprint)"}]},{"title":"Bici de aire","items":[{"c":"E613","s":8,"r":"30 s fuerte","rest":90,"n":"","x":"Bicicleta de aire (assault bike)"}]},{"title":"Remo","items":[{"c":"E326","s":5,"r":"3 min","rest":120,"n":"","x":"Remo por intervalos"},{"c":"E316","s":1,"r":"2000 m","rest":0,"n":"","x":"Remo ergómetro"}]}]}];
const PROG_CATS = ['Fútbol', 'Vóley', 'Baloncesto', 'HYROX', 'CrossFit', 'Calistenia', 'En casa', 'Fuerza y gimnasio', 'Pliometría y potencia', 'Halterofilia', 'Prevención y readaptación', 'Cardio'];
async function programToDraft(p) {
  const codes = [...new Set(p.days.flatMap((d) => d.items.map((i) => i.c)))];
  const { data: exs, error } = await db.from('exercises').select('*').in('source_id', codes);
  if (error) throw error;
  const by = new Map((exs || []).map((e) => [e.source_id, e]));
  const d = newDraft();
  d.name = p.name;
  d.days = p.days.map((day) => ({ title: day.title, weekdays: [], items: day.items.filter((i) => by.has(i.c)).map((i) => ({
    ex: by.get(i.c), method: 'Normal', sets: String(i.s), reps: String(i.r), rest: i.rest ? String(i.rest) : '', note: i.n || '',
  })) }));
  d.missing = codes.filter((c) => !by.has(c)).length;
  return d;
}
function loadPrograms() {
  const box = document.getElementById('progs');
  if (!box) return;
  let cat = '';
  const draw = () => {
    const list = PROGRAMAS.filter((p) => !cat || p.cat === cat);
    box.innerHTML = `<div class="mchips tchips"><button type="button" class="mchip${cat ? '' : ' on'}" data-cat="">Todos</button>${PROG_CATS.map((c) => `<button type="button" class="mchip${cat === c ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${list.map((p) => `<details class="ex"><summary><span class="ex-name">${esc(p.name)}</span><span class="pill">${esc(p.level)}</span></summary>
        <div class="ex-body"><p class="muted">${esc(p.desc)}</p>
          ${p.days.map((d, i) => `<div><strong>Día ${i + 1} · ${esc(d.title)}</strong>${d.items.map((it) => `<p>• ${esc(it.x)} — ${esc(it.s)} × ${esc(it.r)}</p>`).join('')}</div>`).join('')}
          <button type="button" class="primary" data-prog="use" data-n="${PROGRAMAS.indexOf(p)}">Usar este programa</button>
          <button type="button" class="secondary" data-prog="tpl" data-n="${PROGRAMAS.indexOf(p)}">Guardar en mis plantillas</button>
        </div></details>`).join('')}`;
  };
  draw();
  box.onclick = async (event) => {
    const chip = event.target.closest('[data-cat]');
    if (chip) { cat = chip.dataset.cat; return draw(); }
    const b = event.target.closest('[data-prog]');
    if (!b) return;
    const p = PROGRAMAS[Number(b.dataset.n)];
    const label = b.textContent;
    setBusy(b, true, 'Abriendo…');
    try {
      const d = await programToDraft(p);
      if (b.dataset.prog === 'use') {
        draft = d;
        if (d.missing) alert('Aviso: ' + d.missing + ' ejercicio(s) del programa no están en tu biblioteca y se han omitido.');
        return renderPlanEditor();
      }
      const data = { days: d.days.map((day) => ({ title: day.title, weekdays: [], items: day.items.map((it) => ({ exercise_id: it.ex.id, name: it.ex.name, method: it.method, sets: Number(it.sets) || 3, reps: it.reps, rest_seconds: Number(it.rest) || null, note: it.note || null })) })) };
      const err = await saveTemplate(p.name, data);
      setBusy(b, false, label);
      if (err) return showMessage('plans-msg', friendlyError(err) + tplSqlHint);
      showMessage('plans-msg', 'Plantilla «' + p.name + '» guardada ✓ Búscala en «Mis plantillas».', 'ok');
      loadTemplates();
    } catch (e) { setBusy(b, false, label); showMessage('plans-msg', friendlyError(e)); }
  };
}

async function renderPlans(notice) {
  showNav('plans');
  root.innerHTML = `
    <div class="top">
      <h1>Mis planes</h1>
    </div>
    <div id="plans-msg" class="msg hidden"></div>
    <button type="button" class="primary big" id="new-plan">${ICONS.plus}Nuevo plan</button>
    <section><h2 class="sec">Programas listos</h2><p class="muted">Puntos de partida por deporte. Elige uno, ajústalo y asígnalo. Adáptalos siempre al nivel de cada persona.</p><div id="progs"></div></section>
    <section><h2 class="sec">Mis plantillas</h2><div id="tpls"><p class="muted">Cargando…</p></div></section>
    <h2 class="sec" style="margin:0">Planes de alumnos</h2>
    <div id="plans"><p class="muted">Cargando…</p></div>
  `;
  loadTemplates();
  loadPrograms();
  document.getElementById('new-plan').addEventListener('click', () => { draft = null; renderPlanEditor(); });
  if (notice) showMessage('plans-msg', notice, 'ok');

  const { data, error } = await queryPlansWithFallback((cal) => db
    .from('plans')
    .select('id, name, student_id, created_at, student:profiles!plans_student_id_fkey(name), plan_days(id, position, title, ' + (cal ? 'weekdays, ' : '') + 'plan_exercises(id, position, exercise_id, method, sets, reps, rest_seconds, note, exercises(name)))')
    .neq('name', FREE_PLAN)
    .order('created_at', { ascending: false }));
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
          ${days.map((d) => `<div><strong>Día ${esc(d.position)} · ${esc(d.title)}</strong>${d.weekdays && d.weekdays.length ? ` <span class="pill">${esc(wdText(d.weekdays))}</span>` : ''}${planLines(d)}</div>`).join('')}
          <button type="button" class="primary copy-plan" data-id="${esc(p.id)}">Copiar a otros alumnos</button>
          <button type="button" class="secondary tpl-plan" data-id="${esc(p.id)}">Guardar como plantilla</button>
          <button type="button" class="secondary del-plan" data-id="${esc(p.id)}">Borrar plan</button>
        </div>
      </details>`;
  }).join('');

  box.addEventListener('click', async (event) => {
    const copyBtn = event.target.closest('.copy-plan');
    if (copyBtn) return openCopySheet(data.find((x) => x.id === copyBtn.dataset.id));
    const tplBtn = event.target.closest('.tpl-plan');
    if (tplBtn) {
      const p = data.find((x) => x.id === tplBtn.dataset.id);
      setBusy(tplBtn, true, 'Guardando…');
      const err = await saveTemplate(p.name, planToTemplateData(p));
      setBusy(tplBtn, false, 'Guardar como plantilla');
      if (err) return showMessage('plans-msg', friendlyError(err) + tplSqlHint);
      showMessage('plans-msg', 'Plantilla «' + p.name + '» guardada ✓', 'ok');
      return loadTemplates();
    }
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

// ---------- entreno libre, notas del alumno, comentarios y resumen semanal ----------
const FREE_PLAN = 'Entreno libre';
const freeSqlHint = ' (¿has ejecutado el archivo entreno-libre-y-notas.sql en Supabase?)';

function startFreeWorkout() {
  const picked = [];
  renderLibrary({
    pick: (ex) => { picked.push(ex); },
    onDone: async () => {
      if (!picked.length) return start();
      root.innerHTML = '<p class="muted" style="padding:24px 0">Preparando tu entreno…</p>';
      const { data, error } = await db.rpc('create_free_workout', { p_exercises: picked.map((e) => e.id) });
      if (error || !data) {
        root.innerHTML = `<div class="top"><h1>Entreno libre</h1></div><div class="msg">${esc(friendlyError(error || {}))}${esc(freeSqlHint)}</div><button type="button" class="secondary" id="fw-back">Volver</button>`;
        document.getElementById('fw-back').addEventListener('click', () => start());
        return;
      }
      renderWorkout(data);
    },
  });
}

async function sendStudentNote(peId, body) {
  return db.from('student_notes').insert({ student_id: me.id, plan_exercise_id: peId, body });
}

async function loadCoachComments() {
  const box = document.getElementById('cm-box');
  if (!box || !me) return;
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await db.from('workout_comments').select('id, performed_on, body, created_at').eq('student_id', me.id).gte('performed_on', since).order('created_at', { ascending: false }).limit(5);
  if (error || !data || !data.length || !document.getElementById('cm-box')) return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('cm_seen') || '[]'); } catch (e) { seen = []; }
  const fresh = data.filter((c) => !seen.includes(c.id));
  if (!fresh.length) return;
  box.innerHTML = fresh.map((c) => `<div class="cm-card" data-id="${esc(c.id)}"><p class="eyebrow">Tu entrenador te comenta</p><p class="cm-body">${esc(c.body)}</p><div class="cm-foot"><span class="muted">Entreno del ${esc(shortDate(c.performed_on))}</span><button type="button" class="link cm-ok">Entendido</button></div></div>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.cm-ok'); if (!b) return;
    const card = b.closest('.cm-card');
    try { seen.push(card.dataset.id); localStorage.setItem('cm_seen', JSON.stringify(seen.slice(-60))); } catch (err) { /* nada */ }
    card.remove();
  });
}

async function loadStudentNotesPanel() {
  const box = document.getElementById('notes-panel');
  if (!box) return;
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data, error } = await db.from('student_notes').select('id, student_id, plan_exercise_id, body, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(8);
  if (error || !data || !data.length || !document.getElementById('notes-panel')) return;
  const sIds = [...new Set(data.map((n) => n.student_id))];
  const [pr, er] = await Promise.all([
    db.from('profiles').select('id, name, avatar_url').in('id', sIds),
    db.from('plan_exercises').select('id, exercises(name)').in('id', [...new Set(data.map((n) => n.plan_exercise_id))]),
  ]);
  const who = {}; (pr.data || []).forEach((p) => { who[p.id] = p; });
  const exn = {}; (er.data || []).forEach((e) => { exn[e.id] = e.exercises && e.exercises.name; });
  box.innerHTML = `<section><h2 class="sec">Notas de tus alumnos</h2><div class="list">${data.map((n) => {
    const p = who[n.student_id] || { name: 'Alumno' };
    return `<div class="list-row student-row" data-id="${esc(n.student_id)}" data-name="${esc(p.name || 'Alumno')}" role="button" tabindex="0">${avatarHtml(p.name, p.avatar_url)}<div class="grow"><strong>${esc(p.name || 'Alumno')}</strong><span class="muted">${esc(exn[n.plan_exercise_id] || 'Ejercicio')} · ${esc(shortDate(String(n.created_at).slice(0, 10)))}</span><span class="nt-body">${esc(n.body)}</span></div><span class="chev">${ICONS.chevron}</span></div>`;
  }).join('')}</div></section>`;
  box.onclick = (e) => { const r = e.target.closest('.student-row'); if (r) renderResults(r.dataset.id, r.dataset.name); };
}

async function fillCommentBox(box, studentId) {
  const sr = await db.from('workout_sessions').select('performed_on').eq('student_id', studentId).order('started_at', { ascending: false }).limit(8);
  const dates = [...new Set((sr.data || []).map((x) => x.performed_on))];
  if (!dates.length) { box.innerHTML = '<p class="muted">Cuando el alumno termine un entreno podrás comentárselo aquí.</p>'; return; }
  const cr = await db.from('workout_comments').select('id, performed_on, body').eq('student_id', studentId).eq('coach_id', me.id).order('created_at', { ascending: false }).limit(4);
  const old = (cr.data || []).map((c) => `<p class="note-line"><span class="muted">${esc(shortDate(c.performed_on))}</span> ${esc(c.body)}</p>`).join('');
  box.innerHTML = `<div class="card"><label>Entreno<select id="cm-date">${dates.map((d) => `<option value="${esc(d)}">${esc(shortDate(d))}</option>`).join('')}</select></label>
    <label>Comentario<textarea id="cm-text" rows="2" placeholder="Ej.: ¡Buen trabajo! Sube 2 kg en la sentadilla la próxima vez."></textarea></label>
    <div id="cm-msg" class="msg hidden"></div><button type="button" class="primary" id="cm-send">Enviar comentario</button><div id="cm-old">${old}</div></div>`;
  box.querySelector('#cm-send').addEventListener('click', async (ev) => {
    const body = box.querySelector('#cm-text').value.trim(); if (!body) return;
    const b = ev.currentTarget; setBusy(b, true, 'Enviando…');
    const { error } = await db.from('workout_comments').insert({ coach_id: me.id, student_id: studentId, performed_on: box.querySelector('#cm-date').value, body });
    setBusy(b, false, 'Enviar comentario');
    if (error) return showMessage('cm-msg', friendlyError(error) + freeSqlHint);
    box.querySelector('#cm-old').insertAdjacentHTML('afterbegin', `<p class="note-line"><span class="muted">${esc(shortDate(box.querySelector('#cm-date').value))}</span> ${esc(body)}</p>`);
    box.querySelector('#cm-text').value = '';
    showMessage('cm-msg', 'Comentario enviado ✓. El alumno lo verá al abrir la app.', 'ok');
  });
}

// ----- resumen semanal -----
function weekDates() {
  const d = new Date(); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); });
}
async function gatherWeekly() {
  const { data, error } = await db.rpc('coach_overview', { p_today: localDate() });
  if (error) throw error;
  const week = weekDates(); const today = localDate();
  const rows = (data || []).map((r) => {
    const dates = r.dates || []; const set = new Set(dates);
    const marks = week.map((d) => set.has(d));
    const last = dates.reduce((m, x) => (x > m ? x : m), '');
    return { id: r.id, name: r.name || 'Sin nombre', avatar_url: r.avatar_url, marks, days: marks.filter(Boolean).length, last, since: last ? dayNum(today) - dayNum(last) : null, streak: computeStreak(dates, today).current, prs: (r.prs || []).length, prList: r.prs || [] };
  }).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'es'));
  return { week, rows };
}
function weeklyText(W) {
  const a = shortDate(W.week[0]), b = shortDate(W.week[6]);
  const act = W.rows.filter((r) => r.days > 0).length;
  const lines = W.rows.map((r) => `• ${r.name}: ${r.days} ${r.days === 1 ? 'día' : 'días'}${r.streak ? ' · racha ' + r.streak : ''}${r.prs ? ' · ' + r.prs + (r.prs === 1 ? ' récord' : ' récords') : ''}${r.days === 0 ? (r.since === null ? ' · sin entrenos aún' : ' · ' + r.since + ' días parado') : ''}`);
  return `Resumen semanal (${a} – ${b})\n${act} de ${W.rows.length} alumnos han entrenado.\n\n${lines.join('\n')}`;
}
async function buildWeeklyPdf(W) {
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const Wd = 210, M = 14, INK = '#0E0E10', BLUE = '#E02419', GREY = '#5B6575';
  const range = shortDate(W.week[0]) + ' - ' + shortDate(W.week[6]);
  let y = 0;
  const header = () => { doc.setFillColor(INK); doc.rect(0, 0, Wd, 38, 'F'); doc.setFillColor(BLUE); doc.rect(0, 38, Wd, 1.4, 'F'); doc.setFont('helvetica', 'bold'); doc.setTextColor(BLUE); doc.setFontSize(9); doc.text('RESUMEN SEMANAL', M, 13); doc.setTextColor('#FFFFFF'); doc.setFontSize(22); doc.text(pdfTxt(me.name || 'Entrenador'), M, 25); doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor('#B8C0CF'); doc.text(pdfTxt(range), M, 33); };
  header(); y = 50;
  const act = W.rows.filter((r) => r.days > 0).length, tot = W.rows.reduce((t, r) => t + r.days, 0), prs = W.rows.reduce((t, r) => t + r.prs, 0);
  [[act + '/' + W.rows.length, 'alumnos activos'], [String(tot), 'entrenos en total'], [String(prs), 'récords']].forEach((t, i) => {
    const w3 = (Wd - 2 * M - 8) / 3, x = M + i * (w3 + 4);
    doc.setFillColor('#F1F4F9'); doc.roundedRect(x, y, w3, 22, 3, 3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(INK); doc.text(t[0], x + w3 / 2, y + 11, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(GREY); doc.text(t[1], x + w3 / 2, y + 17.5, { align: 'center' });
  });
  y += 32;
  const head = () => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(GREY); doc.text('ALUMNO', M, y); ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((d, i) => doc.text(d, 86 + i * 9, y, { align: 'center' })); doc.text('RACHA', 158, y, { align: 'center' }); doc.text('RECORDS', 178, y, { align: 'center' }); doc.text('ULTIMO', Wd - M, y, { align: 'right' }); y += 3; doc.setDrawColor('#D5DAE3'); doc.line(M, y, Wd - M, y); y += 6; };
  head();
  W.rows.forEach((r) => {
    if (y > 276) { doc.addPage(); y = 20; head(); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(INK); doc.text(pdfTxt(r.name).slice(0, 26), M, y);
    r.marks.forEach((m, i) => { if (m) { doc.setFillColor(BLUE); doc.circle(86 + i * 9, y - 1.2, 2.6, 'F'); } else { doc.setFillColor('#E4E8EF'); doc.circle(86 + i * 9, y - 1.2, 1.4, 'F'); } });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(INK); doc.text(String(r.streak || '-'), 158, y, { align: 'center' }); doc.text(String(r.prs || '-'), 178, y, { align: 'center' });
    doc.setTextColor(r.days === 0 ? '#C23B2E' : GREY); doc.text(r.last ? pdfTxt(shortDate(r.last)) : 'nunca', Wd - M, y, { align: 'right' });
    y += 9;
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#9AA1AD'); doc.text('Generado el ' + new Date().toLocaleDateString('es-ES') + ' con manappger', M, 290); doc.text('Pagina ' + p + ' de ' + pages, Wd - M, 290, { align: 'right' }); }
  return { blob: doc.output('blob'), filename: 'Resumen semanal ' + W.week[0] + '.pdf' };
}
async function renderWeekly() {
  hideNav();
  root.innerHTML = `<div class="top"><h1>Resumen semanal</h1><button type="button" class="back" id="back" aria-label="Volver">←</button></div><div id="wk-msg" class="msg hidden"></div><div id="wk-body"><p class="muted">Cargando…</p></div>`;
  document.getElementById('back').addEventListener('click', () => start());
  let W;
  try { W = await gatherWeekly(); } catch (e) { document.getElementById('wk-body').innerHTML = ''; return showMessage('wk-msg', friendlyError(e) + tplSqlHint); }
  const act = W.rows.filter((r) => r.days > 0).length, tot = W.rows.reduce((t, r) => t + r.days, 0), prs = W.rows.reduce((t, r) => t + r.prs, 0);
  const names = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  document.getElementById('wk-body').innerHTML = `
    <p class="muted">${esc(shortDate(W.week[0]))} – ${esc(shortDate(W.week[6]))}</p>
    <div class="tiles"><div class="tile"><b>${act}<small>/${W.rows.length}</small></b><span>Activos</span></div><div class="tile"><b>${tot}</b><span>Entrenos</span></div><div class="tile ${prs ? 'good' : ''}"><b>${prs}</b><span>Récords</span></div></div>
    <div class="list">${W.rows.map((r) => `<div class="list-row student-row wk-row" data-id="${esc(r.id)}" data-name="${esc(r.name)}" role="button" tabindex="0">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name)}</strong><div class="wk-dots">${r.marks.map((m, i) => `<span class="${m ? 'on' : ''}">${names[i]}</span>`).join('')}</div><span class="muted">${r.days === 0 ? (r.since === null ? 'Aún sin entrenos' : r.since + ' días parado') : r.days + (r.days === 1 ? ' día' : ' días')}${r.streak ? ' · racha ' + r.streak : ''}${r.prs ? ' · 🏆 ' + r.prs : ''}</span></div></div>`).join('') || '<p class="muted">Aún no tienes alumnos.</p>'}</div>
    <button type="button" class="primary big" id="wk-pdf">Descargar PDF</button>
    <button type="button" class="secondary" id="wk-copy">Copiar como texto</button><div id="wk-out"></div>`;
  const body = document.getElementById('wk-body');
  body.addEventListener('click', (e) => { const r = e.target.closest('.wk-row'); if (r) renderResults(r.dataset.id, r.dataset.name); });
  document.getElementById('wk-copy').addEventListener('click', async (ev) => { try { await navigator.clipboard.writeText(weeklyText(W)); ev.target.textContent = 'Copiado ✓ (pégalo en WhatsApp o email)'; } catch (e) { ev.target.textContent = 'No he podido copiar'; } });
  document.getElementById('wk-pdf').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; setBusy(b, true, 'Generando…');
    try {
      const res = await buildWeeklyPdf(W);
      const file = new File([res.blob], res.filename, { type: 'application/pdf' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: res.filename }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
      const url = URL.createObjectURL(res.blob); const a = document.createElement('a'); a.href = url; a.download = res.filename; document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { showMessage('wk-msg', friendlyError(e)); } finally { setBusy(b, false, 'Descargar PDF'); }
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



// Supabase devuelve como máximo 1000 filas por consulta: leemos por páginas.
async function pageAll(make) {
  const out = [];
  for (let from = 0; from < 30000; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
async function fetchTrainingDates(studentId) {
  const rows = await pageAll(() => db.from('set_logs').select('performed_on').eq('student_id', studentId).order('performed_on', { ascending: false }).order('id'));
  return [...new Set(rows.map((r) => r.performed_on))];
}
const dayNum = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
// Racha: días entrenados encadenados; se permiten hasta 2 días seguidos de descanso entre uno y otro.
const STREAK_MAX_GAP = 3;
function computeStreak(dates, today) {
  const ds = [...new Set(dates)].map(dayNum).sort((x, y) => x - y);
  if (!ds.length) return { current: 0, best: 0, alive: false, last: null, deadline: null, trainedToday: false };
  let best = 1, run = 1;
  for (let i = 1; i < ds.length; i++) { run = ds[i] - ds[i - 1] <= STREAK_MAX_GAP ? run + 1 : 1; if (run > best) best = run; }
  const t = dayNum(today); const last = ds[ds.length - 1];
  const alive = t - last <= STREAK_MAX_GAP;
  const current = alive ? run : 0;
  return { current, best, alive, last, trainedToday: last === t, daysLeft: alive ? last + STREAK_MAX_GAP - t + 1 : 0 };
}
function streakHtml(st) {
  const flame = '<svg viewBox="0 0 32 40" width="34" height="42" aria-hidden="true"><defs><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD84D"/><stop offset=".55" stop-color="#FF8A3D"/><stop offset="1" stop-color="#FF3D5E"/></linearGradient></defs><path d="M16,1 C18,9 28,13 28,25 C28,33 22,39 16,39 C10,39 4,33 4,25 C4,19 8,16 10,11 C11,15 13,16 14,16 C14,10 14,5 16,1 Z" fill="url(#fl)"/><path d="M16,18 C18,22 22,24 22,29 C22,33 19,35 16,35 C13,35 10,33 10,29 C10,25 15,23 16,18 Z" fill="#FFF3B0" fill-opacity=".9"/></svg>';
  let line, cls = '';
  if (!st.current) line = st.best ? `Tu mejor racha fue de ${st.best} ${st.best === 1 ? 'día' : 'días'}. ¡Entrena hoy y empieza otra!` : 'Entrena hoy y empieza tu racha.';
  else if (st.trainedToday) line = '¡Hoy ya cuenta! Sigue así.';
  else if (st.daysLeft <= 1) { line = 'Hoy es tu último día para mantenerla.'; cls = ' risk'; }
  else line = `Puedes descansar, pero vuelve a entrenar en ${st.daysLeft} días como mucho.`;
  const n = st.current;
  return `<div class="streak${n ? '' : ' off'}${cls}">
    <div class="st-flame">${flame}</div>
    <div class="st-main"><div class="st-num"><strong>${n}</strong><span>${n === 1 ? 'día de racha' : 'días de racha'}</span></div><p>${esc(line)}</p></div>
    <div class="st-best"><span>Récord</span><strong>${Math.max(st.best, n)}</strong></div>
  </div>`;
}

function weekStartStr() {
  const d = new Date(); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function weekStripHtml(rows) {
  const done = new Set((rows || []).map((r) => r.performed_on));
  const start = new Date(); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const names = ['L', 'M', 'X', 'J', 'V', 'S', 'D']; const today = localDate(); let n = 0; let cells = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const s = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const isDone = done.has(s); if (isDone) n++;
    cells += `<div class="wd${isDone ? ' done' : ''}${s === today ? ' today' : ''}"><div class="dot">${isDone ? '✓' : ''}</div>${names[i]}</div>`;
  }
  return `<div class="wk-wrap"><div class="wk-head"><h2 class="sec">Esta semana</h2><strong>${n} ${n === 1 ? 'día' : 'días'} entrenado${n === 1 ? '' : 's'}</strong></div><div class="week">${cells}</div></div>`;
}

async function loadMyPlans() {
  const box = document.getElementById('my-plans');
  const [plansRes, lastRes, weekRes] = await Promise.all([
    queryPlansWithFallback((cal) => db.from('plans').select('id, name, created_at, plan_days(id, position, title, ' + (cal ? 'weekdays, ' : '') + 'plan_exercises(id, position, sets, reps, exercises(name)))').eq('student_id', me.id).neq('name', FREE_PLAN).order('created_at', { ascending: false })),
    db.from('set_logs').select('plan_exercise_id, performed_on').eq('student_id', me.id).order('performed_on', { ascending: false }).limit(1),
    fetchTrainingDates(me.id).catch(() => []),
  ]);
  if (!box) return;
  if (plansRes.error) {
    box.innerHTML = '';
    showMessage('home-msg', 'No he podido cargar tus planes. ' + friendlyError(plansRes.error));
    return;
  }
  const data = plansRes.data;
  if (!data.length) {
    box.innerHTML = `<div id="cm-box" class="stack"></div><div id="well-box"></div><div class="empty"><strong>Todavía no tienes plan</strong><p class="muted">Cuando tu entrenador te asigne uno, aparecerá aquí. Mientras tanto puedes entrenar por tu cuenta.</p></div><button type="button" class="primary big" id="free-wk">Entreno libre (sin plan)</button>`;
    document.getElementById('free-wk').addEventListener('click', startFreeWorkout);
    loadCoachComments();
    loadWellnessCard();
    return;
  }
  const current = data[0];
  const days = [...(current.plan_days || [])].sort((a, b) => a.position - b.position);
  const last = lastRes.data && lastRes.data[0];
  let next = days[0];
  let label = 'Hoy te toca';
  let restNote = '';
  const scheduled = days.some((d) => d.weekdays && d.weekdays.length);
  if (scheduled) {
    // Plan con calendario: toca el día asignado al día de la semana de hoy.
    const wd = todayWd();
    const todayDay = days.find((d) => (d.weekdays || []).includes(wd));
    if (todayDay) { next = todayDay; label = last && last.performed_on === localDate() ? 'Entreno de hoy' : 'Hoy te toca'; }
    else {
      let best = null, bestDist = 99;
      days.forEach((d) => (d.weekdays || []).forEach((n) => { const dist = (n - wd + 7) % 7; if (dist > 0 && dist < bestDist) { bestDist = dist; best = d; } }));
      next = best || days[0]; label = 'Hoy toca descanso';
      restNote = best ? `Próximo entreno: ${bestDist === 1 ? 'mañana' : 'el ' + WD_LONG[(wd - 1 + bestDist) % 7]}.` : '';
    }
  } else if (last) {
    const idx = days.findIndex((d) => d.plan_exercises.some((e) => e.id === last.plan_exercise_id));
    if (idx >= 0) {
      if (last.performed_on === localDate()) { next = days[idx]; label = 'Entreno de hoy'; }
      else next = days[(idx + 1) % days.length];
    }
  }
  const dayRow = (d) => `
    <div class="list-row day-btn" data-day="${esc(d.id)}" role="button" tabindex="0">
      <div class="num">${esc(d.position)}</div>
      <div class="grow"><strong>${esc(d.title)}</strong><span class="muted">${d.plan_exercises.length === 1 ? '1 ejercicio' : d.plan_exercises.length + ' ejercicios'}${d.weekdays && d.weekdays.length ? ' · ' + esc(wdText(d.weekdays)) : ''}</span></div>
      <span class="chev">${ICONS.chevron}</span>
    </div>`;
  const stNow = computeStreak(weekRes || [], localDate());
  const doneWeek = (weekRes || []).filter((x) => x >= weekStartStr()).length;
  const segTotal = Math.max(days.length, doneWeek, 1);
  const segs = Array.from({ length: segTotal }, (_, i) => `<span class="${i < doneWeek ? 'on' : ''}"></span>`).join('');
  let todayCard = '';
  if (next) {
    const exs = [...(next.plan_exercises || [])].sort((x, y) => x.position - y.position);
    const mins = Math.max(10, Math.round(exs.reduce((t, e) => t + (Number(e.sets) || 3), 0) * 2.5 / 5) * 5);
    const rowsH = exs.slice(0, 3).map((e) => `<div class="tr"><span>${esc((e.exercises && e.exercises.name) || 'Ejercicio')}</span><span>${esc(e.sets)} × ${esc(e.reps)}</span></div>`).join('');
    const moreH = exs.length > 3 ? `<div class="tr more"><span>+${exs.length - 3} más</span></div>` : '';
    todayCard = `<div class="today">
      <div class="today-top"><span class="eyebrow">${esc(label.toUpperCase())}</span><span class="muted">${esc(current.name)}</span></div>
      <h2 class="today-title">Día ${esc(next.position)} · ${esc(next.title)}</h2>
      <p class="muted">${exs.length === 1 ? '1 ejercicio' : exs.length + ' ejercicios'} · ~${mins} min</p>
      <div class="today-rows">${rowsH}${moreH}</div>
      ${restNote ? `<p class="rest-note">${esc(restNote)}</p>` : ''}
      <button type="button" class="primary big day-btn" data-day="${esc(next.id)}">${label === 'Hoy toca descanso' ? 'Entrenar igualmente' : 'Empezar entreno'}</button>
    </div>`;
  }
  const streakNote = !stNow.current ? (stNow.best ? `Tu mejor racha: ${stNow.best} ${stNow.best === 1 ? 'día' : 'días'}` : 'Entrena hoy y empieza tu racha')
    : stNow.trainedToday ? '¡Hoy ya cuenta! Sigue así.'
    : stNow.daysLeft <= 1 ? 'Hoy es tu último día para mantenerla' : `Tu mejor racha: ${Math.max(stNow.best, stNow.current)} días`;
  box.innerHTML = `
    <div id="cm-box" class="stack"></div>
    <div class="streak2${stNow.current ? '' : ' off'}${stNow.current && !stNow.trainedToday && stNow.daysLeft <= 1 ? ' risk' : ''}">
      <div class="s2-ic">${FLAME_ICON}</div>
      <div><div class="s2-num"><b>${stNow.current}</b> ${stNow.current === 1 ? 'día seguido' : 'días seguidos'}</div><p class="muted">${esc(streakNote)}</p></div>
    </div>
    <div id="well-box"></div>
    ${todayCard}
    <button type="button" class="secondary big" id="free-wk">Entreno libre (sin plan)</button>
    <button type="button" class="secondary big" id="go-mytests">Mis tests físicos</button>
    <div class="tiles2">
      <div class="tile2"><span class="muted">Esta semana</span><div class="segs">${segs}</div><b>${doneWeek} de ${segTotal} ${segTotal === 1 ? 'entreno' : 'entrenos'}</b></div>
      <button type="button" class="tile2" id="home-rank" data-go="ranks"><span class="muted">Tu rango</span><b class="rk-val">Ver rangos</b><div class="rk-bar"><i style="width:0%"></i></div></button>
    </div>
    <section>
      <h2 class="sec">${esc(current.name)}</h2>
      <div class="list">${days.map(dayRow).join('')}</div>
    </section>
    ${data.length > 1 ? `<section><h2 class="sec">Planes anteriores</h2><div class="list">${data.slice(1).map((p) => `<div class="list-row"><div class="grow"><strong>${esc(p.name)}</strong><span class="muted">${(p.plan_days || []).length} días</span></div></div>`).join('')}</div></section>` : ''}`;
  if (me.body_weight && me.sex) {
    fetchRanks(me.id, Number(me.body_weight), me.sex).then((rk) => {
      const tile = document.getElementById('home-rank'); if (!tile) return;
      const ov = overallLevel(rk);
      if (ov.level < 0) { tile.querySelector('.rk-val').textContent = 'Sin rango aún'; return; }
      const v = tile.querySelector('.rk-val'); v.textContent = levelName(ov.level); v.style.color = levelColor(ov.level);
      const bar = tile.querySelector('.rk-bar i'); bar.style.background = levelColor(ov.level); bar.style.width = Math.round(((ov.level % 3) + 1) / 3 * 100) + '%';
    }).catch(() => {});
  } else { const v = document.querySelector('#home-rank .rk-val'); if (v) v.textContent = 'Completa tu perfil'; }
  document.getElementById('home-rank')?.addEventListener('click', () => { const b = document.querySelector('[data-nav="ranks"]'); if (b) b.click(); });
  document.getElementById('free-wk')?.addEventListener('click', startFreeWorkout);
  document.getElementById('go-mytests')?.addEventListener('click', () => renderTests(me.id, me.name || 'Yo', start));
  loadCoachComments();
  loadWellnessCard();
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
  const data = await pageAll(() => db
    .from('set_logs')
    .select('performed_on, set_number, weight, reps, seconds, plan_exercises(exercise_id, method, exercises(id, name, record_type, source_id, muscle_group, other_muscles, extra_load))')
    .eq('student_id', studentId)
    .order('performed_on', { ascending: false })
    .order('id'));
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
    const g = map[ex.id] || (map[ex.id] = { id: ex.id, name: ex.name, type: ex.record_type, ex, sets: [] });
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

// Muñeco con los músculos trabajados (principales en lima, secundarios más suaves).
function workedMuscles(exs) {
  const prim = new Set(), sec = new Set();
  exs.forEach((ex) => {
    if (!ex || !ex.muscle_group) return;
    const cfg = THUMB[ex.muscle_group];
    if (cfg && cfg.all) return;
    (ex.muscle_group === 'Cadera' ? ['Cadera'] : rankGroupsOf(ex)).forEach((g) => prim.add(g));
    (ex.other_muscles || []).forEach((n) => expandMuscle(n).forEach((m) => sec.add(m)));
  });
  sec.forEach((m) => { if (prim.has(m)) sec.delete(m); });
  return { prim, sec };
}
function workedFigureSvg(prim, sec, sex) {
  const B = BODY[sex === 'mujer' ? 'F' : 'M'];
  const gap = 18;
  const view = (V, dx) => {
    const gs = Object.keys(V.groups).map((g) => {
      const isP = prim.has(g), isS = !isP && sec.has(g);
      const fill = isP ? '#C8FF3D' : isS ? '#C8FF3D' : '#2B3340';
      return `<g fill="${fill}" fill-opacity="${isS ? 0.5 : 1}">${V.groups[g].map((d) => `<path d="${d}"/>`).join('')}</g>`;
    }).join('');
    return `<g transform="translate(${dx} 0)">${gs}</g>`;
  };
  const W = B.front.w + gap + B.back.w, H = Math.max(B.front.h, B.back.h);
  return `<svg class="wfig" viewBox="0 0 ${W} ${H}" aria-hidden="true">${view(B.front, 0)}${view(B.back, B.front.w + gap)}</svg>`;
}
function workedBlock(by) {
  const { prim, sec } = workedMuscles(by.map((g) => g.ex));
  if (!prim.size && !sec.size) return '';
  const chips = (set, cls) => [...set].map((m) => `<span class="mchip ${cls}">${esc(m)}</span>`).join('');
  return `<div class="worked">${workedFigureSvg(prim, sec, me && me.sex)}<div class="worked-txt">${prim.size ? `<p class="eyebrow">Trabajado</p><div class="mchips">${chips(prim, 'p')}</div>` : ''}${sec.size ? `<p class="eyebrow sub">Secundarios</p><div class="mchips">${chips(sec, 's')}</div>` : ''}</div></div>`;
}

async function renderHistory() {
  showNav('history');
  root.innerHTML = `<div class="top"><h1>Historial</h1></div>
    <button type="button" class="secondary" id="h-report">📄 Informe mensual en PDF</button>
    <div class="seg"><button type="button" class="on" data-v="ex">Por ejercicio</button><button type="button" data-v="day">Por fecha</button></div>
    <input type="search" id="h-q" placeholder="Buscar ejercicio…" aria-label="Buscar ejercicio">
    <div id="h-list" class="stack"><p class="muted">Cargando…</p></div>`;
  document.getElementById('h-report').addEventListener('click', () => openReportSheet(me.id, me.name || 'Alumno'));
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
          ${workedBlock(by)}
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
  clockTimer = null; restState = null; holdScreen(false);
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
      } else { rt.textContent = fmtClock(Math.ceil(left)); rest.classList.remove('done'); const sc = Math.ceil(left); if (sc <= 3 && restState.lastTick !== sc) { restState.lastTick = sc; buzz(30); } }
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
        
          buildSummary(dayId, secs).then((sm) => { holdScreen(false); showCelebration(sm); }).catch(() => { /* sin celebración si falla */ });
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

// Progresión sugerida (reglas simples, sin IA): si en la última sesión completó todas las series
// en el máximo del rango de repeticiones y no iba al límite, se propone subir un poco la carga.
function suggestProgress(type, repsText, prevSets) {
  if (type !== 'kg_reps' || !prevSets || !prevSets.length) return null;
  const m = String(repsText || '').match(/(\d+)\s*(?:[-–a]\s*(\d+))?/);
  if (!m) return null;
  const lo = Number(m[1]); const hi = Number(m[2] || m[1]);
  const w = prevSets.filter((x) => x.weight && x.reps);
  if (!w.length) return null;
  const maxW = Math.max(...w.map((x) => Number(x.weight)));
  const top = w.filter((x) => Number(x.weight) === maxW);
  const rp = prevSets.map((x) => x.rpe).filter(Boolean);
  const rpe = rp.length ? Math.max(...rp.map(Number)) : null;
  const allTop = w.length >= prevSets.length && w.every((x) => Number(x.reps) >= hi);
  const step = maxW >= 20 ? 2.5 : 1;
  const fmt = (n) => String(n).replace('.', ',');
  if (allTop && (rpe === null || rpe <= 9)) {
    const next = Math.round((maxW + step) * 100) / 100;
    return { weight: next, text: 'Última vez hiciste ' + hi + ' reps en todas las series con ' + fmt(maxW) + ' kg' + (rpe ? ' (esfuerzo ' + rpe + ')' : '') + '. Hoy prueba con ' + fmt(next) + ' kg.' };
  }
  if (top.some((x) => Number(x.reps) < lo) && rpe !== null && rpe >= 10) {
    const down = Math.round((maxW - step) * 100) / 100;
    return { weight: down > 0 ? down : null, text: 'La última vez fue al límite y no llegaste a ' + lo + ' reps. Hoy repite o baja un poco (' + fmt(down) + ' kg).' };
  }
  if (allTop) return { weight: null, text: 'Fue al límite con ' + fmt(maxW) + ' kg. Repite el peso y busca que cueste un poco menos.' };
  return { weight: null, text: 'Mantén ' + fmt(maxW) + ' kg e intenta sumar repeticiones hasta ' + hi + ' en todas las series.' };
}

// ---------- pantalla encendida y vibración durante el entreno ----------
let wakeLock = null, screenWanted = false;
async function holdScreen(on) {
  screenWanted = on;
  try {
    if (on) {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && screenWanted) holdScreen(true); });
const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* nada */ } };

// ---------- logros ----------
const FLAME_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.5 2c.4 3.2-1.2 4.9-2.7 6.7C8.3 10.4 7 12 7 14.6 7 18 9.2 21 12.4 21c3.3 0 5.6-2.6 5.6-6 0-2.4-1.2-4.1-2.3-5.4-.3 1.1-.9 1.9-1.8 2.3.5-3.8-.1-7.6-1.4-9.9z"/></svg>';
const BADGES = [
  { id: 'primer', t: 'Primer entreno', d: 'Registra tu primer día de entreno', ic: 'dumbbell', f: (c) => c.days >= 1 },
  { id: 'd10', t: '10 entrenos', d: 'Entrena 10 días distintos', ic: 'dumbbell', f: (c) => c.days >= 10 },
  { id: 'd25', t: '25 entrenos', d: 'Entrena 25 días distintos', ic: 'dumbbell', f: (c) => c.days >= 25 },
  { id: 'd50', t: '50 entrenos', d: 'Entrena 50 días distintos', ic: 'dumbbell', f: (c) => c.days >= 50 },
  { id: 'd100', t: '100 entrenos', d: 'Entrena 100 días distintos', ic: 'dumbbell', f: (c) => c.days >= 100 },
  { id: 'r3', t: 'Racha de 3', d: '3 días seguidos', ic: 'flame', f: (c) => c.bestStreak >= 3 },
  { id: 'r7', t: 'Racha de 7', d: '7 días seguidos', ic: 'flame', f: (c) => c.bestStreak >= 7 },
  { id: 'r14', t: 'Racha de 14', d: '14 días seguidos', ic: 'flame', f: (c) => c.bestStreak >= 14 },
  { id: 'r30', t: 'Racha de 30', d: '30 días seguidos', ic: 'flame', f: (c) => c.bestStreak >= 30 },
  { id: 'v10', t: '10.000 kg', d: 'Mueve 10.000 kg en total', ic: 'rank', f: (c) => c.vol >= 10000 },
  { id: 'v100', t: '100.000 kg', d: 'Mueve 100.000 kg en total', ic: 'rank', f: (c) => c.vol >= 100000 },
  { id: 'pr5', t: 'Cazarrécords', d: 'Bate 5 récords personales', ic: 'rank', f: (c) => c.prs >= 5 },
  { id: 'peso', t: 'Tu peso en la barra', d: 'Tu 1RM estimado iguala tu peso corporal', ic: 'rank', f: (c) => c.bw > 0 && c.maxE1 >= c.bw },
  { id: 'oro', t: 'Nivel Oro', d: 'Alcanza Oro en algún músculo', ic: 'rank', f: (c) => c.maxLevel >= 0 && levelParts(c.maxLevel).tier >= TIERS.findIndex((t) => t.name === 'Oro') },
  { id: 'todo', t: 'Cuerpo completo', d: 'Consigue rango en todos los grupos musculares', ic: 'users', f: (c) => c.groups >= Object.keys(ELITE).length },
];
const badgeIcon = (k) => (k === 'flame' ? FLAME_ICON : ICONS[k] || ICONS.dumbbell);
function badgeCtx(rows, bw, sex) {
  const days = [...new Set(rows.map((r) => r.performed_on))];
  const bestStreak = computeStreak(days, localDate()).best;
  let vol = 0;
  rows.forEach((r) => { const ex = r.plan_exercises && r.plan_exercises.exercises; if (ex && ex.record_type === 'kg_reps' && Number(r.weight) > 0 && Number(r.reps) > 0) vol += Number(r.weight) * Number(r.reps); });
  const byEx = {};
  rows.forEach((r) => {
    const ex = r.plan_exercises && r.plan_exercises.exercises;
    if (!ex || ex.record_type !== 'kg_reps' || !(Number(r.weight) > 0)) return;
    const d = (byEx[ex.name] = byEx[ex.name] || {});
    d[r.performed_on] = Math.max(d[r.performed_on] || 0, Number(r.weight));
  });
  let prs = 0;
  Object.values(byEx).forEach((d) => { let m = 0; Object.keys(d).sort().forEach((k, i) => { if (i > 0 && d[k] > m) prs += 1; m = Math.max(m, d[k]); }); });
  let ranks = null, maxLevel = -1, maxE1 = 0, groups = 0;
  if (bw && sex) {
    ranks = computeRanks(rows, bw, sex);
    Object.values(ranks).forEach((r) => { if (r.level >= 0) { groups += 1; maxLevel = Math.max(maxLevel, r.level); maxE1 = Math.max(maxE1, r.e1rm || 0); } });
  }
  return { days: days.length, bestStreak, vol, prs, bw, ranks, maxLevel, maxE1, groups, dates: days };
}
async function fetchCeleRows() {
  return pageAll(() => db.from('set_logs')
    .select('plan_exercise_id, performed_on, weight, reps, seconds, plan_exercises(method, exercises(name, source_id, muscle_group, record_type, extra_load))')
    .eq('student_id', me.id).order('id', { ascending: true }));
}
async function fillBadges(box) {
  try {
    const rows = await fetchCeleRows();
    const ctx = badgeCtx(rows, Number(me.body_weight) || 0, me.sex);
    const n = BADGES.filter((b) => b.f(ctx)).length;
    box.innerHTML = `<div class="card"><div class="bd-head"><p class="eyebrow">Logros</p><strong>${n} de ${BADGES.length}</strong></div>
      <div class="bd-grid">${BADGES.map((b) => `<div class="bd${b.f(ctx) ? ' on' : ''}" title="${esc(b.d)}"><div class="bd-ic">${badgeIcon(b.ic)}</div><span>${esc(b.t)}</span></div>`).join('')}</div>
      <p class="muted bd-note">Toca un logro bloqueado para ver cómo conseguirlo.</p></div>`;
    box.querySelectorAll('.bd').forEach((el, i) => el.addEventListener('click', () => {
      const note = box.querySelector('.bd-note'); if (note) note.textContent = BADGES[i].t + ': ' + BADGES[i].d + (el.classList.contains('on') ? ' ✓' : '');
    }));
  } catch (e) { box.innerHTML = ''; }
}

// ---------- resumen, celebración y tarjeta para compartir ----------
async function buildSummary(dayId, secs) {
  const rows = await fetchCeleRows();
  const today = localDate();
  const bw = Number(me.body_weight) || 0, sex = me.sex;
  const dr = await db.from('plan_days').select('plan_exercises(id)').eq('id', dayId).single();
  const ids = new Set(((dr.data && dr.data.plan_exercises) || []).map((x) => x.id));
  const mine = rows.filter((r) => r.performed_on === today && ids.has(r.plan_exercise_id));
  const before = rows.filter((r) => r.performed_on < today);
  let vol = 0;
  mine.forEach((r) => { const ex = r.plan_exercises.exercises; if (ex.record_type === 'kg_reps' && Number(r.weight) > 0 && Number(r.reps) > 0) vol += Number(r.weight) * Number(r.reps); });
  const best = (list) => { const m = {}; list.forEach((r) => { const ex = r.plan_exercises.exercises; if (ex.record_type === 'kg_reps' && Number(r.weight) > 0) m[ex.name] = Math.max(m[ex.name] || 0, Number(r.weight)); }); return m; };
  const bNow = best(mine), bPrev = best(before);
  const prs = Object.keys(bNow).filter((n) => bPrev[n] && bNow[n] > bPrev[n]).map((n) => ({ name: n, before: bPrev[n], now: bNow[n] }));
  const cB = badgeCtx(before, bw, sex), cA = badgeCtx(rows, bw, sex);
  const badges = BADGES.filter((b) => b.f(cA) && !b.f(cB));
  const rankups = [];
  if (cA.ranks && cB.ranks) Object.keys(cA.ranks).forEach((g) => { if (cA.ranks[g].level > cB.ranks[g].level) rankups.push({ group: g, level: cA.ranks[g].level, from: cB.ranks[g].level }); });
  const ov = cA.ranks ? overallLevel(cA.ranks) : { level: -1 };
  return { secs, sets: mine.length, vol: Math.round(vol), prs, badges, rankups, streak: computeStreak(cA.dates, today), level: ov.level, name: (me.name || '').split(' ')[0] };
}
function confettiBurst(canvas) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d'); const W = canvas.width = canvas.clientWidth * 2, H = canvas.height = canvas.clientHeight * 2;
  const cols = ['#E02419', '#F5C542', '#FFFFFF', '#FF6B57', '#FFFFFF', '#C084FC'];
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.38, vx: (Math.random() - 0.5) * 26, vy: -Math.random() * 26 - 6, r: Math.random() * 8 + 5, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4 }));
  let t = 0;
  const step = () => {
    if (!document.body.contains(canvas) || t > 150) return;
    ctx.clearRect(0, 0, W, H);
    ps.forEach((p) => { p.vy += 0.55; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - t / 150); ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); });
    t += 1; requestAnimationFrame(step);
  };
  step();
}
function showCelebration(sm) {
  const old = document.getElementById('cele'); if (old) old.remove();
  const ov = document.createElement('div'); ov.id = 'cele'; ov.className = 'cele'; document.body.appendChild(ov);
  const pages = [];
  pages.push(() => `<canvas class="cele-cv"></canvas>
    <div class="cele-in">
      <div class="cele-ic">${ICONS.dumbbell}</div>
      <h1>¡Entreno completado${sm.name ? ', ' + esc(sm.name) : ''}!</h1>
      <div class="cele-stats">
        <div><b>${esc(fmtClock(sm.secs))}</b><span>Tiempo</span></div>
        <div><b>${sm.sets}</b><span>Series</span></div>
        <div><b>${sm.vol ? sm.vol.toLocaleString('es-ES') : '–'}</b><span>Kg movidos</span></div>
      </div>
      ${sm.streak.current ? `<div class="cele-line"><span class="fl">${FLAME_ICON}</span> Racha de <b>${sm.streak.current}</b> ${sm.streak.current === 1 ? 'día' : 'días'}</div>` : ''}
      ${sm.prs.length ? `<div class="cele-box"><p class="eyebrow">¡Nuevo${sm.prs.length > 1 ? 's' : ''} récord${sm.prs.length > 1 ? 's' : ''}!</p>${sm.prs.slice(0, 4).map((p) => `<div class="tr"><span>${esc(p.name)}</span><span>${esc(fmtNum(p.before))} → <b>${esc(fmtNum(p.now))} kg</b></span></div>`).join('')}</div>` : ''}
      ${sm.badges.length ? `<div class="cele-box"><p class="eyebrow">Logro${sm.badges.length > 1 ? 's' : ''} desbloqueado${sm.badges.length > 1 ? 's' : ''}</p><div class="bd-grid">${sm.badges.map((b) => `<div class="bd on pop"><div class="bd-ic">${badgeIcon(b.ic)}</div><span>${esc(b.t)}</span></div>`).join('')}</div></div>` : ''}
      <div class="cele-btns"><button type="button" class="primary big" id="cele-next">${sm.rankups.length ? 'Continuar' : 'Listo'}</button><button type="button" class="secondary" id="cele-share">Compartir</button></div>
    </div>`);
  sm.rankups.forEach((r, i) => pages.push(() => `<canvas class="cele-cv"></canvas>
    <div class="cele-in center">
      <p class="eyebrow">¡Subes de rango!</p>
      <div class="rankup">${levelBadge(r.level, 140)}</div>
      <h1 style="color:${levelColor(r.level)}">${esc(levelName(r.level))}</h1>
      <p class="muted">${esc(r.group)}${r.from >= 0 ? ' · antes ' + esc(levelName(r.from)) : ' · primer rango'}</p>
      <div class="cele-btns"><button type="button" class="primary big" id="cele-next">${i === sm.rankups.length - 1 ? 'Listo' : 'Siguiente'}</button></div>
    </div>`));
  let i = 0;
  const paint = () => {
    ov.innerHTML = pages[i]();
    const cv = ov.querySelector('.cele-cv'); if (cv) { confettiBurst(cv); buzz(i ? [60, 40, 60] : [120, 60, 120]); }
    ov.querySelector('#cele-next').addEventListener('click', () => { if (i < pages.length - 1) { i += 1; paint(); } else { ov.remove(); start(); } });
    const sh = ov.querySelector('#cele-share'); if (sh) sh.addEventListener('click', () => shareCard({ title: 'Entreno completado', name: sm.name, stats: [['Tiempo', fmtClock(sm.secs)], ['Series', String(sm.sets)], ['Kg movidos', sm.vol ? sm.vol.toLocaleString('es-ES') : '–']], streak: sm.streak.current, level: sm.level, lines: sm.prs.slice(0, 2).map((p) => 'Récord: ' + p.name + ' ' + fmtNum(p.now) + ' kg') }));
  };
  paint();
}
async function shareCard(d) {
  const W = 1080, H = 1350; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#140A0A'); bg.addColorStop(1, '#0E0E10'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.fillStyle = '#E02419'; c.globalAlpha = 0.18; c.beginPath(); c.arc(W - 120, 160, 360, 0, 7); c.fill(); c.globalAlpha = 1;
  const f = (w, s) => { c.font = w + ' ' + s + 'px Inter, system-ui, -apple-system, sans-serif'; };
  c.textAlign = 'left'; c.fillStyle = '#9AAAD6'; f(700, 38); c.fillText('manappger', 80, 120);
  c.fillStyle = '#FFFFFF'; f(800, 92); c.fillText(d.title, 80, 300);
  if (d.name) { c.fillStyle = '#5EEAD4'; f(700, 54); c.fillText(d.name, 80, 380); }
  const n = d.stats.length, gw = (W - 160 - (n - 1) * 24) / n;
  d.stats.forEach((s, i) => { const x = 80 + i * (gw + 24); c.fillStyle = '#161D26'; c.beginPath(); c.roundRect(x, 470, gw, 230, 36); c.fill(); c.fillStyle = '#FFFFFF'; c.textAlign = 'center'; f(800, 72); c.fillText(s[1], x + gw / 2, 590); c.fillStyle = '#9BA7B6'; f(600, 34); c.fillText(s[0], x + gw / 2, 650); });
  c.textAlign = 'left'; let y = 800;
  if (d.streak) { c.fillStyle = '#F5C542'; f(800, 64); c.fillText(d.streak + (d.streak === 1 ? ' día' : ' días') + ' de racha', 80, y); y += 100; }
  if (d.level >= 0) { c.fillStyle = levelColor(d.level); c.beginPath(); c.arc(130, y + 6, 40, 0, 7); c.fill(); c.fillStyle = '#FFFFFF'; f(800, 60); c.fillText('Nivel ' + levelName(d.level), 200, y + 28); y += 110; }
  (d.lines || []).forEach((t) => { c.fillStyle = '#E8EDF3'; f(600, 46); c.fillText(t.length > 38 ? t.slice(0, 37) + '…' : t, 80, y + 20); y += 80; });
  c.fillStyle = '#E02419'; f(700, 40); c.fillText('Entrena con manappger', 80, H - 90);
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'manappger.png', { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: 'Mi entreno en manappger' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'manappger.png'; document.body.appendChild(a); a.click(); a.remove();
}
async function shareMyProgress() {
  const rows = await fetchCeleRows(); const ctx = badgeCtx(rows, Number(me.body_weight) || 0, me.sex);
  const ov = ctx.ranks ? overallLevel(ctx.ranks) : { level: -1 };
  const st = computeStreak(ctx.dates, localDate());
  shareCard({ title: 'Mi progreso', name: (me.name || '').split(' ')[0], stats: [['Entrenos', String(ctx.days)], ['Mejor racha', String(ctx.bestStreak)], ['Logros', String(BADGES.filter((b) => b.f(ctx)).length)]], streak: st.current, level: ov.level, lines: [] });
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
  holdScreen(true);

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
  const myNotes = {};
  try {
    const mn = await db.from('student_notes').select('plan_exercise_id, body, created_at').in('plan_exercise_id', day.plan_exercises.map((e) => e.id)).eq('student_id', me.id).order('created_at', { ascending: false });
    (mn.data || []).forEach((n) => { (myNotes[n.plan_exercise_id] = myNotes[n.plan_exercise_id] || []).push(n); });
  } catch (e) { /* tabla aún sin crear */ }
  const notesFor = {};
  (coachNotes || []).forEach((n) => { if (!notesFor[n.plan_exercise_id]) notesFor[n.plan_exercise_id] = n; });
  document.getElementById('w-title').textContent = 'Día ' + day.position + ' · ' + day.title;
  const items = [...day.plan_exercises].sort((a, b) => a.position - b.position);
  const ids = items.map((it) => it.id);
  const today = localDate();

  const logQ = (cols) => db.from('set_logs').select(cols).in('plan_exercise_id', ids).eq('student_id', me.id).order('performed_on', { ascending: false });
  let { data: logs, error: logError } = await logQ('plan_exercise_id, performed_on, set_number, weight, reps, seconds, rpe');
  if (logError) ({ data: logs, error: logError } = await logQ('plan_exercise_id, performed_on, set_number, weight, reps, seconds'));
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
    const sug = suggestProgress(type, it.reps, prevSets);
    const curRpe = (mine.find((m) => m.rpe) || {}).rpe || '';
    const rpeRow = `<div class="rpe-row" data-rpe="${curRpe}"><span class="muted">Esfuerzo</span>${[6, 7, 8, 9, 10].map((v) => `<button type="button" class="rpe ${String(curRpe) === String(v) ? 'on' : ''}" data-v="${v}" aria-label="Esfuerzo ${v} de 10">${v}</button>`).join('')}</div>`;
    return `
      <div class="card w-ex ${mine.length ? 'done' : ''}" data-id="${esc(it.id)}" data-type="${esc(type)}">
        <div class="item-head"><div class="ex-title"><span class="num sm">${items.indexOf(it) + 1}</span><strong>${esc(it.exercises.name)}</strong></div><span class="doneflag" aria-label="Hecho">${ICONS.check}</span></div>
        <p class="muted">${esc(meta.join(' · '))}</p>
        <button type="button" class="how" data-ex="${esc(it.id)}">▶ Ver cómo se hace</button>
        ${it.note ? `<p>${esc(it.note)}</p>` : ''}
        ${notesFor[it.id] ? `<p class="coach-note"><strong>Tu entrenador:</strong> ${esc(notesFor[it.id].body)}</p>` : ''}
        <details class="my-note" data-pe="${esc(it.id)}"><summary>Nota para mi entrenador${(myNotes[it.id] || []).length ? ' ✓' : ''}</summary>
          <div class="mn-list">${(myNotes[it.id] || []).slice(0, 2).map((n) => `<p class="note-line"><span class="muted">${esc(shortDate(String(n.created_at).slice(0, 10)))}</span> ${esc(n.body)}</p>`).join('')}</div>
          <textarea rows="2" placeholder="Ej.: me dolía el hombro, subí 2 kg, no pude terminar la última serie…" aria-label="Nota para tu entrenador"></textarea>
          <button type="button" class="secondary send-note">Enviar nota</button><div class="mn-msg muted"></div></details>
        ${it.exercises.warning ? `<p class="ex-warn">${esc(it.exercises.warning)}</p>` : ''}
        ${rec ? `<p class="rec-line">🏆 Tu récord: <strong>${esc(rec.text)}</strong> <span class="muted">(${esc(shortDate(rec.date))})</span></p>` : ''}
        <p class="muted">${prev ? 'Última vez (' + esc(shortDate(prev.date)) + '): ' + esc(prevSets.map((s) => formatSet(type, s)).join(' · ')) : 'Primera vez con este ejercicio.'}</p>
        ${sug ? `<div class="suggest"><span>💡 ${esc(sug.text)}</span>${sug.weight ? `<button type="button" class="use-sug" data-w="${sug.weight}">Usar ${esc(String(sug.weight).replace('.', ','))} kg</button>` : ''}</div>` : ''}
        ${rows}
        ${type === 'kg_reps' || type === 'reps' ? rpeRow + '<p class="muted rpe-help">Esfuerzo: 10 = no podías más · 8 = te quedaban 2 repeticiones</p>' : ''}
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
    const sn = event.target.closest('.send-note');
    if (sn) {
      const det = sn.closest('.my-note'); const ta = det.querySelector('textarea'); const body = ta.value.trim(); if (!body) return;
      setBusy(sn, true, 'Enviando…');
      const { error: nErr } = await sendStudentNote(det.dataset.pe, body);
      setBusy(sn, false, 'Enviar nota');
      const msg = det.querySelector('.mn-msg');
      if (nErr) { msg.textContent = friendlyError(nErr) + freeSqlHint; return; }
      det.querySelector('.mn-list').insertAdjacentHTML('afterbegin', `<p class="note-line"><span class="muted">${esc(shortDate(localDate()))}</span> ${esc(body)}</p>`);
      ta.value = ''; msg.textContent = 'Nota enviada ✓ Tu entrenador la verá.';
      return;
    }
    const ok = event.target.closest('.setok');
    if (ok) {
      const card = ok.closest('.w-ex');
      const it = items.find((x) => x.id === card.dataset.id);
      ok.closest('.setrow').classList.add('ticked');
      startRest(it, card.querySelector('strong').textContent, ok.closest('.setrow').dataset.n);
      return;
    }
    const rp = event.target.closest('.rpe');
    if (rp) {
      const row = rp.closest('.rpe-row');
      const on = rp.classList.contains('on');
      row.querySelectorAll('.rpe').forEach((b) => b.classList.remove('on'));
      if (!on) rp.classList.add('on');
      row.dataset.rpe = on ? '' : rp.dataset.v;
      return;
    }
    const us = event.target.closest('.use-sug');
    if (us) {
      us.closest('.w-ex').querySelectorAll('.setrow input[data-k="weight"]').forEach((inp) => { if (!inp.value.trim()) inp.value = us.dataset.w; });
      us.textContent = 'Puesto ✓';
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
    const rpeVal = Number((card.querySelector('.rpe-row') || { dataset: {} }).dataset.rpe) || null;
    if (rpeVal) rows.forEach((r) => { r.rpe = rpeVal; });
    setBusy(button, true, 'Guardando…');
    const del = await db.from('set_logs').delete().eq('plan_exercise_id', card.dataset.id).eq('student_id', me.id).eq('performed_on', today);
    let ins = del.error ? del : await db.from('set_logs').insert(rows);
    if (ins.error && rpeVal) { rows.forEach((r) => { delete r.rpe; }); ins = await db.from('set_logs').insert(rows); }
    setBusy(button, false, 'Guardar ejercicio');
    status.textContent = ins.error ? friendlyError(ins.error) : 'Guardado ✓ (' + rows.length + (rows.length === 1 ? ' serie)' : ' series)');
    if (!ins.error) { card.classList.add('done'); updateProgress(); }
  });
}

// ---------- rangos y figura del cuerpo ----------

// 9 niveles, cada uno con 3 subniveles (3 es el más bajo y 1 el más alto, como en los juegos).
const TIERS = [
  { name: 'Hierro', color: '#8C9BB2' },
  { name: 'Bronce', color: '#F08A3C' },
  { name: 'Plata', color: '#D5E2F5' },
  { name: 'Oro', color: '#FFC61A' },
  { name: 'Platino', color: '#2EE6EE' },
  { name: 'Esmeralda', color: '#1FE57A' },
  { name: 'Diamante', color: '#3F9BFF' },
  { name: 'Maestro', color: '#B45BFF' },
  { name: 'Titán', color: '#FF3358' },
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
  'Lumbar': 1.3,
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

// Insignia (escudo) de cada nivel. lit = cuántas gemas se iluminan (1..3).
function badgeSvg(tier, lit, size) {
  const col = TIERS[tier].color;
  const light = mixColor(col, 0.55);
  const mid = mixColor(col, 0.2);
  const dark = mixColor(col, -0.45);
  const deep = mixColor(col, -0.7);
  const uid = 'b' + tier + Math.random().toString(36).slice(2, 7);
  const SH = 'M24,2.5 L43,8.5 V24 C43,36 35,44 24,47.5 C13,44 5,36 5,24 V8.5 Z';
  const star = (cx, cy, r, n, k) => {
    let p = '';
    for (let i = 0; i < n * 2; i++) {
      const rad = (Math.PI / n) * i - Math.PI / 2;
      const rr = i % 2 ? r * k : r;
      p += (i ? 'L' : 'M') + (cx + rr * Math.cos(rad)).toFixed(1) + ',' + (cy + rr * Math.sin(rad)).toFixed(1);
    }
    return p + 'Z';
  };
  const ST = `stroke="${deep}" stroke-width="1.1" stroke-linejoin="round"`;
  const emblem = [
    // Hierro: tuerca
    `<path d="${star(24, 25, 11.5, 3, 1)}" fill="none"/><path d="M24,13.5 L34,19.2 V30.8 L24,36.5 L14,30.8 V19.2 Z" fill="url(#${uid}l)" ${ST}/><circle cx="24" cy="25" r="4.2" fill="${deep}" stroke="${light}" stroke-width="1"/>`,
    // Bronce: un galón
    `<path d="M11,22 L24,13 L37,22 V29 L24,20 L11,29 Z" fill="url(#${uid}l)" ${ST}/><path d="M11,32 L24,23 L37,32 V37 L24,28 L11,37 Z" fill="${mid}" fill-opacity=".35" ${ST}/>`,
    // Plata: dos galones
    `<path d="M11,18 L24,10 L37,18 V24 L24,16 L11,24 Z" fill="url(#${uid}l)" ${ST}/><path d="M11,29 L24,21 L37,29 V35 L24,27 L11,35 Z" fill="url(#${uid}l)" ${ST}/>`,
    // Oro: estrella
    `<path d="${star(24, 25.5, 14, 5, 0.46)}" fill="url(#${uid}l)" ${ST}/><path d="${star(24, 25.5, 6, 5, 0.5)}" fill="#fff" fill-opacity=".55"/>`,
    // Platino: destello
    `<path d="M24,9 C25.5,19 28.5,22.5 39,25 C28.5,27.5 25.5,31 24,41 C22.5,31 19.5,27.5 9,25 C19.5,22.5 22.5,19 24,9 Z" fill="url(#${uid}l)" ${ST}/><circle cx="24" cy="25" r="3" fill="#fff" fill-opacity=".85"/>`,
    // Esmeralda: gema octogonal
    `<path d="M16,12 H32 L39,19 V31 L32,38 H16 L9,31 V19 Z" fill="url(#${uid}l)" ${ST}/><path d="M16,12 L20,19 H28 L32,12 M20,19 L17,25 L20,31 H28 L31,25 L28,19 M9,19 H20 M39,19 H28 M9,31 H20 M39,31 H28 M16,38 L20,31 M32,38 L28,31" fill="none" stroke="${deep}" stroke-opacity=".7" stroke-width=".9"/><path d="M20,19 H28 L31,25 L28,31 H20 L17,25 Z" fill="#fff" fill-opacity=".28"/>`,
    // Diamante: brillante
    `<path d="M14,11 H34 L42,21 L24,41 L6,21 Z" fill="url(#${uid}l)" ${ST}/><path d="M6,21 H42 M14,11 L19,21 L24,41 L29,21 L34,11 M19,21 L24,11 L29,21" fill="none" stroke="${deep}" stroke-opacity=".75" stroke-width=".9"/><path d="M19,21 L24,11 L29,21 Z" fill="#fff" fill-opacity=".5"/>`,
    // Maestro: estrella
    `<path d="${star(24, 25.5, 13, 6, 0.5)}" fill="url(#${uid}l)" ${ST}/><circle cx="24" cy="25.5" r="4" fill="#fff" fill-opacity=".75"/>`,
    // Titán: llama
    `<path d="M24,13 C33,22 32,33 24,39 C16,33 15,22 24,13 Z" fill="url(#${uid}l)" ${ST}/><path d="M24,21 C28,26 27,31 24,34 C21,31 20,26 24,21 Z" fill="#fff" fill-opacity=".85"/>`,
  ][tier];
  const wingsSvg = tier === 7
    ? `<path d="M7,20 C-1,13 -4,19 -3,23 C1,23 3,25 5,28 C1,28 -1,31 -1,35 C4,33 9,33 11,36 Z" fill="url(#${uid}w)" ${ST}/><path d="M41,20 C49,13 52,19 51,23 C47,23 45,25 43,28 C47,28 49,31 49,35 C44,33 39,33 37,36 Z" fill="url(#${uid}w)" ${ST}/>`
    : tier === 8
      ? `<path d="M7,17 C-3,6 -7,13 -6,19 C-1,19 2,21 4,25 C-1,25 -4,29 -4,34 C2,31 8,32 11,36 Z" fill="url(#${uid}w)" ${ST}/><path d="M41,17 C51,6 55,13 54,19 C49,19 46,21 44,25 C49,25 52,29 52,34 C46,31 40,32 37,36 Z" fill="url(#${uid}w)" ${ST}/><path d="M7,23 C2,19 0,22 1,25 M41,23 C46,19 48,22 47,25" fill="none" stroke="${light}" stroke-width="1"/>`
      : '';
  const crown = tier === 8 ? `<path d="M11,12 L13,2 L19,8 L24,0 L29,8 L35,2 L37,12 Z" fill="url(#${uid}l)" stroke="${deep}" stroke-width="1.1" stroke-linejoin="round"/><circle cx="24" cy="4" r="1.5" fill="#fff"/>` : '';
  const gems = [0, 1, 2].map((i) => {
    const on = i < lit;
    return `<path d="M${17 + i * 7},49.6 l2.4,2.4 l-2.4,2.6 l-2.4,-2.6 Z" fill="${on ? '#fff' : 'rgba(255,255,255,.2)'}" ${on ? `stroke="${col}" stroke-width=".8"` : ''}/>`;
  }).join('');
  const h = Math.round(size * 56 / 48);
  const glow = tier >= 3 ? `style="filter:drop-shadow(0 0 ${Math.max(3, Math.round(size / 9))}px ${col}99)"` : '';
  const defs = `<defs>
    <linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${col}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="${uid}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".25" stop-color="${light}"/><stop offset="1" stop-color="${mid}"/></linearGradient>
    <linearGradient id="${uid}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <clipPath id="${uid}c"><path d="${SH}"/></clipPath></defs>`;
  const body = `<path d="${SH}" fill="url(#${uid})" stroke="${deep}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="${SH}" fill="none" stroke="${light}" stroke-opacity=".85" stroke-width="1" transform="translate(24 25) scale(.9) translate(-24 -25)"/>
    <g clip-path="url(#${uid}c)"><path d="M0,0 H48 V20 C36,26 12,26 0,17 Z" fill="#fff" fill-opacity=".2"/><path d="M24,2 L43,8 V24 C43,36 35,44 24,47.5 Z" fill="${deep}" fill-opacity=".16"/></g>`;
  const inner = `<g transform="translate(24 25.5) scale(.82) translate(-24 -25.5)">${emblem}</g>`;
  return `<svg class="badge" width="${size}" height="${h}" viewBox="-8 -2 64 60" aria-hidden="true" ${glow}>${defs}${wingsSvg}${body}${inner}${crown}${gems}</svg>`;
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
  const data = await pageAll(() => db
    .from('set_logs')
    .select('weight, reps, plan_exercises(method, exercises(source_id, muscle_group, record_type, extra_load))')
    .eq('student_id', studentId)
    .order('id', { ascending: true }));
  return computeRanks(data, bw, sex);
}


// ===== Evolución del alumno (resumen + minigráficas por ejercicio) =====
function sparkSvg(values) {
  const w = 96, h = 30, pad = 3;
  if (values.length < 2) return '<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><circle cx="48" cy="15" r="3" fill="currentColor"/></svg>';
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => [pad + (i * (w - 2 * pad)) / (values.length - 1), h - pad - ((v - min) / span) * (h - 2 * pad)]);
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><polyline points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2" fill="currentColor"/></svg>`;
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

// ---------- medidas y peso corporal ----------
const MEAS = [
  { k: 'weight', label: 'Peso', unit: 'kg' },
  { k: 'waist', label: 'Cintura', unit: 'cm' },
  { k: 'chest', label: 'Pecho', unit: 'cm' },
  { k: 'hips', label: 'Cadera', unit: 'cm' },
  { k: 'arm', label: 'Brazo', unit: 'cm' },
  { k: 'thigh', label: 'Muslo', unit: 'cm' },
];
function measChartSvg(points, unit) {
  const W = 340; const H = 150; const L = 34; const R = 10; const T = 12; const B = 22;
  if (points.length < 2) return '';
  const ys = points.map((p) => p.v);
  let lo = Math.min(...ys); let hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.2, 0.5); lo -= pad; hi += pad;
  const t0 = new Date(points[0].d).getTime(); const t1 = new Date(points[points.length - 1].d).getTime();
  const x = (d) => L + (t1 === t0 ? 0.5 : (new Date(d).getTime() - t0) / (t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const path = points.map((p, i) => (i ? 'L' : 'M') + x(p.d).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  const grid = [lo + pad, (lo + hi) / 2, hi - pad].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" style="stroke:var(--line)" stroke-dasharray="3 4"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10" style="fill:var(--muted)">${fmt(v)}</text>`).join('');
  const dots = points.map((p) => `<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5" style="fill:var(--accent)"/>`).join('');
  const last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Evolución en ${unit}">${grid}<path d="${path}" fill="none" style="stroke:var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}<text x="${L}" y="${H - 6}" font-size="10" style="fill:var(--muted)">${esc(shortDate(points[0].d))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="10" style="fill:var(--muted)">${esc(shortDate(last.d))}</text></svg>`;
}
async function loadMeasures(boxId, studentId, editable) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const r = await db.from('body_measurements').select('id, measured_on, weight, waist, chest, hips, arm, thigh').eq('student_id', studentId).order('measured_on', { ascending: true });
  if (r.error) { box.innerHTML = editable ? '<p class="muted">Medidas no disponibles todavía. (¿Has ejecutado medidas.sql en Supabase?)</p>' : ''; return; }
  const rows = r.data || [];
  let cur = 'weight';
  const fmt = (n) => String(n).replace('.', ',');
  const draw = () => {
    const m = MEAS.find((x) => x.k === cur);
    const pts = rows.filter((x) => x[cur] !== null && x[cur] !== undefined).map((x) => ({ d: x.measured_on, v: Number(x[cur]) }));
    let delta = '';
    if (pts.length >= 2) {
      const d = Math.round((pts[pts.length - 1].v - pts[0].v) * 10) / 10;
      delta = `<p class="muted">Desde ${esc(shortDate(pts[0].d))}: <strong>${d > 0 ? '+' : ''}${esc(fmt(d))} ${m.unit}</strong> (ahora ${esc(fmt(pts[pts.length - 1].v))} ${m.unit})</p>`;
    } else if (pts.length === 1) delta = `<p class="muted">Última: <strong>${esc(fmt(pts[0].v))} ${m.unit}</strong>. Con dos medidas ya verás la gráfica.</p>`;
    else delta = '<p class="muted">Todavía no hay datos de esta medida.</p>';
    document.getElementById(boxId + '-chart').innerHTML = delta + measChartSvg(pts, m.unit);
    box.querySelectorAll('.mchip').forEach((b) => b.classList.toggle('on', b.dataset.k === cur));
  };
  const hist = [...rows].reverse().slice(0, 8).map((x) => `<li><span class="muted">${esc(shortDate(x.measured_on))}</span> ${MEAS.filter((m) => x[m.k] !== null && x[m.k] !== undefined).map((m) => esc(m.label) + ' ' + esc(fmt(x[m.k]))).join(' · ')}${editable ? ` <button type="button" class="link mdel" data-id="${esc(x.id)}" aria-label="Borrar medida">Borrar</button>` : ''}</li>`).join('');
  box.innerHTML = `
    <div class="card">
      <div class="mchips">${MEAS.map((m) => `<button type="button" class="mchip" data-k="${m.k}">${m.label}</button>`).join('')}</div>
      <div id="${boxId}-chart"></div>
      ${editable ? `<details class="m-add"><summary class="secondary">➕ Añadir medidas de hoy</summary>
        <div class="m-form">
          <label>Fecha<input type="date" id="${boxId}-date" value="${localDate()}"></label>
          ${MEAS.map((m) => `<label>${m.label} (${m.unit})<input type="text" inputmode="decimal" data-m="${m.k}" placeholder="opcional"></label>`).join('')}
          <div id="${boxId}-msg" class="msg hidden"></div>
          <button type="button" class="primary" id="${boxId}-save">Guardar medidas</button>
        </div></details>` : ''}
      ${hist ? `<ul class="hx-list m-hist">${hist}</ul>` : ''}
    </div>`;
  box.querySelectorAll('.mchip').forEach((b) => b.addEventListener('click', () => { cur = b.dataset.k; draw(); }));
  draw();
  if (!editable) return;
  box.querySelectorAll('.mdel').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '¿Seguro? Pulsa otra vez'; return; }
    await db.from('body_measurements').delete().eq('id', b.dataset.id);
    loadMeasures(boxId, studentId, true);
  }));
  document.getElementById(boxId + '-save').addEventListener('click', async (ev) => {
    const rec = { student_id: studentId, measured_on: document.getElementById(boxId + '-date').value || localDate() };
    let any = false;
    for (const inp of box.querySelectorAll('input[data-m]')) {
      if (!inp.value.trim()) continue;
      const v = numOrNull(inp.value);
      if (v === null || v <= 0) return showMessage(boxId + '-msg', 'Revisa el valor de «' + inp.closest('label').textContent.trim().split('(')[0].trim() + '».');
      rec[inp.dataset.m] = Math.round(v * 10) / 10; any = true;
    }
    if (!any) return showMessage(boxId + '-msg', 'Escribe al menos una medida.');
    if (rec.weight && (rec.weight < 30 || rec.weight > 300)) return showMessage(boxId + '-msg', 'El peso debe estar entre 30 y 300 kg.');
    setBusy(ev.currentTarget, true, 'Guardando…');
    const up = await db.from('body_measurements').upsert(rec, { onConflict: 'student_id,measured_on' });
    if (up.error) { setBusy(ev.currentTarget, false, 'Guardar medidas'); return showMessage(boxId + '-msg', friendlyError(up.error)); }
    // Si es de hoy y trae peso, actualizamos también el peso del perfil (lo usan los rangos).
    if (rec.weight && rec.measured_on === localDate()) {
      const pu = await db.from('profiles').update({ body_weight: rec.weight }).eq('id', studentId);
      if (!pu.error) me = { ...me, body_weight: rec.weight };
    }
    loadMeasures(boxId, studentId, true);
  });
}

// ---------- tema claro / oscuro ----------
function currentThemeMode() { try { return localStorage.getItem('tema') || 'oscuro'; } catch (e) { return 'oscuro'; } }
function applyTheme(mode) {
  try { localStorage.setItem('tema', mode); } catch (e) {}
  const light = mode === 'claro' || (mode === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', light ? '#F6F4F3' : '#0E0E10');
}
function themeCardHtml() {
  const m = currentThemeMode();
  const b = (v, t) => `<button type="button" data-tema="${v}" class="${m === v ? 'on' : ''}">${t}</button>`;
  return `<div class="card"><p class="eyebrow">Apariencia</p><div class="theme-seg">${b('oscuro', 'Oscuro')}${b('claro', 'Claro')}${b('auto', 'Automático')}</div></div>`;
}
function bindThemeCard() {
  document.querySelectorAll('[data-tema]').forEach((btn) => btn.addEventListener('click', () => {
    applyTheme(btn.dataset.tema);
    document.querySelectorAll('[data-tema]').forEach((x) => x.classList.toggle('on', x === btn));
  }));
}

// ---------- perfil del entrenador / director ----------
// ---------- privacidad, exportar y borrar cuenta ----------
// RELLENA ESTOS DATOS con los tuyos (o los de la empresa responsable) antes de abrir la app a gente real:
const PRIVACY = {
  responsable: '[NOMBRE Y APELLIDOS O RAZÓN SOCIAL]',
  nif: '[NIF/CIF]',
  direccion: '[DIRECCIÓN POSTAL]',
  email: '[CORREO DE CONTACTO]',
  actualizada: '30 de diciembre de 2026',
};
function privacyHtml() {
  return `
    <p class="muted">Versión: ${esc(PRIVACY.actualizada)} · Texto base: debe revisarlo un profesional antes del lanzamiento.</p>
    <h2 class="sec">1. Quién es el responsable</h2>
    <p>${esc(PRIVACY.responsable)} (${esc(PRIVACY.nif)}), con domicilio en ${esc(PRIVACY.direccion)}. Contacto: ${esc(PRIVACY.email)}.</p>
    <h2 class="sec">2. Qué datos tratamos</h2>
    <p>Datos de cuenta (nombre, correo, contraseña cifrada, foto si la subes), datos de entrenamiento (planes, series, pesos, repeticiones, duración, notas y comentarios) y, si decides introducirlos, datos corporales (sexo, peso corporal y medidas), tus check-ins diarios de bienestar (sueño, cansancio y molestias) y los resultados de tests físicos. Los datos corporales y de bienestar pueden considerarse datos relativos a la salud, por eso solo se tratan con tu consentimiento y para calcular tus rangos y mostrar tu evolución.</p>
    <h2 class="sec">3. Para qué los usamos</h2>
    <p>Para darte el servicio: mostrarte tus planes, registrar tus entrenos, calcular rangos y rachas, y permitir que tu entrenador te acompañe. No vendemos tus datos ni los usamos para publicidad.</p>
    <h2 class="sec">4. Quién puede ver qué</h2>
    <p><strong>Tu entrenador</strong> ve tus planes, entrenos, resultados, medidas y notas. <strong>El director de tu gimnasio</strong> ve datos de actividad agregados (por ejemplo, días entrenados por semana y número de planes), no el contenido de tus entrenos. <strong>Tus amigos</strong> en la app (si usas el modo social) ven tu nombre, foto, rangos, marcas y constancia. Puedes desvincularte de tu entrenador o eliminar a tus amigos cuando quieras.</p>
    <h2 class="sec">5. Base legal</h2>
    <p>La ejecución del servicio que solicitas al crear tu cuenta y tu consentimiento para los datos corporales y para compartir información con tus amigos. Puedes retirar el consentimiento en cualquier momento.</p>
    <h2 class="sec">6. Cuánto tiempo los guardamos</h2>
    <p>Mientras tengas la cuenta. Si la borras desde tu perfil, se eliminan tus datos de forma definitiva.</p>
    <h2 class="sec">7. Con quién los compartimos</h2>
    <p>Usamos proveedores que alojan la app y la base de datos (Supabase y Vercel) y que actúan como encargados del tratamiento. Pueden almacenar datos en servidores dentro o fuera de la Unión Europea, con las garantías legales correspondientes.</p>
    <h2 class="sec">8. Tus derechos</h2>
    <p>Puedes acceder a tus datos (botón “Descargar mis datos” en tu perfil), rectificarlos (editando tu perfil), suprimirlos (“Borrar mi cuenta”), oponerte, limitar su tratamiento y pedir su portabilidad escribiendo a ${esc(PRIVACY.email)}. Si crees que no tratamos bien tus datos, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>
    <h2 class="sec">9. Edad mínima</h2>
    <p>La app es para mayores de 14 años. Si eres menor de 18, necesitas el permiso de tu madre, padre o tutor.</p>`;
}
function renderPrivacy(back) {
  hideNav();
  root.innerHTML = `<div class="top"><h1>Privacidad</h1><button type="button" class="back" id="back" aria-label="Volver">←</button></div><div class="card privacy">${privacyHtml()}</div>`;
  document.getElementById('back').addEventListener('click', back || (() => start()));
}

function dataCardHtml() {
  return `<section class="card" id="data-card"><h2 class="sec" style="margin-top:0">Mis datos</h2>
    <div id="dt-msg" class="msg hidden"></div>
    <button type="button" class="secondary" id="dt-privacy">Política de privacidad</button>
    <button type="button" class="secondary" id="dt-export" style="margin-top:8px">Descargar mis datos</button>
    <details style="margin-top:12px"><summary>Borrar mi cuenta</summary>
      <p class="muted">Se borrarán de forma definitiva tu cuenta, tu historial, tus medidas y tus notas. No se puede deshacer. Escribe BORRAR para confirmar.</p>
      <input type="text" id="dt-confirm" autocomplete="off" placeholder="BORRAR">
      <button type="button" class="secondary" id="dt-delete" style="margin-top:8px;color:var(--warn)">Borrar mi cuenta para siempre</button>
    </details></section>`;
}
async function fetchAllRows(build) {
  const out = []; let from = 0;
  for (;;) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return out;
}
async function exportMyData() {
  const uid = me.id;
  const prof = (await db.from('profiles').select('*').eq('id', uid).maybeSingle()).data || {};
  const safe = async (fn) => { try { return await fn(); } catch (e) { return []; } };
  const [logs, sessions, meas, notes, comments, plans, wellness, tests] = await Promise.all([
    safe(() => fetchAllRows(() => db.from('set_logs').select('performed_on, set_number, weight, reps, seconds, rpe, plan_exercises(exercises(name))').eq('student_id', uid).order('performed_on'))),
    safe(() => fetchAllRows(() => db.from('workout_sessions').select('performed_on, started_at, duration_seconds').eq('student_id', uid).order('performed_on'))),
    safe(() => fetchAllRows(() => db.from('body_measurements').select('*').eq('student_id', uid))),
    safe(() => fetchAllRows(() => db.from('student_notes').select('created_at, body').eq('student_id', uid))),
    safe(() => fetchAllRows(() => db.from('workout_comments').select('performed_on, body, created_at').eq('student_id', uid))),
    safe(() => fetchAllRows(() => db.from('plans').select('name, created_at, plan_days(title, weekdays, plan_exercises(sets, reps, rest_seconds, exercises(name)))').eq('student_id', uid))),
    safe(() => fetchAllRows(() => db.from('wellness_checkins').select('day, sleep, fatigue, soreness').eq('student_id', uid).order('day'))),
    safe(() => fetchAllRows(() => db.from('fitness_tests').select('test_key, day, value, value_left, note').eq('student_id', uid).order('day'))),
  ]);
  const data = {
    exportado_el: new Date().toISOString(), app: 'manappger',
    perfil: { nombre: prof.name, correo: ((await db.auth.getSession()).data.session || { user: {} }).user.email || null, rol: prof.role, sexo: prof.sex, peso_corporal: prof.body_weight },
    planes: plans, entrenos: sessions,
    series: logs.map((l) => ({ fecha: l.performed_on, ejercicio: l.plan_exercises && l.plan_exercises.exercises && l.plan_exercises.exercises.name, serie: l.set_number, peso: l.weight, repeticiones: l.reps, segundos: l.seconds, rpe: l.rpe })),
    medidas: meas, check_ins_bienestar: wellness, tests_fisicos: tests, mis_notas: notes, comentarios_del_entrenador: comments,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'mis-datos-manappger.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function bindDataCard() {
  const box = document.getElementById('data-card');
  if (!box) return;
  const back = () => (me.role === 'student' ? renderProfile() : renderStaffProfile(me));
  document.getElementById('dt-privacy').addEventListener('click', () => renderPrivacy(back));
  document.getElementById('dt-export').addEventListener('click', async (e) => {
    const b = e.currentTarget; setBusy(b, true, 'Preparando…');
    try { await exportMyData(); showMessage('dt-msg', 'Listo: se ha descargado el archivo mis-datos-manappger.json (ábrelo con el Bloc de notas).', 'ok'); }
    catch (err) { showMessage('dt-msg', friendlyError(err)); }
    setBusy(b, false, 'Descargar mis datos');
  });
  document.getElementById('dt-delete').addEventListener('click', async (e) => {
    if (document.getElementById('dt-confirm').value.trim().toUpperCase() !== 'BORRAR') return showMessage('dt-msg', 'Escribe BORRAR en el recuadro para confirmar.');
    if (!confirm('Última confirmación: se borrará tu cuenta y todos tus datos para siempre. ¿Seguir?')) return;
    const b = e.currentTarget; setBusy(b, true, 'Borrando…');
    const { error } = await db.rpc('delete_my_account');
    if (error) { setBusy(b, false, 'Borrar mi cuenta para siempre'); return showMessage('dt-msg', friendlyError(error) + ' (¿has ejecutado privacidad-y-borrado.sql en Supabase?)'); }
    try { await db.auth.signOut(); } catch (err) { /* ya no existe */ }
    me = null; renderAuth('login');
    showMessage('msg', 'Tu cuenta y tus datos se han borrado.', 'ok');
  });
}

function passwordCardHtml() {
  return `<details class="card"><summary>Cambiar contraseña</summary>
    <form id="pw-form" class="stack" novalidate>
      <label>Contraseña nueva<input type="password" id="pw1" autocomplete="new-password" minlength="6"></label>
      <label>Repítela<input type="password" id="pw2" autocomplete="new-password" minlength="6"></label>
      <div id="pw-msg" class="msg hidden"></div>
      <button type="submit" class="secondary" id="pw-save">Guardar contraseña</button>
    </form></details>`;
}
function bindPasswordCard() {
  const f = document.getElementById('pw-form');
  if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = document.getElementById('pw1').value, b = document.getElementById('pw2').value;
    if (a.length < 6) return showMessage('pw-msg', 'La contraseña debe tener al menos 6 caracteres.');
    if (a !== b) return showMessage('pw-msg', 'Las dos contraseñas no coinciden.');
    const btn = document.getElementById('pw-save'); setBusy(btn, true, 'Guardando…');
    const { error } = await db.auth.updateUser({ password: a });
    setBusy(btn, false, 'Guardar contraseña');
    if (error) return showMessage('pw-msg', friendlyError(error));
    f.reset(); showMessage('pw-msg', 'Contraseña cambiada ✓', 'ok');
  });
}

function coachCardHtml() {
  return `<section class="card" id="coach-card"><h2 class="sec" style="margin-top:0">Mi entrenador</h2>
    <p id="cc-name" class="muted">Cargando…</p>
    <div id="cc-msg" class="msg hidden"></div>
    <button type="button" class="secondary hidden" id="cc-leave">Desvincularme de mi entrenador</button>
    <details style="margin-top:10px"><summary>Vincularme a otro entrenador</summary>
      <label>Código del entrenador<input type="text" id="cc-code" autocomplete="off" placeholder="Te lo da tu entrenador"></label>
      <button type="button" class="secondary" id="cc-link" style="margin-top:8px">Vincular</button>
    </details></section>`;
}
async function bindCoachCard() {
  const nameEl = document.getElementById('cc-name');
  if (!nameEl) return;
  const draw = async () => {
    const leave = document.getElementById('cc-leave');
    if (!me.coach_id) { nameEl.textContent = 'Ahora mismo no tienes entrenador vinculado.'; leave.classList.add('hidden'); return; }
    leave.classList.remove('hidden');
    nameEl.textContent = 'Tienes un entrenador vinculado.';
    try { const r = await db.from('profiles').select('name').eq('id', me.coach_id).maybeSingle(); if (r.data && r.data.name) nameEl.innerHTML = 'Tu entrenador es <strong>' + esc(r.data.name) + '</strong>.'; } catch (e) { /* nada */ }
  };
  await draw();
  document.getElementById('cc-leave').addEventListener('click', async () => {
    if (!confirm('¿Desvincularte de tu entrenador? Dejará de ver tus entrenos. Conservas tu historial y tus planes.')) return;
    const { error } = await db.from('profiles').update({ coach_id: null }).eq('id', me.id);
    if (error) return showMessage('cc-msg', friendlyError(error));
    me = { ...me, coach_id: null }; showMessage('cc-msg', 'Listo, ya no tienes entrenador vinculado.', 'ok'); draw();
  });
  document.getElementById('cc-link').addEventListener('click', async () => {
    const code = document.getElementById('cc-code').value.trim();
    if (!code) return showMessage('cc-msg', 'Escribe el código de tu entrenador.');
    if (me.coach_id && !confirm('Vas a cambiar de entrenador. El anterior dejará de ver tus entrenos. ¿Seguir?')) return;
    const { error } = await db.from('profiles').update({ coach_id: code }).eq('id', me.id);
    if (error) return showMessage('cc-msg', friendlyError(error));
    me = { ...me, coach_id: code }; document.getElementById('cc-code').value = '';
    showMessage('cc-msg', 'Entrenador vinculado ✓', 'ok'); draw();
  });
}

async function renderStaffProfile(profile) {
  hideNav();
  const isDir = profile.role === 'director';
  root.innerHTML = `
    <div class="top"><button type="button" class="link" id="sp-back">‹ Volver</button><h1>Mi perfil</h1></div>
    <div class="card photo-card">
      <div id="p-avatar">${avatarHtml(me.name, me.avatar_url, 'xl')}</div>
      <div class="photo-btns">
        <label class="secondary filebtn">Elegir foto<input type="file" id="p-photo" accept="image/*" hidden></label>
        <button type="button" class="link" id="p-photo-del" ${me.avatar_url ? '' : 'hidden'}>Quitar foto</button>
      </div>
      <p class="muted">${isDir ? 'Dirección del gimnasio' : 'Entrenador'}</p>
      <div id="ph-msg" class="msg hidden"></div>
    </div>
    ${isDir ? '' : '<div id="gym-box"></div>'}
    <form class="card" id="profile-form" novalidate>
      <label>Nombre<input type="text" id="p-name" value="${esc(me.name || '')}" autocomplete="name"></label>
      <div id="p-msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="p-save">Guardar</button>
    </form>
    ${themeCardHtml()}
    ${passwordCardHtml()}
    ${dataCardHtml()}
    <button type="button" class="secondary" id="fb-open">Enviar sugerencia</button>
    <button type="button" class="link" id="logout">Cerrar sesión</button>`;
  bindPasswordCard();
  bindDataCard();
  document.getElementById('fb-open').addEventListener('click', openFeedback);
  document.getElementById('sp-back').addEventListener('click', () => start());
  document.getElementById('logout').addEventListener('click', logout);
  bindThemeCard();
  if (!isDir) loadGymBox();
  const savePhoto = async (value) => {
    const { error } = await db.from('profiles').update({ avatar_url: value }).eq('id', me.id);
    if (error) return showMessage('ph-msg', friendlyError(error) + ' (¿has ejecutado el archivo foto-perfil.sql en Supabase?)');
    me = { ...me, avatar_url: value };
    document.getElementById('p-avatar').innerHTML = avatarHtml(me.name, value, 'xl');
    document.getElementById('p-photo-del').hidden = !value;
    showMessage('ph-msg', value ? 'Foto guardada ✓' : 'Foto quitada ✓', 'ok');
  };
  document.getElementById('p-photo').addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) return showMessage('ph-msg', 'Elige un archivo de imagen.');
    try { await savePhoto(await resizeImageFile(file, 192)); } catch (e) { showMessage('ph-msg', e.message || 'No he podido usar esa foto.'); }
    event.target.value = '';
  });
  document.getElementById('p-photo-del').addEventListener('click', () => savePhoto(null));
  document.getElementById('profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.getElementById('p-name').value.trim();
    if (!name) return showMessage('p-msg', 'Escribe tu nombre.');
    const button = document.getElementById('p-save');
    setBusy(button, true, 'Guardando…');
    const { error } = await db.from('profiles').update({ name }).eq('id', me.id);
    setBusy(button, false, 'Guardar');
    if (error) return showMessage('p-msg', friendlyError(error));
    me = { ...me, name };
    showMessage('p-msg', 'Perfil guardado ✓', 'ok');
  });
}

async function renderProfile() {
  showNav('profile');
  root.innerHTML = `
    <div class="top"><h1>Mi perfil</h1></div>
    <div class="card photo-card">
      <div id="p-avatar">${avatarHtml(me.name, me.avatar_url, 'xl')}</div>
      <div class="photo-btns">
        <label class="secondary filebtn">Elegir foto<input type="file" id="p-photo" accept="image/*" hidden></label>
        <button type="button" class="link" id="p-photo-del" ${me.avatar_url ? '' : 'hidden'}>Quitar foto</button>
      </div>
      <div id="ph-msg" class="msg hidden"></div>
    </div>
    <section><h2 class="sec">Mis medidas</h2><div id="meas-box"><p class="muted">Cargando…</p></div></section>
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
    <div id="badges-box"></div>
    <button type="button" class="secondary" id="share-prog">Compartir mi progreso</button>
    ${coachCardHtml()}
    ${themeCardHtml()}
    ${passwordCardHtml()}
    ${dataCardHtml()}
    <button type="button" class="secondary" id="fb-open">Enviar sugerencia</button>
    <button type="button" class="link" id="logout">Cerrar sesión</button>`;
  bindPasswordCard();
  bindDataCard();
  bindCoachCard();
  document.getElementById('fb-open').addEventListener('click', openFeedback);
  document.getElementById('logout').addEventListener('click', logout);
  bindThemeCard();
  fillBadges(document.getElementById('badges-box'));
  document.getElementById('share-prog').addEventListener('click', shareMyProgress);
  loadMeasures('meas-box', me.id, true);
  const savePhoto = async (value) => {
    const { error } = await db.from('profiles').update({ avatar_url: value }).eq('id', me.id);
    if (error) return showMessage('ph-msg', friendlyError(error) + ' (¿has ejecutado el archivo foto-perfil.sql en Supabase?)');
    me = { ...me, avatar_url: value };
    document.getElementById('p-avatar').innerHTML = avatarHtml(me.name, value, 'xl');
    document.getElementById('p-photo-del').hidden = !value;
    showMessage('ph-msg', value ? 'Foto guardada ✓' : 'Foto quitada ✓', 'ok');
  };
  document.getElementById('p-photo').addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) return showMessage('ph-msg', 'Elige un archivo de imagen.');
    try { await savePhoto(await resizeImageFile(file, 192)); } catch (e) { showMessage('ph-msg', e.message || 'No he podido usar esa foto.'); }
    event.target.value = '';
  });
  document.getElementById('p-photo-del').addEventListener('click', () => savePhoto(null));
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


// ---------- modo social: amigos, rangos y marcas comparadas ----------
const SOCIAL_MSG = {
  enviada: 'Solicitud enviada ✓ Tu amigo debe aceptarla.',
  aceptada: '¡Ya sois amigos! ✓',
  ya_enviada: 'Ya le enviaste una solicitud. Falta que la acepte.',
  ya_amigos: 'Ya sois amigos.',
  es_tu_codigo: 'Ese es tu propio código.',
  no_existe: 'No encuentro a nadie con ese código. Revísalo.',
  solo_alumnos: 'El modo social es solo para alumnos.',
};
const socialSqlHint = ' (¿has ejecutado el archivo modo-social.sql en Supabase?)';

async function renderSocial() {
  showNav('social');
  root.innerHTML = `
    <div class="top"><h1>Amigos</h1></div>
    <div class="card code-card">
      <p class="eyebrow">Tu código de amigo</p>
      <div class="code" id="my-code">${esc(me.friend_code || '······')}</div>
      <div class="code-btns"><button type="button" class="secondary" id="code-copy">Copiar</button><button type="button" class="secondary" id="code-share">Compartir</button></div>
      <p class="muted">Pásaselo a un amigo para que te añada. Tus amigos verán tu nombre, foto, rangos y marcas. No ven tu racha ni cuántos entrenos haces.</p>
    </div>
    <form class="card" id="add-form" novalidate>
      <label>Añadir un amigo<input type="text" id="add-code" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="Código de tu amigo"></label>
      <div id="add-msg" class="msg hidden"></div>
      <button type="submit" class="primary" id="add-btn">Añadir</button>
    </form>
    <div id="fr-list" class="stack"><p class="muted">Cargando…</p></div>`;
  const code = me.friend_code || '';
  document.getElementById('code-copy').addEventListener('click', async (e) => {
    if (!code) return showMessage('add-msg', 'Aún no tienes código.' + socialSqlHint);
    try { await navigator.clipboard.writeText(code); e.target.textContent = 'Copiado ✓'; } catch (err) { e.target.textContent = code; }
    setTimeout(() => { e.target.textContent = 'Copiar'; }, 1600);
  });
  document.getElementById('code-share').addEventListener('click', async () => {
    if (!code) return;
    const text = 'Añádeme en la app de entrenos con mi código de amigo: ' + code;
    try { if (navigator.share) await navigator.share({ text }); else await navigator.clipboard.writeText(text); } catch (err) { /* cancelado */ }
  });
  document.getElementById('add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const val = document.getElementById('add-code').value.trim();
    if (val.length < 4) return showMessage('add-msg', 'Escribe el código de tu amigo.');
    const btn = document.getElementById('add-btn');
    setBusy(btn, true, 'Buscando…');
    const { data, error } = await db.rpc('send_friend_request', { p_code: val });
    setBusy(btn, false, 'Añadir');
    if (error) return showMessage('add-msg', friendlyError(error) + socialSqlHint);
    showMessage('add-msg', SOCIAL_MSG[data] || 'Hecho.', data === 'enviada' || data === 'aceptada' ? 'ok' : undefined);
    if (data === 'enviada' || data === 'aceptada') document.getElementById('add-code').value = '';
    loadFriends();
  });
  loadFriends();
}

async function loadFriends() {
  const box = document.getElementById('fr-list');
  if (!box) return;
  const { data, error } = await db.rpc('my_friendships');
  if (!document.getElementById('fr-list')) return;
  if (error) { box.innerHTML = `<div class="msg error">No he podido cargar tus amigos. ${esc(friendlyError(error))}${esc(socialSqlHint)}</div>`; return; }
  const rows = data || [];
  const incoming = rows.filter((r) => r.status === 'pending' && r.incoming);
  const sent = rows.filter((r) => r.status === 'pending' && !r.incoming);
  const friends = rows.filter((r) => r.status === 'accepted');
  const row = (r, extra, cls) => `<div class="list-row ${cls || ''}" data-id="${esc(r.id)}">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name || 'Sin nombre')}</strong>${extra}</div></div>`;
  box.innerHTML = `
    ${incoming.length ? `<section><h2 class="sec">Solicitudes recibidas</h2><div class="list">${incoming.map((r) => `<div class="list-row" data-id="${esc(r.id)}">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name || 'Sin nombre')}</strong><span class="muted">Quiere ser tu amigo</span></div><div class="req-btns"><button type="button" class="chip on" data-act="accept">Aceptar</button><button type="button" class="chip" data-act="decline">Rechazar</button></div></div>`).join('')}</div></section>` : ''}
    <section><h2 class="sec">Mis amigos${friends.length ? ' · ' + friends.length : ''}</h2>
      ${friends.length ? `<div class="list">${friends.map((r) => `<div class="list-row friend-row" data-id="${esc(r.id)}" role="button" tabindex="0">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name || 'Sin nombre')}</strong><span class="muted">Comparar y ver rangos</span></div><span class="chev">${ICONS.chevron}</span></div>`).join('')}</div>`
        : '<div class="empty"><strong>Aún no tienes amigos</strong><p class="muted">Comparte tu código o escribe el de un amigo arriba. Cuando acepte, podréis comparar rangos y marcas.</p></div>'}
    </section>
    ${sent.length ? `<section><h2 class="sec">Solicitudes enviadas</h2><div class="list">${sent.map((r) => `<div class="list-row" data-id="${esc(r.id)}">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name || 'Sin nombre')}</strong><span class="muted">Esperando respuesta</span></div><button type="button" class="chip" data-act="cancel">Cancelar</button></div>`).join('')}</div></section>` : ''}`;
  box.onclick = async (event) => {
    const btn = event.target.closest('[data-act]');
    const rowEl = event.target.closest('[data-id]');
    if (!rowEl) return;
    const id = rowEl.dataset.id;
    if (btn) {
      btn.disabled = true;
      const act = btn.dataset.act;
      const res = act === 'accept' ? await db.rpc('respond_friend_request', { p_id: id, p_accept: true })
        : act === 'decline' ? await db.rpc('respond_friend_request', { p_id: id, p_accept: false })
          : await db.rpc('remove_friendship', { p_id: id });
      if (res.error) { btn.disabled = false; return showMessage('add-msg', friendlyError(res.error)); }
      return loadFriends();
    }
    const fr = friends.find((r) => r.id === id);
    if (fr && rowEl.classList.contains('friend-row')) renderFriend(fr);
  };
  box.onkeydown = (event) => { if (event.key === 'Enter') { const el = event.target.closest('.friend-row'); const fr = el && friends.find((r) => r.id === el.dataset.id); if (fr) renderFriend(fr); } };
}

function ranksFromRows(rows, sex) {
  const factor = sex === 'mujer' ? FEMALE_FACTOR : 1;
  const best = {};
  (rows || []).forEach((r) => {
    if (r.ratio === null || r.ratio === undefined || r.record_type !== 'kg_reps') return;
    rankGroupsOf({ muscle_group: r.muscle_group, source_id: r.source_id }).forEach((g) => {
      if (ELITE[g] && (!best[g] || Number(r.ratio) > best[g])) best[g] = Number(r.ratio);
    });
  });
  const out = {};
  Object.keys(ELITE).forEach((g) => {
    if (!best[g]) { out[g] = { level: -1, frac: null, progress: 0 }; return; }
    const frac = best[g] / (ELITE[g] * factor);
    const level = levelFromFraction(frac);
    let progress = 1;
    if (level < 26) {
      const lo = fractionForLevel(level), hi = fractionForLevel(level + 1);
      progress = Math.max(0, Math.min(1, (frac - lo) / (hi - lo)));
    }
    out[g] = { level, frac, progress };
  });
  return out;
}

const fmtNum = (n) => String(Math.round(Number(n) * 100) / 100).replace('.', ',');
function markOf(r) {
  // { val, sub, text } para comparar marcas entre dos personas; null si no hay dato.
  const t = r.record_type;
  if (t === 'kg_reps') return r.max_weight > 0 ? { val: Number(r.max_weight), sub: Number(r.reps_at_max_weight || 0), text: fmtNum(r.max_weight) + ' kg' + (r.reps_at_max_weight ? ' × ' + r.reps_at_max_weight : '') } : null;
  if (t === 'tiempo') return r.max_seconds > 0 ? { val: Number(r.max_seconds), sub: 0, text: r.max_seconds + ' s' } : null;
  if (t === 'distancia') return r.max_weight > 0 ? { val: Number(r.max_weight), sub: 0, text: fmtNum(r.max_weight) + ' m' } : null;
  if (t === 'altura') return r.max_weight > 0 ? { val: Number(r.max_weight), sub: 0, text: fmtNum(r.max_weight) + ' cm' } : null;
  return r.max_reps > 0 ? { val: Number(r.max_reps), sub: 0, text: r.max_reps + ' reps' } : null;
}
const cmpMarks = (x, y) => (x.val !== y.val ? (x.val > y.val ? 1 : -1) : x.sub !== y.sub ? (x.sub > y.sub ? 1 : -1) : 0);

function friendRanksHtml(ranks, sex, name) {
  const ov = overallLevel(ranks);
  const hero = ov.level >= 0
    ? `<div class="hero rank-hero"><div class="hero-badge">${levelBadge(ov.level, 76)}</div><div><p class="eyebrow">Nivel general de ${esc(name)}</p><h2 class="hero-title">${esc(levelName(ov.level))}</h2><p class="muted">Media de ${ov.count} ${ov.count === 1 ? 'músculo' : 'músculos'} con datos</p></div></div>`
    : `<div class="empty"><strong>${esc(name)} aún no tiene nivel</strong><p class="muted">Cuando registre series con kilos y repeticiones aparecerá su rango.</p></div>`;
  const list = Object.keys(ELITE).map((g) => {
    const rk = ranks[g];
    if (rk.level < 0) return `<div class="rank-row"><div class="rank-badge rb-empty"></div><div class="rank-main"><div class="rank-top"><strong>${esc(g)}</strong><span class="muted">Sin datos</span></div><div class="progress"><div style="width:0"></div></div></div></div>`;
    const color = levelColor(rk.level);
    return `<div class="rank-row"><div class="rank-badge">${levelBadge(rk.level, 40)}</div><div class="rank-main"><div class="rank-top"><strong>${esc(g)}</strong><span style="color:${color}">${esc(levelName(rk.level))}</span></div><div class="progress"><div style="width:${Math.round(rk.progress * 100)}%;background:${color}"></div></div></div></div>`;
  }).join('');
  return `${hero}<div class="card fig-card">${figureSvg(ranks, sex)}</div><section><h2 class="sec">Por músculo</h2><div class="list">${list}</div></section>`;
}

function versusHtml(my, fr, myName, frName) {
  const mr = ranksFromRows(my.rows, my.sex), fr2 = ranksFromRows(fr.rows, fr.sex);
  const mo = overallLevel(mr), fo = overallLevel(fr2);
  let mw = 0, fw = 0;
  const muscleRows = Object.keys(ELITE).map((g) => {
    const a = mr[g], b = fr2[g];
    if (a.level < 0 && b.level < 0) return '';
    const w = a.level < 0 ? -1 : b.level < 0 ? 1 : a.level !== b.level ? (a.level > b.level ? 1 : -1) : a.frac === b.frac ? 0 : a.frac > b.frac ? 1 : -1;
    if (w > 0) mw++; else if (w < 0) fw++;
    const cell = (rk, win) => rk.level < 0 ? '<div class="vs-cell none">—</div>' : `<div class="vs-cell${win ? ' win' : ''}">${levelBadge(rk.level, 34)}<span style="color:${levelColor(rk.level)}">${esc(levelName(rk.level))}</span></div>`;
    return `<div class="vs-row">${cell(a, w > 0)}<strong class="vs-mid">${esc(g)}</strong>${cell(b, w < 0)}</div>`;
  }).join('');
  const frMap = {};
  (fr.rows || []).forEach((r) => { frMap[r.exercise_id] = r; });
  let mm = 0, fm = 0;
  const marks = [];
  (my.rows || []).forEach((r) => {
    const o = frMap[r.exercise_id];
    if (!o) return;
    const a = markOf(r), b = markOf(o);
    if (!a || !b) return;
    const c = cmpMarks(a, b);
    if (c > 0) mm++; else if (c < 0) fm++;
    marks.push({ name: r.name, a, b, c });
  });
  marks.sort((x, y) => x.name.localeCompare(y.name, 'es'));
  const markRow = (m) => `<div class="vs-row mk" data-n="${esc(m.name.toLowerCase())}"><div class="vs-cell${m.c > 0 ? ' win' : ''}"><strong>${esc(m.a.text)}</strong></div><span class="vs-mid">${esc(m.name)}</span><div class="vs-cell${m.c < 0 ? ' win' : ''}"><strong>${esc(m.b.text)}</strong></div></div>`;
  const overall = (o) => (o.level >= 0 ? `${levelBadge(o.level, 54)}<span style="color:${levelColor(o.level)}">${esc(levelName(o.level))}</span>` : '<span class="muted">Sin nivel</span>');
  return `
    <div class="card vs-hero">
      <div class="vs-side">${avatarHtml(myName, my.avatar_url, 'big')}<strong>Tú</strong>${overall(mo)}</div>
      <div class="vs-score"><p class="eyebrow">Músculos</p><div class="vs-num"><b class="${mw >= fw ? 'lead' : ''}">${mw}</b><i>–</i><b class="${fw > mw ? 'lead' : ''}">${fw}</b></div><p class="muted">Marcas ${mm} – ${fm}</p></div>
      <div class="vs-side">${avatarHtml(frName, fr.avatar_url, 'big')}<strong>${esc(frName)}</strong>${overall(fo)}</div>
    </div>
    <section><h2 class="sec">Rango por músculo</h2>${muscleRows ? `<div class="vs-table">${muscleRows}</div>` : '<p class="muted">Todavía no hay rangos que comparar.</p>'}</section>
    <section><h2 class="sec">Mejor marca por ejercicio</h2>
      ${marks.length ? `<input type="search" id="vs-q" placeholder="Buscar ejercicio…" aria-label="Buscar ejercicio"><div class="vs-table" id="vs-marks">${marks.map(markRow).join('')}</div>` : '<p class="muted">Aún no habéis hecho ningún ejercicio en común con marca registrada.</p>'}
    </section>
    <p class="muted">Gana quien tiene el nivel más alto en cada músculo o la mejor marca en cada ejercicio (más kilos; si empatan, más repeticiones).</p>`;
}

function friendMarksHtml(fr) {
  const items = (fr.rows || []).map((r) => ({ r, m: markOf(r) })).filter((x) => x.m).sort((a, b) => a.r.name.localeCompare(b.r.name, 'es'));
  if (!items.length) return '<div class="empty"><strong>Sin marcas todavía</strong></div>';
  return `<input type="search" id="mk-q" placeholder="Buscar ejercicio…" aria-label="Buscar ejercicio"><div class="list" id="mk-list">${items.map((x) => `<div class="list-row mk" data-n="${esc(x.r.name.toLowerCase())}"><div class="grow"><strong>${esc(x.r.name)}</strong><span class="muted">${esc(x.r.muscle_group || '')}</span></div><div class="rec">🏆 ${esc(x.m.text)}</div></div>`).join('')}</div>`;
}

async function renderFriend(f) {
  hideNav();
  root.innerHTML = `
    <div class="top"><h1>${esc(f.name || 'Amigo')}</h1><button type="button" class="back" id="back" aria-label="Volver">←</button></div>
    <div class="seg"><button type="button" class="on" data-v="vs">Versus</button><button type="button" data-v="ranks">Sus rangos</button><button type="button" data-v="marks">Sus marcas</button></div>
    <div id="fv" class="stack"><p class="muted">Cargando…</p></div>
    <button type="button" class="link" id="unfriend">Quitar amigo</button>`;
  document.getElementById('back').addEventListener('click', renderSocial);
  const un = document.getElementById('unfriend');
  let armed = null;
  un.addEventListener('click', async () => {
    if (!armed) { un.textContent = '¿Seguro? Pulsa otra vez para quitarlo'; armed = setTimeout(() => { armed = null; un.textContent = 'Quitar amigo'; }, 4000); return; }
    clearTimeout(armed);
    const { error } = await db.rpc('remove_friendship', { p_id: f.id });
    if (error) { un.textContent = 'No he podido: ' + friendlyError(error); return; }
    renderSocial();
  });
  const box = document.getElementById('fv');
  const [a, b] = await Promise.all([db.rpc('athlete_summary', { p_target: me.id }), db.rpc('athlete_summary', { p_target: f.other_id })]);
  if (!document.getElementById('fv')) return;
  if (a.error || b.error) { box.innerHTML = `<div class="msg error">No he podido cargar la comparación. ${esc(friendlyError(a.error || b.error))}${esc(socialSqlHint)}</div>`; return; }
  const my = a.data || { rows: [] }, fr = b.data || { rows: [] };
  const frName = fr.name || f.name || 'Tu amigo';
  const views = {
    vs: () => versusHtml(my, fr, me.name, frName),
    ranks: () => friendRanksHtml(ranksFromRows(fr.rows, fr.sex), fr.sex, frName),
    marks: () => friendMarksHtml(fr),
  };
  const show = (v) => {
    box.innerHTML = views[v]();
    const q = box.querySelector('#vs-q, #mk-q');
    if (q) q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); box.querySelectorAll('.mk').forEach((el) => { el.hidden = !!t && !el.dataset.n.includes(t); }); });
  };
  root.querySelector('.seg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-v]'); if (!btn) return;
    root.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === btn));
    show(btn.dataset.v);
  });
  show('vs');
}


// ---------- informe mensual en PDF ----------
const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function reportMonths(n) {
  const out = []; const d = new Date(); d.setDate(1);
  for (let i = 0; i < n; i++) {
    out.push({ value: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: MONTHS_ES[d.getMonth()] + ' ' + d.getFullYear() });
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}
async function loadJsPdf() {
  if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('No he podido cargar el generador de PDF. Comprueba tu conexión e inténtalo otra vez.'));
    document.head.appendChild(s);
  });
  return window.jspdf.jsPDF;
}
function svgToPng(svg, w, h, scale) {
  return new Promise((resolve, reject) => {
    const s = svg.replace(/<svg /, `<svg xmlns="http://www.w3.org/2000/svg" `).replace(/(<svg [^>]*?) width="[^"]*"/, '$1').replace(/(<svg [^>]*?) height="[^"]*"/, '$1').replace(/<svg /, `<svg width="${w}" height="${h}" `);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('No he podido dibujar el escudo o el muñeco.'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  });
}
const pdfTxt = (s) => String(s == null ? '' : s).replace(/[^\x20-\xFF]/g, '').trim();
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

async function gatherReport(studentId, ym) {
  const [y, m] = ym.split('-').map(Number);
  const start = ym + '-01';
  const last = new Date(y, m, 0).getDate();
  const end = ym + '-' + String(last).padStart(2, '0');
  let prof = me && me.id === studentId ? me : null;
  if (!prof) {
    const r = await db.from('profiles').select('id, name, sex, body_weight').eq('id', studentId).maybeSingle();
    if (r.error) throw r.error;
    prof = r.data || {};
  }
  const logs = await fetchAllLogs(studentId);
  const inP = logs.filter((l) => l.performed_on >= start && l.performed_on <= end);
  const dates = [...new Set(inP.map((l) => l.performed_on))].sort();
  let vol = 0;
  inP.forEach((l) => { const t = l.plan_exercises.exercises.record_type; if (t === 'kg_reps' && l.weight > 0 && l.reps > 0) vol += l.weight * l.reps; });
  let sessions = [];
  try {
    const sr = await db.from('workout_sessions').select('performed_on, duration_seconds').eq('student_id', studentId).gte('performed_on', start).lte('performed_on', end);
    if (!sr.error) sessions = sr.data || [];
  } catch (e) { /* sin sesiones */ }
  const allDates = [...new Set(logs.map((l) => l.performed_on))].filter((d) => d <= end);
  const today = localDate();
  const st = computeStreak(allDates, end < today ? end : today);
  const bw = Number(prof.body_weight) || 0;
  const ranksNow = computeRanks(logs.filter((l) => l.performed_on <= end), bw, prof.sex);
  const ranksPrev = computeRanks(logs.filter((l) => l.performed_on < start), bw, prof.sex);
  // récords del mes (más kilos que nunca antes de ese mes)
  const bestBefore = {}, bestIn = {};
  logs.forEach((l) => {
    const ex = l.plan_exercises.exercises;
    if (ex.record_type !== 'kg_reps' || !(l.weight > 0)) return;
    if (l.performed_on < start) bestBefore[ex.id] = Math.max(bestBefore[ex.id] || 0, l.weight);
    else if (l.performed_on <= end) bestIn[ex.id] = Math.max(bestIn[ex.id] || 0, l.weight);
  });
  const names = {}; logs.forEach((l) => { names[l.plan_exercises.exercises.id] = l.plan_exercises.exercises.name; });
  const prs = Object.keys(bestIn).filter((id) => bestBefore[id] && bestIn[id] > bestBefore[id]).map((id) => ({ name: names[id], before: bestBefore[id], now: bestIn[id] })).sort((p, q) => (q.now - q.before) / q.before - (p.now - p.before) / p.before);
  const cnt = {}; inP.forEach((l) => { const n = l.plan_exercises.exercises.name; cnt[n] = (cnt[n] || 0) + 1; });
  const top = Object.entries(cnt).sort((p, q) => q[1] - p[1]).slice(0, 6);
  return { prof, ym, y, m, last, dates, sets: inP.length, vol, sessions, st, ranksNow, ranksPrev, prs, top };
}

async function buildReportPdf(studentId, studentName, ym) {
  const [JsPDF, R] = await Promise.all([loadJsPdf(), gatherReport(studentId, ym)]);
  const name = pdfTxt(R.prof.name || studentName || 'Alumno');
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14, INK = '#0A0D12', LIME = '#C8FF3D', GREY = '#5B6575';
  let y = 0;
  const monthLabel = MONTHS_ES[R.m - 1] + ' ' + R.y;
  const header = (small) => {
    doc.setFillColor(INK); doc.rect(0, 0, W, small ? 16 : 40, 'F');
    doc.setFillColor(LIME); doc.rect(0, small ? 16 : 40, W, 1.4, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(LIME);
    if (small) { doc.setFontSize(9); doc.text('INFORME MENSUAL · ' + pdfTxt(name).toUpperCase() + ' · ' + monthLabel.toUpperCase(), M, 10); return; }
    doc.setFontSize(9); doc.text('INFORME MENSUAL DE ENTRENO', M, 13);
    doc.setTextColor('#FFFFFF'); doc.setFontSize(25); doc.text(name, M, 26);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor('#B8C0CF'); doc.text(monthLabel, M, 34);
  };
  const ensure = (h) => { if (y + h > 282) { doc.addPage(); header(true); y = 26; } };
  const title = (t) => { ensure(14); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(INK); doc.text(t, M, y); doc.setFillColor(LIME); doc.rect(M, y + 1.6, 12, 1, 'F'); y += 8; };
  header(false); y = 52;

  // cifras
  const fmt = (n, d) => String(Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).replace('.', ',');
  const avgDur = R.sessions.length ? R.sessions.reduce((s, x) => s + x.duration_seconds, 0) / R.sessions.length : 0;
  const stats = [
    [String(R.dates.length), 'días entrenados'],
    [String(R.sets), 'series registradas'],
    [R.vol >= 1000 ? fmt(R.vol / 1000, 1) + ' t' : fmt(R.vol, 0) + ' kg', 'volumen total'],
    [avgDur ? Math.round(avgDur / 60) + ' min' : String(R.st.current), avgDur ? 'duración media' : 'racha (días)'],
  ];
  const bw4 = (W - 2 * M - 9) / 4;
  stats.forEach((s, i) => {
    const x = M + i * (bw4 + 3);
    doc.setFillColor('#F1F4F9'); doc.roundedRect(x, y, bw4, 22, 3, 3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(INK); doc.text(pdfTxt(s[0]), x + bw4 / 2, y + 11, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(GREY); doc.text(s[1], x + bw4 / 2, y + 17.5, { align: 'center' });
  });
  y += 30;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(GREY);
  doc.text(`Racha actual: ${R.st.current} ${R.st.current === 1 ? 'día' : 'días'}  ·  Mejor racha: ${R.st.best} ${R.st.best === 1 ? 'día' : 'días'}`, M, y); y += 10;

  // nivel + muñeco
  title('Nivel y rangos por músculo');
  const ov = overallLevel(R.ranksNow);
  const ovPrev = overallLevel(R.ranksPrev);
  const figTop = y;
  const groups = Object.keys(ELITE);
  if (ov.level >= 0) {
    const png = await svgToPng(levelBadge(ov.level, 80), 20, 23.3, 6);
    doc.addImage(png, 'PNG', M, y - 2, 18, 21);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...hexRgb(levelColor(ov.level)).map((v) => Math.round(v * 0.72)));
    doc.text(levelName(ov.level), M + 22, y + 6);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(GREY);
    const diff = ovPrev.level >= 0 && ov.level > ovPrev.level ? `Sube desde ${levelName(ovPrev.level)} respecto al mes anterior` : `Media de ${ov.count} músculos con datos`;
    doc.text(pdfTxt(diff), M + 22, y + 12);
    y += 24;
  } else { doc.setFontSize(10); doc.setTextColor(GREY); doc.text('Todavía no hay series con kilos y repeticiones para calcular el nivel.', M, y + 4); y += 10; }
  const tableTop = y;
  for (const g of groups) {
    const rk = R.ranksNow[g]; const pv = R.ranksPrev[g];
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(INK); doc.text(pdfTxt(g), M, y + 4);
    if (rk.level >= 0) {
      const png = await svgToPng(levelBadge(rk.level, 40), 6.4, 7.5, 8);
      doc.addImage(png, 'PNG', M + 52, y - 0.6, 5.4, 6.3);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...hexRgb(levelColor(rk.level)).map((v) => Math.round(v * 0.72))); doc.text(levelName(rk.level), M + 59, y + 4);
      if (pv.level >= 0 && rk.level > pv.level) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#2E8B3D'); doc.text('sube de ' + levelName(pv.level), M + 82, y + 4); }
      else if (pv.level < 0) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#2E8B3D'); doc.text('nuevo', M + 82, y + 4); }
    } else { doc.setFont('helvetica', 'normal'); doc.setTextColor('#9AA1AD'); doc.text('sin datos', M + 59, y + 4); }
    doc.setDrawColor('#E3E7EE'); doc.setLineWidth(0.2); doc.line(M, y + 6.2, M + 112, y + 6.2);
    y += 6.6;
  }
  try {
    const fig = figureSvg(R.ranksNow, R.prof.sex).match(/<svg[\s\S]*?<\/svg>/)[0];
    const vb = fig.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const fw = 70, fh = fw * Number(vb[2]) / Number(vb[1]);
    doc.addImage(await svgToPng(fig, fw, fh, 6), 'PNG', W - M - fw, figTop + 2, fw, fh);
    doc.setFontSize(7.5); doc.setTextColor(GREY); doc.text('Delante', W - M - fw * 0.75, figTop + fh + 6, { align: 'center' }); doc.text('Detrás', W - M - fw * 0.25, figTop + fh + 6, { align: 'center' });
  } catch (e) { /* sin muñeco */ }
  y = Math.max(y, tableTop) + 8;

  // récords
  title('Récords del mes');
  doc.setFontSize(10);
  if (!R.prs.length) { doc.setFont('helvetica', 'normal'); doc.setTextColor(GREY); doc.text('Este mes no hay récords de peso nuevos. ¡A por el siguiente!', M, y); y += 9; }
  R.prs.slice(0, 10).forEach((p) => {
    ensure(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(INK); doc.text(pdfTxt(p.name).slice(0, 52), M, y);
    doc.setFont('helvetica', 'bold'); doc.setTextColor('#2E8B3D'); doc.text(`${fmt(p.before, 2)} kg  >  ${fmt(p.now, 2)} kg`, W - M, y, { align: 'right' });
    y += 6.5;
  });
  y += 4;

  // más trabajados
  if (R.top.length) {
    ensure(16 + R.top.length * 7);
    title('Ejercicios más trabajados');
    const mx = R.top[0][1];
    R.top.forEach(([n, c]) => {
      ensure(8); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(INK); doc.text(pdfTxt(n).slice(0, 44), M, y);
      doc.setFillColor('#E8ECF3'); doc.roundedRect(M + 86, y - 3.4, 70, 4.2, 1.5, 1.5, 'F');
      doc.setFillColor(LIME); doc.roundedRect(M + 86, y - 3.4, Math.max(3, 70 * c / mx), 4.2, 1.5, 1.5, 'F');
      doc.setTextColor(GREY); doc.text(c + (c === 1 ? ' serie' : ' series'), W - M, y, { align: 'right' });
      y += 7;
    });
    y += 4;
  }

  // calendario del mes
  ensure(64); title('Constancia');
  const cw = (W - 2 * M) / 7;
  ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((l, i) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(GREY); doc.text(l, M + i * cw + cw / 2, y, { align: 'center' }); });
  y += 5;
  const trained = new Set(R.dates);
  const first = (new Date(R.y, R.m - 1, 1).getDay() + 6) % 7;
  for (let d = 1; d <= R.last; d++) {
    const idx = first + d - 1; const col = idx % 7; const row = Math.floor(idx / 7);
    const cx = M + col * cw + cw / 2, cy = y + row * 9 + 3;
    const key = R.ym + '-' + String(d).padStart(2, '0');
    if (trained.has(key)) { doc.setFillColor(LIME); doc.circle(cx, cy, 3.6, 'F'); doc.setTextColor(INK); doc.setFont('helvetica', 'bold'); }
    else { doc.setTextColor('#9AA1AD'); doc.setFont('helvetica', 'normal'); }
    doc.setFontSize(9); doc.text(String(d), cx, cy + 1.2, { align: 'center' });
  }
  y += (Math.floor((first + R.last - 1) / 7) + 1) * 9 + 4;

  // pie
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#9AA1AD');
    doc.text('Generado el ' + new Date().toLocaleDateString('es-ES') + '  ·  Los niveles son estimaciones a partir de tus series.', M, 290);
    doc.text('Página ' + p + ' de ' + pages, W - M, 290, { align: 'right' });
  }
  const blob = doc.output('blob');
  const safe = (name || 'alumno').replace(/[^A-Za-zÀ-ÿ0-9 ._-]/g, '').trim().replace(/\s+/g, ' ') || 'alumno';
  return { blob, filename: 'Informe ' + safe + ' ' + ym + '.pdf', empty: !R.sets };
}

function openReportSheet(studentId, studentName) {
  closeSheet();
  const bg = document.createElement('div');
  bg.id = 'sheet'; bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button type="button" class="sheet-x" aria-label="Cerrar">✕</button>
    <h2 class="sheet-title">Informe mensual en PDF</h2>
    <p class="muted">${esc(studentName)} · resumen de entrenos, récords, rangos y constancia del mes.</p>
    <label>Mes<select id="rep-month">${reportMonths(8).map((o) => `<option value="${o.value}">${esc(o.label)}</option>`).join('')}</select></label>
    <div id="rep-msg" class="msg hidden"></div>
    <button type="button" class="primary big" id="rep-go">Generar informe</button>
    <div id="rep-out"></div></div>`;
  document.body.appendChild(bg);
  document.body.classList.add('sheet-open');
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('.sheet-x')) closeSheet(); });
  const go = bg.querySelector('#rep-go');
  let url = null;
  go.addEventListener('click', async () => {
    const out = bg.querySelector('#rep-out'); out.innerHTML = '';
    setBusy(go, true, 'Generando…');
    try {
      const res = await buildReportPdf(studentId, studentName, bg.querySelector('#rep-month').value);
      if (res.empty) { showMessage('rep-msg', 'No hay series registradas en ese mes. Elige otro mes.'); return; }
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(res.blob);
      out.innerHTML = `<div class="card rep-ready"><strong>Informe listo ✓</strong><p class="muted">${esc(res.filename)}</p>
        <button type="button" class="primary" id="rep-share">Compartir o guardar</button>
        <a class="secondary linkbtn" id="rep-open" href="${url}" target="_blank" rel="noopener">Abrir</a></div>`;
      out.querySelector('#rep-share').addEventListener('click', async () => {
        const file = new File([res.blob], res.filename, { type: 'application/pdf' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: res.filename }); return; }
        } catch (e) { if (e && e.name === 'AbortError') return; }
        const a = document.createElement('a'); a.href = url; a.download = res.filename; document.body.appendChild(a); a.click(); a.remove();
      });
    } catch (e) {
      showMessage('rep-msg', friendlyError(e));
    } finally { setBusy(go, false, 'Generar informe'); }
  });
}


// ---------- gimnasios: entrenador y director/a ----------
const gymSqlHint = ' (¿has ejecutado el archivo gimnasios.sql en Supabase?)';
const DIR_MSG = { nombre_corto: 'Escribe el nombre del gimnasio.', ya_director: 'Ya eres director/a de un gimnasio.', solo_entrenadores: 'Esta cuenta no puede crear un gimnasio.', ya_en_gimnasio: 'Ya perteneces a un gimnasio. Sal de él para crear uno propio.', tiene_alumnos: 'Esta cuenta ya tiene alumnos, así que no puede pasar a director/a. Crea una cuenta nueva de director/a.' };
const GYM_MSG = { no_existe: 'No encuentro ningún gimnasio con ese código. Revísalo.', solo_entrenadores: 'Solo los entrenadores pueden unirse a un gimnasio.' };
async function loadGymBox() {
  const box = document.getElementById('gym-box');
  if (!box) return;
  const { data, error } = await db.rpc('my_gym');
  if (!document.getElementById('gym-box') || error) return; // si aún no está instalado, no se muestra nada
  if (data) {
    box.innerHTML = `<div class="card"><p class="eyebrow">Mi gimnasio</p><strong class="gym-name">${esc(data.name)}</strong><p class="muted">La dirección del gimnasio ve cuántos días entrenan tus alumnos y sus récords. No ve sus series, sus pesos ni sus datos corporales.</p><button type="button" class="link" id="gym-leave">Salir del gimnasio</button></div>`;
    const lv = document.getElementById('gym-leave');
    let armed = null;
    lv.addEventListener('click', async () => {
      if (!armed) { lv.textContent = '¿Seguro? Pulsa otra vez para salir'; armed = setTimeout(() => { armed = null; lv.textContent = 'Salir del gimnasio'; }, 4000); return; }
      clearTimeout(armed);
      const r = await db.rpc('leave_gym');
      if (r.error) { lv.textContent = 'No he podido: ' + friendlyError(r.error); return; }
      loadGymBox();
    });
    return;
  }
  box.innerHTML = `<details class="card invite"><summary>Unirme a un gimnasio</summary>
    <p class="muted">Pídele a la dirección de tu gimnasio su código de 6 letras y escríbelo aquí.</p>
    <form id="gym-form" novalidate><input type="text" id="gym-code-in" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="Código del gimnasio"><div id="gym-msg" class="msg hidden"></div><button type="submit" class="primary" id="gym-go">Unirme</button></form></details>
    <div class="card" id="gym-create-card"><p class="eyebrow">¿Diriges un gimnasio?</p><p class="muted">Crea tu gimnasio y entra al panel de dirección. Verás cuántos alumnos tiene cada entrenador, cuántos días a la semana entrenan y cuántos planes envía cada uno (nunca el contenido). Solo para cuentas sin alumnos.</p>
    <form id="gym-create-form" novalidate><input type="text" id="gym-create-in" maxlength="60" autocomplete="off" placeholder="Nombre de tu gimnasio"><div id="gym-create-msg" class="msg hidden"></div><button type="submit" class="secondary" id="gym-create-go">Crear mi gimnasio</button></form></div>`;
  const doCreate = async (nm) => {
    const r = await db.rpc('create_gym_as_director', { p_name: nm });
    if (r.error) return friendlyError(r.error) + ' (¿has ejecutado director.sql en Supabase?)';
    if (r.data !== 'ok') return DIR_MSG[r.data] || 'No he podido crear el gimnasio.';
    try { localStorage.removeItem('pendingGym'); } catch (e) {}
    start();
    return null;
  };
  let pend = ''; try { pend = localStorage.getItem('pendingGym') || ''; } catch (e) {}
  if (pend) document.getElementById('gym-create-in').value = pend;
  document.getElementById('gym-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = document.getElementById('gym-create-in').value.trim();
    if (v.length < 2) return showMessage('gym-create-msg', 'Escribe el nombre del gimnasio.');
    const btn = document.getElementById('gym-create-go'); setBusy(btn, true, 'Creando…');
    const err = await doCreate(v);
    if (err) { setBusy(btn, false, 'Crear mi gimnasio'); showMessage('gym-create-msg', err); }
  });
  document.getElementById('gym-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = document.getElementById('gym-code-in').value.trim();
    if (v.length < 4) return showMessage('gym-msg', 'Escribe el código del gimnasio.');
    const btn = document.getElementById('gym-go'); setBusy(btn, true, 'Uniendo…');
    const r = await db.rpc('join_gym', { p_code: v });
    setBusy(btn, false, 'Unirme');
    if (r.error) return showMessage('gym-msg', friendlyError(r.error) + gymSqlHint);
    if (r.data !== 'ok') return showMessage('gym-msg', GYM_MSG[r.data] || 'No he podido unirte.');
    loadGymBox();
  });
}

function fmtWk(n) { return (Math.round(n * 10) / 10).toString().replace('.', ','); }
function directorMetrics(data, ym) {
  const [y, m] = ym.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const today = localDate();
  const isCur = ym === today.slice(0, 7);
  const elapsed = isCur ? Number(today.slice(8, 10)) : dim;
  const target = Math.max(1, Math.ceil(elapsed / 7 * 2));
  const refDay = isCur ? today : ym + '-' + String(dim).padStart(2, '0');
  const coaches = (data.coaches || []).map((c) => {
    const students = (c.students || []).map((s) => {
      const days = (s.dates || []).length;
      const idle = s.last ? dayNum(refDay) - dayNum(s.last) >= 7 : true;
      const perWeek = days / (elapsed / 7);
      return { ...s, days, perWeek, constant: days >= target, active: days > 0, idle };
    });
    const n = students.length;
    const sum = (f) => students.reduce((t, s) => t + f(s), 0);
    return { ...c, students, n, active: sum((s) => (s.active ? 1 : 0)), constant: sum((s) => (s.constant ? 1 : 0)), idle: sum((s) => (s.idle ? 1 : 0)), noPlan: sum((s) => (s.has_plan ? 0 : 1)),
      avg: n ? sum((s) => s.days) / n : 0, prs: sum((s) => Number(s.prs || 0)), pct: n ? Math.round(sum((s) => (s.constant ? 1 : 0)) / n * 100) : 0 };
  }).sort((p, q) => q.pct - p.pct || q.avg - p.avg);
  const all = coaches.flatMap((c) => c.students);
  const N = all.length;
  return { coaches, target, N, active: all.filter((s) => s.active).length, constant: all.filter((s) => s.constant).length, idle: all.filter((s) => s.idle).length,
    avg: N ? all.reduce((t, s) => t + s.days, 0) / N : 0, prs: all.reduce((t, s) => t + Number(s.prs || 0), 0),
    plans: coaches.reduce((t, c) => t + Number(c.plans_period || 0), 0), noPlan: all.filter((s) => !s.has_plan).length };
}

function riskOf(student, today) {
  const t = dayNum(today);
  const ago = (d) => t - dayNum(d);
  const dates = student.dates || [];
  const recent = dates.filter((d) => ago(d) >= 0 && ago(d) < 14).length;
  const base = dates.filter((d) => ago(d) >= 14 && ago(d) < 56).length;
  const baseWk = base / 6, recentWk = recent / 2;
  const lastAgo = student.last ? ago(student.last) : null;
  if (base === 0 && recent === 0) {
    if (!student.last && student.has_plan) return { level: 2, label: 'Aún no ha entrenado', detail: 'Tiene plan pero no ha registrado ningún entreno.', baseWk, recentWk, lastAgo };
    if (student.last && lastAgo >= 56) return { level: 3, label: 'Abandonó', detail: 'Hace ' + lastAgo + ' días que no entrena.', baseWk, recentWk, lastAgo };
    return null;
  }
  const drop = baseWk > 0 ? (baseWk - recentWk) / baseWk : 0;
  if (baseWk >= 0.5 && recent === 0) return { level: 3, label: 'Ha parado', detail: 'Entrenaba ' + fmtWk(baseWk) + ' días/semana y lleva ' + (lastAgo === null ? '2+ semanas' : lastAgo + ' días') + ' sin entrenar.', baseWk, recentWk, lastAgo };
  if (baseWk >= 1.5 && drop >= 0.6) return { level: 3, label: 'Cae mucho', detail: 'De ' + fmtWk(baseWk) + ' a ' + fmtWk(recentWk) + ' días/semana.', baseWk, recentWk, lastAgo };
  if (baseWk >= 1 && drop >= 0.4) return { level: 2, label: 'Se enfría', detail: 'De ' + fmtWk(baseWk) + ' a ' + fmtWk(recentWk) + ' días/semana.', baseWk, recentWk, lastAgo };
  return null;
}
function riskText(list) {
  return 'Socios en riesgo de abandono (' + list.length + ')\n\n' + list.map((r) => '• ' + r.name + ' (' + r.coach + '): ' + r.risk.label + '. ' + r.risk.detail).join('\n');
}
async function loadRiskPanel() {
  const box = document.getElementById('dir-risk');
  if (!box) return;
  box.innerHTML = '<p class="muted">Calculando riesgo de abandono…</p>';
  const today = localDate();
  const d0 = new Date(); d0.setDate(d0.getDate() - 56);
  const from = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
  const { data, error } = await db.rpc('director_overview', { p_from: from, p_to: today });
  if (!document.getElementById('dir-risk')) return;
  if (error || !data) { box.innerHTML = ''; return; }
  const all = [];
  let total = 0;
  (data.coaches || []).forEach((c) => (c.students || []).forEach((st) => {
    total += 1;
    const risk = riskOf(st, today);
    if (risk) all.push({ id: st.id, name: st.name || 'Sin nombre', avatar_url: st.avatar_url, coach: c.name || 'Entrenador', risk });
  }));
  all.sort((a, b) => b.risk.level - a.risk.level || (b.risk.baseWk - b.risk.recentWk) - (a.risk.baseWk - a.risk.recentWk));
  if (!total) { box.innerHTML = ''; return; }
  const high = all.filter((r) => r.risk.level === 3).length;
  box.innerHTML = `<section class="risk">
    <h2 class="sec">Socios en riesgo de abandono</h2>
    <div class="tiles"><div class="tile ${high ? 'warn' : 'good'}"><b>${all.length}<small>/${total}</small></b><span>En riesgo</span></div>
      <div class="tile"><b>${high}</b><span>Riesgo alto</span></div>
      <div class="tile"><b>${total ? Math.round((1 - all.length / total) * 100) : 100}<small>%</small></b><span>Estables</span></div></div>
    <p class="muted">Compara los últimos 14 días con las 6 semanas anteriores. Es una señal para llamar o escribir al socio antes de que se dé de baja.</p>
    ${all.length ? `<div class="list">${all.slice(0, 12).map((r) => `<div class="list-row">${avatarHtml(r.name, r.avatar_url)}<div class="grow"><strong>${esc(r.name)}</strong><span class="muted">${esc(r.coach)} · ${esc(r.risk.detail)}</span></div><span class="pill risk-${r.risk.level}">${esc(r.risk.label)}</span></div>`).join('')}</div>
      ${all.length > 12 ? `<p class="muted">Y ${all.length - 12} más en la lista copiada.</p>` : ''}
      <button type="button" class="secondary" id="risk-copy">Copiar lista para enviar</button>` : '<div class="empty"><strong>Todo en orden</strong><p class="muted">Ningún socio muestra señales de abandono ahora mismo.</p></div>'}
  </section>`;
  const cp = document.getElementById('risk-copy');
  if (cp) cp.addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(riskText(all)); e.target.textContent = 'Copiada ✓'; } catch (err) { e.target.textContent = 'No he podido copiar'; } });
}

async function renderDirector(profile) {
  const body = document.getElementById('body');
  const months = reportMonths(7);
  body.innerHTML = `
    <div class="card code-card" id="gym-card"><p class="eyebrow">Tu gimnasio</p><strong class="gym-name" id="gym-name">…</strong>
      <p class="muted">Código para que los entrenadores se unan:</p><div class="code" id="gym-code">······</div>
      <button type="button" class="secondary" id="gym-copy">Copiar código</button></div>
    <div id="dir-risk" class="stack"></div>
    <label>Periodo<select id="dir-month">${months.map((o) => `<option value="${o.value}">${esc(o.label)}</option>`).join('')}</select></label>
    <div id="dir-msg" class="msg hidden"></div>
    <div id="dir-out" class="stack"><p class="muted">Cargando…</p></div>`;
  let current = null;
  const load = async () => {
    const ym = document.getElementById('dir-month').value;
    const out = document.getElementById('dir-out'); out.innerHTML = '<p class="muted">Cargando…</p>';
    const [y, m] = ym.split('-').map(Number);
    const to = ym + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0');
    const { data, error } = await db.rpc('director_overview', { p_from: ym + '-01', p_to: to });
    if (!document.getElementById('dir-out')) return;
    if (error) { out.innerHTML = `<div class="msg error">No he podido cargar el panel. ${esc(friendlyError(error))}${esc(gymSqlHint)}</div>`; return; }
    document.getElementById('gym-name').textContent = data.gym.name;
    document.getElementById('gym-code').textContent = data.gym.code;
    const M = directorMetrics(data, ym);
    current = { M, ym, name: data.gym.name };
    if (!M.coaches.length) { out.innerHTML = '<div class="empty"><strong>Aún no hay entrenadores</strong><p class="muted">Pásales el código de arriba. Lo escriben en su pantalla de inicio, en «Unirme a un gimnasio».</p></div>'; return; }
    const pctAll = M.N ? Math.round(M.constant / M.N * 100) : 0;
    out.innerHTML = `
      <div class="tiles four">
        <div class="tile"><b>${M.coaches.length}</b><span>Entrenadores</span></div>
        <div class="tile"><b>${M.N}</b><span>Alumnos</span></div>
        <div class="tile good"><b>${pctAll}<small>%</small></b><span>Constantes</span></div>
        <div class="tile"><b>${M.plans}</b><span>Planes enviados</span></div>
      </div>
      <p class="muted">Constante = al menos 2 días de entreno por semana (${M.target} ${M.target === 1 ? 'día' : 'días'} en este periodo). ${M.idle} ${M.idle === 1 ? 'alumno lleva' : 'alumnos llevan'} 7 días o más sin entrenar.</p>
      <section><h2 class="sec">Constancia por entrenador</h2>
        ${M.coaches.map((c) => `<details class="ex"><summary>${avatarHtml(c.name, c.avatar_url)}<span class="ex-name">${esc(c.name || 'Entrenador')}</span><span class="pill pct">${c.pct}%</span></summary>
          <div class="ex-body">
            <div class="mini-stats"><span><b>${c.n}</b> alumnos</span><span><b>${c.active}</b> activos</span><span><b>${fmtWk(c.n ? c.students.reduce((t, s) => t + s.perWeek, 0) / c.n : 0)}</b> días/semana de media</span><span><b>${c.plans_period || 0}</b> ${Number(c.plans_period) === 1 ? 'plan enviado' : 'planes enviados'} este periodo</span><span><b>${c.idle}</b> parados 7+ días</span>${c.noPlan ? `<span><b>${c.noPlan}</b> sin plan</span>` : ''}</div>
            <p class="muted">${c.last_plan ? 'Último plan enviado el ' + esc(shortDate(c.last_plan)) : 'Todavía no ha enviado ningún plan'}. Solo ves cuántos planes envía, no su contenido.</p>
            ${c.students.length ? `<div class="list">${[...c.students].sort((p, q) => q.days - p.days).map((s) => `<div class="list-row">${avatarHtml(s.name, s.avatar_url)}<div class="grow"><strong>${esc(s.name || 'Sin nombre')}</strong><span class="muted">${fmtWk(s.perWeek)} días/semana · ${s.last ? 'último entreno ' + esc(shortDate(s.last)) : 'aún sin entrenos'}${s.has_plan ? '' : ' · sin plan'}</span></div><span class="pill ${s.constant ? 'ok' : s.idle ? 'bad' : ''}">${s.days} ${s.days === 1 ? 'día' : 'días'}</span></div>`).join('')}</div>` : '<p class="muted">Todavía no tiene alumnos.</p>'}
          </div></details>`).join('')}
      </section>
      <button type="button" class="primary" id="dir-pdf">📄 Informe de constancia en PDF</button>
      <div id="dir-pdf-out"></div>`;
    document.getElementById('dir-pdf').addEventListener('click', async (e) => {
      const btn = e.currentTarget; setBusy(btn, true, 'Generando…');
      const o = document.getElementById('dir-pdf-out'); o.innerHTML = '';
      try {
        const res = await buildGymReportPdf(current);
        const url = URL.createObjectURL(res.blob);
        o.innerHTML = `<div class="card rep-ready"><strong>Informe listo ✓</strong><p class="muted">${esc(res.filename)}</p><button type="button" class="primary" id="g-share">Compartir o guardar</button><a class="secondary linkbtn" href="${url}" target="_blank" rel="noopener">Abrir</a></div>`;
        o.querySelector('#g-share').addEventListener('click', async () => {
          const file = new File([res.blob], res.filename, { type: 'application/pdf' });
          try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: res.filename }); return; } } catch (err) { if (err && err.name === 'AbortError') return; }
          const a = document.createElement('a'); a.href = url; a.download = res.filename; document.body.appendChild(a); a.click(); a.remove();
        });
      } catch (err) { showMessage('dir-msg', friendlyError(err)); } finally { setBusy(btn, false, '📄 Informe de constancia en PDF'); }
    });
  };
  document.getElementById('dir-month').addEventListener('change', load);
  loadRiskPanel();
  document.getElementById('gym-copy').addEventListener('click', async (e) => {
    const c = document.getElementById('gym-code').textContent;
    try { await navigator.clipboard.writeText(c); e.target.textContent = 'Copiado ✓'; } catch (err) { e.target.textContent = c; }
    setTimeout(() => { e.target.textContent = 'Copiar código'; }, 1600);
  });
  load();
}

async function buildGymReportPdf(cur) {
  const JsPDF = await loadJsPdf();
  const { M, ym, name } = cur;
  const [yy, mm] = ym.split('-').map(Number);
  const label = MONTHS_ES[mm - 1] + ' ' + yy;
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, MG = 14, INK = '#0A0D12', LIME = '#C8FF3D', GREY = '#5B6575';
  let y = 0;
  const header = (small) => {
    doc.setFillColor(INK); doc.rect(0, 0, W, small ? 16 : 38, 'F'); doc.setFillColor(LIME); doc.rect(0, small ? 16 : 38, W, 1.4, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(LIME);
    if (small) { doc.setFontSize(9); doc.text(('INFORME DE CONSTANCIA · ' + pdfTxt(name) + ' · ' + label).toUpperCase(), MG, 10); return; }
    doc.setFontSize(9); doc.text('INFORME DE CONSTANCIA', MG, 13);
    doc.setTextColor('#FFFFFF'); doc.setFontSize(23); doc.text(pdfTxt(name), MG, 25);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor('#B8C0CF'); doc.text(label, MG, 33);
  };
  const ensure = (h) => { if (y + h > 282) { doc.addPage(); header(true); y = 26; } };
  header(false); y = 50;
  const f1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  const pctAll = M.N ? Math.round(M.constant / M.N * 100) : 0;
  const tiles = [[String(M.coaches.length), 'entrenadores'], [String(M.N), 'alumnos'], [pctAll + '%', 'alumnos constantes'], [f1(M.avg), 'días por alumno']];
  const bw4 = (W - 2 * MG - 9) / 4;
  tiles.forEach((t, i) => { const x = MG + i * (bw4 + 3); doc.setFillColor('#F1F4F9'); doc.roundedRect(x, y, bw4, 22, 3, 3, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(INK); doc.text(t[0], x + bw4 / 2, y + 11, { align: 'center' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(GREY); doc.text(t[1], x + bw4 / 2, y + 17.5, { align: 'center' }); });
  y += 28;
  doc.setFontSize(9); doc.setTextColor(GREY);
  doc.text(doc.splitTextToSize(`Constante = al menos 2 días de entreno por semana (${M.target} ${M.target === 1 ? 'día' : 'días'} en este periodo). Parados = 7 días o más sin entrenar: ${M.idle}.`, W - 2 * MG), MG, y); y += 11;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(INK); doc.text('Constancia por entrenador', MG, y); doc.setFillColor(LIME); doc.rect(MG, y + 1.6, 12, 1, 'F'); y += 9;
  const cols = [['Entrenador', MG], ['Alumnos', 88], ['Activos', 108], ['Constantes', 128], ['Días/alumno', 152], ['Planes', 176]];
  doc.setFillColor('#F1F4F9'); doc.rect(MG, y - 4.5, W - 2 * MG, 7, 'F'); doc.setFontSize(8.5); doc.setTextColor(GREY);
  cols.forEach(([t, x]) => doc.text(t, x, y));
  y += 7;
  M.coaches.forEach((c) => {
    ensure(8); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(INK);
    doc.text(pdfTxt(c.name).slice(0, 34), MG, y); doc.text(String(c.n), 88, y); doc.text(String(c.active), 108, y);
    doc.setFont('helvetica', 'bold'); doc.text(c.pct + '%  (' + c.constant + ')', 128, y); doc.setFont('helvetica', 'normal');
    doc.text(f1(c.avg), 152, y); doc.text(String(c.plans_period || 0), 176, y);
    doc.setDrawColor('#E3E7EE'); doc.setLineWidth(0.2); doc.line(MG, y + 2.4, W - MG, y + 2.4); y += 7;
  });
  y += 6;
  M.coaches.forEach((c) => {
    ensure(20); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(INK); doc.text(pdfTxt(c.name) + '  ·  ' + c.pct + '% constantes', MG, y); y += 6;
    [...c.students].sort((p, q) => q.days - p.days).forEach((s) => {
      ensure(6.5); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(INK); doc.text(pdfTxt(s.name || 'Sin nombre').slice(0, 40), MG + 3, y);
      doc.setTextColor(GREY); doc.text(s.days + (s.days === 1 ? ' día' : ' días') + (s.constant ? '  ·  constante' : s.idle ? '  ·  parado' : ''), 100, y);
      doc.text(s.last ? 'último: ' + s.last.split('-').reverse().join('/') : 'sin entrenos', W - MG, y, { align: 'right' }); y += 5.4;
    });
    y += 4;
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor('#9AA1AD'); doc.text('Generado el ' + new Date().toLocaleDateString('es-ES') + '  ·  Solo incluye días de entreno y récords, no pesos ni datos corporales.', MG, 290); doc.text('Página ' + p + ' de ' + pages, W - MG, 290, { align: 'right' }); }
  const safe = (name || 'gimnasio').replace(/[^A-Za-zÀ-ÿ0-9 ._-]/g, '').trim() || 'gimnasio';
  return { blob: doc.output('blob'), filename: 'Constancia ' + safe + ' ' + ym + '.pdf' };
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
    <button type="button" class="secondary" id="r-report">📄 Informe mensual en PDF</button>
    <section><h2 class="sec">Carga y bienestar</h2><div id="r-traffic"><p class="muted">Cargando…</p></div></section>
    <button type="button" class="secondary" id="r-tests">Tests físicos</button>
    <section><h2 class="sec">Rangos</h2><div id="r-ranks" class="stack"><p class="muted">Cargando…</p></div></section>
    <section><h2 class="sec">Medidas y peso</h2><div id="r-meas"></div></section>
    <section><h2 class="sec">Evolución</h2><div id="r-prog"><p class="muted">Cargando…</p></div></section>
    <section><h2 class="sec">Entrenos y duración</h2><div id="r-sess"><p class="muted">Cargando…</p></div></section>
    <section><h2 class="sec">Comentar un entreno</h2><div id="r-cm"><p class="muted">Cargando…</p></div></section>
    <h2 class="sec" style="margin:0">Resultados por ejercicio</h2>
    <div id="r-list"><p class="muted">Cargando…</p></div>
    <section class="card"><h2 class="sec" style="margin-top:0">Gestión del alumno</h2>
      <p class="muted">Si dejas de entrenarlo, desvincúlalo. Dejarás de verlo en tu lista; él conserva su historial.</p>
      <div id="r-unmsg" class="msg hidden"></div>
      <button type="button" class="secondary" id="r-unlink">Dar de baja a este alumno</button>
    </section>`;
  document.getElementById('r-unlink').addEventListener('click', async () => {
    if (!confirm('¿Dar de baja a ' + studentName + '? Dejarás de ver sus entrenos y resultados.')) return;
    const { error } = await db.rpc('unlink_student', { p_student: studentId });
    if (error) return showMessage('r-unmsg', friendlyError(error) + ' (¿has ejecutado cuenta-y-alumnos.sql en Supabase?)');
    start();
  });
  document.getElementById('back').addEventListener('click', start);
  document.getElementById('r-report').addEventListener('click', () => openReportSheet(studentId, studentName));
  document.getElementById('r-tests').addEventListener('click', () => renderTests(studentId, studentName, () => renderResults(studentId, studentName)));
  fillTrafficBox(document.getElementById('r-traffic'), studentId).catch(() => { const b = document.getElementById('r-traffic'); if (b) b.innerHTML = ''; });
  loadMeasures('r-meas', studentId, false);
  fillCommentBox(document.getElementById('r-cm'), studentId);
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
  const stuRes = await db.from('student_notes').select('plan_exercise_id, body, created_at').eq('student_id', studentId).in('plan_exercise_id', ids).order('created_at', { ascending: false });
  const stuBy = {};
  (stuRes.data || []).forEach((n) => { (stuBy[n.plan_exercise_id] = stuBy[n.plan_exercise_id] || []).push(n); });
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
            ${(stuBy[e.id] || []).slice(0, 3).map((n) => `<p class="note-line stu-note"><strong>${esc(studentName.split(' ')[0])}:</strong> ${esc(n.body)} <span class="muted">${esc(shortDate(String(n.created_at).slice(0, 10)))}</span></p>`).join('')}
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

let recoveryPending = RECOVERY_LINK;
async function start() {
  const { data } = await db.auth.getSession();
  if (recoveryPending && data.session) { recoveryPending = false; return renderNewPassword(); }
  recoveryPending = false;
  if (data.session) await renderHome(data.session.user);
  else {
    renderAuth(INVITE_CODE && !localStorage.getItem('inviteSeen') ? 'register' : 'login');
    try { if (INVITE_CODE) localStorage.setItem('inviteSeen', '1'); } catch (e) { /* nada */ }
    if (LINK_ERROR) { showMessage('msg', 'Ese enlace ha caducado o ya se usó. Pulsa "¿Has olvidado tu contraseña?" para pedir otro.'); try { history.replaceState(null, '', location.pathname); } catch (e) { /* nada */ } }
  }
}

start();
