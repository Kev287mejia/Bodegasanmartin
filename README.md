# Sistema de Gestión y Control de Bodega — Finca El Paraíso

**Industrial Comercial San Martín, S.A.**  
Gerencia de Tecnología y Sistemas · División Agroindustrial  
Ubicación operativa: Km 66.8 Carretera Nandaime - Rivas, Nicaragua

---

## 1. Propósito Institucional

Plataforma corporativa diseñada para administrar, controlar y auditar de extremo a extremo las operaciones del almacén de insumos y materiales de **Finca El Paraíso**.

El sistema establece un estándar único de control interno sobre las existencias físicas, garantizando exactitud en los saldos por lote, disciplina en la rotación por fecha de vencimiento, respaldo documental en cada salida hacia campo y trazabilidad completa ante revisiones de Administración y Auditoría Interna.

---

## 2. Alcance Funcional

### Catálogo Maestro y Control de Existencias
- Registro estructurado de insumos por familia operativa: Farmacia Veterinaria, Agroquímicos y Pasturas, Alimentos y Sales Minerales, Repuestos y Maquinaria, Ferretería y Cercas, Combustibles y Lubricantes, e Insumos Generales y Equipo de Protección Personal.
- Administración de ubicaciones físicas dentro de bodega organizadas por zona, pasillo, estante y nivel.
- Control estricto por número de lote, fecha de caducidad, proveedor, documento de ingreso y costo unitario de presentación.
- Asignación prioritaria de despacho bajo criterio de primer vencimiento en salir, previniendo pérdidas por obsolescencia o caducidad en almacén.
- Carga masiva controlada mediante plantillas institucionales para levantamientos iniciales de inventario.

### Despacho de Materiales y Documentación Oficial
- Emisión de comprobantes numerados de salida de bodega con captura de destinatario, identificación, área de destino en finca y firma de conformidad.
- Gestión de devoluciones parciales al almacén con reintegro automático a las existencias del lote de origen.
- Generación de formatos oficiales de operación agropecuaria (actas de traslado, sanidad, alimentación y movimiento en corrales) alineados a la papelería institucional de la compañía.
- Procedimiento formal de anulación documental con justificación tipificada y reversión íntegra de saldos.

### Integración de Requisas Operativas
- Bandeja centralizada para la recepción, seguimiento y atención de requisas solicitadas por las áreas productivas de la finca.
- Conciliación entre cantidades solicitadas y cantidades efectivamente despachadas desde almacén, manteniendo sincronía con la gestión administrativa central de la empresa.

### Resguardo de Equipos y Herramientas
- Control de préstamos de herramientas y equipos de trabajo asignados al personal operativo.
- Seguimiento de códigos de identificación, fechas compromiso de devolución, estado físico de salida y verificación de condiciones al retorno.

### Kardex, Valorización y Auditoría SGC
- Libro mayor inalterable de movimientos por insumo con trazabilidad de saldo anterior, variación, saldo resultante y responsable de ejecución.
- Reportes gerenciales de valorización de inventario por zona, rotación de consumo por destino y alertas tempranas por niveles mínimos de reabastecimiento.
- Bitácora oficial de auditoría y control de sistema (`SGC-TI-AUD-01`) con registro detallado de accesos, operaciones regulares e incidencias para revisión ejecutiva.

---

## 3. Gobierno Operativo y Perfiles de Acceso

El acceso al sistema se rige bajo segregación formal de funciones:

| Perfil | Responsabilidad Principal | Alcance de Autorización |
| :--- | :--- | :--- |
| **Super Administrador** | Gobierno integral del sistema y control interno | Acceso total a módulos operativos, gestión de cuentas y sesiones, anulación justificada de documentos, depuración controlada de catálogo y emisión de bitácoras completas de auditoría. |
| **Administrador de Bodega** | Jefatura y administración diaria del almacén | Gestión del catálogo de insumos, registro de ingresos por compra, ajustes justificados de lote, bajas por merma, atención de requisas, despachos, herramientas y consulta de reportes operativos. |
| **Operador de Salida** | Atención en ventanilla de despacho | Consulta de disponibilidad y ubicación física en estantería, atención de requisas autorizadas, emisión de remisiones de entrega, devoluciones parciales y control de préstamos de herramientas. |

---

## 4. Organización del Repositorio

El código fuente se estructura bajo separación modular de responsabilidades:

```text
├── packages/
│   └── shared/      Definiciones corporativas, catálogos oficiales, perfiles de autorización y reglas de validación
├── apps/
│   ├── api/         Núcleo transaccional de almacén, resguardo de integridad, cálculo de existencias y emisión documental
│   └── web/         Portal operativo de gestión de bodega, tableros de seguimiento y consola de auditoría
└── .env.example     Plantilla referencial de parámetros de configuración para servidor de planta
```

---

## 5. Lineamientos de Gestión del Repositorio

1. **Integridad de la Rama Principal:** La rama `main` conserva únicamente entregas verificadas y aptas para operación en planta.
2. **Estándar de Confirmaciones de Cambio:** Todo registro en el historial de versiones debe redactarse en lenguaje ejecutivo, claro y descriptivo en español, reflejando el alcance funcional del cambio sin abreviaturas informales ni prefijos automatizados.
3. **Protección de Información Sensible:** Ningún colaborador debe incorporar credenciales reales, certificados, archivos `.env` ni bases de datos operativas en el repositorio. Véase el documento `SECURITY.md` para mayor detalle.
4. **Trazabilidad Documental:** Cualquier modificación que impacte el cálculo de saldos, las remisiones emitidas o los permisos de usuario requiere revisión previa de la dirección del proyecto.

---

## 6. Dirección y Autoría del Proyecto

**Ing. Kevin Mejía**  
*Software Project Leader*  
Gerencia de Tecnología y Sistemas  
**Industrial Comercial San Martín, S.A.**
