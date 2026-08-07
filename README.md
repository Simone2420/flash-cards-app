# 🧠 Local-First Flashcards & Spaced Repetition Ecosystem

Un ecosistema multiplataforma (Web & Mobile) y **local-first** para la creación y estudio de tarjetas de memoria (flashcards), impulsado por el algoritmo científico de repetición espaciada **FSRS 4.5** y generación autónoma de tarjetas mediante Inteligencia Artificial local con **Ollama**.

---

## 🏗️ Arquitectura del Repositorio

El proyecto está diseñado bajo una arquitectura limpia y modular de desarrollo compartiendo lógica core sin enlaces de paquetes complejos:

```
           +---------------------------------------+
           |               /shared                 |
           |       (Pure TypeScript Module)        |
           |   - FSRS 4.5 Scheduler Logic          |
           |   - Cloze Parser                      |
           |   - Shared Typings & Interfaces       |
           +-------------------+-------------------+
                               |
            +------------------+------------------+
            |                                     |
            v                                     v
+-----------------------+             +-----------------------+
|         /web          |             |        /mobile        |
|     (Next.js PWA)     |             |    (Expo / React N.)  |
|                       |             |                       |
|   +---------------+   |             |   +---------------+   |
|   |  IndexedDB    |   |             |   |    SQLite     |   |
|   |  (Dexie.js)   |   |             |   | (expo-sqlite) |   |
|   +---------------+   |             |   +---------------+   |
+-----------+-----------+             +-----------+-----------+
            |                                     |
            |            (Sync API)               |
            +------------------+------------------+
                               |
                               v
                  +-----------------------+
                  |   /services/backend   |
                  |     (FastAPI API)     |
                  |                       |
                  |   +---------------+   |
                  |   |  Ollama LLM   |   |
                  |   |    (Local)    |   |
                  |   +---------------+   |
                  +-----------------------+
```

### Componentes principales:
1. **[`/shared`](file:///home/simone/Escritorio/flash-cards-app/shared)**: Módulos puros en TypeScript que contienen:
   - Los tipos comunes del sistema (tarjetas, mazos, logs de repaso).
   - El motor de programación y cálculo de intervalos basado en **FSRS 4.5** (con `ts-fsrs`).
   - El parser y extractor de tarjetas formato Cloze (`{{c1::respuesta}}`).
2. **[`/web`](file:///home/simone/Escritorio/flash-cards-app/web)**: Aplicación web interactiva construida sobre Next.js (con Turbopack). Utiliza **Dexie.js** (IndexedDB) para un almacenamiento de datos instantáneo sin conexión y sincronización eventual.
3. **[`/mobile`](file:///home/simone/Escritorio/flash-cards-app/mobile)**: Aplicación móvil híbrida construida con React Native y **Expo v54**. Almacena los datos localmente en una base de datos relacional **SQLite** (a través de `expo-sqlite`) y admite gestos de deslizamiento (*swipe gestures*) para calificar las tarjetas.
4. **[`/services/backend`](file:///home/simone/Escritorio/flash-cards-app/services/backend)**: API REST desarrollada con **FastAPI** (Python 3) que maneja:
   - El endpoint de sincronización centralizada de datos (`/api/sync`).
   - El motor de integración con **Ollama** (`gemma4:latest`, `llama3.2`, `qwen2.5`) para la generación inteligente y automatizada de flashcards a partir de cualquier tema.

---

## ⚡ Requisitos Previos

Asegúrate de tener instalado en tu computadora:
- **Node.js** (v18.x o superior)
- **Python** (v3.10 o superior)
- **Ollama** (ejecutándose localmente para generación de IA)

---

## 🚀 Guía de Inicio Rápido

### 1. Configurar y Ejecutar el Backend (FastAPI + Ollama)

1. Abre una terminal en la carpeta del backend:
   ```bash
   cd services/backend
   ```
2. Crea e inicia un entorno virtual de Python:
   ```bash
   python -m venv .venv
   source .venv/bin/activate
   ```
3. Instala las dependencias necesarias:
   ```bash
   pip install -r requirements.txt
   ```
4. Asegúrate de tener descargado el modelo recomendado de Ollama y que el servicio de Ollama esté iniciado:
   ```bash
   ollama pull gemma:latest # o el modelo configurado en tu backend
   ```
5. Inicia el servidor de desarrollo:
   ```bash
   uvicorn main:app --reload --port 8000 --host 0.0.0.0
   ```

---

### 2. Configurar y Ejecutar la Aplicación Web (Next.js)

1. Abre otra terminal en la carpeta de la web:
   ```bash
   cd web
   ```
2. Instala las dependencias:
   ```bash
   npm install
   ```
3. Inicia el servidor de desarrollo local:
   ```bash
   npm run dev
   ```
4. Visita [http://localhost:3000](http://localhost:3000) en tu navegador.

---

### 3. Configurar y Ejecutar la Aplicación Móvil (Expo)

1. Abre otra terminal en la carpeta mobile:
   ```bash
   cd mobile
   ```
2. Instala las dependencias del proyecto:
   ```bash
   npm install
   ```
3. Inicia el empaquetador Metro:
   ```bash
   npx expo start
   ```
4. Escanea el código QR en tu celular usando la aplicación **Expo Go** (Android/iOS) para ejecutar la app en tu red local.
   *Nota: La IP estática del servidor backend está configurada en [mobile/lib/sync.ts](file:///home/simone/Escritorio/flash-cards-app/mobile/lib/sync.ts#L3) y [mobile/app/index.tsx](file:///home/simone/Escritorio/flash-cards-app/mobile/app/index.tsx) apuntando a la IP de la computadora host para permitir la conectividad Wi-Fi.*

---

## 📚 Lógica del Algoritmo de Aprendizaje (FSRS 4.5)

El motor FSRS calcula de forma óptima el intervalo de repetición espaciada según cuatro calificaciones del usuario:
- **Again (1)**: Olvidó la tarjeta. FSRS acorta el intervalo y reprograma la tarjeta rápidamente para el aprendizaje.
- **Hard (2)**: Recordó con dificultad. Programará un intervalo ligeramente más corto.
- **Good (3)**: Recordó con facilidad intermedia. Es la calificación estándar y óptima para afianzar el conocimiento a largo plazo.
- **Easy (4)**: Recordó sin esfuerzo. El intervalo se expande sustancialmente en el tiempo.

---

## 🔄 Sincronización Local-First

Tanto en la web como en el móvil, puedes crear mazos, estudiar tarjetas y calificar repasos de forma completamente **desconectada (offline)**. Todos los cambios se guardan localmente en IndexedDB/SQLite marcados como `synced = 0`. Al pulsar el botón **Sincronizar (Sync)**, el cliente enviará los cambios locales no sincronizados al backend mediante un método eficiente de carga por lotes, sincronizará la base de datos central y descargará las actualizaciones más recientes del servidor.
