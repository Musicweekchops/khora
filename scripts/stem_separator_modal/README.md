# Khora Stem Separator (Modal + HTDemucs)

Worker serverless en GPU (T4) para separar canciones en pistas de batería usando **HTDemucs** (open-source de Meta).

- **Costo en reposo:** `$0` (se apaga automáticamente cuando nadie lo usa).
- **Crédito gratuito Starter de Modal:** ~$30 USD/mes (~1.000+ separaciones de 3 min en T4).
- **Límites por seguridad:** máx. `15 MB` y `6 min` por canción.

## 1. Despliegue (una sola vez)

```bash
pip install modal
modal token new
modal deploy scripts/stem_separator_modal/app.py
```

Al terminar, Modal te muestra una URL pública parecida a:
`https://tu-usuario--khora-stem-separator-separate-http.modal.run`

## 2. Conectar a Khora

Agrega estas variables en tu `.env.local` (y en Vercel/tu hosting):

```bash
STEM_API_URL=https://tu-usuario--khora-stem-separator-separate-http.modal.run
# Opcional: si configuraste un Secret en Modal con STEM_API_KEY
STEM_API_KEY=una_clave_secreta_larga
```

## 3. Probar sin GPU (gratis en tu Mac)

Mientras no despliegues Modal, en `/dashboard/stems` puedes usar **"Cargar pistas locales"** para abrir stems que ya separaste con UVR5 o `demucs`:

```bash
demucs -n htdemucs --two-stems=drums tu_cancion.mp3
```
