#!/usr/bin/env python3
"""Local-only Groq relay for Expert Coupon. The API key stays on this phone."""
from pathlib import Path
from flask import Flask, jsonify, request
from flask_cors import CORS
import requests

SITE_ORIGIN = "https://pretchi.github.io"
API_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "openai/gpt-oss-20b"
KEY_FILE = Path.home() / ".config" / "expert-coupon" / "groq.key"

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024
CORS(app, resources={r"/analyze": {"origins": [SITE_ORIGIN]}, r"/health": {"origins": [SITE_ORIGIN]}})

def read_api_key():
    try:
        return KEY_FILE.read_text(encoding="utf-8").strip()
    except OSError:
        return ""

@app.before_request
def protect_analyze():
    if request.path == "/analyze" and request.method == "POST":
        if request.headers.get("Origin", "") != SITE_ORIGIN:
            return jsonify(success=False, error="Origine non autorisée."), 403

@app.get("/health")
def health():
    return jsonify(
        relay="online",
        provider="Groq",
        model=MODEL,
        key_configured=bool(read_api_key())
    )

@app.post("/analyze")
def analyze():
    api_key = read_api_key()
    if not api_key:
        return jsonify(success=False, error="Clé Groq absente sur le téléphone. Configure groq.key dans Termux."), 503

    body = request.get_json(silent=True) or {}
    prompt = str(body.get("match", "")).strip()
    if not prompt:
        return jsonify(success=False, error="Aucune donnée d'analyse reçue."), 400
    if len(prompt) > 30000:
        return jsonify(success=False, error="Demande trop longue."), 413

    system = (
        "Tu es l'analyste sportif indépendant d'Expert Coupon. "
        "Analyse uniquement la fiche et les statistiques reçues, sans recherche externe prétendue. "
        "Fournis jusqu'à 4 prédictions distinctes, classées de la plus fiable (degré 1) à la moins fiable (degré 4). "
        "Choisis les marchés adaptés au sport et aux données réellement présentes. "
        "Pour chaque choix, indique le marché, la sélection, une probabilité estimée seulement si elle est calculable, "
        "le degré de fiabilité et une justification courte. "
        "N'invente aucun chiffre, résultat, blessure, composition, source, probabilité ou cote. "
        "Les cotes des bookmakers ne doivent jamais influencer l'analyse. "
        "Si les preuves ne justifient pas 4 choix solides, donne-en moins et explique les limites. "
        "Réponds en français, clairement et sans remplissage."
    )
    try:
        response = requests.post(
            API_URL,
            headers={
                "Authorization": "Bearer " + api_key,
                "Content-Type": "application/json"
            },
            json={
                "model": MODEL,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": prompt}
                ],
                "temperature": 0.2,
                "max_completion_tokens": 750,
                "stream": False
            },
            timeout=90
        )
        data = response.json() if response.content else {}
        if not response.ok:
            message = (data.get("error") or {}).get("message") or "Erreur API Groq HTTP " + str(response.status_code)
            return jsonify(success=False, error=message), response.status_code
        choices = data.get("choices") or []
        analysis = ((choices[0].get("message") or {}).get("content") or "").strip() if choices else ""
        if not analysis:
            return jsonify(success=False, error="Groq n'a renvoyé aucun texte exploitable."), 502
        return jsonify(success=True, analysis=analysis, model=MODEL, provider="Groq")
    except requests.Timeout:
        return jsonify(success=False, error="Groq n'a pas répondu dans le délai de 90 secondes."), 504
    except requests.RequestException as exc:
        return jsonify(success=False, error="Connexion Groq impossible : " + str(exc)), 502
    except ValueError:
        return jsonify(success=False, error="Réponse Groq illisible."), 502

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001, threaded=True)
