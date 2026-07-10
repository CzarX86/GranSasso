#!/usr/bin/env python3
"""Gran Sasso UI — CRUD completo via browser.
Roda com: python3 ui.py
Abre em: http://localhost:8765
"""
import os
import sys
import signal
import atexit
import time
import threading
import subprocess

import http.server
import json
import sqlite3
import urllib.parse
from datetime import date, timedelta

DB = "/Users/juliocezar/Dev/GranSasso_Admin/gran-sasso.db"
PORT = int(os.environ.get("GRAN_SASSO_PORT", "8765"))

# ── preços fixos (pro reembolso) ──
PRECO_FUBAZAO = 1.60
PRECO_FARELO = 2.58
PRECO_QUIRERA = 1.60
CUSTO_KG_RACAO = (80/100 * PRECO_FUBAZAO) + (20/100 * PRECO_FARELO)

def custo_kg_racao():
    ins = {r["id"]: r for r in q("SELECT id, nome, custo_medio FROM insumos WHERE ativo=1")}
    fb = next((i["custo_medio"] or PRECO_FUBAZAO for i in ins.values() if "fubaz" in i["nome"].lower()), PRECO_FUBAZAO)
    fs = next((i["custo_medio"] or PRECO_FARELO for i in ins.values() if "farelo" in i["nome"].lower()), PRECO_FARELO)
    return (0.8 * fb) + (0.2 * fs)
P = {"leitoes": 0.04, "terminacao": 0.03, "porca": 0.025, "cachaco": 0.02,
     "galinha": 0.12, "pato": 0.15, "marreco": 0.10}
PRECO_CARNE_PORCO = 30  # R$/kg carcaça

# Preços de venda padrão por fase
PRECOS_PADRAO = {
    "leitoes":    {"preco": 25, "tipo": "kg"},
    "terminacao": {"preco": 15, "tipo": "kg"},
    "porca":      {"preco": 15, "tipo": "kg", "a_partir": (150, 12)},
    "cachaco":    {"preco": 15, "tipo": "kg", "a_partir": (150, 12)},
    "galinha":    {"preco": 70, "tipo": "un"},
    "pato":       {"preco": 90, "tipo": "un"},
    "marreco":    {"preco": 120, "tipo": "un"},
}


def preco_venda_animal(nome, especie, peso, preco_venda=None, preco_tipo=None):
    """Retorna (preco_venda, tipo, valor_vivo, valor_carne) para um animal."""
    fase = classificar(nome, especie, peso, "")
    padrao = PRECOS_PADRAO.get(fase, {})
    pv = preco_venda if preco_venda is not None else padrao.get("preco", 0)
    tp = preco_tipo if preco_tipo else padrao.get("tipo", "kg")
    # Tiered pricing for porca/cachaco
    a_partir = padrao.get("a_partir")
    if a_partir and peso and peso > a_partir[0] and (preco_venda is None or preco_venda == padrao["preco"]):
        pv = a_partir[1]
        tp = "kg"
    return pv, tp


def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    return c


def q(sql, params=()):
    c = db()
    rows = c.execute(sql, params).fetchall()
    c.close()
    return [dict(r) for r in rows]


def qw(sql, params=()):
    c = db()
    cur = c.execute(sql, params)
    rid = cur.lastrowid
    c.commit()
    c.close()
    return rid


def classificar(nome, especie, peso, obs):
    nl = nome.lower()
    el = especie.lower()
    ol = (obs or "").lower()
    if el in ("galinha",): return "galinha"
    if el in ("pato",): return "pato"
    if el in ("marreco",): return "marreco"
    if "cacha" in nl: return "cachaco"
    if "porca" in nl or "matriz" in nl: return "porca"
    if "leit" in nl or "crescimento" in ol: return "leitoes"
    if "termin" in nl: return "terminacao"
    return "leitoes" if peso and peso < 50 else "terminacao"


def calc_animal(qtd, fase, peso=None):
    rate = P[fase]
    if fase in ("galinha", "pato", "marreco"):
        total = qtd * rate  # fixo por cabeça — 100% quirera
    else:
        total = qtd * (peso or 1) * rate  # % do peso vivo — 100% ração
    if fase in ("galinha", "pato", "marreco"):
        return total, 0, total  # aves: só quirera
    r = total  # porcos: 100% ração (sem quirera)
    q = 0
    return total, r, q


