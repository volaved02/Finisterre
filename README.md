# Cabañas Finisterre

Sitio web de arriendo. La página es public/index.html y las fotos están en public/fotos.
Cada cambio en la rama main se publica solo en Cloudflare.

## Administrar fechas

La página privada es /admin. Los arriendos se guardan en una base D1 de Cloudflare.
En el proyecto de Pages hay que tener:

- Binding D1 con el nombre `DB`
- Secreto `ADMIN_CLAVE` (12 caracteres o más). Nunca se guarda en este repositorio.
