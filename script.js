// Un Curso de Milagros: una lección por día del año (1 de enero = lección 1).
// data.json está organizado por número de lección, así sirve para cualquier año.
//
// IMPORTANTE: al abrir la app siempre se muestra la lección que toca HOY.
// - La lección se calcula con la fecha del dispositivo, nunca se recuerda la última vista.
// - Solo un enlace compartido (?leccion=N) abre otra lección, y el parámetro se borra al leerlo.
// - Si la app queda abierta o en segundo plano y cambia el día, salta sola a la nueva lección.

const TOTAL_LECCIONES = 365;
const CLAVE_GUARDADO = 'ucdm-diario-v1';
const VELOCIDADES = [1, 1.25, 1.5, 0.75];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// ---------- Fechas ----------

// Las lecciones siguen el calendario de un año no bisiesto: el 1 de marzo es siempre
// la lección 60 y el 31 de diciembre la 365. El 29 de febrero repite la lección 59.
const UN_DIA = 86400000;
const diaDelAnio = (mes, dia) => Math.round((Date.UTC(2025, mes, dia) - Date.UTC(2025, 0, 1)) / UN_DIA) + 1;

function leccionDeFecha(fecha) {
  const mes = fecha.getMonth();
  const dia = mes === 1 ? Math.min(fecha.getDate(), 28) : fecha.getDate();
  return diaDelAnio(mes, dia);
}

// Fecha de este año en la que toca una lección
function fechaDeLeccion(n) {
  const base = new Date(Date.UTC(2025, 0, n));
  return new Date(new Date().getFullYear(), base.getUTCMonth(), base.getUTCDate());
}

const claveDia = (fecha) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;

function textoFecha(fecha, conDiaSemana = true) {
  const opciones = conDiaSemana ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long' };
  const texto = fecha.toLocaleDateString('es-ES', opciones);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatoTiempo(segundos) {
  if (!isFinite(segundos) || segundos < 0) segundos = 0;
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ajustar = (n) => ((n - 1 + TOTAL_LECCIONES) % TOTAL_LECCIONES) + 1;

// Lee ?leccion=N de un enlace compartido y lo quita de la dirección,
// para que al recargar o volver a abrir se vea otra vez la lección de hoy.
function leerLeccionDelEnlace() {
  const url = new URL(location.href);
  const n = parseInt(url.searchParams.get('leccion'), 10);
  if (url.searchParams.has('leccion')) {
    url.searchParams.delete('leccion');
    history.replaceState(null, '', url);
  }
  return n >= 1 && n <= TOTAL_LECCIONES ? n : null;
}

// ---------- Progreso guardado en el dispositivo ----------

function cargarGuardado() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_GUARDADO)) || {};
    return {
      posiciones: g.posiciones || {},
      escuchadas: g.escuchadas || {},
      dias: g.dias || [],
      favoritas: g.favoritas || [],
      velocidad: VELOCIDADES.includes(g.velocidad) ? g.velocidad : 1,
    };
  } catch {
    return { posiciones: {}, escuchadas: {}, dias: [], favoritas: [], velocidad: 1 };
  }
}

const guardado = cargarGuardado();

function guardar() {
  try {
    localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(guardado));
  } catch {
    // Sin espacio o en modo privado: la app sigue funcionando sin guardar
  }
}

function rachas() {
  const dias = new Set(guardado.dias);
  // Racha actual: días seguidos hasta hoy (o hasta ayer, si hoy aún no has escuchado)
  const cursor = new Date();
  if (!dias.has(claveDia(cursor))) cursor.setDate(cursor.getDate() - 1);
  let actual = 0;
  while (dias.has(claveDia(cursor))) {
    actual++;
    cursor.setDate(cursor.getDate() - 1);
  }
  // Mejor racha
  let mejor = 0, seguidos = 0, anterior = null;
  for (const d of [...dias].sort()) {
    const fecha = new Date(d + 'T12:00:00');
    seguidos = anterior && Math.round((fecha - anterior) / UN_DIA) === 1 ? seguidos + 1 : 1;
    mejor = Math.max(mejor, seguidos);
    anterior = fecha;
  }
  return { actual, mejor: Math.max(mejor, actual) };
}

