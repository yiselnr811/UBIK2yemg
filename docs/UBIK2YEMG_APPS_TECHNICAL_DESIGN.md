# UBIK2YEMG Apps — diseño técnico y plan de implementación

Estado: diseño aprobado para desarrollo; no habilitado en producción.
Rama de trabajo: `feature/ubik2yemg-apps-foundation`
Base auditada: `main` (Next.js 14.2.3, React 18, MongoDB 6, App Router).

## 1. Decisiones de producto

- Distribución: APK y Android App Bundle (AAB).
- Publicación: revisión manual obligatoria para cada app y cada versión.
- Idiomas de la interfaz: español e inglés desde el lanzamiento.
- Ningún APK/AAB se hace público al subirlo.
- La plataforma no re-firma APKs ni sustituye el certificado del desarrollador.
- Las compras y retiros quedan fuera de la primera entrega técnica; no simular pagos.
- El módulo se integra con usuarios existentes, pero el rol de desarrollador es un permiso/perfil adicional, no una conversión automática de vendedores.

## 2. Hallazgos de auditoría del repositorio

- Proyecto Next.js 14.2.3 / React 18, App Router, salida standalone.
- MongoDB Atlas con base `ubik2_yemg`.
- La API está concentrada en `app/api/[[...path]]/route.js` (aprox. 9.551 líneas en la revisión de esta rama).
- Autenticación existente con JWT y bcrypt; helpers `requireUser` y `requireAdmin`.
- Validación con Zod y limitación de solicitudes basada en MongoDB.
- Cloudinary está configurado para imágenes; no debe utilizarse para almacenar binarios APK/AAB.
- Existe integración Didit para verificación de vendedores; no se debe reutilizar como prueba automática de identidad de todos los usuarios ni asumir que cubre requisitos de desarrolladores sin revisar workflow y consentimiento.
- `middleware.js` aplica CSP a páginas, pero excluye rutas API del matcher. Los controles API deben aplicarse en cada endpoint.
- El árbol contiene pruebas Node para lógica financiera y pruebas Python del backend.
- No se modifican `app/page.js`, los flujos de comercio, pagos existentes, modelos de productos ni el Admin Android como parte de esta primera fase.

## 3. Arquitectura objetivo

### Frontend

- `/apps`: catálogo público, categorías, búsqueda y filtros.
- `/apps/[slug]`: ficha pública y versiones aprobadas.
- `/developers`: introducción y acceso al centro de desarrolladores.
- `/developer/apps`: panel privado de aplicaciones.
- `/developer/apps/new`: alta y metadatos.
- `/developer/apps/[id]`: versiones, análisis, revisiones y métricas.
- `/admin/apps`: cola de moderación y seguridad, restringida a administradores/moderadores autorizados.

Las etiquetas visibles deben usar diccionarios ES/EN; el idioma de una app publicada es metadato distinto al idioma de la interfaz.

### Backend

Mantener el endpoint catch-all existente por compatibilidad, pero delegar las nuevas rutas a módulos pequeños bajo `lib/apps-marketplace/`. Evitar seguir agregando cientos de líneas de lógica al bloque principal.

Namespace propuesto: `/api/apps/*`, `/api/developer/apps/*`, `/api/admin/apps/*`.

Servicios separados:
1. Registro y autorización de desarrolladores.
2. Metadatos y ciclo de vida de apps/versiones.
3. Subida segura y almacenamiento privado.
4. Orquestador de análisis.
5. Moderación y decisiones.
6. Descarga firmada y registro de eventos.
7. Auditoría y notificaciones.

### Almacenamiento

- MongoDB almacena metadatos, estados, hashes y resultados; nunca el binario APK/AAB.
- Los binarios se guardan en almacenamiento privado S3-compatible, fuera de Cloudinary.
- Las imágenes de catálogo pueden usar el almacenamiento de imágenes ya existente, con validación separada.
- Los objetos no son públicos mientras estén pendientes, rechazados, suspendidos o en análisis.
- La descarga pública usa URL firmada de corta duración solo para una versión aprobada y activa.

## 4. Modelo de datos propuesto

Colecciones nuevas, después de comprobar que no existan equivalentes:

### developers
`{ id, userId, accountKind, displayName, country, verificationStatus, verificationProvider, verifiedAt, payoutStatus, status, createdAt, updatedAt }`

Índices: `userId` único; `verificationStatus/status`.

### apps
`{ id, ownerUserId, developerId, slug, packageName, title:{es,en}, summary:{es,en}, description:{es,en}, category, languages[], iconAsset, screenshots[], contentRating, website, privacyPolicyUrl, supportEmail, status, publishedVersionId, createdAt, updatedAt }`

Índices: `slug` único; `packageName` único para apps activas/reservadas según política; `ownerUserId/status`; `category/status/updatedAt`.

### app_versions
`{ id, appId, versionName, versionCode, artifactType:'apk'|'aab', objectKey, sizeBytes, sha256, packageName, minSdk, targetSdk, abis[], permissions[], signingCertificateSha256, signingScheme, status, scanStatus, reviewStatus, submittedAt, approvedAt, createdAt }`

