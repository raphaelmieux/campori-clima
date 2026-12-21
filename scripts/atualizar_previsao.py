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
"""
import argparse
import datetime as dt
import json
import pathlib
import statistics
import sys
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
    ]
    return [{"tipo": t, "valor": v, "limite": lim}
            for t, v, lim in regras if v is not None and lim is not None and v > lim]


def buscar_open_meteo(lat, lon):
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
        ]),
        "hourly": "relative_humidity_2m,wind_speed_10m",
    }
    url = "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "campori-clima (github actions)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r), url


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
            "ur": [], "vento": [],
        }
    h = resp.get("hourly", {})
    for i, t in enumerate(h.get("time", [])):
        dia, hora = t[:10], int(t[11:13])
        if dia not in out:
            continue
        ur = (h.get("relative_humidity_2m") or [None])[i] if i < len(h.get("relative_humidity_2m") or []) else None
        vt = (h.get("wind_speed_10m") or [None])[i] if i < len(h.get("wind_speed_10m") or []) else None
        if ur is not None:
            out[dia]["ur"].append((hora, ur))
        if vt is not None and 8 <= hora <= 20:  # vento medio no periodo de atividades
            out[dia]["vento"].append(vt)
    return out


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
                linha.update({
                    "origem": "previsao",
                    "tmax_lo": arred(p["tmax"]), "tmax_hi": arred(p["tmax"]),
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
                })
            else:
                linha.update({"origem": "climatologia", "chuva_mm": None, "uv_ceu_aberto": None})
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
            resp, url = buscar_open_meteo(lat, lon)
            prev = indexar_previsao(resp)
        except Exception as e:  # sem rede ou API fora: mantem climatologia
            erro = f"{type(e).__name__}: {e}"
            print("Aviso: previsao indisponivel, usando climatologia.", erro, file=sys.stderr)

    dias = montar(clima, prev, hoje)
    n_prev = sum(1 for d in dias if d["origem"] == "previsao")
    n_alerta = len({d["data"] for d in dias if d["alertas"]})
    saida = {
        "gerado_em": agora.isoformat(timespec="minutes"),
        "local": clima["local"],
        "fonte_previsao": "Open-Meteo (modelos numéricos combinados)" if n_prev else None,
        "url_consulta": url,
        "erro_consulta": erro,
        "dias_com_previsao": n_prev,
        "dias_com_alerta": n_alerta,
        "dias": dias,
    }
    SAIDA.write_text(json.dumps(saida, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"OK: {len(dias)} dias, {n_prev} com previsao de modelo, {n_alerta} data(s) com alerta -> {SAIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
