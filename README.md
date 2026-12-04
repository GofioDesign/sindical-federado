# Sindical Federado

Motor web estático, configurable y replicable para comités de empresa y secciones sindicales. San Blas es la primera configuración de ejemplo.

Incluye noticias locales y federadas, buscador, seguimiento, calendario, convenio HTML, prevención por puestos, encuestas, avisos globales, enlaces de contacto, RSS, JSON Feed, sitemap y un editor orientado a personas no técnicas.

El redactor independiente en `/redactar/` funciona sin cuenta y permite trabajar offline, guardar borradores solo en el dispositivo y descargar un ZIP con el artículo y sus imágenes. También se genera un HTML autónomo descargable. El panel `/publicar/` importa esos archivos y publica mediante una conexión opcional a GitHub. No depende de Google ni de un servicio de IA.

Los artículos propios se guardan en `content/articles/*.md`. La página `/publicar/`, enlazada desde el pie del sitio, genera borradores Markdown con vista previa, imagen destacada, imágenes interiores y descarga.

## Inicio rápido

1. Instala Node.js 20 o superior.
2. Edita `config/site.json` y los JSON de `content/`.
3. Ejecuta `npm test`, `npm run build` y `npm run check`.
4. Publica `dist/` o activa GitHub Pages con GitHub Actions.

No hay dependencias de producción ni base de datos. Consulta [SETUP.md](SETUP.md), [ROADMAP.md](ROADMAP.md), [docs/MODELO-DE-DATOS.md](docs/MODELO-DE-DATOS.md), [docs/RESINDICALIZACION.md](docs/RESINDICALIZACION.md) y [SECURITY.md](SECURITY.md).

## Estado

Versión 0.5.2, con categorías base obligatorias, etiquetas libres y un contrato público de taxonomía para RSS y JSON Feed. La autenticación y cualquier tratamiento de afiliación sindical quedan fuera de esta fase.

Para instalar una filial sin editar archivos, consulta el workflow **Instalar o configurar una filial** en [SETUP.md](SETUP.md). La conexión editorial requiere configurar una OAuth App y las variables del servidor una vez. [Uso diario](docs/EDITORIAL-OPERACION.md) · [Formato portátil](docs/ARTICULO-PORTATIL.md).