Índices: `appId/versionCode` único; `sha256` indexado; `status/scanStatus/reviewStatus`.

### app_scan_jobs
`{ id, appId, versionId, artifactSha256, pipelineVersion, status, staticResult, malwareResult, dynamicResult, startedAt, finishedAt, failureCode }`

Índices: `versionId` único por ejecución activa; `status/createdAt`.

### app_reviews
`{ id, appId, versionId, reviewerId, decision, reasonCodes[], notes, createdAt }`

### app_reports
`{ id, appId, versionId, reporterUserId, reason, details, status, resolution, createdAt, resolvedAt }`

### app_audit_logs
`{ actorUserId, actorRole, action, resourceType, resourceId, before, after, ipHash, userAgentHash, createdAt }`

Registros de auditoría append-only para la aplicación; no exponer IP completa ni secretos en logs.

## 5. Máquina de estados

### Versión

`draft → uploaded → quarantined → scanning → scan_passed | scan_review | scan_blocked → pending_manual_review → approved | rejected → published → suspended | withdrawn`

Reglas:
- Solo el backend cambia estados.
- `published` exige análisis aprobado, revisión humana aprobada, firma coherente y metadatos válidos.
- Cada actualización crea un registro nuevo de versión y vuelve a pasar por todo el pipeline.
- Una versión retirada nunca vuelve a estar disponible por una URL antigua.
- Las transiciones usan actualizaciones condicionales para evitar carreras y doble aprobación.

## 6. Pipeline de APK

1. Crear sesión de carga autenticada y limitada.
2. Cargar directamente al bucket privado con URL firmada; no aceptar base64 en JSON.
3. Validar tamaño, MIME real, magic bytes, estructura ZIP y límites de expansión.
4. Mover a cuarentena con clave inmutable.
5. Calcular SHA-256 del objeto recibido.
6. Inspeccionar manifiesto y metadatos con herramientas Android en worker aislado.
7. Verificar packageName, versionCode, SDK, ABI, permisos, componentes y certificado.
8. Comparar certificado con el certificado fijado en la primera versión aprobada.
9. Ejecutar análisis estático y antivirus; registrar motor, versión, fecha y resultado.
10. Si el riesgo o la política lo requiere, ejecutar análisis dinámico en VM/emulador desechable, sin secretos y con red restringida.
11. Crear informe legible para moderador y desarrollador.
12. Esperar revisión manual; no publicar por resultado antivirus aislado.

El worker no tendrá credenciales de MongoDB con permisos generales, ni acceso al sistema de archivos del servidor web, ni credenciales de pagos. Se ejecutará sin privilegios, con límites de CPU/memoria/tiempo, red denegada por defecto y destrucción del entorno al terminar.

## 7. Política de firma

- Extraer SHA-256 del certificado de firma del APK.
- Fijar el certificado al aprobar la primera versión de un packageName.
- Rechazar actualizaciones con certificado diferente, salvo proceso formal de recuperación y prueba de continuidad de propiedad.
- No re-firmar, parchear, descomprimir/recomprimir ni modificar el APK final.
- Registrar el hash exacto del archivo que se distribuye.
- El análisis de AAB debe preservar la procedencia y certificado del artefacto original; la generación de APKs debe producir un conjunto verificable, firmado con la clave legítima del desarrollador cuando corresponda y sin que UBIK2YEMG custodie claves privadas.

## 8. Tratamiento de AAB

Un AAB no se instala directamente en Android. Para distribuirlo:
- Validar formato, estructura, packageName, versionCode y firma del bundle.
- Enviar a un servicio de conversión aislado que use herramientas oficiales de Android (por ejemplo, bundletool) y configuración de dispositivos.
- No pedir ni almacenar claves privadas del desarrollador en el servidor general.
- Definir con precisión el modelo de firma y entrega antes de habilitar AAB: preferir que el desarrollador aporte APKs generados y firmados por su pipeline, o un flujo de generación que mantenga las claves bajo control del desarrollador.
- No publicar el AAB como si fuera un APK ni ofrecer una descarga instalable que no haya sido probada.
- Validar hash, firma, packageName, versionCode y compatibilidad de cada APK resultante.
- La conversión no puede alterar silenciosamente el certificado ni saltarse la revisión manual.

AAB queda aceptado como formato de entrada, pero no se habilita la distribución hasta que el flujo de firma/generación esté implementado y probado.

## 9. Identidad, roles y privacidad

- Reutilizar cuenta UBIK2YEMG; crear perfil `developers` separado.
- No elevar vendedores automáticamente a desarrolladores.
- Para publicar: email verificado, teléfono cuando proceda, aceptación contractual, prueba de titularidad y verificación adicional de identidad/empresa según riesgo y jurisdicción.
- 2FA obligatorio para publicadores con monetización y roles administrativos.
- Las sesiones y los permisos se validan en servidor; nunca confiar en el rol enviado por el navegador ni en el claim JWT sin contrastar estado actual del usuario.
- El administrador puede delegar `app_moderator` con permisos limitados; no reutilizar `admin` para todo.
- Minimizar documentación personal, restringir acceso, cifrar datos sensibles y definir retención/borrado.
- La verificación de desarrollador no significa que todas sus apps sean seguras.