def dados_reembolso():
    animais = q("SELECT * FROM animais WHERE status='ativo'")
    julio = {}
    luiz = {}
    for a in animais:
        fase = classificar(a["nome"], a["especie"], a["peso_medio_kg"], a["observacoes"])
        qtd = a["quantidade"]
        dono = a["dono"] or "julio"
        t, r, qq = calc_animal(qtd, fase, a["peso_medio_kg"])
        item = {"qtd": qtd, "fase": fase, "total": round(t, 2),
                "racao": round(r, 2), "quirera": round(qq, 2)}
        if dono == "luiz":
            luiz.setdefault(fase, []).append(item)
        else:
            julio.setdefault(fase, []).append(item)

    def soma(acc):
        racao = sum(i["racao"] for items in acc.values() for i in items)
        quirera = sum(i["quirera"] for items in acc.values() for i in items)
        return round(racao, 2), round(quirera, 2)

    jr, jq = soma(julio)
    lr, lq = soma(luiz)
    total = round(jr + jq + lr + lq, 2)
    pct_luiz = round((lr + lq) / total * 100, 1) if total > 0 else 0
    ckr = custo_kg_racao()
    custo_luiz_dia = (lr * ckr) + (lq * PRECO_QUIRERA)
    custo_total_dia = (jr + lr) * ckr + (jq + lq) * PRECO_QUIRERA

    return {
        "julio": {"itens": list(julio.items()), "racao": jr, "quirera": jq,
                  "total": round(jr + jq, 2)},
        "luiz": {"itens": list(luiz.items()), "racao": lr, "quirera": lq,
                 "total": round(lr + lq, 2)},
        "geral": {"total": total},
        "pct_luiz": pct_luiz,
        "custo_racao_kg": round(ckr, 3),
        "custo_quirera_kg": PRECO_QUIRERA,
        "custo_luiz_dia": round(custo_luiz_dia, 2),
        "custo_luiz_30": round(custo_luiz_dia * 30, 2),
        "custo_luiz_31": round(custo_luiz_dia * 31, 2),
        "custo_total_dia": round(custo_total_dia, 2),
        "custo_total_mes": round(custo_total_dia * 30, 2),
    }


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        try:
            if path == "" or path == "/":
                self.send_html(HTML)
            elif path == "/api/animais":
                rows = q("SELECT * FROM animais")
                for r in rows:
                    pv, pt = preco_venda_animal(
                        r["nome"], r["especie"], r["peso_medio_kg"],
                        r.get("preco_venda"), r.get("preco_tipo"))
                    r["preco_venda"] = pv
                    r["preco_tipo"] = pt
                    if pt == "kg":
                        peso_total = r["quantidade"] * (r["peso_medio_kg"] or 0)
                        r["valor_vivo"] = round(peso_total * pv, 2)
                        r["valor_carne"] = round(peso_total * PRECO_CARNE_PORCO, 2) if r["especie"] == "porco" else r["valor_vivo"]
                    else:
                        r["valor_vivo"] = round(r["quantidade"] * pv, 2)
                        r["valor_carne"] = r["valor_vivo"]
                self.json(rows)
            elif path.startswith("/api/animais/") and len(path.split("/")) == 4:
                aid = int(path.split("/")[3])
                rows = q("SELECT * FROM animais WHERE id=?", (aid,))
                self.json(rows[0] if rows else {})
            elif path.startswith("/api/animais/movimentos/"):
                aid = int(path.split("/")[4])
                self.json(q("SELECT * FROM mov_animais WHERE animal_id=? ORDER BY data DESC, id DESC", (aid,)))
            elif path == "/api/insumos":
                self.json(q("SELECT * FROM insumos"))
            elif path.startswith("/api/insumos/") and path.endswith("/historico"):
                iid = int(path.split("/")[3])
                hist = q("SELECT m.*, i.nome as insumo_nome FROM mov_insumos m JOIN insumos i ON m.insumo_id=i.id WHERE m.insumo_id=? ORDER BY m.data DESC, m.id DESC", (iid,))
                self.json(hist)
            elif path == "/api/estoque-historico":
                insumos = q("SELECT id, nome, estoque_kg FROM insumos WHERE ativo=1")
                ins_ids = [i["id"] for i in insumos]
                if not ins_ids:
                    self.json({"insumos": [], "series": []})
                    return
                ph = ",".join("?" * len(ins_ids))
                movs = q(f"SELECT data, insumo_id, tipo, quantidade_kg FROM mov_insumos WHERE insumo_id IN ({ph}) ORDER BY data, id", ins_ids)
                precos = q(f"SELECT data, insumo_id, preco_kg, quantidade_kg FROM precos WHERE insumo_id IN ({ph}) ORDER BY data, id", ins_ids)
                # If no mov_insumos data, use precos as virtual entrada movements
                if not movs and precos:
                    for p in precos:
                        if p["quantidade_kg"]:
                            movs.append({"data": p["data"], "insumo_id": p["insumo_id"], "tipo": "entrada", "quantidade_kg": p["quantidade_kg"]})
                # Calculate initial stock: current - sum of all movements = historical starting point
                stock = {}
                for i in insumos:
                    total_mov = sum(m["quantidade_kg"] for m in movs if m["insumo_id"] == i["id"])
                    stock[i["id"]] = round((i["estoque_kg"] or 0) - total_mov, 2)
                ult_p = {i["id"]: 0.0 for i in insumos}
                series = []
                mi = pi = 0
                while mi < len(movs):
                    dt = movs[mi]["data"]
                    while mi < len(movs) and movs[mi]["data"] == dt:
                        m = movs[mi]
                        # quantidade_kg already signed: + for entrada, - for saida
                        stock[m["insumo_id"]] = round(stock[m["insumo_id"]] + m["quantidade_kg"], 2)
                        mi += 1
                    while pi < len(precos) and precos[pi]["data"] <= dt:
                        ult_p[precos[pi]["insumo_id"]] = precos[pi]["preco_kg"]
                        pi += 1
                    tv = sum(stock[i["id"]] * (ult_p[i["id"]] or 0) for i in insumos)
                    tk = sum(stock[i["id"]] for i in insumos)
                    series.append({
                        "data": dt,
                        "estoque": {str(i["id"]): stock[i["id"]] for i in insumos},
                        "preco_medio": round(tv / tk, 4) if tk > 0 else 0
                    })
                self.json({"insumos": [{"id": i["id"], "nome": i["nome"]} for i in insumos], "series": series})
            elif path == "/api/precos":
                self.json(q("""
                    SELECT p.*, i.nome as insumo_nome
                    FROM precos p JOIN insumos i ON p.insumo_id = i.id
                    ORDER BY p.data DESC
                """))
            elif path == "/api/formulas":
                self.json(q("SELECT * FROM formulas"))
            elif path.startswith("/api/formulas/") and len(path.split("/")) == 4:
                fid = int(path.split("/")[3])
                f = q("SELECT * FROM formulas WHERE id=?", (fid,))
                itens = q("""
                    SELECT fi.*, i.nome as insumo_nome
                    FROM formula_itens fi JOIN insumos i ON fi.insumo_id = i.id
                    WHERE fi.formula_id=?
                """, (fid,))
                self.json({"formula": f[0] if f else None, "itens": itens})
            elif path == "/api/producao":
                rows = q("""
                    SELECT r.*, f.nome as formula_nome
                    FROM racao_produzida r JOIN formulas f ON r.formula_id = f.id
                    ORDER BY r.data DESC, r.id DESC
                """)
                cache = {}
                for row in rows:
                    fid = row["formula_id"]
                    if fid not in cache:
                        cache[fid] = q(
                            "SELECT fi.*, i.nome as insumo_nome FROM formula_itens fi JOIN insumos i ON fi.insumo_id = i.id WHERE fi.formula_id=?",
                            (fid,))
                    row["itens"] = cache[fid]
                self.json(rows)
            elif path == "/api/movimentos":
                self.json(q("""
                    SELECT m.*, i.nome as insumo_nome
                    FROM mov_insumos m JOIN insumos i ON m.insumo_id = i.id
                    ORDER BY m.data DESC LIMIT 50
                """))
            elif path == "/api/reembolso":
                self.json(dados_reembolso())
            elif path == "/api/resumo":
                self.json({
                    "animais_count": q("SELECT count(*) as c FROM animais WHERE status='ativo'")[0]["c"],
                    "insumos_count": q("SELECT count(*) as c FROM insumos WHERE ativo=1")[0]["c"],
                    "julio_animais": q("SELECT sum(quantidade) as c FROM animais WHERE dono='julio' AND status='ativo'")[0]["c"] or 0,
                    "luiz_animais": q("SELECT sum(quantidade) as c FROM animais WHERE dono='luiz' AND status='ativo'")[0]["c"] or 0,
                    "reembolso": dados_reembolso(),
                })
            elif path == "/api/atividades":
                movs = q("SELECT m.data, m.tipo, m.quantidade_kg, m.valor_total, m.fornecedor, i.nome as nome FROM mov_insumos m JOIN insumos i ON m.insumo_id = i.id ORDER BY m.data DESC, m.id DESC LIMIT 15")
                prods = q("SELECT r.data, r.quantidade_kg, f.nome as nome FROM racao_produzida r JOIN formulas f ON r.formula_id = f.id ORDER BY r.data DESC, r.id DESC LIMIT 10")
                ativs = []
                for m in movs:
                    qtd = abs(m["quantidade_kg"])
                    if m["tipo"] == "entrada":
                        desc = f"Compra de {qtd}kg de {m['nome']}"
                        if m["fornecedor"]: desc += f" ({m['fornecedor']})"
                        if m["valor_total"]: desc += f" — R$ {m['valor_total']:.2f}"
                    elif m["tipo"] == "saida":
                        desc = f"Consumo de {qtd}kg de {m['nome']}"
                    else:
                        desc = f"Ajuste de {qtd}kg de {m['nome']}"
                    ativs.append({"data": str(m["data"])[:10], "desc": desc, "tipo": m["tipo"]})
                for p in prods:
                    desc = f"Produção de {p['quantidade_kg']}kg de ração ({p['nome']})"
                    ativs.append({"data": str(p["data"])[:10], "desc": desc, "tipo": "producao"})
                animovs = q("SELECT ma.id, ma.data, ma.tipo, ma.quantidade, ma.observacoes, ma.animal_id, a.nome as animal_nome, a.especie FROM mov_animais ma JOIN animais a ON ma.animal_id = a.id ORDER BY ma.data DESC, ma.id DESC LIMIT 15")
                map_tipo = {"abate":"Abate", "venda":"Venda", "morte_natural":"Morte natural", "morte_acidental":"Morte acidental", "consumo_proprio":"Consumo próprio", "fuga":"Fuga", "doacao":"Doação", "nascimento":"Nascimento", "compra":"Compra", "ganho":"Ganho", "entrada":"Entrada", "saida":"Saída"}
                for a in animovs:
                    label = map_tipo.get(a["tipo"], a["tipo"])
                    desc = f"{label} de {a['quantidade']} {a['animal_nome']}"
                    ativs.append({"id": a["id"], "data": str(a["data"])[:10], "desc": desc, "tipo": "animal", "obs": a.get("observacoes",""), "animal_id": a["animal_id"], "qtd": a["quantidade"], "mov_tipo": a["tipo"]})
                ativs.sort(key=lambda a: a["data"], reverse=True)
                self.json(ativs[:20])
            elif path == "/api/atividades/animais":
                animovs = q("SELECT ma.id, ma.data, ma.tipo, ma.quantidade, ma.observacoes, ma.animal_id, a.nome as animal_nome, a.especie FROM mov_animais ma JOIN animais a ON ma.animal_id = a.id ORDER BY ma.data DESC, ma.id DESC LIMIT 30")
                map_tipo = {"abate":"Abate", "venda":"Venda", "morte_natural":"Morte natural", "morte_acidental":"Morte acidental", "consumo_proprio":"Consumo proprio", "fuga":"Fuga", "doacao":"Doacao", "nascimento":"Nascimento", "compra":"Compra", "ganho":"Ganho", "entrada":"Entrada", "saida":"Saida"}
                result = []
                for a in animovs:
                    label = map_tipo.get(a["tipo"], a["tipo"])
                    result.append({"id": a["id"], "data": str(a["data"])[:10], "desc": label + " de " + str(a["quantidade"]) + " " + a["animal_nome"], "tipo": "animal", "obs": a.get("observacoes",""), "animal_id": a["animal_id"], "qtd": a["quantidade"], "mov_tipo": a["tipo"]})
                self.json(result)
            elif path == "/api/lotes/luiz":
                lotes = q("SELECT l.*, "
                    "CAST(ROUND(l.peso_medio_kg * l.quantidade * "
                    "CASE WHEN l.fase='leitoes' THEN 0.04 WHEN l.fase='terminacao' THEN 0.03 "
                    "WHEN l.fase='porca' THEN 0.025 WHEN l.fase='cachaco' THEN 0.02 ELSE 0.03 END, 2) AS REAL) as consumo_dia_kg "
                    "FROM lotes_luiz l WHERE l.ativo=1 ORDER BY l.data_entrada DESC")
                self.json(lotes)
            elif path.startswith("/api/lotes/luiz/historico/"):
                lid = int(path.split("/")[5])
                hist = q("SELECT * FROM peso_historico WHERE lote_id=? ORDER BY data DESC, id DESC", (lid,))
                self.json(hist)
            # ── Encomendas GET ──
            elif path == "/api/encomendas":
                rows = q("""
                    SELECT e.id, e.data_pedido, e.data_entrega, e.cliente,
                           e.valor_total, e.desconto,
                           ROUND(e.valor_total - COALESCE(e.desconto, 0), 2) as valor_final,
                           e.status, e.observacoes,
                           (SELECT COUNT(*) FROM encomenda_itens WHERE encomenda_id = e.id) as qtd_itens,
                           (SELECT v.id FROM vendas v WHERE v.observacoes LIKE '%' || e.id || '%' LIMIT 1) as venda_id,
                           (SELECT v.data_vencimento FROM vendas v WHERE v.observacoes LIKE '%' || e.id || '%' LIMIT 1) as data_venc
                    FROM encomendas e
                    WHERE e.status IN ('pendente','entregue')
                    ORDER BY CASE e.status WHEN 'pendente' THEN 0 ELSE 1 END, e.data_pedido DESC
                """)
                # Para entregues, buscar saldo devedor da venda
                for r in rows:
                    if r["status"] == "entregue" and r["venda_id"]:
                        pg = q("SELECT COALESCE(SUM(valor),0) as p FROM pagamentos WHERE venda_id=?", (r["venda_id"],))
                        total_pago = pg[0]["p"] if pg else 0
                        r["total_pago"] = total_pago
                        r["saldo"] = round((r["valor_final"] or r["valor_total"]) - total_pago, 2)
                    else:
                        r["total_pago"] = 0
                        r["saldo"] = r["valor_final"] or r["valor_total"]
                self.json(rows)
            elif path == "/api/encomendas/clientes":
                self.json(q("SELECT DISTINCT cliente FROM encomendas ORDER BY cliente"))
            elif path.startswith("/api/encomendas/") and len(path.split("/")) == 4 and path.split("/")[3].isdigit():
                eid = int(path.split("/")[3])
                enc = q("SELECT * FROM encomendas WHERE id=?", (eid,))
                if not enc: self.json({"erro": "não encontrada"}); return
                itens = q("SELECT * FROM encomenda_itens WHERE encomenda_id=?", (eid,))
                self.json({"encomenda": enc[0], "itens": itens})
            elif path == "/api/alertas":
                hoje = date.today().isoformat()
                alerts = []
                baixo = q("SELECT nome, estoque_kg, estoque_min FROM insumos WHERE ativo=1 AND estoque_kg < estoque_min")
                for r in baixo:
                    alerts.append({"tipo":"estoque_baixo","msg":f"⚠️ {r['nome']}: {r['estoque_kg']} kg (mín {r['estoque_min']} kg)"})
                pend = q("SELECT id, cliente, data_entrega FROM encomendas WHERE status='pendente' AND data_entrega IS NOT NULL")
                for r in pend:
                    e = r['data_entrega']
                    if e < hoje: alerts.append({"tipo":"enc_vencida","msg":f"🔴 Encomenda #{r['id']} {r['cliente']} — venceu {e}"})
                    elif e <= (date.today()+timedelta(days=3)).isoformat():
                        alerts.append({"tipo":"enc_proxima","msg":f"🟡 Encomenda #{r['id']} {r['cliente']} — entrega {e}"})
                self.json(alerts)
            elif path == "/api/financeiro/mensal":
                rec = q("SELECT strftime('%Y-%m',data) as mes, ROUND(SUM(valor_total),2) as total FROM vendas GROUP BY mes ORDER BY mes")
                pg = q("SELECT strftime('%Y-%m',data) as mes, ROUND(SUM(valor),2) as total FROM pagamentos GROUP BY mes ORDER BY mes")
                desp = q("SELECT strftime('%Y-%m',data) as mes, ROUND(SUM(preco_kg*quantidade_kg),2) as total FROM precos GROUP BY mes ORDER BY mes")
                sacas = q("SELECT strftime('%Y-%m',data) as mes, ROUND(SUM(quantidade_kg/saca_kg),1) as total FROM precos GROUP BY mes ORDER BY mes")
                sacas_insumo = q("SELECT i.nome, ROUND(SUM(pr.quantidade_kg/pr.saca_kg),1) as total FROM precos pr JOIN insumos i ON pr.insumo_id=i.id GROUP BY i.nome ORDER BY total DESC")
                self.json({"vendas":rec,"pagamentos":pg,"despesas":desp,"sacas":sacas,"sacas_insumo":sacas_insumo})
            elif path.startswith("/api/financeiro/detalhe/"):
                mes = path.split("/")[4]  # YYYY-MM
                vendas = q("SELECT id, data, cliente, valor_total, observacoes FROM vendas WHERE strftime('%Y-%m',data)=? ORDER BY data", (mes,))
                pagamentos = q("SELECT p.id, p.data, p.valor, p.observacoes, v.cliente FROM pagamentos p JOIN vendas v ON p.venda_id=v.id WHERE strftime('%Y-%m',p.data)=? ORDER BY p.data", (mes,))
                compras = q("SELECT pr.id, pr.data, pr.preco_kg, pr.quantidade_kg, pr.saca_kg, pr.preco_saca, ROUND(pr.preco_kg*pr.quantidade_kg,2) as total, pr.fornecedor, i.nome as insumo FROM precos pr JOIN insumos i ON pr.insumo_id=i.id WHERE strftime('%Y-%m',pr.data)=? ORDER BY pr.data", (mes,))
                self.json({"vendas":vendas,"pagamentos":pagamentos,"compras":compras})
            elif path == "/api/chacara/categorias":
                self.json(q("SELECT id, nome, icone, cor FROM categorias_chacara WHERE ativo=1 ORDER BY nome"))
            elif path == "/api/chacara/dashboard":
                hoje = date.today()
                mes_atual = hoje.strftime("%Y-%m")
                ano = str(hoje.year)
                total_geral = q("SELECT COALESCE(SUM(valor),0) as t FROM despesas_chacara")[0]["t"]
                total_mes = q("SELECT COALESCE(SUM(valor),0) as t FROM despesas_chacara WHERE strftime('%Y-%m', data)=?", (mes_atual,))[0]["t"]
                media_mensal = q("SELECT COALESCE(AVG(valor),0) as t FROM despesas_chacara WHERE strftime('%Y', data)=?", (ano,))[0]["t"]
                categorias = q("""SELECT c.nome, c.icone, c.cor, COALESCE(SUM(d.valor),0) as total
                                 FROM categorias_chacara c LEFT JOIN despesas_chacara d ON c.id = d.categoria_id
                                 AND strftime('%Y', d.data)=? WHERE c.ativo=1
                                 GROUP BY c.id ORDER BY total DESC""", (ano,))
                self.json({"ok": True, "total_geral": total_geral, "total_mes": total_mes, "media_mensal": media_mensal, "categorias": categorias})
            elif path == "/api/chacara/despesas":
                rows = q("""SELECT d.id, d.data, d.valor, d.descricao, d.fornecedor, d.forma_pagamento,
                           c.nome as categoria_nome, c.icone as categoria_icone, c.cor as categoria_cor
                           FROM despesas_chacara d JOIN categorias_chacara c ON d.categoria_id = c.id
                           ORDER BY d.data DESC, d.id DESC LIMIT 100""")
                self.json(rows)
            elif path.startswith("/api/chacara/despesas/") and path.split("/")[4].isdigit():
                did = int(path.split("/")[4])
                row = q("""SELECT d.*, c.nome as categoria_nome, c.icone as categoria_icone
                          FROM despesas_chacara d JOIN categorias_chacara c ON d.categoria_id = c.id
                          WHERE d.id=?""", (did,))
                self.json(row[0] if row else {"erro": "não encontrada"})
            else:
                # serve static files
                sfile = path.lstrip("/")
                if sfile in ("style.css", "app.js"):
                    with open(os.path.join(_DIR, "static", sfile)) as sf:
                        self.send_response(200)
                        ct = "text/css" if sfile.endswith(".css") else "application/javascript"
                        self.send_header("Content-Type", ct)
                        self.end_headers()
                        self.wfile.write(sf.read().encode("utf-8"))
                else:
                    self.send_error(404)
        except Exception as e:
            self.send_error(500, str(e))

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length)) if length else {}
        try:
            if path == "/api/animais":
                qw("INSERT INTO animais (nome, especie, quantidade, peso_medio_kg, observacoes, dono, preco_venda, preco_tipo) VALUES (?,?,?,?,?,?,?,?)",
                   (body["nome"], body["especie"], body["quantidade"], body.get("peso_medio_kg", 0),
                    body.get("observacoes", ""), body.get("dono", "julio"),
                    body.get("preco_venda"), body.get("preco_tipo")))
                self.json({"ok": True, "id": q("SELECT last_insert_rowid() as id")[0]["id"]})

            # ── Chácara POST ──
            elif path == "/api/chacara/despesas":
                despesa_id = qw(
                    "INSERT INTO despesas_chacara (data, categoria_id, valor, descricao, fornecedor, forma_pagamento, observacoes) VALUES (?,?,?,?,?,?,?)",
                    (body.get("data", str(date.today())), body["categoria_id"], body["valor"],
                     body.get("descricao", ""), body.get("fornecedor", ""),
                     body.get("forma_pagamento", "Dinheiro"), body.get("observacoes", "")))
                self.json({"ok": True, "id": despesa_id})

            elif path == "/api/animais/movimento":
                aid = body["animal_id"]
                qtd = body["quantidade"]
                tipo = body["tipo"]
                dt = body.get("data", str(date.today()))
                animal = q("SELECT quantidade FROM animais WHERE id=?", (aid,))[0]
                # Tipos que aumentam o estoque
                aumenta = tipo in ("nascimento", "compra", "ganho", "entrada")
                if aumenta:
                    nova_qtd = animal["quantidade"] + qtd
                else:
                    nova_qtd = max(0, animal["quantidade"] - qtd)
                qw("UPDATE animais SET quantidade=? WHERE id=?", (nova_qtd, aid))
                qw("INSERT INTO mov_animais (data, animal_id, tipo, quantidade, valor_total, observacoes) VALUES (?,?,?,?,?,?)",
                   (dt, aid, tipo, qtd, body.get("valor_total"), body.get("observacoes", "")))
                self.json({"ok": True, "nova_quantidade": nova_qtd})

            elif path == "/api/atividades/update":
                mid = body["id"]
                dt = body.get("data", str(date.today()))
                qtd = body.get("quantidade")
                obs = body.get("observacoes", "")
                qw("UPDATE mov_animais SET data=?, quantidade=?, observacoes=? WHERE id=?",
                   (dt, qtd, obs, mid))
                self.json({"ok": True})

            elif path == "/api/lotes/luiz":
                nome = body.get("nome", "")
                dt_ent = body.get("data_entrada", str(date.today()))
                dt_nasc = body.get("data_nascimento", "")
                qtd = body["quantidade"]
                peso = body["peso_medio_kg"]
                fase = body.get("fase", classificar(nome, "porco", peso, ""))
                qw("INSERT INTO lotes_luiz (nome, data_entrada, data_nascimento, quantidade, peso_medio_kg, fase, observacoes) VALUES (?,?,?,?,?,?,?)",
                   (nome, dt_ent, dt_nasc or None, qtd, peso, fase, body.get("observacoes", "")))
                new_id = q("SELECT MAX(id) as id FROM lotes_luiz")[0]["id"]
                qw("INSERT INTO peso_historico (lote_id, data, quantidade, peso_medio_kg, observacoes) VALUES (?,?,?,?,?)",
                   (new_id, dt_ent, qtd, peso, "Peso inicial"))
                self.json({"ok": True, "id": new_id})

            elif path == "/api/lotes/luiz/peso":
                lid = body["lote_id"]
                qtd = body["quantidade"]
                peso = body["peso_medio_kg"]
                dt = body.get("data", str(date.today()))
                fase = body.get("fase", "")
                lote = q("SELECT * FROM lotes_luiz WHERE id=?", (lid,))
                if not lote:
                    self.json({"erro": "Lote nao encontrado"})
                    return
                if not fase:
                    fase = classificar(lote[0].get("nome", ""), "porco", peso, "")
                qw("UPDATE lotes_luiz SET quantidade=?, peso_medio_kg=?, fase=? WHERE id=?",
                   (qtd, peso, fase, lid))
                qw("INSERT INTO peso_historico (lote_id, data, quantidade, peso_medio_kg, observacoes) VALUES (?,?,?,?,?)",
                   (lid, dt, qtd, peso, body.get("observacoes", "")))
                self.json({"ok": True})

            elif path == "/api/lotes/luiz/desativar":
                qw("UPDATE lotes_luiz SET ativo=0 WHERE id=?", (body["id"],))
                self.json({"ok": True})

            elif path == "/api/compras":
                iid = body["insumo_id"]
                qtd = body["quantidade_kg"]
                forn = body.get("fornecedor", "")
                dt = body.get("data", str(date.today()))
                # preço/saca → preço/kg
                if "preco_saca" in body:
                    saca_kg_val = body.get("saca_kg", 60)
                    preco_saca_val = body["preco_saca"]
                    preco = round(preco_saca_val / saca_kg_val, 4)
                else:
                    preco_saca_val = 0
                    saca_kg_val = 60
                    preco = body["preco_kg"]
                qw("INSERT INTO precos (data, insumo_id, preco_kg, preco_saca, saca_kg, quantidade_kg, fornecedor, observacoes) VALUES (?,?,?,?,?,?,?,?)",
                   (dt, iid, preco, preco_saca_val, saca_kg_val, qtd, forn, body.get("observacoes", "")))
                qw("INSERT INTO mov_insumos (data, insumo_id, tipo, quantidade_kg, valor_total, fornecedor, observacoes) VALUES (?,'entrada',?,?,?,?)",
                   (dt, iid, qtd, round(preco * qtd, 2), forn, body.get("observacoes", "")))
                # Média ponderada
                atual = q("SELECT estoque_kg, custo_medio FROM insumos WHERE id=?", (iid,))[0]
                ea = atual["estoque_kg"] or 0
                cm = atual["custo_medio"] or 0
                novo_estoque = ea + qtd
                if novo_estoque > 0:
                    novo_custo = round(((ea * cm) + (qtd * preco)) / novo_estoque, 4)
                else:
                    novo_custo = preco
                qw("UPDATE insumos SET estoque_kg = ?, custo_medio = ? WHERE id=?",
                   (novo_estoque, novo_custo, iid))
                self.json({"ok": True})

            elif path == "/api/consumo":
                iid = body["insumo_id"]
                qtd = body["quantidade_kg"]
                obs = body.get("observacao", "consumo manual")
                dt = body.get("data", str(date.today()))
                # verifica se tem estoque
                atual = q("SELECT estoque_kg FROM insumos WHERE id=?", (iid,))[0]["estoque_kg"]
                if atual < qtd:
                    return self.json({"ok": False, "erro": f"Estoque insuficiente: tem {atual} kg, quer consumir {qtd} kg"})
                qw("INSERT INTO mov_insumos (data, insumo_id, tipo, quantidade_kg, observacoes) VALUES (?,?,'saida',?,?)",
                   (dt, iid, -qtd, obs))
                qw("UPDATE insumos SET estoque_kg = estoque_kg - ? WHERE id=?", (qtd, iid))
                self.json({"ok": True})

            elif path == "/api/ajuste":
                iid = body["insumo_id"]
                qtd = body["quantidade_kg"]
                obs = body.get("observacao", "ajuste manual")
                dt = body.get("data", str(date.today()))
                qw("INSERT INTO mov_insumos (data, insumo_id, tipo, quantidade_kg, observacoes) VALUES (?,?,'ajuste',?,?)",
                   (dt, iid, qtd, obs))
                qw("UPDATE insumos SET estoque_kg = estoque_kg + ? WHERE id=?", (qtd, iid))
                self.json({"ok": True})

            elif path == "/api/produzir-racao":
                # Debita os insumos da fórmula e registra produção
                formula_id = body["formula_id"]
                lotes = int(body.get("lotes", 1))
                f = q("SELECT * FROM formulas WHERE id=?", (formula_id,))
                if not f:
                    return self.json({"ok": False, "erro": "Fórmula não encontrada"})
                f = f[0]
                itens = q("SELECT * FROM formula_itens WHERE formula_id=?", (formula_id,))
                # Verifica estoque
                faltas = []
                for item in itens:
                    estoque = q("SELECT estoque_kg FROM insumos WHERE id=?", (item["insumo_id"],))[0]["estoque_kg"]
                    necessario = item["quantidade_kg"] * lotes
                    if estoque < necessario:
                        nome = q("SELECT nome FROM insumos WHERE id=?", (item["insumo_id"],))[0]["nome"]
                        faltas.append(f"{nome}: precisa {necessario} kg, tem {estoque} kg")
                if faltas:
                    return self.json({"ok": False, "erro": " ; ".join(faltas)})
                # Debita
                for item in itens:
                    necessario = item["quantidade_kg"] * lotes
                    qw("INSERT INTO mov_insumos (data, insumo_id, tipo, quantidade_kg, observacoes) VALUES (?,?,'saida',?,?)",
                       (body.get("data", str(date.today())), item["insumo_id"], -necessario, f"ração lote {formula_id}"))
                    qw("UPDATE insumos SET estoque_kg = estoque_kg - ? WHERE id=?", (necessario, item["insumo_id"]))
                rendimento = f["rendimento_kg"] * lotes
                qw("INSERT INTO racao_produzida (data, formula_id, lotes, quantidade_kg) VALUES (?,?,?,?)",
                   (body.get("data", str(date.today())), formula_id, lotes, rendimento))
                # Credita ração produzida como entrada no estoque (se fórmula tem produto_insumo_id)
                if f["produto_insumo_id"]:
                    qw("INSERT INTO mov_insumos (data, insumo_id, tipo, quantidade_kg, observacoes) VALUES (?,?,'entrada',?,?)",
                       (body.get("data", str(date.today())), f["produto_insumo_id"], rendimento, f"Produção: {f['nome']}"))
                    qw("UPDATE insumos SET estoque_kg = estoque_kg + ? WHERE id=?", (rendimento, f["produto_insumo_id"]))
                self.json({"ok": True, "racao_kg": rendimento})

            elif path == "/api/formulas":
                qw("INSERT INTO formulas (nome, descricao, rendimento_kg, produto_insumo_id) VALUES (?,?,?,?)",
                   (body["nome"], body.get("descricao", ""), body["rendimento_kg"], body.get("produto_insumo_id")))
                fid = q("SELECT last_insert_rowid() as id")[0]["id"]
                for item in body.get("itens", []):
                    qw("INSERT INTO formula_itens (formula_id, insumo_id, quantidade_kg) VALUES (?,?,?)",
                       (fid, item["insumo_id"], item["quantidade_kg"]))
                self.json({"ok": True, "id": fid})

            # ── Encomendas POST ──
            elif path == "/api/encomendas":
                cliente = body.get("cliente", "")
                itens = body.get("itens", [])
                desc = body.get("desconto", 0) or 0
                obs = body.get("observacoes", "")
                data_entrega = body.get("data_entrega")
                valor_total = sum(
                    i.get("valor_total") or (i.get("quantidade", 0) * i.get("preco_kg", 0)) or 0
                    for i in itens
                )
                eid = qw("INSERT INTO encomendas (cliente, valor_total, desconto, data_entrega, observacoes) VALUES (?,?,?,?,?)",
                       (cliente, round(valor_total, 2), desc, data_entrega, obs))
                for item in itens:
                    qw("INSERT INTO encomenda_itens (encomenda_id, descricao, quantidade, preco_kg, valor_total) VALUES (?,?,?,?,?)",
                       (eid, item["descricao"], item.get("quantidade"), item.get("preco_kg"), item.get("valor_total", 0)))
                self.json({"ok": True, "encomenda_id": eid})

            elif path.startswith("/api/encomendas/") and path.endswith("/entregar") and path.split("/")[3].isdigit():
                eid = int(path.split("/")[3])
                enc = q("SELECT * FROM encomendas WHERE id=?", (eid,))
                if not enc: self.json({"erro": "não encontrada"}); return
                if enc[0]["status"] != "pendente": self.json({"erro": "já entregue"}); return

                # Usa CONEXÃO ÚNICA pra transação (last_insert_rowid connection-scoped)
                c = db()
                try:
                    c.execute("UPDATE encomendas SET status='entregue' WHERE id=?", (eid,))
                    # Criar venda automaticamente
                    itens = c.execute("SELECT * FROM encomenda_itens WHERE encomenda_id=?", (eid,)).fetchall()
                    valor = enc[0]["valor_total"] - (enc[0]["desconto"] or 0)
                    data_venda = enc[0].get("data_entrega") or str(date.today())
                    c.execute("INSERT INTO vendas (data, cliente, valor_total, observacoes) VALUES (?,?,?,?)",
                              (data_venda, enc[0]["cliente"], round(valor, 2), f"Encomenda #{eid} entregue"))
                    vid = c.execute("SELECT last_insert_rowid() as id").fetchone()[0]
                    for item in itens:
                        c.execute("INSERT INTO venda_itens (venda_id, descricao, quantidade_kg, valor_total) VALUES (?,?,?,?)",
                                  (vid, item["descricao"], item["quantidade"], item["valor_total"]))
                    c.commit()
                    self.json({"ok": True, "encomenda_id": eid, "venda_id": vid})
                except Exception as ex:
                    c.rollback()
                    self.send_error(500, str(ex))
                finally:
                    c.close()

            elif path.startswith("/api/encomendas/") and path.endswith("/cancelar") and path.split("/")[3].isdigit():
                eid = int(path.split("/")[3])
                qw("UPDATE encomendas SET status='cancelado' WHERE id=?", (eid,))
                self.json({"ok": True})

            elif path == "/api/contas-receber/pagar":
                vid = body.get("venda_id")
                valor = body.get("valor", 0)
                if not vid or valor <= 0:
                    self.json({"erro": "venda_id e valor obrigatórios"})
                    return
                import datetime
                qw("INSERT INTO pagamentos (venda_id, data, valor, observacoes) VALUES (?,?,?,?)",
                   (vid, str(datetime.date.today()), valor, "pagamento via tela de encomendas"))
                self.json({"ok": True})

            else:
                self.json({"ok": False, "erro": "rota não encontrada"})
        except Exception as e:
            self.json({"ok": False, "erro": str(e)})

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length)) if length else {}
        try:
            if path.startswith("/api/animais/"):
                aid = int(path.split("/")[3])
                qw("UPDATE animais SET nome=?, especie=?, quantidade=?, peso_medio_kg=?, observacoes=?, dono=?, preco_venda=?, preco_tipo=? WHERE id=?",
                   (body["nome"], body["especie"], body["quantidade"],
                    body.get("peso_medio_kg", 0), body.get("observacoes", ""),
                    body.get("dono", "julio"), body.get("preco_venda"),
                    body.get("preco_tipo"), aid))
                self.json({"ok": True})

            elif path.startswith("/api/insumos/"):
                iid = int(path.split("/")[3])
                qw("UPDATE insumos SET nome=?, estoque_kg=?, estoque_min=?, custo_medio=?, saca_padrao=? WHERE id=?",
                   (body["nome"], body["estoque_kg"], body["estoque_min"],
                    body["custo_medio"], body.get("saca_padrao", 60), iid))
                self.json({"ok": True})

            # ── Encomendas PUT (editar) ──
            elif path.startswith("/api/encomendas/") and len(path.split("/")) == 4 and path.split("/")[3].isdigit():
                eid = int(path.split("/")[3])
                c = db()
                try:
                    c.execute("UPDATE encomendas SET cliente=?, data_entrega=?, desconto=?, observacoes=? WHERE id=?",
                              (body["cliente"], body.get("data_entrega"), body.get("desconto", 0),
                               body.get("observacoes", ""), eid))
                    c.execute("DELETE FROM encomenda_itens WHERE encomenda_id=?", (eid,))
                    for item in body["itens"]:
                        c.execute("INSERT INTO encomenda_itens (encomenda_id, descricao, quantidade, preco_kg, valor_total) VALUES (?,?,?,?,?)",
                                  (eid, item["descricao"], item.get("quantidade"), item.get("preco_kg"), item.get("valor_total", 0)))
                    tot = sum(item.get("valor_total", 0) or 0 for item in body["itens"])
                    c.execute("UPDATE encomendas SET valor_total=? WHERE id=?", (round(tot, 2), eid))
                    c.commit()
                    self.json({"ok": True})
                except Exception as ex:
                    c.rollback()
                    self.send_error(500, str(ex))
                finally:
                    c.close()

            elif path.startswith("/api/precos/"):
                pid = int(path.split("/")[3])
                # busca registro original
                old = q("SELECT * FROM precos WHERE id=?", (pid,))
                if not old:
                    self.json({"ok": False, "erro": "registro não encontrado"})
                    return
                old = old[0]
                iid = old["insumo_id"]

                novos = {}
                for k in ("preco_saca", "saca_kg", "preco_kg", "quantidade_kg", "fornecedor", "data", "observacoes"):
                    if k in body:
                        novos[k] = body[k]
                # Se preco_saca ou saca_kg mudou, recalcula preco_kg
                if "preco_saca" in novos or "saca_kg" in novos:
                    ps = novos.get("preco_saca", old.get("preco_saca", 0))
                    sk = novos.get("saca_kg", old.get("saca_kg", 60))
                    if sk and sk > 0:
                        novos["preco_kg"] = round(ps / sk, 4)
                if not novos:
                    self.json({"ok": False, "erro": "nenhum campo para atualizar"})
                    return

                sets = ", ".join(f"{k}=?" for k in novos)
                vals = list(novos.values()) + [pid]
                qw(f"UPDATE precos SET {sets} WHERE id=?", vals)

                # recalcula estoque e custo médio do insumo
                qtd_nova = novos.get("quantidade_kg", old["quantidade_kg"])
                qtd_velha = old["quantidade_kg"]
                diff = qtd_nova - qtd_velha

                todas = q(
                    "SELECT quantidade_kg, preco_kg FROM precos WHERE insumo_id=? ORDER BY data ASC, id ASC",
                    (iid,))
                total_qtd = sum(r["quantidade_kg"] for r in todas)
                if total_qtd > 0:
                    novo_cm = round(
                        sum(r["quantidade_kg"] * r["preco_kg"] for r in todas) / total_qtd, 4)
                else:
                    novo_cm = novas.get("preco_kg", old["preco_kg"])

                ins = q("SELECT estoque_kg FROM insumos WHERE id=?", (iid,))[0]
                qw("UPDATE insumos SET estoque_kg=?, custo_medio=? WHERE id=?",
                   (ins["estoque_kg"] + diff, novo_cm, iid))

                self.json({"ok": True})

            elif path.startswith("/api/formulas/"):
                fid = int(path.split("/")[3])
                # Atualiza dados da fórmula
                qw("UPDATE formulas SET nome=?, descricao=?, rendimento_kg=?, produto_insumo_id=? WHERE id=?",
                   (body["nome"], body.get("descricao", ""), body["rendimento_kg"], body.get("produto_insumo_id"), fid))
                # Substitui itens: deleta antigos, insere novos
                qw("DELETE FROM formula_itens WHERE formula_id=?", (fid,))
                for item in body.get("itens", []):
                    qw("INSERT INTO formula_itens (formula_id, insumo_id, quantidade_kg) VALUES (?,?,?)",
                       (fid, item["insumo_id"], item["quantidade_kg"]))
                self.json({"ok": True})

            elif path.startswith("/api/consumo/"):
                mid = int(path.split("/")[3])
                old = q("SELECT * FROM mov_insumos WHERE id=?", (mid,))
                if not old:
                    self.json({"ok": False, "erro": "movimento não encontrado"})
                    return
                old = old[0]
                iid = old["insumo_id"]
                old_qtd = abs(old["quantidade_kg"])
                novo_qtd = body.get("quantidade_kg", old_qtd)
                diff_qtd = novo_qtd - old_qtd
                # Atualiza estoque
                qw("UPDATE insumos SET estoque_kg = estoque_kg - ? WHERE id=?", (diff_qtd, iid))
                # Atualiza movimento
                campos = {}
                if "data" in body: campos["data"] = body["data"]
                if "quantidade_kg" in body: campos["quantidade_kg"] = -body["quantidade_kg"]
                if "observacoes" in body: campos["observacoes"] = body["observacoes"]
                if "insumo_id" in body:
                    campos["insumo_id"] = body["insumo_id"]
                if campos:
                    sets = ", ".join(f"{k}=?" for k in campos)
                    vals = list(campos.values()) + [mid]
                    qw(f"UPDATE mov_insumos SET {sets} WHERE id=?", vals)
                self.json({"ok": True})

            # ── Chácara PUT ──
            elif path.startswith("/api/chacara/despesas/") and path.split("/")[4].isdigit():
                did = int(path.split("/")[4])
                campos = {}
                for k in ("data", "categoria_id", "valor", "descricao", "fornecedor", "forma_pagamento", "observacoes"):
                    if k in body: campos[k] = body[k]
                if campos:
                    sets = ", ".join(f"{k}=?" for k in campos)
                    vals = list(campos.values()) + [did]
                    qw(f"UPDATE despesas_chacara SET {sets} WHERE id=?", vals)
                self.json({"ok": True})

            else:
                self.json({"ok": False, "erro": "rota não encontrada"})
        except Exception as e:
            self.json({"ok": False, "erro": str(e)})

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        try:
            if path.startswith("/api/animais/"):
                aid = int(path.split("/")[3])
                qw("UPDATE animais SET status='inativo' WHERE id=?", (aid,))
                self.json({"ok": True})

            elif path.startswith("/api/insumos/"):
                iid = int(path.split("/")[3])
                qw("UPDATE insumos SET ativo=0 WHERE id=?", (iid,))
                self.json({"ok": True})

            elif path.startswith("/api/precos/"):
                pid = int(path.split("/")[3])
                old = q("SELECT * FROM precos WHERE id=?", (pid,))
                if not old:
                    self.json({"ok": False, "erro": "registro não encontrado"})
                    return
                old = old[0]
                iid = old["insumo_id"]
                qtd_del = old["quantidade_kg"]
                qw("DELETE FROM precos WHERE id=?", (pid,))
                # recalcula estoque e custo médio
                ins = q("SELECT estoque_kg FROM insumos WHERE id=?", (iid,))[0]
                novo_estoque = max(0, (ins["estoque_kg"] or 0) - qtd_del)
                todas = q(
                    "SELECT quantidade_kg, preco_kg FROM precos WHERE insumo_id=? ORDER BY data ASC, id ASC",
                    (iid,))
                total_qtd = sum(r["quantidade_kg"] for r in todas)
                if total_qtd > 0:
                    novo_cm = round(
                        sum(r["quantidade_kg"] * r["preco_kg"] for r in todas) / total_qtd, 4)
                else:
                    novo_cm = 0
                qw("UPDATE insumos SET estoque_kg=?, custo_medio=? WHERE id=?",
                   (novo_estoque, novo_cm, iid))
                self.json({"ok": True})

            elif path.startswith("/api/formulas/"):
                fid = int(path.split("/")[3])
                qw("DELETE FROM formula_itens WHERE formula_id=?", (fid,))
                qw("DELETE FROM formulas WHERE id=?", (fid,))
                self.json({"ok": True})

            elif path.startswith("/api/consumo/"):
                mid = int(path.split("/")[3])
                old = q("SELECT * FROM mov_insumos WHERE id=?", (mid,))
                if not old:
                    self.json({"ok": False, "erro": "movimento não encontrado"})
                    return
                old = old[0]
                # Devolve ao estoque (quantidade_kg é negativo pra saída)
                qw("UPDATE insumos SET estoque_kg = estoque_kg + ? WHERE id=?",
                   (abs(old["quantidade_kg"]), old["insumo_id"]))
                qw("DELETE FROM mov_insumos WHERE id=?", (mid,))
                self.json({"ok": True})

            elif path.startswith("/api/producao/"):
                pid = int(path.split("/")[3])
                old = q("SELECT * FROM racao_produzida WHERE id=?", (pid,))
                if not old:
                    self.json({"ok": False, "erro": "produção não encontrada"})
                    return
                old = old[0]
                # Devolve insumos ao estoque
                itens = q("SELECT * FROM formula_itens WHERE formula_id=?", (old["formula_id"],))
                for item in itens:
                    necessario = item["quantidade_kg"] * (old["lotes"] or 1)
                    qw("UPDATE insumos SET estoque_kg = estoque_kg + ? WHERE id=?", (necessario, item["insumo_id"]))
                qw("DELETE FROM racao_produzida WHERE id=?", (pid,))
                self.json({"ok": True})

            # ── Chácara DELETE ──
            elif path.startswith("/api/chacara/despesas/") and path.split("/")[4].isdigit():
                did = int(path.split("/")[4])
                qw("DELETE FROM despesas_chacara WHERE id=?", (did,))
                self.json({"ok": True})

            else:
                self.json({"ok": False, "erro": "rota não encontrada"})
        except Exception as e:
            self.json({"ok": False, "erro": str(e)})

    def send_html(self, html):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(html.encode("utf-8"))

    def json(self, data):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False, default=str).encode("utf-8"))

    def send_error(self, code, msg=""):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": False, "erro": msg or str(code)}, ensure_ascii=False).encode("utf-8"))

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {args[0]} {args[1]}")


