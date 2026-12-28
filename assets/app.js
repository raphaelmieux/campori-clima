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
  // data de hoje no horário de Brasília (AAAA-MM-DD)
  // datas e horas sempre no horário de Brasília, seja qual for o fuso do aparelho
  const BRT = { timeZone: 'America/Sao_Paulo' };
  const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const difDias = (iso) => Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(hojeISO() + 'T12:00:00Z')) / 864e5);
  // selo de confiança da previsão de modelo: quanto mais longe o dia, menos confiável
  function confianca(r) {
    if (r.origem !== 'previsao') return null;
    const d = difDias(r.data);
    if (d < 0) return { nivel: 'passou', txt: 'dia que já passou' };
    if (d <= 3) return { nivel: 'alta', txt: 'confiança alta' };
    if (d <= 7) return { nivel: 'media', txt: 'confiança média' };
    return { nivel: 'baixa', txt: 'confiança baixa' };
  }

  // ---------- dados ----------
  async function carregar() {
    const [c, p] = await Promise.all([
      fetch('data/climatologia.json' + bust()).then((r) => r.json()),
      fetch('data/previsao.json' + bust()).then((r) => r.json()).catch(() => null)
    ]);
    CLIMA = c;
    DADOS = p || { gerado_em: null, dias: montarClimatologia() };
    // JSON de versões antigas: só sens_hi; a faixa vira um valor só
    DADOS.dias.forEach((d) => { if (d.sens_lo == null && d.sens_hi != null) d.sens_lo = d.sens_hi; });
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
    const out = [['rajada', linha.raj_hi, lim.rajada_kmh], ['uv', linha.uv_hi, lim.uv], ['chuva', linha.chuva_mm, lim.chuva_mm], ['calor', linha.sens_hi, lim.sensacao_c]]
      .filter(([, v, l]) => v != null && l != null && v > l)
      .map(([tipo, valor, limite]) => ({ tipo, valor, limite }));
    // trovoada: código de tempo da OMM a partir do limite (95; 96 e 99 com granizo)
    if (linha.codigo != null && lim.trovoada_codigo != null && linha.codigo >= lim.trovoada_codigo)
      out.push({ tipo: 'trovoada', valor: linha.codigo, limite: lim.trovoada_codigo });
    return out;
  }
  const ALERTA = {
    rajada: { chave: 'rajada_kmh', icone: '19a', nome: 'Rajadas fortes', valor: (v) => `até ${fmt(v)}\u00a0km/h`, lim: (l) => `acima de ${fmt(l)}\u00a0km/h`,
      dica: 'Prenda lonas, varais e sobretetos, recolha objetos soltos e fique longe de árvores e estruturas que podem cair.' },
    uv: { chave: 'uv', icone: '19b', nome: 'UV extremo', valor: (v) => `índice ${fmt(v, 1)}`, lim: (l) => `acima de ${fmt(l)}`,
      dica: 'Fique na sombra das 10h às 16h, passe protetor solar a cada 2 horas e use chapéu, óculos e manga longa leve.' },
    chuva: { chave: 'chuva_mm', icone: '19c', nome: 'Chuva forte', valor: (v) => `${fmt(v, 1)}\u00a0mm`, lim: (l) => `acima de ${fmt(l)}\u00a0mm`,
      dica: 'Deixe a barraca em lugar alto, roupas em sacos estanques e a capa de chuva à mão. Ao ouvir trovão, vá para o abrigo.' },
    calor: { chave: 'sensacao_c', icone: '6', nome: 'Calor perigoso', valor: (v) => `sensação de ${fmt(v)}\u00a0°C`, lim: (l) => `sensação acima de ${fmt(l)}\u00a0°C`,
      dica: 'Beba água antes da sede, troque atividades puxadas para o começo da manhã ou o fim da tarde e faça pausas na sombra. Tontura, enjoo ou dor de cabeça: chame a equipe de saúde.' },
    trovoada: { chave: 'trovoada_codigo', icone: '9', nome: 'Trovoada', valor: (v) => (v >= 96 ? 'com chance de granizo' : 'raios previstos'), lim: () => 'previsão de raios',
      dica: 'Combine com o grupo onde se abrigar antes de a tarde começar. Ao ouvir trovão, saia de áreas abertas, longe de árvores isoladas, tendas e estruturas de metal, e espere 30 minutos após o último trovão.' }
  };
  const TIPOS_ALERTA = ['calor', 'uv', 'trovoada', 'chuva', 'rajada'];
  const temAlerta = (r, tipo) => (r.alertas || []).some((a) => a.tipo === tipo);

  async function atualizarAoVivo() {
    const { lat, lon } = CLIMA.local;
    const q = new URLSearchParams({
      latitude: lat, longitude: lon, timezone: 'America/Sao_Paulo', forecast_days: 16, wind_speed_unit: 'kmh',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,uv_index_max,uv_index_clear_sky_max,apparent_temperature_max,weather_code',
      hourly: 'relative_humidity_2m,wind_speed_10m,temperature_2m,uv_index,precipitation_probability,precipitation,wind_gusts_10m,apparent_temperature'
    });
    // mesmos dias passados que o script pede (dias do evento já vividos, até 16)
    const inicio = CLIMA.edicoes.map((e) => e.inicio).sort()[0];
    const passados = Math.max(0, Math.min(16, -difDias(inicio)));
    if (passados) q.set('past_days', passados);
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
      DADOS.horario = DADOS.horario || {};
      DADOS.dias = DADOS.dias.map((linha) => {
        const p = prev[linha.data];
        if (!p || p.tmax == null) return linha;
        mudou++;
        if (p.horas.t.some((x) => x != null)) DADOS.horario[linha.data] = p.horas;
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
        uv: d.uv_index_max?.[i], uv_ceu_aberto: d.uv_index_clear_sky_max?.[i],
        sens: d.apparent_temperature_max?.[i], codigo: d.weather_code?.[i], ur: [], vento: [],
        horas: { t: Array(24).fill(null), uv: Array(24).fill(null), p: Array(24).fill(null), mm: Array(24).fill(null), v: Array(24).fill(null), r: Array(24).fill(null), s: Array(24).fill(null) }
      };
    });
    (h.time || []).forEach((t, i) => {
      const dia = t.slice(0, 10), hora = +t.slice(11, 13);
      if (!out[dia]) return;
      const ur = h.relative_humidity_2m?.[i], vt = h.wind_speed_10m?.[i];
      if (ur != null) out[dia].ur.push([hora, ur]);
      if (vt != null && hora >= 8 && hora <= 20) out[dia].vento.push(vt);
      const r = (x, n = 0) => (x == null ? null : n ? Math.round(x * 10 ** n) / 10 ** n : Math.round(x));
      out[dia].horas.t[hora] = r(h.temperature_2m?.[i]);
      out[dia].horas.uv[hora] = r(h.uv_index?.[i], 1);
      out[dia].horas.p[hora] = r(h.precipitation_probability?.[i]);
      out[dia].horas.mm[hora] = r(h.precipitation?.[i], 1);
      out[dia].horas.v[hora] = r(vt);
      out[dia].horas.r[hora] = r(h.wind_gusts_10m?.[i]);
      out[dia].horas.s[hora] = r(h.apparent_temperature?.[i]);
    });
    return out;
  }

  // máxima diária coerente com as horas: mesma regra de tmax_coerente no script
  const TMAX_FOLGA = 2;
  function tmaxCoerente(p) {
    const t = p.horas.t.filter((x) => x != null);
    if (p.tmax == null || t.length < 20) return p.tmax;
    const m = Math.max(...t);
    return p.tmax - m > TMAX_FOLGA ? m : p.tmax;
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
      tmax_lo: r(tmaxCoerente(p)), tmax_hi: r(tmaxCoerente(p)), tmin_lo: r(p.tmin), tmin_hi: r(p.tmin),
      chuva_lo: r(p.chuva_prob), chuva_hi: r(p.chuva_prob), chuva_mm: r(p.chuva_mm, 1),
      ur_tarde_lo: tMin.length ? r(Math.min(...tMin)) : null, ur_tarde_hi: tMin.length ? r(Math.min(...tMin)) : null,
      ur_madr_lo: mMax.length ? r(Math.max(...mMax)) : null, ur_madr_hi: mMax.length ? r(Math.max(...mMax)) : null,
      vento_lo: r(vento), vento_hi: r(vento), raj_lo: r(p.rajada), raj_hi: r(p.rajada),
      uv_lo: r(p.uv, 1), uv_hi: r(p.uv, 1), uv_nub_lo: null, uv_nub_hi: null, uv_ceu_aberto: r(p.uv_ceu_aberto, 1),
      sens_lo: r(p.sens), sens_hi: r(p.sens), codigo: p.codigo == null ? null : Math.round(p.codigo)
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
    desenharComparacao();
    desenharInmet();
    $('#metodo-txt').textContent = CLIMA.estimativa_metodo;
  }

  // ---------- avisos oficiais do INMET para Barretos (lista filtrada pela rotina) ----------
  const PORTAL_INMET = 'https://avisos.inmet.gov.br/';
  // agora em Brasília no formato dos avisos: "AAAA-MM-DD HH:MM"
  const agoraSP = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);
  const quandoAviso = (x) => (x ? `${+x.slice(8, 10)}/${+x.slice(5, 7)} às ${x.slice(11, 13).replace(/^0/, '')}h${x.slice(14, 16)}` : '');
  const avisosAtivos = () => {
    const l = DADOS.avisos_inmet && DADOS.avisos_inmet.lista;
    return Array.isArray(l) ? l.filter((a) => !a.fim || a.fim >= agoraSP()) : null;
  };
  function desenharInmet() {
    const av = DADOS.avisos_inmet || {}, lista = avisosAtivos();
    const txt = $('#inmet-txt'), ul = $('#inmet-lista'), btn = $('#inmet-btn'), card = $('#inmet');
    const mun = av.municipio || 'Barretos (SP)';
    const consulta = av.consultado_em ? new Date(av.consultado_em).toLocaleString('pt-BR', { ...BRT, dateStyle: 'short', timeStyle: 'short' }) : null;
    ul.replaceChildren();
    ul.hidden = !(lista && lista.length);
    card.classList.toggle('ativo', !!(lista && lista.length));
    btn.href = PORTAL_INMET;
    if (!lista) {
      txt.textContent = 'Mapa oficial dos avisos de tempestade, chuva forte e calor em vigor no Brasil.';
      btn.textContent = 'Abrir avisos do INMET';
      return;
    }
    if (!lista.length) {
      txt.textContent = `Nenhum aviso do INMET em vigor para ${mun}${consulta ? ` na consulta de ${consulta}` : ''}.`;
      btn.textContent = 'Ver o mapa de avisos do INMET';
      return;
    }
    txt.textContent = `${lista.length === 1 ? 'Aviso' : lista.length + ' avisos'} do INMET em vigor para ${mun}${consulta ? ` (consulta de ${consulta})` : ''}:`;
    lista.forEach((a) => {
      const li = el('li', 'inmet-av'), cab = el('span', 'inmet-cab');
      const bola = el('i', 'inmet-cor'); bola.style.background = a.cor || 'var(--gold)';
      cab.append(bola, el('b', null, a.evento || 'Aviso'), ` · ${a.severidade || ''}`);
      li.append(cab, el('small', null, `De ${quandoAviso(a.inicio)} até ${quandoAviso(a.fim)}`));
      if (a.riscos) li.appendChild(el('span', 'inmet-risco', a.riscos));
      const link = Object.assign(el('a', 'inmet-link', 'Ver este aviso no INMET'), { href: a.link || PORTAL_INMET, target: '_blank', rel: 'noopener' });
      li.appendChild(link);
      ul.appendChild(li);
    });
    btn.textContent = 'Mapa de todos os avisos';
  }

  function desenharStatus() {
    const n = DADOS.dias.filter((d) => d.origem === 'previsao').length;
    const quando = ORIGEM_AO_VIVO || (DADOS.gerado_em ? new Date(DADOS.gerado_em) : null);
    const q = quando ? quando.toLocaleString('pt-BR', { ...BRT, dateStyle: 'short', timeStyle: 'short' }) : '—';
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
    const ofic = avisosAtivos();
    const chamada = $('#status-inmet');
    chamada.hidden = !(ofic && ofic.length);
    if (ofic && ofic.length) chamada.textContent = `⚠ INMET: ${ofic.length === 1 ? ofic[0].evento + ' em vigor' : ofic.length + ' avisos em vigor'} para Barretos. Ver aviso oficial`;
    // faixa do topo: explica as duas origens só enquanto ainda houver dia estimado
    const est = DADOS.dias.some((d) => d.origem !== 'previsao');
    $('#ribbon').hidden = !est;
    if (est && n > 0) $('#ribbon-txt').innerHTML = 'Dias com <b>previsão de modelo</b> (traço verde sob os gráficos) vêm dos modelos numéricos e são atualizados várias vezes por dia. '
      + 'Os outros mostram a <b>estimativa climatológica</b> (traço dourado): média histórica ajustada ao prognóstico oficial de verão.';
  }

  // dias com alerta de hoje em diante, agrupados por data (11/1 está nas duas edições)
  function diasComAlerta(rows) {
    const porData = new Map(), hoje = hojeISO();
    rows.filter((r) => r.alertas && r.alertas.length && r.data >= hoje).forEach((r) => {
      const d = porData.get(r.data) || { data: r.data, dia: r.dia, edicoes: [], alertas: r.alertas };
      if (!d.edicoes.includes(r.edicao)) d.edicoes.push(r.edicao);
      porData.set(r.data, d);
    });
    return [...porData.values()].sort((a, b) => a.data.localeCompare(b.data));
  }
  // ícones de alerta: assets/icones/19a (rajada), 19b (UV), 19c (chuva), 6 (calor), 9 (trovoada); sufixo m = versão mini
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
    const tipos = TIPOS_ALERTA.filter((t) => dias.some((d) => d.alertas.some((a) => a.tipo === t)));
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
    k('chuva-nota').textContent = np ? `modelo: ${fmt(mm, 0)}\u00a0mm previstos nos dias com previsão` : `normal no período: ~${fmt(nm.valor * rows.length / 31)}\u00a0mm (tende a ficar acima)`;
    k('sens').innerHTML = ''; k('sens').append(mx('sens_hi') == null ? '—' : `${faixa(mn('sens_lo') ?? mn('sens_hi'), mx('sens_hi'))}`); k('sens').appendChild(Object.assign(document.createElement('small'), { textContent: ' °C' }));
    const ns = nivelSens(mx('sens_hi'));
    k('sens-nota').textContent = `${ns ? ns.nome[0].toUpperCase() + ns.nome.slice(1) : ''}${np ? '' : ' (estimada pelo índice de calor)'}: com o ar úmido o corpo sente mais que o termômetro`;
    k('sens').closest('.kpi').dataset.nivel = ns ? ns.cls : '';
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
      desenharDiaADia(sec, rows);
    }
  }

  // tooltip
  const tipEl = () => $('#tip');
  function tipShow(ev, titulo, linhas, origem) {
    const tip = tipEl();
    tip.replaceChildren();
    const b = document.createElement('b'); b.textContent = titulo; tip.appendChild(b);
    linhas.forEach((l) => { const d = document.createElement('div'); d.textContent = l; tip.appendChild(d); });
    if (origem) {
      const o = document.createElement('div'); o.className = 'o';
      const c = confianca(origem);
      o.textContent = origem.origem === 'previsao' ? 'Previsão de modelo' + (c ? ' · ' + c.txt : '') : 'Estimativa climatológica';
      tip.appendChild(o);
    }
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
      .on('pointerenter pointermove', (ev, r) => { const [t, l] = fn(r); tipShow(ev, t, l, r); }).on('pointerleave', tipHide);
  }

  function chartTemp(el, rows) {
    const temSens = rows.every((r) => r.sens_hi != null);
    const topo = d3.max(rows, (r) => Math.max(r.tmax_hi, temSens ? r.sens_hi : -Infinity));
    const f = frame(el, rows, Math.floor(d3.min(rows, (r) => r.tmin_lo) - 3), Math.ceil(topo + 3), { pad: 0 });
    const cx = (r) => f.x(r.id) + f.x.bandwidth() / 2;
    // sensação por cima da máxima: rótulo da sensação acima do ponto e o da máxima abaixo
    const series = [['tmax', 'var(--c-max)'], ['tmin', 'var(--c-min)']].concat(temSens ? [['sens', 'var(--c-sens)']] : []);
    series.forEach(([k, cor]) => {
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
        .attr('x', cx).attr('y', (r) => (k === 'tmax' && temSens ? f.y(r.tmax_lo) + 17 : f.y(r[k + '_hi']) - 7)).attr('fill', k === 'sens' ? 'var(--c-sens)' : null)
        .text((r) => faixa(r[k + '_lo'], r[k + '_hi']) + '°');
    });
    hits(f, rows, (r) => [r.dia + (r.programacao ? ' · programação' : ''), [`Máxima: ${faixa(r.tmax_lo, r.tmax_hi)}\u00a0°C`, `Mínima: ${faixa(r.tmin_lo, r.tmin_hi)}\u00a0°C`]
      .concat(r.sens_hi != null ? [`Sensação térmica máxima: ${faixa(r.sens_lo ?? r.sens_hi, r.sens_hi)}\u00a0°C${r.origem === 'previsao' ? '' : ' (estimada)'}`] : [])
      .concat(temAlerta(r, 'calor') ? ['⚠ Alerta de calor perigoso'] : [])]);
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
          .attr('class', temAlerta(r, 'chuva') ? 'warn' : null).text(`${temAlerta(r, 'chuva') ? '⚠ ' : ''}${fmt(r.chuva_mm, 1)}\u00a0mm`);
      }
    });
    hits(f, rows, (r) => [r.dia, [`Chance de chuva: ${faixa(r.chuva_lo, r.chuva_hi)}%`, r.chuva_mm != null ? `Volume previsto: ${fmt(r.chuva_mm, 1)}\u00a0mm` : 'Mais comum à tarde e à noite']
      .concat(temAlerta(r, 'chuva') ? ['⚠ Alerta de chuva forte'] : [])
      .concat(temAlerta(r, 'trovoada') ? ['⚠ Trovoada prevista' + (r.codigo >= 96 ? ', com chance de granizo' : '')] : [])]);
  }

  function chartUV(el, rows) {
    const f = frame(el, rows, 0, 16, { ticks: 4 });
    const sub = d3.scaleBand().domain(['a', 'b']).range([0, f.x.bandwidth()]).padding(0.12);
    const g = f.svg.append('g');
    rows.forEach((r) => {
      // escuro = céu aberto (o máximo possível), claro = com nuvens: o mesmo sentido em todos os dias
      const v1 = r.origem === 'previsao' ? r.uv_ceu_aberto ?? r.uv_hi : r.uv_hi, v2 = r.origem === 'previsao' ? r.uv_hi : r.uv_nub_hi;
      [['a', v1, 'var(--c-uv)'], ['b', v2, 'var(--c-uv2)']].forEach(([kk, v, c]) => {
        if (v == null) return;
        const al = kk === (r.origem === 'previsao' ? 'b' : 'a') && temAlerta(r, 'uv'); // o alerta vale para o UV previsto
        g.append('rect').attr('x', f.x(r.id) + sub(kk)).attr('width', sub.bandwidth()).attr('y', f.y(v)).attr('height', f.y(0) - f.y(v)).attr('rx', 3).attr('fill', c)
          .attr('stroke', al ? 'var(--red)' : null).attr('stroke-width', al ? 2.5 : null);
      });
      if (temAlerta(r, 'uv') && !f.narrow) g.append('text').attr('class', 'warn').attr('text-anchor', 'middle')
        .attr('x', f.x(r.id) + f.x.bandwidth() / 2).attr('y', f.y(Math.max(v1 ?? 0, v2 ?? 0)) - 6).text('⚠');
    });
    f.svg.append('line').attr('x1', f.m.l).attr('x2', f.W - f.m.r).attr('y1', f.y(11)).attr('y2', f.y(11)).attr('stroke', 'var(--red)').attr('stroke-dasharray', '5 4').attr('stroke-width', 1.5);
    const lb = f.svg.append('text').attr('x', f.m.l + 4).attr('y', f.y(16) + 4).attr('fill', 'var(--red)').text('— — UV 11+ = extremo');
    hits(f, rows, (r) => [r.dia, r.origem === 'previsao'
      ? [`UV com céu aberto: ${fmt(r.uv_ceu_aberto, 1)}`, `UV previsto (com as nuvens): ${fmt(r.uv_hi, 1)}`].concat(temAlerta(r, 'uv') ? ['⚠ Alerta de UV extremo'] : [])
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

  // vento dia a dia sobre as faixas da escala de Beaufort: rajada máxima em barra, vento médio (8h–20h) em ponto
  function chartVento(el, rows) {
    const topoV = Math.max(70, Math.ceil((d3.max(rows, (r) => r.raj_hi) ?? 0) / 10) * 10 + 10);
    const f = frame(el, rows, 0, topoV, { h: 250, ticks: 4 });
    const faixas = f.svg.insert('g', '.grid');
    const nomes = [];
    CLIMA.vento_escala.filter((c) => c.de_kmh < topoV).forEach((c) => {
      const a = f.y(Math.min(c.ate_kmh, topoV)), b = f.y(c.de_kmh);
      faixas.append('rect').attr('x', f.m.l).attr('width', f.W - f.m.l - f.m.r).attr('y', a).attr('height', b - a).attr('fill', c.cor).attr('opacity', 0.18);
      if (b - a > 16) nomes.push([b - 5, c.classe]);
    });
    const cx = (r) => f.x(r.id) + f.x.bandwidth() / 2, bw = Math.min(f.x.bandwidth() * 0.55, 26);
    rows.forEach((r) => {
      if (r.raj_hi == null) return;
      const est = r.origem !== 'previsao', lo = est ? r.raj_lo : 0;
      f.svg.append('rect').attr('x', cx(r) - bw / 2).attr('width', bw).attr('y', f.y(r.raj_hi)).attr('height', f.y(lo) - f.y(r.raj_hi)).attr('rx', 3)
        .attr('fill', 'var(--c-vento)').attr('opacity', est ? 0.35 : 1)
        .attr('stroke', temAlerta(r, 'rajada') ? 'var(--red)' : null).attr('stroke-width', 2.5);
      if (!est && !f.narrow) f.svg.append('text').attr('class', 'lab').attr('x', cx(r)).attr('y', f.y(r.raj_hi) - 5).attr('text-anchor', 'middle').text(fmt(r.raj_hi));
      if (r.vento_hi != null) {
        const vm = (r.vento_lo + r.vento_hi) / 2;
        f.svg.append('circle').attr('cx', cx(r)).attr('cy', f.y(vm)).attr('r', 4.5).attr('fill', est ? '#fff' : 'var(--teal-900)')
          .attr('stroke', 'var(--teal-900)').attr('stroke-width', 2);
      }
    });
    // nomes das faixas por cima das barras, com contorno claro para ler mesmo sobre elas
    nomes.forEach(([yy, nome]) => f.svg.append('text').attr('class', 'bft').attr('x', f.W - f.m.r - 4).attr('y', yy).attr('text-anchor', 'end').text(nome));
    hits(f, rows, (r) => [r.dia, [
      `Vento médio (8h–20h): ${faixa(r.vento_lo, r.vento_hi)}\u00a0km/h · ${r.vento_classe || ''}`,
      `Rajadas: ${faixa(r.raj_lo, r.raj_hi)}\u00a0km/h · ${r.rajada_classe || ''}`,
      r.origem === 'previsao' ? 'Previsão de modelo' : 'Estimativa climatológica'
    ].concat(temAlerta(r, 'rajada') ? ['⚠ Alerta de rajadas fortes'] : [])]);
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
      .on('pointerenter pointermove', (ev, r) => tipShow(ev, `Janeiro de ${r.ano}`, [`${fmt(r.mm, 1)}\u00a0mm`, r.mm >= normal ? 'acima da normal' : 'abaixo da normal']))
      .on('pointerleave', tipHide);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(normal)).attr('y2', y(normal)).attr('stroke', 'var(--red)').attr('stroke-dasharray', '6 4').attr('stroke-width', 1.5);
    svg.append('text').attr('x', W - m.r).attr('y', y(normal) - 6).attr('text-anchor', 'end').attr('fill', 'var(--red)').text(`normal ${fmt(normal, 1)}\u00a0mm`);
  }

  function desenharTabela() {
    const tb = $('#tabela tbody');
    tb.replaceChildren();
    DADOS.dias.forEach((r) => {
      const tr = document.createElement('tr');
      const cel = (v) => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); return td; };
      cel(r.edicao); cel(r.dia + (r.programacao ? ' ★' : ''));
      const t = cel(''); const s = document.createElement('span'); s.className = 'tag ' + r.origem; s.textContent = r.origem === 'previsao' ? 'modelo' : 'estimativa'; t.appendChild(s);
      const c = confianca(r);
      if (c) { const sl = document.createElement('span'); sl.className = 'conf ' + c.nivel; sl.textContent = c.nivel === 'passou' ? 'já passou' : c.nivel === 'media' ? 'média' : c.nivel; sl.title = c.txt; t.append(' ', sl); }
      const marca = (td, tipo) => { if (temAlerta(r, tipo)) { td.className = 'over'; td.title = 'Alerta: ' + ALERTA[tipo].nome; } };
      cel(faixa(r.tmax_lo, r.tmax_hi)); marca(cel(r.sens_hi == null ? '—' : fmt(r.sens_hi)), 'calor'); cel(faixa(r.tmin_lo, r.tmin_hi));
      marca(cel(faixa(r.chuva_lo, r.chuva_hi) + (temAlerta(r, 'trovoada') ? ' ⚡' : '')), 'trovoada'); marca(cel(r.chuva_mm == null ? '—' : fmt(r.chuva_mm, 1)), 'chuva');
      cel(faixa(r.ur_tarde_lo, r.ur_tarde_hi)); cel(faixa(r.ur_madr_lo, r.ur_madr_hi)); cel(faixa(r.vento_lo, r.vento_hi)); marca(cel(faixa(r.raj_lo, r.raj_hi)), 'rajada'); marca(cel(faixa(r.uv_lo, r.uv_hi, 1)), 'uv');
      tb.appendChild(tr);
    });
  }

  // ---------- hora a hora ----------
  // grupos de horas seguidas que cumprem ok(h): [[ini, fim], ...]
  function faixasDeHoras(hs, ok) {
    const out = []; let ini = null;
    hs.forEach((h, i) => {
      if (!ok(h)) return;
      if (ini == null) ini = h;
      if (i === hs.length - 1 || !ok(hs[i + 1])) { out.push([ini, h]); ini = null; }
    });
    return out;
  }
  const txtFaixas = (fx) => fx.map(([a, b]) => `${a}h–${b + 1}h`).join(', ');

  // ---------- "Dia a dia" de cada edição: carrossel com os dias que já têm previsão de modelo ----------
  // Dia que ainda vai acontecer: previsão hora a hora. Dia que já passou: "Como foi", em texto.
  // código de tempo da OMM → céu, em palavras simples
  const CEU = (c) => (c == null ? null : c <= 1 ? 'céu limpo' : c === 2 ? 'sol entre nuvens' : c === 3 ? 'céu encoberto'
    : c <= 48 ? 'nevoeiro' : c <= 57 ? 'garoa' : c <= 67 ? 'chuva' : c <= 79 ? 'chuva' : c <= 86 ? 'pancadas de chuva' : 'trovoada');
  const nivelUV = (v) => (v == null ? '' : v < 3 ? 'baixo' : v < 6 ? 'moderado' : v < 8 ? 'alto' : v < 11 ? 'muito alto' : 'extremo');
  const POSICAO = new Map(); // edição → dia visível, para não perder o lugar ao redesenhar
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function desenharDiaADia(sec, rows) {
    const box = sec.querySelector('[data-t="dias"]');
    const hz = DADOS.horario || {}, hoje = hojeISO();
    const dias = rows.filter((r) => r.origem === 'previsao' && (r.data < hoje || hz[r.data]));
    box.hidden = !dias.length;
    if (!dias.length) return;
    const ed = sec.dataset.ed;
    const chips = box.querySelector('.dias-chips'), trilho = box.querySelector('.dias-trilho');
    chips.replaceChildren(); trilho.replaceChildren();
    const nPass = dias.filter((r) => r.data < hoje).length, nPrev = dias.length - nPass;
    const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    box.querySelector('.dias-sub').textContent = [
      nPrev ? pl(nPrev, 'dia com previsão hora a hora', 'dias com previsão hora a hora') : null,
      nPass ? pl(nPass, 'dia que já passou, com o resumo de como foi', 'dias que já passaram, com o resumo de como foi') : null
    ].filter(Boolean).join(' · ') + '. Toque numa data ou deslize para o lado.';
    const graficos = [];
    dias.forEach((r) => {
      const passou = r.data < hoje, dd = difDias(r.data);
      const rot = dd === 0 ? 'Hoje' : dd === 1 ? 'Amanhã' : null;
      const c = el('button', 'dchip' + (passou ? ' passou' : '') + (r.alertas && r.alertas.length && !passou ? ' al' : ''));
      c.type = 'button'; c.dataset.data = r.data;
      c.append(el('b', null, r.curto), el('small', null, passou ? 'como foi' : rot || r.dia.split(' ')[0]));
      c.setAttribute('aria-label', `${r.dia}${passou ? ', já passou' : rot ? ', ' + rot.toLowerCase() : ''}${c.classList.contains('al') ? ', com alerta' : ''}`);
      chips.appendChild(c);
      const slide = el('article', 'card dia-slide ' + (passou ? 'relato' : 'previsto'));
      slide.dataset.data = r.data;
      const g = passou ? montarRelato(slide, r, hz[r.data]) : montarPrevisto(slide, r, hz[r.data], rot);
      if (g) graficos.push(g);
      trilho.appendChild(slide);
    });
    ligarCarrossel(box, ed);
    graficos.forEach((g) => chartHoras(...g)); // depois de tudo no trilho, com a largura final
    const guardado = POSICAO.get(ed);
    const alvo = dias.some((d) => d.data === guardado) ? guardado : (dias.find((d) => d.data >= hoje) || dias[dias.length - 1]).data;
    irPara(box, alvo, false);
  }

  // sensação térmica em faixas (o limite do alerta de calor vem da climatologia)
  function nivelSens(v) {
    const lim = (CLIMA.alertas && CLIMA.alertas.sensacao_c) || 39;
    if (v == null) return null;
    if (v >= lim) return { cls: 'perigo', nome: 'calor perigoso', dica: 'evite esforço ao sol e beba água sem esperar a sede' };
    if (v >= 32) return { cls: 'cuidado', nome: 'muito calor', dica: 'água, sombra e pausas nas atividades' };
    if (v >= 27) return { cls: 'atencao', nome: 'calor', dica: 'beba água ao longo do dia' };
    return { cls: 'ok', nome: 'confortável', dica: 'bom para atividades' };
  }
  function pilulaSens(v, passado) {
    const n = nivelSens(v);
    if (!n) return null;
    const p = el('p', 'sens-pill sens-' + n.cls);
    p.append(el('b', null, `Sensação ${passado ? 'chegou a' : 'até'} ${fmt(v)}\u00a0°C`), ` · ${n.nome}${passado ? '' : ': ' + n.dica}`);
    return p;
  }

  // horas de rajada mais forte (até 5 km/h abaixo do pico), em texto
  function txtVento(H, hs) {
    if (!Array.isArray(H.r) || !hs.some((h) => H.r[h] != null)) return null;
    const pico = d3.max(hs, (h) => H.r[h] ?? 0);
    if (pico < 20) return `vento fraco o dia todo (até ${fmt(pico)}\u00a0km/h)`;
    const fx = faixasDeHoras(hs, (h) => (H.r[h] ?? 0) >= pico - 5);
    return `${txtFaixas(fx)} (até ${fmt(pico)}\u00a0km/h${pico >= 39 ? ', vento forte' : ''})`;
  }

  function montarPrevisto(slide, r, H, rot) {
    const h3 = el('h3', null, (rot ? rot + ' · ' : '') + r.dia);
    const cf = confianca(r);
    if (cf) h3.append(' ', el('span', 'conf ' + cf.nivel, cf.nivel === 'media' ? 'média' : cf.nivel));
    const ceu = el('p', 'ceu', [CEU(r.codigo), `máxima ${fmt(r.tmax_hi)}\u00a0°C`, `chuva ${fmt(r.chuva_hi)}%`].filter(Boolean).join(' · '));
    slide.append(h3, ceu);
    const ps = pilulaSens(r.sens_hi, false);
    if (ps) slide.appendChild(ps);
    if (r.alertas && r.alertas.length) { const a = el('div', 'dia-alertas'); r.alertas.forEach((x) => a.appendChild(chip(x))); slide.appendChild(a); }
    const hs = H ? d3.range(6, 23).filter((h) => H.t[h] != null) : [];
    if (!hs.length) return null;
    const tmax = d3.max(hs, (h) => H.t[h]);
    const uvmax = d3.max(hs, (h) => H.uv[h] ?? 0), pmax = d3.max(hs, (h) => H.p[h] ?? 0);
    const quente = faixasDeHoras(hs, (h) => H.t[h] >= tmax - 1);
    const uv8 = faixasDeHoras(hs, (h) => (H.uv[h] ?? 0) > 8);
    const chuva = faixasDeHoras(hs, (h) => (H.p[h] ?? 0) >= 50);
    const boa = faixasDeHoras(hs, (h) => H.t[h] <= tmax - 3 && (H.uv[h] ?? 0) <= 8 && (H.p[h] ?? 0) < 50);
    const ul = el('ul', 'hr-resumo');
    const item = (ic, rotulo, txt) => {
      const li = el('li'), sp = el('span');
      sp.append(el('b', null, rotulo + ': '), txt);
      li.append(icone(ic, 'hr-ic', 20), sp); ul.appendChild(li);
    };
    const smax = Array.isArray(H.s) ? d3.max(hs, (h) => H.s[h]) : null;
    item('1m', 'Mais quente', `${txtFaixas(quente)} (até ${fmt(tmax)}\u00a0°C${smax != null ? `, sensação de ${fmt(smax)}\u00a0°C` : ''})`);
    item('4m', 'UV acima de 8', uv8.length ? txtFaixas(uv8) : `nenhuma hora (máximo ${fmt(uvmax, 1)})`);
    item('3m', 'Chuva mais provável', chuva.length ? `${txtFaixas(chuva)} (até ${fmt(pmax)}%)` : `chance baixa o dia todo (até ${fmt(pmax)}%)`);
    const vt = txtVento(H, hs);
    if (vt) item('5m', 'Rajadas mais fortes', vt);
    item('14m', 'Melhor para atividade puxada', boa.length ? txtFaixas(boa) : 'faça pausas frequentes na sombra');
    const ch = el('div', 'chart chart-horas');
    ch.setAttribute('role', 'img');
    ch.setAttribute('aria-label', `Temperatura, índice UV, chance de chuva e vento hora a hora em ${r.dia}`);
    slide.append(ul, ch);
    return [ch, H, hs];
  }

  // dia que já passou: os números do dia e um texto curto de como foi
  function montarRelato(slide, r, H) {
    const h3 = el('h3', null, 'Como foi · ' + r.dia);
    h3.append(' ', el('span', 'conf passou', 'já passou'));
    const tiles = el('div', 'rel-tiles');
    [['Máxima', fmt(r.tmax_hi) + ' °C'], ['Sensação', r.sens_hi == null ? '—' : fmt(r.sens_hi) + ' °C'], ['Mínima', fmt(r.tmin_hi) + ' °C'], ['Chuva', r.chuva_mm == null ? '—' : fmt(r.chuva_mm, 1) + ' mm'],
      ['UV máximo', fmt(r.uv_hi, 1)], ['Rajadas', fmt(r.raj_hi) + ' km/h']].forEach(([n, v]) => {
      const t = el('div', 'rt'); t.append(el('b', null, v), el('small', null, n)); tiles.appendChild(t);
    });
    const tm = r.tmax_hi, mm = r.chuva_mm, base = CLIMA.estimativa_base;
    const C = '\u00a0°C', est = `${faixa(base.tmax_lo, base.tmax_hi).replace('–', '\u2060–\u2060')}${C}`; // espaço fixo: o °C não pula de linha
    const frases = [];
    const calor = tm >= 34 ? 'Dia muito quente' : tm >= 31 ? 'Dia quente' : tm >= 26 ? 'Dia de calor moderado' : 'Dia ameno';
    frases.push(`${calor}${CEU(r.codigo) ? ', com ' + CEU(r.codigo) : ''}: máxima de ${fmt(tm)}${C}${r.sens_hi != null ? ` e sensação de ${fmt(r.sens_hi)}${C}` : ''}, e mínima de ${fmt(r.tmin_hi)}${C} de madrugada.`);
    // a trovoada já aparece na frase do céu; aqui só o volume de chuva
    if (mm != null) frases.push(mm >= 30 ? `Chuva forte: ${fmt(mm, 1)}\u00a0mm no dia.` : mm >= 5 ? `Choveu ${fmt(mm, 1)}\u00a0mm.` : mm >= 0.5 ? `Pouca chuva: ${fmt(mm, 1)}\u00a0mm.` : 'Não choveu.');
    if (r.uv_hi != null) frases.push(`O índice UV chegou a ${fmt(r.uv_hi, 1)} (${nivelUV(r.uv_hi)}).`);
    if (r.raj_hi != null) frases.push(`Rajadas de até ${fmt(r.raj_hi)}\u00a0km/h (${(r.rajada_classe || '').toLowerCase()}).`);
    if (r.alertas && r.alertas.length) frases.push('Foi dia de alerta: ' + r.alertas.map((a) => (a.tipo === 'uv' ? 'UV extremo' : ALERTA[a.tipo].nome.toLowerCase())).join(', ') + '.');
    frases.push(tm > base.tmax_hi ? `Ficou mais quente que a estimativa feita antes do evento (${est}).`
      : tm < base.tmax_lo ? `Ficou mais fresco que a estimativa feita antes do evento (${est}).`
        : `A máxima ficou dentro da estimativa feita antes do evento (${est}).`);
    const txt = el('p', 'rel-txt', frases.filter(Boolean).join(' '));
    const nota = el('p', 'rel-nota');
    nota.append('Números do modelo para o dia, bem próximos do que aconteceu. Compare com o que a sua unidade mediu em ');
    nota.appendChild(Object.assign(el('a', null, 'Entenda a previsão'), { href: '#entenda' }));
    nota.append('.');
    const ps = pilulaSens(r.sens_hi, true);
    slide.append(h3, ...(ps ? [ps] : []), tiles, txt);
    // registro hora a hora do dia, para comparar com o que a unidade anotou
    const hs = H ? d3.range(6, 23).filter((h) => H.t[h] != null) : [];
    if (hs.length) {
      const tmx = d3.max(hs, (h) => H.t[h]), temMM = Array.isArray(H.mm) && H.mm.some((v) => v != null);
      const ul = el('ul', 'hr-resumo');
      const item = (ic, rotulo, t) => { const li = el('li'), sp = el('span'); sp.append(el('b', null, rotulo + ': '), t); li.append(icone(ic, 'hr-ic', 20), sp); ul.appendChild(li); };
      const smx = Array.isArray(H.s) ? d3.max(hs, (h) => H.s[h]) : null;
      item('1m', 'Horas mais quentes', `${txtFaixas(faixasDeHoras(hs, (h) => H.t[h] >= tmx - 1))} (até ${fmt(tmx)}\u00a0°C${smx != null ? `, sensação de ${fmt(smx)}\u00a0°C` : ''})`);
      const uv8 = faixasDeHoras(hs, (h) => (H.uv[h] ?? 0) > 8);
      item('4m', 'UV acima de 8', uv8.length ? txtFaixas(uv8) : 'em nenhuma hora');
      if (temMM) {
        const ch = faixasDeHoras(hs, (h) => (H.mm[h] ?? 0) >= 0.2);
        const pico = d3.max(hs, (h) => H.mm[h] ?? 0);
        item('3m', 'Choveu', ch.length ? `${txtFaixas(ch)} (pico de ${fmt(pico, 1)}\u00a0mm em uma hora)` : 'não choveu entre 6h e 22h');
      }
      const vt = txtVento(H, hs);
      if (vt) item('5m', 'Ventou mais', vt);
      const ch = el('div', 'chart chart-horas');
      ch.setAttribute('role', 'img');
      ch.setAttribute('aria-label', `Registro hora a hora de ${r.dia}: temperatura, índice UV, chuva e vento`);
      slide.append(el('h4', 'rel-h4', 'Hora a hora'), ul, ch, nota);
      return [ch, H, hs, true];
    }
    slide.appendChild(nota);
    return null;
  }

  // navegação do carrossel: datas, setas e deslizar (scroll-snap nativo)
  function ligarCarrossel(box, ed) {
    const trilho = box.querySelector('.dias-trilho');
    const slides = () => $$('.dia-slide', trilho);
    const atual = () => {
      const x = trilho.scrollLeft; let melhor = slides()[0];
      slides().forEach((s) => { if (Math.abs(s.offsetLeft - x) < Math.abs(melhor.offsetLeft - x)) melhor = s; });
      return melhor;
    };
    box._atual = atual;
    if (box.dataset.ligado) return;
    box.dataset.ligado = '1';
    box.querySelector('.dias-chips').addEventListener('click', (e) => { const c = e.target.closest('.dchip'); if (c) irPara(box, c.dataset.data, true); });
    box.querySelectorAll('.dnav').forEach((b) => b.addEventListener('click', () => {
      // parte do dia marcado (não da rolagem, que pode estar no meio da animação)
      const lista = slides(), marcado = POSICAO.get(ed);
      const i = lista.findIndex((s) => s.dataset.data === marcado) + Number(b.dataset.dir);
      if (lista[i]) irPara(box, lista[i].dataset.data, true);
    }));
    let t; trilho.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => marcar(box, box._atual().dataset.data, ed), 120); }, { passive: true });
    trilho.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); box.querySelector(`.dnav[data-dir="${e.key === 'ArrowRight' ? 1 : -1}"]`).click();
    });
  }
  function irPara(box, data, suave) {
    const trilho = box.querySelector('.dias-trilho'), s = trilho.querySelector(`.dia-slide[data-data="${data}"]`);
    if (!s) return;
    trilho.scrollTo({ left: s.offsetLeft, behavior: suave ? 'smooth' : 'instant' });
    marcar(box, data, box.closest('section.ed').dataset.ed);
  }
  function marcar(box, data, ed) {
    POSICAO.set(ed, data);
    const chips = box.querySelector('.dias-chips');
    $$('.dchip', chips).forEach((c) => {
      const on = c.dataset.data === data;
      c.setAttribute('aria-current', on ? 'true' : 'false');
      if (on) chips.scrollTo({ left: c.offsetLeft - chips.clientWidth / 2 + c.offsetWidth / 2, behavior: 'smooth' });
    });
    const trilho = box.querySelector('.dias-trilho');
    box.querySelector('.dnav[data-dir="-1"]').disabled = trilho.scrollLeft <= 2 && data === $$('.dia-slide', trilho)[0].dataset.data;
    box.querySelector('.dnav[data-dir="1"]').disabled = trilho.scrollLeft >= trilho.scrollWidth - trilho.clientWidth - 2;
  }

  // três painéis com o mesmo eixo de horas, um eixo vertical por painel
  // registro = dia que já passou: o painel de chuva mostra mm por hora (o que caiu), não a chance
  // painéis empilhados com o mesmo eixo de horas: temperatura, UV, chuva e (se houver) vento
  function chartHoras(el, H, hs, registro = false) {
    el.replaceChildren();
    const temVento = Array.isArray(H.r) && hs.some((h) => H.r[h] != null);
    const n = temVento ? 4 : 3;
    const W = Math.max(280, el.clientWidth || 460), ph = 62, gap = 30, m = { t: 20, r: 8, b: 22, l: 30 };
    const Ht = m.t + n * ph + (n - 1) * gap + m.b;
    const x = d3.scaleBand().domain(hs).range([m.l, W - m.r]).padding(0.18);
    const cx = (h) => x(h) + x.bandwidth() / 2;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Ht);
    const topo = (i) => m.t + i * (ph + gap);
    const fundo = topo(n - 1) + ph;
    // título do painel à esquerda; a linha de referência é explicada à direita, na mesma altura (nunca atrás das barras)
    const painel = (i, nome, y0, y1, ticks, rotLim) => {
      const y = d3.scaleLinear().domain([y0, y1]).range([topo(i) + ph, topo(i)]);
      svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
        .call(d3.axisLeft(y).ticks(ticks).tickSize(-(W - m.l - m.r))).call((g) => g.select('.domain').remove());
      svg.append('text').attr('class', 'pn').attr('x', m.l).attr('y', topo(i) - 8).text(nome);
      if (rotLim) svg.append('text').attr('class', 'lim').attr('x', W - m.r).attr('y', topo(i) - 8).attr('text-anchor', 'end').text(rotLim);
      return y;
    };
    const tracejado = (y, v) => svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v))
      .attr('stroke', 'var(--ink-2, #555)').attr('stroke-dasharray', '4 3').attr('stroke-width', 1);
    // temperatura: linha; folga em cima para o rótulo do pico não encostar no título
    // sensação térmica: segunda linha, mais grossa, no mesmo painel e na mesma escala da temperatura
    const temSens = Array.isArray(H.s) && hs.some((h) => H.s[h] != null);
    const hsS = temSens ? hs.filter((h) => H.s[h] != null) : [];
    const tmin = d3.min(hs, (h) => Math.min(H.t[h], temSens && H.s[h] != null ? H.s[h] : Infinity));
    const tmax = d3.max(hs, (h) => H.t[h]), smax = temSens ? d3.max(hsS, (h) => H.s[h]) : null;
    const topoT = Math.max(tmax, smax ?? -Infinity);
    const yt = painel(0, temSens ? 'Temperatura e sensação térmica (°C)' : 'Temperatura (°C)', Math.floor(tmin - 1), Math.ceil(topoT + Math.max(2, (topoT - tmin) * 0.35)), 3);
    if (temSens) {
      // o próprio título é a legenda: cada palavra na cor da sua linha
      const tt = svg.select('text.pn').text('');
      tt.append('tspan').attr('fill', 'var(--c-max)').attr('font-weight', 700).text('Temperatura');
      tt.append('tspan').text(' e ');
      tt.append('tspan').attr('fill', 'var(--c-sens)').attr('font-weight', 700).text('sensação térmica');
      tt.append('tspan').text(' (°C)');
    }
    svg.append('path').datum(hs).attr('fill', 'none').attr('stroke', 'var(--c-max)').attr('stroke-width', 2)
      .attr('d', d3.line().x(cx).y((h) => yt(H.t[h])));
    if (temSens) svg.append('path').datum(hsS).attr('fill', 'none').attr('stroke', 'var(--c-sens)').attr('stroke-width', 3)
      .attr('d', d3.line().x(cx).y((h) => yt(H.s[h])));
    const pico = (vals, v, cor, acima) => {
      const hq = hs.find((h) => vals[h] === v);
      svg.append('circle').attr('cx', cx(hq)).attr('cy', yt(v)).attr('r', 4).attr('fill', cor).attr('stroke', '#fff').attr('stroke-width', 2);
      svg.append('text').attr('class', 'lab').attr('x', cx(hq)).attr('y', yt(v) + (acima ? -7 : 15)).attr('text-anchor', 'middle').attr('fill', cor).text(`${fmt(v)}°`);
    };
    // o pico da sensação fica por cima; o da temperatura, por baixo da linha
    pico(H.t, tmax, 'var(--c-max)', !temSens || smax < tmax);
    if (temSens) pico(H.s, smax, 'var(--c-sens)', smax >= tmax);
    // barras: forte = cor cheia; o resto mais claro
    const barras = (i, nome, chave, y1, lim, rotLim, cor, forte) => {
      const y = painel(i, nome, 0, y1, 2, lim <= y1 ? rotLim : null);
      svg.append('g').selectAll('rect').data(hs).join('rect')
        .attr('x', (h) => x(h)).attr('width', x.bandwidth())
        .attr('y', (h) => y(H[chave][h] ?? 0)).attr('height', (h) => y(0) - y(H[chave][h] ?? 0)).attr('rx', 2)
        .attr('fill', cor).attr('opacity', (h) => (forte(H[chave][h] ?? 0) ? 1 : 0.38));
      if (lim <= y1) tracejado(y, lim);
      return y;
    };
    barras(1, 'Índice UV', 'uv', 14, 8, '- - UV 8', 'var(--c-uv)', (v) => v > 8);
    const mm = registro && Array.isArray(H.mm) && H.mm.some((v) => v != null);
    if (mm) {
      // 10 mm em uma hora já é chuva forte
      const topoMM = Math.max(12, Math.ceil(d3.max(hs, (h) => H.mm[h] ?? 0) / 5) * 5);
      barras(2, 'Chuva que caiu (mm por hora)', 'mm', topoMM, 10, '- - 10 mm/h', 'var(--c-chuva)', (v) => v > 0);
    } else barras(2, 'Chance de chuva (%)', 'p', 100, 50, '- - 50%', 'var(--c-chuva)', (v) => v >= 50);
    if (temVento) {
      // rajadas em barras (forte a partir de 39 km/h, Beaufort 6) e vento médio em linha
      const topoV = Math.max(50, Math.ceil(d3.max(hs, (h) => Math.max(H.r[h] ?? 0, H.v?.[h] ?? 0)) / 10) * 10);
      const yv = barras(3, 'Vento e rajadas (km/h)', 'r', topoV, 39, '- - 39 = forte', 'var(--c-vento, #b5651d)', (v) => v >= 39);
      if (Array.isArray(H.v)) svg.append('path').datum(hs.filter((h) => H.v[h] != null)).attr('fill', 'none').attr('stroke', 'var(--teal-900)').attr('stroke-width', 2)
        .attr('d', d3.line().x(cx).y((h) => yv(H.v[h])));
    }
    const narrow = W < 420;
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${fundo})`)
      .call(d3.axisBottom(x).tickValues(hs.filter((h) => h % (narrow ? 4 : 2) === 0)).tickFormat((h) => `${h}h`).tickSizeOuter(0))
      .call((g) => g.selectAll('line').remove());
    // passar o dedo ou o mouse: linha vertical e os valores da hora
    const guia = svg.append('line').attr('y1', m.t - 4).attr('y2', fundo).attr('stroke', 'var(--teal-900)').attr('stroke-width', 1).attr('opacity', 0);
    svg.append('g').selectAll('rect').data(hs).join('rect')
      .attr('x', (h) => x(h) - (x.step() - x.bandwidth()) / 2).attr('width', x.step()).attr('y', m.t - 4).attr('height', fundo - m.t + 4).attr('fill', 'transparent')
      .on('pointerenter pointermove', (ev, h) => {
        guia.attr('x1', cx(h)).attr('x2', cx(h)).attr('opacity', 0.5);
        tipShow(ev, `${h}h às ${h + 1}h`, [`Temperatura: ${fmt(H.t[h])}\u00a0°C`].concat(temSens && H.s[h] != null ? [`Sensação térmica: ${fmt(H.s[h])}\u00a0°C`] : []).concat([`Índice UV: ${fmt(H.uv[h], 1)}`,
          mm ? `Chuva: ${fmt(H.mm[h] ?? 0, 1)}\u00a0mm` : `Chance de chuva: ${fmt(H.p[h])}%`]
          .concat(temVento ? [`Vento: ${fmt(H.v?.[h])}\u00a0km/h · rajadas ${fmt(H.r[h])}\u00a0km/h`] : [])));
      })
      .on('pointerleave', () => { guia.attr('opacity', 0); tipHide(); });
  }


  // ---------- atividade "Entenda a previsão": estimativa feita antes × o que o modelo registrou ----------
  function desenharComparacao() {
    const tb = $('#comp tbody'); if (!tb) return;
    const hoje = hojeISO(), base = CLIMA.estimativa_base, vistos = new Set();
    const rows = DADOS.dias.filter((r) => r.data < hoje && r.origem === 'previsao' && !vistos.has(r.data) && vistos.add(r.data));
    $('#comp-vazio').hidden = rows.length > 0;
    $('#comp-wrap').hidden = !rows.length;
    tb.replaceChildren();
    rows.forEach((r) => {
      const tr = document.createElement('tr');
      const cel = (v, cls) => { const td = document.createElement('td'); td.textContent = v; if (cls) td.className = cls; tr.appendChild(td); };
      const pos = r.tmax_hi > base.tmax_hi ? ['acima', 'mais quente que o estimado'] : r.tmax_hi < base.tmax_lo ? ['abaixo', 'mais fresco que o estimado'] : ['dentro', 'dentro da faixa'];
      cel(r.dia); cel(faixa(base.tmax_lo, base.tmax_hi) + ' °C'); cel(fmt(r.tmax_hi) + ' °C'); cel(pos[1], 'cmp-' + pos[0]);
      cel(faixa(base.chuva_lo, base.chuva_hi) + '%'); cel(r.chuva_mm == null ? '—' : fmt(r.chuva_mm, 1) + ' mm');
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
    const hoje = new Date().toLocaleDateString('pt-BR', BRT);
    $('#ck-meta').textContent = `${n} de ${boxes.length} itens marcados · impresso em ${hoje}`;
    $('#ck-url').textContent = location.host + location.pathname.replace(/index\.html$/, '');
  }
  // Imprimir: só o checklist, com as marcações atuais, em uma página
  $('#btn-print').addEventListener('click', () => {
    document.documentElement.classList.add('imprimir-checklist');
    preencherImpressao();
    window.print();
  });
  // ---------- checklist como imagem (PNG 1080 px), para mandar no WhatsApp ----------
  // Desenhado num canvas com os textos e marcações da página: sem biblioteca extra.
  const carregarImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  function quebrar(ctx, txt, larg) {
    const linhas = []; let atual = '';
    txt.split(' ').forEach((p) => {
      const t = atual ? atual + ' ' + p : p;
      if (ctx.measureText(t).width > larg && atual) { linhas.push(atual); atual = p; } else atual = t;
    });
    if (atual) linhas.push(atual);
    return linhas;
  }
  async function imagemChecklist() {
    await Promise.all(['400 40px "Fjalla One"', '400 28px Roboto', '500 28px Roboto'].map((f) => document.fonts.load(f).catch(() => null)));
    const grupos = $$('#check .ck-grupo').map((fs) => ({
      nome: fs.querySelector('legend span').textContent,
      icone: fs.querySelector('img.so-impressao')?.getAttribute('src'),
      itens: $$('li', fs).map((li) => ({ txt: li.querySelector('label > span:last-child').textContent, ok: li.querySelector('input').checked }))
    }));
    const [logo, ...icones] = await Promise.all(['assets/logo.svg', ...grupos.map((g) => g.icone)].map(carregarImg));
    const W = 1080, P = 56, GAP = 40, COL = (W - 2 * P - GAP) / 2, LH = 36, CX = 44;
    const cv = document.createElement('canvas'); const ctx = cv.getContext('2d');
    const T = '"Fjalla One", "Arial Narrow", sans-serif', B = 'Roboto, Arial, sans-serif';
    // mede cada grupo e distribui em duas colunas de alturas parecidas
    ctx.font = `400 28px ${B}`;
    grupos.forEach((g) => {
      g.linhas = g.itens.map((it) => quebrar(ctx, it.txt, COL - CX));
      g.h = 64 + g.linhas.reduce((a, l) => a + l.length * LH + 18, 0) + 12;
    });
    const cols = [[], []], alt = [0, 0];
    grupos.forEach((g) => { const c = alt[0] <= alt[1] ? 0 : 1; cols[c].push(g); alt[c] += g.h + 28; });
    const CAB = 250, ROD = 150;
    cv.width = W; cv.height = CAB + Math.max(...alt) + ROD;
    // fundo e cabeçalho verde-petróleo
    ctx.fillStyle = '#f6f4ee'; ctx.fillRect(0, 0, W, cv.height);
    ctx.fillStyle = '#004b49'; ctx.fillRect(0, 0, W, CAB - 30);
    ctx.fillStyle = '#ffc107'; ctx.fillRect(0, CAB - 36, W, 6);
    if (logo) ctx.drawImage(logo, P, 32, 128, 128 * 488 / 400);
    const tx = P + 128 + 32;
    ctx.fillStyle = '#ffc107'; ctx.font = `400 54px ${T}`; ctx.textBaseline = 'alphabetic';
    ctx.fillText('CHECKLIST DE CLIMA', tx, 92); ctx.fillText('PARA A MOCHILA', tx, 150);
    ctx.fillStyle = '#ffffff'; ctx.font = `400 24px ${B}`;
    ctx.fillText('VI Campori DSA 2027 · Parque do Peão, Barretos (SP)', tx, 190);
    // grupos
    cols.forEach((col, c) => {
      let y = CAB + 6; const x = P + c * (COL + GAP);
      col.forEach((g, gi) => {
        const ic = icones[grupos.indexOf(g)];
        if (ic) ctx.drawImage(ic, x, y, 40, 40);
        ctx.fillStyle = '#004b49'; ctx.font = `400 32px ${T}`; ctx.fillText(g.nome.toUpperCase(), x + 52, y + 32);
        ctx.fillStyle = '#004b49'; ctx.fillRect(x, y + 50, COL, 3);
        y += 72;
        g.itens.forEach((it, k) => {
          // quadradinho, com ✓ quando marcado
          ctx.lineWidth = 3; ctx.strokeStyle = '#004b49'; ctx.fillStyle = it.ok ? '#004b49' : '#ffffff';
          ctx.beginPath(); ctx.roundRect(x, y - 4, 30, 30, 6); ctx.fill(); ctx.stroke();
          if (it.ok) {
            ctx.strokeStyle = '#ffc107'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.beginPath(); ctx.moveTo(x + 7, y + 11); ctx.lineTo(x + 13, y + 18); ctx.lineTo(x + 24, y + 4); ctx.stroke();
          }
          ctx.fillStyle = '#172220'; ctx.font = `400 28px ${B}`;
          g.linhas[k].forEach((l, n) => ctx.fillText(l, x + CX, y + 21 + n * LH));
          y += g.linhas[k].length * LH + 18;
        });
        y += 40;
      });
    });
    // rodapé: contagem, data e endereço
    const n = boxes.filter((b) => b.checked).length;
    const yr = cv.height - ROD + 30;
    ctx.fillStyle = '#d9d4c3'; ctx.fillRect(P, yr - 30, W - 2 * P, 2);
    ctx.fillStyle = '#004b49'; ctx.font = `500 30px ${B}`;
    ctx.fillText(`${n} de ${boxes.length} itens separados · ${new Date().toLocaleDateString('pt-BR', BRT)}`, P, yr + 14);
    ctx.fillStyle = '#5b6663'; ctx.font = `400 24px ${B}`;
    ctx.fillText('Guia não oficial do clima: ' + location.host + location.pathname.replace(/index\.html$/, ''), P, yr + 58);
    return new Promise((ok) => cv.toBlob(ok, 'image/png'));
  }
  // a imagem fica pronta antes do toque: no iPhone, o compartilhamento precisa sair logo depois do clique
  let imgPronta = null, imgVersao = -1, versaoCk = 0;
  const prepararImg = () => { const v = versaoCk; imagemChecklist().then((b) => { if (v === versaoCk) { imgPronta = b; imgVersao = v; } }).catch(() => {}); };
  let tPrep; const agendarImg = () => { versaoCk++; clearTimeout(tPrep); tPrep = setTimeout(prepararImg, 300); };
  boxes.forEach((b) => b.addEventListener('change', agendarImg));
  $('#btn-clear').addEventListener('click', agendarImg);
  window.addEventListener('load', () => setTimeout(prepararImg, 800));
  $('#btn-img').addEventListener('click', async () => {
    const btn = $('#btn-img'), rotulo = 'Enviar como imagem';
    try {
      const blob = imgVersao === versaoCk && imgPronta ? imgPronta : await imagemChecklist();
      const arq = new File([blob], 'checklist-campori-clima.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [arq] })) {
        await navigator.share({ files: [arq], title: 'Checklist de clima · Campori DSA 2027' });
      } else {
        // computador: baixa a imagem para anexar no WhatsApp Web
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: arq.name });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        btn.textContent = 'Imagem salva!'; setTimeout(() => { btn.textContent = rotulo; }, 2500);
      }
    } catch (e) { if (e && e.name !== 'AbortError') { btn.textContent = 'Não deu certo, tente de novo'; setTimeout(() => { btn.textContent = rotulo; }, 2500); } }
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
        // ícones com loading="lazy" ainda não baixados também entram na lista
        const urls = [...new Set(performance.getEntriesByType('resource').map((e) => e.name)
          .concat($$('img').map((i) => i.src)))].filter((u) => u && !u.includes('open-meteo'));
        (reg.active || navigator.serviceWorker.controller)?.postMessage({ tipo: 'guardar', urls });
      }).catch(() => {});
    });
  }

  carregar().catch((e) => { $('#status-main').textContent = 'Não foi possível carregar os dados.'; console.error(e); });
})();
