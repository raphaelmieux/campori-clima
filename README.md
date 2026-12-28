# Guia do Clima · VI Campori DSA 2027

Este é um site estático com o clima e as orientações de proteção para as edições **Alpha** (4–11/jan) e **Ômega** (11–18/jan) do VI Campori de Desbravadores da DSA, no Parque do Peão, em Barretos (SP).

O site é publicado no GitHub Pages e **se atualiza sozinho**, de dois jeitos:

1. **Rotina (GitHub Actions):** duas vezes por dia, e de 3 em 3 horas entre 3 e 18/jan, `scripts/atualizar_previsao.py` consulta a API do [Open-Meteo](https://open-meteo.com) e regenera `data/previsao.json`. Os dias que estão a até 16 dias de distância recebem a previsão dos modelos numéricos. Os mais distantes ficam com a estimativa climatológica. Durante o evento, os dias que já passaram guardam o dado do modelo (`past_days`). Se a API responder 429 ou 5xx, o script tenta até 3 vezes, com espera crescente. Depois a rotina faz commit dos dados e publica o site. Em 20/1/2027 ela publica uma última vez e se desliga sozinha.
2. **Ao abrir a página:** se o JSON da rotina tiver mais de 3 horas, o navegador consulta o Open-Meteo e atualiza os dias na hora. A resposta fica guardada no aparelho por 1 hora, para poupar o limite gratuito da API. Se não conseguir, a página usa o JSON da última rotina.

### Sem internet no acampamento

Quem abre o site uma vez com internet passa a ter o guia no aparelho. O `sw.js` (service worker) guarda a página, os ícones, as fontes, o d3 e os últimos dados. Sem sinal, a página abre com o aviso "Sem internet · dados salvos de…", e o checklist continua funcionando. No celular, dá para usar **Adicionar à tela inicial** (`manifest.webmanifest`).

### Compartilhamento

O link mostra uma prévia com imagem no WhatsApp e nas redes (`assets/og-imagem.png`, 1200×630).

### Sensação térmica

Tem destaque próprio: indicador na edição, linha no gráfico de temperatura (dia a dia e hora a hora), faixa colorida em cada cartão do "Dia a dia" e no "Como foi" (confortável, calor, muito calor, calor perigoso) e a hora mais quente com a sensação. Nos dias ainda sem previsão, ela é estimada pelo índice de calor da NOAA, com a máxima e a umidade da tarde.

### Vento na escala de Beaufort

Um gráfico por edição, dia a dia: a barra é a rajada máxima e o ponto é o vento médio das 8h às 20h, sobre o fundo com as faixas da escala de Beaufort (leve, moderado, forte, muito forte). Dia estimado aparece como faixa clara; dia com alerta de rajada tem contorno vermelho.

### Dia a dia (carrossel em cada edição)

Dentro de cada edição, abaixo dos gráficos, um carrossel mostra os dias que já têm previsão de modelo. Dá para tocar numa data, usar as setas ou deslizar para o lado; ele abre no dia de hoje. Dia que ainda vai acontecer mostra o céu, o selo de confiança, os alertas e a previsão hora a hora (temperatura, UV, chance de chuva, vento e rajadas, das 6h às 22h), com as horas mais quentes, as de UV acima de 8, as de chuva provável, as de rajada mais forte e a melhor janela para atividade puxada. Dia que já passou vira **Como foi**: os números do dia, um texto curto sobre calor, chuva, UV, vento, alertas e a comparação com a estimativa feita antes do evento, e o registro hora a hora (temperatura, UV, a chuva que caiu em cada hora, em mm, e o vento), bom para comparar com o que a unidade mediu. Sem previsão de modelo, o carrossel não aparece.

### Selo de confiança

Cada dia com previsão de modelo leva um selo na dica dos gráficos e na tabela: **alta** (até 3 dias de distância), **média** (4 a 7) e **baixa** (8 a 16). Dias que já passaram aparecem como "já passou".

### Alerta de tempo severo

Quando a **previsão de modelo** de algum dia passa de **rajadas acima de 60 km/h**, **UV acima de 11**, **chuva acima de 30 mm** ou **sensação térmica acima de 39 °C**, ou prevê **trovoada** (código de tempo 95, 96 ou 99), a página mostra um alerta em destaque no topo, com os dias e o que fazer em cada caso. Também mostra um aviso dentro da aba da edição e destaca os valores nos gráficos e na tabela. O quadro do topo só lista dias de hoje em diante. A estimativa climatológica não dispara alerta. A regra existe em `scripts/atualizar_previsao.py` (`calcular_alertas`) e em `assets/app.js` (`alertasDe`), para valer também na atualização ao vivo.

### Entenda a previsão (atividade educativa)

Bloco para unidades e clubes: o que significa cada número, uma atividade "previsto × aconteceu" (termômetro na sombra e pluviômetro de garrafa PET) e uma tabela que se preenche sozinha com a estimativa feita antes e o que o modelo registrou em cada dia que passou. Inclui a ligação com a BNCC do 5º ao 8º ano: EF05CI02, EF05MA24, EF06GE03, EF07MA35, EF08CI14, EF08CI15 e EF08MA25.

### Avisos oficiais

Na seção de emergência: SMS com o CEP 14787-400 para 40199 (alerta da Defesa Civil) e os **avisos do INMET para Barretos**. A rotina lê os avisos ativos do INMET e guarda só os que incluem Barretos (código IBGE 3505500); cada um aparece com o tipo, a gravidade, o período e o link para a página do aviso. Quando há aviso, o cartão fica em destaque e o topo da página mostra uma chamada. Sem aviso ou sem consulta, o botão leva ao mapa oficial em avisos.inmet.gov.br.

### Checklist

O botão **Enviar como imagem** gera um PNG (1080 px de largura) com o checklist e as marcações atuais. No celular abre a tela de compartilhar do sistema, onde aparece o WhatsApp; no computador, baixa a imagem para anexar. A imagem é desenhada num canvas em `app.js` (`imagemChecklist`), sem biblioteca extra.

O botão **Imprimir checklist** imprime só o checklist, com as marcações feitas no aparelho, sempre em uma página (A4, Carta, Ofício, A5 ou A6). Já o Ctrl+P / "Imprimir" do navegador continua imprimindo a página inteira.

## Estrutura

```
index.html                 página
assets/style.css           visual (identidade inspirada no site do Campori)
assets/logo.svg            emblema original do guia (topo, favicon, rodapé e checklist impresso)
assets/icones/             ícones numerados (N.svg colorido, Nm.svg mini monocromático)
assets/app.js              dados + gráficos (d3 via CDN)
data/climatologia.json     normais, edições, estimativa-base, escala de vento, cenários
data/previsao.json         gerado pela rotina (não editar à mão)
sw.js                      service worker (funciona sem internet)
manifest.webmanifest       instalação na tela inicial
assets/og-imagem.png       prévia de compartilhamento (WhatsApp, redes)
assets/icone-*.png         ícones de instalação (192, 512, maskable, apple-touch)
scripts/atualizar_previsao.py   gerador (só biblioteca padrão do Python)
.github/workflows/atualizar.yml rotina + publicação no Pages (só os arquivos do site)
.github/workflows/testes.yml    testes automáticos a cada envio
teste/e2e/                      testes em Playwright e resposta de exemplo da API
```

## Como publicar

1. Crie um repositório no GitHub (por exemplo `campori-clima`) e envie estes arquivos para a branch `main`.
2. No repositório, vá em **Settings → Pages → Build and deployment → Source** e escolha **GitHub Actions**.
3. Em **Settings → Actions → General → Workflow permissions**, marque **Read and write permissions**.
4. Em **Actions → Atualizar previsão e publicar**, clique em **Run workflow** para a primeira publicação.
5. O endereço será `https://SEU-USUARIO.github.io/campori-clima/`.

## Testar localmente

```bash
python scripts/atualizar_previsao.py            # busca no Open-Meteo
python scripts/atualizar_previsao.py --offline  # só climatologia
python -m http.server 8000                      # abra http://localhost:8000
```

Testes automáticos (rodam também no Actions a cada envio):

```bash
cd teste/e2e && npm ci && npx playwright install chromium && npm test
```

Eles cobrem: alertas iguais no Python e no JS, checklist impresso em 1 página (A4 a A6), checklist como imagem, nenhuma imagem quebrada, funcionamento offline, limite de consultas ao Open-Meteo, carrossel dia a dia, selo de confiança, comparação com os dias passados e avisos oficiais. Usam `scripts/atualizar_previsao.py --saida`, então não mexem em `data/previsao.json`.

## Ícones

Ficam em `assets/icones/`, com o número da lista original. `N.svg` é a versão colorida (128 px) e `Nm.svg`, a mini monocromática (64 px), usada nos tamanhos pequenos e no checklist impresso. Para trocar um ícone, basta substituir o arquivo com o mesmo nome.

| Nº | Onde aparece |
|---|---|
| 1 a 5 | Indicadores de cada edição: máxima, mínima, chuva, UV, rajadas |
| 6 a 13 | Cartões de risco: calor, desidratação, UV, raios, barraca alagada, hipotermia, vento com poeira, mosquitos |
| 14 a 18 | Grupos do checklist: água e calor, sol, chuva e roupa seca (capa de chuva), barraca e noite, pele e saúde (o 14 também na aba "O que levar") |
| 19a, 19b, 19c | Alertas de rajada, UV e chuva (o alerta de calor usa o 6 e o de trovoada, o 9) |
| 20 | Seção "Em emergência" |
| 21a, 21b | Abas Alpha e Ômega |

## Ajustes comuns

- **Coordenada do local:** `data/climatologia.json → local.lat/lon`. Centro do Parque do Peão no OpenStreetMap (−20,508, −48,595).
- **Datas das edições:** `data/climatologia.json → edicoes`.
- **Estimativa climatológica:** `data/climatologia.json → estimativa_base`.
- **Limites do alerta:** `data/climatologia.json → alertas` (`rajada_kmh`, `uv`, `chuva_mm`, `sensacao_c`, `trovoada_codigo`).
- **Versão do d3:** fixada em 7.9.0 com hash SRI em `index.html`. Ao trocar, recalcule o hash: `curl -sL URL | openssl dgst -sha384 -binary | base64`.
- **Fim da rotina:** `FIM` no passo "Desligar a rotina depois do evento" do workflow. Para religar: Actions → Atualizar previsão e publicar → Enable workflow.
- **Horário da rotina:** `cron` em `.github/workflows/atualizar.yml` (em UTC).

## Avisos

- Este é um guia **não oficial** e não usa o logo do evento. O endereço fica no domínio do GitHub Pages.
- Dados de previsão: Open-Meteo, licença CC BY 4.0, para uso não comercial sem chave de API.
- O GitHub desativa rotinas agendadas em repositórios sem atividade por 60 dias. Aqui os commits diários evitam isso, e depois do evento a rotina se desliga sozinha.
