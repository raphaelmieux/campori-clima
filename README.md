# Guia do Clima · VI Campori DSA 2027

Este é um site estático com o clima e as orientações de proteção para as edições **Alpha** (4–11/jan) e **Ômega** (11–18/jan) do VI Campori de Desbravadores da DSA, no Parque do Peão, em Barretos (SP).

O site é publicado no GitHub Pages e **se atualiza sozinho**, de dois jeitos:

1. **Rotina diária (GitHub Actions):** duas vezes por dia, `scripts/atualizar_previsao.py` consulta a API do [Open-Meteo](https://open-meteo.com) e regenera `data/previsao.json`. Os dias que estão a até 16 dias de distância recebem a previsão dos modelos numéricos. Os mais distantes ficam com a estimativa climatológica. Depois a rotina faz commit dos dados e publica o site.
2. **Ao abrir a página:** se o JSON da rotina tiver mais de 3 horas, o navegador consulta o Open-Meteo e atualiza os dias na hora. A resposta fica guardada no aparelho por 1 hora, para poupar o limite gratuito da API. Se não conseguir, a página usa o JSON da última rotina.

### Sem internet no acampamento

Quem abre o site uma vez com internet passa a ter o guia no aparelho. O `sw.js` (service worker) guarda a página, os ícones, as fontes, o d3 e os últimos dados. Sem sinal, a página abre com o aviso "Sem internet · dados salvos de…", e o checklist continua funcionando. No celular, dá para usar **Adicionar à tela inicial** (`manifest.webmanifest`).

### Compartilhamento

O link mostra uma prévia com imagem no WhatsApp e nas redes (`assets/og-imagem.png`, 1200×630).

### Alerta de tempo severo

Quando a **previsão de modelo** de algum dia passa de **rajadas acima de 60 km/h**, **UV acima de 11** ou **chuva acima de 30 mm**, a página mostra um alerta em destaque no topo, com os dias e o que fazer em cada caso. Também mostra um aviso dentro da aba da edição e destaca os valores nos gráficos e na tabela. A estimativa climatológica não dispara alerta. A regra existe em `scripts/atualizar_previsao.py` (`calcular_alertas`) e em `assets/app.js` (`alertasDe`), para valer também na atualização ao vivo.

### Checklist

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
.github/workflows/atualizar.yml rotina diária + publicação no Pages (só os arquivos do site)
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

## Ícones

Ficam em `assets/icones/`, com o número da lista original. `N.svg` é a versão colorida (128 px) e `Nm.svg`, a mini monocromática (64 px), usada nos tamanhos pequenos e no checklist impresso. Para trocar um ícone, basta substituir o arquivo com o mesmo nome.

| Nº | Onde aparece |
|---|---|
| 1 a 5 | Indicadores de cada edição: máxima, mínima, chuva, UV, rajadas |
| 6 a 13 | Cartões de risco: calor, desidratação, UV, raios, barraca alagada, hipotermia, vento com poeira, mosquitos |
| 14 a 18 | Grupos do checklist: água e calor, sol, chuva e roupa seca (capa de chuva), barraca e noite, pele e saúde (o 14 também na aba "O que levar") |
| 19a, 19b, 19c | Alertas de rajada, UV e chuva |
| 20 | Seção "Em emergência" |
| 21a, 21b | Abas Alpha e Ômega |

## Ajustes comuns

- **Coordenada do local:** `data/climatologia.json → local.lat/lon`. A atual é aproximada.
- **Datas das edições:** `data/climatologia.json → edicoes`.
- **Estimativa climatológica:** `data/climatologia.json → estimativa_base`.
- **Limites do alerta:** `data/climatologia.json → alertas` (`rajada_kmh`, `uv`, `chuva_mm`).
- **Horário da rotina:** `cron` em `.github/workflows/atualizar.yml` (em UTC).

## Próximas melhorias (engatilhadas)

Ordem sugerida. Cada item diz o que fazer, onde mexer e como saber que terminou.

### Otimização

5. **Fixar a versão do d3 e adicionar SRI.**
   - Onde: `index.html`, a tag `<script>` do jsDelivr. Trocar `d3@7` por uma versão exata (por exemplo `d3@7.9.0`) e adicionar `integrity="sha384-…"` e `crossorigin="anonymous"`.
   - Pronto quando: a página carrega com o hash conferido, sem erro no console.
6. **Fontes sem bloquear a página.**
   - Onde: `index.html`. Carregar o CSS do Google Fonts com `media="print" onload="this.media='all'"` e pré-carregar o `.woff2` latin da Fjalla One.
   - Pronto quando: o primeiro conteúdo aparece antes de as fontes chegarem, e os títulos não pulam de lugar.
7. **Ícones abaixo da primeira tela com `loading="lazy"`.**
   - Onde: `index.html`, nos ícones dos cartões de risco, do checklist e da emergência. Os do topo e dos indicadores ficam como estão.
   - Pronto quando: menos requisições na abertura, e o modo offline continua guardando os ícones (o `sw.js` recebe a lista ao terminar de carregar).
8. **Rotina mais frequente durante o evento e nova tentativa na API.**
   - Onde: `.github/workflows/atualizar.yml`, com um cron de 3 em 3 horas entre 3 e 18/jan (removido depois), e `buscar_open_meteo` no script, com até 3 tentativas em 429/5xx e espera crescente.
   - Pronto quando: a rotina roda nos horários novos e uma falha momentânea não derruba a previsão.

### Conteúdo e utilidade

9. **"Hoje e amanhã, hora a hora".**
   - Onde: nova seção em `index.html` e gráfico em `app.js`, a partir dos dados horários (`temperature_2m`, `uv_index`, `precipitation_probability`) gravados pelo script.
   - Pronto quando: mostra as horas mais quentes, as de UV acima de 8 e as de chuva, para encaixar as atividades.
10. **Calor e raios no alerta.**
    - Onde: `climatologia.json → alertas` (por exemplo `sensacao_c: 38`), `calcular_alertas` no script e `alertasDe` no JS, nos dois lugares com a mesma regra. Usar `apparent_temperature_max` e `weather_code` de 95 a 99 (trovoada).
    - Pronto quando: os dois tipos novos aparecem no quadro de alerta, com orientação, e o teste de paridade Python × JS continua igual.
11. **Selo de confiança por dia.**
    - Onde: `app.js`, com "alta" para dias a 1–3 dias de distância, "média" para 4–7 e "baixa" para 8–16. Vai na dica dos gráficos e na tabela.
    - Pronto quando: cada dia com previsão de modelo mostra o selo.
12. **Avisos oficiais.**
    - Onde: `index.html`, perto da seção de emergência. Um link para os avisos do INMET e a dica do SMS da Defesa Civil (enviar o CEP para 40199).
    - Pronto quando: os dois aparecem e os links abrem.
13. **Conferir a coordenada do Parque do Peão.**
    - Onde: `data/climatologia.json → local.lat/lon`, hoje aproximada.
    - Pronto quando: a coordenada está conferida num mapa e a nota de "aproximada" foi tirada.

### Qualidade e manutenção

14. **Testes automáticos no repositório.**
    - Onde: pasta `teste/e2e/` com testes em Playwright e um workflow que roda a cada envio. Eles cobrem os alertas iguais no Python e no JS, o checklist impresso em 1 página (A4 a A6), a ausência de ícone quebrado, o funcionamento offline e o limite de consultas ao Open-Meteo.
    - Pronto quando: um envio que quebre qualquer um desses itens falha no Actions.
15. **Depois do evento:** desligar a rotina (Actions → Atualizar previsão e publicar → … → Disable workflow).

### Atividade educativa (BNCC)

16. **Bloco "Entenda a previsão"**, para unidades e clubes (10 a 15 anos, em geral do 5º ao 9º ano).
    - Ligação com a BNCC: Ciências EF08CI15 (variáveis da previsão do tempo) e EF08CI14 (climas e circulação atmosférica), Geografia EF06GE03 (tempo atmosférico e padrões climáticos) e Matemática (leitura de gráficos e tabelas). Conferir os códigos no documento oficial antes de usar em material formal.
    - Proposta: comparar a estimativa com o que de fato aconteceu em cada dia do Campori.

## Avisos

- Este é um guia **não oficial** e não usa o logo do evento. O endereço fica no domínio do GitHub Pages.
- Dados de previsão: Open-Meteo, licença CC BY 4.0, para uso não comercial sem chave de API.
- O GitHub desativa rotinas agendadas em repositórios sem atividade por 60 dias. Aqui os commits diários evitam isso, mas depois do evento a rotina pode ser desligada.
