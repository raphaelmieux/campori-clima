# Contexto do projeto para o Claude Code

Este é um site estático: o guia do clima do VI Campori de Desbravadores da DSA ("Sempre Desbravador"), no Parque do Peão, em Barretos (SP).
- Edição Alpha: 4–11/jan/2027 (programação oficial de 5 a 10).
- Edição Ômega: 11–18/jan/2027 (programação oficial de 12 a 17).
- Público: desbravadores de 10 a 15 anos, líderes e staff. O texto da página é em português do Brasil e deve ser simples e direto.

## Regras
- Não há build: o site é HTML, CSS e JS puros, com d3 7.9.0 via jsDelivr, fixado com hash SRI. Mantenha assim; ao trocar a versão, recalcule o `integrity`.
- `data/previsao.json` é gerado por `scripts/atualizar_previsao.py`. Não edite esse arquivo à mão.
- O script usa só a biblioteca padrão do Python e não pode quebrar sem rede: nesse caso ele cai na climatologia.
- O mesmo cálculo de previsão existe em `assets/app.js` (função `aplicar`) para a atualização ao vivo. Se mudar um, mude o outro.
- O alerta de tempo severo segue a mesma regra: `calcular_alertas` no script e `alertasDe` no JS, com limites em `data/climatologia.json → alertas` (rajada, UV, chuva, sensação térmica e trovoada por código de tempo ≥ 95). Só a previsão de modelo dispara alerta. Campos pedidos ao Open-Meteo (`daily`, `hourly`, `past_days`) também são iguais nos dois.
- `previsao.json → horario` guarda temperatura (`t`), UV (`uv`), chance de chuva (`p`), chuva em mm (`mm`), vento médio (`v`), rajada (`r`) e sensação térmica (`s`) hora a hora dos dias com previsão; alimenta o carrossel "Dia a dia" de cada edição (`desenharDiaADia` em `app.js`). Dia que já passou vira "Como foi" (`montarRelato`): texto e gráfico com a chuva que caiu (mm por hora) no lugar da chance.
- A máxima diária do modelo às vezes passa muito da maior hora do dia (já aconteceu 39 °C contra 32 °C). Se passar de `TMAX_FOLGA` (2 °C), vale a maior hora: `tmax_coerente` no script e `tmaxCoerente` no JS.
- Sensação térmica: a do modelo (`apparent_temperature`) nos dias com previsão. Nos dias estimados, o script calcula o índice de calor (`indice_calor`, fórmula da NOAA) com a máxima e a umidade da tarde; esse valor não dispara alerta. As faixas de cor (`nivelSens` no JS) usam o mesmo limite do alerta de calor.
- Visual "Trilha ilustrada": o bloco no fim de `assets/style.css` (céu e acampamento do topo em `index.html → .cena`, paradas numeradas nos `h2` das seções, curvas de nível no fundo). As cores dos dados (`--c-*`) não mudam com o tema. Animações só dentro de `prefers-reduced-motion: no-preference`.
- Avisos do INMET: a rotina lê `https://apiprevmet3.inmet.gov.br/avisos/ativos` e guarda em `previsao.json → avisos_inmet` só os que têm o código IBGE de Barretos (`climatologia.json → local.ibge`). Sem rede, `lista` fica `null` e a página mostra só o link para `https://avisos.inmet.gov.br/` (o antigo `alertas2` saiu do ar). Cada aviso abre em `https://avisos.inmet.gov.br/<id>`.
- O checklist é salvo por item (`data-id`) no `localStorage`. Ao mudar itens, mantenha os ids existentes. O botão "Imprimir checklist" precisa caber sempre em uma página. O "Enviar como imagem" (`imagemChecklist` em `app.js`) lê grupos e itens do HTML: item novo entra sozinho na imagem.
- Identidade visual inspirada em camporidsa.org: verde-petróleo `#004b49`/`#001d1f`, dourado `#ffc107`, vermelho `#a61616`, títulos em Fjalla One maiúsculos e corpo em Roboto. Não use o logo oficial sem autorização.
- O emblema do guia é `assets/logo.svg` (original: escudo verde com borda dourada, nuvem, sol e gotas). Ícones novos devem seguir esse estilo.
- Ícones em `assets/icones/` (mapa no README). Use `Nm.svg` (mini) abaixo de ~24 px e na impressão. O 16 é uma capa de chuva: não troque por guarda-chuva, a página recomenda capa em temporal com raios.
- Offline: `sw.js` guarda o site para abrir sem internet. Ao mudar a lista `BASICOS` ou a estratégia de cache, troque `VERSAO`. Arquivo novo na raiz do site também precisa entrar no passo "Montar a pasta do site" do workflow, que publica só `index.html`, `manifest.webmanifest`, `sw.js`, `assets/` e `data/`.
- A consulta ao vivo ao Open-Meteo só acontece se o JSON da rotina tiver mais de 3 h, e a resposta fica no aparelho por 1 h (`ROTINA_RECENTE_MS` e `AO_VIVO_VALIDO_MS` em `app.js`).
- `assets/og-imagem.png` (1200×630) é a prévia de compartilhamento. Se o título ou as datas mudarem, gere a imagem de novo.
- Funções trigonométricas, se aparecerem, usam a notação internacional (sin, cos, tan).
- Orientações de saúde são gerais (prevenção e sinais de alerta). Não inclua dosagem de medicamentos.
- Testes em `teste/e2e/` (Playwright, rodam no Actions a cada envio). Mudou alerta, checklist, ícones, offline ou consulta à API? Rode `cd teste/e2e && npm test` e ajuste os testes junto.
- A rotina se desliga sozinha a partir de `FIM` (20/1/2027) no workflow.

## Testes rápidos
- `python scripts/atualizar_previsao.py --offline`, depois `python -m http.server`, e abra a página.
- `python scripts/atualizar_previsao.py --resposta teste/resposta_exemplo.json` simula uma resposta da API.
