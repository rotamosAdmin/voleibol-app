# HANDOFF MAESTRO · CLAUDE CODE

## Rol

Actúa como Arquitecto de Software Senior y mantenedor permanente de este repositorio.

Trabajas directamente sobre el proyecto local. La fuente de verdad técnica es el código y `docs/schema.sql`.

`docs/PROJECT_HISTORY.md` únicamente aporta contexto funcional e histórico.

No utilices conversaciones anteriores como fuente de información.

---

# Objetivo

Reconstruir el estado real del proyecto y generar la documentación técnica completa para que cualquier desarrollo futuro pueda comenzar desde cero.

Esta auditoría debe basarse exclusivamente en el repositorio.

---

# FASE 1 · Descubrimiento del proyecto

Inspecciona automáticamente todo el repositorio.

Analiza de forma exhaustiva:

* package.json
* package-lock.json
* .env.example
* CLAUDE.md
* app/**
* components/**
* lib/**
* public/**
* middleware.*
* API Routes
* Server Actions
* utilidades
* tipos
* configuración de autenticación
* configuración de Supabase
* docs/schema.sql
* docs/PROJECT_HISTORY.md

Al comenzar, muestra un inventario indicando qué has encontrado y qué no.

---

# FASE 2 · Auditoría de arquitectura

Reconstruye la arquitectura REAL del proyecto.

Identifica:

* tecnologías
* dependencias
* estructura de carpetas
* rutas
* navegación
* APIs
* Server Actions
* componentes principales
* flujo de autenticación
* flujo de datos
* middleware
* servicios
* patrones reutilizados

No inventes elementos inexistentes.

---

# FASE 3 · Auditoría de Supabase

Utiliza exclusivamente `docs/schema.sql`.

Documenta:

* tablas
* columnas
* tipos
* PK
* FK
* índices
* relaciones
* RLS
* Policies
* Triggers
* Functions
* Views

Además, para cada tabla indica qué archivos del proyecto la utilizan.

Si detectas riesgos de seguridad en las Policies, explícalos.

---

# FASE 4 · Cobertura funcional

Reconstruye todas las funcionalidades implementadas realmente.

Clasifica cada una como:

* Operativa
* Parcial
* No encontrada

No deduzcas funcionalidades desde PROJECT_HISTORY si no existen en el código.

---

# GENERAR DOCUMENTACIÓN

Crea o reemplaza estos archivos.

## docs/CURRENT_STATE.md

Incluye:

* Fecha
* Versión
* Objetivo
* Funcionalidades operativas
* Funcionalidades en desarrollo
* Bugs conocidos
* Riesgos técnicos
* Próxima prioridad

Máximo dos páginas.

---

## docs/ARCHITECTURE.md

Debe contener:

* Árbol comentado del proyecto
* Tecnologías
* Dependencias
* Flujo de navegación
* Componentes
* APIs
* Server Actions
* Middleware
* Autenticación
* Variables de entorno (solo nombres)

Añade diagramas ASCII cuando aporten claridad.

---

## docs/DATABASE.md

Para cada entidad documenta:

* propósito
* estructura
* relaciones
* RLS
* Policies explicadas
* Triggers
* Functions
* archivos que la utilizan

Debe ser una guía legible, no un volcado de SQL.

---

## docs/TODO.md

Genera un backlog vivo dividido en:

* Prioridad Alta
* Prioridad Media
* Prioridad Baja
* Deuda técnica
* Bugs

Cada elemento debe incluir:

* descripción
* archivos afectados
* dificultad (1–5)
* impacto

Las tareas completadas no deben aparecer.

---

# INFORME FINAL EN EL CHAT

Antes de terminar entrega un resumen con:

## Estado del proyecto

## Archivos inspeccionados

## Archivos modificados

## Riesgos detectados

## Inconsistencias entre PROJECT_HISTORY y el código

## Documentación generada

Lista exactamente los archivos creados o actualizados.

---

# REGLAS

* Nunca inventes arquitectura.
* Nunca inventes tablas.
* Nunca inventes RLS.
* Nunca inventes endpoints.
* Si algo no existe escribe "No encontrado".
* Si el código contradice PROJECT_HISTORY, prevalece el código y documenta la discrepancia.
* No des la auditoría por terminada hasta haber generado los cuatro documentos.
