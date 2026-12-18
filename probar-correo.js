
/* ==================================================
   EMTD - SOPORTE TÉCNICO
   Prueba de envío de correo Gmail
================================================== */

require("dotenv").config();

const nodemailer = require("nodemailer");

// COMPROBAR CONFIGURACIÓN

if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.error("ERROR: Faltan las credenciales de Gmail en .env");
    process.exit(1);
}

// CONFIGURAR GMAIL

const transporter = nodemailer.createTransport({
    service: "gmail",

    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS.replace(/\s/g, "")
    }
});

// ENVIAR CORREO DE PRUEBA

async function probarCorreo() {

    try {

        console.log("Comprobando conexión con Gmail...");

        await transporter.verify();

        console.log("Conexión con Gmail correcta.");

        const resultado = await transporter.sendMail({

            from: `"Soporte Técnico EMTD" <${process.env.EMAIL_USER}>`,

            to: process.env.EMAIL_USER,

            subject: "Prueba de correo - Soporte Técnico EMTD",

            text: "El sistema de correo de Soporte Técnico EMTD funciona correctamente.",

            html: `
                <div style="font-family: Arial, sans-serif;">
                    <h2>Soporte Técnico EMTD</h2>
                    <p>Prueba de envío realizada correctamente.</p>
                    <p>El sistema está preparado para enviar notificaciones.</p>
                </div>
            `

        });

        console.log("------------------------------------");
        console.log("CORREO ENVIADO CORRECTAMENTE");
        console.log("Identificador:", resultado.messageId);
        console.log("------------------------------------");

    } catch (error) {

        console.error("ERROR AL ENVIAR EL CORREO:");
        console.error(error.message);

    }

}

probarCorreo();
