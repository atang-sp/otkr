import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const sectionSchema = z.object({
  id: z.string().min(1),
  section_name: z.string().min(1),
  labels: z.array(z.string()),
});

const createTemplateSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().optional(),
  schema: z.array(sectionSchema),
  isPublic: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createTemplateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid data", details: parsed.error.issues }, { status: 400 });
    }

    const { title, description, schema, isPublic } = parsed.data;

    const { data, error } = await supabase
      .from("bottle_templates")
      .insert({
        creator_id: authData.user.id,
        title,
        description,
        schema: schema as any,
        is_public: isPublic,
      })
      .select()
      .single();

    if (error) {
      console.error("Create template error:", error);
      return NextResponse.json({ error: "Failed to create template" }, { status: 500 });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    console.error("POST /api/templates error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
