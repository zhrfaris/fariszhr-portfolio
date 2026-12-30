// Preview-only no-op. The Vercel trigger, not these input checks, makes the function private.
export function POST(request: Request) {
  const headers = request.headers;
  if (headers.get("ce-type") !== "com.vercel.schedule.v1beta" ||
      headers.get("ce-vssschedulename") !== "studio-schedule-probe" ||
      headers.get("ce-vssschedulesource") !== "static") {
    return new Response(null, { status: 404 });
  }
  return new Response(null, { status: 200 });
}
