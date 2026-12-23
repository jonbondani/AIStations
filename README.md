# AIStations

Plano de metro de la adopción de IA de una organización. Importa tu gobernanza, pregunta solo lo que falta, dibuja el plano y deja que cualquier asistente de IA responda cómo va.

Sin dependencias ni proceso de compilación. Es la continuación de AIgovernace, el generador de gobernanza de IA: allí se definen las reglas y los controles; aquí se lleva la adopción.

## Qué hace

| Parte | Para qué sirve |
| --- | --- |
| **Asistente** | Lee el JSON de gobernanza, rellena las paradas que ya están resueltas y pregunta el resto de una en una. También funciona sin gobernanza. |
| **Resumen** | Avance, vencidas, siguientes pasos, personas que usan la IA, gobernanza, mejoras y evolución, en una pantalla. |
| **Plano** | Líneas, tramos, paradas y transbordos. Se filtra, se pulsa y se reorganiza arrastrando o con las flechas del teclado. |
| **Fichas** | Pregunta, por qué importa, pasos, responsable, fecha, notas, controles de gobernanza, guías y mejoras. Todo editable. |
| **Shadow AI** | Registro de la IA que se usa sin permiso, por equipo: cuenta, datos, gasto y decisión (aprobar, sustituir o retirar). |
| **Mejoras** | Ideas que se planifican, se hacen o se convierten en parada. |
| **Conector** | MCP y API de solo lectura para Claude, ChatGPT, Copilot o cualquier otro. Ver [docs/CONECTOR.md](docs/CONECTOR.md). |

## Empezar

Necesitas Node 18.17 o posterior.

```bash
git clone https://github.com/jonbondani/AIStations.git
cd AIStations
npm start
```

Abre http://127.0.0.1:8090. Los planos se guardan en `data/`, un archivo por plano.

O con Docker, sin instalar Node y con AIgovernace al lado si lo tienes. Ver [docs/DOCKER.md](docs/DOCKER.md):

```bash
docker compose up -d --build
```

Para probar sin datos propios, pulsa **Ver un ejemplo** o importa `ejemplo/gobernanza-ejemplo.json`. La empresa es inventada.

## De dónde sale la gobernanza

En AIgovernace, pestaña **Buenas prácticas**, descarga el JSON (formato `gobernanza-ia/1`) y suéltalo en el asistente. Si las dos herramientas se abren desde la misma dirección web, por ejemplo GitHub Pages, AIStations la encuentra sola en el navegador.

Cada parada enlaza con controles concretos:

| Controles enlazados | Estado de la parada |
| --- | --- |
| Todos implantados | Cerrada |
| Alguno implantado o en curso | En marcha |
| Todos pendientes | Sin empezar |
| Ninguno aplicable | Lo pregunta el asistente |

Al volver a importar la gobernanza cambian solo las paradas que no has tocado a mano. Si el perfil ha cambiado, se proponen paradas nuevas en **Ajustes**.

## Dónde se guardan los datos

| Cómo lo abres | Dónde se guarda | Conector |
| --- | --- | --- |
| `npm start` | Carpeta `data/` del servidor | Sí |
| Docker | Volumen `aistations-datos` | Sí |
| Artefacto de Claude | Base de datos del artefacto, compartida con quien tenga acceso | Claude lee los datos del artefacto |
| `index.html` o web estática | Solo en ese navegador | Con el plano descargado |

Si dos personas guardan a la vez, la segunda recibe la versión de la primera en lugar de pisarla.

## Configuración

| Variable | Uso | Por defecto |
| --- | --- | --- |
| `PORT` | Puerto | `8090` |
| `HOST` | Dirección en la que escucha | `127.0.0.1` |
| `AISTATIONS_DATA` | Carpeta de datos | `data/` |
| `AISTATIONS_TOKEN` | Clave de edición. Obligatoria fuera de tu equipo | Sin clave |
| `AISTATIONS_READ_TOKEN` | Clave que solo permite consultar, para los asistentes | Sin clave |
| `PUBLIC_URL` | Dirección https si lo publicas | Sin publicar |
| `GOBERNANZA_DIR` | Carpeta con el `index.html` de AIgovernace, para abrirlo en `/gobernanza/` | Sin definir |
| `AISTATIONS_SIN_CLAVE` | `solo-este-equipo` permite arrancar sin clave dentro de un contenedor publicado en `127.0.0.1` | Vacío |

## Cambiar el catálogo

Las líneas, los tramos, las 48 paradas y las guías están en `src/catalog.js`. Los cambios del catálogo afectan a los planos nuevos; los que ya existen se editan desde la propia página.

## Idiomas

La página y el conector están en español e inglés. El botón de la cabecera cambia de idioma y lo recuerda en ese navegador; al conector se le pide con `idioma: en`.

El español es el original y está en el código. Las traducciones están en `src/en.js`: si añades una frase o una parada, añádela también ahí o fallarán las pruebas. Lo que escriben las personas, el registro de cambios y los títulos de los controles de gobernanza no se traducen.

## Pruebas

```bash
npm test
```

Cubren la importación, el cálculo del estado, el guardado, los permisos y el conector por HTTP y por entrada estándar.

## Límites

- Las paradas, sus pasos y su relación con los controles son una propuesta de partida, no una norma ni una auditoría.
- El servidor tiene una clave de edición y otra de consulta, no usuarios. Para saber quién hizo cada cambio hace falta otra herramienta.
- Los archivos de plano llevan nombres y notas. No los subas a un repositorio público: `data/` ya está excluida.

## Créditos

La idea de recorrer la adopción de IA como un plano de metro está inspirada en el [AI Transformation Map](https://limestonedigital.com/ai-transformation-map) de Limestone Digital. El catálogo, los textos, el trazado y el código de este repositorio son propios.
