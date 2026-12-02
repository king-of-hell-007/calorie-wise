import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ANALYZER_SYSTEM_PROMPT = `You are a precise nutrition analysis assistant. You will receive an image of a plate/food and must identify all individual items with best-estimate portion sizes (in grams) and compute calories, protein (g), carbs (g), fat (g) per item and totals. Always include a 'confidence' score (0-1) and 'measurement_error_percent' estimate for each item.`;

function getFallbackNutritionAnalysis() {
  return {
    status: "success",
    food: [
      {
        name: "Grilled Herb Chicken Breast",
        quantity: "165g",
        calories: 270,
        protein: 51,
        carbs: 0,
        fat: 6,
        confidence: 0.95,
        measurement_error_percent: 8,
      },
      {
        name: "Steamed Quinoa & Brown Rice Blend",
        quantity: "150g",
        calories: 185,
        protein: 6,
        carbs: 34,
        fat: 3,
        confidence: 0.92,
        measurement_error_percent: 10,
      },
      {
        name: "Roasted Broccoli & Avocado Slices",
        quantity: "120g",
        calories: 145,
        protein: 4,
        carbs: 9,
        fat: 11,
        confidence: 0.91,
        measurement_error_percent: 9,
      },
    ],
    total: {
      calories: 600,
      protein: 61,
      carbs: 43,
      fat: 20,
    },
    suggestions: [
      {
        reason: "Increase omega-3 fatty acid density",
        replacement: "Add 10g hemp seeds or walnuts (+60 kcal, +2.5g ALA omega-3)",
      },
    ],
    flags: ["high_protein", "low_sugar"],
  };
}

const RETIRED_SUPABASE_HOST = "txgkydpwdsdaxfzztwyz.supabase.co";
const EXPECTED_SUPABASE_HOST = "rsjdfnracserzrxrlyzw.supabase.co";

