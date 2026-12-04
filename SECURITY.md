# Seguridad y privacidad

Este repositorio es público. Nunca debe contener listados de afiliación, correos, teléfonos, respuestas individuales, consultas laborales, datos de salud, credenciales, tokens, cookies ni exportaciones sin depurar.

- Los secretos van en GitHub Actions Secrets o en el gestor del proveedor, nunca en JSON versionado.
- Los datos de Forms/Sheets permanecen privados y con acceso mínimo.
- Solo se publican resultados agregados con umbrales que eviten identificar personas o grupos pequeños.
- No se habilita autenticación en el MVP. Asociar identidad con afiliación sindical exige una evaluación jurídica y técnica específica.
- Los formularios generales deben advertir que no se envíen categorías especiales de datos.
- Las incidencias publicadas deben eliminar nombres, imágenes identificables, ubicaciones innecesariamente precisas y metadatos.

Para comunicar una vulnerabilidad, usa un canal privado de GOFIOdesign; no abras un issue público con detalles explotables.

## Servidor de vista previa

`npm run dev` es una herramienta local, ligada a `127.0.0.1`. Rechaza rutas malformadas (400) y traversal o destinos fuera de la raíz real de `dist/` (404), incluidos enlaces simbólicos a archivos, carpetas e índices externos. Los enlaces cuyo destino permanece dentro de esa raíz están permitidos.

La carpeta `dist/`, su ubicación y sus ancestros deben estar bajo control de confianza y sin modificaciones mientras se sirven. La validación con `realpath` y la apertura posterior no son una operación atómica frente a un atacante local que sustituya carpetas durante una petición. `O_NOFOLLOW`, cuando está disponible, protege el último componente al abrirlo, pero no todos sus ancestros. Detén la vista previa antes de reconstruir o sustituir `dist/`. No uses este servidor como servicio de producción ni lo expongas mediante un proxy o túnel.
