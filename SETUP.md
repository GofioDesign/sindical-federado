# Instalar una web de filial

El uso diario es sencillo: redactar sin cuenta, importar un ZIP en el panel y publicar. La primera instalación la hace una persona de apoyo. No requiere Google ni una base de datos. El redactor funciona sin conectar ningún servicio de publicación.

## 1. Copiar y publicar la web gratuita en GitHub

1. Crea una copia pública con **Fork** desde GitHub. Si el repositorio está marcado como plantilla, también puedes usar **Use this template**.
2. En la copia, abre **Settings → Pages** y elige **GitHub Actions** como origen.
3. En **Actions**, activa los workflows si GitHub lo pide. Abre **Instalar o configurar una filial → Run workflow** en la rama `main`.
4. Escribe nombre, nombre corto y, opcionalmente, dirección y nombre de la fuente RSS del sindicato. Puedes mantener la web fuera de los buscadores durante las pruebas.
5. Ejecuta el workflow. Guarda los datos de configuración, compila, prueba y publica la web; su dirección se calcula a partir de tu cuenta y del nombre del repositorio. Los permisos de escritura del workflow deben estar permitidos en la cuenta. Las reglas de protección pueden impedir el guardado y requerir ayuda del administrador.
6. Abre la dirección de Pages y comprueba la identidad, los contenidos de ejemplo, enlaces y datos del convenio antes de anunciarla. El instalador conserva esos contenidos como muestra y no los convierte en hechos de tu filial.

El workflow de instalación compila y despliega en la misma ejecución: no depende de que un commit creado con `GITHUB_TOKEN` dispare otro workflow. El repositorio debe ser público para utilizar GitHub Pages con GitHub Free. Un dominio propio es opcional; requiere configurar `baseUrl`, `basePath` y los ajustes de Pages por separado.

## 2. Usar el redactor independiente

Abre `/redactar/`, sin cuenta ni contraseña. Una vez preparado, puedes instalarlo desde el navegador para usarlo offline. También puedes descargar `/redactar/redactor-offline.html`, un único archivo con todo el código y los estilos, y abrirlo en un navegador de escritorio sin servidor.

Los borradores se guardan exclusivamente en el dispositivo. Descarga el ZIP para conservar texto, datos e imágenes y trasladarlos a otra instalación. No se crea un repositorio privado ni se sincronizan borradores. La aplicación alojada necesita una primera visita con conexión; el archivo autónomo ya descargado no.

Consulta [Uso para redactar y publicar](docs/EDITORIAL-OPERACION.md) y [Formato del artículo portátil](docs/ARTICULO-PORTATIL.md).

## 3. Conectar la publicación sin Cloudflare (opcional, Netlify)

GitHub Pages sirve archivos estáticos y no ejecuta la conexión de acceso a GitHub. Se incluye un adaptador de Netlify Functions y `netlify.toml`. Es opcional: sin configurarlo, el redactor y las descargas siguen funcionando, y el panel indica que la publicación no está conectada.

La persona que instala realiza estos pasos una vez:

1. Crea un sitio en Netlify importando **tu copia** del repositorio. La configuración de compilación y funciones está incluida. Usa el plan adecuado; el gratuito está sujeto a sus cuotas y condiciones vigentes.
2. Elige la dirección definitiva del panel, por ejemplo `https://tu-panel.netlify.app`. Usa HTTPS.
3. Registra una OAuth App en tu cuenta de GitHub, con la URL del panel como página principal y `https://tu-panel.netlify.app/api/editorial/callback` como callback. Para una organización, su política puede requerir autorizar la aplicación.
4. Configura estas variables **secretas del servidor** en Netlify (no en el repositorio ni en un formulario del redactor):

| Variable | Contenido |
| --- | --- |
| `EDITOR_ORIGIN` | Origen HTTPS del panel, sin ruta: `https://tu-panel.netlify.app` |
| `PUBLIC_REPO` | Tu cuenta y repositorio: `cuenta/web-filial` |
| `EDITOR_OWNER` | Usuario de GitHub de la persona responsable |
| `GITHUB_CLIENT_ID` | Client ID de la OAuth App |
| `GITHUB_CLIENT_SECRET` | Client secret de la OAuth App |
| `SESSION_SECRET` | Secreto aleatorio de al menos 32 caracteres; generar uno distinto para cada instalación |

