# Contribuir al Custom 40k Builder

**Leer en otro idioma:** [English](CONTRIBUTING.md) · [Deutsch](CONTRIBUTING.de.md) · [Русский](CONTRIBUTING.ru.md) · [日本語](CONTRIBUTING.ja.md)

Gracias por ayudar a mejorar el builder. Esta guía cubre todo lo que necesitás saber para contribuir, ya sea corrigiendo datos, mejorando traducciones, enviando ilustraciones, reportando bugs o escribiendo código.

---

## Índice

1. [Inicio rápido](#inicio-rápido)
2. [Reportar problemas](#reportar-problemas)
3. [Correcciones de datos (sin código)](#correcciones-de-datos-sin-código)
4. [Traducciones](#traducciones)
5. [Contribuir con arte](#contribuir-con-arte)
6. [Contribuciones de código](#contribuciones-de-código)
7. [Checklist del Pull Request](#checklist-del-pull-request)

---

## Inicio rápido

```bash
git clone https://github.com/Rigzar/custom40k-builder.git
cd custom40k-builder
npm install
npm run build   # debe completarse sin errores
```

> **`scripts/` está en `.gitignore`**: guarda las herramientas de desarrollo del mantenedor. Un conjunto pequeño sí está versionado a propósito (`git add -f scripts/<nombre>`): los guards (`check_*.ts` / `.cjs`), las herramientas de las hojas (`fetch_codex.cjs`, `unit_sync.cjs`, `check_unit_update.cjs`, `sync_codex_versions.cjs`, `convert_*.cjs`) y algunos tests (`_gitfinda_test.mjs`, `_gitfinda_time_test.ts`, `_headers_test.ts`, `_ja_names_test.ts`, `_tts_*.ts`). Los demás scripts que nombra esta guía son locales del mantenedor: pedí uno en un issue si lo necesitás. Los scripts de TypeScript se ejecutan con `npx tsx scripts/<nombre>.ts`.

> **No ejecutes `npm run dev`** — usá `npm run build` para verificar errores. Podés previsualizar la app abriendo `dist/index.html` después de compilar, o acceder directamente en https://custom40k-builder.vercel.app.

---

## Reportar problemas

Usá GitHub Issues y elegí la plantilla correcta:

- **Bug report** — algo en la app funciona mal (puntos incorrectos, opción que no aparece, crash)
- **Data correction** — los datos de una unidad no coinciden con las reglas

Al reportar, siempre incluí:
- Nombre de la facción y de la unidad
- Qué esperabas ver y qué ocurrió
- Si es un error de datos: la página o sección del reglamento como referencia

---

## Correcciones de datos (sin código)

Esta es la forma de contribución con mayor impacto. Cada facción vive en su propia carpeta:

```
data/parsed/<faccion>/
  units/              <- un .json puro por unidad (todas las facciones)
    troops/
      traitor_guard.json  <- una unidad: solo JSON, sin import/export
    hq/  elites/  ...      <- una carpeta por slot
    index.ts           <- el UNICO .ts: importa todos los .json y exporta faction, slot_to_units, units
  unit-notes.md       <- (algunas facciones) los antiguos comentarios de cabecera, que JSON no admite
  armory/
    general.json      ← armería general (todos los modelos)
    mark_khorne.json  ← armería por marca (facciones Chaos)
    legion_*.json     ← armería de capítulo/legado (una por legado)
  archetypes.json     ← arquetipos, legados, rasgos
  animosity.json      ← tabla de animosidad de marcas / matriz de aliados (solo facciones con marcas: CSM, CD)
  psychic/            ← disciplinas, plegarias, daemonkin
```

> **Todas las facciones usan el mismo layout: JSON puro.** Cada unidad es un `.json` sin `import` ni `export`,
> y la carpeta tiene UN solo `.ts`, `units/index.ts`, que los importa todos. La razón es la herramienta: el
> colaborador del autor actualiza los datos automáticamente desde las hojas y solo puede hacerlo sobre un archivo
> 100% JSON. Para editar una unidad, abrí su `.json`. JSON no admite comentarios, así que las notas de cabecera
> de los antiguos `.ts` viven ahora en `data/parsed/<faccion>/unit-notes.md` (Tyranids: `units/NOTES.md`). Para
> AÑADIR una unidad hacen falta DOS cosas: su `.json`, y un `import` más una entrada en `units` en
> `units/index.ts` (y su nombre bajo el slot correcto en `slot_to_units`).
> `node scripts/convert_units_to_json.cjs <faccion>` convierte una facción que siga en el formato antiguo
> (simulacro por defecto). No ejecutes el conversor ni los scripts de actualización sobre tus datos sin preguntar.
>
> `node scripts/unit_sync.cjs "Codex/<faccion>.ods" <faccion>` compara una hoja actualizada con los ficheros de unidades e imprime cada diferencia de puntos, estadísticas y armas (`--write` las aplica, `--equipped` reescribe también la frase "equipped with" cuando todos sus elementos son armas conocidas). Nunca toca grupos de opciones ni textos de habilidades: eso lo cablea una persona.

Los dos suplementos de Horus Heresy siguen el mismo layout en `data/parsed/horus_heresy_legiones_astartes/` y `data/parsed/horus_heresy_forces_of_the_machine_god/` y `data/parsed/legion_of_the_damned/` (más un `supplement.json` para la armería y lo que no son unidades). **Las claves de facción de la app no siempre coinciden con los nombres de carpeta** (`horus_heresy`, `legio_titanicus`): `src/data/loaders.ts` es el único sitio que las relaciona.

### Quién escribe cada campo — y qué hacer cuando la hoja está mal

Los archivos de unidad **no se escriben todos a mano**. Las hojas de Google del autor son la fuente de verdad de los hechos de cada datasheet, y `UnwiseGetData/update_units.py` (ver *Auto-actualización de unidades* al final) los reescribe. El reparto:

| Lo escribe la actualización desde las hojas (**no** editar a mano) | Lo escriben personas (editá con libertad) |
|---|---|
| `name`, `models` (stats, puntos, min/max), `variant_models`, `min_cost`, `default_size`, `equipped_with`, `weapons`, `abilities`, `unit_type`, `is_monster`, `keywords` | `option_groups`, los flags `has_armory_access` / `champion_has_armory` / `is_character` / `is_psyker` / `advisor`, `armory/`, `archetypes.json`, `psychic/`, las reglas del motor |

**Si un valor de la columna de la hoja está mal, la HOJA está mal: avisá al autor, no parchees el JSON.** Una edición a mano la pisa la siguiente actualización, y un apaño en el motor esconde un error que el autor arregla en una celda. Decí exactamente qué pestaña y qué fila (*"Tau Hammerhead: a la cabecera Railgun le falta el `*`"*) y mandalo en el issue o por Discord. Ejemplos de qué reportar: una cabecera de arma sin su `*` (los modos no se enlazan), un nombre escrito de dos formas en una pestaña (`Servoarm` / `Servo arm`), una opción de cambio que nombra un arma que la tabla WEAPON de la unidad no define, una celda con texto que pertenece a otra columna. Los **guards de datos** (`check_*.ts`) son para *nuestro* código y *nuestros* campos; no le enseñes a uno a aceptar un error de la hoja.

Las "correcciones de datos" del admin (panel Inquisitor) de tipo puntos, stat o arma se ignoran en las 19 facciones que escribe el script (`applyDataOverrides(data, list, sheetOwned)`): ahí gana la hoja. Siguen aplicándose a los suplementos de Horus Heresy, Legio Titanicus y Escalation.

### Añadir una unidad NUEVA

Una unidad solo existe de verdad cuando aparece en **dos** sitios. Un nombre que está en uno solo es inalcanzable.

1. **`data/parsed/<faccion>/units/<slot>/<unidad>.json`** — la ficha.
2. **`data/parsed/<faccion>/units/index.ts`** — **DOS** entradas, y este es el paso que se olvida:
   - una línea `import dactylis from './heavy_support/dactylis.json';` y, en el mapa `units`: `"Dactylis": dactylis as Unit,`
   - en `slot_to_units`, bajo el slot correcto: `"Dactylis",`

**Un nombre en `slot_to_units` sin entrada en el mapa `units` sale en el catálogo y no resuelve a
nada.** Un Lord of War orko estuvo meses inalcanzable así.

**El nombre debe coincidir EXACTO en todos ellos**, mayúsculas incluidas: el `"name"` de la unidad,
el `"name"` de cada fila de modelo, la clave del mapa `units` y la entrada de `slot_to_units`. Todo
el motor busca la unidad por esa cadena, así que una mayúscula la convierte en otra unidad.

**Leé la fila de stats contra sus cabeceras.** La hoja va
`No. | NAME | M | WS | BS | S | T | W | I | A | LD | SV | POINTS`, y `T W I A LD` van pegadas: el
Dactylis entró con Heridas y Liderazgo cruzados. `No.` es el tamaño de escuadra, o sea `1-2` es
`min: 1, max: 2`.

**Un arma con `*` en la hoja tiene perfiles debajo**, y cada uno es su propia entrada llamada
`"<Arma> - <Perfil>"`. Copiá un perfil cada vez, leyendo esa fila de izquierda a derecha, y nunca
copies la lista de habilidades de un perfil en otro: dos llegaron con las del vecino y se quedaron
sin su `AT(2)`. Una habilidad con el paréntesis sin cerrar (`Suppression(3`) no resuelve a nada,
porque la búsqueda es por texto exacto.

**No copies "may select any number of Basic and Advanced Biomorphs (see Armory)"** ni nada
equivalente a las opciones de la unidad. Eso vive en la armería de la facción y la app lo añade
sola. En `option_groups` solo van las opciones que la propia ficha nombra, con sus precios.

**Cómo comprobarlo sin Node:** leé tu fichero al lado de la hoja campo a campo y después abrí la
pestaña "Files changed" del PR para confirmar que están los tres ficheros de arriba. Si
`units/index.ts` no aparece, la unidad no está conectada. Dilo en el PR si querés que la pasemos
por la comparación con el códex antes de mergear: esa herramienta imprime una línea por cada campo
que discrepa de la hoja.


### Proceso

1. Navegá a `data/parsed/<faccion>/units/<slot>/` y abrí el `.json` correspondiente.
2. El objeto usa los nombres de campo de la tabla de abajo. JSON no admite comentarios: si una unidad necesita una nota, ponela en `unit-notes.md`, junto a `units/`.
3. Compará cada campo con tu copia del reglamento.
4. Corregí lo que está mal y ejecutá `npm run build` para confirmar que el JSON es válido y la app sigue compilando.
5. Abrí un Pull Request.

### Campos a verificar por unidad

Los campos de la columna "de la hoja" de arriba aparecen aquí para que sepas qué mirar al revisar una hoja; reportá las diferencias, no los edites. `option_groups`, los flags, `armory/` y `archetypes.json` sí los arreglás vos.

| Campo | Qué verificar |
|---|---|
| `models[].points` | Costo en puntos por modelo |
| `models[].min` / `models[].max` | Cantidad mínima y máxima de modelos |
| `models[].stats` | M / WS / BS / S / T / W / A / Ld / Armadura |
| `weapons[]` | Todos los perfiles de armas presentes; S / PA / D / Habilidades correctos |
| `option_groups[]` | El texto del encabezado coincide con las reglas; todas las opciones listadas; costos correctos |
| `option_groups[].per_model` | Poner `true` cuando el encabezado dice "for +X points **per model**" o "the entire squad may receive one of the following... **per model**" — aplica tanto a opciones inline (`inline_pts`) como a grupos `choices[]` normales; sin él, el coste se cobra una sola vez por toda la unidad en vez de escalar con el tamaño de la escuadra |
| `option_groups[].replaces` | Listar el/los nombre(s) exacto(s) del arma que se elimina con este intercambio. Obligatorio en cualquier grupo que deba quitar el arma vieja de la tabla de armas — sin esto, se muestran AMBAS armas. Para un arma con varios perfiles (p. ej. "Taser lance - Charge" / "Taser lance - Melee"), listar cada nombre de perfil, no el prefijo compartido — la coincidencia es por nombre exacto, no recortado. **Cuidado**: una opción cuyo nombre coincida exactamente con el de un arma base que se muestra siempre, ocultará esa arma por defecto — nunca le pongas a una opción puramente aditiva (que otorga MÁS copias de un arma ya presente en `equipped_with`) el mismo nombre exacto que esa arma base. |
| `option_groups[].choices[].name` (con prefijo de cantidad) | **Nunca** nombres una opción "two X" / "2 X" / "four X", etc. — el gating de la tabla de armas compara el nombre de la opción con el nombre del arma de forma exacta, así que un prefijo de cantidad nunca coincide y el arma se muestra incondicionalmente aunque no se haya comprado. Renombra la opción al nombre singular desnudo del arma (el texto del encabezado ya transmite "ambos"/"dos"/etc.); el precio no se ve afectado. |
| `is_character` / `is_vehicle` / `is_psyker` | Flags de clasificación de la unidad |
| `champion_has_armory` | Solo `true` si el campeón puede acceder a la armería de forma independiente |
| `advisor` | Solo `true` para unidades asesoras (p. ej., Comisario) |
| `abilities[]` | Texto de habilidades completo y correcto |
| `unit_type` | Usar la grafía canónica de las Core Rules: `Infantry`, `Bike`, `Character Model`, `Jet Bike`, `Jump Pack Infantry`, `Monstrous Creature`, `Monstrous Infantry`, `Walker`, `Flyer`, `Vehicle` |

### Tipos de restricción para `option_groups`

| `constraint.type` | Significado |
|---|---|
| `one` | Elegir 0 o 1 de la lista (el más común) |
| `every` | Cada modelo elige de forma independiente — costo por modelo |
| `per_n` | M elecciones por cada N modelos (`constraint.per_n` especifica N, `constraint.count_per_n` especifica M — p. ej. "por cada 3 modelos, 1 puede intercambiar" es `per_n:3, count_per_n:1`) |
| `fixed_max` | Hasta N elecciones en total (`constraint.max` especifica N) |
| `fixed_max` + `reduced_when_selected` | El tope baja a un `max` menor cuando otro grupo (`if_group`, por índice) tiene una selección — p. ej. Warbuggy: 3 armas pequeñas, o 1 si lleva arma grande |
| `per_n` en un grupo sin choices y con `inline_pts` | Casilla contada: un stepper hasta el número de bloques de N modelos, con precio por cantidad — p. ej. un Vox por Heavy Weapons Team |
| `mark` | Selección de Marca del Caos |
| `veteran` | Slot de habilidad veterana |
| `unique_upgrade` | Restricción de unicidad a nivel de unidad |

Tres flags del propio grupo, que no son tipos de restricción: `per_model: true` (el coste escala con el escuadrón; ejemplo: Mek Gunz), `shares_cap_with: [n]` (los grupos de una misma regla de la hoja comparten el tamaño de la unidad; ejemplo: los dos grupos de Shoota de los Boyz) e `independent_choices: true` (cada opción tiene su propio tope en vez de compartir un solo pozo — las listas de biomorfos tiránidos, donde el viejo `max: 16` compartido era el NÚMERO DE OPCIONES, no una regla). `variant_link` une un grupo a una promoción de `variant_models` (Spanna, Overlord, Sargento Veterano); `applies_to_model` limita un cambio a una fila de modelo. **Las opciones nuevas van al FINAL de la lista**: una lista guardada almacena el ÍNDICE de la opción, y reordenar mueve en silencio las selecciones de la gente.

### Añadir un arma, un ítem de armería, un arquetipo, un trait o un legacy

**Lo primero que hay que entender: escribir una regla no hace que haga nada.** Casi todas viven en
DOS sitios — los DATOS, que la hacen aparecer y cobrarse, y el MOTOR, que la hace actuar. Un
barrido de todas las reglas de facción que teníamos escritas encontró 56 que nada en la app
miraba nunca. Muchas eran de mesa y están bien como prosa, pero cuatro eran bugs reales: una
reliquia que no concedía nada, una salvación que 13 fichas no recibían, una mejora de ejército
que era gratis y una condición que era decoración.

`node scripts/audit_faction_rule_coverage.cjs <faccion>` lista las reglas sobre las que el motor no
puede actuar.

**Un arma de una ficha** va en el `weapons[]` de esa unidad. Si la hoja la marca con `*`, cada
perfil es su propia entrada llamada `"<Arma> - <Perfil>"`. Si una opción SUSTITUYE a un arma, el
grupo necesita `replaces` con el nombre exacto del arma — todos los perfiles, uno a uno — o se
mostrarán la vieja y la nueva. Nunca pongas cantidades en el nombre de una opción ("dos
lanzallamas"): el filtro compara el nombre de la opción con el del arma de forma exacta, y
entonces el arma sale se compre o no.

**Un ítem de armería** va en `armory/general.json` (o `mark_*.json` / `legion_*.json`). Copiá las
columnas de precio tal cual: son NORMAL / CHARACTER MODELS / MONSTROUS CREATURES & VEHICLES, y la
tercera es de Monstrous **Creatures** y vehículos, no de Monstrous Infantry. Copiá la descripción
literal, porque el motor la lee: `Unique` con U mayúscula significa una vez por ejército, y tanto
"can be taken multiple times" como "every enhancement is unique per army" se leen de ese texto. Un
ítem cuyo texto nombre una habilidad entre comillas la concede automáticamente, así que la
redacción importa más de lo que parece.

**Un arquetipo** es una entrada en `archetypes.json` Y una regla en
`src/engine/archetypes/index.ts` (`ARCHETYPE_RULES`). Solo con el JSON se puede elegir y no hace
nada más. Sus `notes` se le muestran al jugador y no conceden nada; todo lo que deba ocurrir de
verdad — cambiar un slot, un tope, conceder una habilidad — es un campo del objeto de la regla.
Tres arquetipos de Inquisition siguen sin resolver a ninguna regla: la app los ofrece y no hacen
nada.

**Un trait** es una entrada en `archetypes.json` Y efectos en el `traits.ts` de esa facción
(`TRAIT_EFFECTS`). Sus tres columnas de precio son las mismas que las de la armería, y un `*`
significa que el coste es por Herida o Punto de Casco. Cada efecto lleva `applies_to` — `all`,
`creature`, `vehicle`, `character`, `infantry`, `monster` o `psyker` — y ese ámbito decide a quién
le llega. Un trait sin entrada en `TRAIT_EFFECTS` se puede elegir, cuesta puntos y no cambia nada.

**Un legacy** es una entrada en `archetypes.json` cuyo `armory_key` **debe coincidir** con la clave
que usa esa facción en `src/data/loaders.ts`; si divergen, la pestaña de armería no aparece nunca.
Cuando una facción guarda todas sus reliquias de legacy en un solo fichero, cada reliquia lleva su
restricción en su propio texto ("Alaitoc only.", "Ymyr Conglomerate only.") y la puerta se deriva
de la descripción del propio legacy, así que ambas frases hay que copiarlas exactamente.

**Una facción entera** no es soltar datos: necesita su carpeta, su entrada en
`src/data/loaders.ts` y una fila y una columna en la matriz de aliados de `src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`).
Abrí un issue antes de empezar una.

### Estructura de archivos de armería

`armory/general.json` contiene armas, equipo y armas daemoníacas disponibles para todos los modelos elegibles. Las armerías por marca (`armory/mark_khorne.json`, etc.) y de capítulo/legado (`armory/legion_*.json`) siguen la misma estructura:

```json
{
  "name": "Nombre de Armería",
  "weapons": [...],
  "equipment": [...],
  "daemon_weapons": []
}
```

El campo `armory_key` en cada entrada de legado en `archetypes.json` **debe coincidir** con la clave usada en `src/data/loaders.ts` para el objeto `armory_legions` de esa facción — si divergen, la pestaña de armería del legado no aparecerá.

---

## Traducciones

> **El ruso (RU) y el japonés (JA) se sumaron en octubre de 2026.** La app y la wiki tienen ahora cinco idiomas: EN, DE, ES, RU, JA.
> - **Etiquetas de la interfaz:** `src/i18n/ru.json` y `src/i18n/ja.json` contienen todas las claves de la tabla en inglés (mismos nombres de clave, mismos `{placeholders}`); `src/i18n/index.ts` los carga. Edita el JSON y ejecuta `npm run build`.
> - **Descripciones del glosario (reglas especiales / habilidades de arma):** `src/data/ruleDescriptions.ru.json` y `.ja.json`, por clave de regla. Los *nombres* de las reglas siguen en inglés a propósito: son las palabras clave impresas en cada ficha.
> - **Banner, cheat sheets, tarjetas de suplemento, registro de cambios, mensajes:** cada componente tiene su propia tabla por idioma; añade el bloque `ru`/`ja` junto a `es`.
> - **Wiki:** `wiki/src/lib/i18n-builtin.ts` (interfaz + portada) por idioma; `npm run build` en `wiki/` compila todos los idiomas en un solo `dist/` (inglés en la raíz, los demás bajo `/de`, `/es`, `/ru`, `/ja`). Las páginas largas de Reglas básicas y Misiones se traducen bloque a bloque desde el HTML inglés ya compilado (`wiki/scripts/extract-page-strings.mjs` → `wiki/src/data/page-strings/`; traducciones en `wiki/src/data/page-translations/<idioma>.json`). Los textos de habilidades de las fichas están en `src/data/abilityTexts.<idioma>.json` y las últimas entradas del changelog en `src/data/changelog.i18n.json`.
> - El panel de administración Inquisitor sigue en inglés; su editor de traducciones cubre los cuatro idiomas distintos del inglés.

La app soporta cinco idiomas: **Inglés (EN)**, **Alemán (DE)**, **Español (ES)**, **Ruso (RU)** y **Japonés (JA)**. EN, DE y ES viven dentro de `src/i18n/index.ts`; RU y JA viven en `src/i18n/ru.json` y `ja.json` (ver la nota de arriba). Los textos traducibles viven en varios lugares distintos — leé las secciones siguientes antes de empezar.

### 1. Textos de interfaz — `src/i18n/index.ts`

Todas las etiquetas, botones y encabezados de sección viven aquí. En `index.ts` la tabla es un objeto por idioma (`en`, `de`, `es`), cada uno con las mismas claves:

```ts
// en: { ... appTitle: 'Custom 40k Army Builder', ... }
// de: { ... appTitle: 'Custom 40k Armeeliste', ... }
// es: { ... appTitle: 'Creador de Ejércitos Custom 40k', ... }
```
RU y JA son archivos JSON planos con los mismos nombres de clave. Una clave que falta en un idioma cae al inglés; **una clave nueva se añade a la unión `TranslationKey` de `index.ts` y a las cinco tablas**.

**Cómo encontrar textos sin traducir:**
Buscá (también en `ru.json` y `ja.json`) entradas donde el valor es idéntico al valor en inglés — esos son traducciones automáticas o entradas faltantes. Las correcciones de hablantes nativos son siempre bienvenidas.

**Agregar o corregir una traducción de interfaz:**
1. Abrí `src/i18n/index.ts`.
2. Encontrá el texto (buscá el término en inglés).
3. Editá el valor `es` / `de` (o la línea de `ru.json` / `ja.json`).
4. Ejecutá `npm run build` — el archivo es TypeScript, así que un error de tipeo causará un error de compilación.
5. Abrí un Pull Request. No necesitás corregir todos los textos — las mejoras parciales son bienvenidas.

### 2. Descripciones de reglas — archivos del engine y datos

Los textos de reglas en el engine (descripciones de rasgos, notas de arquetipos, descripciones de habilidades) están actualmente **solo en inglés**. Se guardan como strings en los archivos TypeScript del engine y en `src/data/changelog.ts` / `src/data/known-issues.ts`.

**Cómo el patrón de comentario canónico ayuda a traducir:**
Cada archivo del engine (arquetipos, rasgos, legados) tiene el texto original de la regla como comentario directamente encima del código que la implementa:

```ts
// FUENTE: Personalización de ejército CSM — Rasgos
// Blood Feud: Si la unidad usa una orden de Carga o es cargada, gana +1 a
// las tiradas de golpe en combate cuerpo a cuerpo hasta el final del round.
// COSTE: 5 normal · 0 personaje · 5 criatura/vehículo
'Blood Feud': [
  { type: 'unit_ability', name: 'Blood Feud', desc: '...', applies_to: 'all' },
],
```

El comentario te da exactamente el texto en inglés que necesitás traducir, sin abrir los archivos HTML fuente.

**Para traducir una descripción de regla — convertir un campo a multiidioma:**

Los campos `desc` de las reglas son actualmente strings solo en inglés. Para hacerlos multiidioma, cambiá el tipo de `string` a `I18nString` (definido en `src/data/changelog.ts`):

```ts
// Antes — solo inglés:
desc: 'The unit gains +1 to melee hit rolls when charging or charged.',

// Después — tres idiomas:
desc: {
  en: 'The unit gains +1 to melee hit rolls when charging or charged.',
  de: 'Die Einheit erhält +1 auf Nahkampf-Trefferproben, wenn sie angreift oder angegriffen wird.',
  es: 'La unidad gana +1 a las tiradas de golpe en cuerpo a cuerpo al cargar o ser cargada.',
},
```

El hook `useT()` en la UI resuelve `I18nString` al idioma activo automáticamente — no hacen falta cambios en la UI, solo el cambio de dato. Una vez que cambiás el tipo, TypeScript te indica todos los lugares que leen ese campo para que no te pierdas ninguno.

**Pasos para convertir un campo desc:**
1. Cambiá el tipo del campo en `types/data.ts` o en la interfaz correspondiente de `string` a `I18nString` (importalo desde `'../data/changelog'`).
2. Actualizá el valor en el archivo del engine al formato objeto `{ en, de, es }`.
3. Ejecutá `npm run build` — TypeScript marcará cualquier uso restante como string plano para que no quede ninguno sin actualizar.
4. Si por ahora solo tenés la traducción en inglés, podés usar el mismo texto en los tres como placeholder: `{ en: '...', de: '...', es: '...' }` — un hablante nativo puede mejorar el DE/ES después.

**Changelog y Known Issues** (`src/data/changelog.ts`, `src/data/known-issues.ts`) ya usan `I18nString`. El changelog se escribe en inglés en `changelog.ts`; las versiones en alemán, español, ruso y japonés de las entradas más nuevas viven en `src/data/changelog.i18n.json`, por versión, y **cada lista de idioma debe tener exactamente tantos puntos como la entrada en inglés o la traducción se ignora en silencio** (`scripts/_changelog_align_test.ts` lo comprueba). Añadí el punto en inglés y las cuatro traducciones en el mismo cambio. El anuncio de la portada (`ANNOUNCEMENT_TEXT` en `LandingPage.tsx`) también tiene un bloque por idioma: añadí la misma fila en los cinco.

### Sobre los PRs de traducción

- Para PRs que solo modifiquen `i18n/index.ts` no necesitás el entorno de desarrollo completo. Solo editá el archivo y verificá que el build pase.
- Si no estás seguro/a de una traducción, dejá una nota en la descripción del PR.
- La traducción automática es aceptable como punto de partida; se prefiere la revisión de hablantes nativos.

---

## Contribuir con arte

La app muestra una imagen de fondo específica de cada facción en la vista de impresión. Cada imagen es un archivo PNG en `src/assets/`.

### Qué se necesita

Las siguientes facciones usan actualmente una imagen compartida o genérica:

| Facción | Imagen actual |
|---|---|
| Space Marines | compartida (Imperium) |
| Grey Knights | compartida (Imperium) |
| Inquisition | compartida (Imperium) |
| Assassins | compartida (Imperium) |
| Eldar | imagen genérica |
| Dark Eldar | imagen genérica |
| Harlequins | imagen genérica |
| Leagues of Votann | imagen genérica |

### Requisitos

- **Formato:** PNG
- **Tamaño mínimo:** 1600 × 900 px (la imagen se usa como fondo de ancho completo)
- **Estilo:** oscuro, atmosférico, apropiado para el universo Warhammer 40k
- **Derechos de autor:** solo fan art y obras originales. No envíes escaneos ni fotografías de ilustraciones oficiales de Games Workshop. La imagen debe ser tu propia obra o estar licenciada bajo una licencia Creative Commons compatible con CC BY-NC-SA 4.0.

### Convención de nombres

Nombrá tu archivo `<claveFacción>Background.png` usando el identificador camelCase de la facción. Ejemplos: `eldarBackground.png`, `darkEldarBackground.png`, `harlequinsBackground.png`.

### Cómo registrar una nueva imagen de fondo

1. Agregá el PNG a `src/assets/`.
2. Abrí `src/components/PrintView.tsx`.
3. Importá la imagen al inicio del archivo, siguiendo el patrón de los imports existentes.
4. Agregá una entrada en el objeto `FACTION_BG` que mapee el nombre de la facción a la imagen importada.
5. Ejecutá `npm run build` y confirmá que la imagen carga correctamente.

### Enviar arte

Abrí un Pull Request con el archivo PNG y el cambio en `PrintView.tsx`. Incluí una nota sobre el origen o autoría de la imagen para que pueda verificarse la compatibilidad con CC.

---

## Contribuciones de código

### Visión general de la arquitectura

```
src/engine/     Lógica del juego — editá aquí para reglas, puntos y validación
src/components/ UI — editá aquí para cambios visuales
src/store/      Estado Zustand — CRUD de lista de ejército y selecciones
src/types/      Tipos TypeScript — Unit, Weapon, RosterEntry, etc.
src/data/       Datos estáticos — changelog, metadatos de facciones
src/i18n/       Textos de traducción (EN / DE / ES en index.ts, RU / JA en ru.json / ja.json)
src/utils/      Helpers compartidos sin estado propio — matemática de stats, nombres de arma, búsqueda de poderes, exportaciones
src/lib/        Helpers del cliente: llamadas a la API, zonas horarias de Gitfinda, cara a cara, matemática de marcas
api/            Funciones serverless de Vercel (tope de 12) y api/_lib/ con el código compartido
data/parsed/    Los datos de facción (JSON) — ver "Correcciones de datos"
wiki/           La wiki (Astro, cinco idiomas) — se compila aparte con `npm run build` dentro de wiki/
UnwiseGetData/  El script de actualización desde las hojas del colaborador del autor (Python) — ver "Auto-actualización de unidades"
scripts/        Herramientas y guards (en .gitignore; un núcleo está versionado)
.github/        CI, CodeQL y el workflow de actualización de unidades (update-units.yml)
```

### Navegación — los cuatro pasos

Construir un ejército es un flujo lineal de cuatro pasos, no un conjunto de pestañas. Todo el
estado de navegación vive en `App.tsx`: `screen` (`'home'` | `'flow'`), `step` y `detachment`
(qué ejército muestra el paso de Unidades). Ningún otro archivo decide dónde está el jugador —
si te encontrás agregando una segunda máquina de estados dentro de una pantalla, ese es
exactamente el error que esto vino a reemplazar.

| Archivo | Responsabilidad |
|---|---|
| `components/StepBar.tsx` | La barra de pasos + el tipo `Step` y `STEP_ORDER`. Los pasos ②-④ están bloqueados hasta que cargan los datos de una facción. En el teléfono solo el paso activo conserva su etiqueta. |
| `components/LandingPage.tsx` | SOLO la portada — logo, notas de versión, anuncio del admin, carga rápida, suplementos. No debe hacerle crecer pantallas propias. |
| `components/FactionStep.tsx` | ① Configuración de batalla + ejércitos guardados + la grilla de facciones. |
| `components/HideSkirmishInvalidToggle.tsx` | El interruptor de la configuración de batalla (solo Skirmish) que oculta del catálogo las unidades que las Missions prohíben desde el principio. |
| `components/ReviewStep.tsx` | ④ Veredicto, puntos (separados por destacamento), la lista completa de validación, guardar/imprimir/exportar. |
| `data/factionCatalog.ts` | `CATEGORIES` / `ALL_FACTIONS` / `DEFAULT_CODEX_VERSIONS` — datos planos que comparten la grilla de facciones y el panel de admin. |

Los pasos ② (Configuración) y ③ (Unidades) se renderizan directamente en `App.tsx`. El ② tiene
todo lo del ejército que no es una unidad: doctrina, legacy, traits y el Destacamento Aliado. El
③ tiene el catálogo y la lista, con un conmutador Principal / Aliado cuando hay aliado.

**Reglas para lo que agregues acá:** moverse entre pasos nunca puede descartar datos — la única
excepción es cambiar de facción con unidades ya puestas, y eso pregunta antes. Toda pantalla a la
que llegue un jugador tiene que tener una salida visible que no destruya su trabajo.

> **Nuevo: [ARCHITECTURE.md](ARCHITECTURE.md)** (en inglés) explica cómo encajan los datos, el store, el motor y las vistas, los casos especiales y qué revisar al tocar cada parte. Léelo antes de cambiar el motor.

### Archivos del motor

| Archivo | Responsabilidad |
|---|---|
| `points.ts` | Cálculo de puntos — costo base + opciones + rasgos + armería |
| `resolver.ts` | Resolución del perfil de unidad — aplica marcas, variantes, arquetipos, despacha a `FACTION_RESOLVERS` Construye los grupos de armas (`computeWeaponGroups`) y los conteos (`modelRowCounts`, `fillMissingWeaponCounts`). |
| `slotUsage.ts` | Cuántos slots de cada rol ocupa una lista y los Army Organisation Plans (`getSlotUsage`, `getAopState`); lo reexporta `validators.ts` |
| `freeSlots.ts` | Toda regla que saca una unidad de un slot (`computeFreeSlotAdjustments` y los `compute...FreeSlots` por unidad); lo reexporta `validators.ts` |
| `validation/archetypeRules.ts` | Las comprobaciones de arquetipo, Legacy, Marca y Legión de `validateArmy` (unas 1.400 líneas): una sección por regla, cada una escribe en `ctx.items` |
| `validation/alliedArchetypeRules.ts` | Las mismas comprobaciones para el arquetipo propio de un destacamento aliado |
| `validation/platoonRatios.ts` | Proporciones de agrupación del Platoon de la Guardia Imperial (ki-45b) |
| `archetypes/base.ts` | Forma de `ArchetypeRule` (cada flag que un arquetipo puede setear) + el default `BASE` |
| `archetypes/index.ts` | `ARCHETYPE_RULES` — todos los arquetipos de todas las facciones, indexados por nombre |
| `legacies.ts` | `legacyPowers(codex, legacies)`: el poder psíquico que cada Legado da a todos los psykers, leído de su frase; `isLegacyPowerList`: el grupo donde están impresos esos poderes, que nunca es una disciplina elegible |
| `codex_<facción>/` | Módulo del motor por facción (uno por facción) — acá vive todo el código del motor de esa facción: `legacies.ts`, `traits.ts`, `resolver.ts`, `validator.ts`, `archetypes/{index.ts,rules.ts}` (cuando la facción los necesita) y un `digest.md` de referencia de auditoría. Las reglas de la facción están en `src/data/factionIndexRules.ts`, generado desde las hojas |
| `dataOverrides.ts` | Correcciones del admin aplicadas al cargar; se ignoran en las facciones escritas desde las hojas (gana la hoja) |
| `slotOverrides.ts` | Reglas de slot / variante que dependen de la entrada del roster (`ascendedKeywordLine`, …) |
| `marks.ts` | Qué Marcas del Caos tiene una unidad (`marksOf`, `allMarksOf`, `hasAllMarksVariant`) |
| `armour.ts` | Qué armadura lleva un modelo (`wornArmour`: ficha, opción o Armería) y cuál pide un objeto (`armourAskedBy`), leído del texto de la hoja |
| `savedList.ts` | Limpia toda lista que viene de fuera (archivo, código, enlace compartido): `cleanSavedList` |
| `itemPrice.ts` | Qué cuesta un objeto de la Armory para este comprador: el único sitio que elige la columna de precio |
| `codex_imperial_guard/officerOrders.ts` | Las Órdenes de los oficiales de Imperial Guard, agrupadas como en la hoja |
| `grantText.ts` | Qué da un texto de regla a su portador todo el tiempo, y qué solo a veces o a otros |
| `namedRule.ts` | El texto de una regla que un objeto o un Trait da por su nombre ("Shunt"), tomado de la ficha que lo imprime |
| `skirmishRules.ts`, `navyRules.ts`, `legendaryRetinue.ts` | Composición de aliados en Skirmish (1 Troops + como máximo 1 Elite / Fast Attack / Heavy Support, arquetipos con `skirmish: true`); «Warrant of Trade» de la Imperial Navy (huecos aliados x2); Legendary Retinue (HQ de Navy / Inquisición: hasta 4 modelos de Infantería de HQ de otros códices en un hueco de HQ); `skirmishPrintedStats` / `skirmishBarredAtStart`: la parte de hoja de datos de los topes de Skirmish (salvación 2+, ward 4+, Resistencia superior a 8, blindaje superior a 34), compartida por el validador y ese interruptor, para que no se contradigan. |
| `transportGate.ts`, `deploymentUpgrades.ts`, `traitEffects.ts`, `engagements.ts`, `sourceCompare.ts` | Elegibilidad de transporte; precios de Webway strike / Lightning strike / Tellyporta; efectos de rasgos; límites de Skirmish / Pitched / Epic; comparar una unidad con su fuente |
| `catalogueFilter.ts` | Barra de filtros del catálogo de unidades: lee keywords, nombres de habilidad, habilidades de arma y el grupo de opciones de Marca de la hoja; la usa `SlotPanel.tsx` |
| `equipMods.ts` | Parsea modificadores de estadísticas de equipo (p. ej., "+1 S") |
| `keywords.ts` | Capa de derivación por keyword para el gating de wargear — deriva en un solo sitio los requisitos de Marca de Caos (`itemRequiredMark`), la compatibilidad con armadura Terminator (`modelRestrictsToTermSubset`), la compatibilidad Gravis (`modelRestrictsToGravisSubset`) y los helpers de desbloqueo de Ordo/Legado de Inquisición (`inquisitionLegacyOrdoUnlocks`, `chamberMilitantOrdo`). Edita aquí (no en `ArmoryModal`) cuando cambies cómo se deriva el gating de armadura/marca/Ordo. **Convención de glifos:** `ᵀ` = compatible con Terminator (NO Marca de Tzeentch); los glifos de marca son solo `ᴷ`/`ᴺ`/`ˢ` (Khorne/Nurgle/Slaanesh) — Tzeentch va por sección (`armory_marks.Tzeentch`) y `ᶻ` queda reservado si alguna vez hace falta un glifo. **Cuando el trabajo toque la distinción Tzeentch-vs-Terminator, pregunta al mantenedor — no asumas.** |

### Nombres de arma y modos de disparo (`src/utils/weaponName.ts`)

Un arma con varios perfiles se guarda como una entrada por modo, y los datos usan **dos grafías**:

```
Plasma pistol - Standard   /  Plasma pistol - Overcharged     (guion)
Plasma gun (Standard)      /  Plasma gun (Overheating)        (paréntesis)
```

`resolver.ts`, `PrintView.tsx` y `UnitCard.tsx` partían solo por `' - '`, así que cada arma con
paréntesis era, para la app, varias armas distintas: los modos salían como filas separadas y solo
uno llevaba la cantidad correcta. Usá siempre `weaponBaseName` / `weaponMode` / `isModeRow` de este
archivo; no reimplementes la separación.

**Son solo para nombres de ARMA.** Quitar un `(...)` final ahí es seguro — ningún arma del juego
termina en paréntesis sin que sea un modo — pero *no* lo es en nombres de opción, donde Orks tiene
uno que acaba en `(counts as two arm weapons)`.

**Emparejar una opción de cambio con su fila de arma** (`weaponKey`, `resolveChoiceWeapons` en el mismo archivo): las opciones las escriben personas y las filas de arma la hoja, así que `Big Zzappa` / `Big zzappa` o `Two Grot bomms` / `Grot bomm` tienen que encontrarse igual. El helper prueba el nombre exacto, luego las filas multiperfil `"X - "`, luego una clave laxa (se ignoran mayúsculas, un número delante y la `s` del plural), luego nombres compuestos (`A & B`). Usalo en cualquier sitio donde se busque el nombre de una opción en `weapons[]`; nunca compares las dos cadenas vos mismo. `scripts/check_choice_weapons_match.ts` lo fija.

### Conteos en cada fila (`src/engine/resolver.ts`)

Cada fila de modelo y cada fila de arma muestra su cantidad, **aunque sea 1** (`1x Overlord`, `9x Marine + 1x Sargento`, `3x Spanna`). Lo llevan dos campos:

- `modelRowCounts[i]` — siempre un número, paralelo a `modelsToShow`. **Es lo que imprimen la ficha, la Vista de impresión (los dos formatos) y la Vista de batalla.** Un modelo promovido tiene su propia cuenta (`variantCount`); un escuadrón con una sola fila de modelo dimensionable se mide con `item.size`; si no, la fila propia del escuadrón toma lo que dejan los modelos fijos.
- `weaponGroups[].count` y `countOverrides` — el prefijo "Nx" de las armas. `fillMissingWeaponCounts` rellena cualquier grupo sin cuenta con los modelos que lo llevan (por las copias que `equipped_with` da a cada uno).

`modelCounts` (anulable) sigue existiendo y **significa otra cosa**: "esta fila se separó por una promoción". La aritmética de armas lee null ahí como "no separada", así que no lo imprimas. Un escuadrón con una sola fila de modelo dimensionable (Lootas, Burna Boyz, Dire Avengers…) tiene que contar sus armas desde `item.size`, no desde el mínimo del modelo: los Lootas decían `5x Deffgun` con 15 modelos hasta que se arregló.

```
npx tsx scripts/check_row_counts.ts        # filas de modelo y grupos de armas nunca sin contar
npx tsx scripts/check_sole_row_counts.ts   # el caso de los Lootas, con y sin Spannas
```

**Antes de cambiar aritmética compartida, sacá una foto.** `scripts/_snap_profiles.ts` imprime los grupos de armas de cada unidad con cada opción tomada sola; `SNAPMAX=1` hace lo mismo con el tamaño máximo del escuadrón. Compará la salida antes y después. Mirar solo la unidad reportada esconde regresiones en las otras cuarenta.

### El modal de Armería (`src/components/ArmoryModal.tsx`)

- **Cantidades, no casillas.** Un ítem que se puede comprar varias veces es un stepper `[-] n/máx [+]` (`CopyStepper`); el tope único es `copyCap`, compartido por `ArmoryCountsContext`. Una franja arriba, "Lo que llevás", lista cada compra con una ✕, el total, los slots de veteranos `n/máx` y "Quitar todo".
- **Una fila apagada dice por qué** (`blockReason`: tope alcanzado, único por ejército, hueco de Kustom job ocupado, conflicto de armadura, "Only for Mek", sin precio, slots de veteranos llenos). Añadí el motivo junto a la regla que bloquea la fila, con clave en los cinco idiomas.
- **Vehículos y unidades se separan por `category`** (`vehicle`, `veteran`, ninguna). Un vehículo que no es personaje solo ve equipo de vehículo (y los Kustom jobs de Orkos); no lo ensanches sin mirar la hoja.
- **Un bloque de promoción no repite el botón de Armería** cuando la unidad ya tiene acceso para toda la unidad (`has_armory_access`): en el Lord Necron parecía que el título de Overlord lo desbloqueaba. El bloque solo aparece si el acceso es solo del campeón.
- **Los perfiles de arma sin precio** en una tabla WEAPON de Armería son armas que conceden mejoras de vehículo o armas demoníacas; salen apagadas como "sin precio". Es el formato de la hoja, no un bug que parchear.

### Hojas renombradas y eliminadas (`src/engine/unitRenames.ts`)

Una lista guardada almacena cada entrada por el **NOMBRE** de la unidad. Cuando el autor renombra o
borra una hoja, ese nombre deja de resolverse — y toda la app trata igual a una unidad que no
resuelve: `resolveUnit()` devuelve `undefined`, `UnitCard` hace `return null` y la suma de puntos
hace `: 0`. El resultado es el peor fallo posible: la entrada **no se ve**, cuesta **0 puntos** y
sigue ocupando su hueco. El jugador ve una cabecera de hueco que dice *"1 unit · 0 pts"* sin tarjeta
debajo, y un ejército que en silencio vale menos que ayer.

Así que una actualización de códex que renombre o elimine una unidad necesita una de dos cosas:

- **Renombrada** → añádela a `RENAMED_UNITS` (por nombre de facción). Se mapea al cargar, tanto en
  `importRoster` como en la migración persistida, así que el jugador no nota nada. Las entradas se
  quedan para siempre: borrar una rompe la lista guardada de alguien.
- **Eliminada** → añade una nota corta a `REMOVED_UNITS`. Eso solo mejora el mensaje. La detección
  **no** depende de la tabla: el validador marca cualquier entrada que no resuelva, y `ArmyList`
  pinta una `MissingUnitCard` en su lugar con un botón para quitarla.

- **Un GRUPO de opciones que el update elimina** → apunta su índice, en la numeración ANTIGUA, en
  `REMOVED_OPTION_GROUPS`. `optionQty` se indexa `[grupo][opción]`, así que quitar un grupo
  renumera todos los siguientes y las selecciones guardadas se deslizan a la opción equivocada.
  `applyOptionGroupRemovals()` borra las claves eliminadas y baja las supervivientes al cargar,
  junto a los dos renombrados de arriba. El ejemplo real es Space Marines 1.04: el cambio al Krak
  missile launcher del Desolation Squad desapareció porque el misil Krak pasó a ser un segundo
  perfil gratis del lanzador estándar — sin la migración, cada mejora a Veteran Sergeant guardada
  se habría convertido en un Vengor launcher. Añadir una *opción* nueva no necesita migración
  siempre que vaya al FINAL de la lista.

Los arquetipos tienen el mismo problema y la misma solución un archivo más allá:
`RENAMED_ARCHETYPES` en `src/engine/archetypes/index.ts`.

### Cambios de arma (`scripts/check_weapon_swaps.ts`)

Un grupo de opción con `replaces: ["X"]` hace que el motor quite X al comprar el cambio. Sin eso el
arma nueva simplemente se **añade**, así que la ficha muestra las dos y la escuadra acaba con más
armas que modelos. No falla nada y los puntos siguen bien — lo único mal es la lista de armas.

```
npx jiti scripts/check_weapon_swaps.ts
```

Marca cualquier grupo cuyo header use swap/replace/exchange, nombre un arma que la unidad lleva,
ofrezca opciones y no tenga `replaces`. **Sale con código distinto de cero**, así que sirve para un
check antes del push. El GH#116 era uno de estos y el barrido encontró 26 más en 9 facciones.

Dos formas que hay que leer antes de actuar:

- **A veces se nombran dos armas pero solo se entrega una.** Servitors de Inquisition: *"swap their
  Paired shock chargers **for a** Shock charger and..."* — el Shock charger es lo que recibes.
- **Los cambios encadenados reemplazan el arma ANTERIOR, no la del loadout base.** Un Termagant
  lleva Spinefists; el grupo 1 los cambia por un Fleshborer; el grupo 2 cambia *ese Fleshborer*.

### Equipo que nombra un arma (`scripts/check_weapon_grants.ts`)

Un ítem de armería entrega un arma de dos maneras: un `effect.grants_weapons` estructurado, o un
parser de texto que reconoce unas pocas formas de frase. Salirse del parser es fácil, y cuando pasa
el jugador no recibe nada, en silencio:

```
"...+1 Wound, a twin shuriken catapult and the ability "Jet bike"."   frase compuesta
"Additionally, it gains the "Cleansing flame" weapon."               no dice "the model gains"
"The model gains a Twin heavy stubber."                              "stubber" no es sufijo conocido
```

Eran 13 ítems en 9 facciones (GH#119). El checker va al revés: coge los **nombres de arma reales**
de la facción y los busca dentro de las descripciones, sin depender de cómo esté redactada la frase.

```
npx jiti scripts/check_weapon_grants.ts
```

**Dos cosas antes de actuar sobre un hit.** Es una lista para revisar, no un veredicto: una
descripción puede mencionar un arma legítimamente para MEJORARLA. Y `effect.grants_weapons` se
resuelve **solo** contra `armory_general.weapons`, así que nombrar un arma que no esté en esa lista
no entrega nada — hay que añadirla ahí primero como entrada solo-concedida (ambos precios `null`,
la convención "Ossific Blades"). El checker también avisa de ese caso.

### Formas de los datos de facción (`scripts/check_faction_shapes.ts`)

`loaders.ts` arma cada facción a partir de unos 20 imports dinámicos de JSON y devuelve el
resultado con `as unknown as FactionData`. Ese cast es necesario, pero significa que **un campo
puede tener la forma equivocada en runtime y el compilador lo dará por bueno igual**.

No es hipotético. `pacts` se inicializaba como `{}` en las 18 facciones sin `pacts.json` aunque su
tipo prometía `Power[]`, así que `data.pacts.find(...)` lanzaba `find is not a function` y tumbaba
la vista de impresión entera en cualquier ejército con un poder psíquico elegido — durante semanas,
en silencio (GH#113).

```
npx jiti scripts/check_faction_shapes.ts
```

Recorre las 21 facciones con el loader real y comprueba que todo aquello sobre lo que el código
llama `.find()` — `prayers`, `pacts`, cada disciplina, cada sección de armería — es realmente un
array. **Ejecutalo tras tocar `loaders.ts`, cualquier fichero de `psychic/` o `armory/`, o el tipo
`FactionData`.** Sale con código distinto de cero al primer problema.

### ¿Una regla de facción está CABLEADA o solo escrita? (`scripts/audit_faction_rule_coverage.cjs`)

Toma cada regla de cada Index (`src/data/factionIndexRules.ts`) y cada Arquetipo, Legado y Trait, y pregunta de cada una:
¿su NOMBRE aparece en algún sitio donde el motor pueda ACTUAR? `src/data/` y `src/types/` no cuentan.

```
node scripts/audit_faction_rule_coverage.cjs            # resumen por facción
node scripts/audit_faction_rule_coverage.cjs --list     # todas las reglas sin cablear
node scripts/audit_faction_rule_coverage.cjs necrons    # una facción
```

**Aparecer no prueba nada. No aparecer prueba que la regla no puede dispararse**: esa es la única
dirección de la que se fía. Existe porque un jugador encontró el *Webway strike* éldar bien
documentado, bien impreso y cableado a nada; ninguna auditoría de datos podía verlo, porque el
dato era correcto.

**La salida es una lista para LEER, no una lista de bugs.** La mayoría son acción de mesa y están
bien como prosa. La categoría que importa es `army-rule`.

De la primera pasada salieron dos guards cuya forma merece copiarse:

- `check_weapon_grants_unit_ability.ts` — "si un modelo lleva X, la unidad gana Y". **"Equipped
  with" es que la dotación lo dé o que lo elijas, NO que esté impreso en la ficha**: todas las
  armas comprables se imprimen, así que la lectura laxa falla en 11 de 12 hojas de Grey Knights.
- `check_named_ward_abilities.ts` — una habilidad que ES una salvación sin decir número
  (*Shield of Faith* de Sororitas, 6+, definida solo en el Index). **Debe seguir ganando el mejor
  valor**, así que un 6+ nunca pisa una salvación mejor, y `Aegis(X+)` debe seguir sin parsearse:
  es una tirada de disipación.

### Mejoras de reliquia (`scripts/check_enhancement_uniqueness.ts`)

Diecinueve reliquias permiten mejorar un arma con una de +6″ Alcance / +1 Fuerza / -1 AP / +1 AT.
Diez dicen además **"Can be taken multiple times"**, y las diecinueve dicen que la mejora es
**única por ejército**.

```
npx tsx scripts/check_enhancement_uniqueness.ts
```

**La línea de unicidad tiene DOS redacciones.** Dieciocho dicen "Every **enhancement** is unique
per army"; el *Vault weapon* de Adeptus Custodes dice "Each **improvement** is unique per army".
Si solo casas la primera, la regla de esa reliquia no se aplica y nadie se entera —
`enhancementsUniquePerArmy()` acepta las dos.

**Una reliquia que admite varias copias necesita que se queden abiertos LOS DOS selectores**, no
solo el de la mejora: la segunda copia también tiene que decir a qué arma mejora. El guard nombra
cada puerta por separado, y es a propósito: una versión anterior buscaba el helper compartido y
pasaba con la puerta de la mejora todavía rota, porque casaba con la del arma una línea más
arriba. Lo destapó conducir el modal de verdad, no la comprobación.

**La regla se aplica dos veces a propósito**: el selector agrisa lo ya cogido, y un validador marca
los duplicados — una lista guardada antes del arreglo lleva uno, y ningún selector puede marcarlo
a posteriori.

### Reglas de despliegue compradas por herida (`scripts/check_deployment_upgrades.ts`)

Cinco facciones venden en su pestaña Index una regla que permite desplegar una unidad de otra
forma, pagando por herida: Eldar/Harlequins **Webway strike**, Dark Eldar **Webway raid**
(Infiltrators, +1/herida, infantería), Custodes **Lightning strike** (Deep Strike, +1/herida o
+4/punto de casco, Infantry/Walker) y Orkos **Tellyporta** (Deep Strike, +1/herida, +4/PC para
vehículos y criaturas monstruosas). Viven en `src/engine/deploymentUpgrades.ts` y se activan por
entrada de lista.

```
npx tsx scripts/check_deployment_upgrades.ts
```

**"For each STARTED 1000 points" es CEIL**, igual que el "or part thereof" orko — el tope se
comprueba a 1000 **y** a 1001 justamente porque este código ya confundió antes la pareja
floor/ceil ("for every 500 points" es floor).

**`computeUnitPoints` recibe `faction` como parámetro OBLIGATORIO y debe seguir así.** Ponerle un
valor por defecto dejaría que una llamada olvidada cobrara de menos en silencio; siendo obligatorio,
el compilador nombra las doce. Pasa `factionForEntry(item, data)`, nunca `data.faction`: una entrada
aliada se cobra con la facción del ALIADO, porque el destacamento aliado elige su propia
personalización.

**`resolveUnit` de `points.ts` es la BÚSQUEDA de la unidad, no un cálculo de puntos.** Sus modelos
llevan el coste base de la ficha y nunca se mueven, así que medir una diferencia de precio por ahí
siempre da cero. Cobra por `computeUnitPoints`, o por el `pts` del resolver.

### "Objective secured!" y los destacamentos aliados (`scripts/check_objective_secured_allies.ts`)

Las Core Rules son tajantes: *"Units that are taken in an allied detachment can never make use of
the 'Objective secured!' rule."* **La habilidad le llega a una unidad por tres vías**, y cerrar
solo una no basta:

1. la concesión automática a toda selección de Troops (`resolver.ts`);
2. el poder de Exarca éldar **Stand firm**, vía `EXARCH_POWER_EFFECTS.unitAbility`;
3. **cualquier ítem de armería cuya descripción entrecomille la habilidad**: el parser genérico de
   `equipMods` las recoge, así que el Mandulian Reliquary de Grey Knights la concede sin
   cableado propio.

Hay una cuarta vía aparente que es solo texto: doce `notes` de arquetipo la prometen y no conceden
nada. Esas se quedan, y `ArmyConfig.tsx` añade debajo una advertencia para el destacamento aliado.

```
npx tsx scripts/check_objective_secured_allies.ts
```

**La puerta debe comparar `factionSource` con la facción aliada ACTIVA, nunca mirar `factionSource`
a secas:** una unidad de suplemento inyectado (Assassins, Horus Heresy) lleva su propio
`factionSource` sin ser un destacamento aliado en sentido de reglas, y conserva la habilidad. El
guard comprueba ese caso, y es justo el que rompe un arreglo descuidado mientras todo lo demás
sigue pasando.

**Si escribes una sonda aquí, pon `slot` en la entrada de lista.** Una `RosterEntry` lleva su
propio slot y `effectiveSlot` lee ese, no `unit.slot` — la primera ejecución de este guard falló su
propio control de Troops por eso, que es exactamente para lo que ese control existe.

### Aliados: la matriz y el destacamento aliado (`check_rulebook_sections.cjs`, `check_allied_rules.ts`)

La sección "Allies" del Core Book le da cuatro cosas al constructor de listas; el resto (auras, qué
transporte puede llevar a quién, el chequeo de Liderazgo de Desperate Allies) pasa en la mesa.

```
node scripts/check_rulebook_sections.cjs
npx tsx scripts/check_allied_rules.ts
```

El primero compara cada celda de `src/data/alliedMatrixTable.ts` (la única tabla, que leen la app y la wiki) con el reglamento.
Siete arquetipos REESCRIBEN una fila de la matriz; esos tienen su propio
guard, `check_ally_matrix_overrides.ts`.

El segundo comprueba el mini-AOP aliado contra la lista del Core Book y que un único o un
"once per army" siga contando una sola vez cuando te alías con tu propia facción. **Si escribes una
sonda con una entrada aliada, dale a la FactionData un mapa `allied`**: `resolveUnit` manda el ítem
aliado a `data.allied[factionSource]`, y sin él toda unidad aliada resuelve a `undefined`, las
comprobaciones se la saltan y un "no hay error" silencioso se lee como un fallo del motor. Los dos
controles de ese guard existen exactamente por eso: una copia debe ser legal, y dos en el primario
deben saltar.

### Visualización de poderes psíquicos (`scripts/check_psychic_display.ts`)

Una entrada de lista guarda poderes, oraciones y pactos como **cadenas con el nombre pelado**;
todo el detalle de reglas (alcance, objetivo, valor de lanzamiento, duración, efecto) vive en los
datos psíquicos y lo resuelve al pintar `src/utils/psychicFormat.ts`. Dos cosas pueden romperlo, y
cada una es invisible para una comprobación que solo mire la otra:

- **Un pool que la búsqueda no recorre.** `GENERAL_DISCIPLINES`
  (`src/data/generalDisciplines.ts`) **no forma parte de `FactionData`** — son las seis disciplinas
  que puede elegir cualquier psíquico del juego. Hay que añadirlo explícitamente a los pools de
  `findPowerByName`. Hubo un tiempo en que no estaba, y sus 31 poderes no resolvían en ninguna de
  las 19 facciones.
- **Un sitio de pintado que nunca llama al formateador.** Hay cuatro: `PsychicModal`, `UnitCard`,
  `PrintView` y `PlayView` (la vista de batalla). La ficha de unidad llegó a formatear oraciones y
  pactos e imprimir los poderes con el nombre pelado.

```
npx tsx scripts/check_psychic_display.ts
```

Comprueba las dos mitades: que cada uno de los ~808 poderes seleccionables resuelve a una línea de
metadatos no vacía **y** que cada sitio de pintado llama de verdad al formateador — quitando antes
los comentarios, porque los comentarios de los componentes nombran justo las funciones que busca.
**Ejecútalo tras añadir una disciplina, un fichero de datos psíquicos o un sitio nuevo donde se
muestre un poder.**

### Tipos de unidad del Core Book (`scripts/check_unit_types.ts`)

La sección "Unit Types" de las Core Rules es casi toda **acción dentro de la partida** — Tank
Shock, arcos de tiro, tabla de daño de vehículo, Hover Mode — y esa parte vive correctamente en la
wiki como prosa. Cuatro de sus afirmaciones cambian algo que posee el **constructor de listas**, y
este guard las comprueba en los 670 datasheets:

- **Monstrous Creature y Monstrous Infantry no pueden entrar en transportes.** Ambos lo dicen bajo
  Movement. Ojo: `"Monstrous Infantry"` **contiene la palabra "Infantry"**, así que un test
  `unit_type.includes('infantry')` lo lee como permiso. Fue un bug real, en 33 unidades.
- **`is_monster` significa Monstrous *Creature*** (o Gargantuan), nunca Monstrous Infantry. El canon
  es la cabecera de precios de cada hoja Army Customisation: `NORMAL | CHARACTER MODELS | MONSTROUS
  CREATURES & VEHICLES`. El flag elige esa tercera columna, así que ponerlo en Monstrous Infantry
  cobra y filtra la unidad como criatura.
- **Ningún vehículo imprime Leadership** — "Vehicles automatically pass Leadership tests as they do
  not have a Leadership value."
- **Todo Walker lleva `is_vehicle`** — "Walker: Acts like Vehicles." Importa porque todas las
  puertas de vehículo del motor (acceso a armería, ámbito de traits, HP vs W, puntos) leen el
  **flag**, no la cadena `unit_type`. Un Flyer cuyo `unit_type` omite "Vehicle" pero tiene
  `is_vehicle` a true es por tanto **correcto**, no un fallo.

```
npx tsx scripts/check_unit_types.ts
```

**Ejecútalo tras editar el `unit_type` de cualquier datasheet o sus flags
`is_vehicle`/`is_monster`/`is_character`, o tras tocar `transportGate.ts`.** Sale con código
distinto de cero y nombra a cada infractor. El "gains Deep Strike" de Jump Pack Infantry es la
quinta afirmación y tiene su propio guard, `scripts/check_jump_pack_deep_strike.ts`.

### Exportar a Tabletop Simulator

Un ejército montado aquí todavía se puede exportar como archivo para Tabletop Simulator (el botón **TTS** de la vista de impresión, `src/utils/ttsExport.ts`). Exporta el ejército ya resuelto — por el mismo `resolveUnitProfile` que usan la ficha de unidad y la vista de impresión —, así que quien lea el archivo nunca necesita una copia del códice. El mod de Tabletop Simulator que lo leía (las carpetas `tts/` y `public/tts/`) se eliminó el 2026-12-21 y se rehará desde cero; está en el historial de git anterior a esa fecha, el botón **TTS** y la exportación se quedan. `TTS_SCHEMA` es la versión del payload: súbela cuando cambie su forma. `_tts_sweep.ts` y `_tts_one.ts` comprueban la exportación.

### Cuándo editar los archivos de legado

`legacies.ts` (top-level) es un dispatcher fino cross-facción — controla **qué disciplinas y plegarias muestra el modal psíquico** según el legado activo, y qué poder extra otorga siempre un legado. Los datos propios de cada facción (acceso a armería, restricciones de marca, mapas de disciplina/plegaria) viven en su `codex_<facción>/legacies.ts`, leídos a través del dispatcher.

- **`codex_space_marines/legacies.ts`** — Editá este archivo si:
  - Añadís una nueva disciplina de legado SM que deba estar bloqueada (agregala a `SM_LEGACY_DISC_MAP` mapeando nombre de disciplina → nombre del legado requerido).
  - Añadís una nueva plegaria que solo aparezca con el Legacy of the Crusader (agregala a `SM_CRUSADER_PRAYERS`).
  - Renombrás un legado o disciplina SM existente.
- **"All Psykers know the "X" psychic power in addition."** (Grey Knights, Genestealer Cults): no hay nada que editar. `legacyPowers`, en el `legacies.ts` de arriba, lee la frase y busca el poder en el códex. Comprobación: `check_legacy_powers.ts`.
- **`codex_<facción>/legacies.ts`** — Editá este archivo para las reglas de acceso a armería de Legados de una facción o restricciones de marca.

Si añadís una nueva facción con disciplinas bloqueadas por legado, creá un archivo `codex_<facción>/legacies.ts` siguiendo el mismo patrón, conectalo en `PsychicModal.tsx`, y registralo en el mapa `FACTION_LEGACY_NOTES` de `legacies.ts` (top-level) si también necesita mostrarse como nota estructurada.

### Estructura de datos (carpetas por facción)

Los datos de facción viven en `data/parsed/<faccion>/` — una carpeta por facción. Dentro: `units/` (ver estructura arriba), `armory/general.json`, `armory/mark_*.json`, `armory/legion_*.json`, `psychic/`, `archetypes.json`, `animosity.json` (solo CSM/CD). Los dos suplementos de Horus Heresy (`horus_heresy_legiones_astartes/`, `horus_heresy_forces_of_the_machine_god/`) tienen el mismo formato que una facción (más `supplement.json` para la armería y lo que no es una unidad) y los archivos de auditoría del parser en `_scratch/` (nunca los carga la app). Los suplementos de Horus Heresy tienen su propia carpeta cada uno (`horus_heresy_legiones_astartes/`, `horus_heresy_forces_of_the_machine_god/`) con `units/` y `supplement.json`; en total hay 21 carpetas de facción.

El loader que ensambla cada `FactionData` es **`src/data/loaders.ts`** — importa los archivos individuales con rutas estáticas (requerido por Vite) y los fusiona. El engine recibe exactamente el mismo objeto que antes; solo cambió la organización de archivos.

**Keywords que una unidad gana del ejército (`grantedKeywords` en `src/engine/keywords.ts`).** El único sitio donde una entrada de la lista gana una keyword que su ficha no imprime (Dominic 2026-11-16: una unidad de Horus Heresy en un ejército Legion CSM con Marca del Caos es "Chaos Space Marine"). Todas las comprobaciones de keywords pasan por ahí: rasgos (`entryHasKeyword` en `store/army.ts` y `engine/resolver.ts`) y Armory (el argumento extra de `effectiveKeywords`). Las nuevas concesiones van ahí, nunca como otro `unit.keywords.includes(...)` suelto.

**Cantidad de modelos limitada por otro modelo, leída de la frase (`src/data/modelRatios.ts`).** "The unit may contain one Runtherd for every 3 Snotling Herd models" y "Per 5 Accursed Cultist models you may set up 1 Torment" limitan una fila de modelos según la cantidad de otra (`ratio_per_n` / `ratio_of` en el modelo; el contador de `UnitCard` y el validador lo aplican). El script de actualización de unidades es dueño de las filas `models` y borra los campos escritos a mano, así que los dos campos se derivan de la frase al cargar la facción: no los escribas en el fichero de la unidad. El mínimo de la propia hoja se mantiene: el "1-3 Torment" de los Accursed Cultists es uno incluido y hasta tres, así que el tope nunca lo baja. Una frase que nombra un modelo que la unidad no tiene no aplica nada y `scripts/check_model_ratios.ts` falla: corrige la ortografía en la hoja.

**"(see Warp Spiders)" muestra el texto de esa ficha (`src/data/seeRefs.ts`).** Una frase del Armory que nombra una regla entre comillas y apunta a una unidad ("gains the "Shunting" ability (see Warp Spiders)") muestra al pasar el ratón el texto de la habilidad de esa unidad, en el constructor (`RuleText`) y en la wiki (`ruleTextHtml`; las unidades salen de `wiki/src/lib/seeUnits.ts`). El ayudante es compartido y llega a la wiki por `wiki/scripts/vendor.mjs`. Una comilla pegada a un dígito es una pulgada, no el inicio de un nombre entre comillas. También resuelve el arma de una unidad ("Warp jaws"), las fichas de drones T'au ("Drone protocols") y un poder psíquico sin comillas antes de "(see Tzeentch psychic discipline)". Guard: `scripts/check_see_refs.ts`.

**Restricciones del Armory leídas del texto del objeto (`src/data/textGates.ts`).** Un objeto cuyo texto limita al comprador ("Kroot only", "Only for Infantry", "Painboy only", "Exo-armor only") recibe su restricción al cargar, a partir de esa frase: `requires_keywords` / `requires_all_keywords` / `excludes_keywords` (tipo de unidad y flags), `requires_unit_names` (la unidad, sus modelos o su promoción ACTIVA) o `requires_owned_item` (otro objeto del Armory en el mismo modelo). Si el objeto ya trae restricción en los datos no se toca, y una frase de rol solo se convierte en restricción si alguna unidad de la facción responde a ese nombre. Tócalo cuando una hoja añada una redacción nueva; las restricciones de Legacy ("Vior'la Sept only") van por `legacyItemAllowed`.

**Añadir una nueva facción:** crear la carpeta + archivos → añadir `case` en `loaders.ts` → añadir a `FACTION_LOADERS` → registrar en `data/factionCatalog.ts` y añadir abreviatura/categoría en `FactionSymbol.tsx` → (opcional) añadir `engine/factions/<faccion>/` si necesita resolver/rasgos/validadores propios. Añadí también la facción a `src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`) y, para la actualización desde las hojas, a `UnwiseGetData/factions.csv`. El motor de la facción va en `src/engine/codex_<facción>/`.

### Por dónde empezar / cómo ayudar

- **`OPEN_QUESTIONS.md`** (raíz del repo) lista lo que el proyecto necesita: **preguntas de reglas**
  (una regla ambigua que necesita una respuesta canónica antes de poder programarse — no hace falta
  saber código para ayudar) y **problemas de código** (bugs de engine/UI que un dev puede arreglar).
- Abre un issue en GitHub con la plantilla correspondiente — **Rules question**, **Code issue**,
  **Data correction** o **Bug report** (`.github/ISSUE_TEMPLATE/`). Responder una pregunta de reglas
  desbloquea la implementación; el mantenedor la cablea.
- El panel **Known Issues** en la app (`src/data/known-issues.ts`) es el tracker de cara al usuario;
  se solapa con `OPEN_QUESTIONS.md` en los problemas de código, pero este último además guarda las
  preguntas de reglas sin responder.

### Efectos de reglas estructurados y primitivos de coste (añadidos v0.51–v0.52)

Algunas reglas no se pueden expresar solo con el texto de la descripción — necesitan campos estructurados que el engine lee. **Vigila el VERBO del datasheet al elegir el campo.**

- **`OptionEffect`** (`types/data.ts`) — va en un `Choice`, un `OptionGroup`, **o un `ArmoryItem`** (`item.effect`). Campos:
  - `stat_mod: [{ stat, delta }]` — p.ej. `+6" M` de una mochila de salto.
  - `adds_unit_types: string[]` — ganancia **aditiva** de tipo. Verbo "**gains** the unit type X". El modelo conserva sus tipos actuales.
  - `set_unit_type: string` — **reemplazo** de toda la línea de tipo. Verbo "**change** unit type **to** X".
  - `grants_abilities: string[]` — reglas especiales concedidas (solo lo que el datasheet dice).
  - Los efectos se aplican en `resolver.ts` (`applyEffect`) y se **deduplican contra el perfil base del modelo** — un tipo o ability que el modelo ya tiene nunca se re-añade. Los stats y abilities entre comillas de un ítem de armería siguen viniendo de `equipMods` (parseo de descripción); `item.effect` solo lleva el cambio de tipo.
  - **Tipo y ability no son lo mismo.** `"Jump Pack Infantry"` es un TIPO de unidad (da Deep Strike); `"Jump pack"` es una ABILITY (no lo da). Modela lo que el datasheet dice literalmente.
- **`OptionGroup.per_model`** — pon `true` en una opción inline O en un grupo `choices[]` normal cuyo datasheet diga "for +X points **per model**" (o "...receive one of the following upgrades **per model**"). El engine de puntos cobra entonces `inline_pts × tamaño de unidad` (inline) o `choice.points × qty × tamaño de unidad` (choices) en vez de una sola vez por toda la unidad. Las opciones inline planas de una sola vez (promover un Sargento) y los grupos "every model may swap X" (cuyo `qty` ya es igual a la cantidad elegida) lo dejan sin poner.
- **`equipMods.ts`** — parsea `+stat`, salvaciones y abilities entre comillas del `desc` de un ítem de armería. Excluye las palabras de tipo de unidad entre comillas (las maneja el sistema de tipos) y deduplica las abilities concedidas contra las abilities base de la unidad.
- **Los caps de equipo de Escaramuza** viven en `validation/alliedArchetypeRules.ts` (dentro del bloque `eng.statCaps`). Enforzan las restricciones del suplemento de Misiones: no ganar 2+ de armadura, 4+ inv o mejor, T8+, arma de Daño 3, ni más de un ítem Único de armería — todo fundamentado en los documentos Missions y Core Rules (`Codex/*.docx`). Añade caps nuevos aquí, no en la UI.

> **Codificación (mojibake):** al editar JSON o TS a mano, mantén los ficheros en UTF-8. Secuencias corruptas como `â€"` (debería ser `—`) entran al copiar-pegar; `scripts/_scan_mojibake.cjs` las detecta. No pegues desde editores de texto enriquecido.

> **Barrido proactivo de bugs:** `scripts/sanity_sweep.ts` importa directamente los módulos reales de datos/engine de producción (ejecútalo con `npx tsx scripts/sanity_sweep.ts`, sin instalar nada) y señala inconsistencias estructurales sin esperar a que un jugador reporte el bug: option groups muertos (`choices: []` en un constraint que espera choices reales), contradicciones `is_character`/`unit_type`, referencias colgantes a nombres de unidad en `engine/archetypes`, entradas colgantes en `slot_to_units`, `replaces` que nombra un arma que no está en la unidad, `variant_link` colgante, y nombres de arma duplicados dentro de una misma unidad. Es un checker ESTRUCTURAL, no de reglas — cada hallazgo necesita revisión humana antes de tratarlo como bug confirmado (ver los comentarios del propio script para los falsos positivos conocidos). Vuelve a correrlo tras cualquier edición de datos que toque esos campos, y sobre todo antes de un push de release.

> **Mantener el canon sincronizado:** `scripts/fetch_codex.cjs` descarga cada hoja de facción directamente de los Google Sheets del autor (los enlaces están en la tabla de hipervínculos dentro de `Codex/Custom40k Core Rules.docx`) e informa, pestaña a pestaña, de cuáles de nuestras copias `Codex/*.ods` están desfasadas. Sin argumentos revisa todo; con nombres de facción, solo esas. `--apply` sobrescribe nuestra copia — a propósito es opcional y por facción, porque **sustituir un .ods significa que esa facción vuelve a estar sin auditar y debe una pasada completa**. Nunca aplicar en bloque.

> **Mantener sincronizados los DOCUMENTOS DE REGLAS:** `fetch_codex.cjs` cubre las hojas de facción y nada más, así que durante mucho tiempo los tres reglamentos podían quedarse desfasados sin ninguna señal — y ocurrió: nuestra copia de las Core Rules estaba en 1.262 mientras el documento en vivo ya iba por 1.264. `scripts/fetch_docs.cjs` lo resuelve. Descarga los documentos de Core Rules, Missions y Planetary Assault desde sus Google Docs en vivo, compara el TEXTO EXTRAÍDO en lugar de los bytes del archivo (Google reexporta un zip distinto cada vez, así que comparar bytes daría un cambio en cada ejecución), imprime la `Rules version` de cada uno y termina con código distinto de cero si alguno difiere. `--write` sustituye las copias desfasadas. Ejecutarlo junto a `fetch_codex.cjs` antes de cualquier trabajo que toque texto de reglas: una regla citada de un documento viejo es peor que no responder, porque parece correcta.

> **Auditar una facción contra su hoja:** `scripts/ods_audit.cjs "Codex/<facción>.ods" <carpeta de facción>` compara la hoja con producción unidad por unidad — filas de modelo (nombre / min / max / stats / puntos), perfiles de arma, la frase `equipped_with`, y nombres y precios de las opciones — e imprime las diferencias sin escribir nada. Un nombre de unidad como tercer argumento revisa solo esa. Hay que leer cada línea y decidirla: la hoja gana en HECHOS, producción gana en SEMÁNTICA, y aquí también salen las erratas del propio autor. Un artefacto de hoja ya resuelto: una celda `No.` como `4-19` se guarda como FECHA, así que la herramienta lee el texto formateado en vez del número de serie — eso no se "corrige" en la hoja.


### Changelog vs Known Issues (importante — separados desde v0.47)

Estos dos archivos tienen propósitos distintos y no deben confundirse:

| Archivo | Qué va aquí |
|---|---|
| `src/data/changelog.ts` | Historial de versiones — una entrada por release; inglés en `changelog.ts`, los otros cuatro idiomas en `changelog.i18n.json` |
| `src/data/known-issues.ts` | Seguimiento de bugs y limitaciones — el estado puede ser `known`, `investigating`, `fixed`, `by_design` o `planned` |

**Antes de v0.47** ambos vivían en `changelog.ts`. Ahora están separados. Si corregís un bug conocido:
1. Abrí `src/data/known-issues.ts`, encontrá el issue por su `id` y cambiá `status: 'fixed'`.
2. Añadí una línea en la entrada de la versión actual en `src/data/changelog.ts` describiendo el fix.

**No** editéis `changelog.ts` para actualizar estados de issues — ya no contiene `KNOWN_ISSUES`.

Reglas de la casa del mantenedor, para que un PR no tropiece con ellas:

- **Una versión nueva se corta solo cuando lo dice el mantenedor**; `CHANGELOG[0].version` es el número de versión. Los arreglos extra van a la entrada actual (como mucho dos entradas por día, agrupadas por tema).
- **El anuncio de la portada muestra solo los arreglos propios de la versión actual**, una cláusula por fila, en los cinco idiomas. Subir `ANNOUNCEMENT_KEY` vuelve a mostrarlo a todos los que lo cerraron, así que un cambio de estilo no lo sube.
- **Las entradas del changelog de más de 30 días se podan** de vez en cuando (git conserva el historial); los Known Issues arreglados de esa edad se ocultan.
- **El texto del changelog va siempre primero en inglés**; todo lo que un jugador vaya a reenviar (una pregunta al autor) se escribe en inglés llano.

### Convenciones de TypeScript

- Sin `any` — usá los tipos de `src/types/`
- Cero errores de TypeScript requeridos — `npm run build` debe pasar
- Preferir tipos específicos sobre amplios; agregar a `src/types/` si una forma se repite
- Sin nuevas dependencias sin discusión previa en un issue

### Agregar un archivo de datos faltante a una facción existente

Muchas facciones tienen archivos todavía vacíos o faltantes. Si querés completar datos de una facción — por ejemplo agregar sus disciplinas psíquicas, una armería de legado o sus arquetipos — usá los templates de abajo. Después de crear o editar cualquier archivo, ejecutá `npm run build` para confirmar que el JSON es válido.

**`archetypes.json`** — arquetipos, legados y rasgos de la facción:
```json
{
  "archetypes": [
    {
      "name": "Nombre del arquetipo",
      "desc": "Texto completo de la regla tomado de la hoja de Personalización de ejército, tal como está escrito."
    }
  ],
  "legacies": [
    {
      "name": "Nombre del legado",
      "desc": "Texto completo de la regla."
    }
  ],
  "traits": [
    {
      "name": "Nombre del rasgo",
      "desc": "Texto completo de la regla.",
      "pts_unit": "5",
      "pts_char": "0",
      "pts_monster": "5",
      "pts_veh": "5"
    }
  ]
}
```
> Columnas de coste: `pts_unit` = modelos normales, `pts_char` = personajes, `pts_monster` / `pts_veh` = Criaturas Monstruosas y Vehículos (columna compartida). Usá `"-"` para no disponible, `"5*"` para costes por Herida/Punto de Casco.

**`animosity.json`** — tabla de animosidad de marcas / matriz de compatibilidad de aliados (solo facciones con marcas: CSM, CD):
```json
{
  "animosity": {},
  "allied": {}
}
```

**`armory/legion_<nombre>.json`** — armería de capítulo, legado o sept:
```json
{
  "name": "Legacy of the Example",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
Después de crear este archivo, registralo en `src/data/loaders.ts` — encontrá el `case` de la facción y añadí la nueva importación y clave en el objeto `legions` que se pasa a `asm()`.

**`armory/mark_<dios>.json`** — armería específica de Marca de Caos (solo facciones Chaos):
```json
{
  "name": "Armería de la Marca de Khorne",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
Registralo en `loaders.ts` bajo el objeto `marks` de la facción.

**`psychic/disciplines.json`** — disciplinas psíquicas:
```json
[]
```

**`psychic/prayers.json`** — plegarias / invocaciones:
```json
[]
```

> **Después de agregar cualquier archivo:** abrí `src/data/loaders.ts`, encontrá el `case` de la facción y asegurate de que el nuevo archivo esté importado y pasado a `asm()`. Los archivos que nunca son importados por el loader nunca son cargados por la app — el archivo solo no es suficiente.

### Eventos y Ligas (`api/events/[action].js`, `src/components/EventsModal.tsx`)

Eventos y ligas gestionados por un organizador, siguiendo el documento de requisitos del autor.
Tres tablas: `events`, `event_players`, `event_games`.

Tres decisiones que el diseño deja cerradas de entrada:

- **Un evento y una liga son la misma fila.** Todo salvo la clasificación es idéntico, así que
  `is_league` solo decide si se generan standings. Una tabla aparte habría duplicado registro,
  aprobación y asignación de lista.
- **Una partida reportada no cuenta hasta que la confirma el RIVAL**, y solo él puede hacerlo — ni
  siquiera el organizador, o la confirmación no significaría nada. Un reporte rechazado pasa a
  `disputed` y el organizador lo sigue viendo.
- **La clasificación se calcula, nunca se guarda.** Una tabla guardada se desincroniza en cuanto
  alguien disputa o corrige una partida.
- **¿Cuándo está abierta la inscripción? Una sola respuesta, `api/_lib/registration.js`.** Las fechas son lo normal y la inscripción no puede durar más que el inicio, tampoco en las ligas; el organizador puede abrirla a mano el tiempo que quiera (`events.reg_reopened_until`), y eso manda hasta que se acaba. Apuntarse, cambiar la lista, editar ese ejército guardado y leer la lista de un rival le preguntan a ella. Comprobación, con los servicios reales y un Postgres en memoria: `node scripts/check_event_registration.cjs`.
- **A un evento privado solo se entra con la invitación** (`invite` en `api/events/[action].js`, `src/components/EventInvite.tsx`). Su código se da al organizador y no sale en ninguna otra respuesta. Comprobación: `check_event_registration.cjs`.
- **Carpetas de los ejércitos guardados.** Una carpeta es un nombre en la lista (`rosters.folder`, `api/_lib/rosterFolders.js`); existe mientras una lista lo lleve. Filtro, orden y grupos están en `src/utils/rosterList.ts`, y las piezas de pantalla en `src/components/RosterFolders.tsx`. Comprobación: `check_roster_folders.ts`.

`is_test` y la acción `reset-test` existen porque la idea es rodar la función en cerrado primero,
con jugadores y listas inventados, y limpiarlo antes de abrirla. Ese borrado es una operación real
desde el primer día, no una limpieza a mano de la base de datos.

**El módulo está capado en alpha**: el botón de la portada está deshabilitado para todos salvo
admins, igual que Campaign.

**⚠ Antes de añadir cualquier endpoint en `api/`, lee la nota del tope de funciones de Vercel.**

### Guards — cuál ejecutar

| Después de tocar… | Ejecutá |
|---|---|
| conteos de modelos / armas, `computeWeaponGroups`, tamaño del escuadrón | `check_row_counts.ts`, `check_sole_row_counts.ts` |
| el nombre de una opción o `replaces` | `check_choice_weapons_match.ts`, `check_weapon_swaps.ts`* |
| acceso a la Armería, acompañantes, armería del campeón | `check_attendants_skip_armory.ts`, `check_equip_scoped_to_champion.ts` |
| el Daemon Prince Ascendido / variantes de todas las marcas | `check_ascended_dp.ts` |
| correcciones del admin frente a datos de la hoja | `check_overrides_do_not_hide_sheet.ts` |
| slots, segundo AOP, HQ de variante | `check_second_aop_needs_full_first.ts`, `check_unit_slot_moves.ts`, `check_variant_hq_slot.ts` |
| una actualización de unidades desde las hojas | `check_unit_update.cjs` |
| Gitfinda | `_gitfinda_test.mjs`, `_gitfinda_time_test.ts` |
| nombres en katakana, encabezados de opciones, traducciones del changelog | `_ja_names_test.ts`, `_headers_test.ts`, `_changelog_align_test.ts` |
| frases de límite, huecos gratis | `check_text_limits.ts`, `check_text_limits_shadow.ts` |
| opciones que nombran un arma | `check_weapon_reference_spelling.ts` |
| guards del CI, línea base | `run_guards.cjs`, `guards.baseline.json` |
| fotos de huecos y filas de armas | `snap.cjs`, `baselines/` |
| fallos de datos de las hojas | `lint_sheet_data.ts` |
| la exportación a TTS | `_tts_sweep.ts`, `_tts_one.ts` |

\* los guards de las secciones de arriba que no están en esta tabla son locales del mantenedor; la regla que fijan está descrita allí.

### Nombres en katakana (`src/utils/localName.ts`, `src/data/names.ja.json`)

Un jugador japonés pidió los nombres en katakana. **Los datos nunca se traducen**: los nombres de unidades, armas y opciones son las claves con las que el motor compara, así que cambiarlos rompería reglas y listas guardadas sin avisar. Un nombre se pasa a katakana solo en el momento de **dibujarlo**, y solo si el idioma es japonés: `nm(w.name)` para nombres, `rl(w.type)` / `rl(w.abilities)` para tipos y habilidades de arma, `eqText(equipped_with)` para la línea de equipo.

- `names.ja.json` es `{ "inglés en minúsculas": "katakana" }` (~4.500 entradas) y es un **trozo aparte que se carga bajo demanda**: los otros cuatro idiomas nunca lo descargan. Un nombre que no conoce se muestra en inglés, nunca en blanco.
- `jaName()` entiende también `Plasma gun - Standard`, `Plasma gun (Standard)`, `A and B`, `Two lascannons`, `The X` y un símbolo final (`ᴹ`).
- La línea de equipo se traduce **por plantilla**, no frase a frase (el 98% tiene el marco `Every X is equipped with: A; B.`), en los cinco idiomas; solo el japonés cambia además los nombres. Una frase que no encaja se muestra como está escrita.
- Para añadir un nombre, añade una línea a la tabla y ejecuta `npx tsx scripts/_ja_names_test.ts`: te dice, para cada unidad, modelo, arma y opción del juego, qué sigue en inglés.
- Un sitio nuevo que dibuje un nombre necesita `nm()` alrededor; nada más.
- **La wiki** traduce al construirse con `wiki/src/lib/loc.ts` (`wn` nombres, `wr` tipos y habilidades de armas, `wp` etiquetas y frases escritas en una página, `wPhrase`, `wRange`, `wEquipped`, `wUnitType`, `wSlot`) y la tabla de etiquetas `wiki/src/lib/phrases.ts`. Reutiliza los ayudantes puros de la app (`src/utils/localName.ts`, `jaProse.ts`, `unitTypeLabel.ts`) y `src/data/names.ja.json`, que copia `wiki/scripts/vendor.mjs`; las disciplinas psíquicas generales también se copian de la app (la wiki tenía su propia copia y se había desviado). Ejecuta `node wiki/scripts/vendor.mjs` antes de `node wiki/scripts/build-all.mjs`, o la wiki se construye con las copias de la vez anterior. Nunca escribas texto en inglés en una página de la wiki: añade una fila a `phrases.ts`.
- **Wiki: qué se genera y qué se escribe a mano.** Las pestañas de Reglas especiales y Habilidades de arma de la página de Core Rules se generan desde el glosario (`src/data/coreRules.ts`) en el orden de las Core Rules (`SPECIAL_KEYS` / `WEAPON_KEYS` en `wiki/src/pages/rules/index.astro`); las reglas de ejército de cada facción salen de `src/data/factionIndexRules.ts`; los textos de arquetipos, Armory, poderes psíquicos y plegarias se traducen línea a línea con `wd()` y `wiki/src/data/data-lines.json` (`{ idioma: { "línea en inglés": "traducción" } }`); `wiki/src/data/rule-fixes.de.json` corrige un texto alemán desfasado. Una línea nueva en inglés en los datos aparece en inglés en las otras cuatro wikis hasta que tenga entrada en `data-lines.json`. El resto de las páginas de Core Rules y Missions se escribe a mano: tras actualizar las Core Rules cambia los bloques en inglés y añade las cuatro traducciones en `wiki/src/data/page-translations/` (`node wiki/scripts/extract-page-strings.mjs` lista los bloques).
- Los demás datos del motor en inglés tienen su propio ayudante de dibujo, nunca un `{x.name}` en bruto: los slots con `slotLabel(lang, slot)` (`src/utils/slotLabel.ts`), los tipos de unidad con `unitTypeLabel(lang, tipo)` (`src/utils/unitTypeLabel.ts`), los nombres de engagement y sus líneas de reglas con `engName`/`engNotes` (`src/utils/engagementText.ts`), el tipo/objetivo/duración de los poderes psíquicos con `powerMetaLine` (usa la tabla de textos) y los mensajes del validador localizan sus valores `{slot}`/`{unit}` dentro de `T()` en `src/engine/validators.ts`. Una etiqueta en inglés escrita a mano en un componente es un fallo: añade una clave a `src/i18n` (en los cinco idiomas).
- Los **encabezados de grupos de opciones** (`g.header`, la frase sobre cada bloque de opciones) se traducen frase a frase con `localiseAbility()` y `src/data/abilityTexts.<lang>.json`, con clave un hash del texto en inglés, igual que un texto de regla. Un encabezado que las hojas reescriben no tiene traducción hasta añadirla; `npx tsx scripts/_headers_test.ts` lista cada encabezado del juego que no la tiene, en los cuatro idiomas.
- **Comprobar que la wiki está traducida:** tras `npm run build` en `wiki/`, `node wiki/scripts/_audit_all_i18n.mjs <idioma>` compara cada página generada con su gemela en inglés y lista las líneas largas idénticas (los nombres de armas y de unidades se quedan en inglés a propósito en alemán, español y ruso); `node wiki/scripts/_audit_page_i18n.mjs <idioma> <ruta>` lo hace para las páginas que elijas. La wiki obtiene sus textos de reglas en alemán de `wiki/src/data/wiki-translations.json` mediante `setRuleOverrides` en `wiki/src/lib/i18n.ts`.

### Redes de seguridad: guards en CI, fotos y el lint de hojas

Tres herramientas detectan una regresión antes que un jugador. Ninguna modifica tus hojas.

- **Guards** (`npm run guards`, `scripts/run_guards.cjs`): ejecuta cada script `scripts/check_*`, de cuatro en cuatro, y compara el resultado con `scripts/guards.baseline.json`. El CI lo ejecuta en cada push y pull request, y un fallo que no esté en la línea base bloquea la fusión. `known_failing` lista los guards que esperan a un autor de hoja (cada uno con su motivo); `needs_local_files` lista los que leen `Codex/` o `scratch_cx/`, que no están en el repositorio, así que el CI los salta. Cuando arreglas un fallo y un guard conocido pasa a verde, el ejecutor imprime `NOW PASSES`: quítalo de la línea base. `--only <nombre>` ejecuta los guards cuyo nombre de archivo contiene ese texto. Dos de ellos vigilan una clase de bug y no una regla: `check_every_option_changes_something.ts` compra cada opción de cada unidad con el store y el resolutor reales y falla con una opción NUEVA que no cambia ni los puntos ni el perfil (las 149 de hoy, casi todas líneas de texto, están en `scripts/baselines/dead_options.txt`; ejecútalo con `--update` tras actualizar hojas), y los tests de traducción (`_changelog_align_test`, `_headers_test`, `_ja_names_test`) mantienen los cinco idiomas al día. `check_no_option_breaks_validation.ts` hace lo mismo con el validador (cada opción comprada sola no debe hacer que imprima un error NUEVO; línea base `scripts/baselines/option_validation.txt`), los dos barridos activan el rasgo, arquetipo o legacy que necesita cada opción, y el CI también compila la wiki en sus cinco idiomas (job `wiki`). Un nombre de paso con dos puntos y un espacio ("warning only: ...") es un error de YAML que hace que GitHub rechace todo el flujo, así que `scripts/check_workflows_parse.cjs` lee cada archivo de `.github/workflows` en la misma ejecución; ponle comillas a esos nombres. `scripts/check_render_every_card.ts` dibuja la tarjeta de cada unidad de cada facción (tamaño por defecto y máximo, cinco idiomas) y la vista de impresión de un ejército completo por facción con el almacén y los componentes reales, y falla si una tarjeta lanza un error: la clase "pantalla en blanco", que ninguna otra comprobación dibuja. `scripts/check_no_machine_paths.cjs` falla si un script lleva una ruta de un solo ordenador. Todas las tareas de GitHub usan la versión de Node escrita en `.nvmrc`; usa la misma, o una comprobación puede pasar en tu equipo y fallar allí.
- **Fotos** (`npm run snap`, `scripts/snap.cjs`): mide los huecos y cada mensaje del validador para cada unidad de cada facción, y las filas de armas resueltas de cada unidad, y lo compara con `scripts/baselines/`. Tras un cambio en `src/` debe decir `identical`; si no, lee las líneas que imprime, porque eso es lo que el cambio hizo en el juego. Una actualización de hojas mueve las líneas base de forma legítima: revisa las líneas y ejecuta `npm run snap:update` en el mismo commit.
- **Lint de hojas** (`npx tsx scripts/lint_sheet_data.ts [facción ...]`): lista los fallos de los datos cargados que acaban siendo reportes de bugs: nombres con espacios sobrantes, líneas "equipped with" cuyo sujeto no nombra ningún modelo de la unidad, armas sustituidas que no están en la unidad, armas concedidas que no existen en ningún sitio, modelos sin estadísticas, y opciones escritas para toda la unidad en un escuadrón de vehículos o andadores sueltos ("Must pick two weapons" en un escuadrón de 2 Dreadnoughts: escribe "Every model must pick two weapons"), y la misma arma (nombre, alcance, tipo, F, AP, D) con habilidades distintas en dos unidades de una facción (Lascannon AT(2) aquí, AT(3) allí): no siempre es un fallo, así que pregunta al autor. Ejecútalo tras cada actualización de hojas; su salida es lo que envías a los autores. El CI ejecuta `--check` como aviso: un fallo NUEVO aparece ahí pero no bloquea la fusión; `--write-baseline` acepta los hallazgos de hoy. También lista, como aviso, cada opción que nombra un arma con otras mayúsculas o espacios que la fila del arma (el cargador ya la apunta a la fila correcta, así que nada se rompe; registra cada corrección en `weaponReferenceCorrections`).
- **Hojas contra datos** (`node scripts/check_sheets_vs_data.cjs`): compara cada hoja de facción de `Codex/` con los datos (unidades, objetos de Armería, precios y textos, arquetipos, legacies, traits, poderes psíquicos) en unos 15 segundos. Las diferencias ya leídas y aceptadas están en `scripts/baselines/sheet_differences.txt`; una nueva falla. Ejecútalo tras cambiar una hoja (`--live` lee las copias que descargó `fetch_codex.cjs`), corrige los datos y acepta con `--update` solo lo que sea una errata de la hoja u otra forma de escribir lo mismo. El CI lo salta porque las hojas no están en el repositorio.

### Reglas leídas del texto de la hoja: ward, bonus de alcance, "no paga traits"

- **Ward save.** `wardSaveIn` (`src/engine/equipMods.ts`) es el único lector. Un ward que solo vale en un momento o contra ciertos ataques ("as long as", "while within 3\"", "against ranged attacks", "once per game") no es el ward de la miniatura y queda como texto.
- **¿De quién es, y cuándo?** `grantText.ts` lee frase por frase el texto de cada objeto, opción, Trait y habilidad. Al perfil solo llega lo que el portador tiene siempre; "a chosen unit gains...", "once per game..." y "against ranged attacks" se quedan como texto. Una redacción nueva va ahí, nunca en la vista que la muestra mal. Comprobación: `check_own_ability_lines.ts`.
- **¿En qué se ha convertido, y qué hace la regla?** Un modelo mejorado a Techmarine, Apothecary, psíquico o sacerdote recibe ese rol en un solo sitio (`addRole` en `keywords.ts`), y todo lo que dice "Only for ..." lo sigue. Una regla dada por su nombre toma el texto de `namedRule.ts`. Comprobación: `check_named_rules.ts`.
- **Qué tiene una unidad, en todas las vistas.** `ownAbilityLines` (`src/lib/battleProfile.ts`) es la única lista de habilidades de una unidad: las de la hoja, menos las de mejoras no compradas (`upgradeLines`, `src/lib/upgradeGroups.ts`), más las compradas. La usan la ficha, las impresiones, la vista de batalla y la exportación a Tabletop.
- **¿Qué Marcas tiene?** Preguntá a `marksOf` (`src/engine/marks.ts`); no escribas `unit.locked_mark ?? item.mark`. El Ascended Daemon Prince y el campeón de la Black Crusade tienen las cuatro. Comprobación: `check_marks_one_answer.ts`.
- **¿Cuánto cuesta?** Preguntá a `itemPrice` (`src/engine/itemPrice.ts`). Para quién es cada precio impreso (personaje, monstrous creature, vehículo, Dynasty Scion...) está en `src/data/armoryColumns.ts`, copiado de la cabecera de cada pestaña de Armory; la wiki imprime las mismas cabeceras (`wiki/src/lib/armoryPrice.ts`). Comprobación: `check_armory_columns.ts`.
- **Una regla se redacta una sola vez.** El texto que sale al tocar una regla de códex es la línea de su pestaña Index (`INDEX_WORDED` en `src/data/coreRules.ts`); no escribas una segunda versión. Comprobación: `check_rules_one_text.ts`.
- **Los resúmenes escritos a mano se quedan viejos.** Las páginas Core Rules y Missions de la wiki, el Manual de Campo (`CheatSheetModal.tsx`) y `src/data/ttsGame.ts` están escritos a mano. `check_rulebook_sections.cjs` guarda una huella de cada sección del reglamento y, cuando una cambia, dice qué textos hay que releer; releelos y ejecutalo con `--update`.
- **¿Cuándo se reconstruye la wiki?** `wiki/scripts/should-skip-build.sh` compara todo lo ocurrido desde el último despliegue de la wiki con los archivos que copia (`node wiki/scripts/vendor.mjs --list`). Comprobación: `check_wiki_rebuild.cjs`.
- **"One weapon gains..."** Qué armas puede mejorar un objeto lo leen `weaponTargetKind` / `requiresWeaponTarget` (`src/engine/equipMods.ts`), y qué les da, `readChosenWeaponEffect`. Una redacción nueva va ahí, no en una lista de nombres. `check_weapon_target_items.ts` compra cada objeto y mira la fila del arma.
- **Lo que vende una opción.** `src/data/soldWeaponProfiles.ts` da a la ficha el perfil de la Armory de un arma que la hoja vende sin fila propia. `check_sold_weapon_profiles.ts` compra cada opción y comprueba que la munición de pago no sale antes. `check_archetype_slots.ts` prueba cada frase de arquetipo que mueve unidades de slot.
- **Antes de retirar una comprobación que falla, leé la hoja.** Dos de las retiradas en noviembre por antiguas tenían razón: una había detectado lo del Ascended Daemon Prince.
- **Bonus de alcance de un trait.** Usa `weapon_range` (todas las armas a distancia) o `weapon_range_by_name` (las armas que nombra la hoja, comparadas con el nombre del arma). No dejes un aumento de alcance solo como frase `unit_ability`.
- **"They do not pay points for any army traits".** `paysNoTraitPoints` (`src/engine/textLimits.ts`) lee la frase de la ficha; la unidad conserva los traits y no los paga.
- **¿Es seguro abrir esta lista?** Una lista la puede escribir cualquiera. `cleanSavedList` (`src/engine/savedList.ts`) deja pasar solo los campos de una lista y convierte cada cantidad en número; un campo nuevo de `ArmyState` hay que nombrarlo ahí o la app no compila. No construyas HTML a partir de texto (`dangerouslySetInnerHTML`): que lo dibuje React. Comprobación: `check_shared_list_safety.ts`.
- **"Can not be selected without having an Overlord in the army."** Se lee en cualquier ficha que la imprima (`requires`), sin lista a la que apuntarse. Un Lord que compró "upgraded to an Overlord" cuenta como Overlord (`entryNames`). `check_sheets_vs_data.cjs` avisa de una línea de restricción que falte en los datos ("rule line not in the app"): añádela a `option_groups` de la unidad, al final. "Can't be selected without a Platoon Command Squad." es la misma frase para una unidad que tiene que ir vinculada a él: `platoonRatios.ts` comprueba el vínculo y un arquetipo la levanta con `waivesRequiredUnit`.
- **Una Legacy que nombra sus Traits** (The Holy Trinity). Se añade en `src/engine/forcedTraits.ts` (nombres y precio fijo); la store, el selector y el destacamento aliado lo leen de ahí.
- **Objetos que se excluyen entre sí** ("Can not be taken together with other plagues", "Limit one crest per model"). `src/engine/itemFamilies.ts` lee la familia del texto del propio objeto; la Armería y el validador lo usan, así que un objeto nuevo solo necesita la frase.
- **¿Qué armadura lleva, y quién cabe en un transporte?** Preguntá a `wornArmour` (`src/engine/armour.ts`) y a `canBoard` (`src/engine/transportGate.ts`); los dos leen las palabras de la hoja ("Gravis armor only", "transport capacity of 10 infantry models or 1 Dreadnought"). No escribas un `armourKeyword` a mano. Comprobación: `check_armour_and_transports.ts`.
- **Los mensajes del validador** pasan por `T('clave', {...})` con el texto en los cinco idiomas; `scripts/check_validator_messages_translated.cjs` falla si hay inglés escrito en el código.
- **Las listas de habilidades de arma** las lee `normaliseAbilityList` (`src/data/coreRules.ts`), aplicada a cada arma al cargar una facción y también en la wiki: una coma olvidada, un espacio antes del valor u otra forma de escribir el nombre no necesitan arreglo en los datos. Añade una escritura nueva a `ABILITY_SPELLINGS` solo si las Core Rules no dejan duda de que es la misma regla.
- Comprobación: `npx tsx scripts/check_sororitas_gh347_350.ts`.

### Cuando algo falla (`ErrorBoundary.tsx`, `src/lib/crashReport.ts`)

Cada ficha de unidad, el cuadro de validación, las ventanas grandes y la página entera están dentro de un `ErrorBoundary`. El de la página deja primero que la autorreparación de `index.html` borre una versión caducada y recargue una vez; solo muestra su panel si vuelve el mismo error. «Enviar informe» abre un issue público de GitHub por fallo (etiqueta `crash`) y las listas siguientes llegan como comentarios. Nunca añadas el nombre del ejército, datos de la cuenta ni un libro en borrador: `scripts/check_crash_report.ts` lo comprueba con todas las facciones.

### Lint y la vigilancia diaria de las hojas

- `npx eslint src --quiet` se ejecuta en el CI y bloquea los errores reales (hooks fuera de orden, componentes recreados en cada render). Los consejos de estilo son avisos, ver `eslint.config.js`.
- `watch-sheets.yml` ejecuta cada día `scripts/watch_sheets.cjs` contra las hojas y los documentos públicos y mantiene un solo issue con la etiqueta `sheet-update`. Cuando los cambios de una hoja estén en la app y `Codex/` tenga la copia nueva, ejecuta `node scripts/watch_sheets.cjs --update <facción>` y sube `scripts/baselines/sheet_rows.json`; el issue se cierra solo.

### Dónde está ahora lo de los archivos grandes

`resolver.ts` conserva el perfil de la unidad; `loadout.ts` dice qué armas lleva, `weaponGroups.ts` monta la tabla de armas y `weaponBoosts.ts` cambia sus filas. `ArmoryModal.tsx` usa `ArmoryRows.tsx` y `armoryPrices.ts`; `UnitCard.tsx` usa `UnitCardTables.tsx` y `unitCardIcons.ts`; `PrintView.tsx` usa `PrintCards.tsx`, `PrintPages.tsx` y `printTheme.ts` (símbolos y colores de facción). Lo que exportaba `resolver.ts` se puede seguir importando desde ahí.

### Una compra llega a tantas miniaturas como se han pagado

Cuando pueden comprar varias miniaturas de una unidad, cada copia de la Armory es para una sola, empezando por los líderes. `src/engine/armoryCopies.ts` dice quién compra, cuántas copias caben y cuáles sobran; `src/engine/weaponShares.ts` reparte una fila de arma entre las miniaturas que tienen la mejora y las que no; `src/lib/weaponRows.ts` da las mismas filas a la ficha, la vista de batalla, la lista impresa y la exportación a Tabletop. No apliques nunca un objeto a `item.size` miniaturas. Comprobación: `npx tsx scripts/check_armory_copies.ts` compra objetos en todas las unidades de todos los códices.

Comprobación de las ventanas de la Armory: `npx tsx scripts/check_armory_windows_open.ts` abre todos los botones de Armory, Veterano y Equipo de vehículo y falla si alguno sale vacío.

### Reglas de ejército, Traits y arquetipos con las palabras de la hoja

Lo que hace una regla del Index, un Trait, un Legado o un arquetipo se lee de su frase, y lo que imprime la ficha es esa frase. Nunca escribas en el código un resumen de una regla.

- `src/engine/indexEffects.ts`: las "Special rules" del Index (`src/data/factionIndexRules.ts`, que genera `node scripts/gen_index_rules.cjs --write` después de `fetch_codex.cjs`). `armyResource` cuenta "for every 500 points of game size". `src/engine/alliedSecured.ts`: el "Objective secured!" del aliado. Comprobación: `check_index_rules.ts`.
  El mismo comando lee las reglas que un códex imprime en una pestaña propia (Acts of Faith, Animosity of the Gods, Legendary Retinue, las tablas de Daemonkin); `check_sheet_tabs_shown.cjs` falla si una pestaña no sale en ninguna pantalla. Un arquetipo se describe solo con su `desc` de la hoja: no escribas notas al lado.
- `src/engine/say.ts`: una frase que muestra el motor (por qué una unidad sale apagada, cuáles no ocupan slot) es `say('clave', {...})`, nunca inglés en el código. `check_validator_messages_translated.cjs` lee el motor y las pantallas; `check_army_texts_translated.ts`, los textos de las hojas.
- `src/engine/optionCaps.ts` (`armyExtra`): lo que el resto del ejército suma al límite de una opción, como "one weapon per HQ selection". `takenFromSameList` cierra las demás casillas de una misma lista impresa ("May be upgraded to one of the following: Priest, Psyker"): pon el mismo valor `one_of` en esos grupos del JSON de la unidad.
- Tablas de Traits (`codex_<facción>/traits.ts`): solo efectos. `{ type: 'own_text' }` imprime la frase de la hoja; `namedOwnText` (`src/engine/loadout.ts`) hace lo mismo con un objeto o un poder, y `markAbilityLine` (`src/lib/markMods.ts`) con una Mark. Comprobación: `check_own_words.ts`.
- `src/engine/closedArmory.ts`: lo comprado en una Armory que ya no está abierta (Mark, Legado, Trait, arquetipo), en todos los códices y en los dos destacamentos. Comprobación: `check_closed_armories.ts`. También avisa del equipo de una unidad cuya hoja no le da ninguna Armory (`mayBuyGear`).
- `src/engine/borrowedDaemonWeapon.ts`: la Daemon weapon de "Path of Damnation".
- `src/engine/archetypes/dataPatch.ts`: las hojas de datos tal como las cambia un arquetipo. `weaponExchanges` lee "must upgrade their X to a Y for +N points" y toma el perfil de Y de la Armory. `validation/archetypeComposition.ts` comprueba lo que exige un arquetipo. Comprobación: `check_archetype_demands.ts`.
- Las traducciones van frase por frase (`localiseAbility`): añade a `src/data/abilityTexts.<lang>.json` solo las frases que cambiaron. `check_own_words.ts` lista las que faltan.

### Dos destacamentos, un solo juego de reglas

El ejército principal y el destacamento aliado tienen cada uno su códice y su personalización. `src/engine/detachment.ts` dice a cuál pertenece una unidad (`codexFor`, `stateFor`, `broughtFrom`); pregúntale a él en vez de comparar `factionSource` a mano. `src/engine/catalogue.ts` da las unidades que puede elegir un destacamento, `src/engine/validation/detachmentRules.ts` valida un destacamento (se ejecuta una vez por cada uno) y `src/hooks/useSupportCodices.ts` carga los códices que abre un arquetipo o Legacy. Comprobaciones: `check_allied_parity.ts`, `check_allied_same_rules.ts`.

Las pantallas siguen la misma regla: `UnitCard`, `ArmoryModal`, `PsychicModal`, la lista impresa y la vista de batalla piden una sola vez, al principio, el códice y la personalización de la unidad, y nunca leen `store.archetype` ni el códice principal para una unidad. `datasheetCodex` es el códice en el que está impresa la ficha (poderes, Drones), `hostCodex` el ejército en el que sirve la unidad ("if the squad is part of a Space Marine army"), y las reglas impresas salen de `detachmentsOf`, una vez por destacamento. Comprobación: `npx tsx scripts/check_allied_screens.ts` dibuja las mismas unidades como ejército principal y como aliado y compara lo que ve el jugador.

**Las reglas se leen de su texto.** Si un objeto, rasgo o arquetipo nuevo no hace nada, mira primero aquí:

- `src/engine/traitScope.ts`: a qué unidades llega un rasgo ("Only for creature models and Walkers that do not already have a 4+ armor save"). Los efectos en los `traits.ts` llevan `applies_to: 'all'`; el límite sale del texto. Los rasgos se vuelven a cobrar en un solo sitio, el `set` de `src/store/army.ts`, tras cada cambio del ejército. Comprobación: `check_trait_scope.ts` falla si una hoja trae una frase que no sabe leer.
- `src/engine/chosenWeaponText.ts`: los objetos que mejoran un arma elegida preguntan cuál. Comprobación: `check_weapon_target_items.ts`.
- `src/engine/equipMods.ts` (`armourSaveIn`, `parseOptionText`): salvaciones, blindaje y atributos en el texto de objetos y opciones. Comprobación: `check_item_text_effects.ts`.
- `src/utils/numberWords.ts`: números escritos ("up to three"). No añadas otra lista de números en palabras.
- Arquetipos (`src/engine/archetypes/`): declara la frase, nunca la unidad en el motor. `requiresHqUnits` (HQ obligatorios), `requiresItems` (equipo sin el que la unidad no puede ir), `grants` (habilidades que da), `maxMovement`, `lowMoveMustEmbark`, `troopsCount: 'supplement'` (solo cuentan las Troops del suplemento), `grantsAssassin`, `choiceBeside`. Comprobación: `check_archetype_text_effects.ts`; añade una línea por cada arquetipo nuevo.
- Nada de lookbehind (`(?<=`, `(?<!`) en expresiones regulares dentro de `src/`: iOS anterior a 16.4 deja la página en blanco. Comprobación: `check_no_lookbehind.cjs`.

### Opciones de cambio y objetos que mejoran armas

- `src/engine/swapPool.ts` responde "cuántos modelos pueden hacer todavía este cambio": lee en la frase de equipo quién lleva el arma, reparte el cupo entre las opciones que cambian la misma arma y calcula "All remaining models may swap..." con lo que dejan las demás (nunca se guarda como número). `src/engine/optionCaps.ts` da el máximo de cada contador. La tarjeta, el store, el precio, la tabla de armas y la comprobación del ejército preguntan a estos dos; no cuentes modelos en ningún otro sitio. Comprobación: `npx tsx scripts/check_swap_pools.ts`.
- `src/engine/weaponBoostText.ts` lee del propio texto del objeto qué hace a las armas ("All arc weapons of the model gain...", "The Immolator's Twin heavy flamer gains..."); `weaponBoosts.ts` lo aplica. Un objeto nuevo con esa redacción no necesita código. Comprobación: `npx tsx scripts/check_weapon_boost_text.ts`.
- `ownerModels()` en `swapPool.ts` dice de qué modelo es una opción en la tabla de armas: las filas que marcan los datos, o el modelo ascendido con el que empieza su frase ("The Exarch can swap..."). Comprobación: `npx tsx scripts/check_promoted_model_rows.ts`.
- `src/engine/validation/archetypeComposition.ts` es la única revisión de qué unidades admite un arquetipo, para el ejército principal y para el aliado. Solo juzga el códex propio del arquetipo, nunca las unidades que trae de un suplemento. Comprobación: `npx tsx scripts/check_archetype_composition.ts`.
- `src/lib/wardSave.ts` es el único cálculo de la salvación de ward (`wardSave()` es `wardSources().value`). Comprobación: `npx tsx scripts/check_ward_save.ts`.
- `src/engine/loadoutText.ts` contiene la lectura de "Every X is equipped with: ..." (también "Xs and Ys are ..." y "... is additionally equipped with"): `loadoutOf(unit, model)` es lo que lleva de inicio un modelo. `loadoutSpeaksOf` (`src/engine/loadout.ts`) dice si una frase habla de alguien que está en la unidad tal como está montada (una mejora no elegida no es nadie): lo preguntan la línea de equipo, las tablas de armas y las armas que se llevan. Comprobación: `scripts/check_upgrade_loadouts.ts`.
- `abilitiesOf()` en `src/lib/weaponRows.ts` escribe la columna de habilidades de un arma para la ficha, la impresión, el modo batalla y la exportación a Tabletop; no juntes tú las habilidades ganadas. Lo que la hoja llama acumulativo se pasa como `cumulative Sunder(1)` y `abilityMerge.ts` lo suma al mejor valor. Un poder de Exarch de Eldar se lee de su frase (`readModelWeaponsAbility()` en `weaponBoostText.ts`). Comprobación: `npx tsx scripts/check_weapon_abilities_once.ts`.
- `src/engine/weaponLedger.ts` dice de quién es cada arma: una fila tiene lo que sus modelos llevan de inicio, más lo que dan las opciones (`weaponsOfChoice()` en `optionWeapons.ts`), más lo comprado, menos lo cambiado. No preguntes "¿esta compra es del líder?" en ningún otro sitio. Comprobación: `npx tsx scripts/check_option_weapon_counts.ts`.
- Una opción con el nombre de una fila de la tabla de perfiles (`variant_models`) ES ese modelo (`choiceVariant()` en `points.ts`), y las reglas escritas bajo el nombre de un especialista son solo suyas (`upgradeGroups.ts`): no las copies en la opción.

### Frases de límite que imprime una ficha (`src/engine/textLimits.ts`)

Una línea de opción de la ficha sin nada que elegir puede ser un límite: "Only one Shield-Captain per army." (`unique`), "For every Dracon (HQ) selection, the army may include one Kabalite Trueborn unit." (`cap`) o "For each HQ selection, one Preacher may be selected that does not occupy an Elite slot." (`free`). Un solo módulo las lee, así que la hoja es la única fuente; antes cada una era una función escrita a mano por unidad y una frase nueva se quedaba como texto hasta que alguien lo notaba. Dos unidades que imprimen la MISMA frase `unique` (los dos Shield-Captain de Custodes) comparten un solo tope. `TEXT_DRIVEN` en ese fichero lista las unidades que el lector hace cumplir hoy (la pareja de Shield-Captain, Court of the Archon, Kabalite Trueborn, Preacher, y las unidades de hueco gratis ancladas a unidades con nombre o al tamaño de partida: Servitors, Sub-Commander, Ethereal Guard, Cryptothralls, los escoltas y el Shaper de los Kroot, Spiritseer, Cultist Firebrand, los nueve élites de Genestealer Cults, Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood, Voidmaster, Hexmark Destroyer y Slaughterbound ("For each Lord or Skorpekh Lord, a Hexmark Destroyer can be chosen that does not occupy an elite slot.", "For every \"Eightbound\" unit, you may select one Slaughterbound without using up an Elite slot."; los nombres ancla del Hexmark son nombres exactos de unidad, véase `EXACT_ANCHORS`); la última redacción también se lee de una línea de habilidad como "Concession: One unit of Crusaders can be selected for each Missionary or Preacher ..."). Una frase de tamaño de partida conserva su redondeo: "For every 500 points of game size" redondea hacia abajo y "For each started 500 points" hacia arriba, y el Commissar se ancla a las selecciones de Infantería (`infantryAnchored`). Las funciones `compute...FreeSlots` de `src/engine/freeSlots.ts` siguen funcionando para las demás unidades: mueve una unidad a `TEXT_DRIVEN` (y borra su función) solo cuando `npx tsx scripts/check_text_limits_shadow.ts` muestre que el lector la reproduce y una foto del uso de huecos de todas las unidades salga idéntica antes y después. No pongas nunca una unidad que una función antigua ya cubre: se contaría dos veces. Una hoja que escribe el límite con otra redacción no se lee: pide al autor la frase habitual.

### Grupos de opciones del script de las hojas: lo que normaliza el cargador (`src/data/loaders.ts`)

El script que convierte las hojas en ficheros de unidades escribe cada línea "Every X may..." como un grupo simple, y la app no puede arreglar una hoja desde dentro, así que algunas formas se normalizan al cargar la facción. No edites a mano los ficheros de unidades generados para esto: añade o ajusta la regla en `loaders.ts` y avisa al autor de la hoja cuando el fallo esté en la hoja.

- `normaliseEveryModelPick`: un grupo con el encabezado "Every Mek Gun must select one weapon" es una elección para CADA modelo. Ejemplo: Mek Gunz de Orks; al pasar de 1 a 2 se quedaba UNA arma; ahora el grupo es `per_model` y el número de armas y el precio siguen el tamaño de la unidad.
- `normaliseMustPickPerModel`: "Must pick one weapon from this list" en una unidad de varios modelos es una elección por CADA modelo (`every`), como en la Field Ordnance Battery. Ejemplo: los Lancebreakers de Knight Households (equipos de 1-4) salían del script como una sola elección para todos los equipos.
- `linkSharedCapGroups`: la regla de la hoja "Any number of models may do one of the following" se escribe como varios grupos. Reciben `shares_cap_with` (los índices de los otros) y `setOptionQty` en `src/store/army.ts` mantiene el total en el tamaño de la unidad. Ejemplo: Boyz, "Replace their Choppa and Slugga with a Shoota" y "Be additionally equipped with a Shoota" juntos no pueden pasar de 10 en una unidad de 10.
- `requires_choice`: un intercambio por un arma que el modelo aún no tiene (Boyz: "two Boyz equipped with a Shoota may swap it") se queda en la tarjeta, apagado y con sus opciones y precios a la vista, hasta que se toma la opción que necesita. Nunca ocultes una regla que la hoja muestra.
- `normaliseWeaponReferences`: una opción que nombra un arma ("Warp autopistol and Chainsword may be replaced") encuentra el arma de la unidad aunque la hoja use otras mayúsculas o espacios ("Warp Autopistol", "Shardlauncher "). Solo lo que lee el motor (`replaces`, `removes_weapons`) se apunta a la escritura de la fila del arma; los nombres que se dibujan quedan como los escribió la hoja. Ejemplo: los Tzaangors de Chaos Space Marines que cambian al Eldritch shield y Tzaangor blade ahora pierden su Warp autopistol. Guard: `check_weapon_reference_spelling.ts`.

### Rasgos que son una mejora, no un bonus general (`OPT_IN_TRAITS`, `src/store/army.ts`)

"Purity above All" (Apothecary) y "Sons of Mars" (Techmarine) de Space Marines, y "Abhuman Auxiliaries" de la Guardia Imperial, son una casilla en cada unidad que los usa, y solo esas unidades pagan. Para añadir uno, pon su nombre en `OPT_IN_TRAITS` y, si tiene condición, en `optInTraitApplies`. Ejemplo: Sons of Mars solo se ofrece en infantería que no sea personaje y pueda llegar a la Armería.

### Mejora de arma comprada por un sargento (`championBoostSelIds`, `src/engine/resolver.ts`)

Un objeto de Armería como el "More Boom!" de Orks (+2 de Fuerza) comprado para el Nob o un Sargento cambia solo SU copia del arma: el resolver le da una fila de una miniatura con su propio nombre y deja en paz la fila de la escuadra. Quién lo compró lo decide quién puede: un precio solo en `p_char`, o una unidad donde solo el campeón tiene acceso a la Armería (Flash Gitz).

### Poner al día los ficheros de unidades ("Run unit update")

El botón del panel de Inquisitor lanza la Action `update-units.yml`, que abre un pull request y nunca sube a `main`. Solo reescribe unidades; la Armería, Army Customisation, los arquetipos y los poderes psíquicos se siguen a mano desde la hoja. Tras mergear, sube la versión de la facción en `src/data/factionCatalog.ts` solo cuando esas partes también coincidan, y renombra `Codex/<Facción> X.ods` (`node scripts/fetch_codex.cjs <facción>` avisa cuando cambia la versión).

### Guías para los casos complejos

**1. "La app muestra algo distinto de la hoja"** (el reporte de los Boyz, noviembre de 2026)
1. Comprueba qué versión usa el jugador: la etiqueta de versión en la esquina (por ejemplo `v1.88g`) y luego un refresco forzado (Ctrl+Shift+R); el service worker puede servir una versión vieja.
2. Compara la hoja con los datos: `node scripts/fetch_codex.cjs <facción>` dice si la hoja viva cambió; lee las líneas OPTIONS de la hoja frente a los `option_groups` de la unidad.
3. Abre la app, añade la unidad y lee la tarjeta (en el panel del navegador, `get_page_text`). Los datos pueden coincidir y la tarjeta ocultar una regla: busca `requires_choice`, `available_if`, `requires_trait`, `variant_link`.
4. Decide dónde está el fallo: la hoja (avisa al autor, nunca lo parches por fuera), una forma que el script escribe mal (`loaders.ts`), la tarjeta (`UnitCard.tsx`) o el motor (`resolver.ts`, `points.ts`).

**2. Una opción que depende de otra elección** - qué campo usar
- El intercambio necesita un arma que el modelo solo recibe de otro grupo: `requires_choice` (Boyz: el cambio por Big shoota necesita una Shoota).
- Tomar esta opción baja el tope de otro grupo: `reduced_when_selected` (Warbuggy: tres armas pequeñas, una si tiene arma grande).
- Dos grupos son en realidad una regla de la hoja ("do one of the following"): `shares_cap_with` (Boyz: los dos grupos de Shoota comparten el tamaño de la unidad).
- Un modelo de la escuadra se promociona: `variant_link` (Boyz: un Boy pasa a Nob).
Tras el cambio, prueba la unidad en la app y lleva cada contador a su límite.

**3. Probar y subir un cambio**
1. `npm run build` debe pasar. Para un cambio visible, arranca el servidor de vista previa, añade la unidad y lee la tarjeta; nunca te fíes solo de los datos.
2. Para subir solo una parte mientras otros commits siguen en local, crea un worktree desde `origin/main`, aplica solo esos ficheros, sube desde ahí y deja tu rama como está.
3. No subas sin el visto bueno del dueño, y sube la clave del banner y la letra de revisión al subir, no antes.

### Un objeto de Armería que pide dos elecciones, y una unidad que no gasta su slot

- **Dos elecciones con nombre en un mismo objeto** (Eldar "Paragon of war": "It must chose two Exarch powers"): los dos nombres viajan juntos en `ArmorySelection.chosenPower` como `"A + B"`. El modal de la Armería muestra dos selectores y no deja añadir el objeto con uno; `getActiveExarchPowers` en `src/engine/resolver.ts` separa el texto. Usa la misma forma para cualquier objeto nuevo que deba elegir dos cosas.
- **Una unidad que "no gasta slot"** (Necrons Catacomb Command Barge: "Does not use up an HQ slot", una por Lord): escribe una función `compute...FreeSlots` en `src/engine/freeSlots.ts` que devuelva cuántas unidades se eximen y una nota, y añádela a `computeFreeSlotAdjustments`. El panel de slots y el validador leen esa misma función, así que nunca pueden discrepar.

### Gitfinda — busco partida (`api/_lib/gitfinda.js`, `src/components/GitfindaModal.tsx`)

Un tablón donde los jugadores publican «quiero una partida» (ejército, Skirmish / Pitched / Epic, puntos, una zona horaria IANA y las horas en que están libres), otros navegan y pulsan **Match**, y cada match tiene un chat privado. Hecho según el documento de requisitos de Dominic; **beta** — mira `ki-gitfinda-beta-scope-01` para lo que a propósito aún no hace (sin email, sin bloqueo).

| Archivo | Para qué |
|---|---|
| `api/_lib/gitfinda.js` | **Todas las reglas y todo el SQL.** Recibe `sql` como parámetro en vez de importarlo, así se puede probar contra un Postgres real |
| `api/gitfinda/[action].js` | Una ruta fina: identifica al usuario, elige la acción, convierte un `Refusal` en JSON. Es la **función 12 y última** que permite el plan Hobby de Vercel — fusiona una ruta en otra antes de añadir más |
| `src/components/GitfindaModal.tsx` | Explorar, Crear, Mis anuncios, Mis matches + chat |
| `src/lib/gitfindaTime.ts` | Zonas horarias: una franja se escribe como hora de reloj en la zona de quien publica, se guarda como instante y se muestra convertida |
| `public/gitfinda/*.png` | Los 9 iconos limpios del paquete de maquetas. Los emblemas de facción del paquete NO se usaron (su README avisa de que pueden parecerse a iconografía existente) — los ejércitos usan `public/faction-symbols/` `logo.webp` / `logo-small.webp` es el logo del goblin sobre un cohete que mandó Dominic (fondo negro, por eso se dibuja con `mix-blend-screen`). |

Cosas fáciles de hacer mal:

- **Solo se guardan `active` y `cancelled`.** *Expired* (todas las franjas pasaron) y *Matched* (alguien hizo match) se derivan al leer: no hay tarea que ejecutar ni nada que mantener sincronizado.
- **Un rechazo lleva una clave de traducción** (`gfErrArmy`, …) que el navegador busca, para que el jugador lo lea en su idioma. Un rechazo nuevo necesita la clave en `src/i18n/index.ts` (en, de, es) y en `ru.json` / `ja.json`.
- **Nunca pongas `t` ni un callback en línea en las dependencias de un hook.** `useT()` devuelve una función nueva en cada render; hacerlo reiniciaba los efectos sin parar (un bucle infinito de peticiones y un chat que se vaciaba solo). El componente guarda los últimos valores en referencias (`useLatest`).
- **La lista de ejércitos del navegador es una copia de la del servidor** (`GITFINDA_ARMIES` / `ARMIES`); la prueba falla si se separan.

**Anuncios en Discord.** Cuando alguien publica una partida, `discordNotifier` puede enviar un mensaje corto al Discord de la comunidad con un webhook (`GITFINDA_DISCORD_WEBHOOK` en Vercel; **sin definir = apagado**, y la URL es un secreto: nunca la pegues en un issue ni en un chat). El id del mensaje se guarda en `gitfinda_posts.discord_message_id`; `discordRemover` borra el mensaje propio del webhook cuando la partida se cancela, se empareja o caduca (un 404 cuenta como borrado). No queda hueco de cron, así que un **barrido** borra los mensajes de partidas terminadas unos pocos cada vez que alguien usa el tablero (como mucho una vez cada 30 s por instancia), y `dropUserAnnouncements` corre antes de que un admin borre una cuenta (las publicaciones caen en cascada y los ids se perderían). El enlace del mensaje es `/?gitfinda=<id>`: `App.tsx` abre esa partida tras el login.

Pruebas — ejecuta las dos tras tocar cualquier cosa:

```
npm i --no-save @electric-sql/pglite      # una vez; un Postgres solo para desarrollo, en memoria
node scripts/_gitfinda_test.mjs           # cada regla, contra SQL real
npx tsx scripts/_gitfinda_time_test.ts    # las zonas horarias, incluidos los cambios de hora
```

`_gitfinda_test.mjs` se comprobó rompiendo el código a propósito (quitando la comprobación de propiedad, el índice único…) y falló donde debía; haz lo mismo al añadir una regla.

### El tope de 12 funciones (`api/`)

El plan Hobby de Vercel limita un deploy a **12 funciones serverless** y `api/` está justo en 12.
Lo que hay en `api/_lib/` se importa, no se enruta, así que no cuenta. Por eso varios routers son
ficheros `[action].js` con un `switch` en vez de un fichero por endpoint.

Añadir un endpoint nuevo implica **liberar un hueco antes**. Compruébalo con:

```bash
find api -name "*.js" -not -path "api/_lib/*" | wc -l
```

### Digests de modelo de reglas (`src/data/rules-model/<faction>.md`)

Cada facción auditada tiene un digest Markdown en `src/data/rules-model/` (plantilla:
`_TEMPLATE.md`). Registra el vocabulario de keywords de la facción, las reglas de gating de
wargear, el modelo de puntos, la option-semantics por slot de cada datasheet, y un chequeo de huecos
del engine, todo validado contra el HTML fuente canónico y el JSON de producción. Son documentos de
referencia para contribuidores y para el engine — la app no los carga. Cuando audites o corrijas los
datos de una facción, actualizá su digest para que quede sincronizado.
Los suplementos multi-facción usan la misma carpeta y nomenclatura (p. ej. `escalation.md`
para el suplemento Escalation / Lords of War).

### Traducciones

Si agregás un nuevo texto de UI, incluilo en los cinco idiomas: EN / DE / ES en `src/i18n/index.ts` (más la clave en la unión `TranslationKey`) y RU / JA en `src/i18n/ru.json` y `ja.json`. Nunca dibujes en un componente un valor inglés crudo del motor (`{x.name}`, un slot, un tipo de unidad, un mensaje del validador): usá `nm()`, `slotLabel`, `unitTypeLabel`, `T()` y los helpers de *Nombres en katakana*. La traducción automática es aceptable para ES y DE; la revisión de hablantes nativos es bienvenida.

> **Traducciones al alemán:** usá terminología oficial de Games Workshop en alemán, no traducciones literales. Los nombres de slots siguen la convención GW: `Standard` (Troops), `Elite` (Elites), `Sturm` (Fast Attack), `Unterstützung` (Heavy Support). Abreviaturas de estadísticas: `Reichw.` (Alcance), `DS` (FP), `SW` (Daño). Armería es `Rüstkammer`, no `Waffenkammer`.

---

## Checklist del Pull Request

Antes de abrir un PR, confirmá:

- [ ] `npm run build` pasa sin errores de TypeScript
- [ ] El cambio está acotado a una sola cosa (una unidad, un bug, una feature)
- [ ] Los nuevos textos de UI tienen traducciones en los cinco idiomas (EN / DE / ES / RU / JA)
- [ ] Si se cerró un problema conocido, el `status` en `src/data/known-issues.ts` está actualizado a `'fixed'`
- [ ] No editaste a mano un campo de unidad que escribe la hoja (ver *Quién escribe cada campo*); un error de la hoja se reporta al autor
- [ ] Si tocaste el resolver, los puntos o una forma de datos, corriste el guard que corresponde (tabla de *Guards*) y, para aritmética compartida, comparaste `_snap_profiles.ts` antes/después
- [ ] Un script nuevo que querés conservar se añade con `git add -f` (la carpeta está en `.gitignore`); mirás `git status` antes de hacer commit y nunca usás `git stash`
- [ ] La descripción del PR explica qué cambió y por qué (un enlace al issue correspondiente es suficiente)

Los PRs que no pasen el check del build no serán revisados hasta que se solucione.

---

## Licencia

Al contribuir, aceptás que tus aportes se publicarán bajo la misma licencia [CC BY-NC-SA 4.0](LICENSE) que el resto del proyecto.

## Auto-actualización de unidades (botón de Inquisitor)

`UnwiseGetData/update_units.py` descarga la hoja de Google de cada facción (`factions.csv` lista los ids) y reescribe las claves **que pertenecen a la hoja** de cada archivo de unidad en `data/parsed/<facción>/units/`: nombre, modelos, variantes, coste mínimo, tamaño por defecto, equipped with, armas, habilidades, tipo de unidad, is_monster y keywords. Nunca crea unidades y nunca toca `option_groups`, los flags (`has_armory_access`, `is_character`, …), la Armory, los arquetipos, los poderes psíquicos ni los prayers.

- **Lanzarlo desde la app:** panel de Inquisitor → Factions → *Unit auto-update* → **Run unit update**. Inicia `.github/workflows/update-units.yml` (GitHub Actions), que ejecuta el script, luego `scripts/check_unit_update.cjs` (problemas bloqueantes: JSON inválido, habilidades que no son texto, una clave `variant_models` perdida, modelos vacíos) y `scripts/sync_codex_versions.cjs` (mueve la insignia de versión de `src/data/factionCatalog.ts` si cambió el título de una hoja), compila la app y abre un **pull request**. Nada llega a `main` sin que una persona lo fusione.
- **Configuración del servidor (una vez):** el proyecto de Vercel necesita `GITHUB_DISPATCH_TOKEN` (token de grano fino para este repositorio con *Actions: read and write*); el repositorio necesita *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*.
- **Lanzarlo en local:** `cd UnwiseGetData && python update_units.py` (Python 3.12+; `pip install openpyxl pandas requests simplejson`), y luego `node scripts/check_unit_update.cjs`.
- **Seguimiento de precios:** tras una actualización, `cd UnwiseGetData && python price_tracker.py` guarda todos los precios (cada modelo, cada opción) en `UnwiseGetData/price_tracking/prices.json` junto a lo que dice la calculadora de puntos para las mismas estadísticas (`price_calculator.py`, tablas en `price_tables.json`, copiadas de `Codex/Points calculator_v5.5.xlsx`), y escribe `price_tracking/changes.md` frente a la ejecución anterior: estadísticas que cambiaron sin que cambie el precio, precios cambiados, unidades nuevas y quitadas. La fórmula solo cuenta estadísticas (las reglas especiales se valoran a mano), así que una diferencia es una pregunta para el diseñador, nunca una corrección automática. `python price_calculator.py` comprueba las fórmulas con la fila de ejemplo del libro. No se modifica nada de `data/parsed`.
- **Glosario del Core Rules:** tras una versión nueva del Core Rules (`node scripts/fetch_docs.cjs --write`), `node scripts/gen_core_rules.cjs` lee las habilidades de modelo y de arma del reglamento en `src/data/coreRules.generated.json` y añade una entrada con fecha a `docs/core-rules-changelog.md` por cada regla nueva, quitada o reescrita. `npx tsx scripts/check_core_rules_drift.ts` lista las reglas cuyo texto difiere del glosario escrito a mano en `src/data/coreRules.ts`. Las reglas de codex no se generan: un codex anula al Core Rules (FAQ 5).
- **Habilidades de veterano gratis:** un personaje cuyo texto dice "can assign (a | two) free Veteran abilit(y|ies) to himself and a friendly unit" (Shield-Captain de los Custodes, Chaos Lieutenant, Captain y Lieutenant de SM/GK, Centurion...) tiene un selector en su ficha. `src/engine/freeVeterans.ts` lee el tope de ese texto y las opciones de los objetos de la armería de la facción con categoría `veteran`; la elección se guarda en `RosterEntry.freeVeterans` y el resolver la concede como una habilidad de veterano comprada. Comprobación: `npx tsx scripts/check_free_veterans.ts`.
- Un archivo de `data/parsed/.../units/` debe llamarse como su unidad (`foetid_virion.json`) o el script no lo encuentra.
- Cubre los 19 codices **y** los dos suplementos de Horus Heresy (sus carpetas; las claves de la app siguen siendo `horus_heresy` / `legio_titanicus`). Cada hoja necesita una línea en `UnwiseGetData/factions.csv`, y un nombre de pestaña de más de 31 caracteres tiene que estar en la lista de nombres largos del script.
- **Las comprobaciones del pull request quedan en "action required"** porque lo abrió el bot: un mantenedor aprueba la ejecución (o cambia *Settings → Actions → General → Fork pull request workflows*) y luego lo fusiona. El cuerpo del PR lista, unidad por unidad, qué cambió.
- **Una actualización que empeora una ficha es una pregunta para la hoja** (una tabla que el script parte en una habilidad por celda, una cabecera de arma sin `*`, una opción de cambio cuya arma no tiene fila). Reportala al autor con la pestaña y la fila; no edites a mano el archivo de la unidad, la siguiente actualización lo deshace. Las tablas de habilidades de Orkos son el ejemplo resuelto: ahora llegan como una habilidad con las filas en líneas separadas, y el texto de habilidad conserva sus saltos de línea en la ficha y en la Vista de impresión.
- `node scripts/fetch_codex.cjs --apply <facción>` sobrescribe nuestra copia local de `Codex/*.ods` y marca esa facción como sin auditar; no lo ejecutes solo para mirar.
