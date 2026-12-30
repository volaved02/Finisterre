// Funciones compartidas por la parte pública y la privada
export const CABANAS = ['Los Robles', 'Los Notros', 'El Arrayán'];

export const json = (datos, status = 200, extra = {}) =>
  new Response(JSON.stringify(datos), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });

let lista;
export async function base(env) {
  if (!env.DB) return null;
  // Crea las tablas la primera vez. Si falla, se vuelve a intentar en la próxima visita
  lista ??= env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS reservas (id INTEGER PRIMARY KEY AUTOINCREMENT, cabana TEXT NOT NULL, desde TEXT NOT NULL, hasta TEXT NOT NULL, nombre TEXT NOT NULL DEFAULT "", nota TEXT NOT NULL DEFAULT "")'.replaceAll('"', "'")),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS intentos (ip TEXT PRIMARY KEY, fallos INTEGER NOT NULL, hasta INTEGER NOT NULL)'),
  ]).catch(e => { lista = undefined; throw e; });
  await lista;
  return env.DB;
}
