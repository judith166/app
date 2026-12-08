// Envía la notificación diaria con la lección del día a los móviles suscritos.
// Lo ejecuta la tarea de GitHub .github/workflows/aviso-diario.yml cada mañana.
//
// Variables (secretos del repositorio):
//   VAPID_PRIVATE_KEY   clave privada de la app (la pública está en script.js)
//   PUSH_SUBSCRIPTIONS  código de activación copiado desde la app (o una lista [ ... ] de varios)
//   CRON                horario que ha lanzado la tarea (lo pone GitHub); vacío si se lanza a mano
//   DRY_RUN=1           solo muestra lo que enviaría, sin enviar nada

const fs = require('fs');
const path = require('path');

const ZONA = 'Europe/Madrid';
const HORA_AVISO = '8:30';
const CLAVE_PUBLICA = 'BFm5duGL587rwjXdPo5mBzNxPvS0rkP2sHSHfPwW4KQlQz1mp8wCE6RjMtrtF7EC0QiZ3gp8hRwmxwdpCg_zpcU';
const URL_APP = 'https://judith166.github.io/app/';

// Fecha y diferencia horaria actuales en España
function ahoraEnEspana(fecha = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(fecha).map((p) => [p.type, p.value])
  );
  const local = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute);
  const desfaseHoras = Math.round((local - fecha.getTime()) / 3600000);
  return { anio: +partes.year, mes: +partes.month - 1, dia: +partes.day, desfaseHoras };
}

// Mismo cálculo que la app (script.js): calendario de año no bisiesto, el 29 de febrero repite la 59
function leccionDelDia({ mes, dia }) {
  const d = mes === 1 ? Math.min(dia, 28) : dia;
  return Math.round((Date.UTC(2025, mes, d) - Date.UTC(2025, 0, 1)) / 86400000) + 1;
}

// La tarea tiene dos horarios (verano e invierno). Solo envía el que corresponde a la hora
// de España de hoy, así el aviso llega a las 8:30 todo el año y nunca dos veces.
function tocaEnviar(cron, desfaseHoras) {
  if (!cron) return true; // lanzada a mano: enviar siempre
  const [minuto, horaUtc] = cron.trim().split(/\s+/).map(Number);
  const [h, m] = HORA_AVISO.split(':').map(Number);
  return minuto === m && horaUtc === h - desfaseHoras;
}

async function main() {
  const hoy = ahoraEnEspana();
  if (!tocaEnviar(process.env.CRON, hoy.desfaseHoras)) {
    console.log(`Este horario (${process.env.CRON}) no corresponde a las ${HORA_AVISO} en España hoy (UTC+${hoy.desfaseHoras}). No se envía nada.`);
    return;
  }

  const n = leccionDelDia(hoy);
  const datos = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
  const leccion = datos[n] || {};
  const mensaje = {
    title: `Lección ${n} · Un Curso de Milagros`,
    body: leccion.title || 'Tu lección de hoy te espera.',
    url: './',
  };
  console.log(`Hoy (${hoy.dia}/${hoy.mes + 1}/${hoy.anio}) toca la lección ${n}: ${mensaje.body}`);

  const texto = (process.env.PUSH_SUBSCRIPTIONS || '').trim();
  if (!texto) {
    console.log('Todavía no hay ningún móvil suscrito (falta el secreto PUSH_SUBSCRIPTIONS). No se envía nada.');
    return;
  }
  let suscripciones = JSON.parse(texto);
  if (!Array.isArray(suscripciones)) suscripciones = [suscripciones];

  if (process.env.DRY_RUN) {
    console.log(`Prueba: se enviaría a ${suscripciones.length} móvil(es):`, JSON.stringify(mensaje));
    return;
  }

  const webpush = require('web-push');
  webpush.setVapidDetails(URL_APP, CLAVE_PUBLICA, process.env.VAPID_PRIVATE_KEY);

  let enviados = 0;
  for (const [i, suscripcion] of suscripciones.entries()) {
    try {
      await webpush.sendNotification(suscripcion, JSON.stringify(mensaje), { TTL: 6 * 3600, urgency: 'high' });
      enviados++;
      console.log(`Móvil ${i + 1}: aviso enviado.`);
    } catch (error) {
      const caducada = error.statusCode === 404 || error.statusCode === 410;
      console.error(`Móvil ${i + 1}: no se pudo enviar (${error.statusCode || error.message}).` +
        (caducada ? ' La suscripción ha caducado: vuelve a activar el aviso en la app y copia el código nuevo.' : ''));
    }
  }
  if (enviados === 0) process.exit(1); // la tarea sale en rojo y GitHub te avisa por correo
}

module.exports = { ahoraEnEspana, leccionDelDia, tocaEnviar };

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
