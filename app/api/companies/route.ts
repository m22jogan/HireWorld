import { NextResponse } from "next/server";
import { listCompanies } from "@/lib/data";

export const revalidate = 300;

export async function GET() {
  try {
    return NextResponse.json(await listCompanies());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