5. Despliega de nuevo el sitio. Abre `/api/editorial/health`: debe indicar `configured: true`. Esto solo comprueba la presencia y forma de la configuración, no sustituye la prueba de acceso real.
6. Abre `/publicar/`, pulsa **Entrar con GitHub** y autoriza la aplicación. La cuenta necesita escritura en el repositorio público. La aplicación solicita `public_repo`; no solicita acceso a repositorios privados. Ese permiso OAuth puede abarcar otros repositorios públicos accesibles por esa cuenta: revisa el consentimiento, conserva la aplicación bajo control de la filial y usa una cuenta dedicada si necesitas reducir esa exposición.
7. Guarda la configuración del panel. Esto registra su dirección pública para que el enlace de publicación de Pages dirija al panel conectado.
8. Si publica otra persona, concédele escritura en el repositorio y autoriza su nombre desde Configuración. El panel admite la cuenta responsable y una segunda cuenta. La baja se hace tanto en el panel como en los permisos de GitHub.

No se han creado cuentas de Netlify, OAuth Apps ni credenciales automáticamente. No se garantiza una instalación de publicación de un solo clic: esos pasos requieren que el titular de la cuenta autorice sus servicios. Después, las personas autorizadas no necesitan manejar archivos del repositorio para publicar.

Las sesiones se cifran y autentican en una cookie HttpOnly, Secure y SameSite=Lax, y caducan a las ocho horas. Los cambios requieren el origen exacto del panel. Se comprueba la lista de acceso y el permiso de escritura en cada petición. Cambiar `SESSION_SECRET` invalida todas las sesiones del panel; la revocación del permiso OAuth se hace en GitHub. No expongas las variables secretas a despliegues de contribuciones no confiables.

La publicación crea un commit atómico de texto e imágenes en la rama predeterminada del repositorio. Se rechazan cambios de versión concurrentes y se espera a la ejecución correcta de `pages.yml` antes de anunciar la publicación. Las reglas de ramas pueden bloquearla; no se desactivan automáticamente. Se recomienda separar las cuentas editoriales de la administración del código, pero el alcance OAuth y los permisos del repositorio no equivalen a permisos limitados solo a noticias.

## 4. RSS y contenidos públicos

Configura hasta diez fuentes en el panel. Las noticias se actualizan con cada compilación y mediante una ejecución programada aproximadamente cada seis horas. GitHub puede retrasar o desactivar ejecuciones por inactividad; no es una sincronización instantánea.

La republicación asistida prepara un resumen con enlace y procedencia, detecta duplicados por URL y requiere pulsar Publicar. Las imágenes de terceros no se copian sin intervención. La web produce RSS y JSON Feed con categorías, palabras clave y contenido para que otras secciones puedan suscribirse.

Los enlaces de contacto y encuestas son opcionales y no se conectan por defecto a Google. Esta versión no incorpora un servicio propio de formularios, afiliación ni datos sensibles.

## 5. Comprobar antes de usar

- Ejecuta `npm test`, `npm run build` y `npm run check` con Node 20 o superior.
- Para la vista previa local: `npm run dev`, en `http://127.0.0.1:4173`; el puerto se cambia con `PORT`. Sirve rutas desde `/` y `/sindical-federado/`.
- Prueba el redactor sin conexión, descarga un ZIP con imágenes e impórtalo desde otro navegador o dispositivo.
- Prueba la publicación con un artículo público no sensible, confirma el despliegue y después retíralo. Esa prueba deja historial público.
- Comprueba WhatsApp, correo, copiar enlace y vista móvil. La aplicación de correo o WhatsApp depende de la configuración del dispositivo; el sitio no envía mensajes solo.
- En Windows, los tests de symlinks a archivos requieren Developer Mode o permisos de creación; si faltan se omite ese caso. Los junctions son obligatorios; CI ejecuta todos los casos en Linux con Node 20/22.

Los artículos anteriores en `content/articles/` y `content/news.json` siguen funcionando. No se han migrado automáticamente al panel. Los cambios públicos se recuperan con el historial de GitHub; los borradores, con los ZIP guardados. Consulta [SECURITY.md](SECURITY.md).
