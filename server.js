
/* ==================================================
   EMTD - SOPORTE TÉCNICO
   Escuela Municipal de Talento Digital
   Servidor Express
================================================== */

// ==================================================
// 1. IMPORTAR MÓDULOS
// ==================================================

require("dotenv").config();

const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const cookieSession = require("cookie-session");
const nodemailer = require("nodemailer");
const crypto = require("crypto");

const {
    inicializarAlmacenamiento,
    leerJSON,
    guardarJSON
} = require("./almacenamiento");

const app = express();
const PORT = process.env.PORT || 3000;

// ==================================================
// 2. CONFIGURACIÓN DE SEGURIDAD
// ==================================================

const SESSION_SECRET = process.env.SESSION_SECRET;

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
    throw new Error(
        "Falta SESSION_SECRET en .env o tiene menos de 32 caracteres."
    );
}

const APP_BASE_URL = (
    process.env.APP_BASE_URL || `http://localhost:${PORT}`
).replace(/\/+$/, "");

const ROLES_PERMITIDOS = [
    "empleado",
    "tecnico",
    "responsable_soporte",
    "administrador"
];

const ESTADOS_PERMITIDOS = [
    "activo",
    "pendiente",
    "inactivo"
];

// ==================================================
// 3. CONFIGURACIÓN DE CORREO
// ==================================================

if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw new Error(
        "Faltan EMAIL_USER o EMAIL_PASS en el archivo .env."
    );
}

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS.replace(/\s/g, "")
    }
});

// ==================================================
// 4. RUTAS DEL PROYECTO
// ==================================================

const RUTA_PRINCIPAL = __dirname;
const RUTA_PUBLIC = path.join(RUTA_PRINCIPAL, "Public");

// ==================================================
// 5. OPCIONES DEL FORMULARIO DE INCIDENCIAS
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
// 6. CONFIGURACIÓN GENERAL
// ==================================================

app.use(express.json({ limit: "10kb" }));

app.use(cookieSession({
    name: "emtd_session",
    keys: [SESSION_SECRET],
    maxAge: 8 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
}));

app.use("/Public", express.static(RUTA_PUBLIC));

// ==================================================
// 7. FUNCIONES GENERALES
// ==================================================

function correoValido(correo) {

    return (
        typeof correo === "string" &&
        correo.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)
    );
}

function normalizarCorreo(correo) {
    return correo.trim().toLowerCase();
}

function datosPublicosUsuario(usuario) {

    return {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
        estado: usuario.estado,
        fechaCreacion: usuario.fechaCreacion
    };
}

async function buscarUsuarioPorCorreo(correo) {

    const usuarios = await leerJSON("usuarios.json");

    return usuarios.find(usuario =>
        typeof usuario.correo === "string" &&
        usuario.correo.toLowerCase() === correo.toLowerCase()
    );
}

function generarToken() {
    return crypto.randomBytes(32).toString("hex");
}

function calcularHashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

// ==================================================
// 8. COMPROBAR AUTENTICACIÓN
// ==================================================

async function requiereAutenticacion(req, res, next) {

    try {

        if (!req.session || !req.session.usuarioId) {
            return res.status(401).json({
                estado: "error",
                mensaje: "Debes iniciar sesión para acceder."
            });
        }

        const usuarios = await leerJSON("usuarios.json");

        const usuario = usuarios.find(
            elemento => elemento.id === req.session.usuarioId
        );

        if (!usuario || usuario.estado !== "activo") {

            req.session = null;

            return res.status(401).json({
                estado: "error",
                mensaje: "La sesión no es válida o la cuenta está inactiva."
            });
        }

        const versionActual = Number(usuario.tokenVersion || 0);

        if (versionActual !== req.session.tokenVersion) {

            req.session = null;

            return res.status(401).json({
                estado: "error",
                mensaje: "La sesión ha caducado. Inicia sesión de nuevo."
            });
        }

        req.usuario = usuario;
        next();

    } catch (error) {
        next(error);
    }
}

// ==================================================
// 9. COMPROBAR ROL DE ADMINISTRADOR
// ==================================================

function requiereAdministrador(req, res, next) {

    if (!req.usuario || req.usuario.rol !== "administrador") {

        return res.status(403).json({
            estado: "error",
            mensaje: "No tienes permisos de administrador."
        });
    }

    next();
}

