const ALLOWED_ORIGIN = "https://pretchi.github.io";
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 8;
const requestWindows = new Map();

function send(res, status, body) {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function getText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of Array.isArray(data.output) ? data.output : []) {
    if (item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const block of item.content) {
      if ((block.type === "output_text" || block.type === "text") && typeof block.text === "string") parts.push(block.text);
    }
  }
  return parts.join("\n").trim();
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "POST") return send(res, 405, { success: false, error: "Méthode non autorisée." });
  if (req.headers.origin !== ALLOWED_ORIGIN) return send(res, 403, { success: false, error: "Origine non autorisée." });

  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) return send(res, 503, { success: false, error: "Le service GROK n'est pas encore configuré." });

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const previous = requestWindows.get(ip);
  if (previous && now - previous.started < WINDOW_MS && previous.count >= MAX_REQUESTS_PER_WINDOW) {
    return send(res, 429, { success: false, error: "Trop de demandes. Réessaie dans une minute." });
  }
  if (!previous || now - previous.started >= WINDOW_MS) requestWindows.set(ip, { started: now, count: 1 });
  else previous.count += 1;

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const sport = String(body.sport || "").slice(0, 40);
  const competition = String(body.competition || "").slice(0, 120);
  const home = String(body.home || "").trim().slice(0, 100);
  const away = String(body.away || "").trim().slice(0, 100);
  const date = String(body.date || "").slice(0, 40);
  const country = String(body.country || "").slice(0, 80);
  const venue = String(body.venue || "").slice(0, 120);
  if (!home || !away || !date) return send(res, 400, { success: false, error: "Rencontre incomplète." });

  const prompt = [
    "Tu es un chercheur de statistiques sportives. Recherche uniquement des statistiques vérifiables pour CETTE rencontre, sans pronostic, sans pari et sans prédiction.",
    "Identifie précisément le match avec sport, compétition, équipes et date. Si l'identité ou la date est incertaine, indique-le et ne mélange pas une autre rencontre.",
    "Cherche des données disponibles et récentes : tirs, tirs cadrés, corners, possession, fautes, cartons, buts par mi-temps, compositions, joueurs, buteurs et passeurs selon le sport.",
    "Sépare clairement les statistiques confirmées des informations indisponibles. N'invente aucun chiffre. Donne la période ou la saison concernée et la date de mise à jour si connue. Réponse concise en français, sous forme de rubriques.",
    "RENCONTRE UNIQUE :",
    "Sport : " + sport,
    "Compétition : " + competition,
    "Pays : " + country,
    "Domicile : " + home,
    "Extérieur : " + away,
    "Date : " + date,
    "Lieu : " + venue
  ].join("\n");

  try {
    const upstream = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "grok-4.7",
        input: [{ role: "user", content: prompt }],
        tools: [{ type: "web_search" }],
        store: false,
        max_output_tokens: 1200
      }),
      signal: AbortSignal.timeout(85_000)
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = data?.error?.message || "Erreur du service GROK.";
      return send(res, upstream.status >= 500 ? 502 : upstream.status, { success: false, error: String(message).slice(0, 300) });
    }
    const analysis = getText(data);
    if (!analysis) return send(res, 502, { success: false, error: "GROK n'a renvoyé aucun résultat exploitable." });
    const citations = Array.isArray(data.citations) ? data.citations.slice(0, 8).map(item =>
      typeof item === "string" ? item : ({ url: item.url, title: item.title })
    ) : [];
    return send(res, 200, { success: true, analysis, citations });
  } catch (error) {
    return send(res, 502, { success: false, error: error?.name === "TimeoutError" ? "La recherche GROK a dépassé le délai." : "Connexion à GROK impossible." });
  }
}
