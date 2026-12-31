import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const schema = await readFile(
      join(process.cwd(), "supabase", "schema.sql"),
      "utf8"
    );
    return new Response(schema, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[BriefReady schema download error]:", error);
    return NextResponse.json(
      { error: "Could not load the Supabase schema setup script." },
      { status: 500 }
    );
  }
}
