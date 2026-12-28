#!/usr/bin/env python3
"""Gera data/previsao.json para o guia de clima do Campori DSA 2027.

Para cada dia das edicoes Alpha e Omega:
  * se o dia estiver dentro do horizonte de previsao do Open-Meteo (ate 16 dias),
    usa a previsao numerica do modelo (origem = "previsao");
  * caso contrario, usa a estimativa climatologica de data/climatologia.json
    (origem = "climatologia").

Somente biblioteca padrao. Uso:
    python scripts/atualizar_previsao.py              # busca no Open-Meteo
    python scripts/atualizar_previsao.py --offline    # so climatologia
    python scripts/atualizar_previsao.py --resposta arquivo.json  # teste com resposta salva
    python scripts/atualizar_previsao.py --offline --saida /tmp/x.json  # grava em outro arquivo (testes)
"""
import argparse
import datetime as dt
import json
import pathlib
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

RAIZ = pathlib.Path(__file__).resolve().parent.parent
CLIMA = RAIZ / "data" / "climatologia.json"
SAIDA = RAIZ / "data" / "previsao.json"
FUSO = dt.timezone(dt.timedelta(hours=-3))  # America/Sao_Paulo (sem horario de verao)
DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]


def classe_vento(kmh, escala):
    """Classifica uma velocidade (km/h) na escala agrupada de Beaufort."""
    if kmh is None:
        return None
    for c in escala:
        if c["de_kmh"] <= kmh < c["ate_kmh"]:
            return c["classe"]
    return escala[-1]["classe"]


def faixa_classe(lo, hi, escala):
    """Classe de uma faixa: 'Forte' ou 'Forte a muito forte'."""
    a, b = classe_vento(lo, escala), classe_vento(hi, escala)
    if a is None or a == b:
        return b
    return f"{a} a {b.lower()}"


def calcular_alertas(linha, limites):
    """Lista de alertas de um dia com previsao de modelo (estritamente acima do limite).

    Mesma regra de alertasDe() em assets/app.js. A estimativa climatologica nao dispara alerta.
    """
    if linha.get("origem") != "previsao" or not limites:
        return []
    regras = [
        ("rajada", linha.get("raj_hi"), limites.get("rajada_kmh")),
        ("uv", linha.get("uv_hi"), limites.get("uv")),
        ("chuva", linha.get("chuva_mm"), limites.get("chuva_mm")),
        ("calor", linha.get("sens_hi"), limites.get("sensacao_c")),
    ]
    out = [{"tipo": t, "valor": v, "limite": lim}
           for t, v, lim in regras if v is not None and lim is not None and v > lim]
    # trovoada: codigo de tempo da OMM a partir do limite (95 = trovoada, 96 e 99 = com granizo)
    cod, lim = linha.get("codigo"), limites.get("trovoada_codigo")
    if cod is not None and lim is not None and cod >= lim:
        out.append({"tipo": "trovoada", "valor": cod, "limite": lim})
    return out


def dias_passados(clima, hoje):
    """Quantos dias do evento ja passaram (ate 16): pedidos ao Open-Meteo com past_days,
    para que os dias vividos guardem o dado do modelo em vez de voltar a estimativa."""
    inicio = min(dt.date.fromisoformat(e["inicio"]) for e in clima["edicoes"])
    return max(0, min(16, (hoje - inicio).days))


def buscar_open_meteo(lat, lon, past_days=0, tentativas=3, espera=10):
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": "America/Sao_Paulo",
        "forecast_days": 16,
        "wind_speed_unit": "kmh",
        "daily": ",".join([
            "temperature_2m_max", "temperature_2m_min",
            "precipitation_sum", "precipitation_probability_max",
            "wind_gusts_10m_max", "uv_index_max", "uv_index_clear_sky_max",
            "apparent_temperature_max", "weather_code",
        ]),
        "hourly": "relative_humidity_2m,wind_speed_10m,temperature_2m,uv_index,precipitation_probability,precipitation,wind_gusts_10m",
    }
    if past_days:
        params["past_days"] = past_days
    url = "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "campori-clima (github actions)"})
    # ate 3 tentativas em limite de uso (429), erro do servidor (5xx) ou falha de rede,
    # com espera crescente (10 s, depois 30 s)
    for n in range(1, tentativas + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r), url
        except urllib.error.HTTPError as e:
            if n == tentativas or not (e.code == 429 or e.code >= 500):
                raise
            motivo = f"HTTP {e.code}"
        except (urllib.error.URLError, TimeoutError) as e:
            if n == tentativas:
                raise
            motivo = type(e).__name__
        pausa = espera * (3 ** (n - 1))
        print(f"Aviso: tentativa {n} falhou ({motivo}); nova tentativa em {pausa} s.", file=sys.stderr)
        time.sleep(pausa)


