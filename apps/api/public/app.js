// Atendía: animaciones de la landing. JS sin dependencias.
'use strict';

document.documentElement.classList.remove('no-js');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : ms));

// ---------- Estado de la API en vivo ----------

async function checkStatus() {
  const status = document.getElementById('status');
  const text = status.querySelector('.status__text');
  try {
    const started = performance.now();
    const res = await fetch('/health', { cache: 'no-store' });
    const ms = Math.round(performance.now() - started);
    if (!res.ok) throw new Error(String(res.status));
    status.dataset.state = 'up';
    text.textContent = `API en línea · ${ms} ms`;
  } catch {
    status.dataset.state = 'down';
    text.textContent = 'API sin respuesta';
  }
}
checkStatus();
setInterval(checkStatus, 30_000);

// ---------- Aparición al hacer scroll, en cascada ----------

const revealObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    }
  },
  { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
);

document.querySelectorAll('.reveal').forEach((el) => {
  // Los hermanos aparecen uno detrás del otro.
  const siblings = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
  el.style.setProperty('--delay', `${Math.min(siblings.indexOf(el), 6) * 90}ms`);
  revealObserver.observe(el);
});

// ---------- Frase que rota en el título ----------

const phrases = ['Con tu información.', 'Las 24 horas.', 'Sin inventar nada.', 'Citando la fuente.'];
const rotating = document.getElementById('rotating');
let phraseIndex = 0;
if (!reduceMotion) {
  setInterval(async () => {
    rotating.classList.add('is-swapping');
    await sleep(350);
    phraseIndex = (phraseIndex + 1) % phrases.length;
    rotating.textContent = phrases[phraseIndex];
    rotating.classList.remove('is-swapping');
  }, 3200);
}

// ---------- Demo del asistente: pregunta, búsqueda, respuesta con fuente ----------

const conversations = [
  {
    question: '¿Cuánto sale un corte con lavado?',
    doc: 'precios',
    chunk: 1,
    answer: 'El corte con lavado sale $12.000. Si sumás el peinado, queda en $15.500.',
    source: 'precios.pdf · página 1',
  },
  {
    question: '¿Abren los sábados?',
    doc: 'horarios',
    chunk: 0,
    answer: 'Sí: los sábados atendemos de 9 a 14 h. Los domingos está cerrado.',
    source: 'horarios.txt',
  },
  {
    question: '¿Puedo pagar con transferencia?',
    doc: 'faq',
    chunk: 2,
    answer: 'Sí, aceptamos transferencia, débito y efectivo. Con efectivo hay 10% de descuento.',
    source: 'preguntas.pdf · pregunta 4',
  },
  {
    question: '¿Hacen tatuajes?',
    doc: null,
    answer: 'No encontré eso en la información del local, así que no te lo puedo confirmar. ¿Querés que le avise al equipo?',
    source: null,
  },
];

const chat = document.getElementById('chat');
const typing = document.getElementById('typing');
const docsBox = document.querySelector('.docs');

function addMessage(className, html = '') {
  const el = document.createElement('div');
  el.className = `msg ${className}`;
  el.innerHTML = html;
  chat.append(el);
  // Se quedan los últimos mensajes; los viejos se van por arriba.
  while (chat.children.length > 5) chat.firstElementChild.remove();
  return el;
}

async function typeQuestion(text) {
  typing.textContent = '';
  for (const char of text) {
    typing.textContent += char;
    await sleep(38 + Math.random() * 45);
  }
  await sleep(350);
  typing.textContent = '';
}

async function streamAnswer(el, text) {
  // Como las respuestas en streaming de la IA: palabra por palabra.
  const words = text.split(' ');
  el.textContent = '';
  for (let i = 0; i < words.length; i++) {
    el.textContent += (i ? ' ' : '') + words[i];
    await sleep(45 + Math.random() * 60);
  }
}

function clearMatches() {
  docsBox.querySelectorAll('.is-match, .is-hit').forEach((el) => el.classList.remove('is-match', 'is-hit'));
}

async function runDemo() {
  for (let turn = 0; ; turn = (turn + 1) % conversations.length) {
    const c = conversations[turn];
    clearMatches();

    await typeQuestion(c.question);
    addMessage('msg--user').textContent = c.question;
    await sleep(300);

    const thinking = addMessage(
      'msg--bot msg--thinking',
      '<span class="dots"><b></b><b></b><b></b></span> Buscando en tus documentos…',
    );
    docsBox.classList.remove('is-scanning');
    void docsBox.offsetWidth; // reinicia la animación
    docsBox.classList.add('is-scanning');
    await sleep(2200);

    if (c.doc) {
      const doc = docsBox.querySelector(`[data-doc="${c.doc}"]`);
      doc.classList.add('is-match');
      doc.querySelectorAll('i')[c.chunk].classList.add('is-hit');
    }
    await sleep(500);

    thinking.className = 'msg msg--bot';
    await streamAnswer(thinking, c.answer);
    if (c.source) {
      const chip = document.createElement('div');
      chip.className = 'source';
      chip.textContent = `📎 ${c.source}`;
      thinking.append(chip);
    }
    await sleep(reduceMotion ? 4000 : 2600);
  }
}
runDemo();

// ---------- La ventana del demo se inclina hacia el cursor ----------

const windowEl = document.querySelector('.demo__window');
const hero = document.querySelector('.hero');
if (!reduceMotion && window.matchMedia('(min-width: 961px)').matches) {
  hero.addEventListener('pointermove', (e) => {
    const r = windowEl.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) / r.width;
    const y = (e.clientY - (r.top + r.height / 2)) / r.height;
    windowEl.style.setProperty('--ry', `${(x * 10 - 4).toFixed(2)}deg`);
    windowEl.style.setProperty('--rx', `${(-y * 8 + 2).toFixed(2)}deg`);
  });
  hero.addEventListener('pointerleave', () => {
    windowEl.style.removeProperty('--ry');
    windowEl.style.removeProperty('--rx');
  });
}

// ---------- Luz que sigue al cursor en las tarjetas ----------

document.querySelectorAll('.card').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

// ---------- Botones "magnéticos" ----------

if (!reduceMotion) {
  document.querySelectorAll('.magnetic').forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      const r = btn.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * 0.18;
      const y = (e.clientY - r.top - r.height / 2) * 0.3;
      btn.style.transform = `translate(${x}px, ${y}px)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
  });
}

// ---------- Contadores que suben al aparecer ----------

const counterObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      counterObserver.unobserve(entry.target);
      const el = entry.target;
      const target = Number(el.dataset.count);
      const prefix = el.dataset.prefix ?? '';
      const duration = reduceMotion ? 0 : 1400;
      const start = performance.now();
      const tick = (now) => {
        const t = duration ? Math.min((now - start) / duration, 1) : 1;
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = `${prefix}${Math.round(target * eased)}`;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  },
  { threshold: 0.6 },
);
document.querySelectorAll('[data-count]').forEach((el) => counterObserver.observe(el));
