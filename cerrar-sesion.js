
document.addEventListener("DOMContentLoaded", function () {

    const boton = document.getElementById("boton-cerrar-sesion");

    if (!boton) {
        return;
    }

    boton.addEventListener("click", async function () {

        const confirmar = window.confirm(
            "¿Estás seguro de que deseas cerrar la sesión?"
        );

        if (!confirmar) {
            return;
        }

        boton.disabled = true;
        boton.textContent = "Cerrando sesión...";

        try {

            const respuesta = await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin"
            });

            const resultado = await respuesta.json();

            if (!respuesta.ok) {
                throw new Error(
                    resultado.mensaje || "No se pudo cerrar la sesión."
                );
            }

            window.location.replace("/login.html");

        } catch (error) {

            alert(error.message);

            boton.disabled = false;
            boton.textContent = "Cerrar sesión";

        }

    });

});

