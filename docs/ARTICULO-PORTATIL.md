# Artículo portátil sindical, versión 1

El redactor y la web de cada filial son servicios separados. El redactor no necesita cuenta, no envía borradores y funciona sin conexión después de su instalación, o abriendo el archivo autónomo `redactor-offline.html`. El panel de la filial importa una copia, permite revisarla y publica solo cuando una persona autorizada lo solicita.

## Formatos

El formato recomendado para trasladar todo es un ZIP estándar. Contiene:

- `feed.json`: un [JSON Feed 1.1](https://www.jsonfeed.org/version/1.1/) con exactamente un artículo.
- `article.md`: una copia legible en Markdown UTF-8, con metadatos de cabecera.
- `media/featured.jpg` (o PNG/WebP): imagen destacada, si existe.
- `media/social.png`: tarjeta para compartir, generada localmente.
- `media/<identificador>.jpg`: imágenes interiores añadidas al texto.
- `README.txt`: explicación del paquete.

JSON Feed y ZIP son estándares existentes. `_sindical.version: 1` es una **extensión propia documentada**, no un estándar universal. La cabecera de Markdown también es una convención del proyecto. El editor maneja un subconjunto sencillo de Markdown compatible con CommonMark: párrafos, subtítulos, negrita, cursiva, enlaces y listas. No implementa toda la especificación de CommonMark.

En `feed.json`, los campos estándar `id`, `title`, `summary`, `content_text`, `authors` y `tags` facilitan la lectura desde otras herramientas. `_sindical.article` conserva los campos `id`, `slug`, `title`, `summary`, `author`, `date`, `category`, `body` (Markdown), `tags`, `image`, `imageAlt`, `socialImage`, `sourceUrl`, `sourceName`, `attachments` y `status: draft`. `_sindical.assets` relaciona las imágenes con las rutas del ZIP. Los nombres de imágenes interiores son identificadores seguros, sin rutas ni directorios adicionales.

La descarga JSON usa el mismo esquema, con imágenes incorporadas en `_sindical.assets.embedded`. La descarga XML es un RSS 2.0 con título y resumen estándar y una extensión `sindical:package`, en el espacio de nombres `urn:sindical:article:1`, que contiene el JSON completo. El importador XML admite este formato; no pretende importar cualquier XML o RSS del mundo.

Markdown por sí solo conserva texto y metadatos, pero **no adjunta los archivos de imagen**. Las imágenes enlazadas a sitios externos tampoco se descargan ni se incluyen automáticamente en el ZIP. Para llevarlas sin conexión, hay que subir el archivo al redactor. Las fotos subidas se vuelven a dibujar para reducir tamaño y eliminar los metadatos originales de la imagen.

## Importación y límites

- Importar nunca publica. El estado se restablece a borrador y no se importan credenciales, permisos ni revisiones de GitHub.
- Si ya existe el identificador en el dispositivo, la importación crea otra copia para no sobrescribirlo.
- Se aceptan PNG, JPEG y WebP; no SVG ni HTML activo. Máximo veinte imágenes interiores.
- Cada imagen adjunta debe ocupar menos de 2 MB; ZIP completo de hasta 12 MB y treinta entradas. Se comprueban tamaños, nombres, CRC y rutas antes de usar los archivos.
- Se exporta ZIP sin compresión, compatible con herramientas habituales. El importador admite STORE y DEFLATE (este último requiere `DecompressionStream` en el navegador).
- La conexión de publicación limita la petición completa a 4 MB, por debajo del límite del alojamiento. Un paquete válido puede ser demasiado grande para publicar de una vez; el panel explicará que deben reducirse las imágenes.
- El importador no ejecuta HTML de los archivos. La vista previa escapa el contenido. No admite extensiones de esquema desconocidas.

## Privacidad y versiones

Los borradores viven en IndexedDB, en el navegador y dispositivo actuales. No están cifrados frente a alguien que use ese mismo perfil del navegador. Se pueden perder si se borran los datos del sitio, se usa navegación privada o se cambia el origen del redactor. Descargar el ZIP es la copia de seguridad y el mecanismo de traslado.

El redactor no requiere identificación ni incorpora analítica. Al abrir la versión alojada, el proveedor puede registrar la visita y la dirección IP; «sin cuenta» no significa navegación anónima frente al proveedor de Internet o alojamiento. El archivo autónomo no hace peticiones de red para redactar. La opción de leer una fuente RSS por dirección hace una petición HTTPS solo al pulsar el botón, sin cookies ni envío de los borradores. Importar un archivo RSS descargado no hace peticiones de red.

Publicar copia la versión validada y las imágenes al repositorio público de la filial. GitHub conserva el historial, incluso después de corregir o retirar la noticia. Los borradores locales no se envían a ese historial. El panel exige confirmar este aviso antes de publicar y solo anuncia «publicada» cuando el despliegue de Pages termina correctamente.

La retirada elimina la página del siguiente despliegue, no las versiones anteriores de GitHub, los archivos de imagen ya versionados ni las copias descargadas por otras personas.