// ---------- App ----------

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const el = {
    fechaHoy: $('todayDate'), tarjeta: $('lessonCard'),
    imagen: $('dailyImage'), hueco: $('imagePlaceholder'), huecoNumero: $('placeholderNumber'),
    insignia: $('lessonBadge'), fecha: $('lessonDate'), nombre: $('lessonName'),
    botonHoy: $('todayButton'), anterior: $('prevButton'), siguiente: $('nextButton'),
    audio: $('dailyAudio'), barra: $('seek'), tiempo: $('currentTime'), duracion: $('duration'),
    notaContinuar: $('resumeNote'), play: $('playButton'), iconoPlay: $('playIcon'), iconoPausa: $('pauseIcon'),
    atras: $('backButton'), adelante: $('forwardButton'), velocidad: $('speedButton'), favorita: $('favButton'),
    mensaje: $('message'), aviso: $('toast'),
    rejilla: $('lessonGrid'), listaFavs: $('favoritesList'), sinFavs: $('favoritesEmpty'),
  };

  let datos = {};
  let cargado = false;
  let leccionHoy = leccionDeFecha(new Date());
  let actual = leerLeccionDelEnlace() || leccionHoy;
  let vista = 'hoy';
  let arrastrando = false;
  let ultimoGuardado = 0;

  // ----- Avisos -----
  let temporizadorAviso;
  function avisar(texto) {
    el.aviso.textContent = texto;
    el.aviso.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => { el.aviso.hidden = true; }, 2500);
  }

  function mostrarMensaje(texto) {
    el.mensaje.textContent = texto;
    el.mensaje.hidden = !texto;
  }

  // ----- Lección -----
  function pintarCabecera() {
    el.fechaHoy.textContent = textoFecha(new Date());
  }

  function mostrar(n) {
    guardarPosicion();
    actual = n;
    const leccion = datos[n] || {};
    const esHoy = n === leccionHoy;

    el.insignia.textContent = `Lección ${n} de ${TOTAL_LECCIONES}`;
    el.fecha.textContent = esHoy ? 'Lección de hoy' : `Lección del ${textoFecha(fechaDeLeccion(n), false)}`;
    el.nombre.textContent = leccion.title || '';
    el.nombre.hidden = !leccion.title;
    ajustarNombre();
    el.botonHoy.hidden = esHoy;
    document.title = `Lección ${n} · Un Curso de Milagros`;

    // Imagen (o el número grande si todavía no hay imagen)
    if (leccion.image) {
      el.imagen.src = leccion.image;
      el.imagen.alt = `Imagen de la lección ${n}`;
      el.imagen.hidden = false;
      el.hueco.hidden = true;
    } else {
      el.imagen.removeAttribute('src');
      el.imagen.hidden = true;
      el.huecoNumero.textContent = n;
      el.hueco.hidden = false;
    }

    // Audio
    el.audio.pause();
    el.notaContinuar.hidden = true;
    if (leccion.audio) {
      el.audio.src = leccion.audio;
      el.audio.defaultPlaybackRate = guardado.velocidad;
      el.audio.playbackRate = guardado.velocidad;
      mostrarMensaje('');
    } else {
      el.audio.removeAttribute('src');
      el.audio.load();
      mostrarMensaje(cargado ? 'Esta lección todavía no está disponible.' : '');
    }
    pintarReproductor();
    pintarFavorita();
    actualizarSesionMultimedia(leccion);
  }

  // La tarjeta mide siempre lo mismo: si el nombre no cabe en su caja de 3 líneas,
  // se reduce la letra poco a poco hasta que quepa.
  function ajustarNombre() {
    const caja = el.nombre;
    caja.style.fontSize = '';
    caja.style.lineHeight = '';
    if (!caja.clientHeight) return; // la pestaña Hoy no está visible
    let tam = 1.2;
    while (caja.scrollHeight > caja.clientHeight + 1 && tam > 0.78) {
      tam = Math.round((tam - 0.04) * 100) / 100;
      caja.style.fontSize = `${tam}rem`;
      if (tam < 1) caja.style.lineHeight = '1.32';
    }
  }
  window.addEventListener('resize', ajustarNombre);

  // La imagen crece hasta llenar el espacio libre, de modo que los controles del
  // audio quedan justo encima del menú de abajo. La tarjeta mide lo mismo en
  // todas las lecciones, así que basta con calcularlo al abrir y al girar el móvil.
  const HUECO_SOBRE_MENU = 14;
  function ajustarAltoImagen() {
    if (vista !== 'hoy') return;
    const raiz = document.documentElement;
    const media = el.tarjeta.querySelector('.lesson-media');
    const controles = document.querySelector('.player .controls');
    const menu = document.querySelector('.tabbar');
    if (!media || !controles || !menu) return;
    const altoActual = media.getBoundingClientRect().height;
    const sobra = menu.getBoundingClientRect().top - HUECO_SOBRE_MENU
      - (controles.getBoundingClientRect().bottom + window.scrollY);
    const ancho = el.tarjeta.clientWidth;
    const alto = Math.round(Math.min(Math.max(altoActual + sobra, 180), ancho * 1.25));
    raiz.style.setProperty('--media-h', `${alto}px`);
  }
  window.addEventListener('resize', () => requestAnimationFrame(ajustarAltoImagen));
  if (document.fonts) document.fonts.ready.then(ajustarAltoImagen);
  if (document.fonts) document.fonts.ready.then(ajustarNombre);

  function cambiarLeccion(n) {
    el.tarjeta.classList.add('changing');
    setTimeout(() => el.tarjeta.classList.remove('changing'), 180);
    mostrar(ajustar(n));
  }

  el.imagen.addEventListener('error', () => {
    el.imagen.hidden = true;
    el.huecoNumero.textContent = actual;
    el.hueco.hidden = false;
  });

  el.anterior.addEventListener('click', () => cambiarLeccion(actual - 1));
  el.siguiente.addEventListener('click', () => cambiarLeccion(actual + 1));
  el.botonHoy.addEventListener('click', () => cambiarLeccion(leccionHoy));

  // Deslizar a izquierda / derecha sobre la tarjeta
  let toqueX = null, toqueY = null;
  el.tarjeta.addEventListener('touchstart', (e) => {
    toqueX = e.touches[0].clientX;
    toqueY = e.touches[0].clientY;
  }, { passive: true });
  el.tarjeta.addEventListener('touchend', (e) => {
    if (toqueX === null) return;
    const dx = e.changedTouches[0].clientX - toqueX;
    const dy = e.changedTouches[0].clientY - toqueY;
    toqueX = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) cambiarLeccion(dx > 0 ? actual - 1 : actual + 1);
  });

  // ----- Visor de la imagen a pantalla completa, con zoom -----
  const visor = $('visor');
  const visorImg = $('visorImagen');
  const visorAyuda = $('visorAyuda');
  const ZOOM_MAX = 5;
  const punteros = new Map();
  let zoom = 1, despX = 0, despY = 0;
  let pellizco = null;       // estado al empezar a pellizcar con dos dedos
  let arrastre = null;       // estado al empezar a mover con un dedo
  let ultimoToque = 0, seMovio = false;

  const visorAbierto = () => !visor.hidden;
  // En el visor se carga la imagen más grande para que el zoom se vea nítido
  const urlGrande = (url) => url.replace(/\bw_900\b/, 'w_2000');

  function limitarZoom() {
    zoom = Math.min(Math.max(zoom, 1), ZOOM_MAX);
    if (zoom === 1) { despX = 0; despY = 0; return; }
    const maxX = Math.max(0, (visorImg.offsetWidth * zoom - visor.clientWidth) / 2);
    const maxY = Math.max(0, (visorImg.offsetHeight * zoom - visor.clientHeight) / 2);
    despX = Math.min(Math.max(despX, -maxX), maxX);
    despY = Math.min(Math.max(despY, -maxY), maxY);
  }

  function pintarZoom(animar = false) {
    visorImg.classList.toggle('animar', animar);
    visorImg.style.transform = `translate(${despX}px, ${despY}px) scale(${zoom})`;
  }

  // Punto de la pantalla, medido desde el centro del visor
  function desdeCentro(x, y) {
    const r = visor.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  }

  // Cambia el zoom manteniendo fijo el punto (cx, cy) bajo el dedo
  function zoomEn(nuevo, cx, cy, base = { zoom, despX, despY }) {
    const z = Math.min(Math.max(nuevo, 1), ZOOM_MAX);
    despX = cx - (cx - base.despX) * (z / base.zoom);
    despY = cy - (cy - base.despY) * (z / base.zoom);
    zoom = z;
    limitarZoom();
  }

  function abrirVisor() {
    if (!el.imagen.getAttribute('src') || el.imagen.hidden) return;
    zoom = 1; despX = 0; despY = 0;
    punteros.clear(); pellizco = null; arrastre = null;
    visorImg.src = el.imagen.src;
    visorImg.alt = el.imagen.alt;
    pintarZoom();
    const grande = urlGrande(el.imagen.src);
    if (grande !== el.imagen.src) {
      const pre = new Image();
      pre.onload = () => { if (visorAbierto()) visorImg.src = grande; };
      pre.src = grande;
    }
    visor.hidden = false;
    visorAyuda.classList.remove('oculta');
    setTimeout(() => visorAyuda.classList.add('oculta'), 2500);
    history.pushState({ visor: true }, '');
    $('visorCerrar').focus({ preventScroll: true });
  }

  function cerrarVisor() {
    if (!visorAbierto()) return;
    visor.hidden = true;
    visorImg.removeAttribute('src');
    el.imagen.focus({ preventScroll: true });
  }

  // El botón "atrás" del móvil cierra el visor en vez de salir de la app
  window.addEventListener('popstate', cerrarVisor);
  const pedirCierre = () => { if (history.state && history.state.visor) history.back(); else cerrarVisor(); };

  el.imagen.addEventListener('click', abrirVisor);
  $('visorCerrar').addEventListener('click', pedirCierre);

  visor.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.visor-cerrar')) return;
    try { visor.setPointerCapture(e.pointerId); } catch { /* sin captura también funciona */ }
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    seMovio = false;
    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      const medio = desdeCentro((a.x + b.x) / 2, (a.y + b.y) / 2);
      pellizco = { dist: Math.hypot(a.x - b.x, a.y - b.y), medio, zoom, despX, despY };
      arrastre = null;
    } else if (punteros.size === 1) {
      arrastre = { x: e.clientX, y: e.clientY, despX, despY };
    }
  });

  visor.addEventListener('pointermove', (e) => {
    if (!punteros.has(e.pointerId)) return;
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pellizco && punteros.size >= 2) {
      const [a, b] = [...punteros.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const medio = desdeCentro((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomEn(pellizco.zoom * (dist / pellizco.dist), pellizco.medio.x, pellizco.medio.y, pellizco);
      despX += medio.x - pellizco.medio.x;
      despY += medio.y - pellizco.medio.y;
      limitarZoom();
      seMovio = true;
      pintarZoom();
    } else if (arrastre) {
      const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
      if (Math.hypot(dx, dy) > 6) seMovio = true;
      if (zoom > 1) {
        despX = arrastre.despX + dx;
        despY = arrastre.despY + dy;
        limitarZoom();
        pintarZoom();
      }
    }
  });

  function soltar(e) {
    if (!punteros.has(e.pointerId)) return;
    const p = punteros.get(e.pointerId);
    punteros.delete(e.pointerId);
    if (punteros.size < 2) pellizco = null;
    if (punteros.size === 1) {
      // Queda un dedo: sigue moviendo desde donde está
      const [resto] = [...punteros.values()];
      arrastre = { x: resto.x, y: resto.y, despX, despY };
      return;
    }
    arrastre = null;
    if (e.type !== 'pointerup' || seMovio) return;
    // Doble toque: acerca donde se toca, o vuelve al tamaño normal
    const ahora = Date.now();
    if (ahora - ultimoToque < 320) {
      ultimoToque = 0;
      if (zoom > 1) { zoom = 1; limitarZoom(); }
      else { const c = desdeCentro(p.x, p.y); zoomEn(2.5, c.x, c.y); }
      pintarZoom(true);
    } else {
      ultimoToque = ahora;
    }
  }
  visor.addEventListener('pointerup', soltar);
  visor.addEventListener('pointercancel', soltar);

  // Rueda del ratón en el ordenador
  visor.addEventListener('wheel', (e) => {
    e.preventDefault();
    const c = desdeCentro(e.clientX, e.clientY);
    zoomEn(zoom * Math.exp(-e.deltaY * 0.0015), c.x, c.y);
    pintarZoom();
  }, { passive: false });

  window.addEventListener('resize', () => { if (visorAbierto()) { limitarZoom(); pintarZoom(); } });

  // Flechas del teclado
  document.addEventListener('keydown', (e) => {
    if (visorAbierto()) {
      if (e.key === 'Escape') pedirCierre();
      return;
    }
    if (vista !== 'hoy' || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
    if (e.key === 'ArrowLeft') cambiarLeccion(actual - 1);
    if (e.key === 'ArrowRight') cambiarLeccion(actual + 1);
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); alternarReproduccion(); }
  });

  // ----- Reproductor -----
  function pintarReproductor() {
    const hayAudio = !!el.audio.getAttribute('src');
    const dur = el.audio.duration;
    const pos = el.audio.currentTime;
    const sonando = !el.audio.paused;
    el.iconoPlay.hidden = sonando;
    el.iconoPausa.hidden = !sonando;
    el.play.setAttribute('aria-label', sonando ? 'Pausar' : 'Reproducir');
    for (const b of [el.play, el.atras, el.adelante, el.barra]) b.disabled = !hayAudio;
    el.velocidad.textContent = `${String(guardado.velocidad).replace('.', ',')}x`;
    el.tiempo.textContent = formatoTiempo(pos);
    el.duracion.textContent = isFinite(dur) ? formatoTiempo(dur) : '0:00';
    if (!arrastrando) {
      const pct = isFinite(dur) && dur > 0 ? (pos / dur) * 100 : 0;
      el.barra.value = pct;
      el.barra.style.setProperty('--progress', `${pct}%`);
    }
  }

  function alternarReproduccion() {
    if (!el.audio.getAttribute('src')) return;
    if (el.audio.paused) {
      el.audio.play().catch(() => mostrarMensaje('No se ha podido reproducir el audio. Inténtalo de nuevo.'));
    } else {
      el.audio.pause();
    }
  }

  function saltar(segundos) {
    if (!isFinite(el.audio.duration)) return;
    el.audio.currentTime = Math.min(Math.max(el.audio.currentTime + segundos, 0), el.audio.duration);
  }

  function guardarPosicion() {
    if (!el.audio.getAttribute('src') || !isFinite(el.audio.duration)) return;
    const pos = el.audio.currentTime;
    // Si ya está casi terminada (90 %), la próxima vez empieza desde el principio
    if (pos > 5 && pos < el.audio.duration * 0.9) guardado.posiciones[actual] = Math.floor(pos);
    else delete guardado.posiciones[actual];
    guardar();
  }

  function marcarEscuchada() {
    if (guardado.escuchadas[actual]) return;
    const hoy = claveDia(new Date());
    guardado.escuchadas[actual] = hoy;
    if (!guardado.dias.includes(hoy)) guardado.dias.push(hoy);
    guardar();
    avisar(`Lección ${actual} completada`);
  }

  el.play.addEventListener('click', alternarReproduccion);
  el.atras.addEventListener('click', () => saltar(-15));
  el.adelante.addEventListener('click', () => saltar(15));
  el.velocidad.addEventListener('click', () => {
    guardado.velocidad = VELOCIDADES[(VELOCIDADES.indexOf(guardado.velocidad) + 1) % VELOCIDADES.length];
    el.audio.defaultPlaybackRate = guardado.velocidad;
    el.audio.playbackRate = guardado.velocidad;
    guardar();
    pintarReproductor();
  });

  el.barra.addEventListener('input', () => {
    arrastrando = true;
    el.barra.style.setProperty('--progress', `${el.barra.value}%`);
    if (isFinite(el.audio.duration)) el.tiempo.textContent = formatoTiempo((el.barra.value / 100) * el.audio.duration);
  });
  el.barra.addEventListener('change', () => {
    arrastrando = false;
    if (isFinite(el.audio.duration)) el.audio.currentTime = (el.barra.value / 100) * el.audio.duration;
  });

  el.audio.addEventListener('loadedmetadata', () => {
    // Seguir donde lo dejaste en esta lección
    const pos = guardado.posiciones[actual];
    if (pos && pos < el.audio.duration - 10) {
      el.audio.currentTime = pos;
      el.notaContinuar.hidden = false;
    }
    el.audio.playbackRate = guardado.velocidad;
    pintarReproductor();
  });

  el.audio.addEventListener('timeupdate', () => {
    pintarReproductor();
    if (el.audio.duration && el.audio.currentTime / el.audio.duration >= 0.9) marcarEscuchada();
    if (Date.now() - ultimoGuardado > 5000) {
      ultimoGuardado = Date.now();
      guardarPosicion();
    }
  });

  el.audio.addEventListener('play', () => { el.notaContinuar.hidden = true; pintarReproductor(); });
  el.audio.addEventListener('pause', () => { guardarPosicion(); pintarReproductor(); });
  el.audio.addEventListener('ended', () => {
    marcarEscuchada();
    delete guardado.posiciones[actual];
    guardar();
    pintarReproductor();
  });
  el.audio.addEventListener('error', () => {
    if (el.audio.getAttribute('src')) mostrarMensaje('No se ha podido cargar el audio. Revisa tu conexión.');
  });

  window.addEventListener('pagehide', guardarPosicion);

  // Controles en la pantalla de bloqueo y en los auriculares
  function actualizarSesionMultimedia(leccion) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: leccion.title ? `Lección ${actual} · ${leccion.title}` : `Lección ${actual}`,
      artist: 'Un Curso de Milagros',
      artwork: [{ src: leccion.image || new URL('icons/icon-512.png', location.href).href, sizes: '512x512' }],
    });
  }

  if ('mediaSession' in navigator) {
    const acciones = {
      play: () => el.audio.play(),
      pause: () => el.audio.pause(),
      seekbackward: () => saltar(-15),
      seekforward: () => saltar(15),
      previoustrack: () => cambiarLeccion(actual - 1),
      nexttrack: () => cambiarLeccion(actual + 1),
    };
    for (const [accion, fn] of Object.entries(acciones)) {
      try { navigator.mediaSession.setActionHandler(accion, fn); } catch { /* acción no soportada */ }
    }
  }

  // ----- Favoritas -----
  function pintarFavorita() {
    const es = guardado.favoritas.includes(actual);
    el.favorita.setAttribute('aria-pressed', String(es));
    el.favorita.setAttribute('aria-label', es ? 'Quitar de favoritas' : 'Marcar como favorita');
  }

  el.favorita.addEventListener('click', () => {
    const i = guardado.favoritas.indexOf(actual);
    if (i >= 0) guardado.favoritas.splice(i, 1);
    else guardado.favoritas.push(actual);
    guardar();
    pintarFavorita();
    avisar(i >= 0 ? 'Quitada de favoritas' : 'Guardada en favoritas');
  });

  // ----- Pestañas -----
  const pestanas = document.querySelectorAll('.tab');
  function cambiarVista(nueva) {
    vista = nueva;
    for (const t of pestanas) {
      if (t.dataset.view === nueva) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    }
    for (const v of ['hoy', 'lecciones', 'progreso']) $(`view-${v}`).hidden = v !== nueva;
    if (nueva === 'hoy') { ajustarNombre(); ajustarAltoImagen(); }
    window.scrollTo(0, 0);
    if (nueva === 'lecciones') pintarRejilla(); // centra la lección de hoy
    if (nueva === 'progreso') pintarProgreso();
  }
  for (const t of pestanas) t.addEventListener('click', () => cambiarVista(t.dataset.view));

  function pintarRejilla() {
    el.rejilla.replaceChildren();
    for (let mes = 0; mes < 12; mes++) {
      const primera = diaDelAnio(mes, 1);
      const ultima = mes === 11 ? TOTAL_LECCIONES : diaDelAnio(mes + 1, 1) - 1;
      const bloque = document.createElement('section');
      bloque.className = 'month';
      const titulo = document.createElement('h3');
      titulo.className = 'month-title';
      titulo.textContent = MESES[mes];
      const rejilla = document.createElement('div');
      rejilla.className = 'month-grid';
      for (let n = primera; n <= ultima; n++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'day';
        b.textContent = n;
        const estados = [];
        if (n === leccionHoy) { b.classList.add('today'); estados.push('hoy'); }
        if (guardado.escuchadas[n]) { b.classList.add('done'); estados.push('escuchada'); }
        if (guardado.favoritas.includes(n)) { b.classList.add('fav'); estados.push('favorita'); }
        b.setAttribute('aria-label', `Lección ${n}${estados.length ? ', ' + estados.join(', ') : ''}`);
        b.addEventListener('click', () => { mostrar(n); cambiarVista('hoy'); });
        rejilla.append(b);
      }
      bloque.append(titulo, rejilla);
      el.rejilla.append(bloque);
    }
    el.rejilla.querySelector('.today')?.scrollIntoView({ block: 'center' });
  }

  function pintarProgreso() {
    const escuchadas = Object.keys(guardado.escuchadas).length;
    const { actual: racha, mejor } = rachas();
    $('statListened').textContent = escuchadas;
    $('statStreak').textContent = racha;
    $('statBest').textContent = mejor;
    $('statFavs').textContent = guardado.favoritas.length;
    const pct = Math.round((escuchadas / TOTAL_LECCIONES) * 100);
    $('progressPercent').textContent = `${pct} %`;
    $('progressFill').style.width = `${pct}%`;

    el.listaFavs.replaceChildren();
    for (const n of [...guardado.favoritas].sort((a, b) => a - b)) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      const numero = document.createElement('span');
      numero.className = 'fav-number';
      numero.textContent = `Lección ${n}`;
      b.append(numero);
      if (datos[n]?.title) {
        const nombre = document.createElement('span');
        nombre.className = 'fav-name';
        nombre.textContent = datos[n].title;
        b.append(nombre);
      }
      b.addEventListener('click', () => { mostrar(n); cambiarVista('hoy'); });
      li.append(b);
      el.listaFavs.append(li);
    }
    el.sinFavs.hidden = guardado.favoritas.length > 0;
  }

  // ----- Cambio de día con la app abierta o en segundo plano -----
  function comprobarDia() {
    pintarCabecera();
    const nueva = leccionDeFecha(new Date());
    if (nueva === leccionHoy) return;
    const estabaEnHoy = actual === leccionHoy;
    leccionHoy = nueva;
    // Si estabas en la lección del día y no está sonando nada, pasa a la nueva
    if (estabaEnHoy && el.audio.paused) {
      mostrar(leccionHoy);
    } else {
      el.botonHoy.hidden = actual === leccionHoy;
      el.fecha.textContent = actual === leccionHoy ? 'Lección de hoy' : `Lección del ${textoFecha(fechaDeLeccion(actual), false)}`;
    }
    if (vista === 'lecciones') pintarRejilla();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) comprobarDia(); });
  window.addEventListener('focus', comprobarDia);
  window.addEventListener('pageshow', comprobarDia);
  setInterval(comprobarDia, 60000);

  // ----- Aviso diario (notificaciones) -----
  // Clave pública de la app ante el servicio de notificaciones. La privada está
  // guardada como secreto en GitHub y la usa la tarea .github/workflows/aviso-diario.yml.
  const CLAVE_PUBLICA_AVISOS = 'BFm5duGL587rwjXdPo5mBzNxPvS0rkP2sHSHfPwW4KQlQz1mp8wCE6RjMtrtF7EC0QiZ3gp8hRwmxwdpCg_zpcU';
  const aviso = {
    estado: $('reminderStatus'), boton: $('reminderButton'), bloqueCodigo: $('reminderCode'),
    codigo: $('reminderCodeText'), copiar: $('copyCodeButton'),
    probar: $('testReminderButton'), desactivar: $('disableReminderButton'),
  };
  const avisosPosibles = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function claveABytes(base64url) {
    const relleno = '='.repeat((4 - (base64url.length % 4)) % 4);
    const binario = atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binario, (c) => c.charCodeAt(0));
  }

  async function pintarAviso() {
    aviso.boton.hidden = false;
    aviso.bloqueCodigo.hidden = true;
    aviso.probar.hidden = true;
    aviso.desactivar.hidden = true;
    if (!avisosPosibles) {
      aviso.estado.textContent = 'Este navegador no permite notificaciones. Instala la app desde Chrome para activarlas.';
      aviso.boton.hidden = true;
      return;
    }
    if (Notification.permission === 'denied') {
      aviso.estado.textContent = 'Las notificaciones están bloqueadas. Actívalas en Ajustes del móvil → Aplicaciones → UCDM diario → Notificaciones.';
      aviso.boton.hidden = true;
      return;
    }
    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.getSubscription();
    if (suscripcion) {
      aviso.estado.textContent = 'Aviso diario activado en este móvil.';
      aviso.boton.hidden = true;
      aviso.codigo.value = JSON.stringify(suscripcion);
      aviso.bloqueCodigo.hidden = false;
      aviso.probar.hidden = false;
      aviso.desactivar.hidden = false;
    } else {
      aviso.estado.textContent = '';
    }
  }

  aviso.boton.addEventListener('click', async () => {
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== 'granted') {
        await pintarAviso();
        if (permiso === 'default') aviso.estado.textContent = 'Necesitas permitir las notificaciones para recibir el aviso.';
        return;
      }
      const registro = await navigator.serviceWorker.ready;
      await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: claveABytes(CLAVE_PUBLICA_AVISOS),
      });
      await pintarAviso();
      avisar('Notificaciones permitidas');
    } catch (error) {
      console.error('No se pudo activar el aviso:', error);
      aviso.estado.textContent = 'No se ha podido activar el aviso. Comprueba tu conexión e inténtalo de nuevo.';
    }
  });

  aviso.copiar.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(aviso.codigo.value);
      avisar('Código copiado');
    } catch {
      aviso.codigo.select();
      avisar('Mantén pulsado el código para copiarlo');
    }
  });

  aviso.probar.addEventListener('click', async () => {
    const registro = await navigator.serviceWorker.ready;
    const leccion = datos[leccionHoy] || {};
    await registro.showNotification(`Lección ${leccionHoy} · Un Curso de Milagros`, {
      body: leccion.title || 'Abre la app para escuchar la lección del día.',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      tag: 'leccion-del-dia',
      data: { url: './' },
    });
  });

  aviso.desactivar.addEventListener('click', async () => {
    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.getSubscription();
    if (suscripcion) await suscripcion.unsubscribe();
    await pintarAviso();
    avisar('Aviso diario desactivado');
  });

  // Al tocar la notificación con la app ya abierta: ir a la lección de hoy
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (evento) => {
      if (evento.data?.tipo === 'ir-a-hoy') {
        comprobarDia();
        mostrar(leccionHoy);
        cambiarVista('hoy');
      }
    });
  }

  if (avisosPosibles) pintarAviso().catch(() => {});
  else pintarAviso();

  // ----- Arranque -----
  pintarCabecera();
  mostrar(actual); // número y fecha al instante; imagen y audio en cuanto llegan los datos
  ajustarAltoImagen();

  fetch('data.json', { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((json) => {
      datos = json;
      cargado = true;
      comprobarDia();
      mostrar(actual);
      ajustarAltoImagen();
    })
    .catch((error) => {
      console.error('Error al cargar data.json:', error);
      mostrarMensaje('No se han podido cargar las lecciones. Revisa tu conexión e inténtalo de nuevo.');
    });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker no registrado:', e));
  }
});