## 10. Seguridad API y descarga

- Zod en todas las entradas y límites de tamaño.
- Rate limit por usuario, IP y operación; cuotas de almacenamiento.
- Comprobar propiedad de app/version en cada operación.
- CSRF/origen en operaciones basadas en cookies si se incorporan; protección contra IDOR, XSS, SSRF y abuso de URLs.
- No aceptar URLs arbitrarias para descargar o analizar artefactos.
- Evitar path traversal, ZIP bombs, symlinks, archivos poliglotas y descompresión ilimitada.
- URLs de carga/descarga con expiración corta y permisos mínimos.
- No incluir objectKey, credenciales o resultados internos en respuestas públicas.
- Las descargas solo se sirven si versión y app continúan publicadas.
- Cabeceras de descarga seguras y `Content-Type: application/vnd.android.package-archive`.
- Rate limit y métricas anti-bot; no falsificar contadores de descargas.
- Revocación inmediata de una versión comprometida.

## 11. Moderación y seguridad continua

- Revisión humana de cada app y versión.
- Revisión de permisos, política de privacidad, contenido, titularidad, suplantación y claims engañosos.
- Códigos de rechazo consistentes y apelación.
- Canal de reporte para usuarios.
- Reanálisis programado por nuevas firmas de malware o vulnerabilidades.
- Suspensión global por hash/certificado/packageName.
- Notificación a usuarios afectados cuando proceda.
- Registro de quién revisó, qué evidencia consultó y qué decisión tomó.

## 12. Monetización posterior

No integrar pagos en la primera entrega. En fase posterior:
- Crear ledger inmutable para cargos, comisión, reembolso, contracargo y payout.
- Aplicar la comisión comercial acordada en el servidor, nunca en frontend.
- Confirmar pagos mediante webhooks autenticados y reconciliación con proveedor.
- Idempotencia única por evento/transacción.
- Mantener saldos pendientes hasta vencer ventanas de fraude/reembolso.
- No permitir retiros a cuentas cuyo titular no esté verificado.
- No prometer países, métodos ni plazos de retiro no soportados legalmente y por el proveedor.

## 13. Internacionalización

- Diccionarios ES/EN en frontend.
- Mensajes de validación y notificaciones traducidos.
- Contenido de app con campos localizados; fallback controlado al idioma alternativo.
- Guardar idioma preferido del usuario; no traducir ni alterar automáticamente el binario.
- Categorías, políticas y etiquetas con claves estables, no texto hardcodeado.

## 14. Fases de entrega

### Fase 0 — fundación (esta rama)
- Documento técnico, límites de seguridad, estados, datos y estrategia de integración.
- Sin cambios en producción ni migraciones automáticas.

### Fase 1 — MVP privado
- Perfil de desarrollador y permisos.
- Catálogo y fichas.
- Registro de app y carga privada APK.
- Cuarentena, hash, metadatos, firma y análisis estático.
- Revisión manual y descarga de versiones aprobadas.
- Pruebas de autorización, propiedad, carga y retirada.

### Fase 2 — AAB y seguridad avanzada
- Servicio aislado de bundletool.
- Análisis dinámico.
- Alertas, reportes, apelaciones y reanálisis.
- Pruebas de firma/compatibilidad en dispositivos Android.

### Fase 3 — monetización
- Pagos, ledger, reembolsos, comisión, saldos y retiros verificados.

### Fase 4 — expansión
- Promociones, recomendaciones, afiliados, estadísticas avanzadas y nuevos idiomas.

## 15. Criterios de aceptación antes de producción

- Ningún archivo pendiente/rechazado puede descargarse.
- Ningún usuario puede editar o descargar apps ajenas.
- Ningún APK se publica sin revisión humana.
- El cambio de certificado bloquea actualización.
- Un hash retirado queda bloqueado incluso con URL previa.
- La carga no acepta archivos falsos, corruptos, ZIP bombs o tamaños fuera de límite.
- Los workers no acceden a secretos de producción.
- Repetir un webhook/acción no duplica estados ni movimientos.
- ES/EN cubre errores, formularios, estados y notificaciones.
- Las pruebas existentes de comercio, pagos, afiliados y autenticación siguen pasando.
- Build de producción y pruebas de regresión pasan antes de abrir PR para fusión.

## 16. Riesgos y límites pendientes

1. Elegir proveedor de almacenamiento privado compatible con el despliegue actual.
2. Elegir proveedor/infraestructura aislada para workers de análisis y conversión AAB.
3. Definir flujo de firma AAB sin custodia de claves privadas.
4. Revisar el esquema real de verificación Didit antes de conectarlo al rol developer.
5. Verificar la política legal, derechos de autor, privacidad y disponibilidad de pagos por país.
6. Revisar el catch-all API y dividir responsabilidades gradualmente; no reescribirlo durante el MVP.

**Regla de despliegue:** esta rama no se fusiona automáticamente a `main` ni se despliega a producción. Cada fase requiere pruebas y revisión.