# ═══════════════════════════════════════════════════
# AUTODEFESA — mata instância antiga, registra PID, morre quando órfão
# ═══════════════════════════════════════════════════
PID_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".server.pid")
_PARENT_PID = os.getppid()


def _kill_existing():
    """Mata qualquer instância antiga do servidor (PID file + porta)."""
    # 1. PID file
    if os.path.exists(PID_FILE):
        try:
            with open(PID_FILE) as f:
                old_pid = int(f.read().strip())
            os.kill(old_pid, signal.SIGTERM)
            time.sleep(0.5)
            try:
                os.kill(old_pid, 0)
                os.kill(old_pid, signal.SIGKILL)
                time.sleep(0.5)
            except OSError:
                pass
        except (OSError, ValueError):
            pass
        try:
            os.remove(PID_FILE)
        except OSError:
            pass

    # 2. Qualquer processo na porta
    try:
        result = subprocess.run(
            ["lsof", "-ti", f":{PORT}"],
            capture_output=True, text=True, timeout=5
        )
        for pid_str in result.stdout.strip().split("\n"):
            pid = int(pid_str.strip())
            if pid != os.getpid():
                try:
                    os.kill(pid, signal.SIGKILL)
                except OSError:
                    pass
    except Exception:
        pass

    # 3. Espera porta liberar
    for _ in range(10):
        try:
            result = subprocess.run(
                ["lsof", "-ti", f":{PORT}"],
                capture_output=True, text=True, timeout=3
            )
            if not result.stdout.strip():
                break
        except Exception:
            break
        time.sleep(0.3)


