# Uso para redactar y publicar

## Preparar un artículo, sin cuenta

1. Abre «Redactar sin cuenta» y pulsa «Escribir noticia».
2. Escribe el título, el resumen y el texto. Elige un tema y, si ayudan, palabras clave.
3. Usa «Añadir foto» para imágenes interiores o «Imagen y firma» para la imagen destacada. Describe cada imagen.
4. Comprueba «Vista previa» y pulsa «Descargar artículo completo (ZIP)».
5. Guarda el ZIP en una carpeta conocida. Puedes enviarlo a quien publica o abrirlo en otro dispositivo.

El texto se guarda automáticamente en este dispositivo. El botón «Guardar borrador» lo confirma, pero no crea una copia en Internet. No dependas solo de ese guardado: descarga el ZIP antes de borrar los datos del navegador.

Para trabajar sin conexión, puedes instalar el redactor desde el navegador cuando indique que está preparado. También puedes pulsar «Descargar el redactor para usar sin conexión», guardar el HTML y abrirlo en un navegador de escritorio. En móviles, la opción recomendada es añadir la aplicación a la pantalla de inicio; la apertura de archivos HTML descargados depende del sistema. El HTML autónomo contiene todo el editor y no necesita un servidor local.

## Publicar en una filial

1. Abre el panel de publicación de tu filial.
2. Pulsa «Entrar con GitHub». Solo se admiten las cuentas autorizadas por la persona responsable y con acceso de escritura al repositorio.
3. Importa el ZIP. Aparecerá como un borrador local.
4. Revisa título, texto, imágenes, tema y fuente. Pulsa «Publicar» y lee el aviso del historial público.
5. Espera al mensaje «Tu noticia ya está publicada». Mientras tanto, no se confirma que el enlace esté disponible.
6. Usa WhatsApp, correo, copiar enlace o el menú de compartir del dispositivo. Esas aplicaciones las abre el navegador; tú eliges el destinatario y confirmas el envío. El sistema no accede a tus contactos ni envía mensajes automáticamente.

Si el despliegue falla, el cambio puede estar guardado en GitHub sin aparecer aún en la web. El panel lo indica y conserva el borrador local. Contacta con la persona que instaló la web; no publiques copias repetidas intentando arreglarlo.

## Corregir, retirar y recuperar

«Mis noticias» distingue borradores locales de las noticias publicadas por este panel. «Preparar corrección» conserva el identificador y la URL. «Retirar de la web» inicia otro despliegue. Los artículos antiguos de `content/news.json` y `content/articles/` se siguen publicando, pero su gestión desde este panel requiere una migración posterior; no se convierten ni se sobrescriben automáticamente.

Para recuperar una edición de trabajo, importa un ZIP o JSON anterior. Los cambios públicos también se pueden recuperar desde el historial de GitHub con ayuda de la persona responsable. No se ofrece todavía un navegador visual de todo ese historial.

## Noticias de otras fuentes

«Noticias del sindicato» muestra las fuentes configuradas. «Preparar publicación» crea un resumen con enlace al original; no publica automáticamente ni copia el artículo completo sin revisión. El panel detecta duplicados por URL entre sus publicaciones y los borradores del dispositivo.

La compilación actualiza las fuentes y el workflow de Pages también se ejecuta aproximadamente cada seis horas. Los horarios de GitHub Actions pueden retrasarse y se pueden desactivar por inactividad del repositorio. La web y la redacción local siguen disponibles aunque una fuente RSS falle.

## Configuración

La persona responsable puede cambiar nombre, descripción, logotipo, colores y fuentes, y autorizar una segunda cuenta. Ambas personas pueden publicar sin aprobación obligatoria. Los cambios de configuración y los nombres de las cuentas autorizadas quedan en el repositorio público.

Autorizar o retirar una cuenta en el panel no sustituye los permisos del repositorio: la persona responsable debe conceder o retirar también ese acceso en GitHub. Este paso de alta o baja es ocasional; redactar y publicar no requiere entrar al repositorio.

## Tomar una noticia RSS como base en el redactor

En el redactor sin cuenta, abre **Importar desde RSS**. Puedes pegar una dirección HTTPS y pulsar **Leer fuente**, o seleccionar un archivo RSS, Atom o JSON Feed descargado. Leer el archivo funciona sin conexión. No se hace ninguna consulta automática al abrir el editor.

La lectura por dirección depende de que la web de origen permita el acceso desde el navegador (CORS). Si lo bloquea, se explica cómo descargar la fuente e importarla como archivo. No se usa un proxy ni se envía el borrador al servicio de origen. La consulta puede dejar registro de la visita en ese servicio y deja de ser una operación offline.

Elige entre **Resumen y enlace al original** o **Texto completo, si lo incluye la fuente**, y pulsa **Preparar publicación** en la noticia elegida. Siempre se crea un borrador local con la fuente y el enlace; nunca se publica automáticamente. Si el RSS solo contiene un extracto, el redactor no obtiene el resto desde la página original. El HTML se convierte a texto, se descartan contenido activo e imágenes y se evitan enlaces duplicados. Revisa los permisos para republicar antes de usar textos completos.
