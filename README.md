# Guia do Clima · VI Campori DSA 2027

Este é um site estático com o clima e as orientações de proteção para as edições **Alpha** (4–11/jan) e **Ômega** (11–18/jan) do VI Campori de Desbravadores da DSA, no Parque do Peão, em Barretos (SP).

O site é publicado no GitHub Pages e **se atualiza sozinho**, de dois jeitos:

1. **Rotina diária (GitHub Actions):** duas vezes por dia, `scripts/atualizar_previsao.py` consulta a API do [Open-Meteo](https://open-meteo.com) e regenera `data/previsao.json`. Os dias que estão a até 16 dias de distância recebem a previsão dos modelos numéricos. Os mais distantes ficam com a estimativa climatológica. Depois a rotina faz commit dos dados e publica o site.
2. **Ao abrir a página:** o navegador do visitante consulta o Open-Meteo de novo e, se conseguir, atualiza os dias na hora. Se não conseguir, a página usa o JSON da última rotina.

## Estrutura

```
index.html                 página
assets/style.css           visual (identidade inspirada no site do Campori)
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

## Ajustes comuns

- **Coordenada do local:** `data/climatologia.json → local.lat/lon`. A atual é aproximada.
- **Datas das edições:** `data/climatologia.json → edicoes`.
- **Estimativa climatológica:** `data/climatologia.json → estimativa_base`.
- **Horário da rotina:** `cron` em `.github/workflows/atualizar.yml` (em UTC).

## Próximas melhorias (anotadas, ainda não feitas)

- **Domínio próprio**, se a organização do clube quiser (GitHub Pages aceita domínio personalizado em Settings → Pages → Custom domain).
- **Alerta em destaque** quando a previsão de algum dia tiver **rajadas acima de 60 km/h**, **UV acima de 11** ou **chuva acima de 30 mm**. Lembrar que o cálculo existe em dois lugares (`scripts/atualizar_previsao.py` e a função `aplicar` em `assets/app.js`).
- **Logo oficial** só com autorização da organização do Campori.

## Avisos

- Este é um guia **não oficial** e não usa o logo do evento. Para usar a marca, peça autorização à organização.
- Dados de previsão: Open-Meteo, licença CC BY 4.0, para uso não comercial sem chave de API.
- O GitHub desativa rotinas agendadas em repositórios sem atividade por 60 dias. Aqui os commits diários evitam isso, mas depois do evento a rotina pode ser desligada.
