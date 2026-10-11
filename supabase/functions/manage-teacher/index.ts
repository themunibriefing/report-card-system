// Supabase Edge Function: manage-teacher
//
// Two admin-only actions on an existing teacher account:
//   { action: "reset_password", teacher_id }  -> sets a new temporary password
//   { action: "delete",         teacher_id }  -> removes the login completely
//
// Both need the service_role key, which lives only here inside
// Supabase and never in the website's code.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function randomPassword(length = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => chars[v % chars.length]).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json(401, { error: "Missing Authorization header." });

    const { action, teacher_id } = await req.json();
    if (!teacher_id || !["reset_password", "delete"].includes(action)) {
      return json(400, { error: "action (reset_password or delete) and teacher_id are required." });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    // Who is calling? They must be an administrator.
    const { data: { user: caller }, error: callerError } =
      await admin.auth.getUser(authHeader.replace("Bearer ", ""));
    if (callerError || !caller) return json(401, { error: "Invalid session." });

    const { data: callerProfile } = await admin
      .from("profiles")
      .select("role, school_id, is_active")
      .eq("id", caller.id)
      .single();

    if (!callerProfile || callerProfile.role !== "admin" || !callerProfile.is_active) {
      return json(403, { error: "Only administrators can do this." });
    }

    // The target must be a teacher in the caller's own school.
    const { data: target } = await admin
      .from("profiles")
      .select("id, role, school_id, full_name, email")
      .eq("id", teacher_id)
      .single();

    if (!target || target.school_id !== callerProfile.school_id) {
      return json(404, { error: "That teacher was not found." });
    }
    if (target.role !== "teacher") {
      return json(403, { error: "Only teacher accounts can be managed here." });
    }

    if (action === "reset_password") {
      const temporaryPassword = randomPassword();
      const { error } = await admin.auth.admin.updateUserById(target.id, {
        password: temporaryPassword,
      });
      if (error) return json(400, { error: error.message });
      return json(200, {
        email: target.email,
        full_name: target.full_name,
        temporary_password: temporaryPassword,
      });
    }

    // action === "delete"
    const { error } = await admin.auth.admin.deleteUser(target.id);
    if (error) {
      return json(400, {
        error:
          "Could not delete this teacher. If this keeps happening, run sql/006_delete_and_section.sql in Supabase first. (" +
          error.message + ")",
      });
    }
    return json(200, { deleted: true });
  } catch (err) {
    return json(500, { error: String(err) });
  }
});