// ==================================================
// 10. GESTIÓN DE INVITACIONES
// ==================================================

async function crearInvitacion(usuario) {

    const invitaciones = await leerJSON("invitaciones.json");

    if (!Array.isArray(invitaciones)) {
        throw new Error("El archivo de invitaciones no es válido.");
    }

    // Invalidar invitaciones anteriores del mismo usuario.

    for (const invitacion of invitaciones) {

        if (
            invitacion.usuarioId === usuario.id &&
            !invitacion.usado
        ) {
            invitacion.usado = true;
            invitacion.fechaInvalidacion = new Date().toISOString();
        }
    }

    const token = generarToken();

    const nuevaInvitacion = {
        id: crypto.randomUUID(),
        usuarioId: usuario.id,
        tokenHash: calcularHashToken(token),
        fechaCreacion: new Date().toISOString(),
        fechaExpiracion: new Date(
            Date.now() + 24 * 60 * 60 * 1000
        ).toISOString(),
        usado: false
    };

    invitaciones.push(nuevaInvitacion);

    await guardarJSON("invitaciones.json", invitaciones);

    return token;
}

// ==================================================
// 11. ENVIAR CORREO DE ACTIVACIÓN
// ==================================================

async function enviarCorreoActivacion(usuario, token) {

    const enlace =
        `${APP_BASE_URL}/activar-cuenta.html?token=${encodeURIComponent(token)}`;

    await transporter.sendMail({

        from: `"Soporte Técnico EMTD" <${process.env.EMAIL_USER}>`,

        to: usuario.correo,

        subject: "Activa tu cuenta - Soporte Técnico EMTD",

        text:
            `Hola ${usuario.nombre}.\n\n` +
            `Se ha creado una cuenta para ti en el portal de Soporte Técnico EMTD.\n\n` +
            `Para activar tu cuenta y establecer tu contraseña, visita este enlace:\n\n` +
            `${enlace}\n\n` +
            `El enlace caduca en 24 horas y solo puede utilizarse una vez.\n\n` +
            `Si no has solicitado esta cuenta, puedes ignorar este mensaje.`,

        html: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#263445;">
                <div style="background:#173b63;padding:25px;color:white;">
                    <h2 style="margin:0;">Soporte Técnico EMTD</h2>
                </div>

                <div style="padding:25px;background:#f3f6fa;">
                    <h3>Activa tu cuenta</h3>

                    <p>Hola <strong>${escaparHTML(usuario.nombre)}</strong>.</p>

                    <p>
                        Se ha creado una cuenta para ti en el portal
                        de Soporte Técnico EMTD.
                    </p>

                    <p>
                        Pulsa el siguiente botón para activar tu cuenta
                        y establecer tu contraseña personal.
                    </p>

                    <p style="margin:30px 0;">
                        <a href="${enlace}"
                           style="background:#173b63;color:white;text-decoration:none;padding:14px 22px;border-radius:6px;display:inline-block;">
                            Activar mi cuenta
                        </a>
                    </p>

                    <p>
                        Este enlace caduca en 24 horas y solo puede
                        utilizarse una vez.
                    </p>

                    <p style="font-size:12px;color:#718096;">
                        Si no has solicitado esta cuenta, puedes ignorar
                        este mensaje.
                    </p>
                </div>
            </div>
        `
    });
}

function escaparHTML(texto) {

    return String(texto).replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

// ==================================================
// 12. PÁGINAS PÚBLICAS
// ==================================================

app.get("/", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "index.html"));
});

app.get("/index.html", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "index.html"));
});

app.get("/login.html", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "login.html"));
});

app.get("/activar-cuenta.html", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "activar-cuenta.html"));
});

// ==================================================
// 13. PANEL PRIVADO DE ADMINISTRACIÓN
// ==================================================

app.get(
    "/admin.html",
    requiereAutenticacion,
    requiereAdministrador,
    (req, res) => {
        res.sendFile(path.join(RUTA_PRINCIPAL, "admin.html"));
    }
);

// ==================================================
// 14. ARCHIVOS CSS Y JAVASCRIPT
// ==================================================

app.get("/estilos.css", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "estilos.css"));
});

app.get("/script.js", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "script.js"));
});

app.get("/cerrar-sesion.js", (req, res) => {
    res.sendFile(path.join(RUTA_PRINCIPAL, "cerrar-sesion.js"));
});

// ==================================================
// 15. ESTADO DEL SERVIDOR
// ==================================================

app.get("/health", (req, res) => {

    res.status(200).json({
        estado: "correcto",
        aplicacion: "Soporte Técnico EMTD",
        servidor: "Express",
        mensaje: "El servidor está funcionando correctamente."
    });
});

// ==================================================
// 16. INICIO DE SESIÓN
// ==================================================

app.post("/api/auth/login", async (req, res) => {

    const { correo, password } = req.body;

    if (
        typeof correo !== "string" ||
        typeof password !== "string" ||
        !correo.trim() ||
        !password
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "Debes introducir el correo y la contraseña."
        });
    }

    if (correo.trim().length > 254 || password.length > 128) {
        return res.status(400).json({
            estado: "error",
            mensaje: "Los datos introducidos no son válidos."
        });
    }

    const usuario = await buscarUsuarioPorCorreo(
        normalizarCorreo(correo)
    );

    if (
        !usuario ||
        usuario.estado !== "activo" ||
        !usuario.passwordHash
    ) {
        return res.status(401).json({
            estado: "error",
            mensaje: "Correo electrónico o contraseña incorrectos."
        });
    }

    const passwordCorrecta = await bcrypt.compare(
        password,
        usuario.passwordHash
    );

    if (!passwordCorrecta) {
        return res.status(401).json({
            estado: "error",
            mensaje: "Correo electrónico o contraseña incorrectos."
        });
    }

    req.session = {
        usuarioId: usuario.id,
        tokenVersion: Number(usuario.tokenVersion || 0)
    };

    return res.status(200).json({
        estado: "correcto",
        mensaje: "Inicio de sesión correcto.",
        usuario: datosPublicosUsuario(usuario)
    });
});

// ==================================================
// 17. CONSULTAR SESIÓN ACTUAL
// ==================================================

app.get(
    "/api/auth/me",
    requiereAutenticacion,
    (req, res) => {

        res.status(200).json({
            estado: "correcto",
            usuario: datosPublicosUsuario(req.usuario)
        });
    }
);

// ==================================================
// 18. CERRAR SESIÓN
// ==================================================

app.post("/api/auth/logout", (req, res) => {

    req.session = null;

    res.status(200).json({
        estado: "correcto",
        mensaje: "Sesión cerrada correctamente."
    });
});

// ==================================================
// 19. ACTIVAR CUENTA
// ==================================================

app.post("/api/auth/activar-cuenta", async (req, res) => {

    const { token, password } = req.body;

    if (
        typeof token !== "string" ||
        token.length !== 64 ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El enlace o la contraseña no son válidos."
        });
    }

    if (password.length < 12 || password.length > 128) {
        return res.status(400).json({
            estado: "error",
            mensaje: "La contraseña debe tener entre 12 y 128 caracteres."
        });
    }

    const invitaciones = await leerJSON("invitaciones.json");

    const hashToken = calcularHashToken(token);

    const invitacion = invitaciones.find(elemento =>
        elemento.tokenHash === hashToken &&
        elemento.usado === false
    );

    if (!invitacion) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El enlace no existe, ya se ha utilizado o ha caducado."
        });
    }

    if (new Date(invitacion.fechaExpiracion).getTime() < Date.now()) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El enlace de activación ha caducado."
        });
    }

    const usuarios = await leerJSON("usuarios.json");

    const usuario = usuarios.find(
        elemento => elemento.id === invitacion.usuarioId
    );

    if (!usuario || usuario.estado !== "pendiente") {
        return res.status(400).json({
            estado: "error",
            mensaje: "Esta cuenta ya no puede activarse."
        });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    usuario.passwordHash = passwordHash;
    usuario.estado = "activo";
    usuario.fechaActivacion = new Date().toISOString();
    usuario.tokenVersion = Number(usuario.tokenVersion || 0);

    invitacion.usado = true;
    invitacion.fechaUso = new Date().toISOString();

    await guardarJSON("usuarios.json", usuarios);
    await guardarJSON("invitaciones.json", invitaciones);

    return res.status(200).json({
        estado: "correcto",
        mensaje: "Tu cuenta se ha activado correctamente. Ya puedes iniciar sesión."
    });
});

// ==================================================
// 20. COMPROBAR ACCESO DE ADMINISTRADOR
// ==================================================

app.get(
    "/api/admin/comprobar-acceso",
    requiereAutenticacion,
    requiereAdministrador,
    (req, res) => {

        res.status(200).json({
            estado: "correcto",
            mensaje: "Acceso de administrador autorizado.",
            usuario: datosPublicosUsuario(req.usuario)
        });
    }
);

// ==================================================
// 21. RESUMEN DEL PANEL
// ==================================================

app.get(
    "/api/admin/resumen",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const usuarios = await leerJSON("usuarios.json");
        const incidencias = await leerJSON("incidencias.json");
        const departamentos = await leerJSON("departamentos.json");

        const tecnicos = usuarios.filter(usuario =>
            usuario.rol === "tecnico" &&
            usuario.estado === "activo"
        );

        res.status(200).json({
            usuarios: usuarios.length,
            incidencias: incidencias.length,
            departamentos: departamentos.length,
            tecnicos: tecnicos.length
        });
    }
);

// ==================================================
// 22. LISTAR USUARIOS
// ==================================================

app.get(
    "/api/admin/usuarios",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const usuarios = await leerJSON("usuarios.json");

        res.status(200).json({
            estado: "correcto",
            usuarios: usuarios.map(datosPublicosUsuario)
        });
    }
);

// ==================================================
// 23. CREAR USUARIO E INVITARLO
// ==================================================

app.post(
    "/api/admin/usuarios",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const { nombre, correo, rol } = req.body;

        if (
            typeof nombre !== "string" ||
            nombre.trim().length < 2 ||
            nombre.trim().length > 80
        ) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El nombre debe tener entre 2 y 80 caracteres."
            });
        }

        if (!correoValido(correo)) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El correo electrónico no es válido."
            });
        }

        if (!ROLES_PERMITIDOS.includes(rol)) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El perfil seleccionado no es válido."
            });
        }

        const usuarios = await leerJSON("usuarios.json");

        const correoNormalizado = normalizarCorreo(correo);

        const duplicado = usuarios.some(usuario =>
            usuario.correo.toLowerCase() === correoNormalizado
        );

        if (duplicado) {
            return res.status(409).json({
                estado: "error",
                mensaje: "Ya existe una cuenta con ese correo."
            });
        }

        const usuario = {
            id: crypto.randomUUID(),
            nombre: nombre.trim(),
            correo: correoNormalizado,
            passwordHash: null,
            rol,
            estado: "pendiente",
            fechaCreacion: new Date().toISOString(),
            tokenVersion: 0
        };

        usuarios.push(usuario);

        await guardarJSON("usuarios.json", usuarios);

        try {

            const token = await crearInvitacion(usuario);

            await enviarCorreoActivacion(usuario, token);

            return res.status(201).json({
                estado: "correcto",
                mensaje: "Usuario creado. La invitación se ha enviado correctamente.",
                usuario: datosPublicosUsuario(usuario)
            });

        } catch (error) {

            console.error(
                "Error al enviar invitación:",
                error.message
            );

            return res.status(201).json({
                estado: "pendiente",
                mensaje: "La cuenta se ha creado, pero no se pudo enviar el correo. Puedes reenviar la invitación.",
                usuario: datosPublicosUsuario(usuario)
            });
        }
    }
);

// ==================================================
// 24. MODIFICAR USUARIO
// ==================================================

app.put(
    "/api/admin/usuarios/:id",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const { nombre, correo, rol } = req.body;

        if (
            typeof nombre !== "string" ||
            nombre.trim().length < 2 ||
            nombre.trim().length > 80
        ) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El nombre debe tener entre 2 y 80 caracteres."
            });
        }

        if (!correoValido(correo)) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El correo electrónico no es válido."
            });
        }

        if (!ROLES_PERMITIDOS.includes(rol)) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El perfil seleccionado no es válido."
            });
        }

        const usuarios = await leerJSON("usuarios.json");

        const usuario = usuarios.find(
            elemento => elemento.id === req.params.id
        );

        if (!usuario) {
            return res.status(404).json({
                estado: "error",
                mensaje: "No se ha encontrado el usuario."
            });
        }

        const correoNormalizado = normalizarCorreo(correo);

        const duplicado = usuarios.some(elemento =>
            elemento.id !== usuario.id &&
            elemento.correo.toLowerCase() === correoNormalizado
        );

        if (duplicado) {
            return res.status(409).json({
                estado: "error",
                mensaje: "Ese correo ya pertenece a otro usuario."
            });
        }

        if (
            usuario.estado === "activo" &&
            usuario.rol === "administrador" &&
            rol !== "administrador"
        ) {

            const administradoresActivos = usuarios.filter(elemento =>
                elemento.rol === "administrador" &&
                elemento.estado === "activo"
            );

            if (administradoresActivos.length <= 1) {
                return res.status(400).json({
                    estado: "error",
                    mensaje: "No puedes quitar el rol al último administrador activo."
                });
            }
        }

        usuario.nombre = nombre.trim();
        usuario.correo = correoNormalizado;
        usuario.rol = rol;

        await guardarJSON("usuarios.json", usuarios);

        res.status(200).json({
            estado: "correcto",
            mensaje: "Usuario actualizado correctamente.",
            usuario: datosPublicosUsuario(usuario)
        });
    }
);

// ==================================================
// 25. ACTIVAR O DESACTIVAR USUARIO
// ==================================================

app.patch(
    "/api/admin/usuarios/:id/estado",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const { estado } = req.body;

        if (!["activo", "inactivo"].includes(estado)) {
            return res.status(400).json({
                estado: "error",
                mensaje: "El estado solicitado no es válido."
            });
        }

        const usuarios = await leerJSON("usuarios.json");

        const usuario = usuarios.find(
            elemento => elemento.id === req.params.id
        );

        if (!usuario) {
            return res.status(404).json({
                estado: "error",
                mensaje: "No se ha encontrado el usuario."
            });
        }

        if (usuario.id === req.usuario.id && estado === "inactivo") {
            return res.status(400).json({
                estado: "error",
                mensaje: "No puedes desactivar tu propia cuenta."
            });
        }

        if (estado === "activo" && !usuario.passwordHash) {
            return res.status(400).json({
                estado: "error",
                mensaje: "Esta cuenta todavía no tiene contraseña. Debe activarse mediante invitación."
            });
        }

        if (
            usuario.estado === "activo" &&
            usuario.rol === "administrador" &&
            estado === "inactivo"
        ) {

            const administradoresActivos = usuarios.filter(elemento =>
                elemento.rol === "administrador" &&
                elemento.estado === "activo"
            );

            if (administradoresActivos.length <= 1) {
                return res.status(400).json({
                    estado: "error",
                    mensaje: "No puedes desactivar al último administrador activo."
                });
            }
        }

        usuario.estado = estado;
        usuario.tokenVersion = Number(usuario.tokenVersion || 0) + 1;

        await guardarJSON("usuarios.json", usuarios);

        res.status(200).json({
            estado: "correcto",
            mensaje: estado === "activo"
                ? "Usuario reactivado correctamente."
                : "Usuario desactivado correctamente.",
            usuario: datosPublicosUsuario(usuario)
        });
    }
);

// ==================================================
// 26. REENVIAR INVITACIÓN
// ==================================================

app.post(
    "/api/admin/usuarios/:id/reenviar-invitacion",
    requiereAutenticacion,
    requiereAdministrador,
    async (req, res) => {

        const usuarios = await leerJSON("usuarios.json");

        const usuario = usuarios.find(
            elemento => elemento.id === req.params.id
        );

        if (!usuario) {
            return res.status(404).json({
                estado: "error",
                mensaje: "No se ha encontrado el usuario."
            });
        }

        if (usuario.estado !== "pendiente") {
            return res.status(400).json({
                estado: "error",
                mensaje: "Solo se pueden enviar invitaciones a cuentas pendientes."
            });
        }

        try {

            const token = await crearInvitacion(usuario);

            await enviarCorreoActivacion(usuario, token);

            res.status(200).json({
                estado: "correcto",
                mensaje: "La invitación se ha enviado correctamente."
            });

        } catch (error) {

            console.error(
                "Error al reenviar invitación:",
                error.message
            );

            res.status(500).json({
                estado: "error",
                mensaje: "No se pudo enviar el correo. Comprueba la configuración de Gmail e inténtalo de nuevo."
            });
        }
    }
);

// ==================================================
// 27. RECEPCIÓN DE INCIDENCIAS
// ==================================================

app.post("/api/incidencias", (req, res) => {

    const {
        nombre,
        correo,
        "puede-trabajar": puedeTrabajar,
        ambito,
        opcion,
        descripcion
    } = req.body;

    if (
        !nombre ||
        !correo ||
        !puedeTrabajar ||
        !ambito ||
        !opcion ||
        !descripcion
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "Todos los campos son obligatorios."
        });
    }

    if (
        typeof nombre !== "string" ||
        nombre.trim().length < 1 ||
        nombre.trim().length > 30
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El nombre no es válido."
        });
    }

    const patronCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
        typeof correo !== "string" ||
        correo.length > 30 ||
        !patronCorreo.test(correo)
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El correo electrónico no es válido."
        });
    }

    if (!["SI", "NO"].includes(puedeTrabajar)) {
        return res.status(400).json({
            estado: "error",
            mensaje: "La opción de disponibilidad no es válida."
        });
    }

    if (!Object.prototype.hasOwnProperty.call(opciones, ambito)) {
        return res.status(400).json({
            estado: "error",
            mensaje: "El ámbito seleccionado no es válido."
        });
    }

    if (!opciones[ambito].includes(opcion)) {
        return res.status(400).json({
            estado: "error",
            mensaje: "La opción seleccionada no corresponde al ámbito."
        });
    }

    if (
        typeof descripcion !== "string" ||
        descripcion.trim().length < 1 ||
        descripcion.trim().length > 100
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "La descripción debe tener entre 1 y 100 caracteres."
        });
    }

    const incidencia = {

        fecha: new Date().toLocaleString("es-ES"),
        nombre: nombre.trim(),
        correo: correo.trim(),
        puedeTrabajar,
        ambito,
        opcion,
        descripcion: descripcion.trim()

    };

    console.log("\n========================================");
    console.log("       NUEVA INCIDENCIA RECIBIDA");
    console.log("========================================");

    console.log("Fecha:", incidencia.fecha);
    console.log("Nombre:", incidencia.nombre);
    console.log("Correo:", incidencia.correo);
    console.log("¿Puede trabajar?:", incidencia.puedeTrabajar);
    console.log("Ámbito:", incidencia.ambito);
    console.log("Opción:", incidencia.opcion);
    console.log("Descripción:", incidencia.descripcion);

    console.log("========================================\n");

    return res.status(201).json({
        estado: "correcto",
        mensaje: "Incidencia recibida correctamente."
    });
});

// ==================================================
// 28. RUTA NO ENCONTRADA
// ==================================================

app.use((req, res) => {

    res.status(404).json({
        estado: "error",
        mensaje: "La ruta solicitada no existe."
    });
});

// ==================================================
// 29. GESTIÓN DE ERRORES
// ==================================================

app.use((error, req, res, next) => {

    console.error("Error en el servidor:", error.message);

    if (
        error instanceof SyntaxError &&
        error.status === 400 &&
        "body" in error
    ) {
        return res.status(400).json({
            estado: "error",
            mensaje: "Los datos enviados no tienen un formato JSON válido."
        });
    }

    res.status(500).json({
        estado: "error",
        mensaje: "Se ha producido un error interno en el servidor."
    });
});

// ==================================================
// 30. INICIAR SERVIDOR
// ==================================================

async function iniciarServidor() {

    try {

        await inicializarAlmacenamiento();

        app.listen(PORT, "0.0.0.0", () => {

            console.log("");
            console.log("========================================");
            console.log("       EMTD - SOPORTE TÉCNICO");
            console.log("========================================");
            console.log("Servidor iniciado correctamente");
            console.log("----------------------------------------");
            console.log("Puerto:", PORT);
            console.log(`Dirección: http://localhost:${PORT}`);
            console.log(`Estado: http://localhost:${PORT}/health`);
            console.log("Autenticación: disponible");
            console.log("Panel de administración: protegido");
            console.log("Gestión de usuarios: disponible");
            console.log("Invitaciones por correo: disponibles");
            console.log("Activación de cuentas: disponible");
            console.log("========================================");
            console.log("");

        });

    } catch (error) {

        console.error("No se pudo iniciar el servidor:");
        console.error(error);

        process.exit(1);
    }
}

iniciarServidor();
