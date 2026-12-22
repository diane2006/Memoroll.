# Memoroll

Álbum compartido por invitación. Se publica con foto, título, fecha, descripción y nombre opcional. Si no se escribe nombre, se muestra «Anónimo». No hay un máximo de publicaciones por persona en la aplicación; el almacenamiento del proveedor sí tiene sus propios límites. La clave de administración es distinta a la invitación.

## Probar sin instalar nada

Extrae el ZIP. Abre **VISTA_PREVIA.html** en Chrome o Edge. Agrega un recuerdo de prueba con una foto y fíjate en la sección «Recuerdos». En esta vista la clave de moderación es **demo**. Las publicaciones solo quedan en ese navegador, si permite almacenamiento para archivos locales. No se sincronizan. Si el visor de tu celular no ejecuta JavaScript, prueba en la computadora. La vista previa no se incluye en la carpeta de publicación.

## Activar el álbum compartido en Vercel

1. Crea un proyecto dedicado en **Supabase**. En SQL Editor, ejecuta `schema.sql`, `video-10mb.sql` y `video-preview.sql` en ese orden. No hagas pública la tabla. La tabla guarda los textos y las fotos comprimidas; la API del álbum es la única vía de entrada desde el sitio.
2. Importa este proyecto en Vercel desde un repositorio tuyo; el archivo `vercel.json` está en la raíz. La interfaz está en `public/` y la función de servidor en `api/`.
3. En las variables de entorno (solo servidor) agrega:
   - `SUPABASE_URL`: URL del proyecto Supabase.
   - `SUPABASE_SECRET_KEY`: clave **secret** de Supabase; nunca la pongas en HTML/JS público, un repositorio o una conversación. La clave legacy service_role es compatible, pero para un proyecto nuevo usa secret.
   - `MEMOROLL_INVITE`: clave aleatoria de al menos 32 caracteres, idealmente 48 hexadecimales.
   - `MEMOROLL_ADMIN`: otra clave aleatoria distinta de igual longitud. Usa un generador de contraseñas y guárdalas en privado.
4. Despliega o vuelve a desplegar con esas variables configuradas. Construye el enlace así: `https://TU-SITIO.vercel.app/#invite=TU_CLAVE_DE_INVITACION`. No incluyas nunca la clave de administración en ese enlace. Toda persona a quien reenvíen la invitación podrá ver y publicar. Para revocar un enlace, cambia la clave de invitación en Vercel y vuelve a desplegar.
5. Prueba en dos navegadores: publica un recuerdo sin nombre desde el primero y verifica que el segundo lo vea al tocar «Actualizar». Abre la URL sin invitación en una ventana privada y verifica que no dé acceso. Para moderar, abre la invitación, usa la clave de administración en «Administración» y elimina únicamente una publicación de prueba.

El álbum no es un servicio público ni una copia de seguridad. Aun con enlace, cualquiera con acceso puede guardar capturas o reenviarlas. No subas fotos que no tengas permiso de compartir. La aplicación convierte JPG/PNG/WebP a JPEG comprimido antes de subir las fotos. El proyecto no instala ningún servicio ni crea un despliegue por sí solo.

## Prueba de la API (opcional)

Con Node.js, `npm test` prueba el flujo con un servidor de memoria. `npm start` inicia esa misma demo y muestra un enlace de prueba; los datos se borran al apagarla. Esto no verifica un Supabase real; haz la prueba de dos navegadores indicada después de configurar Vercel.

Documentación: https://vercel.com/docs/functions y https://supabase.com/docs/guides/api/creating-routes

## Memoroll sin invitación

- La URL raíz es el álbum público: cualquiera puede publicar y ver el contenido nuevo, sin cuenta. La base de datos usa la tabla **memoroll_shared**, separada de **memoroll** (los recuerdos privados no se copian ni cambian).
- Los enlaces anteriores con `#invite=...` siguen abriendo el álbum privado en `/privado.html`. En `/admin.html` elige cuál de los dos moderar después de introducir la clave.
- Aplica `schema.sql`, `video-10mb.sql` y `video-preview.sql` en ese orden antes del despliegue. No es necesario cambiar las claves ni los valores de Vercel existentes.
- Fotos JPG/PNG/WebP hasta 12 MiB de origen, comprimidas en el navegador. Videos MP4 hasta 10 MiB; se recomienda H.264 para compatibilidad con celulares. La vista previa aparece dentro de la tarjeta y lee solo los rangos solicitados por el reproductor sin esperar a descargar el video completo. Los videos de más de 2 MiB se envían en partes y se publican únicamente al completar la carga; las cargas parciales vencen después de 15 minutos. La galería pública tiene un máximo global de 80 recuerdos guardados y 20 publicaciones en la última hora para acotar el uso de almacenamiento.
