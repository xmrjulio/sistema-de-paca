# Pacas Store

Sistema web para administrar un emprendimiento de ropa de pacas.

## Funciones incluidas

- Panel con dinero cobrado, saldo pendiente, ventas del día y número de ventas.
- Registro de una venta con varios productos diferentes.
- Categoría, nombre/referencia opcional, cantidad y precio unitario por producto.
- Descripción general de la venta.
- Registro de pago inicial y abonos parciales posteriores.
- Búsqueda de clientes y deudores por nombre (no se solicita teléfono).
- Apartados de deudas y ventas completamente pagadas.
- Historial de cada cliente.
- Inventario de prendas, cantidades, costo y precio de venta.
- Reportes diarios y resumen de dinero recibido y deuda por cliente.
- Almacenamiento local con IndexedDB.
- Copia de seguridad e importación/exportación JSON.
- Sincronización opcional con Supabase y autenticación por correo.

## Cómo abrir el sistema

1. Descarga y descomprime el ZIP.
2. Abre la carpeta `pacas_store`.
3. Haz doble clic en `index.html`.

Para evitar restricciones del navegador y trabajar de forma más estable, puedes abrir la carpeta con Visual Studio Code y usar la extensión **Live Server** (clic derecho en `index.html` > Open with Live Server).

El sistema local no necesita una cuenta ni Internet después de cargar los archivos. Google Fonts y la librería de Supabase se cargan desde CDN cuando hay conexión.

## Cómo usar las ventas

1. Entra en **Registrar venta**.
2. Escribe el nombre del cliente.
3. Agrega una o más prendas.
4. Para cada prenda selecciona la categoría, escribe una referencia/nombre opcional, cantidad y precio unitario.
5. Agrega una descripción general si la necesitas.
6. En “Dinero recibido ahora” escribe lo que el cliente entrega en ese momento. Si no paga, deja 0.
7. Guarda la venta.

El total se calcula como cantidad × precio unitario de cada línea. El saldo es total de venta menos todos los pagos registrados.

## Inventario

Puedes registrar prendas con nombre/referencia, categoría, cantidad, costo y precio. Si seleccionas una prenda del inventario al registrar una venta, el sistema descuenta la cantidad vendida. Si la venta no se vincula a una prenda del inventario, se registra como venta sin modificar existencias.

**Importante:** crea en inventario una referencia distinta para prendas que necesites controlar por separado. El inventario es un control básico de unidades, no un sistema de códigos de barras o variantes por talla/color.

## Copias de seguridad

En Configuración pulsa **Exportar copia JSON** y guarda el archivo en otro lugar seguro. Para restaurar, usa **Importar copia JSON**. Importar agrega o actualiza registros por ID; no borra los demás.

Los datos locales están guardados en el navegador y dispositivo actual. Borrar los datos del navegador, cambiar de dispositivo o perder el equipo puede hacer que no estén disponibles. Exporta copias con frecuencia.

## Activar Supabase (opcional)

1. Crea un proyecto en Supabase.
2. En SQL Editor ejecuta el contenido de `supabase.sql`.
3. En Project Settings > API copia Project URL y la clave `anon` / `publishable`.
4. Pega esos dos valores en `config.js`.
5. Recarga el sistema.
6. En Configuración crea una cuenta o inicia sesión.
7. Pulsa **Sincronizar ahdora** en cada dispositivo.

La sincronización sube los registros locales y descarga los registros de esa cuenta. Los datos se guardan en una tabla protegida con Row Level Security. Cada usuario autenticado solo puede leer o modificar sus propios registros.

No uses la clave `service_role` en el navegador. Activa confirmación de correo en Supabase si deseas exigir verificación antes de iniciar sesión.

## Cálculo de pagos

- Pagado: el total abonado es igual al total de la venta.
- Parcial: existe algún abono, pero todavía queda saldo.
- Pendiente: no se ha recibido dinero y queda saldo.
- Los pagos quedan como movimientos separados, con fecha y nota.
- Una venta solo aparece en **Pagados** cuando su saldo llega a cero.
- Si el pago cubre parcialmente una venta, esta permanece en **Deudas** con el saldo restante.

## Estructura

- `index.html`: estructura de las pantallas.
- `styles.css`: diseño adaptable.
- `app.js`: lógica y almacenamiento.
- `config.js`: configuración opcional de Supabase.
- `supabase.sql`: tabla y políticas de seguridad.
