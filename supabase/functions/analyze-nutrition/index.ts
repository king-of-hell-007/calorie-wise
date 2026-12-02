import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ANALYZER_SYSTEM_PROMPT =
  "You are a precise nutrition analysis assistant. Identify every food item on the plate, estimate portion sizes in grams, and calculate calories, protein (g), carbs (g), and fat (g) per item and totals. Return ONLY valid JSON with status, food, total, suggestions, and flags.";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const image = typeof body?.image === "string" ? body.image : "";
    const contentType = typeof body?.contentType === "string" ? body.contentType : "";

    if (!image || image.length > 20_000_000) {
      return new Response(JSON.stringify({ error: "Invalid or missing image payload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ error: "GEMINI_API_KEY secret is not configured in Supabase Edge Functions" }),
        {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const base64Data = image.includes(",") ? image.split(",")[1] : image;
    const extractedMime =
      contentType ||
      (image.startsWith("data:") && image.includes(";")
        ? image.substring(5, image.indexOf(";"))
        : "image/jpeg");
    const mimeType = ALLOWED_MIME_TYPES.has(extractedMime) ? extractedMime : "image/jpeg";

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiApiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: ANALYZER_SYSTEM_PROMPT }],
          },
          contents: [
            {
              parts: [
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Data,
                  },
                },
                {
                  text: 'Identify all food items on the plate and return strict JSON: {"status":"success","food":[{"name":"...","quantity":"150g","calories":240,"protein":45,"carbs":0,"fat":5,"confidence":0.94,"measurement_error_percent":8}],"total":{"calories":240,"protein":45,"carbs":0,"fat":5},"suggestions":[{"reason":"...","replacement":"..."}],"flags":["high_protein"]}',
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error("Gemini API error:", geminiResponse.status, errorText);
      return new Response(
        JSON.stringify({ error: `Gemini vision request failed (${geminiResponse.status})` }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const geminiData = await geminiResponse.json();
    const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(generatedText);

    return new Response(
      JSON.stringify({
        status: parsed.status || "success",
        food: Array.isArray(parsed.food) ? parsed.food : [],
        total: parsed.total || { calories: 0, protein: 0, carbs: 0, fat: 0 },
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
        flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in analyze-nutrition:", error);
    return new Response(JSON.stringify({ error: "Failed to analyze nutrition" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});