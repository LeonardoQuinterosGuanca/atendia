/*
 * Widget de Atendía. El negocio lo pega en su web con una línea:
 *
 *   <script src="https://tu-api/widget.js" data-key="CLAVE" defer></script>
 *
 * Sin dependencias. Todo vive dentro de un Shadow DOM, así los estilos de la
 * web del negocio no rompen el chat (ni el chat rompe la web).
 */
(() => {
  const script = document.currentScript;
  const key = script?.dataset.key;
  if (!script || !key) {
    console.warn('[Atendía] Falta data-key en el <script> del widget.');
    return;
  }
  const api = new URL(script.src).origin;
  const base = `${api}/public/widget/${encodeURIComponent(key)}`;

  const host = document.createElement('div');
  host.id = 'atendia-widget';
  const root = host.attachShadow({ mode: 'open' });
  document.body.append(host);

  root.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
      .bubble {
        position: fixed; right: 20px; bottom: 20px; z-index: 2147483647;
        width: 58px; height: 58px; border: 0; border-radius: 50%; cursor: pointer;
        background: var(--color); color: #fff; box-shadow: 0 10px 30px rgb(0 0 0 / .25);
        display: grid; place-items: center; transition: transform .2s ease;
      }
      .bubble:hover { transform: scale(1.06); }
      .bubble svg { width: 26px; height: 26px; }
      .panel {
        position: fixed; right: 20px; bottom: 92px; z-index: 2147483647;
        width: min(380px, calc(100vw - 24px)); height: min(560px, calc(100vh - 120px));
        display: flex; flex-direction: column; overflow: hidden;
        background: #fff; color: #1d1d2b; border-radius: 18px;
        box-shadow: 0 24px 60px rgb(0 0 0 / .28);
        transform-origin: bottom right; transition: transform .2s ease, opacity .2s ease;
      }
      .panel[hidden] { display: flex; opacity: 0; transform: scale(.9) translateY(10px); pointer-events: none; }
      header { padding: 16px 18px; background: var(--color); color: #fff; }
      header b { display: block; font-size: 16px; }
      header small { opacity: .85; font-size: 12px; }
      .messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; background: #f6f6fa; }
      .msg { max-width: 85%; padding: 10px 13px; border-radius: 14px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; word-wrap: break-word; }
      .bot { align-self: flex-start; background: #fff; border: 1px solid #e6e6ef; border-bottom-left-radius: 4px; }
      .user { align-self: flex-end; background: var(--color); color: #fff; border-bottom-right-radius: 4px; }
      .sources { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .source { font-size: 11.5px; padding: 3px 8px; border-radius: 999px; background: #f0eefc; color: #4c3aa8; }
      .dots span { display: inline-block; width: 6px; height: 6px; margin-right: 3px; border-radius: 50%; background: #9a98b0; animation: blink 1.2s infinite; }
      .dots span:nth-child(2) { animation-delay: .2s; } .dots span:nth-child(3) { animation-delay: .4s; }
      @keyframes blink { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }
      form { display: flex; gap: 8px; padding: 12px; border-top: 1px solid #ececf3; background: #fff; }
      input { flex: 1; min-width: 0; padding: 11px 13px; border: 1px solid #dcdce6; border-radius: 12px; font-size: 14px; outline: none; color: #1d1d2b; background: #fff; }
      input:focus { border-color: var(--color); }
      button.send { border: 0; padding: 0 15px; border-radius: 12px; background: var(--color); color: #fff; font-weight: 600; cursor: pointer; }
      button.send:disabled { opacity: .5; cursor: default; }
      .brand { text-align: center; font-size: 11px; color: #9a98b0; padding: 0 0 8px; background: #fff; }
      @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
    </style>
    <button class="bubble" aria-label="Abrir chat" aria-expanded="false">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    </button>
    <section class="panel" role="dialog" aria-label="Chat" hidden>
      <header><b class="title">Asistente</b><small>Responde con la información del negocio</small></header>
      <div class="messages" aria-live="polite"></div>
      <form>
        <input name="q" autocomplete="off" maxlength="500" placeholder="Escribí tu pregunta…" aria-label="Tu pregunta" />
        <button class="send" type="submit">Enviar</button>
      </form>
      <div class="brand">Con tecnología de Atendía</div>
    </section>
  `;

  const $ = (selector) => root.querySelector(selector);
  const bubble = $('.bubble');
  const panel = $('.panel');
  const messages = $('.messages');
  const form = $('form');
  const input = $('input');
  const send = $('.send');
  host.style.setProperty('--color', '#8b5cf6');

  // La configuración (nombre, saludo, color) se pide al cargar, así la
  // burbuja ya tiene el color del negocio; el saludo aparece al abrir.
  let config = null;
  let greeted = false;
  const configReady = fetch(base)
    .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
    .then((data) => {
      config = data;
      host.style.setProperty('--color', data.color);
      $('.title').textContent = data.businessName;
    })
    .catch(() => undefined);

  async function greet() {
    if (greeted) return;
    greeted = true;
    await configReady;
    addMessage('bot', config ? config.greeting : 'El chat no está disponible en este momento.');
  }

  function toggle(open = panel.hidden) {
    panel.hidden = !open;
    bubble.setAttribute('aria-expanded', String(open));
    if (open) {
      void greet();
      input.focus();
    }
  }
  bubble.addEventListener('click', () => toggle());
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') toggle(false);
  });

  function addMessage(who, text) {
    const div = document.createElement('div');
    div.className = `msg ${who}`;
    div.textContent = text;
    messages.append(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  function showSources(div, sources) {
    if (!sources.length) return;
    const list = document.createElement('div');
    list.className = 'sources';
    for (const source of sources) {
      const chip = document.createElement('span');
      chip.className = 'source';
      chip.textContent = `📎 ${source.documentName}${source.page ? ` · pág. ${source.page}` : ''}`;
      chip.title = source.excerpt;
      list.append(chip);
    }
    div.append(list);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (question.length < 3 || send.disabled) return;
    input.value = '';
    send.disabled = true;
    addMessage('user', question);
    const reply = addMessage('bot', '');
    reply.innerHTML = '<span class="dots"><span></span><span></span><span></span></span>';

    try {
      const res = await fetch(`${base}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      if (res.status === 429) throw new Error('Hiciste muchas preguntas seguidas. Esperá un minuto.');
      if (!res.ok || !res.body) throw new Error('No pude responder. Probá de nuevo.');

      let text = '';
      for await (const { event: name, data } of readEvents(res.body)) {
        if (name === 'delta') {
          text += data.text;
          reply.textContent = text;
        } else if (name === 'done') {
          reply.textContent = data.answer;
          showSources(reply, data.sources);
        } else if (name === 'error') {
          throw new Error(data.message);
        }
        messages.scrollTop = messages.scrollHeight;
      }
    } catch (error) {
      reply.textContent = error.message || 'No pude responder. Probá de nuevo.';
    } finally {
      send.disabled = false;
      input.focus();
    }
  });

  /** Lee un stream de Server-Sent Events y devuelve cada evento ya parseado. */
  async function* readEvents(body) {
    const reader = body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const name = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (name && data) yield { event: name, data: JSON.parse(data) };
      }
    }
  }
})();
