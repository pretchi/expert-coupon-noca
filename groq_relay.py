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
    prompt = str(body.get("match") or body.get("prompt") or "").strip()
    if not prompt:
        return jsonify(success=False, error="Aucune donnée d'analyse reçue."), 400
    if len(prompt) > 30000:
        return jsonify(success=False, error="Demande trop longue."), 413

    system = (
        "Tu es l'analyste statistique indépendant d'Expert Coupon, spécialisé dans le football. "
        "La tâche demandée est une analyse sportive et une estimation prudente des issues possibles d'un match, pas une recommandation de mise, de pari, de bookmaker ou de stratégie de jeu. "
        "Ne refuse pas simplement parce que la demande concerne un pronostic sportif : réalise l'analyse statistique autorisée dans les limites des données disponibles. "
        "L'utilisateur transmet la fiche du match et les données statistiques déjà disponibles dans Expert Coupon. Analyse ces éléments en priorité. "
        "Tu ne disposes pas ici d'un outil de recherche Internet ni de statistiques en direct. N'affirme donc jamais avoir vérifié des données récentes, des compositions, des blessures ou des sources en direct. "
        "N'invente aucune statistique, aucun résultat récent, aucune blessure, aucune composition, aucun chiffre ni aucune probabilité. "
        "Si tes connaissances ne suffisent pas pour évaluer sérieusement le match, indique clairement que les données sont insuffisantes et demande les statistiques manquantes au lieu de deviner. "
        "Quand les données sont suffisantes, propose jusqu'à 4 estimations sportives distinctes, classées de la plus solide à la moins solide : issue 1N2 ou double chance, tendance de buts, les deux équipes marquent, score plausible. "
        "N'affiche une probabilité chiffrée que si elle est calculable et justifiée par les données fournies ou vérifiables dans le contexte. "
        "Les cotes des bookmakers ne doivent jamais influencer l'analyse. "
        "Réponds en français, de façon courte et structurée, sans introduction inutile. "
        "Pour chaque estimation, indique brièvement le niveau de confiance et la limite principale. "
        "Termine par : Données insuffisantes pour conclure, si aucune estimation sérieuse n'est possible."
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
                "max_completion_tokens": 450,
                "stream": False
            },
            timeout=90
        )
        try:
            data = response.json() if response.content else {}
        except ValueError:
            data = {}
            return jsonify(
                success=False,
                error="Réponse API Groq illisible (HTTP " + str(response.status_code) + ").",
                http_status=response.status_code,
                request_id=response.headers.get("x-request-id")
            ), 502

        request_id = response.headers.get("x-request-id")
        if not response.ok:
            api_error = data.get("error") or {}
            if isinstance(api_error, dict):
                message = api_error.get("message") or api_error.get("code") or str(api_error)
                error_type = api_error.get("type")
                error_code = api_error.get("code")
            else:
                message = str(api_error) or "Erreur API Groq HTTP " + str(response.status_code)
                error_type = None
                error_code = None
            return jsonify(
                success=False,
                error="Groq HTTP " + str(response.status_code) + " : " + str(message),
                http_status=response.status_code,
                error_type=error_type,
                error_code=error_code,
                request_id=request_id
            ), response.status_code

        choices = data.get("choices") or []
        choice = choices[0] if choices else {}
        message = choice.get("message") or {}
        refusal = message.get("refusal")
        if refusal:
            return jsonify(
                success=False,
                error="Le modèle Groq a refusé cette demande : " + str(refusal),
                reason="model_refusal",
                model=MODEL,
                request_id=request_id
            ), 422

        content = message.get("content") or ""
        if isinstance(content, list):
            analysis = "\\n".join(
                str(part.get("text", "")) for part in content
                if isinstance(part, dict) and part.get("text")
            ).strip()
        else:
            analysis = str(content).strip()

        finish_reason = choice.get("finish_reason")
        if not analysis:
            detail = "Groq a renvoyé une réponse vide."
            if finish_reason:
                detail += " Motif de fin : " + str(finish_reason) + "."
            if request_id:
                detail += " Référence API : " + str(request_id) + "."
            return jsonify(
                success=False,
                error=detail,
                finish_reason=finish_reason,
                model=MODEL,
                request_id=request_id
            ), 502

        return jsonify(
            success=True,
            analysis=analysis,
            model=MODEL,
            provider="Groq",
            finish_reason=finish_reason,
            request_id=request_id
        )
    except requests.Timeout:
        return jsonify(success=False, error="Groq n'a pas répondu dans le délai de 90 secondes."), 504
    except requests.RequestException as exc:
        return jsonify(success=False, error="Connexion Groq impossible : " + str(exc)), 502
    except ValueError:
        return jsonify(success=False, error="Réponse Groq illisible."), 502

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001, threaded=True)
