# Workflow de desarrollo

Este documento define el protocolo obligatorio según el tipo de rama.
Cuando se habla de `<id>`, se refiere al número de Issue en GitHub Projects.

---

## bugfix/<id>

Antes de escribir código:

1. Localizar la causa raíz.
2. Explicar cómo reproducir el error.
3. Identificar archivos afectados.
4. Proponer la solución.
5. Si afecta SQL, preparar un test de regresión.

No implementar hasta haber presentado el diagnóstico.

---

## feature/<id>

Antes de implementar:

1. Analizar documentación relevante.
2. Elaborar un plan.
3. Indicar:
   - Archivos
   - Tablas
   - Riesgos
   - Documentación a actualizar
   - Estrategia de pruebas

---

## techdebt/<id>

Antes del refactor:

1. Auditar el código existente.
2. Detectar duplicaciones.
3. Definir estrategia.
4. Evaluar riesgos.
5. Identificar cobertura de regresión necesaria.

El objetivo de una deuda técnica es mejorar la arquitectura sin alterar el comportamiento funcional.