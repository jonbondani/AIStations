# AIStations en Docker

Un contenedor con la página, los datos y el conector. Si tienes AIgovernace, también lo abre al lado.

## Arrancar

Necesitas Docker Desktop, o Docker con Compose.

```bash
git clone https://github.com/jonbondani/AIStations.git
cd AIStations
docker compose up -d --build
```

| Qué | Dirección |
| --- | --- |
| AIStations | http://127.0.0.1:8090 |
| Conector | http://127.0.0.1:8090/mcp |
| AIgovernace, si lo añades | http://127.0.0.1:8090/gobernanza/ |

Si el puerto está ocupado: `PUERTO=8091 docker compose up -d`.

## Añadir AIgovernace

Descarga AIgovernace junto a la carpeta de AIStations y copia el archivo de configuración:

```bash
cp .env.example .env        # GOBERNANZA=../AIgovernace
docker compose up -d
```

En el asistente aparece **Abrir el generador de gobernanza**. Cuando lo termines, vuelve a AIStations: la encuentra sola. Usa siempre la misma dirección, `127.0.0.1` o `localhost`, porque el navegador las trata como sitios distintos.

La gobernanza la guarda AIgovernace en tu navegador, no en el contenedor. AIStations sí guarda en su volumen la parte que importa.

## Tus datos

Los planos están en el volumen `aistations-datos`. Parar, actualizar o recrear el contenedor no los toca.

```bash
docker compose cp aistations:/data ./copia-aistations   # copia de seguridad
```

Para recuperar un plano, en **Ajustes** pulsa **Importar un plano** y elige su archivo.

**Cuidado:** `docker compose down -v` borra el volumen con todos los planos.

## Conectar un asistente

Claude Code, con el contenedor en marcha:

```bash
claude mcp add --transport http aistations http://127.0.0.1:8090/mcp
```

Claude Desktop, en Ajustes, Desarrollador, Editar configuración. Lee el mismo volumen, en solo lectura y sin red:

```json
{
  "mcpServers": {
    "aistations": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "--network", "none", "-v", "aistations-datos:/data:ro", "aistations:local", "node", "server/mcp-stdio.js"]
    }
  }
}
```

Para los demás, mira [CONECTOR.md](CONECTOR.md).

## Publicarlo fuera de tu equipo

Tal como viene, solo se puede abrir desde tu equipo y no pide clave. Antes de abrirlo a otros, pon esto en `.env`:

```bash
AISTATIONS_SIN_CLAVE=
AISTATIONS_TOKEN=CLAVE_DE_EDICION
AISTATIONS_READ_TOKEN=CLAVE_DE_CONSULTA
PUBLIC_URL=https://adopcion.tuempresa.com
```

Sin claves, el contenedor se niega a arrancar. Publica a través de un túnel o un proxy con https, sin cambiar `127.0.0.1` en `compose.yaml`.

## Actualizar, ver y parar

```bash
git pull && docker compose up -d --build
docker compose logs -f
docker compose down
```

## Seguridad del contenedor

Funciona sin administrador, con el sistema de archivos en solo lectura salvo `/data`, sin privilegios añadidos y con 256 MB de memoria como máximo.
