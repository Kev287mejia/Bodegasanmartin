# Política de Seguridad y Confidencialidad de la Información

**Organización:** Industrial Comercial San Martín, S.A.  
**Unidad Operativa:** Bodega de Insumos — Finca El Paraíso  
**Área Rectora:** Gerencia de Tecnología y Sistemas

---

## 1. Clasificación del Activo

El presente repositorio constituye un activo de propiedad exclusiva de **Industrial Comercial San Martín, S.A.** Su contenido está sujeto a las normas internas de control, resguardo patrimonial y confidencialidad operativa de la compañía.

## 2. Resguardo de Credenciales y Datos Operativos

Queda estrictamente prohibido incorporar en el historial de versiones cualquiera de los siguientes elementos:

- Contraseñas reales, llaves de firma de sesión o cadenas de conexión productivas.
- Archivos de configuración local (`.env`) con parámetros de red interna o cuentas de correo institucional.
- Copias de bases de datos operativas, respaldos de movimientos de bodega o listados reales con información sensible de proveedores y personal.

Toda parametrización sensible debe suministrarse exclusivamente mediante variables de entorno en el servidor autorizado de planta, tomando como referencia documental la plantilla `.env.example`.

## 3. Segregación de Funciones y Control de Acceso

El sistema aplica controles de autorización basados en el principio de mínimo privilegio:

- Las operaciones críticas de anulación documental, depuración de catálogo, consulta integral de auditoría y administración de cuentas están restringidas exclusivamente a la dirección autorizada (`Super Administrador`).
- Cada evento de acceso, intento rechazado, ajuste de existencias o despacho genera un registro permanente en la bitácora oficial bajo el código documental `SGC-TI-AUD-01`.

## 4. Reporte de Incidentes

Cualquier anomalía de acceso, hallazgo de seguridad o exposición involuntaria de credenciales debe notificarse de inmediato a la dirección técnica del proyecto:

- **Responsable:** Ing. Kevin Mejía — *Software Project Leader*  
- **Dependencia:** Gerencia de Tecnología y Sistemas · Industrial Comercial San Martín, S.A.
