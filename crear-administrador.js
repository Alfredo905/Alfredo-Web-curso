
/* ==================================================
   EMTD - SOPORTE TÉCNICO
   Creación del administrador inicial
================================================== */

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const readline = require("readline/promises");

const {
    inicializarAlmacenamiento,
    leerJSON,
    guardarJSON
} = require("./almacenamiento");

// ==================================================
// SOLICITAR CONTRASEÑA SIN MOSTRARLA
// ==================================================

function solicitarSecreto(mensaje) {

    return new Promise((resolve, reject) => {

        if (!process.stdin.isTTY || !process.stdin.setRawMode) {
            return reject(
                new Error("Ejecuta este programa desde un terminal interactivo.")
            );
        }

        let secreto = "";

        process.stdout.write(mensaje);

        process.stdin.setEncoding("utf8");
        process.stdin.setRawMode(true);
        process.stdin.resume();

        function finalizar(error, valor) {

            process.stdin.removeListener("data", recibirDatos);
            process.stdin.setRawMode(false);
            process.stdout.write("\n");

            if (error) {
                reject(error);
            } else {
                resolve(valor);
            }
        }

        function recibirDatos(tecla) {

            for (const caracter of tecla) {

                // Ctrl + C
                if (caracter === "\u0003") {
                    return finalizar(
                        new Error("Operación cancelada.")
                    );
                }

                // Enter
                if (caracter === "\r" || caracter === "\n") {
                    return finalizar(null, secreto);
                }

                // Retroceso
                if (caracter === "\u007f" || caracter === "\b") {

                    if (secreto.length > 0) {
                        secreto = secreto.slice(0, -1);
                        process.stdout.write("\b \b");
                    }

                    continue;
                }

                // Ignorar otras teclas de control.
                if (caracter.charCodeAt(0) < 32) {
                    continue;
                }

                secreto += caracter;
                process.stdout.write("*");
            }
        }

        process.stdin.on("data", recibirDatos);
    });
}

// ==================================================
// VALIDAR CORREO
// ==================================================

function correoValido(correo) {

    const patron = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    return (
        typeof correo === "string" &&
        correo.length <= 254 &&
        patron.test(correo)
    );
}

// ==================================================
// PROGRAMA PRINCIPAL
// ==================================================

async function crearAdministrador() {

    console.log("");
    console.log("========================================");
    console.log("   EMTD - ADMINISTRADOR INICIAL");
    console.log("========================================");
    console.log("");

    // Preparar los archivos JSON.
    await inicializarAlmacenamiento();

    const usuarios = await leerJSON("usuarios.json");
    const configuracion = await leerJSON("configuracion.json");

    if (!Array.isArray(usuarios)) {
        throw new Error("El archivo usuarios.json no contiene una lista válida.");
    }

    if (
        !configuracion ||
        typeof configuracion !== "object" ||
        Array.isArray(configuracion)
    ) {
        throw new Error("El archivo configuracion.json no es válido.");
    }

    // Impedir crear otro administrador inicial.
    const administradorExistente = usuarios.some(
        usuario => usuario.rol === "administrador"
    );

    if (
        configuracion.administradorInicialCreado === true ||
        administradorExistente
    ) {
        throw new Error(
            "Ya existe un administrador. No se puede crear otro administrador inicial."
        );
    }

    const interfaz = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    try {

        const nombre = (
            await interfaz.question("Nombre completo: ")
        ).trim();

        const correo = (
            await interfaz.question("Correo electrónico: ")
        ).trim().toLowerCase();

        if (nombre.length < 2 || nombre.length > 80) {
            throw new Error("El nombre debe tener entre 2 y 80 caracteres.");
        }

        if (!correoValido(correo)) {
            throw new Error("El correo electrónico no es válido.");
        }

        // Comprobar que el correo no está registrado.
        const correoExistente = usuarios.some(
            usuario =>
                typeof usuario.correo === "string" &&
                usuario.correo.toLowerCase() === correo
        );

        if (correoExistente) {
            throw new Error("Este correo ya está registrado.");
        }

        interfaz.close();

        const password = await solicitarSecreto(
            "Contraseña (mínimo 12 caracteres): "
        );

        if (password.length < 12 || password.length > 128) {
            throw new Error(
                "La contraseña debe tener entre 12 y 128 caracteres."
            );
        }

        const confirmacion = await solicitarSecreto(
            "Repite la contraseña: "
        );

        if (password !== confirmacion) {
            throw new Error("Las contraseñas no coinciden.");
        }

        // Proteger la contraseña.
        const passwordHash = await bcrypt.hash(password, 12);

        // Crear el administrador.
        const administrador = {
            id: crypto.randomUUID(),
            nombre,
            correo,
            passwordHash,
            rol: "administrador",
            estado: "activo",
            fechaCreacion: new Date().toISOString(),
            tokenVersion: 0
        };

        // Guardar primero el usuario.
        usuarios.push(administrador);

        await guardarJSON("usuarios.json", usuarios);

        // Marcar la configuración como inicializada.
        configuracion.administradorInicialCreado = true;

        await guardarJSON("configuracion.json", configuracion);

        console.log("");
        console.log("========================================");
        console.log(" ADMINISTRADOR CREADO CORRECTAMENTE");
        console.log("========================================");
        console.log("Nombre:", administrador.nombre);
        console.log("Correo:", administrador.correo);
        console.log("Rol: administrador");
        console.log("Contraseña: protegida correctamente");
        console.log("========================================");
        console.log("");

    } finally {

        if (!interfaz.closed) {
            interfaz.close();
        }
    }
}

// ==================================================
// EJECUCIÓN
// ==================================================

crearAdministrador().catch(error => {

    console.error("");
    console.error("ERROR:", error.message);
    console.error("");
    process.exitCode = 1;

});