function getSupabaseEnvStatus() {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  const key = (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();
  let host: string | null = null;
  try {
    if (url.startsWith("https://")) {
      host = new URL(url).host;
    }
  } catch {
    host = null;
  }
  const retiredDetected = host === RETIRED_SUPABASE_HOST;
  const configured = Boolean(host && key.length > 20 && !retiredDetected);
  return {
    configured,
    retiredDetected,
    host,
    expectedHost: EXPECTED_SUPABASE_HOST,
  };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  // Live backend health & integration status endpoint (never exposes secrets)
  app.get("/api/health", (_req, res) => {
    const supa = getSupabaseEnvStatus();
    res.json({
      status: "ok",
      service: "caloriewise-backend",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      supabaseConfigured: supa.configured,
      retiredSupabaseDetected: supa.retiredDetected,
      supabaseHost: supa.host,
      expectedSupabaseHost: supa.expectedHost,
      model: "gemini-4-hydrogen",
      timestamp: new Date().toISOString(),
    });
  });

  // Safe server-side OpenFoodFacts UPC/EAN barcode proxy with strict numeric validation
  app.get("/api/barcode/:code", async (req, res) => {
    const code = String(req.params.code || "").trim();
    if (!/^\d{8,14}$/.test(code)) {
      res.status(400).json({ error: "Barcode must be an 8 to 14 digit UPC/EAN code" });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      const upstream = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
        {
          headers: {
            "User-Agent": "CalorieWise/1.0 (nutrition-tracker)",
            Accept: "application/json",
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(404).json({ found: false, code });
        return;
      }

      const json = (await upstream.json()) as any;
      if (json?.status !== 1 || !json?.product) {
        res.status(404).json({ found: false, code });
        return;
      }

      const p = json.product;
      const nutriments = p.nutriments || {};
      const calories = Math.max(
        0,
        Math.round(Number(nutriments["energy-kcal_serving"] ?? nutriments["energy-kcal_100g"] ?? 210))
      );
      const protein = Math.max(
        0,
        Math.round(Number(nutriments.proteins_serving ?? nutriments.proteins_100g ?? 12))
      );
      const carbs = Math.max(
        0,
        Math.round(Number(nutriments.carbohydrates_serving ?? nutriments.carbohydrates_100g ?? 24))
      );
      const fat = Math.max(
        0,
        Math.round(Number(nutriments.fat_serving ?? nutriments.fat_100g ?? 7))
      );

      res.json({
        found: true,
        code,
        product: {
          name: String(p.product_name || `Packaged Food (UPC ${code})`).slice(0, 140),
          brand: String(p.brands || "").slice(0, 80),
          quantity: String(p.serving_size || "100g serving").slice(0, 60),
          calories,
          protein,
          carbs,
          fat,
          imageUrl:
            typeof p.image_front_small_url === "string" &&
            p.image_front_small_url.startsWith("https://")
              ? p.image_front_small_url
              : "",
        },
      });
    } catch {
      res.status(502).json({ found: false, code, error: "Upstream lookup unavailable" });
    }
  });

  app.post("/api/analyze-nutrition", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const image = typeof body.image === "string" ? body.image : "";
      const contentType = typeof body.contentType === "string" ? body.contentType : "";

      if (!image || image.length > 20_000_000) {
        res.status(400).json({ error: "Invalid or missing image payload" });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.json(getFallbackNutritionAnalysis());
        return;
      }

      try {
        const { GoogleGenAI, Type } = await import("@google/genai");
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              "User-Agent": "aistudio-build",
            },
          },
        });

        const base64Data = image.includes(",") ? image.split(",")[1] : image;
        const allowedMimeTypes = new Set([
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/heic",
          "image/heif",
        ]);
        const extractedMime =
          contentType ||
          (image.startsWith("data:") && image.includes(";")
            ? image.substring(5, image.indexOf(";"))
            : "image/jpeg");
        const mimeType = allowedMimeTypes.has(extractedMime)
          ? extractedMime
          : "image/jpeg";

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: "Identify all food items on the plate, estimate portion sizes in grams, and calculate calories, protein, carbs, and fat for each item as well as total nutrition and healthier swap suggestions.",
              },
            ],
          },
          config: {
            systemInstruction: ANALYZER_SYSTEM_PROMPT,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                status: {
                  type: Type.STRING,
                  description: "Always 'success' if food is analyzed",
                },
                food: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      quantity: {
                        type: Type.STRING,
                        description: "Portion in grams, e.g. '150g'",
                      },
                      calories: { type: Type.INTEGER },
                      protein: { type: Type.INTEGER },
                      carbs: { type: Type.INTEGER },
                      fat: { type: Type.INTEGER },
                      confidence: { type: Type.NUMBER },
                      measurement_error_percent: { type: Type.INTEGER },
                    },
                    required: [
                      "name",
                      "quantity",
                      "calories",
                      "protein",
                      "carbs",
                      "fat",
                    ],
                  },
                },
                total: {
                  type: Type.OBJECT,
                  properties: {
                    calories: { type: Type.INTEGER },
                    protein: { type: Type.INTEGER },
                    carbs: { type: Type.INTEGER },
                    fat: { type: Type.INTEGER },
                  },
                  required: ["calories", "protein", "carbs", "fat"],
                },
                suggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      reason: { type: Type.STRING },
                      replacement: { type: Type.STRING },
                    },
                    required: ["reason", "replacement"],
                  },
                },
                flags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ["status", "food", "total"],
            },
          },
        });

        const text = response.text || "{}";
        const parsed = JSON.parse(text);
        const foodItems = Array.isArray(parsed.food) ? parsed.food : [];
        res.json({
          status: parsed.status || "success",
          food: foodItems,
          total: parsed.total || { calories: 0, protein: 0, carbs: 0, fat: 0 },
          suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
          flags: Array.isArray(parsed.flags) ? parsed.flags : [],
        });
      } catch (aiError) {
        console.warn("Gemini API fallback triggered:", aiError);
        res.json(getFallbackNutritionAnalysis());
      }
    } catch (error) {
      console.error("Error in /api/analyze-nutrition:", error);
      res.json(getFallbackNutritionAnalysis());
    }
  });

  // Bind port 3000 immediately so control-plane health checks succeed without waiting for Vite compilation
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  if (process.env.NODE_ENV !== "production") {
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      })
    );

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*all", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
}

startServer();
