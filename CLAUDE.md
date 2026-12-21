# Contexto do projeto para o Claude Code

Este é um site estático: o guia do clima do VI Campori de Desbravadores da DSA ("Sempre Desbravador"), no Parque do Peão, em Barretos (SP).
- Edição Alpha: 4–11/jan/2027 (programação oficial de 5 a 10).
- Edição Ômega: 11–18/jan/2027 (programação oficial de 12 a 17).
- Público: desbravadores de 10 a 15 anos, líderes e staff. O texto da página é em português do Brasil e deve ser simples e direto.

## Regras
- Não há build: o site é HTML, CSS e JS puros, com d3 v7 via jsDelivr. Mantenha assim.
- `data/previsao.json` é gerado por `scripts/atualizar_previsao.py`. Não edite esse arquivo à mão.
- O script usa só a biblioteca padrão do Python e não pode quebrar sem rede: nesse caso ele cai na climatologia.
- O mesmo cálculo de previsão existe em `assets/app.js` (função `aplicar`) para a atualização ao vivo. Se mudar um, mude o outro.
- O alerta de tempo severo segue a mesma regra: `calcular_alertas` no script e `alertasDe` no JS, com limites em `data/climatologia.json → alertas`. Só a previsão de modelo dispara alerta.
- O checklist é salvo por item (`data-id`) no `localStorage`. Ao mudar itens, mantenha os ids existentes. O botão "Imprimir checklist" precisa caber sempre em uma página.
- Identidade visual inspirada em camporidsa.org: verde-petróleo `#004b49`/`#001d1f`, dourado `#ffc107`, vermelho `#a61616`, títulos em Fjalla One maiúsculos e corpo em Roboto. Não use o logo oficial sem autorização.
- O emblema do guia é `assets/logo.svg` (original: escudo verde com borda dourada, nuvem, sol e gotas). Ícones novos devem seguir esse estilo.
- Ícones em `assets/icones/` (mapa no README). Use `Nm.svg` (mini) abaixo de ~24 px e na impressão. O grupo "Chuva e roupa seca" está sem ícone até chegar o de capa de chuva; não use guarda-chuva, a página recomenda capa em temporal com raios.
- Funções trigonométricas, se aparecerem, usam a notação internacional (sin, cos, tan).
- Orientações de saúde são gerais (prevenção e sinais de alerta). Não inclua dosagem de medicamentos.

## Testes rápidos
- `python scripts/atualizar_previsao.py --offline`, depois `python -m http.server`, e abra a página.
- `python scripts/atualizar_previsao.py --resposta teste/resposta_exemplo.json` simula uma resposta da API.
