import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { templateId, answers } = body;

    if (!templateId || !answers || typeof answers !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // 1. Fetch template to get schema
    const { data: template, error: templateError } = await supabase
      .from("bottle_templates")
      .select("schema")
      .eq("id", templateId)
      .single();

    if (templateError || !template) {
      return NextResponse.json({ error: "Template not found" }, { status: 404 });
    }

    // 2. Validate answers against schema
    const schema = template.schema as any[];
    const validationErrors: string[] = [];

    for (const field of schema) {
      const val = answers[field.fieldId];
      if (val === undefined || val === null) {
        validationErrors.push(`Missing required field: ${field.fieldId} (${field.label})`);
        continue;
      }

      switch (field.type) {
        case "slider":
          if (typeof val !== "number") {
            validationErrors.push(`Field ${field.fieldId} must be a number`);
          } else if (
            (field.min !== undefined && val < field.min) ||
            (field.max !== undefined && val > field.max)
          ) {
            validationErrors.push(`Field ${field.fieldId} is out of range`);
          }
          break;
        case "text":
          if (typeof val !== "string") {
            validationErrors.push(`Field ${field.fieldId} must be a string`);
          }
          break;
        case "tags":
          if (!Array.isArray(val)) {
            validationErrors.push(`Field ${field.fieldId} must be an array of strings`);
          } else if (field.options) {
            const invalidTags = val.filter((t: string) => !field.options.includes(t));
            if (invalidTags.length > 0) {
              validationErrors.push(`Field ${field.fieldId} contains invalid options: ${invalidTags.join(", ")}`);
            }
          }
          break;
      }
    }

    if (validationErrors.length > 0) {
      return NextResponse.json({ error: "Validation failed", details: validationErrors }, { status: 400 });
    }

    // 3. Save bottle (Trigger will handle incrementing usage_count)
    const { data: bottle, error: insertError } = await supabase
      .from("user_bottles")
      .insert({
        user_id: authData.user.id,
        template_id: templateId,
        answers,
      })
      .select()
      .single();

    if (insertError) {
      console.error("Bottle insertion error:", insertError);
      return NextResponse.json({ error: "Failed to save bottle" }, { status: 500 });
    }

    return NextResponse.json(bottle, { status: 201 });
  } catch (err) {
    console.error("POST /api/bottles error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
