# Configuración y despliegue

## 1. Crear una instancia

Usa este repositorio como plantilla o copia la configuración a un repositorio nuevo. Cambia como mínimo `name`, `shortName`, `baseUrl`, enlaces, colores y fuentes RSS en `config/site.json`.

Los contenidos locales viven en `content/`. Cada noticia usa un `slug` único. El convenio se divide en capítulos y artículos con identificadores estables; esos identificadores forman las anclas compartibles.

Los artículos Markdown viven en `content/articles/`. Copia `TEMPLATE.md` o usa `/publicar/` para descargar un borrador. Solo los archivos con `status: published` aparecen en la web; `draft`, `review` y `archived` permanecen fuera de la compilación pública.

Para añadir una imagen, súbela a la carpeta compartida de Drive, comparte únicamente ese archivo como «cualquiera con el enlace» y pega el enlace en el publicador. El editor genera automáticamente el Markdown.

## 2. Aviso global urgente

Edita `content/urgent.json`. Un aviso activo necesita `starts` y `ends`; el navegador lo oculta fuera de ese intervalo. Usa nivel `informative`, `important` o `urgent`. Mantén un solo aviso global activo.

## 3. Google Forms y Sheets

1. Crea formularios separados para consultas, encuestas y borradores editoriales.
2. Restringe las hojas de respuestas al equipo autorizado.
3. Publica solo una hoja/vista depurada, sin correos, nombres, texto libre sensible ni identificadores.
4. Copia las URLs públicas de los formularios en `config/site.json`.
5. Exporta noticias validadas al esquema de `content/news.json` y abre una propuesta de cambio. No conectes respuestas crudas directamente a producción.

Flujo recomendado: `respuesta → hoja privada → revisión → exportación depurada → build → publicación`.

## 4. Fuentes externas

`config/site.json` declara las fuentes de Sindicalistas de Base e Ius Laboralistas. La compilación recoge únicamente título, resumen, fecha, URL canónica y fuente, y conserva el enlace al original. Si una fuente no responde, la compilación continúa y mantiene disponible el contenido local. Los datos generados no se versionan.

`content/feed-fallback.json` contiene una caché pública mínima para fuentes que bloquean GitHub Actions. Solo se usa cuando no se obtiene ningún elemento actual de esa fuente; no contiene el cuerpo de los artículos.

## 5. GitHub Pages

En Settings → Pages selecciona **GitHub Actions** como origen. Cada envío a `main` compila, valida y publica `dist/`. Configura un dominio propio solo después de actualizar `baseUrl`.

## 6. Verificación local

Ejecuta `npm run build`, `npm run check` y después `npm run dev`. Revisa móvil, enlaces, fechas del aviso, URLs oficiales y formularios antes de anunciar la web.

La vista previa escucha únicamente en `http://127.0.0.1:4173` (puedes cambiar el puerto con `PORT`). Admite rutas desde `/` y desde `/sindical-federado/`. GitHub Pages sirve los archivos estáticos de `dist/`; no ejecuta este servidor.

Ejecuta `npm test` para las pruebas HTTP de regresión de rutas, codificación y enlaces simbólicos. En Windows, las pruebas de enlaces a archivos requieren Developer Mode o permisos de creación de symlinks; si faltan, se omite ese caso. Las pruebas de junctions a carpetas siguen siendo obligatorias. CI ejecuta todos los casos en Linux con Node.js 20 y 22.
