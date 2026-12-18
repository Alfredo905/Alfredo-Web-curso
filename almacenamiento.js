
/* ==================================================
   EMTD - SOPORTE TÉCNICO
   Módulo de almacenamiento JSON
================================================== */

const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

// CARPETA DE DATOS

const RUTA_DATA = path.join(__dirname, "data");

// ARCHIVOS PERMITIDOS Y SU CONTENIDO INICIAL

const ARCHIVOS = {
    "usuarios.json": [],
    "incidencias.json": [],
    "invitaciones.json": [],
    "departamentos.json": [],
    "configuracion.json": {
        aplicacion: "Soporte Técnico EMTD",
        version: "1.0.0",
        registroPublico: false,
        administradorInicialCreado: false
    }
};

// COLA PARA EVITAR ESCRITURAS SIMULTÁNEAS
// SOBRE EL MISMO ARCHIVO

const colasEscritura = new Map();

// ==================================================
// COMPROBAR NOMBRE DEL ARCHIVO
// ==================================================

function obtenerRuta(nombreArchivo) {

    if (!Object.prototype.hasOwnProperty.call(ARCHIVOS, nombreArchivo)) {
        throw new Error("Archivo JSON no permitido.");
    }

    return path.join(RUTA_DATA, nombreArchivo);
}

// ==================================================
// INICIALIZAR ALMACENAMIENTO
// ==================================================

async function inicializarAlmacenamiento() {

    await fs.mkdir(RUTA_DATA, { recursive: true });

    for (const [nombreArchivo, contenidoInicial] of Object.entries(ARCHIVOS)) {

        const ruta = obtenerRuta(nombreArchivo);

        try {

            // Crear solamente si el archivo no existe.
            await fs.writeFile(
                ruta,
                JSON.stringify(contenidoInicial, null, 4),
                { encoding: "utf8", flag: "wx" }
            );

        } catch (error) {

            if (error.code !== "EEXIST") {
                throw error;
            }

        }

        // Comprobar que el contenido existente es JSON válido.
        await leerJSON(nombreArchivo);
    }

    return true;
}

// ==================================================
// LEER ARCHIVO JSON
// ==================================================

async function leerJSON(nombreArchivo) {

    const ruta = obtenerRuta(nombreArchivo);

    const contenido = await fs.readFile(ruta, "utf8");

    return JSON.parse(contenido);
}

// ==================================================
// GUARDAR ARCHIVO JSON
// ==================================================

async function guardarJSON(nombreArchivo, datos) {

    const ruta = obtenerRuta(nombreArchivo);

    // Comprobar que los datos se pueden convertir a JSON.
    const contenido = JSON.stringify(datos, null, 4);

    if (contenido === undefined) {
        throw new Error("Los datos no se pueden guardar en formato JSON.");
    }

    // Mantener una cola independiente por archivo.
    const escrituraAnterior = colasEscritura.get(nombreArchivo) || Promise.resolve();

    const nuevaEscritura = escrituraAnterior
        .catch(() => {})
        .then(async () => {

            const archivoTemporal = path.join(
                RUTA_DATA,
                `${nombreArchivo}.${crypto.randomUUID()}.tmp`
            );

            try {

                await fs.writeFile(
                    archivoTemporal,
                    contenido,
                    "utf8"
                );

                // Sustituir el archivo anterior.
                await fs.rename(archivoTemporal, ruta);

            } catch (error) {

                await fs.unlink(archivoTemporal).catch(() => {});

                throw error;
            }
        });

    colasEscritura.set(nombreArchivo, nuevaEscritura);

    try {

        await nuevaEscritura;

    } finally {

        if (colasEscritura.get(nombreArchivo) === nuevaEscritura) {
            colasEscritura.delete(nombreArchivo);
        }
    }

    return true;
}

// ==================================================
// EXPORTAR FUNCIONES
// ==================================================

module.exports = {
    inicializarAlmacenamiento,
    leerJSON,
    guardarJSON
};