def indexar_previsao(resp):
    """Transforma a resposta do Open-Meteo em {data_iso: {...}}."""
    out = {}
    d = resp.get("daily", {})
    for i, dia in enumerate(d.get("time", [])):
        def v(k):
            arr = d.get(k) or []
            return arr[i] if i < len(arr) else None
        out[dia] = {
            "tmax": v("temperature_2m_max"),
            "tmin": v("temperature_2m_min"),
            "chuva_mm": v("precipitation_sum"),
            "chuva_prob": v("precipitation_probability_max"),
            "rajada": v("wind_gusts_10m_max"),
            "uv": v("uv_index_max"),
            "uv_ceu_aberto": v("uv_index_clear_sky_max"),
            "sens": v("apparent_temperature_max"),
            "codigo": v("weather_code"),
            "ur": [], "vento": [],
            "horas": {"t": [None] * 24, "uv": [None] * 24, "p": [None] * 24, "mm": [None] * 24, "v": [None] * 24, "r": [None] * 24},
        }
    h = resp.get("hourly", {})
    for i, t in enumerate(h.get("time", [])):
        dia, hora = t[:10], int(t[11:13])
        if dia not in out:
            continue
        def hv(k):
            arr = h.get(k) or []
            return arr[i] if i < len(arr) else None
        ur, vt = hv("relative_humidity_2m"), hv("wind_speed_10m")
        horas = out[dia]["horas"]
        horas["t"][hora] = arred(hv("temperature_2m"))
        horas["uv"][hora] = arred(hv("uv_index"), 1)
        horas["p"][hora] = arred(hv("precipitation_probability"))
        horas["mm"][hora] = arred(hv("precipitation"), 1)
        horas["v"][hora] = arred(vt)
        horas["r"][hora] = arred(hv("wind_gusts_10m"))
        if ur is not None:
            out[dia]["ur"].append((hora, ur))
        if vt is not None and 8 <= hora <= 20:  # vento medio no periodo de atividades
            out[dia]["vento"].append(vt)
    return out


# A maxima diaria do modelo as vezes passa muito da maior temperatura hora a hora do mesmo dia
# (ex.: 39 °C no dia contra 32 °C nas horas). Acima de TMAX_FOLGA graus, vale a maior hora,
# que e o que aparece no grafico do dia. Mesma regra em app.js (tmaxCoerente).
TMAX_FOLGA = 2


def tmax_coerente(p):
    t = [x for x in p["horas"]["t"] if x is not None]
    if p["tmax"] is None or len(t) < 20:
        return p["tmax"]
    return max(t) if p["tmax"] - max(t) > TMAX_FOLGA else p["tmax"]


def arred(x, n=0):
    return None if x is None else round(float(x), n) if n else int(round(float(x)))


