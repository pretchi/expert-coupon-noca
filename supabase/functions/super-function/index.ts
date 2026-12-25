import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RELAY_SECRET = Deno.env.get("RELAY_SECRET")!;
const PUBLIC_KEYS = [
  Deno.env.get("SUPABASE_ANON_KEY"),
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
].filter((value): value is string => Boolean(value));

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !RELAY_SECRET || PUBLIC_KEYS.length === 0) {
  throw new Error("Configuration Supabase incomplète : URL, service role, RELAY_SECRET et clé publique requis.");
}

const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-relay-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isPublicRequest(req: Request): boolean {
  const apiKey = req.headers.get("apikey") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  return Boolean(apiKey && bearer && apiKey === bearer && PUBLIC_KEYS.includes(apiKey));
}

function isRelayRequest(req: Request): boolean {
  return req.headers.get("x-relay-secret") === RELAY_SECRET;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ success: false, error: "Méthode non autorisée." }, 405);
  }

  try {
    const body = await req.json();
    const action = body?.action;

    if (action === "submit") {
      if (!isPublicRequest(req)) {
        return json({ success: false, error: "Accès refusé : clé publique invalide." }, 401);
      }

      const payload = body.payload ?? {};
      const { data, error } = await db
        .from("relay_jobs")
        .insert({
          agent: body.agent || "expert-coupon-local-ai",
          task: payload,
          payload,
          status: "pending",
        })
        .select("id,status,created_at")
        .single();

      if (error) throw error;
      return json({ success: true, job: data });
    }

    if (action === "status") {
      if (!isPublicRequest(req)) {
        return json({ success: false, error: "Accès refusé : clé publique invalide." }, 401);
      }
      if (typeof body.id !== "string" || !body.id) {
        return json({ success: false, error: "Identifiant de tâche manquant." }, 400);
      }

      const { data, error } = await db
        .from("relay_jobs")
        .select("id,status,result,error,completed_at")
        .eq("id", body.id)
        .maybeSingle();

      if (error) throw error;
      if (!data) return json({ success: false, error: "Tâche introuvable." }, 404);
      return json({ success: true, job: data });
    }

    if (action === "poll") {
      if (!isRelayRequest(req)) {
        return json({ success: false, error: "Accès relais refusé." }, 401);
      }

      // Claim optimiste : une seule instance peut passer pending -> processing.
      // Si une autre instance a gagné la course, on réessaie une fois.
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: pending, error: selectError } = await db
          .from("relay_jobs")
          .select("id,agent,task,payload,status,created_at")
          .eq("status", "pending")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (selectError) throw selectError;
        if (!pending) return json({ success: true, job: null });

        const { data: claimed, error: claimError } = await db
          .from("relay_jobs")
          .update({
            status: "processing",
            claimed_at: new Date().toISOString(),
          })
          .eq("id", pending.id)
          .eq("status", "pending")
          .select("id,agent,task,payload,status,created_at")
          .maybeSingle();

        if (claimError) throw claimError;
        if (claimed) return json({ success: true, job: claimed });
      }

      return json({ success: true, job: null });
    }

    if (action === "complete") {
      if (!isRelayRequest(req)) {
        return json({ success: false, error: "Accès relais refusé." }, 401);
      }
      if (typeof body.id !== "string" || !body.id) {
        return json({ success: false, error: "Identifiant de tâche manquant." }, 400);
      }

      const result = body.result ?? {};
      const failed = Boolean(result && typeof result === "object" && result.error);
      const { data, error } = await db
        .from("relay_jobs")
        .update({
          status: failed ? "failed" : "done",
          result,
          error: failed ? String(result.error) : null,
          completed_at: new Date().toISOString(),
        })
        .eq("id", body.id)
        .eq("status", "processing")
        .select("id,status,result,error,completed_at")
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        return json({ success: false, error: "Tâche introuvable ou non réservée par le relais." }, 409);
      }
      return json({ success: true, job: data });
    }

    return json({ success: false, error: "Action inconnue." }, 400);
  } catch (error) {
    console.error("super-function:", error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : "Erreur interne.",
    }, 500);
  }
});
