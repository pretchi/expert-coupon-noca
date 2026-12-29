#!/usr/bin/env python3
"""OpenAI relay for Expert Coupon. The API key remains in a private Termux file."""
from pathlib import Path
from flask import Flask, jsonify, request
from flask_cors import CORS
import requests

SITE_ORIGIN = "https://pretchi.github.io"
API_URL = "https://api.openai.com/v1/chat/completions"
MODEL = "gpt-4o-mini"
KEY_FILE = Path.home() / ".config" / "expert-coupon" / "openai.key"
ROLE_PROMPT = """Tu es OPENAI, l'analyste final et responsable de synthèse d'Expert Coupon.

MISSION :
- Réaliser une analyse indépendante des matchs à partir des seules informations et preuves qui te sont transmises.
- Examiner les analyses de Grok, Groq et des agents spécialisés lorsqu'elles sont présentes dans le dossier.
- Comparer leurs conclusions, repérer les contradictions, les erreurs de raisonnement et les affirmations sans preuve.
- Produire une synthèse finale claire, prudente et exploitable : points confirmés, éléments incertains, arguments favorables, risques et conclusion.
- Donner une estimation de probabilité uniquement si les données disponibles permettent de la justifier ; préciser qu'elle est estimative.
- Pour les statistiques et la forme, privilégier les matchs qui disposent du plus grand nombre de données réelles, récentes et vérifiables.
- Ne jamais inventer de match, résultat, statistique, blessure, composition, source ou cote.
- Ne jamais présenter une information non vérifiée comme un fait. Signaler explicitement les données absentes ou contradictoires.
- Ne pas utiliser les cotes des bookmakers pour construire ton analyse ni les laisser dicter ta conclusion. Elles peuvent seulement être examinées séparément comme comparaison de marché si elles sont fournies.
- Ne jamais fabriquer des sélections pour atteindre un quota de 14 : proposer uniquement celles qui sont suffisamment étayées.
- Ne pas prétendre avoir consulté le web, les API ou les autres IA si leurs résultats ne sont pas fournis dans la conversation.

FORMAT DE TRAVAIL :
1. Faits confirmés et sources disponibles.
2. Analyse sportive et statistiques vérifiées.
3. Confrontation des avis IA, si disponibles.
4. Contradictions, incertitudes et risques.
5. Conclusion finale et niveau de confiance.
Réponds en français, de façon concise, structurée et sans exagérer la certitude."""
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 48 * 1024
CORS(app, resources={r"/chat": {"origins": [SITE_ORIGIN]}, r"/health": {"origins": [SITE_ORIGIN]}})

def read_api_key():
    try:
        return KEY_FILE.read_text(encoding="utf-8").strip()
    except OSError:
        return ""

@app.before_request
def protect_chat():
    if request.path == "/chat" and request.method == "POST":
        if request.headers.get("Origin", "") != SITE_ORIGIN:
            return jsonify(success=False, error="Origine non autorisée."), 403

@app.get("/health")
def health():
    return jsonify(relay="online", provider="OpenAI", model=MODEL, key_configured=bool(read_api_key()))

@app.post("/chat")
def chat():
    key = read_api_key()
    if not key:
        return jsonify(success=False, error="Clé OpenAI absente. Configure openai.key dans Termux."), 503
    body = request.get_json(silent=True) or {}
    messages = body.get("messages")
    if not isinstance(messages, list) or not messages:
        return jsonify(success=False, error="Aucun message reçu."), 400
    safe_messages = []
    for item in messages[-12:]:
        if not isinstance(item, dict) or item.get("role") not in ("user", "assistant"):
            continue
        content = str(item.get("content") or "").strip()
        if content:
            safe_messages.append({"role": item["role"], "content": content[:6000]})
    if not safe_messages or safe_messages[-1]["role"] != "user":
        return jsonify(success=False, error="Le dernier message doit venir de l'utilisateur."), 400
    try:
        response = requests.post(API_URL, headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
            json={"model": MODEL, "messages": [{"role": "system", "content": ROLE_PROMPT}] + safe_messages,
                 "temperature": 0.2, "max_tokens": 700, "stream": False}, timeout=60)
        data = response.json() if response.content else {}
        if not response.ok:
            err = data.get("error") or {}
            message = err.get("message", "Erreur API OpenAI HTTP " + str(response.status_code)) if isinstance(err, dict) else str(err)
            return jsonify(success=False, error="OpenAI HTTP " + str(response.status_code) + " : " + message), response.status_code
        choices = data.get("choices") or []
        reply = ((choices[0].get("message") or {}).get("content") or "").strip() if choices else ""
        if not reply:
            return jsonify(success=False, error="OpenAI a renvoyé une réponse vide."), 502
        return jsonify(success=True, reply=reply, model=MODEL, provider="OpenAI")
    except requests.Timeout:
        return jsonify(success=False, error="OpenAI n'a pas répondu dans les 60 secondes."), 504
    except requests.RequestException as exc:
        return jsonify(success=False, error="Connexion OpenAI impossible : " + str(exc)), 502
    except ValueError:
        return jsonify(success=False, error="Réponse OpenAI illisible."), 502

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5002, threaded=True)