def montar(clima, prev, hoje):
    base = clima["estimativa_base"]
    escala = clima["vento_escala"]
    dias = []
    for ed in clima["edicoes"]:
        ini = dt.date.fromisoformat(ed["inicio"])
        fim = dt.date.fromisoformat(ed["fim"])
        p_ini = dt.date.fromisoformat(ed["programacao_inicio"])
        p_fim = dt.date.fromisoformat(ed["programacao_fim"])
        d = ini
        while d <= fim:
            iso = d.isoformat()
            linha = {
                "id": f"{ed['id']}-{iso}", "edicao": ed["nome"], "edicao_id": ed["id"],
                "data": iso, "dia": f"{DIAS_SEMANA[d.weekday()]} {d.day}/{d.month}",
                "curto": f"{d.day}/{d.month}",
                "programacao": p_ini <= d <= p_fim,
            }
            p = prev.get(iso)
            if p and p["tmax"] is not None:
                urs = [u for _, u in p["ur"]]
                tarde = [u for h, u in p["ur"] if 12 <= h <= 17] or urs
                madr = [u for h, u in p["ur"] if 0 <= h <= 7] or urs
                vento = statistics.mean(p["vento"]) if p["vento"] else None
                tmax = tmax_coerente(p)
                linha.update({
                    "origem": "previsao",
                    "tmax_lo": arred(tmax), "tmax_hi": arred(tmax),
                    "tmin_lo": arred(p["tmin"]), "tmin_hi": arred(p["tmin"]),
                    "chuva_lo": arred(p["chuva_prob"]), "chuva_hi": arred(p["chuva_prob"]),
                    "chuva_mm": arred(p["chuva_mm"], 1),
                    "ur_tarde_lo": arred(min(tarde)) if tarde else None, "ur_tarde_hi": arred(min(tarde)) if tarde else None,
                    "ur_madr_lo": arred(max(madr)) if madr else None, "ur_madr_hi": arred(max(madr)) if madr else None,
                    "vento_lo": arred(vento), "vento_hi": arred(vento),
                    "raj_lo": arred(p["rajada"]), "raj_hi": arred(p["rajada"]),
                    "uv_lo": arred(p["uv"], 1), "uv_hi": arred(p["uv"], 1),
                    "uv_nub_lo": None, "uv_nub_hi": None,
                    "uv_ceu_aberto": arred(p["uv_ceu_aberto"], 1),
                    "sens_hi": arred(p["sens"]),
                    "codigo": None if p["codigo"] is None else int(p["codigo"]),
                })
            else:
                linha.update({"origem": "climatologia", "chuva_mm": None, "uv_ceu_aberto": None,
                              "sens_hi": None, "codigo": None})
                linha.update({k: v for k, v in base.items()})
            linha["vento_classe"] = faixa_classe(linha.get("vento_lo"), linha.get("vento_hi"), escala)
            linha["rajada_classe"] = faixa_classe(linha.get("raj_lo"), linha.get("raj_hi"), escala)
            linha["alertas"] = calcular_alertas(linha, clima.get("alertas"))
            dias.append(linha)
            d += dt.timedelta(days=1)
    return dias


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="nao consulta a API; so climatologia")
    ap.add_argument("--resposta", help="usa uma resposta do Open-Meteo salva em arquivo (teste)")
    ap.add_argument("--hoje", help="data de referencia AAAA-MM-DD (teste)")
    ap.add_argument("--saida", help="arquivo de saida (padrao: data/previsao.json)")
    args = ap.parse_args()

    clima = json.loads(CLIMA.read_text(encoding="utf-8"))
    agora = dt.datetime.now(FUSO)
    hoje = dt.date.fromisoformat(args.hoje) if args.hoje else agora.date()
    lat, lon = clima["local"]["lat"], clima["local"]["lon"]

    prev, url, erro = {}, None, None
    if args.resposta:
        prev = indexar_previsao(json.loads(pathlib.Path(args.resposta).read_text(encoding="utf-8")))
    elif not args.offline:
        try:
            resp, url = buscar_open_meteo(lat, lon, dias_passados(clima, hoje))
            prev = indexar_previsao(resp)
        except Exception as e:  # sem rede ou API fora: mantem climatologia
            erro = f"{type(e).__name__}: {e}"
            print("Aviso: previsao indisponivel, usando climatologia.", erro, file=sys.stderr)

    dias = montar(clima, prev, hoje)
    n_prev = sum(1 for d in dias if d["origem"] == "previsao")
    n_alerta = len({d["data"] for d in dias if d["alertas"]})
    # hora a hora (temperatura, UV, chance de chuva, chuva em mm, vento e rajada) dos dias do evento com previsao de modelo
    datas = {d["data"] for d in dias if d["origem"] == "previsao"}
    horario = {k: v["horas"] for k, v in sorted(prev.items()) if k in datas and any(x is not None for x in v["horas"]["t"])}
    saida = {
        "gerado_em": agora.isoformat(timespec="minutes"),
        "local": clima["local"],
        "fonte_previsao": "Open-Meteo (modelos numéricos combinados)" if n_prev else None,
        "url_consulta": url,
        "erro_consulta": erro,
        "dias_com_previsao": n_prev,
        "dias_com_alerta": n_alerta,
        "dias": dias,
        "horario": horario,
    }
    destino = pathlib.Path(args.saida).resolve() if args.saida else SAIDA
    texto = json.dumps(saida, ensure_ascii=False, indent=1)
    # horario em uma linha por dia, para o arquivo nao crescer demais
    for k, v in horario.items():
        bloco = json.dumps(v, ensure_ascii=False, indent=1).replace("\n", "\n  ")
        texto = texto.replace(f'"{k}": {bloco}', f'"{k}": {json.dumps(v, ensure_ascii=False)}')
    destino.write_text(texto + "\n", encoding="utf-8")
    print(f"OK: {len(dias)} dias, {n_prev} com previsao de modelo, {n_alerta} data(s) com alerta -> {destino}")


if __name__ == "__main__":
    main()