def _server_healthy():
    """Verifica se já tem um servidor saudável rodando na porta."""
    import urllib.request
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{PORT}/api/resumo",
            headers={"User-Agent": "hermes-guard/1.0"}
        )
        resp = urllib.request.urlopen(req, timeout=3)
        if resp.status == 200:
            data = json.loads(resp.read())
            return data.get("animais_count") is not None
    except Exception:
        pass
    return False


def _reuse_or_start():
    """
    Se servidor saudável na porta → reaproveita (dorme até o Tauri fechar).
    Se não → mata zumbis e inicia servidor novo.
    Retorna True se reaproveitou, False se iniciou novo.
    """
    if _server_healthy():
        print(f"[hermes-guard] Servidor saudável na porta {PORT} — reaproveitando...")
        # Atualiza PID file pra apontar pro processo real (o servidor existente)
        # Não temos o PID real, mas podemos pegar do lsof
        try:
            result = subprocess.run(
                ["lsof", "-ti", f":{PORT}"],
                capture_output=True, text=True, timeout=3
            )
            real_pid = int(result.stdout.strip().split("\n")[0])
            with open(PID_FILE, "w") as f:
                f.write(str(real_pid))
        except Exception:
            pass
        # Dorme como placeholder — Tauri monitora este sidecar
        _monitor_parent()
        try:
            while True:
                time.sleep(60)
        except KeyboardInterrupt:
            pass
        return True

    # Servidor não está saudável — mata e inicia
    _kill_existing()
    return False


