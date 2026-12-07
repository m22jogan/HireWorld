import { NextResponse } from "next/server";
import { listCompanies } from "@/lib/data";

// Always read fresh counts from the database (the query is cheap).
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await listCompanies());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
