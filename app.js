/* =========================================================
   Diagnóstico (formulário-ponte) + rastreio
   ========================================================= */
const CONFIG = {
  whatsapp: '5511997377216',
  // URL do Google Apps Script (planilha-CRM). Vazio = não envia.
  endpoint: '',
  // Conversão do Google Ads no clique do WhatsApp, ex.: 'AW-123456789/AbCdEfGh'
  adsConversion: ''
};

(() => {
  /* ---------- Captura de clique de anúncio (gclid/gbraid/wbraid) ---------- */
  const qs = new URLSearchParams(location.search);
  const ids = {};
  ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_campaign', 'utm_term'].forEach(k => {
    const v = qs.get(k);
    if (v) { ids[k] = v; try { localStorage.setItem('gf_' + k, v); } catch (e) {} }
    else { try { const s = localStorage.getItem('gf_' + k); if (s) ids[k] = s; } catch (e) {} }
  });

  const track = (event, data = {}) => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event, ...data });
  };

  /* ---------- Código curto do lead ---------- */
  const makeCode = () => {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c = '';
    const r = crypto.getRandomValues(new Uint8Array(4));
    r.forEach(n => c += a[n % a.length]);
    return 'GF-' + c;
  };

  /* ---------- Estado e navegação ---------- */
  const quiz = document.querySelector('[data-quiz]');
  const steps = [...quiz.querySelectorAll('[data-step]')];
  const bar = document.querySelector('[data-bar]');
  const count = document.querySelector('[data-count]');
  const back = document.querySelector('[data-back]');
  const TOTAL = 4;
  const ans = {};
  let cur = 1;
  let started = false;

  const show = n => {
    cur = n;
    steps.forEach(s => s.classList.toggle('is-on', +s.dataset.step === n));
    bar.style.width = Math.min(n, TOTAL) / TOTAL * 100 + '%';
    count.textContent = n > TOTAL ? 'Pronto' : `${n}/${TOTAL}`;
    back.hidden = n === 1;
    const first = steps[n - 1].querySelector('button, input, select, a');
    if (first && started) first.focus({ preventScroll: true });
  };

  const next = () => {
    if (!started) { started = true; track('quiz_start'); }
    track('quiz_step', { step: cur });
    if (cur === TOTAL) { buildResult(); show(TOTAL + 1); }
    else show(cur + 1);
  };

  back.addEventListener('click', () => show(Math.max(1, cur - 1)));

  /* escolhas por botão */
  quiz.addEventListener('click', e => {
    const b = e.target.closest('.choice');
    if (!b) return;
    const k = b.dataset.k;
    b.parentElement.querySelectorAll('.choice').forEach(x => x.classList.remove('is-sel'));
    b.classList.add('is-sel');
    if (k === 'uf' && b.hasAttribute('data-other')) {
      document.querySelector('[data-uf-wrap]').hidden = false;
      document.querySelector('[data-uf]').focus();
      return;
    }
    ans[k] = b.dataset.v;
    if (k === 'prazo') ans.dias = null;
    setTimeout(next, 180);
  });

  /* data-limite */
  const date = document.querySelector('[data-date]');
  const dateOk = document.querySelector('[data-date-ok]');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  date.min = new Date(today.getTime() - 365 * 864e5).toISOString().slice(0, 10);
  date.addEventListener('input', () => { dateOk.disabled = !date.value; });
  dateOk.addEventListener('click', () => {
    if (!date.value) return;
    const d = new Date(date.value + 'T00:00:00');
    const dias = Math.round((d - today) / 864e5);
    ans.prazo = d.toLocaleDateString('pt-BR');
    ans.dias = dias;
    next();
  });

  /* UF */
  document.querySelector('[data-uf]').addEventListener('change', e => {
    if (!e.target.value) return;
    ans.uf = e.target.value;
    setTimeout(next, 120);
  });

  /* ---------- Resultado ---------- */
  const code = makeCode();
  const waBase = `https://wa.me/${CONFIG.whatsapp}?text=`;

  function buildResult() {
    const r = k => document.querySelector(`[data-r="${k}"]`);
    r('situacao').textContent = ans.situacao;
    r('uf').textContent = ans.uf;
    r('profissional').textContent = ans.profissional;

    let prazoTxt = ans.prazo;
    const alert = document.querySelector('[data-alert]');
    alert.hidden = false;
    alert.classList.remove('is-ok');
    if (typeof ans.dias === 'number') {
      if (ans.dias < 0) {
        prazoTxt += ' (vencido)';
        alert.textContent = 'A data informada já passou. Ainda pode haver medida cabível, dependendo da fase. Envie a notificação para verificar.';
      } else if (ans.dias === 0) {
        prazoTxt += ' (hoje)';
        alert.textContent = 'O prazo termina hoje. Envie a notificação agora: há plantão 24h para prazos que estão vencendo.';
      } else if (ans.dias <= 7) {
        prazoTxt += ` (${ans.dias > 1 ? "faltam" : "falta"} ${ans.dias} dia${ans.dias > 1 ? "s" : ""})`;
        alert.textContent = `${ans.dias > 1 ? "Faltam" : "Falta"} ${ans.dias} dia${ans.dias > 1 ? "s" : ""} para o prazo informado. Envie a notificação hoje${ans.dias <= 2 ? ': há plantão 24h para prazos que estão vencendo.' : '.'}`;
      } else {
        prazoTxt += ` (faltam ${ans.dias} dias)`;
        alert.textContent = `Faltam ${ans.dias} dias para o prazo informado. Há tempo para analisar o caso com cuidado.`;
        alert.classList.add('is-ok');
      }
    } else if (ans.prazo === 'O prazo já passou') {
      alert.textContent = 'Perder o prazo de uma etapa não encerra necessariamente o processo. Envie a notificação para verificar a fase.';
    } else {
      alert.hidden = true;
    }
    r('prazo').textContent = prazoTxt;

    const notes = [];
    if (ans.situacao === 'Cassação') notes.push('Na cassação, a reabilitação só pode ser pedida após dois anos. A defesa no processo merece atenção desde já.');
    if (ans.situacao === 'Lei Seca') notes.push('Os arts. 165 e 165-A preveem suspensão por 12 meses. A análise cobre o processo administrativo.');
    if (ans.profissional === 'Sim') notes.push('Para quem dirige por profissão, as regras de pontuação têm particularidades (CTB, art. 261, § 5º).');
    if (ans.uf !== 'SP') notes.push(`Para CNH de ${ans.uf}, os requisitos do órgão local são verificados antes da contratação.`);
    if (!notes.length) notes.push('O advogado vai conferir a fase do processo, os prazos e as medidas cabíveis no seu caso.');
    document.querySelector('[data-note]').textContent = notes.join(' ');

    document.querySelector('[data-code]').textContent = code;

    const msg = [
      'Olá, Dr. Guilherme. Fiz o diagnóstico no site.',
      `Código: ${code}`,
      `Situação: ${ans.situacao}`,
      `Prazo: ${prazoTxt}`,
      `Estado: ${ans.uf}`,
      `Motorista profissional: ${ans.profissional}`,
      'Vou enviar a foto da notificação.'
    ].join('\n');
    const wa = document.querySelector('[data-wa]');
    wa.href = waBase + encodeURIComponent(msg);

    const payload = { code, ...ans, ...ids, ts: new Date().toISOString(), page: location.pathname };
    track('quiz_complete', { situacao: ans.situacao, dias: ans.dias });
    send(payload);
  }

  function send(payload) {
    if (!CONFIG.endpoint) return;
    try {
      navigator.sendBeacon(CONFIG.endpoint, new Blob([JSON.stringify(payload)], { type: 'text/plain' }));
    } catch (e) {}
  }

  /* clique no WhatsApp = conversão */
  const waClick = origem => {
    track('whatsapp_click', { origem, code });
    if (CONFIG.adsConversion && window.gtag) {
      window.gtag('event', 'conversion', { send_to: CONFIG.adsConversion });
    }
  };
  document.querySelector('[data-wa]').addEventListener('click', () => waClick('diagnostico'));

  /* WhatsApp direto (sem diagnóstico) */
  const directHref = waBase + encodeURIComponent(`Olá, Dr. Guilherme. Vim pelo site e quero enviar minha notificação de CNH.
Código: ${code}`);
  document.querySelectorAll('[data-wa-direct]').forEach(a => {
    a.href = directHref;
    a.addEventListener('click', () => {
      const origem = a.dataset.origem || 'direto';
      waClick(origem);
      send({ code, situacao: 'direto', origem, ...ids, ts: new Date().toISOString() });
    });
  });

  /* botões que levam ao diagnóstico */
  document.querySelectorAll('[data-goto-quiz]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    document.getElementById('diagnostico').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    track('cta_click', { origem: a.className });
  }));

  show(1);

  /* ---------- Linha do tempo ---------- */
  const tl = document.querySelector('[data-timeline]');
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) tl.classList.add('on');
  else new IntersectionObserver((es, o) => es.forEach(x => { if (x.isIntersecting) { tl.classList.add('on'); o.disconnect(); } }), { threshold: .3 }).observe(tl);

  /* ---------- Botão fixo no celular ---------- */
  const sticky = document.querySelector('.sticky');
  const quizBox = document.getElementById('diagnostico');
  const waFloat = document.querySelector('.wa-float');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([x]) => {
      sticky.classList.toggle('show', !x.isIntersecting && x.boundingClientRect.top < 0);
      // rótulo do balão some enquanto o diagnóstico está na tela, para não cobrir as opções
      waFloat.classList.toggle('is-compact', x.isIntersecting);
    }).observe(quizBox);
  }
})();
