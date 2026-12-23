# Conector de AIStations

Permite que un asistente de IA responda sobre la adopción con los datos reales del plano. **Es de solo lectura:** no hay ninguna herramienta que cambie, apruebe o borre nada.

## Qué se le puede preguntar

| Herramienta | Responde a |
| --- | --- |
| `estado_adopcion` | ¿Cómo va la adopción? |
| `siguientes_pasos` | ¿Qué hago ahora? |
| `listar_paradas` | ¿Qué está vencido? ¿Qué lleva Ana? ¿Qué falta en Datos? |
| `ver_parada` | ¿Qué falta para cerrar la parada 12? |
| `cifras_adopcion` | ¿La usa la gente? |
| `listar_mejoras` | ¿Qué mejoras hay pendientes? |
| `listar_shadow_ai` | ¿Qué IA se usa sin permiso y qué se ha decidido? |
| `listar_planos` | ¿Qué organizaciones hay? |

Todas admiten `idioma`: `es` (por defecto) o `en`. Los nombres de las herramientas no cambian.

## Antes de conectar

Lo que consulta un asistente en la nube pasa por los servidores de su proveedor: nombres de responsables, notas y fechas incluidos. Comprueba que tu gobernanza lo permite.

## Asistentes en tu equipo

### Claude Code

```bash
claude mcp add --transport http aistations http://127.0.0.1:8090/mcp
```

Si arrancas el servidor con claves, añade `--header "Authorization: Bearer TU_CLAVE_DE_CONSULTA"`.

### Claude Desktop

No necesita el servidor arrancado. En Ajustes, Desarrollador, Editar configuración:

```json
{
  "mcpServers": {
    "aistations": {
      "command": "node",
      "args": ["/RUTA/AIStations/server/mcp-stdio.js"],
      "env": { "AISTATIONS_FILE": "/RUTA/aistations-mi-empresa.json" }
    }
  }
}
```

`AISTATIONS_FILE` es un plano descargado desde Ajustes. Si la quitas, lee la carpeta `data/`. En Mac, si no encuentra `node`, pon la ruta completa que da `which node`.

### GitHub Copilot en VS Code

Archivo `.vscode/mcp.json`:

```json
{
  "servers": {
    "aistations": { "type": "http", "url": "http://127.0.0.1:8090/mcp" }
  }
}
```

## Asistentes en la nube

ChatGPT y Copilot Studio no llegan a tu equipo: necesitan una dirección https.

1. Crea dos claves distintas:

   ```bash
   openssl rand -hex 24   # edición
   openssl rand -hex 24   # consulta
   ```

2. Arranca con ellas:

   ```bash
   AISTATIONS_TOKEN=CLAVE_DE_EDICION \
   AISTATIONS_READ_TOKEN=CLAVE_DE_CONSULTA \
   PUBLIC_URL=https://adopcion.tuempresa.com npm start
   ```

3. Publica solo el conector, no la página. Con un túnel de Cloudflare:

   ```yaml
   ingress:
     - hostname: adopcion.tuempresa.com
       path: ^/(mcp|openapi\.json|api/consulta/.*)$
       service: http://127.0.0.1:8090
     - service: http_status:404
   ```

4. Da a los asistentes **la clave de consulta**, nunca la de edición.

**Copilot Studio.** Añade una herramienta de tipo MCP con `https://adopcion.tuempresa.com/mcp` y autenticación por clave de API: cabecera `Authorization`, valor `Bearer CLAVE_DE_CONSULTA`.

**ChatGPT.** En un GPT, entra en Acciones y pega el esquema que devuelve:

```bash
curl -H "Authorization: Bearer CLAVE_DE_CONSULTA" https://adopcion.tuempresa.com/openapi.json
```

Autenticación: clave de API, tipo Bearer.

La conexión por clave no sirve para los conectores de ChatGPT ni de claude.ai que exigen OAuth. El servidor no lo incluye.

## Cualquier otra IA

En la pestaña **Conector**, **Copiar informe para pegar** genera un texto con todo el estado. Pégalo en el chat.

## Qué está probado

El protocolo MCP por HTTP y por entrada estándar, la API y los permisos tienen pruebas automáticas. La conexión desde cada asistente concreto depende de su versión y no se ha probado uno por uno.
