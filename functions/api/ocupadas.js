// PÚBLICO: solo entrega cabaña y fechas. Nunca nombres ni notas.
import { CABANAS, base, json } from '../_lib/comun.js';

export async function onRequestGet({ env }) {
  try {
    const db = await base(env);
    if (!db) return json({ error: 'sin configurar' }, 503);
    const ayer = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    const [r, a] = await db.batch([
      db.prepare('SELECT cabana, desde, hasta FROM reservas WHERE hasta >= ? ORDER BY desde').bind(ayer),
      db.prepare("SELECT valor FROM ajustes WHERE clave = 'alDia'"),
    ]);
    const ocupadas = Object.fromEntries(CABANAS.map(c => [c, []]));
    for (const x of r.results) ocupadas[x.cabana]?.push([x.desde, x.hasta]);
    return json({ alDia: a.results[0]?.valor === '1', ocupadas });
  } catch { return json({ error: 'no disponible' }, 500); }
}
