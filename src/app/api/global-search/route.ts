import { NextResponse, type NextRequest } from "next/server";
import { API_ENDPOINTS } from "@/constants/ApiConstants";
import { serverFetch } from "@/services/serverFetch";

// Home-page search. A route of its own rather than the usual serverFetch
// Server Action: the browser runs Server Actions one at a time, so a search
// would wait behind every category count the home page loads.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page")) || 1);
  try {
    const res = await serverFetch(
      API_ENDPOINTS.SEARCH.GLOBAL,
      { q, page },
      "GET",
      {},
      undefined,
    );
    return NextResponse.json(res.data, { status: res.status });
  } catch {
    return NextResponse.json(
      { status: false, message: "Search is unavailable" },
      { status: 502 },
    );
  }
}
