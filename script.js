// Un Curso de Milagros: una lección por día del año (1 de enero = lección 1).
// data.json está organizado por número de lección, así sirve para cualquier año.

const TOTAL_LECCIONES = 365;

// Número de lección que corresponde a una fecha (día del año, 1..365).
// En años bisiestos el 31 de diciembre es el día 366: se muestra la lección 365.
function leccionDeFecha(fecha) {
  const inicioAnio = new Date(fecha.getFullYear(), 0, 1);
  const hoy = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const dia = Math.round((hoy - inicioAnio) / 86400000) + 1;
  return Math.min(dia, TOTAL_LECCIONES);
}

// Lleva cualquier número al rango 1..365 (de la 1 hacia atrás se pasa a la 365).
function ajustar(n) {
  return ((n - 1 + TOTAL_LECCIONES) % TOTAL_LECCIONES) + 1;
}

// Lección pedida en la dirección, por ejemplo index.html?leccion=25
function leccionDeLaUrl() {
  const n = parseInt(new URLSearchParams(location.search).get('leccion'), 10);
  return n >= 1 && n <= TOTAL_LECCIONES ? n : null;
}

document.addEventListener('DOMContentLoaded', () => {
  const imagen = document.getElementById('dailyImage');
  const audio = document.getElementById('dailyAudio');
  const titulo = document.getElementById('lessonTitle');
  const fechaTexto = document.getElementById('lessonDate');
  const mensaje = document.getElementById('message');
  const botonAnterior = document.getElementById('prevButton');
  const botonSiguiente = document.getElementById('nextButton');
  const botonHoy = document.getElementById('todayButton');

  const leccionHoy = leccionDeFecha(new Date());
  const fechaHoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

  let datos = {};
  let actual = leccionDeLaUrl() || leccionHoy;

  function mostrarMensaje(texto) {
    mensaje.textContent = texto;
    mensaje.hidden = !texto;
  }

  function mostrar(n) {
    actual = n;
    const leccion = datos[n] || {};
    const esHoy = n === leccionHoy;

    titulo.textContent = `Lección ${n}`;
    fechaTexto.textContent = esHoy ? `Hoy, ${fechaHoy}` : '';
    botonHoy.hidden = esHoy;

    // Guardar la lección en la dirección para poder compartirla o recargar
    const url = new URL(location.href);
    if (esHoy) url.searchParams.delete('leccion');
    else url.searchParams.set('leccion', n);
    history.replaceState(null, '', url);

    audio.pause();
    if (leccion.audio) {
      audio.src = leccion.audio;
      audio.hidden = false;
    } else {
      audio.removeAttribute('src');
      audio.load();
      audio.hidden = true;
    }

    if (leccion.image) {
      imagen.src = leccion.image;
      imagen.alt = `Imagen de la lección ${n}`;
      imagen.hidden = false;
    } else {
      imagen.removeAttribute('src');
      imagen.hidden = true;
    }

    mostrarMensaje(leccion.audio ? '' : 'Esta lección todavía no está disponible.');
  }

  imagen.addEventListener('error', () => { imagen.hidden = true; });
  audio.addEventListener('error', () => {
    if (audio.getAttribute('src')) mostrarMensaje('No se ha podido cargar el audio de esta lección.');
  });

  botonAnterior.addEventListener('click', () => mostrar(ajustar(actual - 1)));
  botonSiguiente.addEventListener('click', () => mostrar(ajustar(actual + 1)));
  botonHoy.addEventListener('click', () => mostrar(leccionHoy));

  // Flechas del teclado para cambiar de lección
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') mostrar(ajustar(actual - 1));
    if (e.key === 'ArrowRight') mostrar(ajustar(actual + 1));
  });

  fetch('data.json')
    .then((respuesta) => {
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      return respuesta.json();
    })
    .then((json) => {
      datos = json;
      mostrar(actual);
    })
    .catch((error) => {
      console.error('Error al cargar data.json:', error);
      titulo.textContent = `Lección ${actual}`;
      audio.hidden = true;
      imagen.hidden = true;
      mostrarMensaje('No se han podido cargar las lecciones. Inténtalo de nuevo más tarde.');
    });
});