def _write_pid():
    """Registra PID atual em arquivo."""
    os.makedirs(os.path.dirname(PID_FILE), exist_ok=True)
    with open(PID_FILE, "w") as f:
        f.write(str(os.getpid()))


def _cleanup_pid():
    """Remove arquivo PID ao encerrar."""
    try:
        os.remove(PID_FILE)
    except OSError:
        pass


def _monitor_parent():
    """Thread em background: se processo pai morrer, encerra o servidor."""
    def _watch():
        while True:
            time.sleep(10)
            try:
                if os.getppid() != _PARENT_PID:
                    print(f"[hermes-guard] Processo pai {_PARENT_PID} morreu — encerrando servidor...")
                    _cleanup_pid()
                    os._exit(0)
            except Exception:
                os._exit(0)

    t = threading.Thread(target=_watch, daemon=True, name="hermes-guard")
    t.start()


def _handle_signal(signum, frame):
    """Handler limpo para SIGTERM/SIGINT."""
    print(f"\n[hermes-guard] Sinal {signum} recebido — encerrando...")
    _cleanup_pid()
    sys.exit(0)


_DIR = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(_DIR, "static", "template.html")) as _f:
    HTML = _f.read()

if __name__ == "__main__":
    # ═══ Autodefesa: reaproveita servidor saudável ou inicia novo ═══
    if _reuse_or_start():
        sys.exit(0)  # placeholder: servidor já existia, Tauri fechou → sai

    _write_pid()
    atexit.register(_cleanup_pid)
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)
    _monitor_parent()

    # Garante tabela de movimentação de animais
    c = sqlite3.connect(DB)
    c.execute("CREATE TABLE IF NOT EXISTS mov_animais (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL DEFAULT (date('now')), animal_id INTEGER NOT NULL REFERENCES animais(id), tipo TEXT NOT NULL, quantidade INTEGER NOT NULL, valor_total REAL, observacoes TEXT DEFAULT '')")
    c.commit()
    c.close()
    server = http.server.HTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Gran Sasso UI → http://localhost:{PORT}")
    print("Ctrl+C para parar")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nParou.")
