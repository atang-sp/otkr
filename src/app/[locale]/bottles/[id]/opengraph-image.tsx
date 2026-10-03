import { ImageResponse } from "next/og";
import { createClient } from "@/lib/supabase/server";
import { isLocale, translate } from '@otkr/i18n';

export const alt = "Preference Bottle";
export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const resolvedParams = await params;
  const locale = isLocale(resolvedParams.locale) ? resolvedParams.locale : 'en';
  const ui = (key: string) => translate(locale, key);
  const supabase = await createClient();
  const { data: template } = await supabase
    .from("bottle_templates")
    .select("*")
    .eq("id", resolvedParams.id)
    .single();

  if (!template) {
    return new ImageResponse(
      (
        <div
          style={{
            backgroundImage: "linear-gradient(to bottom right, #fbcfe8, #d8b4fe)",
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "sans-serif",
          }}
        >
          <div
            style={{
              fontSize: 80,
              fontWeight: "bold",
              color: "#ffffff",
              textShadow: "0 2px 10px rgba(0,0,0,0.1)",
            }}
          >
            {ui('Bottle.page_title')}
          </div>
          <div style={{ fontSize: 40, color: "rgba(255,255,255,0.9)", marginTop: 20 }}>
            {ui('Bottle.page_desc')}
          </div>
          <div style={{ position: "absolute", bottom: 40, fontSize: 32, color: "rgba(255,255,255,0.8)", fontWeight: "bold" }}>
            otkr
          </div>
        </div>
      ),
      {
        ...size,
      }
    );
  }

  return new ImageResponse(
    (
      <div
        style={{
          backgroundImage: "linear-gradient(to bottom right, #fdf2f8, #f3e8ff)",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "sans-serif",
          padding: 80,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#ffffff",
            borderRadius: 40,
            padding: "80px 100px",
            boxShadow: "0 20px 40px rgba(0,0,0,0.05)",
            border: "4px solid #fbcfe8",
            maxWidth: "100%",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 72,
              fontWeight: "bold",
              color: "#db2777",
              marginBottom: 20,
              lineHeight: 1.2,
            }}
          >
            {template.title}
          </div>
          {template.description && (
            <div style={{ fontSize: 36, color: "#4b5563", lineHeight: 1.4, marginTop: 20 }}>
              {template.description}
            </div>
          )}
        </div>
        <div style={{ position: "absolute", bottom: 40, fontSize: 32, fontWeight: "bold", color: "#c084fc" }}>
          otkr
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
