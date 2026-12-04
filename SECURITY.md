# Seguridad y privacidad

Este repositorio es público. Nunca debe contener listados de afiliación, correos, teléfonos, respuestas individuales, consultas laborales, datos de salud, credenciales, tokens, cookies ni exportaciones sin depurar.

- Los secretos van en GitHub Actions Secrets o en el gestor del proveedor, nunca en JSON versionado.
- Los borradores del redactor permanecen solo en el dispositivo y se trasladan mediante un archivo descargado. No se envían a Google ni a GitHub al guardarlos.
- Solo se publican resultados agregados con umbrales que eviten identificar personas o grupos pequeños.
- No se habilita autenticación en el MVP. Asociar identidad con afiliación sindical exige una evaluación jurídica y técnica específica.
- Los formularios generales deben advertir que no se envíen categorías especiales de datos.
- Las incidencias publicadas deben eliminar nombres, imágenes identificables, ubicaciones innecesariamente precisas y metadatos.

Para comunicar una vulnerabilidad, usa un canal privado de GOFIOdesign; no abras un issue público con detalles explotables.

## Servidor de vista previa

`npm run dev` es una herramienta local, ligada a `127.0.0.1`. Rechaza rutas malformadas (400) y traversal o destinos fuera de la raíz real de `dist/` (404), incluidos enlaces simbólicos a archivos, carpetas e índices externos. Los enlaces cuyo destino permanece dentro de esa raíz están permitidos.

La carpeta `dist/`, su ubicación y sus ancestros deben estar bajo control de confianza y sin modificaciones mientras se sirven. La validación con `realpath` y la apertura posterior no son una operación atómica frente a un atacante local que sustituya carpetas durante una petición. `O_NOFOLLOW`, cuando está disponible, protege el último componente al abrirlo, pero no todos sus ancestros. Detén la vista previa antes de reconstruir o sustituir `dist/`. No uses este servidor como servicio de producción ni lo expongas mediante un proxy o túnel.

## Redacción y publicación

La redacción sin cuenta no necesita autenticación, ni servidor de borradores. El archivo autónomo funciona sin red; la versión alojada se puede instalar mediante un service worker limitado a sus archivos estáticos. No se cachean respuestas de autenticación ni del API editorial. El borrador local no está cifrado frente a otra persona que use el mismo perfil del navegador; descargar el ZIP no protege el contenido si después se comparte por un canal público.

La conexión editorial opcional necesita OAuth y secretos guardados solo en el alojamiento. Las sesiones están cifradas y autenticadas con AES-256-GCM, en cookies HttpOnly/Secure/SameSite=Lax, y duran ocho horas. Se validan origen, estado OAuth, cuenta autorizada, acceso de escritura y revisiones antes de publicar. Se admiten la cuenta responsable y una segunda cuenta. La lista del panel no sustituye los permisos del repositorio de GitHub.

El permiso OAuth `public_repo` no permite limitar el acceso únicamente a la carpeta de noticias y puede incluir otros repositorios públicos de la cuenta. No es un sistema de aislamiento entre redactores y administración de código. Usa cuentas y aplicaciones bajo control de la filial, revisa el consentimiento y revoca accesos cuando corresponda. Nunca pongas tokens en el editor, localStorage, archivos públicos ni paquetes de artículos.

Los paquetes importados son datos no confiables: se validan esquema, nombres, CRC, límites e imágenes raster. No se ejecuta HTML importado. Las extensiones de formato son propias y están documentadas en `docs/ARTICULO-PORTATIL.md`.

Publicar, configurar y retirar deja historial público. La retirada no borra el historial ni los archivos de imagen anteriores. El panel requiere confirmación antes de publicar y solo confirma la disponibilidad después del despliegue. El RSS prepara resúmenes enlazados, no autoriza a copiar íntegramente contenidos o imágenes de terceros.
