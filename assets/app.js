/* Guia do clima – Campori DSA 2027
 * 1. Carrega data/climatologia.json e data/previsao.json (gerado todo dia pelo GitHub Actions).
 * 2. Tenta atualizar ao vivo no Open-Meteo os dias dentro do horizonte de 16 dias.
 * 3. Desenha abas, indicadores e gráficos com d3.
 */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const fmt = (v, d = 0) => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: d }));
  const faixa = (lo, hi, d = 0) => (lo == null ? '—' : lo === hi ? fmt(lo, d) : `${fmt(lo, d)}–${fmt(hi, d)}`);
  const bust = () => `?v=${Date.now()}`;
  const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  let CLIMA = null;
  let DADOS = null; // {gerado_em, dias:[...]}
  let ORIGEM_AO_VIVO = false;
  const KEY_AO_VIVO = 'campori-clima-ao-vivo';
  const ROTINA_RECENTE_MS = 3 * 3600e3;
  const AO_VIVO_VALIDO_MS = 3600e3;

  // ---------- dados ----------
  async function carregar() {
    const [c, p] = await Promise.all([
      fetch('data/climatologia.json' + bust()).then((r) => r.json()),
      fetch('data/previsao.json' + bust()).then((r) => r.json()).catch(() => null)
    ]);
    CLIMA = c;
    DADOS = p || { gerado_em: null, dias: montarClimatologia() };
    // JSON antigo, sem o campo alertas: calcula aqui com a mesma regra do script
    DADOS.dias.forEach((d) => { if (!Array.isArray(d.alertas)) d.alertas = alertasDe(d); });
    desenharTudo();
    atualizarAoVivo();
  }

  function montarClimatologia() {
    const out = [];
    CLIMA.edicoes.forEach((ed) => {
      for (let d = new Date(ed.inicio + 'T12:00:00'); d <= new Date(ed.fim + 'T12:00:00'); d.setDate(d.getDate() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        out.push(Object.assign({
          id: `${ed.id}-${iso}`, edicao: ed.nome, edicao_id: ed.id, data: iso,
          dia: `${DIAS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`, curto: `${d.getDate()}/${d.getMonth() + 1}`,
          programacao: iso >= ed.programacao_inicio && iso <= ed.programacao_fim,
          origem: 'climatologia', chuva_mm: null, uv_ceu_aberto: null, alertas: []
        }, CLIMA.estimativa_base));
      }
    });
    return out;
  }

  function classe(kmh) {
    if (kmh == null) return null;
    const c = CLIMA.vento_escala.find((e) => kmh >= e.de_kmh && kmh < e.ate_kmh);
    return c ? c.classe : CLIMA.vento_escala[CLIMA.vento_escala.length - 1].classe;
  }
  function classeFaixa(lo, hi) {
    const a = classe(lo), b = classe(hi);
    return !a || a === b ? b : `${a} a ${b.toLowerCase()}`;
  }

  // Alertas: mesma regra de calcular_alertas() em scripts/atualizar_previsao.py.
  // Só a previsão de modelo dispara alerta; valores estritamente acima do limite.
  function alertasDe(linha) {
    const lim = CLIMA.alertas;
    if (linha.origem !== 'previsao' || !lim) return [];
    return [['rajada', linha.raj_hi, lim.rajada_kmh], ['uv', linha.uv_hi, lim.uv], ['chuva', linha.chuva_mm, lim.chuva_mm]]
      .filter(([, v, l]) => v != null && l != null && v > l)
      .map(([tipo, valor, limite]) => ({ tipo, valor, limite }));
  }
  const ALERTA = {
    rajada: { chave: 'rajada_kmh', icone: '19a', nome: 'Rajadas fortes', valor: (v) => `até ${fmt(v)} km/h`, lim: (l) => `acima de ${fmt(l)} km/h`,
      dica: 'Prenda lonas, varais e sobretetos, recolha objetos soltos e fique longe de árvores e estruturas que podem cair.' },
    uv: { chave: 'uv', icone: '19b', nome: 'UV extremo', valor: (v) => `índice ${fmt(v, 1)}`, lim: (l) => `acima de ${fmt(l)}`,
      dica: 'Fique na sombra das 10h às 16h, passe protetor solar a cada 2 horas e use chapéu, óculos e manga longa leve.' },
    chuva: { chave: 'chuva_mm', icone: '19c', nome: 'Chuva forte', valor: (v) => `${fmt(v, 1)} mm`, lim: (l) => `acima de ${fmt(l)} mm`,
      dica: 'Deixe a barraca em lugar alto, roupas em sacos estanques e a capa de chuva à mão. Ao ouvir trovão, vá para o abrigo.' }
  };
  const temAlerta = (r, tipo) => (r.alertas || []).some((a) => a.tipo === tipo);

  async function atualizarAoVivo() {
    const { lat, lon } = CLIMA.local;
    const q = new URLSearchParams({
      latitude: lat, longitude: lon, timezone: 'America/Sao_Paulo', forecast_days: 16, wind_speed_unit: 'kmh',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,uv_index_max,uv_index_clear_sky_max',
      hourly: 'relative_humidity_2m,wind_speed_10m'
    });
    // Poupa a API (limite gratuito diário): só consulta se a rotina tiver mais de 3 h
    // e reaproveita no aparelho a última resposta por 1 h.
    const geradoEm = DADOS.gerado_em ? new Date(DADOS.gerado_em).getTime() : 0;
    if (!navigator.onLine || Date.now() - geradoEm < ROTINA_RECENTE_MS) return;
    try {
      let j = null, quando = 0;
      try {
        const c = JSON.parse(localStorage.getItem(KEY_AO_VIVO) || 'null');
        if (c && c.lat === lat && c.lon === lon && Date.now() - c.t < AO_VIVO_VALIDO_MS) { j = c.j; quando = c.t; }
      } catch (e) {}
      if (!j) {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        const r = await fetch('https://api.open-meteo.com/v1/forecast?' + q, { signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok) throw new Error(r.status);
        j = await r.json(); quando = Date.now();
        try { localStorage.setItem(KEY_AO_VIVO, JSON.stringify({ t: quando, lat, lon, j })); } catch (e) {}
      }
      if (quando <= geradoEm) return; // a rotina é mais nova que a cópia do aparelho
      const prev = indexar(j);
      let mudou = 0;
      DADOS.dias = DADOS.dias.map((linha) => {
        const p = prev[linha.data];
        if (!p || p.tmax == null) return linha;
        mudou++;
        return aplicar(linha, p);
      });
      if (mudou) { ORIGEM_AO_VIVO = new Date(quando); desenharTudo(); }
    } catch (e) { /* sem rede ou API fora: fica com o JSON do dia */ }
  }

  function indexar(j) {
    const out = {}, d = j.daily || {}, h = j.hourly || {};
    (d.time || []).forEach((dia, i) => {
      out[dia] = {
        tmax: d.temperature_2m_max?.[i], tmin: d.temperature_2m_min?.[i], chuva_mm: d.precipitation_sum?.[i],
        chuva_prob: d.precipitation_probability_max?.[i], rajada: d.wind_gusts_10m_max?.[i],
        uv: d.uv_index_max?.[i], uv_ceu_aberto: d.uv_index_clear_sky_max?.[i], ur: [], vento: []
      };
    });
    (h.time || []).forEach((t, i) => {
      const dia = t.slice(0, 10), hora = +t.slice(11, 13);
      if (!out[dia]) return;
      const ur = h.relative_humidity_2m?.[i], vt = h.wind_speed_10m?.[i];
      if (ur != null) out[dia].ur.push([hora, ur]);
      if (vt != null && hora >= 8 && hora <= 20) out[dia].vento.push(vt);
    });
    return out;
  }

  function aplicar(linha, p) {
    const r = (x, n = 0) => (x == null ? null : n ? Math.round(x * 10 ** n) / 10 ** n : Math.round(x));
    const urs = p.ur.map((x) => x[1]);
    const tarde = p.ur.filter((x) => x[0] >= 12 && x[0] <= 17).map((x) => x[1]);
    const madr = p.ur.filter((x) => x[0] <= 7).map((x) => x[1]);
    const tMin = (tarde.length ? tarde : urs), mMax = (madr.length ? madr : urs);
    const vento = p.vento.length ? p.vento.reduce((a, b) => a + b, 0) / p.vento.length : null;
    const o = Object.assign({}, linha, {
      origem: 'previsao',
      tmax_lo: r(p.tmax), tmax_hi: r(p.tmax), tmin_lo: r(p.tmin), tmin_hi: r(p.tmin),
      chuva_lo: r(p.chuva_prob), chuva_hi: r(p.chuva_prob), chuva_mm: r(p.chuva_mm, 1),
      ur_tarde_lo: tMin.length ? r(Math.min(...tMin)) : null, ur_tarde_hi: tMin.length ? r(Math.min(...tMin)) : null,
      ur_madr_lo: mMax.length ? r(Math.max(...mMax)) : null, ur_madr_hi: mMax.length ? r(Math.max(...mMax)) : null,
      vento_lo: r(vento), vento_hi: r(vento), raj_lo: r(p.rajada), raj_hi: r(p.rajada),
      uv_lo: r(p.uv, 1), uv_hi: r(p.uv, 1), uv_nub_lo: null, uv_nub_hi: null, uv_ceu_aberto: r(p.uv_ceu_aberto, 1)
    });
    o.vento_classe = classeFaixa(o.vento_lo, o.vento_hi);
    o.rajada_classe = classeFaixa(o.raj_lo, o.raj_hi);
    o.alertas = alertasDe(o);
    return o;
  }

  const diasDe = (ed) => DADOS.dias.filter((d) => d.edicao_id === ed);

  // ---------- desenho ----------
  function desenharTudo() {
    desenharStatus();
    desenharAlerta();
    $$('section.ed').forEach((sec) => {
      if (!sec.firstElementChild) sec.appendChild($('#tpl-ed').content.cloneNode(true));
      desenharEdicao(sec);
    });
    desenharCenarios();
    desenharHistorico();
    desenharTabela();
    $('#metodo-txt').textContent = CLIMA.estimativa_metodo;
  }

  function desenharStatus() {
    const n = DADOS.dias.filter((d) => d.origem === 'previsao').length;
    const quando = ORIGEM_AO_VIVO || (DADOS.gerado_em ? new Date(DADOS.gerado_em) : null);
    const q = quando ? quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
    $('#atualizado').textContent = navigator.onLine
      ? `Dados de ${q}${ORIGEM_AO_VIVO ? ' (ao vivo)' : ''}`
      : `Sem internet · dados salvos de ${q}`;
    $('#atualizado').classList.toggle('offline', !navigator.onLine);
    $('#status-dot').classList.toggle('clima', n === 0);
    if (n === 0) {
      $('#status-main').textContent = 'Ainda é cedo para previsão diária: todos os dias mostram a estimativa climatológica.';
      $('#status-sub').textContent = 'A previsão dos modelos entra sozinha quando cada dia estiver a até 16 dias de distância. Ela fica bem mais confiável a partir de uns 7 dias antes.';
    } else {
      const a = diasDe('alpha').filter((d) => d.origem === 'previsao').length;
      const o = diasDe('omega').filter((d) => d.origem === 'previsao').length;
      $('#status-main').textContent = `Previsão de modelo disponível: Alpha ${a} de ${diasDe('alpha').length} dias · Ômega ${o} de ${diasDe('omega').length} dias.`;
      $('#status-sub').textContent = 'Os demais dias seguem com a estimativa climatológica. Previsões além de 7 dias ainda podem mudar bastante.';
    }
  }

  // dias com alerta, agrupados por data (11/1 está nas duas edições)
  function diasComAlerta(rows) {
    const porData = new Map();
    rows.filter((r) => r.alertas && r.alertas.length).forEach((r) => {
      const d = porData.get(r.data) || { data: r.data, dia: r.dia, edicoes: [], alertas: r.alertas };
      if (!d.edicoes.includes(r.edicao)) d.edicoes.push(r.edicao);
      porData.set(r.data, d);
    });
    return [...porData.values()].sort((a, b) => a.data.localeCompare(b.data));
  }
  // ícones de alerta: assets/icones/19a (rajada), 19b (UV), 19c (chuva); sufixo m = versão mini
  function icone(nome, cls, px) {
    return Object.assign(document.createElement('img'), { src: `assets/icones/${nome}.svg`, alt: '', className: cls, width: px, height: px });
  }
  function chip(a) {
    const s = document.createElement('span'); s.className = 'achip ' + a.tipo;
    const b = document.createElement('b'); b.textContent = ALERTA[a.tipo].nome;
    s.append(icone(ALERTA[a.tipo].icone + 'm', 'achip-ic', 20), b, ' · ' + ALERTA[a.tipo].valor(a.valor));
    return s;
  }

  function desenharAlerta() {
    const box = $('#alerta');
    const dias = diasComAlerta(DADOS.dias);
    box.hidden = !dias.length;
    if (!dias.length) return;
    $('#alerta-tit').textContent = dias.length === 1
      ? 'Alerta: 1 dia com tempo severo na previsão'
      : `Alerta: ${dias.length} dias com tempo severo na previsão`;
    const ul = $('#alerta-dias'); ul.replaceChildren();
    dias.forEach((d) => {
      const li = document.createElement('li');
      const quando = document.createElement('span'); quando.className = 'quando';
      const b = document.createElement('b'); b.textContent = d.dia;
      const ed = document.createElement('small'); ed.textContent = d.edicoes.join(' e ');
      quando.append(b, ed);
      const chips = document.createElement('span'); chips.className = 'chips-al';
      d.alertas.forEach((a) => chips.appendChild(chip(a)));
      li.append(quando, chips); ul.appendChild(li);
    });
    const dicas = $('#alerta-dicas'); dicas.replaceChildren();
    const tipos = ['rajada', 'uv', 'chuva'].filter((t) => dias.some((d) => d.alertas.some((a) => a.tipo === t)));
    tipos.forEach((t) => {
      const p = document.createElement('p');
      const b = document.createElement('b'); b.textContent = `${ALERTA[t].nome} (${ALERTA[t].lim(CLIMA.alertas[ALERTA[t].chave])}): `;
      const txt = document.createElement('span'); txt.append(b, ALERTA[t].dica);
      p.append(icone(ALERTA[t].icone, 'dica-ic', 40), txt); dicas.appendChild(p);
    });
  }

  function desenharEdicaoAlerta(sec, rows) {
    const el = sec.querySelector('[data-t="alertas"]');
    const dias = diasComAlerta(rows);
    el.hidden = !dias.length;
    el.replaceChildren();
    if (!dias.length) return;
    const tit = document.createElement('strong');
    tit.textContent = dias.length === 1 ? 'Alerta em 1 dia desta edição' : `Alerta em ${dias.length} dias desta edição`;
    const ul = document.createElement('ul');
    dias.forEach((d) => {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = d.dia; li.appendChild(b);
      d.alertas.forEach((a) => li.appendChild(chip(a)));
      ul.appendChild(li);
    });
    const a = document.createElement('a'); a.href = '#alerta'; a.textContent = 'O que fazer';
    el.append(tit, ul, a);
  }

  function desenharEdicao(sec) {
    const ed = sec.dataset.ed;
    const info = CLIMA.edicoes.find((e) => e.id === ed);
    const rows = diasDe(ed);
    const t = (k) => sec.querySelector(`[data-t="${k}"]`);
    const k = (n) => sec.querySelector(`[data-k="${n}"]`);
    const dataBR = (iso) => { const [y, m, d] = iso.split('-'); return `${+d}/${+m}`; };
    t('titulo').textContent = `Edição ${info.nome}`;
    const np = rows.filter((r) => r.origem === 'previsao').length;
    t('sub').textContent = `${dataBR(info.inicio)} a ${dataBR(info.fim)} de 2027 · programação de ${dataBR(info.programacao_inicio)} a ${dataBR(info.programacao_fim)} · ${np ? np + ' dia(s) com previsão de modelo' : 'estimativa climatológica'}`;
    const mn = (c) => d3.min(rows, (r) => r[c]), mx = (c) => d3.max(rows, (r) => r[c]);
    k('tmax').innerHTML = ''; k('tmax').append(`${faixa(mn('tmax_lo'), mx('tmax_hi'))}`); k('tmax').appendChild(Object.assign(document.createElement('small'), { textContent: ' °C' }));
    k('tmin').innerHTML = ''; k('tmin').append(`${faixa(mn('tmin_lo'), mx('tmin_hi'))}`); k('tmin').appendChild(Object.assign(document.createElement('small'), { textContent: ' °C' }));
    k('chuva').innerHTML = ''; k('chuva').append(`${faixa(mn('chuva_lo'), mx('chuva_hi'))}`); k('chuva').appendChild(Object.assign(document.createElement('small'), { textContent: ' %' }));
    const mm = d3.sum(rows.filter((r) => r.chuva_mm != null), (r) => r.chuva_mm);
    const nm = CLIMA.normais.find((n) => n.id === 'chuva');
    k('chuva-nota').textContent = np ? `modelo: ${fmt(mm, 0)} mm previstos nos dias com previsão` : `normal no período: ~${fmt(nm.valor * rows.length / 31)} mm (tende a ficar acima)`;
    k('uv').textContent = fmt(mx('uv_hi'), 1);
    k('raj').innerHTML = ''; k('raj').append(`${faixa(mn('raj_lo'), mx('raj_hi'))}`); k('raj').appendChild(Object.assign(document.createElement('small'), { textContent: ' km/h' }));
    k('raj-nota').textContent = classeFaixa(mn('raj_lo'), mx('raj_hi')) + ' na escala de Beaufort';
    desenharEdicaoAlerta(sec, rows);
    if (!sec.hidden) {
      chartTemp(sec.querySelector('[data-c="temp"]'), rows);
      chartChuva(sec.querySelector('[data-c="chuva"]'), rows);
      chartUV(sec.querySelector('[data-c="uv"]'), rows);
      chartUR(sec.querySelector('[data-c="ur"]'), rows);
      chartVento(sec.querySelector('[data-c="vento"]'), rows);
    }
  }

  // tooltip
  const tipEl = () => $('#tip');
  function tipShow(ev, titulo, linhas, origem) {
    const tip = tipEl();
    tip.replaceChildren();
    const b = document.createElement('b'); b.textContent = titulo; tip.appendChild(b);
    linhas.forEach((l) => { const d = document.createElement('div'); d.textContent = l; tip.appendChild(d); });
    if (origem) { const o = document.createElement('div'); o.className = 'o'; o.textContent = origem === 'previsao' ? 'Previsão de modelo' : 'Estimativa climatológica'; tip.appendChild(o); }
    tip.hidden = false;
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.pageX + pad, y = ev.pageY - h - pad;
    if (x + w > window.scrollX + document.documentElement.clientWidth - 8) x = ev.pageX - w - pad;
    if (y < window.scrollY + 8) y = ev.pageY + pad;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  const tipHide = () => { tipEl().hidden = true; };

  function frame(el, rows, y0, y1, o = {}) {
    el.replaceChildren();
    const W = Math.max(280, el.clientWidth || 520), H = o.h || 230, m = { t: 22, r: 10, b: 28, l: 34 };
    const narrow = W < 440;
    const x = d3.scaleBand().domain(rows.map((r) => r.id)).range([m.l, W - m.r]).padding(o.pad ?? 0.25);
    const y = d3.scaleLinear().domain([y0, y1]).range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H);
    const step = x.step();
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.programacao)).join('rect')
      .attr('x', (r) => x(r.id) - (step - x.bandwidth()) / 2).attr('width', step).attr('y', m.t).attr('height', H - m.b - m.t).attr('fill', '#ece7d6').attr('opacity', 0.7);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(o.ticks || 5).tickSize(-(W - m.l - m.r))).call((g) => g.select('.domain').remove());
    const lab = new Map(rows.map((r) => [r.id, narrow ? r.curto : r.dia]));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickFormat((id) => lab.get(id)).tickSizeOuter(0)).call((g) => g.selectAll('line').remove());
    // marcador de origem: faixa fina sob o eixo
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.id)).attr('width', x.bandwidth()).attr('y', H - m.b + 1).attr('height', 3)
      .attr('fill', (r) => (r.origem === 'previsao' ? 'var(--teal-500)' : 'var(--gold)'));
    return { svg, x, y, W, H, m, narrow };
  }
  function hits(f, rows, fn) {
    f.svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => f.x(r.id)).attr('width', f.x.bandwidth())
      .attr('y', f.m.t).attr('height', f.H - f.m.b - f.m.t).attr('fill', 'transparent')
      .on('pointerenter pointermove', (ev, r) => { const [t, l] = fn(r); tipShow(ev, t, l, r.origem); }).on('pointerleave', tipHide);
  }

  function chartTemp(el, rows) {
    const f = frame(el, rows, Math.floor(d3.min(rows, (r) => r.tmin_lo) - 3), Math.ceil(d3.max(rows, (r) => r.tmax_hi) + 3), { pad: 0 });
    const cx = (r) => f.x(r.id) + f.x.bandwidth() / 2;
    [['tmax', 'var(--c-max)'], ['tmin', 'var(--c-min)']].forEach(([k, cor]) => {
      const mid = (r) => (r[k + '_lo'] + r[k + '_hi']) / 2;
      f.svg.append('path').datum(rows).attr('fill', cor).attr('opacity', 0.16)
        .attr('d', d3.area().x(cx).y0((r) => f.y(r[k + '_lo'])).y1((r) => f.y(r[k + '_hi'])));
      // linha cheia em dias de modelo, tracejada em dias estimados
      for (let i = 0; i < rows.length - 1; i++) {
        const a = rows[i], b = rows[i + 1];
        const est = a.origem !== 'previsao' || b.origem !== 'previsao';
        f.svg.append('line').attr('x1', cx(a)).attr('x2', cx(b)).attr('y1', f.y(mid(a))).attr('y2', f.y(mid(b)))
          .attr('stroke', cor).attr('stroke-width', 2.6).attr('stroke-dasharray', est ? '5 4' : null);
      }
      f.svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', cx).attr('cy', (r) => f.y(mid(r))).attr('r', 4.5)
        .attr('fill', (r) => (r.origem === 'previsao' ? cor : '#fff')).attr('stroke', cor).attr('stroke-width', 2);
      if (!f.narrow) f.svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'lab').attr('text-anchor', 'middle')
        .attr('x', cx).attr('y', (r) => f.y(r[k + '_hi']) - 7).text((r) => faixa(r[k + '_lo'], r[k + '_hi']) + '°');
    });
    hits(f, rows, (r) => [r.dia + (r.programacao ? ' · programação' : ''), [`Máxima: ${faixa(r.tmax_lo, r.tmax_hi)} °C`, `Mínima: ${faixa(r.tmin_lo, r.tmin_hi)} °C`]]);
  }

  function chartChuva(el, rows) {
    const f = frame(el, rows, 0, 100);
    const g = f.svg.append('g');
    rows.forEach((r) => {
      g.append('rect').attr('x', f.x(r.id)).attr('width', f.x.bandwidth()).attr('y', f.y(r.chuva_hi)).attr('height', f.y(0) - f.y(r.chuva_hi)).attr('rx', 4).attr('fill', 'var(--c-chuva)').attr('opacity', 0.35);
      g.append('rect').attr('x', f.x(r.id)).attr('width', f.x.bandwidth()).attr('y', f.y(r.chuva_lo)).attr('height', f.y(0) - f.y(r.chuva_lo)).attr('rx', 4).attr('fill', 'var(--c-chuva)');
      if (!f.narrow) {
        const cx = f.x(r.id) + f.x.bandwidth() / 2;
        g.append('text').attr('class', 'lab').attr('text-anchor', 'middle').attr('x', cx).attr('y', f.y(r.chuva_hi) - (r.chuva_mm != null ? 18 : 6)).text(`${faixa(r.chuva_lo, r.chuva_hi)}%`);
        if (r.chuva_mm != null) g.append('text').attr('text-anchor', 'middle').attr('x', cx).attr('y', f.y(r.chuva_hi) - 6)
          .attr('class', temAlerta(r, 'chuva') ? 'warn' : null).text(`${temAlerta(r, 'chuva') ? '⚠ ' : ''}${fmt(r.chuva_mm, 1)} mm`);
      }
    });
    hits(f, rows, (r) => [r.dia, [`Chance de chuva: ${faixa(r.chuva_lo, r.chuva_hi)}%`, r.chuva_mm != null ? `Volume previsto: ${fmt(r.chuva_mm, 1)} mm` : 'Mais comum à tarde e à noite']
      .concat(temAlerta(r, 'chuva') ? ['⚠ Alerta de chuva forte'] : [])]);
  }

  function chartUV(el, rows) {
    const f = frame(el, rows, 0, 16, { ticks: 4 });
    const sub = d3.scaleBand().domain(['a', 'b']).range([0, f.x.bandwidth()]).padding(0.12);
    const g = f.svg.append('g');
    rows.forEach((r) => {
      const v1 = r.uv_hi, v2 = r.origem === 'previsao' ? r.uv_ceu_aberto : r.uv_nub_hi;
      [['a', v1, 'var(--c-uv)'], ['b', v2, 'var(--c-uv2)']].forEach(([kk, v, c]) => {
        if (v == null) return;
        const al = kk === 'a' && temAlerta(r, 'uv');
        g.append('rect').attr('x', f.x(r.id) + sub(kk)).attr('width', sub.bandwidth()).attr('y', f.y(v)).attr('height', f.y(0) - f.y(v)).attr('rx', 3).attr('fill', c)
          .attr('stroke', al ? 'var(--red)' : null).attr('stroke-width', al ? 2.5 : null);
      });
      if (temAlerta(r, 'uv') && !f.narrow) g.append('text').attr('class', 'warn').attr('text-anchor', 'middle')
        .attr('x', f.x(r.id) + f.x.bandwidth() / 2).attr('y', f.y(r.uv_hi) - 6).text('⚠');
    });
    f.svg.append('line').attr('x1', f.m.l).attr('x2', f.W - f.m.r).attr('y1', f.y(11)).attr('y2', f.y(11)).attr('stroke', 'var(--red)').attr('stroke-dasharray', '5 4').attr('stroke-width', 1.5);
    const lb = f.svg.append('text').attr('x', f.m.l + 4).attr('y', f.y(16) + 4).attr('fill', 'var(--red)').text('— — UV 11+ = extremo');
    hits(f, rows, (r) => [r.dia, r.origem === 'previsao'
      ? [`UV previsto (com nuvens): ${fmt(r.uv_hi, 1)}`, `UV com céu aberto: ${fmt(r.uv_ceu_aberto, 1)}`].concat(temAlerta(r, 'uv') ? ['⚠ Alerta de UV extremo'] : [])
      : [`Céu aberto: UV ${faixa(r.uv_lo, r.uv_hi)}`, `Nublado: UV ${faixa(r.uv_nub_lo, r.uv_nub_hi)}`]]);
  }

  function chartUR(el, rows) {
    const f = frame(el, rows, 0, 100);
    const sub = d3.scaleBand().domain(['t', 'm']).range([0, f.x.bandwidth()]).padding(0.12);
    const g = f.svg.append('g');
    rows.forEach((r) => {
      [['t', r.ur_tarde_lo, r.ur_tarde_hi, 'var(--c-ur-t)'], ['m', r.ur_madr_lo, r.ur_madr_hi, 'var(--c-ur-m)']].forEach(([kk, a, b, c]) => {
        if (a == null) return;
        g.append('rect').attr('x', f.x(r.id) + sub(kk)).attr('width', sub.bandwidth()).attr('y', f.y(b)).attr('height', f.y(0) - f.y(b)).attr('rx', 3).attr('fill', c).attr('opacity', 0.35);
        g.append('rect').attr('x', f.x(r.id) + sub(kk)).attr('width', sub.bandwidth()).attr('y', f.y(a)).attr('height', f.y(0) - f.y(a)).attr('rx', 3).attr('fill', c);
      });
    });
    hits(f, rows, (r) => [r.dia, [`Tarde: ${faixa(r.ur_tarde_lo, r.ur_tarde_hi)}%`, `Madrugada: ${faixa(r.ur_madr_lo, r.ur_madr_hi)}%`]]);
  }

  function chartVento(el, rows) {
    el.replaceChildren();
    const W = Math.max(280, el.clientWidth || 600), H = 150, m = { l: 10, r: 10, t: 60, b: 20 };
    const x = d3.scaleLinear().domain([0, 120]).range([m.l, W - m.r]);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H);
    const y0 = m.t, bh = 28;
    CLIMA.vento_escala.forEach((c) => {
      const a = c.de_kmh, b = Math.min(c.ate_kmh, 120);
      svg.append('rect').attr('x', x(a)).attr('width', Math.max(1, x(b) - x(a))).attr('y', y0).attr('height', bh).attr('fill', c.cor)
        .on('pointerenter pointermove', (ev) => tipShow(ev, `${c.classe} · Beaufort ${c.beaufort}`, [c.faixa, c.efeito]))
        .on('pointerleave', tipHide);
      if (x(b) - x(a) > 54) svg.append('text').attr('x', (x(a) + x(b)) / 2).attr('y', y0 + bh + 16).attr('text-anchor', 'middle').text(c.classe);
    });
    [0, 20, 39, 62, 89, 120].forEach((v) => svg.append('text').attr('x', x(v)).attr('y', y0 + bh + 32).attr('text-anchor', v === 0 ? 'start' : v === 120 ? 'end' : 'middle').text(v === 120 ? '120+' : v));
    const v = [d3.min(rows, (r) => r.vento_lo), d3.max(rows, (r) => r.vento_hi)];
    const g = [d3.min(rows, (r) => r.raj_lo), d3.max(rows, (r) => r.raj_hi)];
    [[v, 'Vento médio', 'var(--teal-900)', 14], [g, 'Rajadas', 'var(--red)', 38]].forEach(([s, nome, cor, dy]) => {
      if (s[0] == null) return;
      const yy = y0 - dy;
      svg.append('line').attr('x1', x(s[0])).attr('x2', x(Math.max(s[1], s[0] + 0.8))).attr('y1', yy).attr('y2', yy).attr('stroke', cor).attr('stroke-width', 7).attr('stroke-linecap', 'round');
      [s[0], s[1]].forEach((p) => svg.append('line').attr('x1', x(p)).attr('x2', x(p)).attr('y1', yy).attr('y2', y0).attr('stroke', cor).attr('stroke-dasharray', '2 2'));
      const txt = `${nome}: ${faixa(s[0], s[1])} km/h · ${classeFaixa(s[0], s[1])}`;
      const t = svg.append('text').attr('class', 'lab').attr('y', yy + 4).text(txt);
      const tw = t.node().getComputedTextLength();
      if (x(s[1]) + 10 + tw > W) t.attr('x', Math.max(2, x(s[0]) - 10 - tw)); else t.attr('x', x(s[1]) + 10);
    });
  }

  function desenharCenarios() {
    const box = $('#scen');
    box.replaceChildren();
    const labels = [['ceu', 'Céu'], ['tmax', 'Máxima'], ['chuva', 'Chuva'], ['ur', 'Umidade'], ['vento', 'Vento'], ['uv', 'UV']];
    CLIMA.cenarios.forEach((c, i) => {
      const card = document.createElement('div'); card.className = 'card'; card.style.setProperty('--sc', i ? '#5b6fd6' : 'var(--c-max)');
      const h = document.createElement('h3'); h.textContent = c.cenario; card.appendChild(h);
      const dl = document.createElement('dl');
      labels.forEach(([k, l]) => { const dt = document.createElement('dt'); dt.textContent = l; const dd = document.createElement('dd'); dd.textContent = c[k]; dl.append(dt, dd); });
      card.appendChild(dl); box.appendChild(card);
    });
  }

  function desenharHistorico() {
    const el = $('#hist');
    el.replaceChildren();
    const rows = CLIMA.janeiros.map((r) => ({ ano: String(r.ano), mm: +r.mm }));
    const normal = +CLIMA.normais.find((n) => n.id === 'chuva').valor;
    const W = Math.max(280, el.clientWidth || 600), H = 270, m = { t: 16, r: 10, b: 28, l: 40 };
    const x = d3.scaleBand().domain(rows.map((r) => r.ano)).range([m.l, W - m.r]).padding(0.2);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.mm) * 1.08]).nice().range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r))).call((g) => g.select('.domain').remove());
    const narrow = W < 480;
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues(rows.map((r) => r.ano).filter((_, i) => !narrow || i % 2 === 0)).tickFormat((a) => (narrow ? "'" + a.slice(2) : a)).tickSizeOuter(0)).call((g) => g.selectAll('line').remove());
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.ano)).attr('width', x.bandwidth()).attr('y', (r) => y(r.mm)).attr('height', (r) => y(0) - y(r.mm)).attr('rx', 3)
      .attr('fill', (r) => (r.mm >= normal ? 'var(--teal-700)' : 'var(--teal-300)'))
      .on('pointerenter pointermove', (ev, r) => tipShow(ev, `Janeiro de ${r.ano}`, [`${fmt(r.mm, 1)} mm`, r.mm >= normal ? 'acima da normal' : 'abaixo da normal']))
      .on('pointerleave', tipHide);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(normal)).attr('y2', y(normal)).attr('stroke', 'var(--red)').attr('stroke-dasharray', '6 4').attr('stroke-width', 1.5);
    svg.append('text').attr('x', W - m.r).attr('y', y(normal) - 6).attr('text-anchor', 'end').attr('fill', 'var(--red)').text(`normal ${fmt(normal, 1)} mm`);
  }

  function desenharTabela() {
    const tb = $('#tabela tbody');
    tb.replaceChildren();
    DADOS.dias.forEach((r) => {
      const tr = document.createElement('tr');
      const cel = (v) => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); return td; };
      cel(r.edicao); cel(r.dia + (r.programacao ? ' ★' : ''));
      const t = cel(''); const s = document.createElement('span'); s.className = 'tag ' + r.origem; s.textContent = r.origem === 'previsao' ? 'modelo' : 'estimativa'; t.appendChild(s);
      const marca = (td, tipo) => { if (temAlerta(r, tipo)) { td.className = 'over'; td.title = 'Alerta: ' + ALERTA[tipo].nome; } };
      cel(faixa(r.tmax_lo, r.tmax_hi)); cel(faixa(r.tmin_lo, r.tmin_hi)); cel(faixa(r.chuva_lo, r.chuva_hi)); marca(cel(r.chuva_mm == null ? '—' : fmt(r.chuva_mm, 1)), 'chuva');
      cel(faixa(r.ur_tarde_lo, r.ur_tarde_hi)); cel(faixa(r.ur_madr_lo, r.ur_madr_hi)); cel(faixa(r.vento_lo, r.vento_hi)); marca(cel(faixa(r.raj_lo, r.raj_hi)), 'rajada'); marca(cel(faixa(r.uv_lo, r.uv_hi, 1)), 'uv');
      tb.appendChild(tr);
    });
  }

  // ---------- interação ----------
  function abrir(ed, foco) {
    $$('.tab[data-ed]').forEach((t) => {
      const on = t.dataset.ed === ed;
      t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
      if (on && foco) t.focus();
    });
    history.replaceState(null, '', '#ed-' + ed);
    if (CLIMA) desenharEdicao($('#ed-' + ed));
  }
  $$('.tab[data-ed]').forEach((t, i, all) => {
    t.addEventListener('click', () => abrir(t.dataset.ed));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      abrir(n.dataset.ed, true);
    });
  });
  if (location.hash === '#ed-omega') abrir('omega');

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => CLIMA && desenharTudo(), 150); });
  const soChecklist = () => document.documentElement.classList.contains('imprimir-checklist');
  window.addEventListener('beforeprint', () => {
    preencherImpressao();
    if (soChecklist() || !CLIMA) return;
    $$('section.ed').forEach((s) => { s.hidden = false; desenharEdicao(s); });
  });
  window.addEventListener('afterprint', () => {
    if (soChecklist()) { document.documentElement.classList.remove('imprimir-checklist'); return; }
    abrir(($('.tab[aria-selected="true"]') || {}).dataset?.ed || 'alpha');
  });

  // checklist salvo no aparelho, por item (data-id)
  const KEY = 'campori-clima-checklist-v2';
  const KEY_V1 = 'campori-clima-checklist'; // versão antiga: lista de true/false na ordem original
  const ORDEM_V1 = ['cantil', 'reidratacao', 'protetor', 'chapeu', 'oculos', 'camisetas', 'manga', 'capa', 'toalha', 'muda',
    'agasalho', 'meias', 'talco', 'repelente', 'lanterna', 'carregador', 'apito', 'lona', 'sacos', 'colirio'];
  const boxes = $$('#check input[type="checkbox"]');
  function lerMarcas() {
    try {
      const v2 = localStorage.getItem(KEY);
      if (v2) return JSON.parse(v2) || {};
      const v1 = JSON.parse(localStorage.getItem(KEY_V1) || '[]');
      const m = {}; ORDEM_V1.forEach((id, i) => { if (v1[i]) m[id] = true; });
      return m;
    } catch (e) { return {}; }
  }
  const marcas = lerMarcas();
  boxes.forEach((b) => { b.checked = !!marcas[b.dataset.id]; });
  const contar = () => {
    const n = boxes.filter((b) => b.checked).length;
    $('#ck-cont').textContent = `${n} de ${boxes.length} itens separados.`;
    return n;
  };
  const salvar = () => {
    const m = {}; boxes.forEach((b) => { if (b.checked) m[b.dataset.id] = true; });
    try { localStorage.setItem(KEY, JSON.stringify(m)); localStorage.removeItem(KEY_V1); } catch (e) {}
    contar();
  };
  contar();
  boxes.forEach((b) => b.addEventListener('change', salvar));
  $('#btn-clear').addEventListener('click', () => { boxes.forEach((b) => { b.checked = false; }); salvar(); });

  // cabeçalho e rodapé que só aparecem no papel
  function preencherImpressao() {
    const n = contar();
    const hoje = new Date().toLocaleDateString('pt-BR');
    $('#ck-meta').textContent = `${n} de ${boxes.length} itens marcados · impresso em ${hoje}`;
    $('#ck-url').textContent = location.host + location.pathname.replace(/index\.html$/, '');
  }
  // Imprimir: só o checklist, com as marcações atuais, em uma página
  $('#btn-print').addEventListener('click', () => {
    document.documentElement.classList.add('imprimir-checklist');
    preencherImpressao();
    window.print();
  });
  $('#btn-share').addEventListener('click', async () => {
    const data = { title: document.title, text: 'Guia do clima e da proteção para o VI Campori DSA 2027', url: location.href.split('#')[0] };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); $('#btn-share').textContent = 'Link copiado!'; } } catch (e) {}
  });

  // sem internet / de volta: atualiza o aviso do topo
  window.addEventListener('offline', () => DADOS && desenharStatus());
  window.addEventListener('online', () => { if (DADOS) { desenharStatus(); atualizarAoVivo(); } });

  // funciona sem internet: registra o service worker e guarda o que esta visita já carregou
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
        .then((reg) => document.fonts.ready.then(() => new Promise((ok) => setTimeout(ok, 1500))).then(() => reg)) // fontes chegam depois do load
        .then((reg) => {
        const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.includes('open-meteo'));
        (reg.active || navigator.serviceWorker.controller)?.postMessage({ tipo: 'guardar', urls });
      }).catch(() => {});
    });
  }

  carregar().catch((e) => { $('#status-main').textContent = 'Não foi possível carregar os dados.'; console.error(e); });
})();
