import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function toDateKey(date: Date): string {
  return date.toISOString().split("T")[0];
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "No authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(token);

    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = user.id;

    // Fetch all relevant data in parallel
    const sixtyDaysAgoIso = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [
      { data: badges, error: badgesError },
      { data: userBadges, error: userBadgesError },
      { data: profile },
      { data: activePlan },
      { count: totalMealCount },
      { data: recentMeals },
      { data: recentWater },
    ] = await Promise.all([
      supabase.from("badges").select("*"),
      supabase.from("user_badges").select("badge_id").eq("user_id", userId),
      supabase
        .from("profiles")
        .select(
          "target_calories, protein_g, carbs_g, fat_g, water_goal_ml, current_streak_days, total_points"
        )
        .eq("id", userId)
        .single(),
      supabase
        .from("meal_plans")
        .select("tolerance_percent")
        .eq("user_id", userId)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("meal_entries")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId),
      supabase
        .from("meal_entries")
        .select("created_at, total_calories, total_protein, total_carbs, total_fat, analyzer_json")
        .eq("user_id", userId)
        .gte("created_at", sixtyDaysAgoIso),
      supabase
        .from("water_logs")
        .select("created_at, amount_ml")
        .eq("user_id", userId)
        .gte("created_at", sevenDaysAgoIso),
    ]);

    if (badgesError) throw badgesError;
    if (userBadgesError) throw userBadgesError;

    const mealsList = recentMeals || [];
    const waterList = recentWater || [];
    const todayKey = toDateKey(new Date());

    const todayMeals = mealsList.filter(
      (m) => m.created_at && toDateKey(new Date(m.created_at)) === todayKey
    );
    const todayProtein = todayMeals.reduce((sum, m) => sum + (m.total_protein || 0), 0);
    const todayCarbs = todayMeals.reduce((sum, m) => sum + (m.total_carbs || 0), 0);
    const todayFat = todayMeals.reduce((sum, m) => sum + (m.total_fat || 0), 0);
    const todayWaterMl = waterList
      .filter((w) => w.created_at && toDateKey(new Date(w.created_at)) === todayKey)
      .reduce((sum, w) => sum + (w.amount_ml || 0), 0);

    const uniqueLoggedDays = new Set(
      mealsList
        .filter((m) => m.created_at)
        .map((m) => toDateKey(new Date(m.created_at)))
    );

    const targetCal = Math.max(profile?.target_calories || 2250, 1200);
    const tolerancePercent = Math.min(Math.max(activePlan?.tolerance_percent || 7, 1), 30);
    const minCalTarget = Math.round(targetCal * (1 - tolerancePercent / 100));
    const maxCalTarget = Math.round(targetCal * (1 + tolerancePercent / 100));
    const waterGoal = Math.max(profile?.water_goal_ml || 2500, 500);

    let consecutive3MealDays = 0;
    let calorieTargetDays = 0;
    let waterTargetDays = 0;

    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const dayKey = toDateKey(d);
      const dayMeals = mealsList.filter(
        (m) => m.created_at && toDateKey(new Date(m.created_at)) === dayKey
      );
      const dayCal = dayMeals.reduce((sum, m) => sum + (m.total_calories || 0), 0);
      const dayWater = waterList
        .filter((w) => w.created_at && toDateKey(new Date(w.created_at)) === dayKey)
        .reduce((sum, w) => sum + (w.amount_ml || 0), 0);

      if (dayMeals.length >= 3) consecutive3MealDays += 1;
      if (dayCal >= minCalTarget && dayCal <= maxCalTarget) calorieTargetDays += 1;
      if (dayWater >= waterGoal) waterTargetDays += 1;
    }

    const unlockedBadgeIds = new Set(userBadges?.map((ub) => ub.badge_id) || []);
    const newlyUnlocked: Array<{ id: string; name: string; points: number; icon: string | null }> = [];
    let addedPoints = 0;

    for (const badge of badges || []) {
      if (unlockedBadgeIds.has(badge.id)) continue;

      const rule = badge.rule_json || {};
      let shouldUnlock = false;

      try {
        if (rule.type === "meal_count") {
          shouldUnlock = (totalMealCount || 0) >= (rule.count || 1);
        } else if (rule.type === "streak") {
          shouldUnlock = (profile?.current_streak_days || 0) >= (rule.days || 5);
        } else if (rule.type === "daily_macro" && profile) {
          if (rule.macro === "protein") {
            shouldUnlock = Boolean(profile.protein_g) && todayProtein >= (profile.protein_g || 0);
          } else if (rule.macro === "carbs") {
            shouldUnlock = Boolean(profile.carbs_g) && todayCarbs >= (profile.carbs_g || 0);
          } else if (rule.macro === "fat") {
            shouldUnlock = Boolean(profile.fat_g) && todayFat >= (profile.fat_g || 0);
          }
        } else if (rule.type === "daily_flag" && rule.flag === "low_sugar" && todayMeals.length > 0) {
          const hasHighSugar = todayMeals.some(
            (m) => Array.isArray(m.analyzer_json?.flags) && m.analyzer_json.flags.includes("high_sugar")
          );
          shouldUnlock = !hasHighSugar;
        } else if (rule.type === "consistency") {
          shouldUnlock = uniqueLoggedDays.size >= (rule.days || 30);
        } else if (rule.type === "perfect_week") {
          shouldUnlock = consecutive3MealDays >= (rule.days || 7);
        } else if (rule.type === "daily_water") {
          shouldUnlock = todayWaterMl >= (profile?.water_goal_ml || rule.target_ml || rule.amount_ml || 2500);
        } else if (rule.type === "calorie_target_streak") {
          shouldUnlock = calorieTargetDays >= (rule.days || 7);
        } else if (rule.type === "water_target_streak") {
          shouldUnlock = waterTargetDays >= (rule.days || 7);
        }

        if (shouldUnlock) {
          const { error: insertError } = await supabase.from("user_badges").insert({
            user_id: userId,
            badge_id: badge.id,
          });

          if (!insertError) {
            await supabase.from("points_history").insert({
              user_id: userId,
              points: badge.points,
              reason: `Unlocked badge: ${badge.name}`,
            });

            addedPoints += badge.points || 0;
            newlyUnlocked.push({
              id: badge.id,
              name: badge.name,
              points: badge.points,
              icon: badge.icon,
            });
          }
        }
      } catch (error) {
        console.error("Error checking badge:", badge.name, error);
      }
    }

    if (profile && addedPoints > 0) {
      await supabase
        .from("profiles")
        .update({ total_points: (profile.total_points || 0) + addedPoints })
        .eq("id", userId);
    }

    return new Response(
      JSON.stringify({
        success: true,
        newlyUnlocked,
        count: newlyUnlocked.length,
        calorieTargetDays,
        waterTargetDays,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(JSON.stringify({ error: "Failed to check badges" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
