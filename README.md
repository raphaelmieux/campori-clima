# Guia do Clima · VI Campori DSA 2027

Este é um site estático com o clima e as orientações de proteção para as edições **Alpha** (4–11/jan) e **Ômega** (11–18/jan) do VI Campori de Desbravadores da DSA, no Parque do Peão, em Barretos (SP).

O site é publicado no GitHub Pages e **se atualiza sozinho**, de dois jeitos:

1. **Rotina diária (GitHub Actions):** duas vezes por dia, `scripts/atualizar_previsao.py` consulta a API do [Open-Meteo](https://open-meteo.com) e regenera `data/previsao.json`. Os dias que estão a até 16 dias de distância recebem a previsão dos modelos numéricos. Os mais distantes ficam com a estimativa climatológica. Depois a rotina faz commit dos dados e publica o site.
2. **Ao abrir a página:** o navegador do visitante consulta o Open-Meteo de novo e, se conseguir, atualiza os dias na hora. Se não conseguir, a página usa o JSON da última rotina.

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
scripts/atualizar_previsao.py   gerador (só biblioteca padrão do Python)
.github/workflows/atualizar.yml rotina diária + publicação no Pages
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
| 14, 15, 17, 18 | Grupos do checklist: água e calor, sol, barraca e noite, pele e saúde (o 14 também na aba "O que levar") |
| 19a, 19b, 19c | Alertas de rajada, UV e chuva |
| 20 | Seção "Em emergência" |
| 21a, 21b | Abas Alpha e Ômega |

## Ajustes comuns

- **Coordenada do local:** `data/climatologia.json → local.lat/lon`. A atual é aproximada.
- **Datas das edições:** `data/climatologia.json → edicoes`.
- **Estimativa climatológica:** `data/climatologia.json → estimativa_base`.
- **Limites do alerta:** `data/climatologia.json → alertas` (`rajada_kmh`, `uv`, `chuva_mm`).
- **Horário da rotina:** `cron` em `.github/workflows/atualizar.yml` (em UTC).

## Próximas melhorias (anotadas, ainda não feitas)

- **Domínio próprio**, se a organização do clube quiser (GitHub Pages aceita domínio personalizado em Settings → Pages → Custom domain).
- **Logo oficial** só com autorização da organização do Campori.
- **Ícone de capa de chuva** para o grupo "Chuva e roupa seca" do checklist (o 16, guarda-chuva, não foi usado porque a página recomenda capa, não guarda-chuva, em temporal com raios).

## Avisos

- Este é um guia **não oficial** e não usa o logo do evento. Para usar a marca, peça autorização à organização.
- Dados de previsão: Open-Meteo, licença CC BY 4.0, para uso não comercial sem chave de API.
- O GitHub desativa rotinas agendadas em repositórios sem atividade por 60 dias. Aqui os commits diários evitam isso, mas depois do evento a rotina pode ser desligada.
