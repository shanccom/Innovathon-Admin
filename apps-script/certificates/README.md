# Certificados: plantillas y despliegue

## Preferencia independiente del rol

La columna exacta **TIPO DE PLANTILLA** de organizadores guarda `Organizador` o
`Voluntario`. Se crea al guardar la primera selección si todavía no existe.
El selector **TIPO DE EMISIÓN** permite elegir incluso antes de activar la emisión.
El rol se muestra literalmente y nunca se modifica para guardar esta preferencia.

Los valores vacíos o no reconocidos aparecen como **Seleccionar tipo**: no se
infiere una plantilla a partir del rol. Es necesario elegir y guardar un tipo
antes de generar. La lectura devuelve la selección persistida al actualizar.
Los directores de área conservan su plantilla propia y no tienen selector;
los participantes mantienen su circuito de emisión.

Si una petición de generación incluye `templateType`, su valor debe ser una de
las identidades exactas `organizer`, `volunteer`, `area_director` o `participant`
y coincidir con el tipo persistido (o el tipo fijo asignado a directores y
participantes). Un valor inválido o distinto se rechaza con un error antes de
copiar, crear PDFs o modificar la hoja; se debe actualizar la vista y confirmar
la selección guardada. Si se omite este campo opcional, se usa el tipo guardado
o asignado, incluida la generación directa desde la hoja sin una lista de personas.

Cambiar el tipo no modifica el PDF, su enlace ni su estado. Para aplicar una
selección a un certificado ya generado, se debe usar **Regenerar** y emitirlo
nuevamente. La generación omite los estados `Generado` y `Emitido`.

## Una presentación, una diapositiva por plantilla

Configura **TEMPLATE_CERTIFICATES_ID** en Script Properties con el ID de una
única presentación de Google Slides. En las notas del orador de cada diapositiva
escribe una sola de estas líneas, sin comillas:

```text
TIPO DE PLANTILLA: Organizador
TIPO DE PLANTILLA: Voluntario
TIPO DE PLANTILLA: Director de área
TIPO DE PLANTILLA: Participante
```

Cada línea corresponde a una diapositiva diferente. También se aceptan etiquetas
anteriores exactas como `rol: organizador`, `rol: voluntario`,
`rol: director de área` y `rol: participante`, o el nombre de la plantilla solo
en una línea. No se realizan coincidencias parciales de roles. No repitas una
plantilla ni incluyas varias etiquetas en una misma diapositiva.

La generación valida todo el lote solicitado antes de copiar diapositivas,
crear PDFs o escribir estados. Si falta una plantilla o hay ambigüedad, devuelve
un error explícito; nunca elige silenciosamente la primera diapositiva.
La etiqueta explícita en las notas es obligatoria incluso para una presentación
de una sola diapositiva. Sin etiqueta, o con una etiqueta para otro tipo, se
rechaza la generación antes de copiar, crear PDFs o modificar la hoja.

Como compatibilidad de configuración, si `TEMPLATE_CERTIFICATES_ID` no está
definido se usan las propiedades anteriores `TEMPLATE_ORGANIZERS_ID` y
`TEMPLATE_PARTICIPANTS_ID`. Para trabajar con una sola presentación, configura
la propiedad nueva. Se mantienen `DRIVE_FOLDER_ID` y las propiedades
`ORGANIZERS_SPREADSHEET_ID`, `ORGANIZERS_SHEET_NAME`,
`PARTICIPANTS_SPREADSHEET_ID` y `PARTICIPANTS_SHEET_NAME`.

Ninguna plantilla recibe horas. Las etiquetas heredadas `{{HORAS}}` y
`{{HORAS_ACADEMICAS}}` se sustituyen por texto vacío, incluso si un cliente
anterior envía horas. Retira también cualquier texto fijo sobre horas de las
diapositivas: el script no reescribe el contenido estático de la presentación.

## Aplicar los cambios manualmente

1. Copia `Code.gs` al proyecto de Apps Script existente.
2. Configura la presentación y las notas indicadas arriba.
3. Publica una **nueva versión del despliegue web existente** para conservar la URL.
4. Verifica manualmente una selección, la actualización de la vista y una emisión
   de cada plantilla en un entorno de prueba autorizado.

Las pruebas locales simulan Sheets, Slides y Drive; no prueban un despliegue
activo. Este cambio no realiza despliegues ni modifica recursos remotos.
