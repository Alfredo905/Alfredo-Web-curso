
document.addEventListener("DOMContentLoaded", function () {

    // ==================================================
    // 01. OPCIONES DE CADA ÁMBITO
    // ==================================================

    const opciones = {
        hardware: [
            "Ordenador no enciende",
            "No se ve bien la pantalla",
            "No funciona pantalla, ratón o teclado",
            "Problemas con el audio o los cascos"
        ],

        o365: [
            "Correo",
            "Excel",
            "Word",
            "Drive"
        ],

        corporativas: [
            "CRM",
            "CTI",
            "FICHAJE"
        ]
    };


    // ==================================================
    // 02. ELEMENTOS DEL HTML
    // ==================================================

    const botones = document.querySelectorAll(".boton-ambito");
    const desplegable = document.getElementById("opcion");
    const ambitoInput = document.getElementById("ambito-seleccionado");
    const formulario = document.getElementById("formulario-incidencia");
    const nombre = document.getElementById("nombre");
    const correo = document.getElementById("correo");
    const puedeTrabajar = document.getElementById("puede-trabajar");
    const descripcion = document.getElementById("descripcion");
    const contador = document.getElementById("caracteres");
    const mensaje = document.getElementById("mensaje");
    const botonEnviar = formulario.querySelector(".boton-enviar");


    // ==================================================
    // 03. MOSTRAR MENSAJES
    // ==================================================

    function mostrarMensaje(tipo, texto) {
        mensaje.className = tipo;
        mensaje.textContent = texto;
    }


    // ==================================================
    // 04. ACTUALIZAR EL DESPLEGABLE
    // ==================================================

    function actualizarDesplegable(ambito) {

        desplegable.innerHTML = "";

        const opcionInicial = document.createElement("option");

        opcionInicial.value = "";
        opcionInicial.textContent = "Selecciona una opción";

        desplegable.appendChild(opcionInicial);

        if (!opciones[ambito]) {
            desplegable.disabled = true;
            return;
        }

        opciones[ambito].forEach(function (texto) {

            const nuevaOpcion = document.createElement("option");

            nuevaOpcion.value = texto;
            nuevaOpcion.textContent = texto;

            desplegable.appendChild(nuevaOpcion);

        });

        desplegable.disabled = false;
    }


    // ==================================================
    // 05. SELECCIÓN DE ÁMBITO
    // ==================================================

    botones.forEach(function (boton) {

        boton.addEventListener("click", function () {

            const ambito = boton.dataset.ambito;

            if (!opciones[ambito]) {
                return;
            }

            botones.forEach(function (elemento) {

                elemento.classList.remove("activo");
                elemento.setAttribute("aria-pressed", "false");

            });

            boton.classList.add("activo");
            boton.setAttribute("aria-pressed", "true");

            ambitoInput.value = ambito;

            actualizarDesplegable(ambito);

            mensaje.className = "";
            mensaje.textContent = "";

        });

    });


    // ==================================================
    // 06. CONTADOR DE CARACTERES
    // ==================================================

    descripcion.addEventListener("input", function () {

        contador.textContent = descripcion.value.length;

    });


    // ==================================================
    // 07. LIMPIAR FORMULARIO
    // ==================================================

    formulario.addEventListener("reset", function () {

        setTimeout(function () {

            botones.forEach(function (boton) {

                const seleccionado =
                    boton.dataset.ambito === "hardware";

                boton.classList.toggle("activo", seleccionado);

                boton.setAttribute(
                    "aria-pressed",
                    String(seleccionado)
                );

            });

            ambitoInput.value = "hardware";

            actualizarDesplegable("hardware");

            contador.textContent = "0";

            mensaje.className = "";
            mensaje.textContent = "";

            botonEnviar.disabled = false;
            botonEnviar.textContent = "Enviar incidencia";

        }, 0);

    });


    // ==================================================
    // 08. ENVÍO DE LA INCIDENCIA AL SERVIDOR
    // ==================================================

    formulario.addEventListener("submit", async function (evento) {

        evento.preventDefault();

        // VALIDACIÓN DEL FORMULARIO

        if (!formulario.checkValidity()) {

            formulario.reportValidity();
            return;

        }

        // COMPROBAR ÁMBITO

        const ambito = ambitoInput.value;

        if (!opciones[ambito]) {

            mostrarMensaje(
                "error",
                "Selecciona un ámbito de la incidencia."
            );

            return;

        }

        // COMPROBAR OPCIÓN

        const opcionSeleccionada = desplegable.value;

        if (!opciones[ambito].includes(opcionSeleccionada)) {

            mostrarMensaje(
                "error",
                "Selecciona una opción válida para la incidencia."
            );

            return;

        }

        // PREPARAR LOS DATOS

        const datosIncidencia = {

            nombre: nombre.value.trim(),

            correo: correo.value.trim(),

            "puede-trabajar": puedeTrabajar.value,

            ambito: ambito,

            opcion: opcionSeleccionada,

            descripcion: descripcion.value.trim()

        };

        // EVITAR ENVÍOS DUPLICADOS

        botonEnviar.disabled = true;
        botonEnviar.textContent = "Enviando...";

        mostrarMensaje(
            "",
            "Enviando la incidencia al servidor..."
        );

        // ENVIAR DATOS AL SERVIDOR

        try {

            const respuesta = await fetch("/api/incidencias", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(datosIncidencia)

            });

            // LEER RESPUESTA DEL SERVIDOR

            const resultado = await respuesta.json().catch(function () {
                return {};
            });

            // COMPROBAR RESPUESTA

            if (!respuesta.ok) {

                throw new Error(
                    resultado.mensaje ||
                    "El servidor no ha podido recibir la incidencia."
                );

            }

            // ENVÍO CORRECTO

            // Primero limpiar el formulario.
            formulario.reset();

            // Después mostrar la confirmación.
            // Se ejecuta después de la limpieza programada
            // por el evento reset.

            setTimeout(function () {

                mostrarMensaje(
                    "exito",
                    resultado.mensaje ||
                    "Incidencia recibida correctamente."
                );

            }, 0);


        } catch (error) {

            // ERROR EN EL ENVÍO

            console.error(
                "Error al enviar la incidencia:",
                error
            );

            mostrarMensaje(
                "error",
                error.message ||
                "No se ha podido conectar con el servidor. Inténtalo de nuevo."
            );

        } finally {

            // RECUPERAR BOTÓN DE ENVÍO

            botonEnviar.disabled = false;
            botonEnviar.textContent = "Enviar incidencia";

        }

    });


    // ==================================================
    // 09. INICIALIZACIÓN DEL FORMULARIO
    // ==================================================

    botones.forEach(function (boton) {

        const seleccionado =
            boton.dataset.ambito === "hardware";

        boton.classList.toggle("activo", seleccionado);

        boton.setAttribute(
            "aria-pressed",
            String(seleccionado)
        );

    });

    ambitoInput.value = "hardware";

    actualizarDesplegable("hardware");

    contador.textContent = "0";

});
