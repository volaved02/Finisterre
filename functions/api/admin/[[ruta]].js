// PRIVADO: todo lo de aquí, salvo "entrar", exige haber iniciado sesión.
// La clave vive en Cloudflare como secreto ADMIN_CLAVE; no está en este repositorio.
import { CABANAS, base, json } from '../../_lib/comun.js';

const DIAS = 30, enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function firma(texto, clave) {
  const k = await crypto.subtle.importKey('raw', enc.encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(texto)));
}
// Compara firmas de igual largo sin revelar en qué letra difieren
function iguales(a, b) { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; }
const galleta = (v, seg) => ({ 'set-cookie': `sesion=${v}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${seg}` });

async function conSesion(request, clave) {
  const m = /(?:^|;\s*)sesion=(\d+)\.([0-9a-f]{64})/.exec(request.headers.get('cookie') || '');
  return !!m && +m[1] > Date.now() && iguales(m[2], await firma('sesion:' + m[1], clave));
}

async function entrar(request, db, clave, cuerpo) {
  const ip = request.headers.get('cf-connecting-ip') || 'local', ahora = Date.now();
  const f = await db.prepare('SELECT fallos, hasta FROM intentos WHERE ip = ?').bind(ip).first();
  const vigente = f && f.hasta > ahora;
  if (vigente && f.fallos >= 5) return json({ error: 'Demasiados intentos. Espera 15 minutos y prueba de nuevo.' }, 429);
  const dada = typeof cuerpo.clave === 'string' ? cuerpo.clave.slice(0, 200) : '';
  if (!iguales(await firma('clave:' + dada, clave), await firma('clave:' + clave, clave))) {
    await db.prepare('INSERT INTO intentos (ip, fallos, hasta) VALUES (?1, 1, ?2) ON CONFLICT(ip) DO UPDATE SET fallos = CASE WHEN hasta > ?3 THEN fallos + 1 ELSE 1 END, hasta = ?2').bind(ip, ahora + 15 * 60e3, ahora).run();
    return json({ error: 'La clave no es correcta.' }, 401);
  }
  await db.batch([db.prepare('DELETE FROM intentos WHERE ip = ? OR hasta < ?').bind(ip, ahora)]);
  const vence = ahora + DIAS * 864e5;
  return json({ ok: true }, 200, galleta(`${vence}.${await firma('sesion:' + vence, clave)}`, DIAS * 86400));
}

const fecha = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
function revisa(c) {
  if (!CABANAS.includes(c.cabana)) return 'Elige la cabaña.';
  if (!fecha(c.desde) || !fecha(c.hasta)) return 'Elige llegada y salida.';
  if (c.hasta <= c.desde) return 'La salida tiene que ser después de la llegada.';
  if (Date.parse(c.hasta) - Date.parse(c.desde) > 366 * 864e5) return 'El arriendo no puede durar más de un año.';
  return '';
}
const texto = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

async function guardar(db, c, id) {
  const mal = revisa(c);
  if (mal) return json({ error: mal }, 400);
  // Todo en una sola orden, para que dos personas no puedan tomar las mismas noches a la vez
  const v = [c.cabana, c.desde, c.hasta, texto(c.nombre, 80), texto(c.nota, 500), id || 0];
  const libre = 'NOT EXISTS (SELECT 1 FROM reservas r WHERE r.cabana = ?1 AND r.desde < ?3 AND r.hasta > ?2 AND r.id <> ?6)';
  const q = id
    ? `UPDATE reservas SET cabana = ?1, desde = ?2, hasta = ?3, nombre = ?4, nota = ?5 WHERE id = ?6 AND ${libre}`
    : `INSERT INTO reservas (cabana, desde, hasta, nombre, nota) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${libre}`;
  const r = await db.prepare(q).bind(...v).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'Esa cabaña ya tiene un arriendo en esas fechas.' }, 409);
}

export async function onRequest({ request, env, params }) {
  try {
    const [que, id] = params.ruta || [], met = request.method, clave = env.ADMIN_CLAVE;
    const db = await base(env);
    if (!db || !clave || clave.length < 12) return json({ error: 'sin configurar', base: !!db, clave: !!clave, corta: !!clave && clave.length < 12 }, 503);
    let cuerpo = {};
    if (met !== 'GET') {
      const o = request.headers.get('origin');
      if (o && o !== new URL(request.url).origin) return json({ error: 'Origen no permitido.' }, 403);
      if (!(request.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'Formato no permitido.' }, 415);
      try { cuerpo = await request.json(); } catch { return json({ error: 'Formato no permitido.' }, 400); }
      if (!cuerpo || typeof cuerpo !== 'object') return json({ error: 'Formato no permitido.' }, 400);
    }
    if (que === 'entrar' && met === 'POST') return entrar(request, db, clave, cuerpo);
    if (!(await conSesion(request, clave))) return json({ error: 'Inicia sesión.' }, 401);
    if (que === 'salir' && met === 'POST') return json({ ok: true }, 200, galleta('', 0));
    if (que === 'datos' && met === 'GET') {
      const desde = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
      const [r, a] = await db.batch([db.prepare('SELECT * FROM reservas WHERE hasta >= ? ORDER BY desde').bind(desde), db.prepare("SELECT valor FROM ajustes WHERE clave = 'alDia'")]);
      return json({ cabanas: CABANAS, reservas: r.results, alDia: a.results[0]?.valor === '1' });
    }
    if (que === 'reservas' && met === 'POST' && !id) return guardar(db, cuerpo);
    if (que === 'reservas' && /^\d+$/.test(id || '')) {
      if (met === 'PUT') return guardar(db, cuerpo, +id);
      if (met === 'DELETE') { await db.prepare('DELETE FROM reservas WHERE id = ?').bind(+id).run(); return json({ ok: true }); }
    }
    if (que === 'ajustes' && met === 'PUT') {
      await db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('alDia', ?1) ON CONFLICT(clave) DO UPDATE SET valor = ?1").bind(cuerpo.alDia ? '1' : '0').run();
      return json({ ok: true });
    }
    return json({ error: 'No existe.' }, 404);
  } catch { return json({ error: 'Algo falló. Intenta de nuevo.' }, 500); }
}
